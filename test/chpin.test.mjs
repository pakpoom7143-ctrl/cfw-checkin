// หัวหน้าสาขา / HR เปลี่ยนรหัสเอง: ต้องยืนยันรหัสเดิม และการบันทึก Setup ต้องไม่ทับรหัสที่เพิ่งเปลี่ยน
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://sb.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.ACCESS_CODE = 'HO1234';
let row, tick = 0, onPatch = null;
const list0 = () => [
  { id: 'b1', name: 'หนึ่ง', radius: 200, supPin: '111222', hrPin: 'HRM001-ABC234', kioskPin: '222333' },
  { id: 'b2', name: 'สอง', radius: 200, supPin: 'Secret77', hrPin: 'HRM002-XYZ789', kioskPin: '' }];
const put = data => { row = { path: 'g/branches', data, updated_at: `2026-12-25T00:00:00.${String(++tick).padStart(6, '0')}+00:00` }; };
beforeEach(() => { onPatch = null; put({ list: list0() }); });
globalThis.fetch = async (url, init) => {
  const u = new URL(url), ok = j => ({ ok: true, text: async () => JSON.stringify(j) });
  const hit = u.searchParams.get('path') === 'eq.g/branches';
  if (init.method === 'PATCH') {
    if (onPatch) { const f = onPatch; onPatch = null; f(); }
    if (!hit || u.searchParams.get('updated_at') !== 'eq.' + row.updated_at) return ok([]);
    put(JSON.parse(init.body).data); return ok([{ path: row.path }]);
  }
  assert.notEqual(init.method, 'POST', 'ห้ามเขียนทับ g/branches ทั้งก้อน');
  return ok(hit ? [structuredClone(row)] : []);
};
const { default: handler } = await import('../api/db.js');
async function api(body, code) {
  const out = { code: 200, setHeader() {}, status(s) { this.code = s; return this; }, json(j) { this.body = j; } };
  await handler({ method: 'POST', body, headers: { 'x-access-code': code } }, out);
  return out;
}
const ch = (code, next, old = code) => api({ op: 'chpin', old, next }, code);
const by = async c => (await api({ op: 'ping' }, c)).body.by;
const save = (list, base) => api({ op: 'set', path: 'g/branches', data: { list }, base }, 'HO1234');

test('หัวหน้าเปลี่ยนรหัส: รหัสใหม่ใช้ได้ รหัสเดิมใช้ไม่ได้ HO เห็นรหัสใหม่', async () => {
  assert.equal((await ch('111222', 'Rama2026')).code, 200);
  assert.deepEqual([await by('Rama2026'), await by('111222'), await by('HRM001-ABC234'), await by('222333')], ['sup', undefined, 'hr', 'kiosk']);
  const b1 = (await api({ op: 'get', path: 'g/branches' }, 'HO1234')).body.data.list[0];
  assert.equal(b1.supPin, 'Rama2026'); assert.ok(b1.supAt > 0); assert.equal(b1.name, 'หนึ่ง');
  assert.ok(!/Pin|At"/.test(JSON.stringify((await api({ op: 'get', path: 'g/branches' }, 'Rama2026')).body)));
});
test('HR เปลี่ยนได้เฉพาะส่วนหลัง HRM001-', async () => {
  for (const bad of ['HRM002-NEW456', 'NEW45678', 'HRM001-AB', 'HRM001-111111']) assert.equal((await ch('HRM001-ABC234', bad)).code, 400, bad);
  assert.equal((await ch('hrm001-abc234', 'hrm001-new456')).code, 200);
  assert.equal(row.data.list[0].hrPin, 'HRM001-NEW456'); assert.equal(await by('HRM001-NEW456'), 'hr');
});
test('รหัสเดิมผิด เดาง่าย สั้น หรือซ้ำ เปลี่ยนไม่ได้', async () => {
  assert.equal((await ch('111222', 'Rama2026', 'wrong')).code, 400);
  for (const bad of ['', '12345', '123456', '777777', 'มีไทยด้วย', 'a b c d e', '111222', 'secret77', '222333', 'ho1234']) assert.equal((await ch('111222', bad)).code, 400, bad);
  assert.equal((await ch('111222', 'secret77')).body.error, (await ch('111222', '777777')).body.error);
  assert.deepEqual(row.data.list, list0());
});
test('จุดลงเวลาและ HO ใช้คำสั่งนี้ไม่ได้', async () => {
  for (const c of ['222333', 'HO1234']) assert.equal((await ch(c, 'Rama2026')).code, 403);
});
test('สองคนเปลี่ยนพร้อมกัน ไม่ทับกัน', async () => {
  onPatch = () => { const l = structuredClone(row.data.list); l[1].supPin = 'Other999'; put({ list: l }); };
  assert.equal((await ch('111222', 'Rama2026')).code, 200);
  assert.deepEqual(row.data.list.map(b => b.supPin), ['Rama2026', 'Other999']);
});
test('รหัสเดิมถูกคนอื่นเปลี่ยนแทรก: คนที่สองต้องไม่ทับ', async () => {
  onPatch = () => { const l = structuredClone(row.data.list); l[0].supPin = 'First111'; put({ list: l }); };
  assert.equal((await ch('111222', 'Second22')).code, 400);
  assert.equal(row.data.list[0].supPin, 'First111');
});
test('HO บันทึก Setup ที่เปิดค้าง: คงรหัสที่สาขาเพิ่งเปลี่ยน และแก้ช่องอื่นได้', async () => {
  const base = list0(), edit = list0(); edit[0].radius = 350; edit[1].supPin = 'HoSet888';
  await ch('111222', 'Rama2026');
  const r = await save(edit, base);
  assert.equal(r.code, 200); assert.deepEqual(r.body.kept, ['b1']);
  const [a, b] = row.data.list;
  assert.deepEqual([a.supPin, a.radius, b.supPin], ['Rama2026', 350, 'HoSet888']); assert.ok(a.supAt);
  const next = structuredClone(r.body.list); next[0].supPin = 'HoReset1'; // HO ตั้งใหม่ให้สาขาที่ลืมรหัส
  await save(next, r.body.list);
  assert.equal(row.data.list[0].supPin, 'HoReset1'); assert.equal(row.data.list[0].supAt, undefined);
});
test('หน้า Setup รุ่นเก่า (ไม่มี base) และรหัสซ้ำ บันทึกไม่ได้', async () => {
  assert.equal((await save(list0(), undefined)).code, 409);
  await ch('111222', 'Rama2026');
  const edit = list0(); edit[1].kioskPin = 'Rama2026';
  assert.equal((await save(edit, list0())).code, 409);
  assert.equal((await api({ op: 'merge', path: 'g/branches', data: { list: [] } }, 'HO1234')).code, 400);
  assert.equal(row.data.list.length, 2);
});

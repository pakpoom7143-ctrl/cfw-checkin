// ผู้ใช้ HR สาขา: สิทธิ์เท่าหัวหน้าสาขา เฉพาะสาขาตัวเอง และประวัติแยกจากหัวหน้า
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://sb.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.ACCESS_CODE = 'HO1234';
const DB = new Map([['g/branches', { list: [
  { id: 'b1', name: 'หนึ่ง', supPin: '111111', hrPin: 'HRM001-ABC234', kioskPin: '222222' },
  { id: 'b2', name: 'สอง', supPin: '333333', hrPin: 'HRM002-XYZ789' }, { id: 'b3', name: 'สาม' }] }]]);
globalThis.fetch = async (url, init) => {
  const u = new URL(url), ok = j => ({ ok: true, text: async () => JSON.stringify(j) });
  if (init.method === 'POST') { const b = JSON.parse(init.body); if (b.p_path) DB.set(b.p_path, { ...DB.get(b.p_path), ...b.p_patch }); else DB.set(b.path, b.data); return ok(null); }
  const p = u.searchParams.get('path') || '';
  return ok([...DB].filter(([k]) => p === 'eq.' + k).map(([path, data]) => ({ path, data })));
};
const { default: handler } = await import('../api/db.js');
async function api(body, code) {
  const out = { code: 200, setHeader() {}, status(s) { this.code = s; return this; }, json(j) { this.body = j; } };
  await handler({ method: 'POST', body, headers: { 'x-access-code': code } }, out);
  return out;
}
const HR1 = 'HRM001-ABC234';
const roster = b => ({ op: 'set', path: `b/${b}/roster/2027-01`, data: { src: 'file', staff: [{ id: '20000001', name: 'สมชาย ใจดี', nick: 'ชาย', pos: 'Picker', d: Array(31).fill('5') }] } });

test('HR เข้าได้เฉพาะสาขาตัวเอง และไม่เห็นรหัสของใคร', async () => {
  for (const c of [HR1, HR1.toLowerCase()]) {
    const { body } = await api({ op: 'ping' }, c);
    assert.deepEqual([body.role, body.by, body.branch, body.branches.map(b => b.id)], ['sup', 'hr', 'b1', ['b1']]);
    assert.ok(!/Pin/.test(JSON.stringify(body)));
  }
});
test('HRM001 เปล่า ๆ หรือรหัสผิด เข้าไม่ได้', async () => {
  for (const c of ['HRM001', 'HRM003', 'HRM001-', 'HRM001-XYZ789', '']) assert.equal((await api({ op: 'ping' }, c)).code, 401, c);
});
test('HR บันทึกตารางกะและลงเวลาสาขาตัวเองได้ ประวัติขึ้นเป็น hr', async () => {
  assert.equal((await api(roster('b1'), HR1)).code, 200);
  const d = DB.get('b/b1/roster/2027-01');
  assert.equal(d.by, 'hr'); assert.equal(d.log.at(-1).by, 'hr');
  const k = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  assert.equal((await api({ op: 'punch', branch: 'b1', k, emp: '20000001', act: 'in' }, HR1)).code, 200);
  assert.equal(DB.get(`b/b1/att/${k}`).rows['20000001'].via, 'hr');
});
test('HR แตะสาขาอื่นและ Setup ไม่ได้', async () => {
  assert.equal((await api(roster('b2'), HR1)).code, 403);
  assert.equal((await api({ op: 'list', kind: 'att', branch: '*' }, HR1)).code, 403);
  assert.equal((await api({ op: 'set', path: 'g/branches', data: { list: [] } }, HR1)).code, 403);
  assert.equal((await api({ op: 'sheetkey' }, HR1)).code, 403);
});
test('หัวหน้า จุดลงเวลา และ HO ใช้รหัสเดิมได้', async () => {
  const who = async c => (await api({ op: 'ping' }, c)).body.by;
  assert.deepEqual([await who('111111'), await who('222222'), await who('HO1234')], ['sup', 'kiosk', 'admin']);
});

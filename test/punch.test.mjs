// เวลาที่กดออกงานได้ ผ่านช่องทางมือถือ (api/db.js กับ Supabase จำลอง)
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.SUPABASE_URL = 'http://sb.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.ACCESS_CODE = 'HO1234';
const DB = new Map();
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const deep = (a, b) => { if (!isObj(a) || !isObj(b)) return b; const o = { ...a }; for (const k of Object.keys(b)) o[k] = k in a ? deep(a[k], b[k]) : b[k]; return o; };
globalThis.fetch = async (url, init) => {
  const u = new URL(url), ok = j => ({ ok: true, text: async () => JSON.stringify(j) });
  if (init.method === 'POST') { const b = JSON.parse(init.body); if (b.p_path) DB.set(b.p_path, deep(DB.get(b.p_path) || {}, b.p_patch)); else DB.set(b.path, b.data); return ok(null); }
  const p = u.searchParams.get('path') || '';
  let rows = [...DB].map(([path, data]) => ({ path, data }));
  if (p.startsWith('eq.')) rows = rows.filter(r => r.path === p.slice(3));
  else if (p.startsWith('in.')) { const L = p.slice(4, -1).split(',').map(x => x.replace(/"/g, '')); rows = rows.filter(r => L.includes(r.path)); }
  return ok(rows);
};
const { default: handler } = await import('../api/db.js');
async function api(body, code) {
  const out = { code: 200, setHeader() {}, status(s) { this.code = s; return this; }, json(j) { this.body = JSON.parse(JSON.stringify(j)); } };
  await handler({ method: 'POST', body, headers: { 'x-access-code': code || '' } }, out);
  return out;
}
const tok = () => crypto.createHmac('sha256', 'k|qr').update('b1|' + Math.floor(NOW / 30000)).digest('base64url').slice(0, 12);
const self = x => api({ op: 'self', b: 'b1', t: tok(), ...x });
let NOW; Date.now = () => NOW;
const T = (d, h) => Date.parse(`2027-01-0${d}T${h}:00+07:00`), E = '20000001';
// codes = รหัสกะวันที่ 1.. ของ ม.ค. (null = ไม่มีในตาราง) · tin = [วัน, เวลาเข้า] · now = [วัน, เวลากด]
async function at(codes, tin, now, out, act) {
  DB.clear(); NOW = T(...now);
  DB.set('g/branches', { list: [{ id: 'b1', name: 'หนึ่ง', supPin: '1111', kioskPin: '2222' }] });
  DB.set('b/b1/people', { list: { [E]: { type: 'ประจำ', pos: 'Picker', nick: 'เอ' } } });
  if (codes) DB.set('b/b1/roster/2027-01', { at: 1, staff: [{ id: E, name: 'เอ บี', nick: 'เอ', pos: 'Picker', d: Array.from({ length: 31 }, (_, i) => codes[i] || '') }] });
  const k = '2027-01-0' + tin[0];
  DB.set('b/b1/att/' + k, { date: k, m: '2027-01', branch: 'b1', rows: { [E]: { in: T(...tin), ...(out ? { out: T(...out) } : {}) } } });
  const n = (await api({ op: 'scan', b: 'b1', t: tok(), emp: E })).body.next, r = await self({ emp: E, ...(act ? { act } : {}) });
  return { alt: n.alt, act: n.act, k: n.k, h: n.h, code: r.code, did: r.body.act, err: r.body.error };
}

test('กรณีที่แจ้ง: เข้า 07:59 กดออก 20:19 ได้ ทั้งมีกะและไม่มีกะ', async () => {
  for (const c of [null, ['8', '8'], ['F', '8']]) { const r = await at(c, [1, '07:59'], [1, '20:19']); assert.deepEqual([r.act, r.code, r.did], ['out', 200, 'out']); }
});
test('เลย 16 ชั่วโมง: แจ้งว่าเลยเวลา ไม่ใช่ปุ่มเข้างาน และยังแสดงกะถูก', async () => {
  let r = await at(['7', '7'], [1, '06:55'], [1, '22:56']);
  assert.deepEqual([r.act, r.h, r.code], ['late', 7, 409]); assert.match(r.err, /เลยเวลากดออกงานแล้ว.*06:55.*22:55/);
  r = await at(['8', '8'], [1, '07:59'], [2, '00:10']);
  assert.deepEqual([r.act, r.k, r.code], ['late', '2027-01-01', 409]);
});
test('ออกหลังเที่ยงคืนได้ถึง 16 ชั่วโมง', async () => {
  for (const c of [['14', '14'], ['14', 'F'], null]) assert.equal((await at(c, [1, '14:00'], [2, '02:30'])).act, 'out');
  assert.equal((await at(['14', 'F'], [1, '14:00'], [2, '05:30'])).act, 'out');
});
test('ลืมออกเมื่อวาน: เลือกได้ทั้งออกงานของเมื่อวาน และเข้างานกะใหม่', async () => {
  for (const [c, tin, now] of [[['14', '7'], '14:00', '05:30'], [['21', '12'], '21:00', '10:30'], [null, '14:00', '05:30']]) {
    let r = await at(c, [1, tin], [2, now]);
    assert.deepEqual([r.act, r.k, r.alt && r.alt.k, r.did], ['out', '2027-01-01', '2027-01-02', 'out'], now);
    r = await at(c, [1, tin], [2, now], null, 'in');
    assert.equal(r.did, 'in'); assert.ok(DB.get('b/b1/att/2027-01-02').rows[E].in); assert.equal(DB.get('b/b1/att/2027-01-01').rows[E].out, undefined);
  }
});
test('เกิน 16 ชั่วโมงจากเมื่อวาน: เข้างานวันใหม่ปกติ', async () => {
  const r = await at(['8', '8'], [1, '08:00'], [2, '07:50']); assert.deepEqual([r.act, r.k, r.did, r.alt], ['in', '2027-01-02', 'in', null]);
});
test('กะกลางคืนปกติ: ไม่มีปุ่มกะใหม่ และส่ง act in เองไม่ได้ผล', async () => {
  const r = await at(['21', '21'], [1, '20:55'], [2, '06:05'], null, 'in'); assert.deepEqual([r.act, r.alt, r.did], ['out', null, 'out']);
});
test('ลงครบแล้ว: ไม่เปิดรอบใหม่', async () => {
  assert.equal((await at(['8', '8'], [1, '08:00'], [1, '20:30'], [1, '17:00'])).act, 'done');
  assert.equal((await at(null, [1, '20:00'], [2, '03:30'], [2, '03:00'])).act, 'done');
});

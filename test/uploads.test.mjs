// บันทึกเวลาอัปโหลดตารางกะ + สรุปรายสาขา (op rosterlog)
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'http://sb.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.ACCESS_CODE = 'HO1234';
const DB = new Map();
globalThis.fetch = async (url, init) => {
  const P = new URL(url).searchParams, ok = j => ({ ok: true, text: async () => JSON.stringify(j) });
  if (init.method === 'POST') { const b = JSON.parse(init.body); DB.set(b.path, b.data); return ok(null); }
  const p = P.get('path') || '', re = new RegExp('^' + p.replace(/^(eq|like)\./, '').replace(/\*/g, '.*') + '$');
  return ok([...DB].filter(([k]) => re.test(k)).map(([path, data]) => ({ path, data })));
};
const { default: handler } = await import('../api/db.js');
async function api(body, code) {
  const out = { code: 200, setHeader() {}, status(s) { this.code = s; return this; }, json(j) { this.body = JSON.parse(JSON.stringify(j)); } };
  await handler({ method: 'POST', body, headers: { 'x-access-code': code || '' } }, out);
  return out;
}
const staff = [{ id: '20000001', name: 'สมชาย ใจดี', nick: 'ชาย', pos: 'Picker', d: Array(31).fill('8') }];
const T = s => Date.parse(s + '+07:00');
DB.set('g/branches', { list: [{ id: 'a', name: 'A', supPin: '111111', kioskPin: '222222' }, { id: 'c', name: 'C', supPin: '333333', kioskPin: '444444' }] });
const save = (br, src, base) => api({ op: 'set', path: `b/${br}/roster/2027-01`, data: { staff, src }, base }, 'HO1234');
const logOf = async (code = 'HO1234') => (await api({ op: 'rosterlog', month: '2027-01' }, code)).body.branches;

test('อัปโหลดแล้วแก้ในเว็บ: เวลาครั้งแรกคงเดิม และมีประวัติทุกครั้ง', async () => {
  const t0 = Date.now(), r = await save('a', 'file', 0);
  await save('a', 'web', r.body.at);
  const { a, c } = await logOf();
  assert.equal(c, undefined);
  assert.deepEqual(a.map(x => [x.src, x.by, x.n]), [['file', 'admin', 1], ['web', 'admin', 1]]);
  assert.equal(a[0].at, r.body.at); assert.ok(a[0].at >= t0 && a[1].at > a[0].at); assert.ok(!a[0].p);
});
test('บันทึกเกินขีดจำกัด: ครั้งแรกไม่หาย', async () => {
  const first = (await logOf()).a[0].at;
  for (let i = 0; i < 35; i++) await save('a', 'web');
  const { a } = await logOf();
  assert.equal(a.length, 30); assert.equal(a[0].at, first);
});
test('ตารางเก่าที่ไม่มี log: บอกเวลาครั้งแรกเฉพาะเมื่อแน่ใจ', async () => {
  DB.set('b/c/roster/2027-01', { staff, at: T('2026-12-24T09:30:00'), by: 'sup' });
  let { c } = await logOf(); assert.equal(c.length, 1); assert.ok(!c[0].p);
  DB.set('b/c/roster/2027-01', { staff, at: T('2026-12-20T09:30:00'), by: 'sup' });
  ({ c } = await logOf()); assert.equal(c[0].p, 1);
  DB.set('b/c/roster/2027-01', { staff, at: T('2026-12-24T09:30:00'), by: 'sup' });
  DB.set('b/c/rosterbak/2027-01', { staff, at: T('2026-12-23T09:30:00'), by: 'sup' });
  ({ c } = await logOf()); assert.equal(c.length, 2); assert.equal(c[0].p, 1);
  await save('c', 'file'); ({ c } = await logOf());
  assert.equal(c.length, 3); assert.equal(c[1].at, T('2026-12-24T09:30:00')); assert.equal(c[2].src, 'file');
});
test('rosterlog ส่งผลตรวจความครบมาด้วย', async () => {
  const j = (await api({ op: 'rosterlog', month: '2027-01' }, 'HO1234')).body;
  assert.deepEqual(j.checks.a, { miss: [], fresh: [] });
});
test('สิทธิ์: หัวหน้าเห็นเฉพาะสาขาตัวเอง จุดลงเวลาไม่เห็น', async () => {
  assert.deepEqual(Object.keys(await logOf('333333')), ['c']);
  assert.equal((await api({ op: 'rosterlog', month: '2027-01' }, '444444')).code, 403);
  assert.equal((await api({ op: 'rosterlog', month: '*' }, 'HO1234')).code, 400);
});

// ลบ/กู้คืนคนที่ลงทะเบียน (api/db.js กับ Supabase จำลอง)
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
const tok = () => crypto.createHmac('sha256', 'k|qr').update('b1|' + Math.floor(Date.now() / 30000)).digest('base64url').slice(0, 12);
const self = x => api({ op: 'self', b: 'b1', t: tok(), ...x });
const people = async () => (await api({ op: 'get', path: 'b/b1/people' }, '1111')).body.data;
const daily = n => ({ reg: { type: 'รายวัน', pos: 'Picker', name: n } });
function reset() {
  DB.clear();
  DB.set('g/branches', { list: [{ id: 'b1', name: 'หนึ่ง', supPin: '1111', kioskPin: '2222' }, { id: 'b2', name: 'สอง', supPin: '3333' }] });
}

test('ลบแล้วหายจากรายชื่อ ลงเวลาเดิมยังอยู่ และกู้คืนได้', async () => {
  reset();
  const emp = (await self(daily('สมชาย ใจดี'))).body.emp;
  assert.equal(emp, 'D-0001');
  const att = JSON.stringify([...DB].filter(([k]) => k.includes('/att/')));
  assert.equal((await api({ op: 'person-del', branch: 'b1', emp }, '1111')).code, 200);
  let p = await people();
  assert.deepEqual(Object.keys(p.list), []);
  assert.equal(p.gone[emp].name, 'สมชาย ใจดี');
  assert.equal(JSON.stringify([...DB].filter(([k]) => k.includes('/att/'))), att);
  assert.equal((await self(daily('คนใหม่ มาแทน'))).body.emp, 'D-0002', 'ไม่ใช้รหัสของคนที่ลบซ้ำ');
  assert.equal((await api({ op: 'person-restore', branch: 'b1', emp }, 'HO1234')).code, 200);
  p = await people();
  assert.deepEqual(Object.keys(p.list).sort(), ['D-0001', 'D-0002']);
});

test('ลบระหว่างอยู่ในงาน: มือถือยังออกงานได้ จากนั้นต้องลงทะเบียนใหม่', async () => {
  reset();
  const emp = (await self(daily('สมหญิง ใจดี'))).body.emp;
  await api({ op: 'person-del', branch: 'b1', emp }, '1111');
  assert.equal((await self({ emp })).body.act, 'out');
  assert.equal((await api({ op: 'scan', b: 'b1', t: tok(), emp })).body.unknown, true);
  assert.equal((await self({ emp })).body.code, 'reg');
});

test('พนักงานรหัส 8 หลักที่ถูกลบ ลงทะเบียนใหม่แล้วกลับเข้ารายชื่อ', async () => {
  reset();
  const reg = { type: 'ประจำ', pos: 'Loader', nick: 'เอ', emp: '20000001' };
  await self({ reg });
  await api({ op: 'person-del', branch: 'b1', emp: '20000001' }, '1111');
  assert.equal((await people()).list['20000001'], undefined);
  await self({ reg });
  assert.equal((await people()).list['20000001'].nick, 'เอ');
});

test('สิทธิ์: จุดลงเวลาและหัวหน้าสาขาอื่นลบไม่ได้', async () => {
  reset();
  const emp = (await self(daily('สมชาย ใจดี'))).body.emp;
  for (const c of ['2222', '3333']) assert.equal((await api({ op: 'person-del', branch: 'b1', emp }, c)).code, 403);
  assert.equal((await api({ op: 'person-del', branch: 'b1', emp }, '')).code, 401);
  assert.equal((await api({ op: 'person-del', branch: 'b1', emp: 'D-9999' }, '1111')).code, 404);
  assert.ok((await people()).list[emp]);
});

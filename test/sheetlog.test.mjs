// api/db.js (Supabase จำลอง) + sheet-log/Code.gs (Google Sheet จำลอง)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

process.env.SUPABASE_URL = 'http://sb.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'k'; process.env.ACCESS_CODE = 'HO1234';
const DB = new Map();
const put = (path, data, at) => DB.set(path, { path, data, updated_at: at || new Date().toISOString().replace('Z', '000+00:00') });
globalThis.fetch = async (url, init) => {
  const u = new URL(url), P = u.searchParams, ok = j => ({ ok: true, text: async () => JSON.stringify(j) });
  if (init.method === 'POST') { const b = JSON.parse(init.body); put(b.path, b.data); return ok(null); }
  let rows = [...DB.values()];
  const p = P.get('path') || '';
  if (p.startsWith('eq.')) rows = rows.filter(r => r.path === p.slice(3));
  if (p.startsWith('like.')) rows = rows.filter(r => /^b\/[^/]+\/att\//.test(r.path));
  if (P.get('updated_at')) rows = rows.filter(r => Date.parse(r.updated_at) >= Date.parse(P.get('updated_at').slice(4)));
  if (P.get('or')) { const m = /^\(updated_at\.gt\."(.+?)",and\(updated_at\.eq\."\1",path\.gt\."(.+?)"\)\)$/.exec(P.get('or')); assert.ok(m, 'รูปแบบ or'); rows = rows.filter(r => r.updated_at > m[1] || (r.updated_at === m[1] && r.path > m[2])); }
  if (P.get('order')) rows.sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.path.localeCompare(b.path));
  if (P.get('limit')) rows = rows.slice(0, +P.get('limit'));
  if ((P.get('select') || '').includes('at:data')) rows = rows.map(r => ({ at: r.data.at == null ? null : String(r.data.at), alias: r.data.alias ?? null }));
  return ok(rows);
};
const { default: handler } = await import('../api/db.js');
async function api(body, code) {
  const out = { code: 200, setHeader() {}, status(s) { this.code = s; return this; }, json(j) { this.body = JSON.parse(JSON.stringify(j)); } };
  await handler({ method: 'POST', body, headers: { 'x-access-code': code || '' } }, out);
  return out;
}

class Sheet {
  constructor(name) { this.name = name; this.c = []; this.max = 1000; this.cols = 26; }
  getLastRow() { return this.c.length; } getMaxRows() { return this.max; } getMaxColumns() { return this.cols; }
  deleteColumns(a, n) { this.cols -= n; } insertRowsAfter(a, n) { this.max += n; }
  setFrozenRows() {} setColumnWidth() {} hideColumns() {}
  protect() { return { setDescription() { return this; }, setWarningOnly() { return this; } }; }
  getRange(r, c, h = 1, w = 1) {
    if (typeof r === 'string') { const m = /^([A-Z])(\d+)(?::([A-Z])(\d+))?$/.exec(r); c = m[1].charCodeAt(0) - 64; h = m[4] ? m[4] - m[2] + 1 : 1; w = m[3] ? m[3].charCodeAt(0) - m[1].charCodeAt(0) + 1 : 1; r = +m[2]; }
    const s = this; assert.ok(r + h - 1 <= s.max && c + w - 1 <= s.cols, 'เขียนเกินขอบชีต');
    const R = {
      setValues(v) { assert.equal(v.length, h); v.forEach((row, i) => { assert.equal(row.length, w); row.forEach((x, j) => { assert.ok(!(typeof x === 'string' && /^[=+]/.test(x)), 'สูตรหลุดเข้าชีต: ' + x); const y = r - 1 + i; while (s.c.length <= y) s.c.push([]); s.c[y][c - 1 + j] = typeof x === 'string' ? x.replace(/^'/, '') : x; }); }); return R; },
      setValue(x) { return R.setValues([[x]]); },
      getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (s.c[r - 1 + i] || [])[c - 1 + j] ?? '')),
      setNumberFormats() { return R; }, setNumberFormat() { return R; }, setFontWeight() { return R; }, setFontColor() { return R; }, setBackground() { return R; },
    };
    return R;
  }
}
function gas(key) {
  const sheets = [new Sheet('Sheet1')], props = {}, trig = [];
  const ss = { setSpreadsheetTimeZone() {}, getSheetByName: n => sheets.find(s => s.name === n) || null, insertSheet(n, i) { const s = new Sheet(n); sheets.splice(i, 0, s); return s; } };
  const ctx = vm.createContext({
    SpreadsheetApp: { getActive: () => ss, flush() {} },
    ScriptApp: { getProjectTriggers: () => trig.slice(), deleteTrigger: t => trig.splice(trig.indexOf(t), 1), newTrigger: f => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => trig.push({ getHandlerFunction: () => f }) }) }) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty(k, v) { props[k] = v; } }) },
    Utilities: { formatDate(d, tz, p) { const s = new Date(+d + 7 * 36e5).toISOString(); return p === 'HH:mm' ? s.slice(11, 16) : s.slice(0, 10); } },
    UrlFetchApp: null, console,
  });
  vm.runInContext(fs.readFileSync(new URL('../sheet-log/Code.gs', import.meta.url), 'utf8').replace('__URL__', 'https://x').replace('__KEY__', key), ctx);
  // UrlFetchApp ทำงานแบบ sync แต่ handler เป็น async จึงดึงคำตอบไว้ก่อนแล้วเล่นซ้ำจนครบ
  const run = async fn => {
    const saved = [];
    const snap = () => JSON.stringify([props, trig.length]), p0 = { ...props }, s0 = sheets.map(s => [s, s.c.map(r => r.slice()), s.max]), t0 = trig.slice();
    for (;;) {
      let want = null, i = 0;
      ctx.UrlFetchApp = { fetch(u, o) { if (i < saved.length) { const r = saved[i++]; return { getResponseCode: () => r.code, getContentText: () => JSON.stringify(r.body) }; } want = JSON.parse(o.payload); throw new Error('รอ'); } };
      let err = null; try { ctx[fn](); } catch (e) { err = e; }
      if (!want) { if (err) throw err; return snap(); }
      saved.push(await api(want));
      for (const k of Object.keys(props)) delete props[k]; Object.assign(props, p0);
      sheets.splice(0, sheets.length, ...s0.map(([s, c, m]) => { s.c = c.map(r => r.slice()); s.max = m; return s; }));
      trig.splice(0, trig.length, ...t0);
    }
  };
  return { run, trig, get: n => (sheets.find(s => s.name === n) || { c: [] }).c };
}
const at = (k, hm) => Date.parse(`${k}T${hm}:00+07:00`);
const att = (br, k, rows, u) => put(`b/${br}/att/${k}`, { date: k, m: k.slice(0, 7), branch: br, rows }, u);
const staff = (id, name, code) => ({ id, name, nick: name.slice(0, 4), pos: 'Picker', tel: '0812345678', off: '', d: Array(31).fill(code) });

test('กุญแจ: เฉพาะ HO ขอได้ อ่านผ่าน get ไม่ได้ และเปลี่ยนแล้วของเดิมใช้ไม่ได้', async () => {
  put('g/branches', { list: [{ id: 'rama2', name: 'พระราม2', supPin: '111111', kioskPin: '222222' }] });
  assert.equal((await api({ op: 'sheetlog', key: '' })).code, 401);
  assert.equal((await api({ op: 'sheetlog' })).code, 401);
  assert.equal((await api({ op: 'sheetkey' }, '111111')).code, 403);
  assert.equal((await api({ op: 'sheetkey' }, 'nope')).code, 401);
  const k1 = (await api({ op: 'sheetkey' }, 'HO1234')).body.key;
  assert.equal((await api({ op: 'sheetkey' }, 'HO1234')).body.key, k1);
  assert.equal((await api({ op: 'get', path: 'g/sheetlog' }, 'HO1234')).code, 403);
  assert.equal((await api({ op: 'sheetlog', key: k1 })).code, 200);
  const k2 = (await api({ op: 'sheetkey', renew: true }, 'HO1234')).body.key;
  assert.notEqual(k1, k2);
  assert.equal((await api({ op: 'sheetlog', key: k1 })).code, 401);
  assert.equal((await api({ op: 'sheetlog', key: k2, since: { t: 'x),path.eq.(', p: '' } })).code, 400);
});

test('ลงชีตครบ ไม่ซ้ำ แก้เวลา เปลี่ยนรหัส และชื่อที่เป็นสูตร', async () => {
  put('b/rama2/roster/2026-12', { month: '2026-12', at: 1, staff: [staff('20000001', 'สมชาย ใจดี', '8'), staff('20000002', 'สมหญิง ดีใจ', '21')], alias: {} });
  put('b/rama2/people', { list: { 'D-0001': { type: 'รายวัน', pos: 'Loader', name: '=IMPORTXML("http://x")', nick: '+เอ' } } });
  const K = '2026-12-20';
  // เอกสารเก่า 70 วัน เวลาบันทึกเท่ากันหมด (ย้ายข้อมูลพร้อมกัน) ต้องแบ่งหน้าได้ครบ
  for (let i = 1; i <= 70; i++) { const d = new Date(Date.UTC(2026, 8, i)).toISOString().slice(0, 10); att('rama2', d, { 20000001: { in: at(d, '08:00'), out: at(d, '17:00') } }, '2026-12-15T00:00:00.123456+00:00'); }
  att('rama2', K, { 20000001: { in: at(K, '08:20'), bs: at(K, '12:00'), be: at(K, '13:00'), out: at(K, '18:00'), via: 'qr', viaOut: 'qr' }, 'D-0001': { in: at(K, '09:00'), via: 'qr' }, 20000002: { abs: { reason: 'ลาป่วย' } } });
  const G = gas((await api({ op: 'sheetkey' }, 'HO1234')).body.key);
  await G.run('setup'); await G.run('setup');
  assert.equal(G.trig.length, 1);
  assert.equal(['09', '10', '11'].reduce((n, m) => n + G.get('รายวัน 2026-' + m).length - 1, 0), 70);
  assert.equal(['09', '10', '11'].reduce((n, m) => n + G.get('Log 2026-' + m).length - 1, 0), 140);
  const D = () => G.get('รายวัน 2026-12'), L = () => G.get('Log 2026-12'), row = e => D().find(r => r[2] === e);
  assert.equal(D().length, 4); assert.equal(L().length, 6);
  const a = row('20000001');
  assert.deepEqual([a[1], a[4], a[7], a[12], a[13], a[14]], ['พระราม2', 'สมชาย ใจดี', '08:00-17:00', 8 + 40 / 60, 20, 'สาย']);
  assert.equal(+a[8], at(K, '08:20'));
  assert.equal(row('20000002')[14], 'ลาป่วย');
  assert.equal(row('D-0001')[4], '=IMPORTXML("http://x")'); assert.equal(row('D-0001')[14], 'นอกตาราง');
  // ไม่มีอะไรเปลี่ยน = ไม่มีแถวใหม่
  await G.run('sync'); assert.equal(L().length, 6);
  // หัวหน้าแก้เวลา + มีคนใหม่
  const cur = DB.get('b/rama2/att/' + K).data.rows;
  att('rama2', K, { ...cur, 20000001: { ...cur[20000001], out: at(K, '18:30'), via: 'manual' }, 'D-0001': { ...cur['D-0001'], out: at(K, '18:00'), viaOut: 'kiosk' } });
  await G.run('sync');
  assert.equal(D().length, 4); assert.equal(L().length, 8);
  const ed = L().find(r => r[7] === 'แก้ไขเวลาออกงาน');
  assert.equal(ed[9], 'เดิม 18:00 เป็น 18:30'); assert.equal(+row('20000001')[11], at(K, '18:30'));
  // แก้รหัสพนักงานในตารางกะ: เวลาย้ายไปรหัสใหม่ แถวเดิมถูกยกเลิก
  const { 'D-0001': old, ...rest } = DB.get('b/rama2/att/' + K).data.rows;
  att('rama2', K, { ...rest, 20000009: old });
  await G.run('sync');
  assert.equal(row('D-0001')[14], 'ยกเลิก'); assert.equal(+row('20000009')[8], at(K, '09:00'));
  const n = L().length; await G.run('sync'); assert.equal(L().length, n);
  // กุญแจถูกเปลี่ยน: โยน error และขึ้นที่แท็บสถานะ
  assert.equal(G.get('สถานะ')[2][1], 'ทำงานปกติ');
  await api({ op: 'sheetkey', renew: true }, 'HO1234');
  await assert.rejects(G.run('sync'), /กุญแจ/);
  assert.match(G.get('สถานะ')[2][1], /ผิดพลาด/);
});

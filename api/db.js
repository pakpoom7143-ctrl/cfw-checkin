// API กลางระหว่างหน้าเว็บกับ Supabase
import crypto from 'node:crypto';
import fs from 'node:fs';
import { normStaff, repairStaff, aliasRows, linkIds, nameKey, rosterGaps } from '../lib/roster.js';
// สิทธิ์: admin (ACCESS_CODE ใน Vercel = HO) | sup (PIN หัวหน้าสาขา หรือรหัส HR สาขา สิทธิ์เท่ากัน) | kiosk (PIN จุดลงเวลาของสาขา)
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const CODE = process.env.ACCESS_CODE || '';
const B = '[a-z0-9-]{1,24}';
const PATH_RE = new RegExp(`^(g/(branches|settings)|b/${B}/(att/\\d{4}-\\d{2}-\\d{2}|roster/\\d{4}-\\d{2}|people))$`);
const EMP_RE = /^[A-Za-z0-9฀-๿_.-]{1,40}$/;

async function sb(path, init = {}) {
  const r = await fetch(URL_ + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error('supabase ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
async function getDoc(path) {
  const rows = await sb('kv?select=data&path=eq.' + encodeURIComponent(path));
  return rows && rows[0] ? rows[0].data : null;
}
const merge = (path, data) => sb('rpc/kv_merge', { method: 'POST', body: JSON.stringify({ p_path: path, p_patch: data }) });
const setDoc = (path, data) => sb('kv?on_conflict=path', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ path, data, updated_at: new Date().toISOString() }) });
// แก้ g/branches แบบไม่ทับกัน: เขียนได้เฉพาะเมื่อยังเป็นฉบับที่เพิ่งอ่าน ถ้ามีคนแก้แทรกให้อ่านใหม่แล้วคิดใหม่ (fn คืน { list } หรือ { error })
async function editBranches(fn) {
  const at = 'kv?path=eq.' + encodeURIComponent('g/branches');
  for (let i = 0; i < 5; i++) {
    const row = ((await sb(at + '&select=data,updated_at')) || [])[0], data = (row && row.data) || {};
    const r = fn(Array.isArray(data.list) ? data.list : []);
    if (r.error) return r;
    if (!row) { await setDoc('g/branches', { list: r.list }); return r; }
    const done = await sb(at + '&select=path&updated_at=eq.' + encodeURIComponent(row.updated_at), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ data: { ...data, list: r.list }, updated_at: new Date().toISOString() }) });
    if (done && done.length) return r;
  }
  return { status: 409, error: 'มีคนบันทึกพร้อมกัน ลองอีกครั้ง' };
}
// รหัสที่สาขาเปลี่ยนเองได้: ช่องในข้อมูลสาขา และช่องเก็บเวลาที่เปลี่ยน
const PIN_OF = { sup: ['supPin', 'supAt'], hr: ['hrPin', 'hrAt'] };
const HR_RE = /^HRM\d{3}-[A-Z0-9]{6,20}$/;
const upper = v => String(v || '').toUpperCase();
const pinsOf = b => [b.supPin, b.hrPin, b.kioskPin].filter(Boolean).map(upper);
// เดาง่าย: ตัวเดียวซ้ำทั้งหมด หรือเลขเรียงกัน เช่น 123456 / 987654
const weakPin = p => /^(.)\1*$/.test(p) || '01234567890'.includes(p) || '09876543210'.includes(p);
const publicBranch = b => ({ id: b.id, name: b.name, lat: b.lat, lng: b.lng, radius: b.radius, geo: !!b.geo });
function distM(a, b, c, d) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}


// ---------- เวลาไทย / ตารางกะ (ใช้กับการสแกน QR) ----------
const TZ = 7 * 3600e3;
const bkKey = t => new Date(t + TZ).toISOString().slice(0, 10);
const addK = (k, n) => bkKey(Date.parse(k + 'T12:00:00+07:00') + n * 864e5);
const sStart = (k, h) => Date.parse(k + 'T00:00:00+07:00') + h * 36e5;
const startOf = c => { const m = /^\**W?(\d{1,2})$/.exec(String(c || '').trim()); return m ? +m[1] : null; };
const hmTH = t => new Date(t).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });
const TYPES = ['ประจำ', 'สัญญา', 'รายวัน'];
let DEF_ROSTER = null;
try { DEF_ROSTER = JSON.parse(fs.readFileSync(new URL('../src/roster-cfw-2026-12.json', import.meta.url), 'utf8')); } catch { DEF_ROSTER = null; }
// QR เปลี่ยนทุก 30 วินาที รับรหัสย้อนหลังได้ 2 นาที (เผื่อคนกรอกข้อมูลครั้งแรก)
const SLOT = 30000;
const slotOf = t => Math.floor(t / SLOT);
const qrTok = (br, s) => crypto.createHmac('sha256', KEY + '|qr').update(br + '|' + s).digest('base64url').slice(0, 12);
function qrOk(br, t) { const s = slotOf(Date.now()); for (let i = 0; i <= 4; i++) if (t === qrTok(br, s - i)) return true; return false; }
async function getRoster(br, m) {
  const d = await getDoc(`b/${br}/roster/${m}`);
  if (d && Array.isArray(d.staff)) return linkIds(normStaff(d.staff, m), await peopleFor(br, d.staff)).list;
  return br === 'cfw' && m === '2026-12' && Array.isArray(DEF_ROSTER) ? DEF_ROSTER : [];
}
// คนที่หัวหน้าลบออกจากทะเบียน: เก็บไว้พร้อมเวลาที่ลบ (del) เพื่อให้รายงานเก่ายังมีชื่อ กู้คืนได้ และรหัส D- ไม่ถูกใช้ซ้ำ
const splitPeople = list => { const live = {}, gone = {}; for (const [id, p] of Object.entries(list || {})) if (p) (p.del ? gone : live)[id] = p; return { live, gone }; };
// ตารางที่เคยบันทึกแบบคอลัมน์เลื่อน: ส่งออกแบบซ่อมแล้ว พร้อม fix บอกหน้าเว็บให้เตือนอัปโหลดใหม่
async function peopleFor(br, staff) { // อ่านทะเบียนคนเฉพาะเมื่อมีคนที่ช่องรหัสว่าง
  return staff.some(s => !s.id || String(s.id).startsWith('X-')) ? splitPeople(((await getDoc(`b/${br}/people`)) || {}).list).live : null;
}
async function fixRoster(d, m, br) {
  if (!d || !Array.isArray(d.staff)) return d;
  const { fix } = repairStaff(d.staff, m), q = linkIds(normStaff(d.staff, m), await peopleFor(br, d.staff));
  return { ...d, staff: q.list, ...(fix ? { fix } : {}), ...(Object.keys(q.links).length ? { links: q.links } : {}) };
}
// รหัสผิดที่เคยใช้เช็คอิน -> รหัสพนักงานจริง (ตารางที่บันทึกใหม่เก็บ alias ไว้ในตัว ตารางเก่าคำนวณครั้งเดียวต่อเวอร์ชัน)
const AL = new Map();
async function aliasOf(br, m) {
  const p = `b/${br}/roster/${m}`, c = AL.get(p), now = Date.now();
  if (c && now - c.t < 60000) return c.alias;
  const rows = await sb('kv?select=at:data->>at,alias:data->alias&path=eq.' + encodeURIComponent(p));
  const r = rows && rows[0], at = r ? String(r.at || '') : null;
  let base = null, staff = [];
  if (r && c && c.at === at) ({ base, staff } = c);
  else if (r) { const s = ((await getDoc(p)) || {}).staff || []; base = r.alias || repairStaff(s, m).alias; staff = normStaff(s, m); }
  const alias = r ? { ...linkIds(staff, await peopleFor(br, staff)).links, ...base } : null;
  AL.set(p, { t: now, at, alias, base, staff });
  return alias;
}
async function fixAtt(path, d) {
  if (!d || !d.rows) return d;
  const [, br, , k] = path.split('/');
  return { ...d, rows: aliasRows(d.rows, await aliasOf(br, k.slice(0, 7))) };
}
// บันทึกว่าตารางกะถูกอัปโหลด/บันทึกเมื่อไหร่ โดยใคร: log = [{at, by, src: file|web, n, p}] เก่าไปใหม่ (p = อาจมีการบันทึกก่อนหน้าที่ไม่มีหลักฐาน)
const BAK_FROM = Date.parse('2026-12-23T00:00:00+07:00'); // ตั้งแต่วันนี้ การบันทึกทับทุกครั้งมีสำเนา rosterbak
const LOG_MAX = 30;
const logItem = (d, src) => ({ at: +d.at || 0, by: d.by || '', src, n: (d.staff || []).length });
function rosterLog(cur, bak) {
  if (!cur || !Array.isArray(cur.staff)) return [];
  if (Array.isArray(cur.log) && cur.log.length) return cur.log;
  const log = [...(bak && Array.isArray(bak.staff) ? [logItem(bak, '')] : []), logItem(cur, '')];
  if (log.length > 1 || log[0].at < BAK_FROM) log[0].p = 1;
  return log;
}
async function getMany(paths) {
  if (!paths.length) return {};
  const rows = await sb('kv?select=path,data&path=in.(' + paths.map(p => encodeURIComponent('"' + p + '"')).join(',') + ')');
  const o = {}; for (const r of rows || []) o[r.path] = await fixAtt(r.path, r.data); return o;
}
// ดูว่ากดครั้งนี้คือ เข้างาน หรือ ออกงาน (เหมือนหน้าจุดลงเวลา)
async function personState(br, emp, now) {
  const t = bkKey(now), y = addK(t, -1), L = 9;
  const ms = [...new Set([t.slice(0, 7), y.slice(0, 7)])];
  const [rs, docs, st, ppl] = await Promise.all([
    Promise.all(ms.map(m => getRoster(br, m))),
    getMany([`b/${br}/att/${t}`, `b/${br}/att/${y}`]), getDoc('g/settings'), getDoc(`b/${br}/people`)]);
  const len = +((st || {}).len) || L, grace = +((st || {}).grace ?? 5);
  const roster = {}; ms.forEach((m, i) => { roster[m] = rs[i]; });
  const staff = rs.flat().find(s => s.id === emp) || null;
  const codeOf = k => { const s = (roster[k.slice(0, 7)] || []).find(x => x.id === emp); return s ? (s.d[+k.slice(8) - 1] || '') : ''; };
  const rowOf = k => (((docs[`b/${br}/att/${k}`] || {}).rows) || {})[emp] || null;
  const th = startOf(codeOf(t)), tst = th == null ? null : sStart(t, th);
  let d = null;
  for (const k of [t, y]) { const r = rowOf(k); if (r && r.in && !r.out) { const h = startOf(codeOf(k)); const en = h == null ? r.in + len * 36e5 : sStart(k, h) + len * 36e5; if (now < en + 3 * 36e5 && (k === t || tst == null || now < tst - 2 * 36e5)) { d = { act: 'out', k, h, r }; break; } } }
  if (!d) for (const k of [t, y]) { const h = startOf(codeOf(k)); if (h == null) continue; const s0 = sStart(k, h); if (now >= s0 - 4 * 36e5 && now <= s0 + len * 36e5) { const r = rowOf(k); d = r && r.in && r.out ? { act: 'done', k, h, r } : { act: 'in', k, h, r }; break; } }
  // ไม่มีกะในตาราง (รายวัน) กะข้ามคืนที่ลงครบแล้ว: ยังไม่พ้นช่วงกะ = จบแล้ว ไม่เปิดรอบใหม่
  if (!d && tst == null && !(rowOf(t) || {}).in) { const r = rowOf(y); if (r && r.in && r.out && startOf(codeOf(y)) == null && now <= r.in + len * 36e5) d = { act: 'done', k: y, h: null, r }; }
  if (!d) { const r = rowOf(t); d = r && r.in && r.out ? { act: 'done', k: t, h: null, r } : { act: 'in', k: t, h: null, r }; }
  const p = ((ppl || {}).list || {})[emp] || null;
  const prof = p && p.del && d.act !== 'out' ? null : p; // ถูกลบระหว่างอยู่ในงาน: ยังกดพัก/ออกงานของรอบนี้ได้
  return { ...d, len, grace, staff, prof, codeOf };
}
function profileOut(emp, s) {
  const p = s.prof || {}, r = s.staff;
  return { emp, nick: (r && r.nick) || p.nick || '', name: (r && r.name) || p.name || '', pos: (r && r.pos) || p.pos || '', type: p.type || (emp.startsWith('D-') ? 'รายวัน' : 'ประจำ'), inRoster: !!r };
}
async function history(br, emp, now, s) {
  const t = bkKey(now), ks = Array.from({ length: 7 }, (_, i) => addK(t, -i));
  const ms = [...new Set(ks.map(k => k.slice(0, 7)))];
  const [docs, rs] = await Promise.all([getMany(ks.map(k => `b/${br}/att/${k}`)), Promise.all(ms.map(m => getRoster(br, m)))]);
  const ro = {}; ms.forEach((m, i) => { ro[m] = rs[i]; });
  return ks.map(k => {
    const st = (ro[k.slice(0, 7)] || []).find(x => x.id === emp); const code = st ? (st.d[+k.slice(8) - 1] || '') : '';
    const r = ((docs[`b/${br}/att/${k}`] || {}).rows || {})[emp] || {}; const h = startOf(code);
    const late = r.in && h != null ? Math.round((r.in - sStart(k, h)) / 6e4) : null;
    return { k, code, in: r.in || null, out: r.out || null, late: late != null && late > s.grace ? late : 0 };
  });
}

// ---------- ส่ง log ให้ Google Sheet (สคริปต์ sheet-log/Code.gs มาดึงทุก 5 นาที) ----------
// กุญแจอ่านอย่างเดียว เก็บที่ g/sheetlog ซึ่งไม่อยู่ใน PATH_RE หน้าเว็บจึงอ่านตรงไม่ได้
const SHEET_PAGE = 30;
const same = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };
const VIA = { qr: 'QR มือถือ', kiosk: 'จุดลงเวลา', sup: 'หัวหน้าสาขา', hr: 'HR สาขา', admin: 'HO', manual: 'แก้ไขด้วยมือ' };
const p2 = n => String(n).padStart(2, '0');
function sheetRow(emp, r, k, s, prof, len, grace) {
  const code = s ? String(s.d[+k.slice(8) - 1] || '') : '', h = startOf(code), ab = r.abs || {}, st0 = h == null ? null : sStart(k, h);
  const min = r.in && st0 != null ? Math.round((r.in - st0) / 6e4) : 0;
  // เกณฑ์เดียวกับหน้า Report
  const st = ab.reason === 'สลับกะ' || (r.in && st0 != null && Math.abs(r.in - st0) > 3 * 36e5) ? 'สลับกะ'
    : !r.in ? ab.reason || '' : h == null ? 'นอกตาราง' : r.in - st0 > grace * 6e4 ? 'สาย' : 'ปกติ';
  const bk = r.bs ? Math.max(0, (r.be || r.out || r.bs) - r.bs) : 0;
  return {
    e: emp, nick: (s && s.nick) || prof.nick || r.nick || '', name: (s && s.name) || prof.name || r.name || '', pos: (s && s.pos) || prof.pos || r.pos || '',
    type: r.type || prof.type || (emp.startsWith('D-') ? 'รายวัน' : 'ประจำ'),
    shift: h == null ? code : p2(h) + ':00-' + p2((h + len) % 24) + ':00',
    in: r.in || null, bs: r.bs || null, be: r.be || null, out: r.out || null,
    work: r.in && r.out ? Math.min(1200, Math.round(Math.max(0, r.out - r.in - bk) / 6e4)) : null,
    late: st === 'สาย' ? min : 0, st, note: [st === ab.reason ? '' : ab.reason, r.note, ab.note].filter(Boolean).join(' / '),
    via: VIA[r.via] || '', viaOut: r.via === 'manual' ? VIA.manual : VIA[r.viaOut] || '',
  };
}
async function sheetLog(since) {
  let q = 'kv?select=path,data,updated_at&path=like.b/*/att/*&order=updated_at.asc,path.asc&limit=' + SHEET_PAGE;
  if (since) { const t = encodeURIComponent('"' + since.t + '"'); q += since.p ? `&or=(updated_at.gt.${t},and(updated_at.eq.${t},path.gt.${encodeURIComponent('"' + since.p + '"')}))` : '&updated_at=gte.' + encodeURIComponent(since.t); }
  const [rows, st, brs] = await Promise.all([sb(q), getDoc('g/settings'), getDoc('g/branches')]);
  const len = +((st || {}).len) || 9, grace = +((st || {}).grace ?? 5), names = {}, C = new Map();
  for (const x of (brs || {}).list || []) names[x.id] = x.name || x.id;
  const once = (k, f) => { if (!C.has(k)) C.set(k, f()); return C.get(k); };
  const docs = await Promise.all((rows || []).map(async x => {
    const [, br, , k] = x.path.split('/'), m = k.slice(0, 7);
    await once('a' + br + m, () => aliasOf(br, m));
    const [d, ro, ppl] = await Promise.all([fixAtt(x.path, x.data), once('r' + br + m, async () => new Map((await getRoster(br, m)).map(s => [s.id, s]))), once('p' + br, async () => ((await getDoc(`b/${br}/people`)) || {}).list || {})]);
    const list = Object.entries((d || {}).rows || {}).filter(([, r]) => r && (r.in || r.bs || r.be || r.out || r.note || (r.abs || {}).reason));
    return { b: br, name: names[br] || br, k, rows: list.map(([e, r]) => sheetRow(e, r, k, ro.get(e), ppl[e] || {}, len, grace)) };
  }));
  const last = rows && rows[rows.length - 1];
  return { docs, next: last ? { t: last.updated_at, p: last.path } : null, more: (rows || []).length === SHEET_PAGE };
}

// by = ชื่อผู้ทำที่เก็บในบันทึก: HR ใช้สิทธิ์ sup แต่ประวัติต้องแยกจากหัวหน้าได้
async function auth(code) {
  if (!code) return null;
  if (code === CODE) return { role: 'admin', by: 'admin', branch: null };
  const doc = await getDoc('g/branches');
  for (const b of (doc && doc.list) || []) {
    if (b.supPin && code === b.supPin) return { role: 'sup', by: 'sup', branch: b.id };
    if (b.hrPin && code.toUpperCase() === b.hrPin.toUpperCase()) return { role: 'sup', by: 'hr', branch: b.id };
    if (b.kioskPin && code === b.kioskPin) return { role: 'kiosk', by: 'kiosk', branch: b.id };
  }
  return null;
}
const branchOf = p => (p.startsWith('b/') ? p.split('/')[1] : null);
function canRead(u, p) { return u.role === 'admin' || p.startsWith('g/') || branchOf(p) === u.branch; }
function canWrite(u, p) { return u.role === 'admin' || (u.role === 'sup' && branchOf(p) === u.branch); }

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!URL_ || !KEY || !CODE) return res.status(500).json({ error: 'ยังไม่ได้ตั้งค่า Environment Variables' });
  let b;
  try { b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ error: 'bad json' }); }
  try {

    // ---------- ช่องทางสาธารณะ: มือถือพนักงานที่สแกน QR หน้าประตู (ไม่ต้องใช้รหัส) ----------
    if (b.op === 'scan' || b.op === 'self') {
      const br = String(b.b || ''), tk = String(b.t || '');
      if (!new RegExp('^' + B + '$').test(br)) return res.status(400).json({ error: 'QR ไม่ถูกต้อง', code: 'qr' });
      const list = ((await getDoc('g/branches')) || {}).list || [];
      const conf = list.find(x => x.id === br) || (br === 'cfw' && !list.length ? { id: 'cfw', name: 'Fulfilment CFW' } : null);
      if (!conf) return res.status(400).json({ error: 'ไม่พบสาขานี้', code: 'qr' });
      if (!qrOk(br, tk)) return res.status(403).json({ error: 'QR หมดอายุ สแกนใหม่ที่หน้าจอหน้าประตู', code: 'qr' });
      const now = Date.now();
      const st = (await getDoc('g/settings')) || {};
      const positions = (st.positions || []).filter(p => String(p.kw).trim() !== '*').map(p => p.name);
      const base = { branch: { id: br, name: conf.name || br }, positions: positions.length ? positions : ['Picker', 'Loader', 'Planner/Sup', 'Support'], now };
      let emp = String(b.emp || '');
      if (b.op === 'scan') {
        if (!emp) return res.json(base);
        if (!EMP_RE.test(emp)) return res.status(400).json({ error: 'รหัสไม่ถูกต้อง' });
        const s = await personState(br, emp, now);
        if (!s.staff && !s.prof) return res.json({ ...base, me: null, unknown: true });
        return res.json({ ...base, me: profileOut(emp, s), next: { act: s.act, k: s.k, h: s.h, in: (s.r || {}).in || null, out: (s.r || {}).out || null, bs: (s.r || {}).bs || null, be: (s.r || {}).be || null, len: s.len }, hist: await history(br, emp, now, s) });
      }
      // op self: ลงชื่อครั้งแรก (ถ้ามี reg) แล้วลงเวลา
      const reg = b.reg && typeof b.reg === 'object' ? b.reg : null;
      const clean = v => String(v || '').replace(/[<>]/g, '').trim().slice(0, 60);
      let regRec = null;
      if (reg) {
        const type = TYPES.includes(reg.type) ? reg.type : null, pos = clean(reg.pos);
        if (!type || !pos) return res.status(400).json({ error: 'เลือกประเภทและตำแหน่งก่อน' });
        if (type === 'รายวัน') {
          const name = clean(reg.name); if (name.length < 2) return res.status(400).json({ error: 'ใส่ชื่อ-นามสกุลก่อน' });
          const ppl = (await getDoc(`b/${br}/people`)) || {}; let seq = +ppl.seq || 0;
          do { seq++; emp = 'D-' + String(seq).padStart(4, '0'); } while ((ppl.list || {})[emp]);
          regRec = { type, pos, name, nick: clean(reg.nick) || name.split(' ')[0], at: now };
          await merge(`b/${br}/people`, { seq, list: { [emp]: regRec } });
        } else {
          emp = String(reg.emp || '').trim(); const nick = clean(reg.nick);
          if (!/^\d{8}$/.test(emp)) return res.status(400).json({ error: 'รหัสพนักงานต้องเป็นตัวเลข 8 หลัก' });
          if (!nick) return res.status(400).json({ error: 'ใส่ชื่อเล่นก่อน' });
          regRec = { type, pos, nick, at: now, del: null, delBy: null }; // ลงทะเบียนใหม่หลังถูกลบ = กลับมาใช้งานได้
          await merge(`b/${br}/people`, { list: { [emp]: regRec } });
        }
      }
      if (!EMP_RE.test(emp)) return res.status(400).json({ error: 'ยังไม่ได้ลงชื่อ' });
      const s = await personState(br, emp, now);
      if (!s.staff && !s.prof) return res.status(404).json({ error: 'ไม่พบข้อมูลของคุณ ลงชื่อใหม่อีกครั้ง', code: 'reg' });
      const want = ['bs', 'be'].includes(b.act) ? b.act : null;
      if (want) {
        const r0 = s.r || {};
        if (s.act !== 'out' || !r0.in) return res.status(409).json({ error: 'ยังไม่ได้เข้างาน' });
        if (want === 'bs' && r0.bs) return res.status(409).json({ error: 'พักไปแล้วเวลา ' + hmTH(r0.bs) + (r0.be ? ' (กลับแล้ว ' + hmTH(r0.be) + ')' : '') });
        if (want === 'be' && (!r0.bs || r0.be)) return res.status(409).json({ error: r0.be ? 'กลับจากพักแล้วเวลา ' + hmTH(r0.be) : 'ยังไม่ได้กดพัก' });
        await merge(`b/${br}/att/${s.k}`, { date: s.k, m: s.k.slice(0, 7), branch: br, rows: { [emp]: { [want]: now } } });
        const me = profileOut(emp, s);
        return res.json({ ok: true, emp, me, act: want, t: now, h: s.h, len: s.len, in: r0.in, bs: want === 'bs' ? now : r0.bs, be: want === 'be' ? now : null, branch: base.branch });
      }
      if (s.act === 'done') return res.status(409).json({ error: 'วันนี้ลงเวลาครบแล้ว เข้า ' + hmTH(s.r.in) + ' ออก ' + hmTH(s.r.out) });
      if (s.act === 'in' && s.r && s.r.in) return res.status(409).json({ error: 'เข้างานไปแล้วเวลา ' + hmTH(s.r.in) + ' ให้หัวหน้าแก้เวลาออกงาน' });
      const me = profileOut(emp, s);
      const rec = s.act === 'in'
        ? { in: now, via: 'qr', type: me.type, pos: me.pos, nick: me.nick, ...(me.name ? { name: me.name } : {}), ...(s.h == null ? { off: true } : {}) }
        : { out: now, viaOut: 'qr', ...(s.r && s.r.bs && !s.r.be ? { be: now } : {}) };
      await merge(`b/${br}/att/${s.k}`, { date: s.k, m: s.k.slice(0, 7), branch: br, rows: { [emp]: rec } });
      const late = s.act === 'in' && s.h != null ? Math.round((now - sStart(s.k, s.h)) / 6e4) : null;
      const bk = s.r && s.r.bs ? Math.max(0, (s.r.be || now) - s.r.bs) : 0;
      const worked = s.act === 'out' ? Math.round(Math.max(0, now - s.r.in - bk) / 6e4) : null;
      return res.json({ ok: true, emp, me, act: s.act, t: now, h: s.h, len: s.len, late: late != null && late > s.grace ? late : 0, worked, branch: base.branch });
    }
    // ---------- Google Sheet มาดึง log (ใช้กุญแจของตัวเอง ไม่ใช่รหัสเข้าเว็บ) ----------
    if (b.op === 'sheetlog') {
      const k = ((await getDoc('g/sheetlog')) || {}).key;
      if (!k || !same(k, b.key || '')) return res.status(401).json({ error: 'กุญแจ Google Sheet ใช้ไม่ได้แล้ว คัดลอกสคริปต์ใหม่จากหน้า Setup' });
      const s = b.since || null;
      if (s && (!/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(s.t || '') || !/^[a-z0-9\/-]{0,60}$/.test(s.p || ''))) return res.status(400).json({ error: 'bad request' });
      return res.json(await sheetLog(s));
    }
    const u = await auth(String(req.headers['x-access-code'] || ''));
    if (!u) return res.status(401).json({ error: 'รหัสเข้าใช้ไม่ถูกต้อง' });

    if (b.op === 'ping') {
      const [br, st] = await Promise.all([getDoc('g/branches'), getDoc('g/settings')]);
      const list = (br && br.list) || [];
      return res.json({ role: u.role, by: u.by, branch: u.branch, now: Date.now(), settings: st || {},
        branches: u.role === 'admin' ? list : list.filter(x => x.id === u.branch).map(publicBranch) });
    }

    if (b.op === 'chpin') { // หัวหน้าสาขา / HR เปลี่ยนรหัสของตัวเอง ยืนยันด้วยรหัสเดิม มีผลทันที
      const F = u.role === 'sup' && PIN_OF[u.by];
      if (!F) return res.status(403).json({ error: 'รหัสนี้เปลี่ยนเองไม่ได้ ให้ HO เปลี่ยนให้' });
      const [pin, at] = F, hr = u.by === 'hr', old = String(b.old || '').trim(), raw = String(b.next || '').trim(), next = hr ? raw.toUpperCase() : raw;
      const r = await editBranches(list => {
        const me = list.find(x => x.id === u.branch), cur = (me && me[pin]) || '';
        if (!cur || (hr ? upper(old) !== upper(cur) : old !== cur)) return { status: 400, error: 'รหัสเดิมไม่ถูกต้อง' };
        if (hr ? !HR_RE.test(next) || next.slice(0, 7) !== upper(cur).slice(0, 7) : !/^[A-Za-z0-9]{6,20}$/.test(next)) return { status: 400, error: 'รหัสใหม่ต้องเป็นตัวอักษรอังกฤษหรือตัวเลข 6-20 ตัว ไม่เว้นวรรค' };
        if (upper(next) === upper(cur)) return { status: 400, error: 'รหัสใหม่ต้องไม่ซ้ำกับรหัสเดิม' };
        // ใช้ข้อความเดียวกันทั้งเดาง่ายและซ้ำกับคนอื่น เพื่อไม่บอกใบ้ว่ารหัสนี้มีสาขาอื่นใช้อยู่
        if (weakPin(hr ? next.slice(7) : next) || upper(next) === upper(CODE) || list.some(x => pinsOf(x).includes(upper(next)))) return { status: 400, error: 'รหัสนี้ใช้ไม่ได้ กรุณาตั้งรหัสอื่นที่เดายากกว่านี้' };
        return { list: list.map(x => x === me ? { ...x, [pin]: next, [at]: Date.now() } : x) };
      });
      return r.error ? res.status(r.status).json({ error: r.error }) : res.json({ ok: true });
    }
    if (b.op === 'sheetkey') {
      if (u.role !== 'admin') return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
      let k = b.renew ? null : ((await getDoc('g/sheetlog')) || {}).key;
      if (!k) { k = crypto.randomBytes(32).toString('base64url'); await setDoc('g/sheetlog', { key: k, at: Date.now() }); }
      return res.json({ key: k });
    }
    if (b.op === 'qr') {
      const br = String(b.branch || '');
      if (u.role !== 'admin' && br !== u.branch) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
      if (!new RegExp('^' + B + '$').test(br)) return res.status(400).json({ error: 'bad request' });
      const now = Date.now(), sl = slotOf(now);
      return res.json({ t: qrTok(br, sl), exp: (sl + 1) * SLOT, now });
    }
    if (b.op === 'get') {
      if (!PATH_RE.test(b.path || '') || !canRead(u, b.path)) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
      const [, , kind, sub] = b.path.split('/');
      if (kind === 'roster' && b.at) { // หน้าเว็บมีตารางอยู่แล้ว ถามแค่ว่ามีของใหม่กว่าไหม
        const v = await sb('kv?select=at:data->>at&path=eq.' + encodeURIComponent(b.path));
        if (v && v[0] && +v[0].at === +b.at) return res.json({ exists: true, same: true });
      }
      let data = await getDoc(b.path);
      if (kind === 'roster') data = await fixRoster(data, sub, b.path.split('/')[1]);
      if (kind === 'att') data = await fixAtt(b.path, data);
      if (kind === 'people' && data) { const { live, gone } = splitPeople(data.list); data = { ...data, list: live, gone }; }
      if (b.path === 'g/branches' && data && u.role !== 'admin') data = { list: (data.list || []).filter(x => x.id === u.branch).map(publicBranch) };
      return res.json(data ? { exists: true, data } : { exists: false });
    }
    if (b.op === 'set' || b.op === 'merge') {
      if (!PATH_RE.test(b.path || '') || typeof b.data !== 'object' || !b.data) return res.status(400).json({ error: 'bad request' });
      if (!canWrite(u, b.path)) return res.status(403).json({ error: 'ไม่มีสิทธิ์แก้ไข' });
      if (JSON.stringify(b.data).length > 300000) return res.status(413).json({ error: 'too large' });
      const [, br, kind, sub] = b.path.split('/');
      if (b.path === 'g/branches') {
        // base = รายชื่อสาขาตอนที่หน้า Setup โหลด: รหัสที่สาขาเปลี่ยนเองหลังจากนั้นต้องไม่ถูกทับด้วยค่าเก่าที่ค้างบนจอ
        if (b.op !== 'set' || !Array.isArray(b.data.list)) return res.status(400).json({ error: 'bad request' });
        if (!Array.isArray(b.base)) return res.status(409).json({ error: 'เว็บอัปเดตแล้ว กดรีเฟรชหน้านี้ก่อนบันทึก', code: 'stale' });
        const r = await editBranches(cur => {
          const kept = [], seen = new Set();
          const list = b.data.list.map(x => {
            const c = cur.find(y => y.id === x.id), o = b.base.find(y => y && y.id === x.id), n = { ...x };
            for (const [pin, at] of Object.values(PIN_OF)) {
              delete n[at];
              if (!c) continue;
              if (o && (x[pin] || '') === (o[pin] || '') && (c[pin] || '') !== (o[pin] || '')) { n[pin] = c[pin] || ''; kept.push(x.id); }
              if (c[at] && n[pin] === c[pin]) n[at] = c[at];
            }
            return n;
          });
          for (const x of list) for (const p of pinsOf(x)) { if (seen.has(p) || p === upper(CODE)) return { status: 409, error: 'รหัสซ้ำกัน (สาขา ' + x.id + ') ทุกรหัสต้องไม่ซ้ำกัน' }; seen.add(p); }
          return { list, kept: [...new Set(kept)] };
        });
        return r.error ? res.status(r.status).json({ error: r.error }) : res.json({ ok: true, list: r.list, kept: r.kept });
      }
      if (kind === 'roster') {
        if (b.op !== 'set' || !Array.isArray(b.data.staff) || !b.data.staff.length) return res.status(400).json({ error: 'ตารางกะว่าง' });
        const cur = await getDoc(b.path), cat = +(cur || {}).at || 0;
        // base = เวลาบันทึกของตารางที่หน้าเว็บเปิดอยู่ ถ้าไม่ตรงแปลว่ามีคนบันทึกใหม่ไปแล้ว ห้ามทับเงียบ ๆ
        if (b.base !== undefined && cur && cat !== +b.base) return res.status(409).json({ error: 'มีคนบันทึกตารางนี้ใหม่ไปแล้ว', code: 'stale', at: cat, by: cur.by || '' });
        const inc = repairStaff(b.data.staff, sub), staff = normStaff(inc.list, sub), ids = new Set(staff.map(s => s.id));
        if (ids.size !== staff.length) return res.status(400).json({ error: 'มีรหัสพนักงานซ้ำในตาราง แก้ให้ไม่ซ้ำก่อนบันทึก' });
        const alias = { ...((cur || {}).alias || {}), ...(cur ? repairStaff(cur.staff, sub).alias : {}), ...inc.alias };
        // คนที่เคยไม่มีรหัสแล้วเพิ่งใส่รหัส: เวลาที่ลงไว้เดิมตามไปที่รหัสจริง
        if (cur) for (const o of normStaff(cur.staff, sub)) if (o.id.startsWith('X-')) { const c = staff.filter(s => nameKey(s.name) && nameKey(s.name) === nameKey(o.name)); if (c.length === 1 && c[0].id !== o.id) alias[o.id] = c[0].id; }
        for (const a of Object.keys(alias)) if (ids.has(a)) delete alias[a];
        const at = Math.max(Date.now(), cat + 1);
        const bakPath = `b/${br}/rosterbak/${sub}`, log = rosterLog(cur, cur && !cur.log ? await getDoc(bakPath) : null);
        log.push(logItem({ at, by: u.by, staff }, b.data.src === 'file' ? 'file' : b.data.src === 'web' ? 'web' : ''));
        if (log.length > LOG_MAX) log.splice(1, log.length - LOG_MAX); // เก็บครั้งแรกไว้เสมอ
        if (cur) await setDoc(bakPath, cur); // สำเนาฉบับก่อนหน้า 1 ชุด
        await setDoc(b.path, { month: sub, branch: br, staff, alias, at, by: u.by, log });
        AL.delete(b.path);
        return res.json({ ok: true, at });
      }
      await (b.op === 'set' ? setDoc(b.path, b.data) : merge(b.path, b.data));
      return res.json({ ok: true });
    }
    if (b.op === 'person-del' || b.op === 'person-restore') { // ลบ/กู้คืนคนที่ลงทะเบียน (เวลาเข้า-ออกที่ลงไว้แล้วไม่ถูกแตะ)
      const br = String(b.branch || ''), emp = String(b.emp || ''), path = `b/${br}/people`;
      if (!PATH_RE.test(path) || !EMP_RE.test(emp)) return res.status(400).json({ error: 'bad request' });
      if (!canWrite(u, path)) return res.status(403).json({ error: 'ไม่มีสิทธิ์แก้ไข' });
      const list = ((await getDoc(path)) || {}).list || {};
      if (!Object.hasOwn(list, emp) || !list[emp]) return res.status(404).json({ error: 'ไม่พบคนนี้ในทะเบียน' });
      await merge(path, { list: { [emp]: b.op === 'person-del' ? { del: Date.now(), delBy: u.by } : { del: null, delBy: null } } });
      for (const k of AL.keys()) if (k.startsWith(`b/${br}/`)) AL.delete(k);
      return res.json({ ok: true });
    }
    if (b.op === 'rosterlog') { // สรุปว่าสาขาไหนมีตารางกะของเดือนนี้แล้ว อัปโหลดเมื่อไหร่ (HO ทุกสาขา · หัวหน้าเฉพาะสาขาตัวเอง)
      const m = String(b.month || '');
      if (!/^\d{4}-\d{2}$/.test(m)) return res.status(400).json({ error: 'bad request' });
      if (u.role !== 'admin' && u.role !== 'sup') return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
      const get = async (kind, mm) => Object.fromEntries((await sb(`kv?select=path,data&path=like.b/${u.role === 'admin' ? '*' : u.branch}/${kind}/${mm}`) || []).map(r => [r.path.split('/')[1], r.data]));
      const pm = addK(m + '-01', -1).slice(0, 7);
      const [cur, bak, prv] = await Promise.all([get('roster', m), get('rosterbak', m), get('roster', pm)]);
      const branches = {}, checks = {}, norm = (d, mm) => d && Array.isArray(d.staff) && d.staff.length ? normStaff(d.staff, mm) : null;
      for (const [br, d] of Object.entries(cur)) {
        const list = norm(d, m); if (!list) continue;
        branches[br] = rosterLog(d, bak[br]);
        const prev = norm(prv[br], pm) || (br === 'cfw' && pm === '2026-12' && Array.isArray(DEF_ROSTER) ? normStaff(DEF_ROSTER, pm) : null);
        checks[br] = rosterGaps(list, prev, m, pm, +d.at ? bkKey(+d.at) : '9999');
      }
      return res.json({ month: m, branches, checks });
    }
    if (b.op === 'list') {
      const kind = b.kind, br = b.branch === '*' ? '*' : String(b.branch || '');
      if (!['att', 'roster'].includes(kind) || (br !== '*' && !new RegExp('^' + B + '$').test(br))) return res.status(400).json({ error: 'bad request' });
      if (u.role !== 'admin' && br !== u.branch) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
      let q = 'kv?select=path,data&path=like.b/' + br + '/' + kind + '/*';
      if (/^\d{4}-\d{2}$/.test(b.month || '')) q += kind === 'att' ? '&data->>m=eq.' + b.month : '&path=like.*' + b.month;
      const rows = await sb(q);
      const docs = [];
      if (kind === 'att') await Promise.all([...new Set(rows.map(r => { const q = r.path.split('/'); return q[1] + '|' + q[3].slice(0, 7); }))].map(x => aliasOf(...x.split('|'))));
      for (const r of rows) docs.push({ path: r.path, data: kind === 'att' ? await fixAtt(r.path, r.data) : await fixRoster(r.data, r.path.split('/').pop(), r.path.split('/')[1]) });
      return res.json({ docs });
    }
    if (b.op === 'punch') {
      // ลงเวลาเข้า/ออก: เวลาใช้นาฬิกาเซิร์ฟเวอร์ และตรวจพื้นที่สาขา (ถ้าเปิดไว้)
      const br = String(b.branch || ''), k = String(b.k || ''), act = b.act; let emp = String(b.emp || '');
      if (u.role !== 'admin' && br !== u.branch) return res.status(403).json({ error: 'ไม่มีสิทธิ์ลงเวลาให้สาขาอื่น' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !EMP_RE.test(emp) || !['in', 'out', 'bs', 'be'].includes(act)) return res.status(400).json({ error: 'bad request' });
      const t = Date.now();
      if (Math.abs(t - Date.parse(k + 'T12:00:00+07:00')) > 40 * 3600e3) return res.status(400).json({ error: 'วันที่ไม่ตรงกับเวลาปัจจุบัน' });
      const list = ((await getDoc('g/branches')) || {}).list || [];
      const conf = list.find(x => x.id === br);
      if (!conf) return res.status(400).json({ error: 'ไม่พบสาขานี้ในระบบ' });
      let geo = null;
      // พักทานข้าว/กลับจากพัก ไม่ต้องตรวจ GPS (เช็คอินผ่านการตรวจแล้ว)
      if (conf.geo && conf.lat != null && conf.lng != null && (act === 'in' || act === 'out')) {
        const g = b.geo || {};
        if (typeof g.lat !== 'number' || typeof g.lng !== 'number') return res.status(400).json({ error: 'ต้องเปิดตำแหน่ง (GPS) ก่อนลงเวลา', code: 'geo' });
        const d = distM(conf.lat, conf.lng, g.lat, g.lng), acc = Math.min(Number(g.acc) || 0, 150);
        if (d - acc > (Number(conf.radius) || 200)) return res.status(403).json({ error: 'อยู่นอกพื้นที่สาขา (ห่าง ' + Math.round(d) + ' ม.)', code: 'geo' });
        geo = { d: Math.round(d), acc: Math.round(Number(g.acc) || 0) };
      }
      const path = `b/${br}/att/${k}`;
      emp = ((await aliasOf(br, k.slice(0, 7))) || {})[emp] || emp; // หน้าจอที่ยังเปิดตารางเก่าค้างอยู่
      const cur = (((await fixAtt(path, await getDoc(path))) || {}).rows || {})[emp] || {};
      if (act === 'in' && cur.in) return res.status(409).json({ error: 'เช็คอินไปแล้วเวลา ' + new Date(cur.in).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }) });
      if (act !== 'in' && (!cur.in || cur.out)) return res.status(409).json({ error: cur.out ? 'เช็คเอาท์ไปแล้ว' : 'ยังไม่ได้เช็คอิน' });
      if (act === 'bs' && cur.bs) return res.status(409).json({ error: 'พักไปแล้ว' });
      if (act === 'be' && (!cur.bs || cur.be)) return res.status(409).json({ error: cur.be ? 'กลับจากพักแล้ว' : 'ยังไม่ได้กดพัก' });
      const rec = act === 'in' ? { in: t, via: u.by, gin: geo } : act === 'out' ? { out: t, gout: geo, ...(cur.bs && !cur.be ? { be: t } : {}) } : { [act]: t };
      await merge(path, { date: k, m: k.slice(0, 7), branch: br, rows: { [emp]: rec } });
      return res.json({ ok: true, t });
    }
    return res.status(400).json({ error: 'unknown op' });
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e) });
  }
}

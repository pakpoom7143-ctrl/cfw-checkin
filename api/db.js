// API กลางระหว่างหน้าเว็บกับ Supabase
// สิทธิ์: admin (ACCESS_CODE ใน Vercel = HO) | sup (PIN หัวหน้าสาขา) | kiosk (PIN จุดลงเวลาของสาขา)
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const CODE = process.env.ACCESS_CODE || '';
const B = '[a-z0-9-]{1,24}';
const PATH_RE = new RegExp(`^(g/(branches|settings)|b/${B}/(att/\\d{4}-\\d{2}-\\d{2}|roster/\\d{4}-\\d{2}))$`);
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
const publicBranch = b => ({ id: b.id, name: b.name, lat: b.lat, lng: b.lng, radius: b.radius, geo: !!b.geo });
function distM(a, b, c, d) {
  const R = 6371000, r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function auth(code) {
  if (!code) return null;
  if (code === CODE) return { role: 'admin', branch: null };
  const doc = await getDoc('g/branches');
  for (const b of (doc && doc.list) || []) {
    if (b.supPin && code === b.supPin) return { role: 'sup', branch: b.id };
    if (b.kioskPin && code === b.kioskPin) return { role: 'kiosk', branch: b.id };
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
    const u = await auth(String(req.headers['x-access-code'] || ''));
    if (!u) return res.status(401).json({ error: 'รหัสเข้าใช้ไม่ถูกต้อง' });

    if (b.op === 'ping') {
      const [br, st] = await Promise.all([getDoc('g/branches'), getDoc('g/settings')]);
      const list = (br && br.list) || [];
      return res.json({ role: u.role, branch: u.branch, now: Date.now(), settings: st || {},
        branches: u.role === 'admin' ? list : list.filter(x => x.id === u.branch).map(publicBranch) });
    }
    if (b.op === 'get') {
      if (!PATH_RE.test(b.path || '') || !canRead(u, b.path)) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
      let data = await getDoc(b.path);
      if (b.path === 'g/branches' && data && u.role !== 'admin') data = { list: (data.list || []).filter(x => x.id === u.branch).map(publicBranch) };
      return res.json(data ? { exists: true, data } : { exists: false });
    }
    if (b.op === 'set' || b.op === 'merge') {
      if (!PATH_RE.test(b.path || '') || typeof b.data !== 'object' || !b.data) return res.status(400).json({ error: 'bad request' });
      if (!canWrite(u, b.path)) return res.status(403).json({ error: 'ไม่มีสิทธิ์แก้ไข' });
      if (JSON.stringify(b.data).length > 300000) return res.status(413).json({ error: 'too large' });
      await (b.op === 'set' ? setDoc(b.path, b.data) : merge(b.path, b.data));
      return res.json({ ok: true });
    }
    if (b.op === 'list') {
      const kind = b.kind, br = b.branch === '*' ? '*' : String(b.branch || '');
      if (!['att', 'roster'].includes(kind) || (br !== '*' && !new RegExp('^' + B + '$').test(br))) return res.status(400).json({ error: 'bad request' });
      if (u.role !== 'admin' && br !== u.branch) return res.status(403).json({ error: 'ไม่มีสิทธิ์' });
      let q = 'kv?select=path,data&path=like.b/' + br + '/' + kind + '/*';
      if (/^\d{4}-\d{2}$/.test(b.month || '')) q += kind === 'att' ? '&data->>m=eq.' + b.month : '&path=like.*' + b.month;
      const rows = await sb(q);
      return res.json({ docs: rows.map(r => ({ path: r.path, data: r.data })) });
    }
    if (b.op === 'punch') {
      // ลงเวลาเข้า/ออก: เวลาใช้นาฬิกาเซิร์ฟเวอร์ และตรวจพื้นที่สาขา (ถ้าเปิดไว้)
      const br = String(b.branch || ''), k = String(b.k || ''), emp = String(b.emp || ''), act = b.act;
      if (u.role !== 'admin' && br !== u.branch) return res.status(403).json({ error: 'ไม่มีสิทธิ์ลงเวลาให้สาขาอื่น' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !EMP_RE.test(emp) || !['in', 'out'].includes(act)) return res.status(400).json({ error: 'bad request' });
      const t = Date.now();
      if (Math.abs(t - Date.parse(k + 'T12:00:00+07:00')) > 40 * 3600e3) return res.status(400).json({ error: 'วันที่ไม่ตรงกับเวลาปัจจุบัน' });
      const list = ((await getDoc('g/branches')) || {}).list || [];
      const conf = list.find(x => x.id === br);
      if (!conf) return res.status(400).json({ error: 'ไม่พบสาขานี้ในระบบ' });
      let geo = null;
      if (conf.geo && conf.lat != null && conf.lng != null) {
        const g = b.geo || {};
        if (typeof g.lat !== 'number' || typeof g.lng !== 'number') return res.status(400).json({ error: 'ต้องเปิดตำแหน่ง (GPS) ก่อนลงเวลา', code: 'geo' });
        const d = distM(conf.lat, conf.lng, g.lat, g.lng), acc = Math.min(Number(g.acc) || 0, 150);
        if (d - acc > (Number(conf.radius) || 200)) return res.status(403).json({ error: 'อยู่นอกพื้นที่สาขา (ห่าง ' + Math.round(d) + ' ม.)', code: 'geo' });
        geo = { d: Math.round(d), acc: Math.round(Number(g.acc) || 0) };
      }
      const path = `b/${br}/att/${k}`;
      const cur = (((await getDoc(path)) || {}).rows || {})[emp] || {};
      if (act === 'in' && cur.in) return res.status(409).json({ error: 'เช็คอินไปแล้วเวลา ' + new Date(cur.in).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }) });
      if (act === 'out' && (!cur.in || cur.out)) return res.status(409).json({ error: cur.out ? 'เช็คเอาท์ไปแล้ว' : 'ยังไม่ได้เช็คอิน' });
      const rec = act === 'in' ? { in: t, via: u.role, gin: geo } : { out: t, gout: geo };
      await merge(path, { date: k, m: k.slice(0, 7), branch: br, rows: { [emp]: rec } });
      return res.json({ ok: true, t });
    }
    return res.status(400).json({ error: 'unknown op' });
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e) });
  }
}

// API กลางระหว่างหน้าเว็บกับ Supabase: เก็บ service key ไว้ฝั่งเซิร์ฟเวอร์เท่านั้น
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const CODE = process.env.ACCESS_CODE || '';
const PATH_RE = /^(att\/\d{4}-\d{2}-\d{2}|config\/[A-Za-z0-9_-]{1,40})$/;

async function sb(path, init = {}) {
  const r = await fetch(URL_ + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!r.ok) throw new Error('supabase ' + r.status + ' ' + (await r.text()).slice(0, 200));
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!URL_ || !KEY || !CODE) return res.status(500).json({ error: 'ยังไม่ได้ตั้งค่า Environment Variables' });
  if ((req.headers['x-access-code'] || '') !== CODE) return res.status(401).json({ error: 'รหัสเข้าใช้ไม่ถูกต้อง' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  try {
    if (b.op === 'ping') return res.json({ ok: true });
    if (b.op === 'get') {
      if (!PATH_RE.test(b.path || '')) return res.status(400).json({ error: 'bad path' });
      const rows = await sb('kv?select=data,updated_at&path=eq.' + encodeURIComponent(b.path));
      return res.json(rows && rows[0] ? { exists: true, data: rows[0].data, at: rows[0].updated_at } : { exists: false });
    }
    if (b.op === 'set' || b.op === 'merge') {
      if (!PATH_RE.test(b.path || '') || typeof b.data !== 'object' || !b.data) return res.status(400).json({ error: 'bad request' });
      if (JSON.stringify(b.data).length > 300000) return res.status(413).json({ error: 'too large' });
      if (b.op === 'set') {
        await sb('kv?on_conflict=path', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' }, body: JSON.stringify({ path: b.path, data: b.data, updated_at: new Date().toISOString() }) });
      } else {
        await sb('rpc/kv_merge', { method: 'POST', body: JSON.stringify({ p_path: b.path, p_patch: b.data }) });
      }
      return res.json({ ok: true });
    }
    if (b.op === 'list') {
      const col = b.collection;
      if (col !== 'att' && col !== 'config') return res.status(400).json({ error: 'bad collection' });
      let q = 'kv?select=path,data&path=like.' + col + '/*';
      if (col === 'att' && /^\d{4}-\d{2}$/.test(b.month || '')) q += '&data->>m=eq.' + b.month;
      const rows = await sb(q);
      return res.json({ docs: rows.map(r => ({ id: r.path.split('/')[1], data: r.data })) });
    }
    return res.status(400).json({ error: 'unknown op' });
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e) });
  }
}

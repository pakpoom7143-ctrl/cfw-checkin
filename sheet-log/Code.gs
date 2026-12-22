/**
 * บันทึก log เช็คอินจากเว็บ CFW ลง Google Sheet นี้อัตโนมัติทุก 5 นาที
 * วิธีใช้: วางสคริปต์นี้ใน ส่วนขยาย > Apps Script แล้วกด เรียกใช้ (Run) ที่ฟังก์ชัน setup หนึ่งครั้ง
 * สคริปต์นี้มีกุญแจอ่านข้อมูลพนักงานอยู่ในตัว ห้ามส่งต่อหรือแชร์สคริปต์ให้คนอื่น
 * @OnlyCurrentDoc
 */
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(TZ);
  for (const t of ScriptApp.getProjectTriggers()) if (t.getHandlerFunction() === 'sync') ScriptApp.deleteTrigger(t);
  sync();
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(5).create();
}

const URL_ = '__URL__';
const KEY = '__KEY__';
const TZ = 'Asia/Bangkok';
const MAX_MS = 4 * 60 * 1000; // Google ให้รันได้ไม่เกิน 6 นาทีต่อครั้ง ที่เหลือทำต่อรอบหน้า

const DAY_HEAD = ['วันที่', 'สาขา', 'รหัส', 'ชื่อเล่น', 'ชื่อ-สกุล', 'ตำแหน่ง', 'ประเภท', 'กะ', 'เข้างาน', 'เริ่มพัก', 'กลับจากพัก', 'ออกงาน', 'ชม.ทำงาน', 'สาย (นาที)', 'สถานะ', 'หมายเหตุ', 'key', 'sig'];
const DAY_FMT = ['dd/mm/yyyy', '@', '@', '@', '@', '@', '@', '@', 'hh:mm', 'hh:mm', 'hh:mm', 'hh:mm', '0.00', '0', '@', '@', '@', '@'];
const DAY_W = [90, 130, 90, 90, 170, 150, 70, 110, 70, 70, 80, 70, 80, 80, 90, 200, 50, 50];
const LOG_HEAD = ['เวลา', 'วันที่ของกะ', 'สาขา', 'รหัส', 'ชื่อเล่น', 'ชื่อ-สกุล', 'ตำแหน่ง', 'เหตุการณ์', 'ช่องทาง', 'รายละเอียด', 'บันทึกลงชีตเมื่อ'];
const LOG_FMT = ['dd/mm/yyyy hh:mm:ss', 'dd/mm/yyyy', '@', '@', '@', '@', '@', '@', '@', '@', 'dd/mm/yyyy hh:mm:ss'];
const LOG_W = [140, 90, 130, 90, 90, 170, 150, 140, 100, 220, 140];
const EVENTS = [['in', 'เข้างาน'], ['bs', 'เริ่มพัก'], ['be', 'กลับจากพัก'], ['out', 'ออกงาน']];

function sync() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // รอบก่อนยังทำงานอยู่
  const props = PropertiesService.getScriptProperties(), t0 = Date.now(), tabs = {};
  try {
    let cur = JSON.parse(props.getProperty('CUR') || 'null');
    const today = fmt(t0, 'yyyy-MM-dd');
    if (cur && !cur.more) {
      // อ่านย้อนเผื่อ 2 นาทีทุกรอบ และย้อน 7 วันวันละครั้ง (ของที่ลงแล้วจะไม่ซ้ำ)
      const back = props.getProperty('SWEEP') === today ? 2 * 6e4 : 7 * 864e5;
      cur = { t: new Date(Date.parse(cur.t) - back).toISOString(), p: '' };
    }
    let n = 0, more = true;
    while (more && Date.now() - t0 < MAX_MS) {
      const j = pull(cur);
      n += apply(j.docs, tabs);
      more = !!j.more;
      if (j.next) { cur = { t: j.next.t, p: j.next.p, more }; props.setProperty('CUR', JSON.stringify(cur)); }
    }
    if (!more) props.setProperty('SWEEP', today);
    status(more ? 'กำลังดึงข้อมูลย้อนหลัง จะทำต่อรอบหน้า' : 'ทำงานปกติ', n);
  } catch (e) {
    status('ผิดพลาด: ' + (e.message || e), null);
    if (e.auth) throw e; // ให้ Google ส่งอีเมลเตือนเมื่อกุญแจใช้ไม่ได้แล้ว
  } finally { lock.releaseLock(); }
}

function pull(cur) {
  const r = UrlFetchApp.fetch(URL_ + '/api/db', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify({ op: 'sheetlog', key: KEY, since: cur ? { t: cur.t, p: cur.p } : null }) });
  const code = r.getResponseCode();
  let j = {};
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
  if (code === 200 && Array.isArray(j.docs)) return j;
  const e = new Error(j.error || 'เว็บตอบกลับ HTTP ' + code);
  e.auth = code === 401;
  throw e;
}

// เทียบกับที่ลงไว้แล้ว เขียนเฉพาะส่วนที่เปลี่ยน คืนจำนวนเหตุการณ์ใหม่
function apply(docs, tabs) {
  const now = new Date(), byMonth = {};
  for (const d of docs) (byMonth[d.k.slice(0, 7)] = byMonth[d.k.slice(0, 7)] || []).push(d);
  let n = 0;
  for (const m of Object.keys(byMonth).sort()) {
    const T = tabs[m] || (tabs[m] = openDay(m)), log = [], add = [], upd = {};
    for (const d of byMonth[m]) {
      const pre = d.b + '|' + d.k + '|', seen = {}, known = T.byDoc[pre] || (T.byDoc[pre] = {});
      for (const r of d.rows) {
        seen[r.e] = 1;
        const at = known[r.e], old = at ? T.sig[at - 2] : '', o = old.split(',');
        const sig = EVENTS.map(x => r[x[0]] || '').join(',') + ',' + hash(JSON.stringify([d.name, r]));
        if (sig === old) continue;
        EVENTS.forEach(([f, label], i) => {
          const a = +o[i] || 0, b = +r[f] || 0;
          if (a === b) return;
          const what = !a ? label : b ? 'แก้ไขเวลา' + label : 'ลบเวลา' + label;
          const via = f === 'out' ? r.viaOut : f === 'in' ? r.via : '';
          log.push([new Date(b || a), day(d.k), txt(d.name), txt(r.e), txt(r.nick), txt(r.name), txt(r.pos), what, a ? '' : txt(via), a ? 'เดิม ' + fmt(a, 'HH:mm') + (b ? ' เป็น ' + fmt(b, 'HH:mm') : '') : '', now]);
        });
        const row = [day(d.k), txt(d.name), txt(r.e), txt(r.nick), txt(r.name), txt(r.pos), txt(r.type), txt(r.shift), ...EVENTS.map(x => (r[x[0]] ? new Date(r[x[0]]) : '')), r.work == null ? '' : r.work / 60, r.late || '', txt(r.st), txt(r.note), pre + r.e, sig];
        if (at) { upd[at] = row; T.sig[at - 2] = sig; } else { add.push(row); T.sig.push(sig); known[r.e] = T.sig.length + 1; }
      }
      // รหัสที่เคยลงไว้แต่ไม่มีแล้ว = หัวหน้าแก้รหัสพนักงานในตารางกะ เวลาเดิมย้ายไปอยู่ที่รหัสใหม่
      for (const e of Object.keys(known)) {
        const at = known[e];
        if (seen[e] || T.sig[at - 2] === 'moved') continue;
        T.sig[at - 2] = 'moved';
        upd[at] = [day(d.k), txt(d.name), txt(e), '', '', '', '', '', '', '', '', '', '', '', 'ยกเลิก', 'เปลี่ยนรหัสพนักงานแล้ว', pre + e, 'moved'];
        log.push([now, day(d.k), txt(d.name), txt(e), '', '', '', 'เปลี่ยนรหัสพนักงาน', '', 'เวลาเดิมย้ายไปอยู่ที่รหัสใหม่', now]);
      }
    }
    if (log.length) { // ลง log ก่อน ถ้าสะดุดกลางทาง รอบหน้าอาจได้แถวซ้ำแต่ไม่มีแถวหาย
      log.sort((a, b) => a[0] - b[0]);
      const s = tab('Log ' + m, LOG_HEAD, LOG_FMT, LOG_W, 0, '#0068b3');
      write(s, s.getLastRow() + 1, log, LOG_FMT);
      SpreadsheetApp.flush();
      n += log.length;
    }
    const at = Object.keys(upd).map(Number).filter(i => i <= T.n + 1).sort((a, b) => a - b);
    for (const i of Object.keys(upd).map(Number)) if (i > T.n + 1) add[i - T.n - 2] = upd[i];
    for (let i = 0; i < at.length;) { let j = i; while (at[j + 1] === at[j] + 1) j++; write(T.s, at[i], at.slice(i, j + 1).map(x => upd[x]), DAY_FMT); i = j + 1; }
    if (add.length) { write(T.s, T.n + 2, add, DAY_FMT); T.n += add.length; }
    SpreadsheetApp.flush();
  }
  return n;
}

function openDay(m) {
  const s = tab('รายวัน ' + m, DAY_HEAD, DAY_FMT, DAY_W, 2, '#d50d2a'), n = Math.max(0, s.getLastRow() - 1);
  const v = n ? s.getRange(2, DAY_HEAD.length - 1, n, 2).getValues() : [], byDoc = {};
  v.forEach((r, i) => { const k = String(r[0]), c = k.lastIndexOf('|') + 1; if (c) (byDoc[k.slice(0, c)] = byDoc[k.slice(0, c)] || {})[k.slice(c)] = i + 2; });
  return { s, n, sig: v.map(r => String(r[1])), byDoc };
}

function tab(name, head, fmts, widths, hide, color) {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(name);
  if (s) return s;
  s = ss.insertSheet(name, 1);
  if (s.getMaxColumns() > head.length) s.deleteColumns(head.length + 1, s.getMaxColumns() - head.length);
  s.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setFontColor('#ffffff').setBackground(color);
  s.setFrozenRows(1);
  widths.forEach((w, i) => s.setColumnWidth(i + 1, w));
  if (hide) s.hideColumns(head.length - hide + 1, hide);
  s.protect().setDescription('สคริปต์เขียนข้อมูลให้ ไม่ควรแก้ด้วยมือ').setWarningOnly(true);
  return s;
}

function write(s, row, rows, fmts) {
  const need = row + rows.length - 1 - s.getMaxRows();
  if (need > 0) s.insertRowsAfter(s.getMaxRows(), need + 500);
  s.getRange(row, 1, rows.length, fmts.length).setNumberFormats(rows.map(() => fmts)).setValues(rows);
}

function status(msg, n) {
  const ss = SpreadsheetApp.getActive(), s = ss.getSheetByName('สถานะ') || ss.insertSheet('สถานะ', 0);
  s.getRange('A1:A4').setValues([['สถานะการบันทึก log'], ['อัปเดตล่าสุด'], ['ผลล่าสุด'], ['เหตุการณ์ใหม่รอบล่าสุด']]);
  s.getRange('B2').setNumberFormat('dd/mm/yyyy hh:mm:ss').setValue(new Date());
  s.getRange('B3').setValue(txt(msg));
  if (n != null) s.getRange('B4').setValue(n);
}

const fmt = (t, p) => Utilities.formatDate(new Date(t), TZ, p);
const day = k => new Date(k + 'T00:00:00+07:00');
// ชื่อที่พนักงานพิมพ์เองผ่าน QR ห้ามกลายเป็นสูตรในชีต
const txt = v => { const s = String(v == null ? '' : v); return /^[=+\-@']/.test(s) ? "'" + s : s; };
function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }

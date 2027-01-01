// ตัวอ่าน/จัดรูปแบบตารางกะ ใช้ร่วมกันทั้งหน้าเว็บ (src/build.py ฝังให้) และ api/db.js
// รูปแบบมาตรฐาน: {id, name, nick, pos, d:[รหัสกะวันที่ 1..31]} · รหัสกะ: เลขชั่วโมง (5, 14) / W5 / F / C / SF / V / S / ลา
export function normCode(v){let x=String(v??'').trim().replace(/\s+/g,'');if(!x)return '';
  if(/^\d+(\.0+)?$/.test(x))return String(+x);
  let m=/^(\d{1,2})[:.]00$/.exec(x);if(m)return String(+m[1]);
  m=/^w(\d{1,2})$/i.exec(x);if(m)return 'W'+(+m[1]);
  if(/^(f|off|หยุด|ห)$/i.test(x))return 'F';if(/^(c|ประเพณี)$/i.test(x))return 'C';if(/^(sf|(วัน)?หยุดพิเศษ)$/i.test(x))return 'SF';if(/^(v|al|พักร้อน|พร)$/i.test(x))return 'V';if(/^(s|sl|ลาป่วย|ป)$/i.test(x))return 'S';if(/^(ลา|ลากิจ|pl|l)$/i.test(x))return 'ลา';
  return x.toUpperCase()}
export function normPos(v){let x=String(v??'').replace(/\s+/g,' ').trim();if(!x)return '';
  x=x.replace(/\bstaff\s*(\d)/ig,'Staff $1').replace(/\s*-\s*/g,' - ').replace(/\badmind\b/ig,'Admin').replace(/\btemp\b\.?/ig,'Temporary').replace(/Temporary(\s*-\s*|\s+)(?!\()/g,'Temporary-').replace(/\s*\(\s*/g,' (').replace(/\s*\)/g,')');
  return x.replace(/(^|[\s(\-\/])([a-z])/g,(a,b,c)=>b+c.toUpperCase())}
export function normId(v){let x=String(v??'').trim();if(/^\d+\.0+$/.test(x))x=String(parseInt(x,10));if(/^\d+(\.\d+)?e\+\d+$/i.test(x))x=String(Math.round(+x));if(/^\d{1,3}(,\d{3})+$/.test(x))x=x.replace(/,/g,'');return x.replace(/\s+/g,'')}
const cellT=v=>String(v??'').replace(/\s+/g,' ').trim();
const shortName=n=>n.replace(/^(นางสาว|นาง|นาย|น\.ส\.|Mr\.?|Ms\.?|Mrs\.?|Miss)\s*/i,'').split(' ')[0];
export const nameKey=n=>cellT(n).replace(/^(นางสาว|นาง|นาย|น\.ส\.|Mr\.?|Ms\.?|Mrs\.?|Miss)\s*/i,'').replace(/\s+/g,'').toLowerCase();
const isEmpId=v=>/^\d{6,8}$/.test(normId(v));
const isPhone=v=>/^\+?[\d\s().-]{9,16}$/.test(cellT(v))&&/^\d{9,11}$/.test(String(v).replace(/\D/g,''));
const isCode=v=>/^(\**[A-Z]{0,3}\d{0,2}|ลา)$/i.test(normCode(v));

/* ---------- หัวคอลัมน์ ---------- */
export function headRole(v){const x=cellT(v).replace(/\(.*?\)/g,'').replace(/[\s._:\/–-]+/g,'').toLowerCase();if(!x||x.length>30)return null;
  if(/^(ลำดับ(ที่)?|ที่|no|#|seq)$/.test(x))return 'seq';
  if(/^(รหัส(พนักงาน|พนง)?|เลข(ประจำตัว|ที่)?พนักงาน|(emp|employee|staff)(id|no|code)|id|code)$/.test(x))return 'id';
  if(/^(ชื่อเล่น|nick(name)?)$/.test(x))return 'nick';
  if(/^(ชื่อ)?ตำแหน่ง(งาน)?$|^(position|jobtitle|role)$/.test(x))return 'pos';
  if(/^ชื่อ(และ)?(นาม)?สกุล$|^ชื่อ(จริง|พนักงาน)?$|^(full|employee|staff)?name$/.test(x))return 'name';
  if(/^(นาม)?สกุล$|^(last|sur)name$/.test(x))return 'last';
  if(/^(เบอร์|โทร|หมายเลขโทร|phone|tel|mobile)/.test(x))return 'phone';
  if(/^วันหยุด/.test(x))return 'off';return null}
const headRoles=c=>{const o={};c.forEach((v,i)=>{const r=headRole(v);if(r&&!(r in o))o[r]=i});return o};
const isHead=o=>('name' in o||'id' in o)&&['id','name','nick','pos','phone'].filter(k=>k in o).length>=2;
const WD=[/^(อา|อาทิตย์|sun(day)?)$/,/^(จ|จันทร์|mon(day)?)$/,/^(อ|อังคาร|tue(s|sday)?)$/,/^(พ|พุธ|wed(nesday)?)$/,/^(พฤ|พฤหัส(บดี)?|thu(r|rs|rsday)?)$/,/^(ศ|ศุกร์|fri(day)?)$/,/^(ส|เสาร์|sat(urday)?)$/];
export const WD_NAME=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
export const wdOf=v=>{const x=cellT(v).toLowerCase().replace(/^วัน/,'').replace(/\.$/,'');return x?WD.findIndex(r=>r.test(x)):-1};
const allWd=a=>{const n=a.map(cellT).filter(Boolean);return n.length>0&&n.every(x=>wdOf(x)>=0)};
const monInfo=m=>{const q=/^(\d{4})-(\d{2})$/.exec(m||'');return q?{nd:new Date(Date.UTC(+q[1],+q[2],0)).getUTCDate(),w1:new Date(Date.UTC(+q[1],+q[2]-1,1)).getUTCDay()}:null};

/* ---------- ซ่อมตารางที่เคยบันทึกแบบคอลัมน์เลื่อน ---------- */
// ตัวอ่านรุ่นเก่าไม่รู้จักหัวคอลัมน์บางแบบ เลยบันทึก ลำดับ เป็นรหัส, รหัสเป็นชื่อ, ชื่อเล่น/เบอร์โทรเป็นกะวันที่ 1-2
// คืน alias {รหัสเดิมที่ผิด: รหัสพนักงานจริง} เพื่อให้เวลาเช็คอินที่ลงไว้ด้วยรหัสเดิมไม่หาย
export function repairStaff(src,m){
  const flat=s=>[s.id,s.name,s.nick,s.pos,...(s.d||[])];
  let head=null;let list=(Array.isArray(src)?src:[]).filter(s=>{if(!s)return false;const o=headRoles(flat(s).slice(0,10));if(isHead(o)){head=head||{o,s};return false}return !(allWd(s.d||[])&&!isEmpId(s.id))});
  const alias={},fix={};const most=(f,c)=>{const v=list.map(f).map(cellT).filter(Boolean);return v.length>0&&v.filter(c).length>v.length/2};
  const col=i=>s=>(s.d||[])[i];let cut=0,nick=-1;
  const shifted=most(s=>s.name,isEmpId)&&!most(s=>s.id,isEmpId);
  if(shifted){while(cut<6&&most(col(cut),x=>isPhone(x)||!isCode(x)||wdOf(x)>=0)){if(nick<0&&most(col(cut),x=>!isPhone(x)&&!isCode(x)&&wdOf(x)<0))nick=cut;cut++}}
  else for(let i=0;i<5;i++)if(most(col(i),isPhone))cut=i+1;
  const oldId=s=>normId(s.id)||('X-'+(cellT(s.nick)||shortName(cellT(s.name))));
  if(shifted||cut){
    list=list.map(s=>{const d=(s.d||[]).slice(cut);const r=shifted?{...s,id:normId(s.name),name:s.nick,nick:nick>=0?s.d[nick]:'',d}:{...s,d};if(r.id&&oldId(s)!==normId(r.id))alias[oldId(s)]=normId(r.id);return r});
    fix.shifted=true;fix.cut=cut;const M=monInfo(m);if(M&&cut){const last=31-cut;if(last<M.nd)fix.lost=[last+1,M.nd]}}
  else if(head&&head.o.nick===3&&head.o.pos===2)list=list.map(s=>({...s,nick:s.pos,pos:s.nick}));
  if(head){const w=wdOf((head.s.d||[])[cut]),M=monInfo(m);if(M&&w>=0&&w!==M.w1)fix.wd=[w,M.w1]}
  return {list,alias,fix:Object.keys(fix).length?fix:null}}
export function fixNote(f){if(!f)return '';const a=[];
  if(f.shifted)a.push('ตารางนี้เคยบันทึกแบบคอลัมน์เลื่อน ระบบจัดรหัส ชื่อ และกะกลับเข้าช่องให้แล้ว');
  if(f.lost)a.push('กะวันที่ '+(f.lost[0]===f.lost[1]?f.lost[0]:f.lost[0]+'–'+f.lost[1])+' หายไปตั้งแต่ตอนบันทึกครั้งนั้น');
  if(f.wd)a.push('หัวตารางในไฟล์เดิมเริ่มที่วัน'+WD_NAME[f.wd[0]]+' แต่วันที่ 1 ของเดือนนี้เป็นวัน'+WD_NAME[f.wd[1]]+' กะอาจเลื่อนวัน');
  return a.join(' · ')+' · กรุณาอัปโหลดไฟล์ Excel เดิมอีกครั้งเพื่อให้ครบและตรงวัน'}
export function normStaff(list,m){if(!Array.isArray(list))return list;const used=new Set();
  return repairStaff(list,m).list.map(s=>{const name=cellT(s.name),nick=cellT(s.nick)||shortName(name);let id=normId(s.id);
    if(!id){const b='X-'+nick;id=b;for(let i=2;used.has(id);i++)id=b+'-'+i}used.add(id);
    return {id,name,nick,pos:normPos(s.pos),d:Array.from({length:31},(_,i)=>normCode((s.d||[])[i]))}})}

/* ---------- คนในตารางที่ช่องรหัสว่าง ---------- */
// คนสแกน QR ลงทะเบียนด้วยรหัสจริง + ชื่อเล่น แต่ตารางกะไม่มีรหัส ระบบเลยเห็นเป็นคนละคน (การ์ดขาวทั้งที่มาแล้ว)
// จับคู่เฉพาะเมื่อชื่อเล่นตรงกันและมีคนเดียวทั้งสองฝั่ง และตำแหน่งไม่ขัดกัน นอกนั้นไม่เดา
const nickKey=v=>cellT(v).replace(/\s+/g,'').toLowerCase();
const job=p=>/loader/i.test(p||'')?'L':/picker/i.test(p||'')?'P':'';
export function linkIds(list,people){const have=new Set(list.map(s=>s.id)),links={},cnt=new Map(),reg=new Map();
  for(const s of list)cnt.set(nickKey(s.nick),(cnt.get(nickKey(s.nick))||0)+1);
  for(const [id,p] of Object.entries(people||{}))if(p&&!have.has(id)){const n=nickKey(p.nick);if(n)reg.set(n,[...(reg.get(n)||[]),[id,p]])}
  const out=list.map(s=>{if(!String(s.id).startsWith('X-'))return s;const n=nickKey(s.nick),c=reg.get(n)||[];if(cnt.get(n)!==1||c.length!==1)return s;const [id,p]=c[0];
    if(job(p.pos)&&job(s.pos)&&job(p.pos)!==job(s.pos))return s;if(p.name&&nameKey(p.name)&&nameKey(s.name)&&nameKey(p.name)!==nameKey(s.name))return s;
    links[s.id]=id;return {...s,id}});
  return {list:out,links}}

/* ---------- รวมเวลาเช็คอินของรหัสเดิมเข้ารหัสจริง ---------- */
export function aliasRows(rows,alias){if(!rows||!alias)return rows;let o=rows;
  for(const [a,b] of Object.entries(alias))if(rows[a]){if(o===rows)o={...rows};o[b]={...rows[a],...(o[b]||{})};delete o[a]}
  return o}

/* ---------- อ่านตารางจากไฟล์ / ข้อความที่วาง ---------- */
const nums=v=>(cellT(v).length<=20&&cellT(v).match(/\d+/g)||[]).map(Number);
// แถวเลขวันที่: หาแถวที่ไล่ 1,2,3,... (รองรับวันที่เต็ม และคอลัมน์คั่น) คืนคอลัมน์ของแต่ละวัน
function dayCols(rows){let best=null;for(const c of rows)for(let s=0;s<c.length;s++){if(!nums(c[s]).includes(1))continue;const cols=[s];let p=s,skip=0;
    for(let d=2;d<=31;d++){let q=-1;for(let k=p+1;k<=p+3&&k<c.length;k++)if(nums(c[k]).includes(d)){q=k;break}if(q<0)break;skip+=q-p-1;cols.push(q);p=q}
    if(cols.length>=7&&(!best||cols.length>best.cols.length||(cols.length===best.cols.length&&skip<best.skip)))best={cols,skip}}
  return best&&best.cols}
function wdRun(rows){let best=null;for(const c of rows)for(let s=0;s<c.length;s++){if(wdOf(c[s])<0)continue;let e=s;while(e<c.length&&wdOf(c[e])>=0)e++;if(e-s>=7&&(!best||e-s>best.n))best={s,n:e-s,c};s=e}return best}
// วางแถวมาโดยไม่มีหัวตาราง: ดูจากเนื้อหา (รหัส 8 หลัก, เบอร์โทร, ตำแหน่ง, ชื่อ)
function guessCols(L){const w=Math.max(0,...L.map(c=>c.length));const most=(i,f)=>{const v=L.map(c=>c[i]).filter(Boolean);return v.length>0&&v.filter(f).length>v.length/2};
  let id=-1;for(let i=0;i<Math.min(w,8);i++)if(most(i,x=>/^\d{8}$/.test(normId(x)))){id=i;break}if(id<0)return null;
  const POS=/staff|picker|loader|supervisor|manager|planner|admin|support|temp|\bsup\b|\bsm\b|ffm/i,o={id};let i=id+1,first=i;
  for(;i<Math.min(w,id+9);i++){if(most(i,isPhone)){first=i+1;continue}if(most(i,x=>wdOf(x)>=0)){first=i+1;continue}if(most(i,x=>!isCode(x))){first=i+1;if(!('pos' in o)&&most(i,x=>POS.test(x)))o.pos=i;else if(!('name' in o))o.name=i;else if(!('nick' in o))o.nick=i;continue}if(most(i,isCode))break}
  if(!('name' in o))return null;o.d=L.some(c=>c[first])||i>=w?first:i;return o}
export function parseRows(rows,m){
  const L=(rows||[]).map(c=>Array.from(c||[],cellT)),M=monInfo(m),info={warn:[]};
  let hi=-1,o=null;for(let r=0;r<Math.min(L.length,30);r++){const h=headRoles(L[r]);if(isHead(h)&&(!o||Object.keys(h).length>Object.keys(o).length)){o=h;hi=r}}
  let cols=null,start=0;
  if(o){const near=L.slice(Math.max(0,hi-2),hi+4),last=Math.max(...Object.values(o).filter(i=>i<20));cols=dayCols(near.map(c=>c.map((x,i)=>i<=last?'':x)));
    const wr=wdRun(near.map(c=>c.map((x,i)=>i<=last?'':x)));
    if(cols){if(wr&&M&&cols[0]>=wr.s&&wdOf(wr.c[cols[0]])>=0&&wdOf(wr.c[cols[0]])!==M.w1)info.warn.push('หัววันในไฟล์เริ่มที่วัน'+WD_NAME[wdOf(wr.c[cols[0]])]+' แต่วันที่ 1 ของเดือนที่เลือกเป็นวัน'+WD_NAME[M.w1]+' ตรวจว่าเลือกเดือนถูกหรือไม่')}
    else if(wr){let s=wr.s;if(M&&wdOf(wr.c[s])!==M.w1){let k=0;while(k<7&&wdOf(wr.c[s+k])!==M.w1)k++;
        if(k<7&&wr.n>=M.nd+k){s+=k;info.warn.push('ไฟล์มีวันของเดือนก่อน '+k+' วันนำหน้า ระบบเริ่มอ่านวันที่ 1 จากคอลัมน์วัน'+WD_NAME[M.w1])}
        else info.warn.push('หัววันในไฟล์เริ่มที่วัน'+WD_NAME[wdOf(wr.c[s])]+' แต่วันที่ 1 ของเดือนที่เลือกเป็นวัน'+WD_NAME[M.w1]+' ตรวจเดือนและวันที่ก่อนบันทึก')}
      cols=Array.from({length:31},(_,i)=>s+i)}
    else{const body=L.slice(hi+1).filter(c=>c[o.name??o.id]);let s=last+1;while(s<last+4&&body.some(c=>c[s])&&body.filter(c=>c[s]).filter(c=>!isCode(c[s])).length>body.filter(c=>c[s]).length/2)s++;cols=Array.from({length:31},(_,i)=>s+i);info.warn.push('ไม่พบแถวเลขวันที่ในไฟล์ ระบบถือว่าคอลัมน์แรกหลังข้อมูลพนักงานคือวันที่ 1')}
    if(!('name' in o)&&'nick' in o)o.name=o.nick;start=hi+1}
  else{o=guessCols(L)||{id:1,name:2,nick:3,pos:4,d:7};cols=Array.from({length:31},(_,i)=>o.d+i)}
  cols=cols.slice(0,M?M.nd:31);const g=(c,k)=>k in o?(c[o[k]]||''):'';
  const out=[];for(const c of L.slice(start)){let id=normId(g(c,'id'));if(/^(new|-+|n\/?a|tb[ac]|ใหม่|รอ.*)$/i.test(id))id=''; // ยังไม่มีรหัส
    let name=g(c,'name');if('last' in o&&g(c,'last'))name=(name+' '+g(c,'last')).trim();
    const pos=g(c,'pos'),d=cols.map(i=>c[i]||''),dd=d.filter(Boolean);
    if(!name||isHead(headRoles(c))||headRole(name)||/^2000000[12]$/.test(id))continue;
    if(!id&&!pos&&!dd.length)continue;if(allWd(dd))continue;
    if(!id&&(/^(รวม|สรุป|total|หมายเหตุ|กะ\s*\d)/i.test(name)||!dd.some(x=>/^(\**W?\d{1,2}|W|F|C|SF|V|S|ลา)$/.test(normCode(x)))))continue;
    out.push({id,name,nick:g(c,'nick'),pos,d})}
  const q=dedupe(out);info.merged=q.merged;return {list:normStaff(q.list,m),info}}
// คนเดียวกันอยู่หลายแถว (รหัสซ้ำ หรือชื่อเต็มซ้ำโดยแถวหนึ่งไม่มีรหัส) รวมเป็นแถวเดียว ค่าแถวล่างสุดชนะ
export function dedupe(list){const out=[],byId=new Map(),byName=new Map(),merged=[];
  for(const s of list){const id=normId(s.id),n=nameKey(s.name);let t=null;
    if(id&&byId.has(id)){const c=byId.get(id);if(!n||!nameKey(c.name)||nameKey(c.name)===n)t=c}
    else if(n&&byName.has(n)){const c=byName.get(n);if(!id||!normId(c.id))t=c}
    if(t){const diff=[];t.d=Array.from({length:31},(_,i)=>{const a=normCode((t.d||[])[i]),b=normCode((s.d||[])[i]);if(a&&b&&a!==b)diff.push(i+1);return b||a});
      for(const k of ['id','name','nick','pos'])if(s[k])t[k]=s[k];if(normId(t.id))byId.set(normId(t.id),t);merged.push({who:t.nick||t.name,diff});continue}
    const c={...s};out.push(c);if(id&&!byId.has(id))byId.set(id,c);if(n&&!byName.has(n))byName.set(n,c)}
  return {list:out,merged}}
// ปัญหาที่ห้ามบันทึก: คอลัมน์ยังเลื่อน หรือคนละคนใช้รหัสเดียวกัน
export function rosterErrors(list){const E=[],n=list.length||1,ids=new Map();for(const s of list)ids.set(s.id,[...(ids.get(s.id)||[]),s.nick||s.name]);
  const dup=[...ids].filter(([,v])=>v.length>1);if(dup.length)E.push('รหัสซ้ำกันคนละชื่อ: '+dup.slice(0,5).map(([k,v])=>k+' ('+v.join(', ')+')').join(' · '));
  if(list.filter(s=>/^[\d\s.-]+$/.test(s.name||'')&&s.name).length>n*.2)E.push('ช่องชื่อ-สกุลเป็นตัวเลข คอลัมน์ในไฟล์เลื่อน');
  if(list.filter(s=>(s.d||[]).some(isPhone)).length>n*.2)E.push('พบเบอร์โทรในช่องวันที่ คอลัมน์ในไฟล์เลื่อน');
  return E}

/* ---------- ตารางครบทุกคนทุกวันหรือไม่ ---------- */
// list/prev = ตารางเดือน m และเดือนก่อนหน้า (null = ไม่มีในระบบ) ที่ผ่าน normStaff แล้ว · up = วันที่อัปโหลด yyyy-mm-dd
// พนักงานใหม่ = ไม่มีวันทำงานในตารางก่อนวันอัปโหลด (ดูเดือนก่อนด้วย เพราะตารางเดือนหน้าอัปโหลดล่วงหน้า) ถือว่าครบ
// คนที่ไม่เคยอยู่ในเดือนก่อนแต่มีวันทำงานแล้ว: ช่องว่างก่อนวันแรกคือยังไม่เริ่มงาน ช่องว่างหลังจากนั้นนับว่าขาด
export function rosterGaps(list,prev,m,pm,up){
  const nd=monInfo(m).nd,isWork=c=>/^(\**W?\d{1,2}|W)$/.test(c||''),before=(s,mm)=>s.d.some((c,i)=>isWork(c)&&mm+'-'+String(i+1).padStart(2,'0')<up);
  const old=new Set();for(const s of prev||[])if(before(s,pm)){old.add(s.id);if(nameKey(s.name))old.add('n:'+nameKey(s.name))}
  const miss=[],fresh=[];
  for(const s of list){const d=s.d.slice(0,nd),who=s.nick||s.name||s.id;let gap=d.flatMap((c,i)=>c?[]:[i+1]);if(!gap.length)continue;
    if(!old.has(s.id)&&!old.has('n:'+nameKey(s.name))){
      if(!before(s,m)&&(prev||up>m+'-01'))gap=[];
      else{const f=d.findIndex(Boolean);if(f>=0)gap=gap.filter(x=>x>f)}
      if(!gap.length){fresh.push(who);continue}}
    miss.push({who,days:gap})}
  return {miss,fresh}}

// ตัดสินว่ากดครั้งนี้คือ เข้างาน (in) ออกงาน (out) ครบแล้ว (done) หรือเลยเวลากดออก (late) ใช้ร่วมกันทั้งมือถือ (api) และจอหน้าประตู (เว็บ)
// t/y = วันนี้/เมื่อวาน · code(k) = รหัสกะ · hr(code) = ชั่วโมงเริ่ม หรือ null · row(k) = แถวลงเวลา · start(k,h) = เวลาเริ่มกะ (ms)
// เมื่อวานยังไม่กดออกแต่อาจมาเข้ากะใหม่แล้ว: ให้ act = out พร้อม alt = ข้อมูลเข้างานกะใหม่ ให้พนักงานเลือกเอง
const OUT_H = 16; // กดออกงานได้กี่ชั่วโมงนับจากเวลาเข้างาน (ทุกคน)
export function punchState({ now, len, t, y, code, hr, row, start }) {
  const H = 36e5, h0 = k => hr(code(k)), th = h0(t), tst = th == null ? null : start(t, th), until = r => r.in + OUT_H * H;
  const rt = row(t), ry = row(y), open = (r) => r && r.in && !r.out && now < until(r);
  if (open(rt)) return { act: 'out', k: t, h: th, r: rt };
  if (open(ry) && !(rt && rt.in)) {
    const out = { act: 'out', k: y, h: h0(y), r: ry };
    const maybeNew = tst != null ? now >= tst - 2 * H : now >= Math.max(ry.in + (len + 3) * H, start(t, 3)) && !String(code(t) || '').trim();
    return maybeNew ? { ...out, alt: { act: 'in', k: t, h: tst != null && now <= tst + len * H ? th : null, r: rt } } : out;
  }
  let d = null;
  for (const k of [t, y]) { const h = h0(k); if (h == null) continue; const s0 = start(k, h); if (now >= s0 - 4 * H && now <= s0 + len * H) { const r = row(k); d = { act: r && r.in && r.out ? 'done' : 'in', k, h, r }; break; } }
  // ไม่มีกะในตาราง (รายวัน) กะข้ามคืนที่ลงครบแล้ว: ยังไม่พ้นช่วงกะ = จบแล้ว ไม่เปิดรอบใหม่
  if (!d && tst == null && !(row(t) || {}).in) { const r = row(y); if (r && r.in && r.out && h0(y) == null && now <= r.in + len * H) d = { act: 'done', k: y, h: null, r }; }
  // เพิ่งเลยเวลากดออกของเมื่อวานหลังเที่ยงคืน: บอกว่าเลยเวลา ไม่เปิดวันใหม่ให้กดผิด
  if (!d && now < start(t, 3) && !(row(t) || {}).in) { const r = row(y); if (r && r.in && !r.out) d = { act: 'in', k: y, h: h0(y), r }; }
  if (!d) { const r = row(t); d = { act: r && r.in && r.out ? 'done' : 'in', k: t, h: r && r.in ? th : null, r }; }
  if (d.act === 'in' && d.r && d.r.in) d = { ...d, act: 'late', until: until(d.r) };
  return d;
}
export const lateMsg = (tin, tuntil) => 'เลยเวลากดออกงานแล้ว (เข้างาน ' + tin + ' กดออกได้ถึง ' + tuntil + ') แจ้งหัวหน้าให้ใส่เวลาออกที่หน้า Back-office';

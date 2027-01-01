{
__ROSTERLIB__
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const key=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parseKey=k=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const addDays=(k,n)=>{const d=parseKey(k);d.setDate(d.getDate()+n);return key(d)};
const hm=t=>{if(t==null)return '';const d=new Date(t);return pad(d.getHours())+':'+pad(d.getMinutes())};
const dur=min=>min==null||isNaN(min)?'-':Math.floor(min/60)+':'+pad(Math.round(min%60));
const TH_DAYS=['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
const TH_MON=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const TH_MON_FULL=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const thDate=k=>{const d=parseKey(k);return 'วัน'+TH_DAYS[d.getDay()]+' '+d.getDate()+' '+TH_MON[d.getMonth()]+' '+(d.getFullYear()+543)};
const shortDate=k=>{const d=parseKey(k);return TH_DAYS[d.getDay()].slice(0,2)+' '+d.getDate()};
const REASONS=['','ลาป่วย','ลากิจ','พักร้อน','สลับกะ','ขาดไม่แจ้ง','อื่น ๆ'];
const DEF={title:'Fulfilment CFW · ลงเวลาตามกะ',grace:5,len:9,
  groups:[{id:'m',name:'กะเช้า',from:4,to:7},{id:'a',name:'กะกลาง / บ่าย',from:8,to:20},{id:'n',name:'กะดึก',from:21,to:3}],
  positions:[{name:'Picker',kw:'picker'},{name:'Loader',kw:'loader'},{name:'Planner/Sup',kw:'ffm, sm_, supervisor - delivery, supervisor - operation'},{name:'Support',kw:'support'},{name:'อื่น ๆ',kw:'*'}]};
const DEFAULT_ROSTER={'cfw|2026-12':__ROSTER__};
const S={people:{},gone:{},role:null,branch:null,branches:[],cfg:{...DEF},rosters:{...DEFAULT_ROSTER},days:{},subs:{},day:key(new Date()),filter:'all',kGroup:null,recent:[],clear:0,mon:null};

/* ---------- settings helpers ---------- */
const C=()=>S.cfg;
const LEN=()=>+C().len||9;
const GROUPS=()=>C().groups&&C().groups.length?C().groups:DEF.groups;
const POSL=()=>C().positions&&C().positions.length?C().positions:DEF.positions;
const POS=()=>POSL().map(p=>p.name);
// จับคู่ตำแหน่ง: คำที่ยาวกว่า (เจาะจงกว่า) ชนะก่อน เช่น "Temporary-Picker (Loader)" => Loader
function posGroup(p){const ex=POS().find(n=>n.toLowerCase()===String(p||'').trim().toLowerCase());if(ex)return ex;p=String(p||'').toLowerCase();let best=null,bl=-1;for(const g of POSL())for(const w of String(g.kw||'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)){if(w==='*'){if(bl<0){best=g.name;bl=0}}else if(p.includes(w)){const i=p.lastIndexOf(w);const sc=w.length+i/100;if(sc>bl){best=g.name;bl=sc}}}return best||POS()[POS().length-1]}
const startOf=code=>{const m=/^\**W?(\d{1,2})$/.exec(String(code||'').trim());return m?+m[1]:null};
const groupOf=h=>{if(h==null)return null;for(const g of GROUPS()){const f=+g.from,t=+g.to;if(f<=t?(h>=f&&h<=t):(h>=f||h<=t))return g.id}return GROUPS()[GROUPS().length-1].id};
const gName=id=>(GROUPS().find(g=>g.id===id)||{}).name||'-';
const brName=id=>(S.branches.find(b=>b.id===id)||{}).name||id;

/* ---------- API ---------- */
const API={code:''};try{API.code=localStorage.getItem('cfw-code')||''}catch(e){}
async function call(body){const used=API.code,r=await fetch('/api/db',{method:'POST',headers:{'Content-Type':'application/json','x-access-code':used},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));
  // รหัสถูกเปลี่ยนจากเครื่องอื่น: กลับไปหน้าใส่รหัส แทนที่จะค้างด้วยข้อมูลเก่า
  if(r.status===401&&S.role&&used===API.code&&!API.busy){logout();$('gateM').textContent='รหัสนี้ถูกเปลี่ยนแล้ว ใส่รหัสใหม่เพื่อใช้งานต่อ'}
  if(!r.ok){const e=new Error(j.error||('HTTP '+r.status));e.status=r.status;e.code=j.code;e.info=j;throw e}return j}
const P={att:(b,k)=>'b/'+b+'/att/'+k,roster:(b,m)=>'b/'+b+'/roster/'+m};

/* ---------- roster & days ---------- */
const rosterFor=(b,k)=>S.rosters[b+'|'+k.slice(0,7)]||null;
// เก็บตารางจากฐานข้อมูล: __at = เวลาบันทึกล่าสุด ใช้ถามเซิร์ฟเวอร์ว่ามีของใหม่กว่าไหม
function putRoster(b,m,data){const a=normStaff(data.staff,m);a.__db=1;a.__at=+data.at||0;a.__fix=data.fix||null;a.__links=data.links||null;a.__t=Date.now();S.rosters[b+'|'+m]=a;return a}
async function loadRoster(b,m){const c=S.rosters[b+'|'+m];try{const j=await call({op:'get',path:P.roster(b,m),...(c&&c.__db&&!(Date.now()-c.__t>6e5&&c.some(s=>String(s.id).startsWith('X-')))?{at:c.__at}:{})});if(j.same)return false;if(j.exists&&Array.isArray(j.data.staff)){putRoster(b,m,j.data);return true}}catch(e){}return false}
async function loadPeople(b){try{const j=await call({op:'get',path:'b/'+b+'/people'});S.people[b]=j.exists?(j.data.list||{}):{};S.gone[b]=(j.exists&&j.data.gone)||{};PPL_AT[b]=Date.now();return true}catch(e){return false}}
// คนที่เพิ่งลงชื่อผ่านมือถือ หรือหัวหน้าเพิ่งแก้ข้อมูล: โหลดทะเบียนใหม่ทุก 1 นาที และทันที (ห่างกันอย่างน้อย 5 วิ) เมื่อเจอรหัสที่ไม่รู้จัก
const PPL_AT={};
async function freshPeople(b,k){const age=Date.now()-(PPL_AT[b]||0),known=new Set(staffOf(b).map(s=>s.id)),unknown=Object.keys(rows(b,k)).some(id=>!known.has(id));
  if(age>6e4||(unknown&&age>5e3)){PPL_AT[b]=Date.now();if(await loadPeople(b)&&b===S.branch)renderLive()}}
const TYPES=['ประจำ','สัญญา','รายวัน'];
// คนที่ถูกลบจากทะเบียนแล้ว: ไม่อยู่ในรายชื่อ/ช่องค้นหา แต่เวลาที่เคยลงไว้ยังต้องแสดงชื่อได้
const pOf=(b,id)=>(S.people[b]||{})[id]||(S.gone[b]||{})[id]||{};
const typeOf=(b,o)=>(o.r&&o.r.type)||pOf(b,o.s.id).type||(String(o.s.id).startsWith('D-')?'รายวัน':'ประจำ');
const isDaily=(b,o)=>typeOf(b,o)==='รายวัน';
const LEAVE=new Set(['ลาป่วย','ลากิจ','พักร้อน']);
const codeOf=(b,id,k)=>{const r=rosterFor(b,k);if(!r)return '';const s=r.find(x=>x.id===id);return s?(s.d[+k.slice(8)-1]||''):''};
const staffOf=b=>{const m=new Map();for(const [id,p] of Object.entries(S.people[b]||{}))m.set(id,{id,name:p.name||'',nick:p.nick||id,pos:p.pos||''});for(const kk of Object.keys(S.rosters).sort())if(kk.startsWith(b+'|'))for(const s of S.rosters[kk])m.set(s.id,s);
  const named=new Set([...m.values()].filter(s=>!String(s.id).startsWith('X-')).map(s=>nameKey(s.name)).filter(Boolean));return [...m.values()].filter(s=>!(String(s.id).startsWith('X-')&&named.has(nameKey(s.name))))};
const staffById=(b,id)=>staffOf(b).find(s=>s.id===id)||regRow(b,id);
// เพิ่งลงชื่อผ่านมือถือ ทะเบียนในหน้านี้ยังไม่อัปเดต: ใช้ข้อมูลที่กรอกจากแถวลงเวลาไปก่อน
const regRow=(b,id)=>{for(const kk of Object.keys(S.days))if(kk.startsWith(b+'|')){const r=((S.days[kk]||{}).rows||{})[id];if(r&&(r.nick||r.name))return{id,name:r.name||'',nick:r.nick||id,pos:r.pos||''}}};
// คนที่ลงชื่อเองและไม่อยู่ในตารางกะเดือนไหนเลย (เช่น รายวัน) แก้ชื่อ/ตำแหน่งในทะเบียนได้
const selfReg=(b,id)=>!Object.keys(S.rosters).some(kk=>kk.startsWith(b+'|')&&S.rosters[kk].some(s=>s.id===id));
const shiftStart=(k,h)=>{const d=parseKey(k);d.setHours(h,0,0,0);return d.getTime()};
const rows=(b,k)=>((S.days[b+'|'+k]||{}).rows)||{};

function watch(b,k){const kk=b+'|'+k;if(S.subs[kk])return;let fails=0;
  const tick=()=>{if(document.hidden)return;call({op:'get',path:P.att(b,k)}).then(j=>{if(fails>=2)banner('');fails=0;S.days[kk]=j.exists?j.data:{};renderLive();if(b===S.branch)freshPeople(b,k)}).catch(e=>{if(e.status===401)return logout();if(++fails>=2)banner('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ข้อมูลอาจไม่อัปเดต ('+e.message+')')})};
  tick();const t=setInterval(tick,10000);S.subs[kk]={stop:()=>clearInterval(t),tick}}
function prune(){if(!S.branch)return;const b=S.branch,t=key(new Date());const keep=new Set([t,addDays(t,-1),S.day,addDays(S.day,-1)].map(k=>b+'|'+k));
  for(const kk of Object.keys(S.subs))if(!keep.has(kk)){S.subs[kk].stop();delete S.subs[kk]}
  for(const kk of keep){const [bb,k]=kk.split('|');watch(bb,k)}
  const ms=new Set([...keep].map(kk=>kk.split('|')[1].slice(0,7)));Promise.all([...[...ms].map(m=>loadRoster(b,m)),loadPeople(b)]).then(()=>{rosterInfo();renderLive()})}
const refreshDay=(b,k)=>{const s=S.subs[b+'|'+k];if(s)s.tick()};
async function writeRec(b,k,id,patch){try{await call({op:'merge',path:P.att(b,k),data:{date:k,m:k.slice(0,7),branch:b,rows:{[id]:patch}}});refreshDay(b,k)}catch(e){banner('บันทึกไม่สำเร็จ: '+e.message);throw e}}
function banner(t){$('banner').textContent=t}

/* ---------- status ---------- */
/* break time is not part of the 9 working hours */
const brkMs=(r,now)=>{if(!r||!r.bs)return 0;const e=r.be||r.out||now||Date.now();return Math.max(0,e-r.bs)};
const workMin=(r,now)=>r&&r.in?Math.min(Math.max(0,((r.out||now||Date.now())-r.in-brkMs(r,now))/6e4),20*60):null;
function statusOf(b,s,k,now){
  const code=codeOf(b,s.id,k),h=startOf(code),r=rows(b,k)[s.id]||{};
  const o={s,code,h,g:groupOf(h),r,in:r.in,out:r.out,pos:posGroup(s.pos),onBreak:!!(r.in&&!r.out&&r.bs&&!r.be)};
  if(r.in&&r.out)o.work=workMin(r);
  if(h==null){
    if(r.in){o.g=GROUPS().some(g=>g.id===r.grp)?r.grp:groupOf(new Date(r.in).getHours());o.daily=isDaily(b,o);o.tag=['ex',o.daily?'รายวัน':'นอกตาราง'];o.unplanned=true}
    else if(/^(V|S(?!F)|ลา)/i.test(String(code).trim())){o.off=true;o.leave=true;o.tag=['wait',/^V/i.test(code)?'พักร้อน':'ลา']}
    else{o.off=true;o.tag=['wait',code||'ไม่มีกะ']}
    return o;
  }
  o.st=shiftStart(k,h);o.en=o.st+LEN()*36e5;o.plan=true;
  const g=(+C().grace||0)*6e4;
  if(r.in){
    o.late=Math.max(0,Math.round((r.in-o.st)/6e4));
    if(r.in-o.st>g){o.isLate=true;o.tag=['late','สาย '+o.late+' นาที']}else o.tag=['ok','ตรงเวลา'];
    if(r.out&&r.out<o.en+brkMs(r)-5*6e4)o.early=Math.round((o.en+brkMs(r)-r.out)/6e4);
  }else if(r.abs&&r.abs.reason){o.isAbs=now>o.st+g;o.leave=LEAVE.has(r.abs.reason);o.tag=[o.leave?'wait':'abs',r.abs.reason]}
  else if(now<=o.st+g)o.tag=['wait','รอเข้างาน'];
  else if(now<o.en){o.missing=true;o.tag=['miss','ยังไม่มา · เลย '+Math.round((now-o.st)/6e4)+' นาที']}
  else{o.isAbs=true;o.tag=['abs','ขาดงาน']}
  return o;
}
function dayList(b,k,now){
  const ids=new Set((rosterFor(b,k)||[]).map(s=>s.id));for(const id of Object.keys(rows(b,k)))ids.add(id);
  return [...ids].map(id=>{const r=rows(b,k)[id]||{},p=pOf(b,id);return (rosterFor(b,k)||[]).find(s=>s.id===id)||staffById(b,id)||{id,name:r.name||p.name||'',nick:r.nick||p.nick||id,pos:r.pos||p.pos||''}}).map(s=>statusOf(b,s,k,now));
}
// plan/came = คนที่มีกะวันนั้น / ที่เช็คอินแล้ว · ex = พนักงานที่มาในวันหยุดหรือไม่มีกะ (นอกตาราง) · tmp = พนักงานรายวันที่เช็คอินโดยไม่มีกะ · show = came+ex+tmp
// % 2 แบบ: shiftN = ตามกะ + นอกตาราง · allN = ทุกคนรวมรายวัน · คนที่ไม่มีกะบวกทั้งฝั่งมาและฝั่งแผน จึงไม่เกิน 100
const isTmp=o=>!!(o.unplanned&&o.daily);
function summarize(list){
  const show=list.filter(o=>o.in),w=list.filter(o=>o.work!=null),wSum=w.reduce((a,o)=>a+o.work,0),n=f=>list.filter(f).length;
  const byPos={},zp=()=>({plan:0,came:0,tmp:0,ex:0});for(const p of POS())byPos[p]=zp();for(const o of list){const x=byPos[o.pos]||(byPos[o.pos]=zp());if(o.plan)x.plan++;if(o.in)x[o.plan?'came':isTmp(o)?'tmp':'ex']++}
  const came=n(o=>o.plan&&o.in),tmp=n(isTmp);
  return{plan:n(o=>o.plan),show:show.length,came,tmp,ex:show.length-came-tmp,late:n(o=>o.isLate),abs:n(o=>o.isAbs),miss:n(o=>o.missing),out:n(o=>o.out),avg:w.length?wSum/w.length:null,wSum,wN:w.length,byPos};
}
const addN=(x,n)=>({came:((x||{}).came||0)+n,plan:((x||{}).plan||0)+n});
const shiftN=x=>addN(x,(x||{}).ex||0),allN=x=>addN(x,((x||{}).ex||0)+((x||{}).tmp||0));
const pctCame=x=>x.plan?Math.round(x.came/x.plan*100)+'%':'-';
const pctLb=x=>pctCame(shiftN(x))+(x.ex?' · รวมนอกตาราง '+x.ex:'')+(x.tmp?' · รายวันมาอีก '+x.tmp+' (รวมทุกคน '+pctCame(allN(x))+')':'');

/* ---------- geolocation ---------- */
const curBranch=()=>S.branches.find(b=>b.id===S.branch)||null;
function getGeo(){return new Promise((ok,no)=>{if(!navigator.geolocation)return no(new Error('อุปกรณ์นี้ไม่รองรับ GPS'));navigator.geolocation.getCurrentPosition(p=>ok({lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy}),e=>no(new Error(e.code===1?'ยังไม่ได้อนุญาตให้เว็บใช้ตำแหน่ง':'หาตำแหน่งไม่ได้ ลองใหม่อีกครั้ง')),{enableHighAccuracy:true,timeout:12000,maximumAge:30000})})}
function geoNote(){const b=curBranch();$('geoNote').textContent=b&&b.geo?'สาขานี้จำกัดพื้นที่เช็คอิน รัศมี '+(b.radius||200)+' ม. จากจุดที่ตั้งไว้ ระบบจะขอใช้ตำแหน่ง (GPS) ตอนลงเวลา':''}

/* ---------- check in / out ---------- */
function decide(id,now){
  const b=S.branch,t=key(new Date(now)),y=addDays(t,-1),L=LEN();
  return punchState({now,len:L,t,y,code:k=>codeOf(b,id,k),hr:startOf,row:k=>rows(b,k)[id],start:shiftStart});
}
const grpAt=(r,t)=>gName(GROUPS().some(g=>g.id===(r||{}).grp)?r.grp:groupOf(new Date((r&&r.in)||t).getHours()));
const altMsg=tin=>'เมื่อวานเข้างาน '+tin+' ยังไม่ได้กดออก · ถ้าเพิ่งเลิกงานกด "ออกงาน" ถ้ามาเริ่มกะใหม่กดปุ่มด้านล่าง';
function pick(id){
  const b=S.branch,s=staffById(b,id);if(!s){showPick(`<div class="res late">ไม่พบรหัส/ชื่อ “${esc(id)}”</div>`);return}
  const now=Date.now(),d=decide(id,now),L=LEN(),day1=isDaily(b,{s,r:rows(b,d.k)[id]});
  const sh=d.h==null?(day1?'พนักงานรายวัน · '+grpAt(rows(b,d.k)[id],now)+' (ตามเวลาเข้างาน)':'ไม่มีกะในตารางวันนี้'):'กะ '+pad(d.h)+':00–'+pad((d.h+L)%24)+':00'+(d.k!==key(new Date(now))?' (กะของเมื่อวาน)':'');
  let body=`${day1&&d.h==null?'':'<button class="kMonB" id="bMon">📅 ดูตารางกะทั้งเดือน</button>'}<p class="hint">${esc(s.pos)} · ${esc(s.id)}</p><h2 class="who">${esc(s.nick)} <span style="font-size:.5em;font-weight:400">${esc(s.name)}</span></h2><p>${esc(sh)}</p>`;
  if(d.act==='done')body+=`<div class="res info">ลงเวลาครบแล้ว เข้า ${hm(d.r.in)} ออก ${hm(d.r.out)}</div><button id="bCancel">ปิด</button>`;
  else if(d.act==='late')body+=`<div class="res late">${esc(lateMsg(hm(d.r.in),hm(d.until)))}</div><button id="bCancel">ปิด</button>`;
  else{const rr=d.act==='out'?(rows(b,d.k)[id]||{}):{},onB=rr.bs&&!rr.be;
    if(onB)body+=kBrkRing(rr.bs)+`<button class="big brk" id="bBrk" data-a="be">กลับจากพัก ${hm(now)}</button>`;
    body+=`<button class="big ${d.act==='out'?'out':''}${onB?' small':''}" id="bAct">${d.act==='in'?'เข้างาน':'ออกงาน'} ${hm(now)}</button>`;
    if(d.alt)body+=`<p class="hint">${esc(altMsg(hm(rr.in)))}</p><button class="big" id="bNew">เข้างานกะใหม่ ${hm(now)}</button>`;
    else if(d.act==='out'&&!rr.bs)body+=`<button class="brk2" id="bBrk" data-a="bs">🍚 พักทานข้าว (${BRK()} นาที)</button>`;
    else if(rr.be)body+=`<p class="hint">พักแล้ว ${hm(rr.bs)}–${hm(rr.be)}</p>`;
    body+=`<button id="bCancel">ไม่ใช่ฉัน</button>`}
  showPick(body);if($('kBrkCd'))kBrkTick(d.act==='out'?(rows(b,d.k)[id]||{}).bs:0);
  $('bCancel').onclick=resetPick;if($('bMon'))$('bMon').onclick=()=>kMonth(id,d.k.slice(0,7));
  if($('bBrk'))$('bBrk').onclick=async()=>{const bt=$('bBrk'),a=bt.dataset.a;bt.disabled=true;let res;
    try{res=await call({op:'punch',branch:b,k:d.k,emp:id,act:a})}catch(e){showPick(`<h2 class="who">${esc(s.nick)}</h2><div class="res late">${esc(e.message)}</div>`);clearTimeout(S.clear);S.clear=setTimeout(resetPick,6000);return}
    const msg=a==='bs'?'เริ่มพัก '+hm(res.t)+' · กลับก่อน '+hm(res.t+BRK()*6e4):'กลับจากพัก '+hm(res.t);
    showPick(`<h2 class="who">${esc(s.nick)}</h2><div class="res ${a==='bs'?'info':'ok'}">${esc(msg)}</div>`);if(a==='bs')kBrkFull(s.nick,res.t,15000);S.recent.unshift({n:s.nick,m:msg});S.recent=S.recent.slice(0,8);renderRecent();refreshDay(b,d.k);clearTimeout(S.clear);if(a!=='bs')S.clear=setTimeout(resetPick,5000)};
  const punch=async(btn,isNew)=>{
    btn.disabled=true;let dd=decide(id,Date.now());if(isNew&&dd.alt)dd=dd.alt;else if(isNew)return pick(id);if(dd.act!=='in'&&dd.act!=='out')return pick(id);let geo=null;
    const br=curBranch();
    if(br&&br.geo){btn.textContent='กำลังตรวจตำแหน่ง…';try{geo=await getGeo()}catch(e){showPick('<div class="res late">'+esc(e.message)+'</div>');return}}
    let res;try{res=await call({op:'punch',branch:b,k:dd.k,emp:id,act:dd.act,geo})}catch(e){showPick(`<h2 class="who">${esc(s.nick)}</h2><div class="res late">${esc(e.message)}</div>`);refreshDay(b,dd.k);clearTimeout(S.clear);S.clear=setTimeout(resetPick,6000);return}
    const t=res.t;let msg,cls='ok';
    if(dd.act==='in'){const late=dd.h==null?0:Math.round((t-shiftStart(dd.k,dd.h))/6e4);if(dd.h==null&&day1){msg='เข้างาน '+hm(t)+' · '+grpAt(null,t)}else if(dd.h==null){msg='เข้างาน '+hm(t)+' · ไม่มีกะในตาราง แจ้งหัวหน้า';cls='info'}else if(late>(+C().grace||0)){msg='เข้างาน '+hm(t)+' · สาย '+late+' นาที';cls='late'}else msg='เข้างาน '+hm(t)+' · ตรงเวลา'}
    else msg='ออกงาน '+hm(t)+' · ขอบคุณครับ/ค่ะ';
    showPick(`<h2 class="who">${esc(s.nick)}</h2><div class="res ${cls}">${esc(msg)}</div>`);
    S.recent.unshift({n:s.nick,m:msg});S.recent=S.recent.slice(0,8);renderRecent();refreshDay(b,dd.k);
    clearTimeout(S.clear);S.clear=setTimeout(resetPick,5000);
  };
  if($('bAct'))$('bAct').onclick=()=>punch($('bAct'));
  if($('bNew'))$('bNew').onclick=()=>punch($('bNew'),true);
  clearTimeout(S.clear);S.clear=setTimeout(resetPick,20000);
}
function showPick(h){$('pick').innerHTML=h}
/* kiosk: one person's whole-month roster popup */
function codeInfo(c){c=String(c||'').trim();const h=startOf(c);
  if(h!=null)return {cls:/^W\d|^\*/i.test(c)?'wh':'wk',t:pad(h)+':00',t2:pad((h+LEN())%24)+':00',lb:/^W\d/i.test(c)?'ทำงานวันหยุด':''};
  if(!c)return {cls:'na',t:'-',lb:''};if(/^F/i.test(c))return {cls:'off',t:'หยุด',lb:''};if(/^C/i.test(c))return {cls:'off',t:'หยุด',lb:'ประเพณี'};if(/^SF$/i.test(c))return {cls:'off',t:'หยุด',lb:'วันหยุดพิเศษ'};
  if(/^V/i.test(c))return {cls:'lv',t:'พักร้อน',lb:''};if(/^(S|ลา)/i.test(c))return {cls:'lv',t:'ลา',lb:''};if(/^W$/i.test(c))return {cls:'wk',t:'ทำงาน',lb:''};return {cls:'na',t:c,lb:''}}
async function kMonth(id,m){const b=S.branch;let ov=$('kMonOv');if(!ov){ov=document.createElement('div');ov.id='kMonOv';document.body.appendChild(ov)}
  ov.hidden=false;ov.innerHTML='<div class="kmo"><p class="note">กำลังโหลดตารางกะ…</p></div>';await loadRoster(b,m);
  const s=staffById(b,id)||{nick:id,name:'',pos:''},r=S.rosters[b+'|'+m],row=r&&r.find(x=>x.id===id),[y,mo]=m.split('-').map(Number),nd=new Date(y,mo,0).getDate(),first=(new Date(y,mo-1,1).getDay()+6)%7,today=key(new Date());
  let cells='',n={wk:0,off:0,lv:0,wh:0};for(let i=0;i<first;i++)cells+='<div class="kmd e"></div>';
  for(let d=1;d<=nd;d++){const k=m+'-'+pad(d),c=row?row.d[d-1]:'',x=codeInfo(c);if(n[x.cls]!=null)n[x.cls]++;const dow=(first+d-1)%7;
    cells+=`<div class="kmd ${x.cls}${k===today?' today':''}${dow>4?' we':''}"><span class="kdn">${d}</span><b>${esc(x.t)}</b>${x.t2?`<small>ถึง ${x.t2}</small>`:''}${x.lb?`<small>${esc(x.lb)}</small>`:''}</div>`}
  const prev=new Date(y,mo-2,1),next=new Date(y,mo,1),mk=dt=>dt.getFullYear()+'-'+pad(dt.getMonth()+1);
  ov.innerHTML=`<div class="kmo"><div class="kmoH"><div><div class="note">${esc(s.pos||'')} · ${esc(id)}</div><h2>${esc(s.nick)} <span>${esc(s.name||'')}</span></h2></div><button class="kmoX" id="kMonX" aria-label="ปิด">✕ ปิด</button></div>
  <div class="kmoM"><button id="kMonP">‹</button><b>ตารางกะ ${TH_MON_FULL[mo-1]} ${y+543}</b><button id="kMonN">›</button></div>
  ${row?`<div class="kmoS"><span class="wk">ทำงาน <b>${n.wk+n.wh}</b> วัน</span><span class="off">หยุด <b>${n.off}</b> วัน</span>${n.lv?`<span class="lv">ลา/พักร้อน <b>${n.lv}</b> วัน</span>`:''}${n.wh?`<span class="wh">ทำงานวันหยุด <b>${n.wh}</b> วัน</span>`:''}<span class="note">กะละ ${LEN()} ชม.</span></div>
  <div class="kmg">${['จ.','อ.','พ.','พฤ.','ศ.','ส.','อา.'].map((w,i)=>`<div class="kmw${i>4?' we':''}">${w}</div>`).join('')}${cells}</div>`:'<div class="res info">ยังไม่มีตารางกะของเดือนนี้สำหรับคนนี้</div>'}</div>`;
  const close=()=>{ov.hidden=true;ov.innerHTML=''};$('kMonX').onclick=close;ov.onclick=e=>{if(e.target===ov)close()};
  $('kMonP').onclick=()=>kMonth(id,mk(prev));$('kMonN').onclick=()=>kMonth(id,mk(next));clearTimeout(S.clear)}
/* kiosk: big lunch-break countdown */
let kBrkT=0;
function kBrkRing(bs){const end=bs+BRK()*6e4;return `<div class="brkBox" style="margin:8px 0"><p class="note" style="margin:0">เริ่มพัก ${hm(bs)} · กลับก่อน ${hm(end)}</p><div class="brkRing"><div class="brkCd" id="kBrkCd">--:--</div><div class="note" id="kBrkLb">เวลาพักที่เหลือ</div></div><div class="brkBar"><i id="kBrkBar"></i></div></div>`}
function kBrkFull(nick,bs,ms){const end=bs+BRK()*6e4;let ov=$('kBrkOv');if(!ov){ov=document.createElement('div');ov.id='kBrkOv';document.body.appendChild(ov)}
  ov.innerHTML=`<div class="kbo"><div class="kboT">🍚 พักทานข้าว</div><div class="kboN">${esc(nick)}</div><div class="brkRing kboR"><div class="brkCd" id="kBrkCd">--:--</div><div class="note" id="kBrkLb">เวลาพักที่เหลือ</div></div><div class="kboS">เริ่มพัก ${hm(bs)} · กลับก่อน <b>${hm(end)}</b></div><div class="brkBar" style="max-width:720px"><i id="kBrkBar"></i></div><p class="kboH">กลับมาแล้ว แตะชื่อตัวเองอีกครั้ง แล้วกด "กลับจากพัก" · หรือสแกน QR ด้วยมือถือเพื่อดูเวลาที่เหลือ</p><button class="big" id="kBrkX">ปิด (<span id="kBrkS"></span>)</button></div>`;
  ov.hidden=false;kBrkTick(bs);let left=Math.round((ms||15000)/1000);const close=()=>{ov.hidden=true;ov.innerHTML='';clearInterval(cd);resetPick()};
  const cd=setInterval(()=>{left--;const e=$('kBrkS');if(e)e.textContent=left+' วิ';if(left<=0)close()},1000);$('kBrkS').textContent=left+' วิ';$('kBrkX').onclick=close;ov.onclick=e=>{if(e.target===ov)close()}}
function kBrkTick(bs){const end=bs+BRK()*6e4;const t=()=>{const el=$('kBrkCd');if(!el){clearInterval(kBrkT);return}const r=end-Date.now();el.textContent=r>=0?mmss(r):'+'+mmss(-r);el.classList.toggle('over',r<0);$('kBrkLb').textContent=r>=0?'เวลาพักที่เหลือ':'เกินเวลาพักแล้ว';$('kBrkBar').style.width=Math.max(0,Math.min(100,r/(BRK()*6e4)*100))+'%'};clearInterval(kBrkT);t();kBrkT=setInterval(t,1000)}
function resetPick(){showPick('<p class="hint">หรือแตะชื่อตัวเองด้านล่าง เพื่อลงเวลาเข้า/ออกงาน</p>');const q=$('q');q.value='';if(location.hash==='#kiosk')q.focus();renderKiosk()}
function renderRecent(){$('recent').innerHTML=S.recent.map(x=>`<li><b>${esc(x.n)}</b><span>${esc(x.m)}</span></li>`).join('')||'<li class="hint">ยังไม่มี</li>'}
function findStaff(q){q=q.trim();if(!q)return null;const a=staffOf(S.branch);return a.find(s=>s.id===q)||a.find(s=>s.nick===q)||null}

/* ---------- kiosk ---------- */
function curGroup(){const h=new Date().getHours();return groupOf(h>=21||h<3?21:h)}
// รายชื่อของแท็บกะ: กะดึกนับจากคืนของวัน k คือกะที่เริ่มเย็น/ค่ำของวัน k รวมกับกะที่เริ่มหลังเที่ยงคืน (00–03) ของวันถัดไป
function shiftList(b,k,g,night,now){const L=(kk,f)=>dayList(b,kk,now).filter(o=>o.g===g&&(o.plan||o.in)&&f(o.h??new Date(o.in).getHours())).map(o=>({...o,k:kk}));
  return night?[...L(k,h=>h>=12),...L(addDays(k,1),h=>h<12)]:L(k,()=>true)}
function renderKiosk(){
  if(!S.branch)return;
  const now=new Date();$('clock').textContent=pad(now.getHours())+':'+pad(now.getMinutes());$('today').textContent=thDate(key(now))+' · '+brName(S.branch);
  const g=S.kGroup||curGroup();const GG=GROUPS();
  const all=g==='all';
  $('kShifts').style.gridTemplateColumns='repeat('+(GG.length+1)+',minmax(0,1fr))';
  $('kShifts').innerHTML=GG.map(x=>`<button data-g="${esc(x.id)}" aria-pressed="${x.id===g}">${esc(String(x.name).replace('กะ',''))}<span>เริ่ม ${pad(x.from)}–${pad(x.to)} น.</span></button>`).join('')+`<button data-g="all" aria-pressed="${all}">ทั้งวัน<span>ทุกกะวันนี้</span></button>`+`<p class="hint" id="kgBack" style="grid-column:1/-1;margin:2px 0 0;text-align:right"></p>`;
  const dg=all?curGroup():g;const gg=GG.find(x=>x.id===dg);const night=gg&&+gg.from>+gg.to;
  const k=(!all&&night&&now.getHours()<12)?addDays(key(now),-1):key(now);
  const kd=(night&&now.getHours()<12)?addDays(key(now),-1):key(now);
  const D=shiftList(S.branch,kd,dg,night,now.getTime());
  $('doorGrp').textContent=(gg?gg.name:'')+' · คนเข้างาน / แผน';
  // หน้าประตู: แยกตามชื่อตำแหน่งจริงในตารางกะ ไม่รวมหัวหน้า (Supervisor, Fulfillment Manager / FFM, Section Manager / SM)
  const EXC=/supervisor|fulfil+ment\s*manager|section\s*manager|^ffm\b|^sm[_\s-]/i;
  const PM=new Map();for(const o of D){const raw=String(o.s.pos||'').replace(/\s+/g,' ').trim();if(raw&&EXC.test(raw))continue;const g=!raw||raw==='-'?'อื่น ๆ':/loader/i.test(raw)?'Loader':/picker/i.test(raw)?'Picker':/planner|admin/i.test(raw)?'Planner':raw;const kk=g.toLowerCase().replace(/[\s-]/g,'');const x=PM.get(kk)||{n:g,a:0,p:0};if(o.in&&!o.out)x.a++;if(o.plan)x.p++;PM.set(kk,x)}
  const ORD=['Picker','Loader','Planner'],oi=n=>{const i=ORD.indexOf(n);return i<0?(n==='อื่น ๆ'?99:9):i};const PR=[...PM.values()].sort((a,b)=>oi(a.n)-oi(b.n)||b.p-a.p||a.n.localeCompare(b.n)),TA=PR.reduce((t,x)=>t+x.a,0),TP=PR.reduce((t,x)=>t+x.p,0);
  $('doorPos').classList.toggle('many',PR.length>7);
  $('doorPos').innerHTML=PR.map(x=>`<div><span>${esc(x.n)}</span><b class="${x.a<x.p?'lo':'ok'}">${x.a}/${x.p}</b></div>`).join('')+`<div class="tot"><span>Total</span><b class="${TA<TP?'lo':'ok'}">${TA}/${TP}</b></div>`;
  const q=$('q').value.trim().toLowerCase();
  let list=all?dayList(S.branch,k,now.getTime()).filter(o=>o.plan||o.in):shiftList(S.branch,k,g,night,now.getTime());const nPlan=list.filter(o=>o.plan).length,nDay=list.filter(o=>o.daily).length,nEx=list.length-nPlan-nDay;
  if(q)list=staffOf(S.branch).filter(s=>s.nick.toLowerCase().includes(q)||s.id.toLowerCase().includes(q)||s.name.toLowerCase().includes(q)).map(s=>{const kk=decide(s.id,now.getTime()).k;return {...statusOf(S.branch,s,kk,now.getTime()),k:kk}});
  list.sort((a,b)=>(a.h??99)-(b.h??99)||a.s.nick.localeCompare(b.s.nick,'th'));
  const fit=t=>{const n=String(t).length;return n>22?'fs3':n>14?'fs2':''};
  $('tiles').innerHTML=list.map(o=>`<button class="tile ${o.out?'out':o.in?'in':''}${o.daily?' dly':''}" data-id="${esc(o.s.id)}" title="${esc(o.s.name+' · '+o.s.pos)}"><b class="${fit(o.s.nick)}">${esc(o.s.nick)}</b><i class="${fit(o.s.pos)}">${esc(o.s.pos||o.pos)}</i>${o.daily?`<i>${esc(o.s.name&&o.s.name!==o.s.nick?o.s.name+' · ':'')}${esc(o.s.id)}</i>`:''}<i>${o.h!=null?'กะ '+pad(o.h)+':00–'+pad((o.h+LEN())%24)+':00'+(q&&o.k!==key(now)?' (เมื่อวาน)':''):o.daily?'รายวัน · '+esc(gName(o.g)):o.in?'นอกตาราง':esc(o.code||'ไม่มีกะ')}</i>${o.in?`<i>เข้า ${hm(o.in)}${o.out?' · ออก '+hm(o.out):''}${o.isLate?' · สาย '+o.late+' น.':''}${o.onBreak?' · กำลังพัก':''}</i>`:''}</button>`).join('');
  $('tileHead').textContent=q?'ผลค้นหา “'+$('q').value.trim()+'”':(k!==key(now)?'กะดึกเมื่อคืน · ':'')+'ตารางกะ'+thDate(k)+' · '+(all?'ทุกกะ':(gg?gg.name:''))+' · '+nPlan+' คน'+(nDay?' + รายวัน '+nDay:'')+(nEx?' + นอกตาราง '+nEx:'');
  $('tileHint').textContent=q?'ค้นจากพนักงานทั้งหมดของสาขา':(list.length?(k!==key(now)?'รายชื่อนี้คือกะที่เริ่มเมื่อคืน ไม่ใช่กะของวันนี้ · ':'')+'สีน้ำเงิน = เข้างานแล้ว · สีจาง = ออกงานแล้ว':'ไม่มีพนักงานในกะนี้ หรือยังไม่ได้อัปโหลดตารางกะของเดือนนี้');
  const nt=q?[]:(rosterFor(S.branch,k)||[]).map(s=>[s.nick,s.d[+k.slice(8)-1]||'']).filter(([,c])=>c&&startOf(c)==null&&!/^(F|C|SF|V|S|ลา)$/.test(c));
  if(nt.length)$('tileHint').textContent+=' · รหัสกะที่ไม่ระบุเวลา จึงไม่อยู่ในแท็บกะ: '+nt.slice(0,8).map(([n,c])=>n+' ('+c+')').join(', ')+(nt.length>8?' …':'');
  geoNote();
}

/* ---------- office: ตาราง ตำแหน่ง×ชั่วโมง, ตำแหน่ง×ประเภท, ต้องดำเนินการ ---------- */
const PSHOW=list=>{const star=new Set(POSL().filter(p=>String(p.kw).trim()==='*').map(p=>p.name));return POS().filter(p=>!star.has(p)||list.some(o=>o.pos===p&&(o.plan||o.in)))};
function renderHourGrid(list,now){
  const P=list.filter(o=>o.plan),U=list.filter(o=>o.in);
  if(!P.length&&!U.length){$('hg').innerHTML='<tbody><tr><td class="note">ยังไม่มีแผนหรือคนเข้างานในวันนี้</td></tr></tbody>';return}
  const t0=Math.min(...P.map(o=>o.st),...U.map(o=>o.in)),t1=Math.max(...P.map(o=>o.en),...U.map(o=>o.out||o.in+LEN()*36e5));
  const H=[];for(let t=Math.floor(t0/36e5)*36e5;t<t1&&H.length<24;t+=36e5)H.push(t);
  const cell=(L,T)=>{const m=T+18e5,pl=L.filter(o=>o.plan&&o.st<=m&&m<o.en).length;if(m>now+18e5)return pl?`<td class="na">${pl}</td>`:'<td class="na">·</td>';const pr=L.filter(o=>o.in&&o.in<=m&&(!o.out||o.out>m)).length;if(!pl&&!pr)return '<td class="na">·</td>';return `<td class="${pr<pl?'lo':'full'}">${pr}/${pl}</td>`};
  const PS=PSHOW(list);
  $('hg').innerHTML='<thead><tr><th>ตำแหน่ง</th>'+H.map(t=>`<th>${pad(new Date(t).getHours())}</th>`).join('')+'</tr></thead><tbody>'+
    PS.map(p=>{const L=list.filter(o=>o.pos===p);return `<tr><td>${esc(p)}</td>${H.map(T=>cell(L,T)).join('')}</tr>`}).join('')+
    `<tr class="tot"><td>รวม</td>${H.map(T=>cell(list,T)).join('')}</tr></tbody>`;
}
function renderPosType(b,list){
  const PS=PSHOW(list),In=list.filter(o=>o.in),c=(p,t)=>In.filter(o=>(!p||o.pos===p)&&(!t||typeOf(b,o)===t)).length;
  $('ptT').innerHTML='<thead><tr><th>ตำแหน่ง</th>'+TYPES.map(t=>`<th>${t}</th>`).join('')+'<th>รวม</th></tr></thead><tbody>'+
    PS.map(p=>`<tr><td>${esc(p)}</td>${TYPES.map(t=>`<td>${c(p,t)}</td>`).join('')}<td><b>${c(p)}</b></td></tr>`).join('')+
    `<tr class="tot"><td>รวม</td>${TYPES.map(t=>`<td>${c(null,t)}</td>`).join('')}<td>${c()}</td></tr></tbody>`;
}
function renderTodo(b,k,list,now){
  const T=[];
  for(const o of list.filter(o=>o.missing))T.push({o,k,why:o.tag[1],sel:true});
  const forgot=(L,kk)=>L.filter(o=>o.in&&!o.out&&now>(o.plan?o.en:o.in+LEN()*36e5)+36e5).forEach(o=>T.push({o,k:kk,why:'ลืมออกงาน'+(kk!==k?' ('+shortDate(kk)+')':'')+' · เข้า '+hm(o.in),edit:true}));
  forgot(list,k);if(k===key(new Date()))forgot(dayList(b,addDays(k,-1),now),addDays(k,-1));
  for(const o of list.filter(o=>o.unplanned))T.push({o,k,why:(o.daily?'รายวัน · '+gName(o.g):'นอกตาราง · '+typeOf(b,o))+' · เข้า '+hm(o.in),edit:true});
  $('todoN').textContent=T.length;
  $('todo').innerHTML=T.map(x=>`<div><span><b>${esc(x.o.s.nick)}</b> · ${esc(x.o.pos)}<small>${esc(x.why)}</small></span>${x.sel?`<select data-abs="${esc(x.o.s.id)}" aria-label="เหตุผล">${REASONS.map(r=>`<option ${((x.o.r.abs||{}).reason||'')===r?'selected':''} value="${esc(r)}">${r||'เลือกเหตุผล'}</option>`).join('')}</select>`:`<button data-edit="${esc(x.o.s.id)}" data-k="${esc(x.k)}">แก้เวลา</button>`}</div>`).join('')||'<p class="note">ไม่มีรายการ</p>';
}

/* ---------- office ---------- */
function renderOffice(){
  if(!S.branch||S.role==='kiosk')return;
  const ae=document.activeElement;if(ae&&ae.closest&&ae.matches('input,select')&&ae.closest('#office table'))return;
  const now=Date.now(),k=S.day,b=S.branch,fp=$('fPos').value,ft=$('fType').value;
  const list=dayList(b,k,now).filter(o=>(!fp||o.pos===fp)&&(!ft||typeOf(b,o)===ft)),sm=summarize(list);
  const inNow=list.filter(o=>o.in&&!o.out).length,onPlan=list.filter(o=>o.plan&&now>=o.st&&now<o.en).length;
  const absN=list.filter(o=>o.isAbs&&!o.leave).length,leaveN=list.filter(o=>o.leave).length;
  $('kpis').innerHTML=[
    ['hl',inNow+'<span style="font-size:.45em"> / '+onPlan+'</span>','อยู่ในงานตอนนี้ / แผนชั่วโมงนี้'],
    ['',shiftN(sm).came+'<span style="font-size:.45em"> / '+shiftN(sm).plan+'</span>','มาทำงานวันนี้ / แผน · '+pctLb(sm)],
    ['',sm.out+'<span style="font-size:.45em"> / '+sm.show+'</span>','ออกงานแล้ว (สะสม) / เข้างาน'],
    [sm.late?'warn':'',sm.late,'มาสาย (เกิน '+(+C().grace||0)+' นาที)'],
    [sm.miss?'warn':'',sm.miss,'ยังไม่มา (กะเริ่มแล้ว)'],
    [absN?'bad':'',absN,'ขาดงาน'],
    ['',leaveN,'ลา / พักร้อน'],
    [list.some(o=>o.onBreak&&now-o.r.bs>BRK()*6e4)?'warn':'',list.filter(o=>o.onBreak).length,'กำลังพักทานข้าว'+(list.some(o=>o.onBreak&&now-o.r.bs>BRK()*6e4)?' · มีคนพักเกิน':'')],
    ['',dur(sm.avg),'ชม.ทำงานเฉลี่ย ('+sm.wN+' คนที่ออกแล้ว)']
  ].map(([c,n,l])=>`<div class="kpi ${c}"><div class="num">${n}</div><p>${l}</p></div>`).join('');
  renderHourGrid(list,now);renderPosType(b,list);renderTodo(b,k,list,now);
  $('shifts').style.gridTemplateColumns='repeat('+Math.min(3,GROUPS().length)+',minmax(0,1fr))';
  const PSall=PSHOW(list);
  $('shifts').innerHTML=GROUPS().map(g=>{
    const L=list.filter(o=>o.g===g.id);
    const rowsH=PSall.map(p=>[p,L.filter(o=>o.plan&&o.pos===p).length,L.filter(o=>o.in&&o.pos===p).length]);
    const tp=rowsH.reduce((a,r)=>a+r[1],0),ts=rowsH.reduce((a,r)=>a+r[2],0);
    const hs=[...new Set(L.filter(o=>o.plan).map(o=>o.h))].sort((a,b)=>a-b).map(h=>pad(h)+':00').join(', ');
    return `<div class="shift"><h3>${esc(g.name)}</h3><div class="t">${hs?'เริ่ม '+hs:'เริ่ม '+pad(g.from)+':00–'+pad(g.to)+':00'}</div><div class="prog"><i style="width:${tp?Math.min(100,ts/tp*100):0}%"></i></div>
    <table class="pst"><thead><tr><th>ตำแหน่ง</th><th class="n">Plan</th><th class="n">Show</th><th class="n">Diff</th></tr></thead><tbody>
    ${rowsH.map(([p,P,Sh])=>`<tr><td>${esc(p)}</td><td class="n">${P}</td><td class="n">${Sh}</td><td class="n ${P-Sh>0?'diff':''}">${P-Sh}</td></tr>`).join('')}
    <tr><td>Total</td><td class="n">${tp}</td><td class="n">${ts}</td><td class="n ${tp-ts>0?'diff':''}">${tp-ts}</td></tr></tbody></table></div>`}).join('');
  const F={all:['ทั้งหมด',o=>o.plan||o.in],late:['มาสาย',o=>o.isLate],miss:['ยังไม่มา',o=>o.missing],abs:['ขาด/ลา',o=>o.isAbs],in:['อยู่ในงาน',o=>o.in&&!o.out],ex:['นอกตาราง',o=>o.unplanned],off:['วันหยุด',o=>o.off]};
  $('chips').innerHTML=Object.entries(F).map(([id,[n,f]])=>`<button data-f="${id}" aria-pressed="${S.filter===id}">${n} ${list.filter(f).length}</button>`).join('');
  const L=list.filter(F[S.filter][1]).sort((a,b)=>(a.h??99)-(b.h??99)||a.s.nick.localeCompare(b.s.nick,'th'));
  $('listSub').textContent=brName(b)+' · '+thDate(k)+' · '+L.length+' คน';
  $('list').innerHTML='<thead><tr><th>#</th><th>ชื่อ</th><th>ตำแหน่ง</th><th>Shift</th><th>เวลาทำงาน</th><th>เข้า</th><th>ออก</th><th>ชม.จริง</th><th>สถานะ</th><th></th></tr></thead><tbody>'+
    L.map((o,i)=>`<tr><td>${i+1}</td><td><b>${esc(o.s.nick)}</b> <span class="note">${esc(o.s.name)}${o.daily?' · '+esc(o.s.id):''}</span></td><td>${esc(o.pos)}</td><td>${esc(o.g?gName(o.g).replace('กะ',''):'-')}</td><td>${o.h!=null?pad(o.h)+':00–'+pad((o.h+LEN())%24)+':00':esc(o.code||'-')}</td><td>${hm(o.in)}</td><td>${hm(o.out)}${o.early?' <span class="tag late">ก่อน '+o.early+' น.</span>':''}</td><td>${o.work!=null?dur(o.work):''}</td><td><span class="tag ${o.tag[0]}">${esc(o.tag[1])}</span>${o.r.note?' <span class="note">'+esc(o.r.note)+'</span>':''}</td><td><button data-edit="${esc(o.s.id)}">${o.daily?'แก้ไข':'แก้เวลา'}</button></td></tr>`).join('')+'</tbody>';
  const A=list.filter(o=>o.isAbs||o.missing);
  $('audit').innerHTML=A.length?'<thead><tr><th>ชื่อ</th><th>ตำแหน่ง</th><th>กะ</th><th>สถานะ</th><th>เหตุผล</th><th>หมายเหตุ</th></tr></thead><tbody>'+A.map(o=>`<tr><td><b>${esc(o.s.nick)}</b></td><td>${esc(o.pos)}</td><td>${pad(o.h)}:00</td><td><span class="tag ${o.tag[0]}">${esc(o.missing?o.tag[1]:'ไม่มาทำงาน')}</span></td><td><select data-abs="${esc(o.s.id)}">${REASONS.map(r=>`<option ${((o.r.abs||{}).reason||'')===r?'selected':''} value="${esc(r)}">${r||'— เลือก —'}</option>`).join('')}</select></td><td><input data-absn="${esc(o.s.id)}" value="${esc((o.r.abs||{}).note||'')}" placeholder="เช่น โทรแจ้ง 06:10"></td></tr>`).join('')+'</tbody>':'<tbody><tr><td class="note">ยังไม่มีคนขาดในวันนี้</td></tr></tbody>';
}
function renderLive(){renderKiosk();renderOffice();regCount()}

/* ---------- office: รายชื่อคนที่ลงทะเบียน (ดู / ลบ / กู้คืน) ---------- */
const regCount=()=>{$('regN').textContent=S.people[S.branch]?Object.keys(S.people[S.branch]).length:'…'};
function renderReg(){
  const b=S.branch,q=$('rgQ').value.trim().toLowerCase(),ft=$('rgType').value;
  const at=t=>t?new Date(t).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'2-digit'})+' '+hm(t):'-';
  const type=(id,p)=>p.type||(id.startsWith('D-')?'รายวัน':'ประจำ');
  const L=(M,by)=>Object.entries(M||{}).filter(([id,p])=>(!ft||type(id,p)===ft)&&(!q||[id,p.nick,p.name].some(v=>String(v||'').toLowerCase().includes(q)))).sort((x,y)=>(y[1][by]||0)-(x[1][by]||0));
  const t=key(new Date()),on=id=>[t,addDays(t,-1)].some(k=>{const r=rows(b,k)[id];return r&&r.in&&!r.out&&Date.now()-r.in<OUT_H*36e5});
  const who=(id,p)=>`<td><b>${esc(p.nick||id)}</b> <span class="note">${esc(p.name||'')}</span></td><td>${esc(id)}</td><td>${esc(type(id,p))}</td><td>${esc(p.pos||'-')}</td>`;
  const A=L(S.people[b],'at'),G=L(S.gone[b],'del'),all=Object.keys(S.people[b]||{}).length;
  $('rgSub').textContent=brName(b)+' · '+(A.length===all?all+' คน':'พบ '+A.length+' จาก '+all+' คน');
  $('rgList').innerHTML='<thead><tr><th>ชื่อ</th><th>รหัส</th><th>ประเภท</th><th>ตำแหน่ง</th><th>ลงทะเบียนเมื่อ</th><th></th></tr></thead><tbody>'+(A.map(([id,p])=>`<tr>${who(id,p)}<td>${at(p.at)}${on(id)?' <span class="tag ok">อยู่ในงาน</span>':''}${selfReg(b,id)?'':' <span class="tag wait">อยู่ในตารางกะ</span>'}</td><td><button type="button" class="rgDel" data-del="${esc(id)}">ลบ</button></td></tr>`).join('')||`<tr><td colspan="6" class="note">${all?'ไม่พบชื่อที่ค้นหา':'ยังไม่มีคนลงทะเบียนในสาขานี้'}</td></tr>`)+'</tbody>';
  $('rgGone').hidden=!G.length;$('rgGoneN').textContent=G.length;
  $('rgOld').innerHTML='<thead><tr><th>ชื่อ</th><th>รหัส</th><th>ประเภท</th><th>ตำแหน่ง</th><th>ลบเมื่อ</th><th></th></tr></thead><tbody>'+G.map(([id,p])=>`<tr>${who(id,p)}<td>${at(p.del)}</td><td><button type="button" data-back="${esc(id)}">กู้คืน</button></td></tr>`).join('')+'</tbody>';
}
async function openReg(){const b=S.branch;$('rgQ').value='';$('rgType').value='';$('rgMsg').textContent='กำลังโหลด…';renderReg();if(!$('regDlg').open)$('regDlg').showModal();
  const ok=await loadPeople(b);if(b!==S.branch)return;$('rgMsg').textContent=ok?'':'โหลดรายชื่อล่าสุดไม่สำเร็จ ลองปิดแล้วเปิดใหม่';renderReg();regCount()}
async function regAct(btn,id,del){const b=S.branch,p=pOf(b,id),n=[p.nick,p.name].filter(Boolean).join(' · ')||id;
  if(del&&!confirm('ลบ '+n+' ('+id+') ออกจากรายชื่อคนลงทะเบียน?\n\nเวลาเข้า-ออกที่ลงไว้แล้วยังอยู่ในรายงาน'+(selfReg(b,id)?'\nถ้าจะมาทำงานอีก ต้องสแกน QR ลงทะเบียนใหม่ หรือกดกู้คืน':'\nคนนี้อยู่ในตารางกะ ชื่อในตารางกะจะไม่ถูกลบ')))return;
  btn.disabled=true;$('rgMsg').textContent='กำลังบันทึก…';
  try{await call({op:del?'person-del':'person-restore',branch:b,emp:id});await loadPeople(b);$('rgMsg').textContent=(del?'ลบ ':'กู้คืน ')+n+' แล้ว'}
  catch(e){$('rgMsg').textContent=(del?'ลบ':'กู้คืน')+'ไม่สำเร็จ: '+e.message}
  renderReg();renderLive()}
$('regBtn').onclick=openReg;$('rgClose').onclick=()=>$('regDlg').close();
$('rgQ').addEventListener('input',renderReg);$('rgType').addEventListener('change',renderReg);
$('regDlg').addEventListener('click',e=>{const t=e.target.closest('[data-del],[data-back]');if(t)regAct(t,t.dataset.del||t.dataset.back,!!t.dataset.del)});

/* ---------- month data (office per-person + monitor) ---------- */
async function loadMonthData(br,m){
  const [a,r]=await Promise.all([call({op:'list',kind:'att',branch:br,month:m}),call({op:'list',kind:'roster',branch:br,month:m})]);
  const days={};for(const d of a.docs){const [,b,,k]=d.path.split('/');days[b+'|'+k]=d.data}
  for(const d of r.docs){const [,b,,mm]=d.path.split('/');if(Array.isArray(d.data.staff))putRoster(b,mm,d.data)}
  return days;
}
function withDays(days,fn){const save=S.days;S.days={...S.days,...days};try{return fn()}finally{S.days=save}}
async function loadMonth(){
  const m=$('mon').value,b=S.branch;if(!m)return;$('monT').innerHTML='<tbody><tr><td class="note">กำลังโหลด…</td></tr></tbody>';
  let days;try{days=await loadMonthData(b,m)}catch(e){$('monT').innerHTML='<tbody><tr><td class="note">โหลดไม่สำเร็จ: '+esc(e.message)+'</td></tr></tbody>';return}
  const now=Date.now(),today=key(new Date()),agg=new Map();const [y,mm]=m.split('-').map(Number),nd=new Date(y,mm,0).getDate();
  withDays(days,()=>{for(let i=1;i<=nd;i++){const k=m+'-'+pad(i);if(k>today)break;if(!days[b+'|'+k])S.days[b+'|'+k]={};
    for(const o of dayList(b,k,now)){const a=agg.get(o.s.id)||{s:o.s,pos:o.pos,plan:0,show:0,late:0,lateMin:0,abs:0,work:0,wN:0,why:{}};
      if(o.plan)a.plan++;if(o.in)a.show++;if(o.isLate){a.late++;a.lateMin+=o.late}if(o.work!=null){a.work+=o.work;a.wN++}if(o.isAbs){a.abs++;const w=(o.r.abs||{}).reason||'ไม่ระบุ';a.why[w]=(a.why[w]||0)+1}agg.set(o.s.id,a)}}});
  const R=[...agg.values()].filter(a=>a.plan||a.show).sort((a,b)=>b.abs-a.abs||b.late-a.late);
  $('monT').innerHTML=R.length?'<thead><tr><th>ชื่อ</th><th>ตำแหน่ง</th><th class="n">วันตามแผน</th><th class="n">มา</th><th class="n">ชม.เฉลี่ย/วัน</th><th class="n">สาย (ครั้ง)</th><th class="n">สายรวม (นาที)</th><th class="n">ขาด/ลา</th><th>เหตุผล</th></tr></thead><tbody>'+R.map(a=>`<tr><td><b>${esc(a.s.nick)}</b></td><td>${esc(a.pos)}</td><td class="n">${a.plan}</td><td class="n">${a.show}</td><td class="n">${a.wN?dur(a.work/a.wN):'-'}</td><td class="n ${a.late?'diff':''}">${a.late}</td><td class="n">${a.lateMin||''}</td><td class="n ${a.abs?'diff':''}">${a.abs}</td><td class="note">${esc(Object.entries(a.why).map(([w,n])=>w+' '+n).join(', '))}</td></tr>`).join('')+'</tbody>':'<tbody><tr><td class="note">ยังไม่มีตารางกะหรือข้อมูลของเดือนนี้</td></tr></tbody>';
}

/* ---------- monitor ---------- */
async function loadMonitor(){
  const k=$('mDay').value||key(new Date()),m=k.slice(0,7);
  const scope=S.role==='admin'?($('mBr').value||'*'):S.branch;
  $('mMsg').textContent='กำลังโหลด…';
  let days;try{days=await loadMonthData(scope,m)}catch(e){$('mMsg').textContent='โหลดไม่สำเร็จ: '+e.message;return}
  if(scope==='*'||scope==='cfw')for(const kk of Object.keys(DEFAULT_ROSTER))if(!S.rosters[kk]||!S.rosters[kk].__db)S.rosters[kk]=DEFAULT_ROSTER[kk];
  const need=new Set();for(const [kk,d] of Object.entries(days))for(const [id,r] of Object.entries(d.rows||{}))if(id.startsWith('D-')&&!r.name)need.add(kk.split('|')[0]);
  await Promise.all([...need].filter(b=>!S.people[b]).map(loadPeople)); // ชื่อพนักงานรายวันที่พิมพ์รหัสที่จอหน้าประตู
  S.mon={k,m,scope,days,at:Date.now()};$('mMsg').textContent='อัปเดต '+hm(Date.now());renderMonitor();
}
function renderMonitor(){
  const M=S.mon;if(!M)return;const now=Date.now(),today=key(new Date());
  const brs=M.scope==='*'?S.branches.map(b=>b.id):[M.scope];
  const sumFor=(b,k)=>withDays(M.days,()=>{if(!M.days[b+'|'+k])S.days[b+'|'+k]={};return summarize(dayList(b,k,now))});
  const add=(A,x)=>{A.plan+=x.plan;A.show+=x.show;A.came+=x.came;A.ex+=x.ex;A.tmp+=x.tmp;A.late+=x.late;A.abs+=x.abs;A.miss+=x.miss;A.out+=x.out;for(const f of ['wSum','wN'])A[f]+=x[f];for(const p in x.byPos){const t=A.byPos[p]||(A.byPos[p]={plan:0,came:0,tmp:0,ex:0});for(const f in t)t[f]+=x.byPos[p][f]}return A};
  const zero=()=>({out:0,plan:0,show:0,came:0,ex:0,tmp:0,late:0,abs:0,miss:0,wSum:0,wN:0,byPos:{}});
  const perBr=brs.map(b=>({b,x:sumFor(b,M.k)}));const live=M.k===today?brs.flatMap(b=>withDays(M.days,()=>dayList(b,M.k,now)).filter(o=>o.in&&!o.out).map(o=>({...o,b}))):[];const brkN=live.filter(o=>o.onBreak).length;const tot=perBr.reduce((A,r)=>add(A,r.x),zero());
  const avg=A=>A.wN?A.wSum/A.wN:null;
  $('mKpis').innerHTML=[['hl',shiftN(tot).came+'<span style="font-size:.45em"> / '+shiftN(tot).plan+'</span>','มาทำงาน / แผน · '+pctLb(tot)],['',tot.out+'<span style="font-size:.45em"> / '+tot.show+'</span>','ออกงานแล้ว (สะสม)'],['',dur(avg(tot)),'ชม.ทำงานเฉลี่ยต่อคน'],[tot.abs?'bad':'',tot.abs,'ขาดงาน / ลา'],[tot.miss?'bad':'',tot.miss,'ยังไม่มา (กะเริ่มแล้ว)'],[tot.late?'bad':'',tot.late,'มาสาย'],['',live.length,'อยู่ในงานตอนนี้'],[live.some(o=>o.onBreak&&now-o.r.bs>BRK()*6e4)?'bad':'',brkN,'กำลังพักทานข้าว']].map(([c,n,l])=>`<div class="kpi ${c}"><div class="num">${n}</div><p>${l}</p></div>`).join('');
  const star=new Set(POSL().filter(p=>String(p.kw).trim()==='*').map(p=>p.name));const PS=POS().filter(p=>!star.has(p)||(tot.byPos[p]&&(tot.byPos[p].plan||tot.byPos[p].came||tot.byPos[p].tmp||tot.byPos[p].ex)));
  $('mBranchBox').hidden=brs.length<2&&S.role!=='admin';
  $('mBrSub').textContent=thDate(M.k)+' · % ตามกะ = คนที่มีกะ + พนักงานนอกตาราง (มาวันหยุดหรือไม่มีกะ) · % รวมทุกคน = ทุกตำแหน่งตามกะ + นอกตาราง + รายวัน · ช่องตำแหน่งนับรวมทุกคน และบอกว่ามีรายวันกี่คน · กดชื่อสาขาเพื่อเปิด Back-office ของสาขานั้น';
  const bar=(x,c)=>`<div class="bars ${c}"><b>${x.came}/${x.plan}</b><i style="width:${x.plan?x.came/x.plan*80:0}px"></i><span>${pctCame(x)}</span></div>`;
  const brRow=(name,x,cls)=>`<tr class="${cls}"><td>${name}</td><td>${bar(shiftN(x),'')}</td><td>${bar(allN(x),'all')}</td><td class="n">${x.tmp}</td><td class="n">${x.ex}</td><td class="n ${x.abs?'diff':''}">${x.abs}</td><td class="n">${x.late}</td><td class="n">${dur(x.wN?x.wSum/x.wN:null)}</td>${PS.map(p=>{const q=allN(x.byPos[p]),t=(x.byPos[p]||{}).tmp;return `<td class="n">${q.came}/${q.plan}${t?` <small class="dly">รายวัน ${t}</small>`:''}</td>`}).join('')}</tr>`;
  $('mBranches').innerHTML='<thead><tr><th>สาขา</th><th>% ตามกะ + นอกตาราง</th><th>% รวมทุกคน + รายวัน</th><th class="n">พนง รายวัน</th><th class="n">นอกตาราง</th><th class="n">ขาด</th><th class="n">สาย</th><th class="n">ชม.เฉลี่ย</th>'+PS.map(p=>`<th class="n">${esc(p)}</th>`).join('')+'</tr></thead><tbody>'+
    perBr.map(({b,x})=>brRow(S.role==='admin'?`<a href="#office" data-br="${esc(b)}">${esc(brName(b))}</a>`:esc(brName(b)),x,'')).join('')+brRow('รวม',tot,'sum')+'</tbody>';
  renderLiveTbl(live,brs.length>1,now,M.k===today);
  const [y,mm]=M.m.split('-').map(Number),nd=new Date(y,mm,0).getDate();const rowsD=[];
  for(let i=1;i<=nd;i++){const k=M.m+'-'+pad(i);if(k>today)break;rowsD.push({k,x:brs.reduce((A,b)=>add(A,sumFor(b,k)),zero())})}
  $('mDaySub').textContent=(M.scope==='*'?'ทุกสาขา':brName(M.scope))+' · '+TH_MON[mm-1]+' '+(y+543)+' · มา / แผน = คนที่มีกะ + นอกตาราง · รายวัน = จำนวนรายวันที่เช็คอิน · ช่องตำแหน่งนับทุกคนที่มา';
  const mx=Math.max(1,...rowsD.map(r=>shiftN(r.x).plan));
  $('mDays').innerHTML='<thead><tr><th>วันที่</th><th>มา / แผน</th><th class="n">รายวัน</th><th class="n">ขาด</th><th class="n">สาย</th><th class="n">ชม.เฉลี่ย</th>'+PS.map(p=>`<th class="n">${esc(p)}</th>`).join('')+'</tr></thead><tbody>'+
    rowsD.reverse().map(({k,x})=>`<tr${k===M.k?' style="background:var(--soft)"':''}><td>${esc(shortDate(k))}</td><td><div class="bars"><i style="width:${shiftN(x).came/mx*160}px"></i><span>${shiftN(x).came} / ${shiftN(x).plan}</span></div></td><td class="n">${x.tmp}</td><td class="n ${x.abs?'diff':''}">${x.abs}</td><td class="n">${x.late}</td><td class="n">${dur(avg(x))}</td>${PS.map(p=>`<td class="n">${(q=>q?q.came+q.tmp+q.ex:0)(x.byPos[p])}</td>`).join('')}</tr>`).join('')+'</tbody>';
}

function renderLiveTbl(live,multi,now,isToday){
  $('mLiveBox').hidden=!isToday;if(!isToday)return;
  const L=LEN()*36e5,rowsL=live.map(o=>{const bm=brkMs(o.r,now),en=(o.en||(o.in+L))+bm;return {...o,en,bm,left:en-now}}).sort((a,b)=>a.left-b.left);
  const fh=ms=>{const m=Math.round(Math.abs(ms)/6e4);return Math.floor(m/60)+':'+pad(m%60)};
  const otN=rowsL.filter(o=>o.left<0).length;
  $('mLiveSub').textContent=rowsL.length+' คน · กำลังพัก '+rowsL.filter(o=>o.onBreak).length+' · เกินเวลากะ (OT) '+otN+' · อัปเดต '+hm(now)+' · เวลาจบกะ = เวลาเริ่มกะ + '+LEN()+' ชม. + เวลาพัก (เวลาพักไม่นับรวมในชั่วโมงทำงาน · คนที่ไม่มีกะ นับจากเวลาเข้า)';
  $('mLive').innerHTML='<thead><tr>'+(multi?'<th>สาขา</th>':'')+'<th>ชื่อ</th><th>ตำแหน่ง</th><th>กะ</th><th class="n">เข้างาน</th><th>สถานะ</th><th class="n">เหลือเวลางาน</th><th class="n">OT เกิน</th></tr></thead><tbody>'+
    (rowsL.map(o=>{const br=o.onBreak?o.r.bs+BRK()*6e4-now:null;
      const st=o.onBreak?`<span class="tag ${br<0?'late':'miss'}">พัก ${br>=0?'เหลือ '+Math.ceil(br/6e4)+' น.':'เกิน '+Math.floor(-br/6e4)+' น.'}</span>`:(o.r.be?`<span class="tag ok">ทำงาน</span> <small class="note">พักแล้ว ${hm(o.r.bs)}–${hm(o.r.be)}</small>`:'<span class="tag ok">ทำงาน</span>');
      const left=o.left>=0?`<b>${fh(o.left)}</b> ชม.`:'<span class="note">ครบกะแล้ว</span>';
      const ot=o.left<0?`<b style="color:var(--red)">+${fh(o.left)}</b> ชม.`:'-';
      return `<tr>${multi?`<td>${esc(brName(o.b))}</td>`:''}<td><b>${esc(o.s.nick)}</b> <small class="note">${esc(o.s.name||'')}</small></td><td>${esc(o.s.pos||o.pos)}</td><td>${o.h==null?`<span class="tag ex">${o.daily?'รายวัน · '+esc(gName(o.g)):'นอกตาราง'}</span>`:pad(o.h)+':00–'+pad((o.h+LEN())%24)+':00'}</td><td class="n">${hm(o.in)}</td><td>${st}</td><td class="n">${left}</td><td class="n">${ot}</td></tr>`}).join('')||`<tr><td colspan="${multi?8:7}" class="note">ยังไม่มีคนอยู่ในงาน</td></tr>`)+'</tbody>';
}
setInterval(()=>{if(S.role&&S.mon&&!$('monitor').hidden&&!document.hidden)renderMonitor()},30000);
/* ---------- setup (HO) ---------- */
function renderSetup(){
  if(S.role!=='admin')return;const c=C();
  $('sTitle').value=c.title||'';$('sGrace').value=c.grace??5;$('sLen').value=c.len??9;
  $('sGroups').innerHTML='<thead><tr><th>ชื่อกลุ่มกะ</th><th>เริ่มตั้งแต่ (ชม.)</th><th>ถึง (ชม.)</th></tr></thead><tbody>'+GROUPS().map(g=>`<tr data-id="${esc(g.id)}"><td><input data-k="name" value="${esc(g.name)}"></td><td><input data-k="from" type="number" min="0" max="23" value="${esc(g.from)}"></td><td><input data-k="to" type="number" min="0" max="23" value="${esc(g.to)}"></td></tr>`).join('')+'</tbody>';
  posRows(POSL());
  brShow();freshBranches();
}
// S.brBase = ข้อมูลสาขาที่แสดงอยู่ตอนโหลด ส่งไปพร้อมการบันทึก เพื่อไม่ให้ทับรหัสที่สาขาเพิ่งเปลี่ยนเอง
function brShow(){S.brBase=S.branches;brRows(S.branches.length?S.branches:[{id:'cfw',name:'Fulfilment CFW',radius:200,geo:false}])}
async function freshBranches(){const was=JSON.stringify(readRows($('sBr')));
  try{const j=await call({op:'get',path:'g/branches'});if(S.role!=='admin'||!j.exists||JSON.stringify(readRows($('sBr')))!==was)return;S.branches=j.data.list||[];brShow()}
  catch(e){$('sBrMsg').textContent='โหลดรหัสล่าสุดไม่สำเร็จ: '+e.message}}
// บอก HO ว่ารหัสช่องนี้สาขาเปลี่ยนเองเมื่อไหร่
function pinNote(b,pin,at){const o=(S.brBase||[]).find(x=>x.id===b.id);if(!o||!o[at]||o[pin]!==b[pin])return '';const d=new Date(o[at]);return `<small class="note" style="display:block">สาขาเปลี่ยนเอง ${d.getDate()} ${esc(TH_MON[d.getMonth()])} ${hm(o[at])}</small>`}
function posRows(L){$('sPos').innerHTML='<thead><tr><th>ชื่อกลุ่ม</th><th>คำที่ใช้จับคู่ (คั่นด้วย ,)</th><th></th></tr></thead><tbody>'+L.map(p=>`<tr><td><input data-k="name" value="${esc(p.name)}"></td><td><input data-k="kw" value="${esc(p.kw)}"></td><td><button data-del>ลบ</button></td></tr>`).join('')+'</tbody>'}
function brRows(L){$('sBr').innerHTML='<thead><tr><th>รหัสสาขา</th><th>ชื่อสาขา</th><th>Latitude</th><th>Longitude</th><th>รัศมี (ม.)</th><th>จำกัดพื้นที่</th><th>PIN หัวหน้าสาขา</th><th>รหัส HR สาขา</th><th>PIN จุดลงเวลา</th><th></th></tr></thead><tbody>'+L.map(b=>`<tr><td><input data-k="id" value="${esc(b.id)}" placeholder="bkk-01"></td><td><input data-k="name" value="${esc(b.name)}"></td><td><input data-k="lat" inputmode="decimal" value="${esc(b.lat??'')}"></td><td><input data-k="lng" inputmode="decimal" value="${esc(b.lng??'')}"></td><td><input data-k="radius" type="number" value="${esc(b.radius??200)}"></td><td><input data-k="geo" type="checkbox" ${b.geo?'checked':''}></td><td><input data-k="supPin" value="${esc(b.supPin||'')}" placeholder="6 ตัวขึ้นไป">${pinNote(b,'supPin','supAt')}</td><td><input data-k="hrPin" value="${esc(b.hrPin||'')}" placeholder="HRM001-XXXXXX" autocapitalize="characters" style="min-width:150px">${pinNote(b,'hrPin','hrAt')}</td><td><input data-k="kioskPin" value="${esc(b.kioskPin||'')}" placeholder="6 ตัวขึ้นไป"></td><td><button data-here>ใช้ตำแหน่งนี้</button> <button data-del>ลบ</button></td></tr>`).join('')+'</tbody>'}
// รหัส HR = HRM + เลขลำดับสาขา 3 หลัก + ส่วนสุ่ม (ไม่ใช้ตัวที่อ่านสับสน 0/O 1/I/L) เลขลำดับอย่างเดียวเดาได้ จึงใช้เป็นรหัสเข้าไม่ได้
const HR_RE=/^HRM\d{3}-[A-Z0-9]{6,}$/;
function hrCode(n){const A='23456789ABCDEFGHJKMNPQRSTUVWXYZ';let s='';while(s.length<6)for(const x of crypto.getRandomValues(new Uint8Array(12)))if(x<248&&s.length<6)s+=A[x%31];return 'HRM'+String(n).padStart(3,'0')+'-'+s}
function fillHr(){const L=readRows($('sBr')),used=new Set(L.map(b=>+(/^HRM(\d{3})/i.exec(b.hrPin)||[])[1]||0));let n=0;
  L.forEach((b,i)=>{if(b.hrPin||!(b.id||b.name))return;let k=i+1;while(used.has(k))k++;used.add(k);b.hrPin=hrCode(k);n++});
  brRows(L);$('sBrMsg').textContent=n?'สร้างรหัส HR ใหม่ '+n+' สาขา กด "บันทึกสาขา" เพื่อเริ่มใช้งาน':'ทุกสาขามีรหัส HR แล้ว ถ้าต้องการเปลี่ยน ให้ลบรหัสในช่องก่อนแล้วกดอีกครั้ง'}
const readRows=tb=>[...tb.querySelectorAll('tbody tr')].map(tr=>{const o={};for(const i of tr.querySelectorAll('input[data-k]'))o[i.dataset.k]=i.type==='checkbox'?i.checked:i.value.trim();return o});
async function saveSettings(){
  const groups=[...$('sGroups').querySelectorAll('tbody tr')].map(tr=>({id:tr.dataset.id,name:tr.querySelector('[data-k=name]').value.trim(),from:+tr.querySelector('[data-k=from]').value,to:+tr.querySelector('[data-k=to]').value}));
  const positions=readRows($('sPos')).filter(p=>p.name);
  const cfg={title:$('sTitle').value.trim()||DEF.title,grace:Math.max(0,+$('sGrace').value||0),len:Math.min(16,Math.max(1,+$('sLen').value||9)),groups,positions};
  try{await call({op:'set',path:'g/settings',data:cfg});S.cfg={...DEF,...cfg};applyCfg();$('sMsg').textContent='บันทึกแล้ว '+hm(Date.now())}catch(e){$('sMsg').textContent='บันทึกไม่สำเร็จ: '+e.message}
}
async function saveBranches(){
  const L=readRows($('sBr')).filter(b=>b.id||b.name);const seen=new Set(),pins=new Set();
  for(const b of L){b.id=b.id.toLowerCase();if(!/^[a-z0-9-]{1,24}$/.test(b.id))return $('sBrMsg').textContent='รหัสสาขา "'+b.id+'" ใช้ได้เฉพาะ a-z 0-9 และ -';if(seen.has(b.id))return $('sBrMsg').textContent='รหัสสาขาซ้ำ: '+b.id;seen.add(b.id);
    b.lat=b.lat===''?null:+b.lat;b.lng=b.lng===''?null:+b.lng;b.radius=+b.radius||200;
    if(b.geo&&(b.lat==null||b.lng==null||isNaN(b.lat)||isNaN(b.lng)))return $('sBrMsg').textContent='สาขา '+b.id+' เปิดจำกัดพื้นที่แต่ยังไม่ใส่พิกัด';
    b.hrPin=(b.hrPin||'').toUpperCase();if(b.hrPin&&!HR_RE.test(b.hrPin))return $('sBrMsg').textContent='รหัส HR ของสาขา '+b.id+' ต้องเป็นแบบ HRM001-XXXXXX (ตัวอักษรอังกฤษ/ตัวเลขต่อท้าย 6 ตัวขึ้นไป)';
    for(const p of [b.supPin,b.hrPin,b.kioskPin]){if(!p)continue;if(p.length<6)return $('sBrMsg').textContent='PIN ของสาขา '+b.id+' ต้องยาว 6 ตัวขึ้นไป';if(pins.has(p))return $('sBrMsg').textContent='PIN ซ้ำกัน ('+b.id+') ทุก PIN ต้องไม่ซ้ำกัน';pins.add(p)}}
  try{const j=await call({op:'set',path:'g/branches',data:{list:L},base:S.brBase||[]});S.branches=j.list;brShow();fillBrSel();$('sBrMsg').textContent='บันทึกแล้ว '+L.length+' สาขา'+(j.kept.length?' · คงรหัสใหม่ที่สาขาเพิ่งเปลี่ยนเอง: '+j.kept.map(brName).join(', '):'')}catch(e){$('sBrMsg').textContent='บันทึกไม่สำเร็จ: '+e.message}
}

// สคริปต์ Google Sheet: ใส่ที่อยู่เว็บและกุญแจให้พร้อมวาง (ลิงก์พรีวิวของ Vercel ใช้ระยะยาวไม่ได้ จึงชี้เว็บจริงเสมอ)
async function sheetScript(renew){
  const M=$('sShMsg'),T=$('sShTxt');
  if(renew&&!confirm('เปลี่ยนกุญแจแล้ว ชีตที่ใช้สคริปต์เดิมจะหยุดอัปเดตจนกว่าจะวางสคริปต์ใหม่ ยืนยันไหม?'))return;
  M.textContent='กำลังเตรียมสคริปต์…';
  try{
    const [j,r]=await Promise.all([call({op:'sheetkey',...(renew?{renew:true}:{})}),fetch('/sheet-log/Code.gs')]);if(!r.ok)throw new Error('โหลดสคริปต์ไม่ได้');
    const site=location.hostname.endsWith('.vercel.app')?'https://cfw-checkin.vercel.app':location.origin;
    T.value=(await r.text()).replace('__URL__',site).replace('__KEY__',j.key);
    try{await navigator.clipboard.writeText(T.value);T.hidden=true;M.textContent='คัดลอกแล้ว นำไปวางใน Apps Script ได้เลย'}
    catch(e){T.hidden=false;T.focus();T.select();M.textContent='กด Ctrl+C เพื่อคัดลอกข้อความในกล่องด้านล่าง'}
  }catch(e){M.textContent='ไม่สำเร็จ: '+e.message}
}
$('sShCopy').onclick=()=>sheetScript(false);$('sShNew').onclick=()=>sheetScript(true);

/* ---------- import / misc ---------- */
/* ---------- แปลงตารางกะทุกแบบให้เป็นรูปแบบมาตรฐาน ---------- */
// normCode, normPos, normId, normStaff, parseRows, dedupe, rosterErrors อยู่ใน lib/roster.js
function rosterCheck(list){const W=[];
  const noId=list.filter(s=>s.id.startsWith('X-')).length;if(noId)W.push(noId+' คนไม่มีรหัสพนักงาน (ใช้ชื่อเล่นแทน)');
  const bad=new Set();for(const s of list)for(const c of s.d)if(c&&!/^(\**W?\d{1,2}|W|F|C|SF|V|S|ลา)$/.test(c))bad.add(c);if(bad.size)W.push('รหัสกะที่ระบบไม่รู้จัก: '+[...bad].slice(0,8).join(', '));
  const hrs=new Set();for(const s of list)for(const c of s.d){const h=startOf(c);if(h!=null&&h>23)hrs.add(c)}if(hrs.size)W.push('ชั่วโมงเริ่มกะเกิน 23: '+[...hrs].join(', '));
  return W}
function rosterPreview(list,src,info){
  if(!list.length){$('impPrev').innerHTML=esc(src)+' · ไม่พบแถวพนักงาน (ต้องมีหัวคอลัมน์ รหัสพนักงาน และ ชื่อ-สกุล)';$('impTbl').innerHTML='';return}
  const Er=rosterErrors(list),W=[...(info?info.warn:[]),...rosterCheck(list)],mg=(info&&info.merged)||[],pos=[...new Set(list.map(s=>s.pos))];
  if(mg.length)W.unshift('รวมแถวซ้ำของคนเดียวกัน '+mg.length+' แถว: '+mg.slice(0,6).map(x=>x.who+(x.diff.length?' (วันที่ '+x.diff.join(', ')+' ไม่ตรงกัน ใช้แถวล่างสุด)':'')).join(', '));
  $('impPrev').innerHTML='<b>อ่านได้ '+list.length+' คน · '+pos.length+' ตำแหน่ง</b> · '+esc(src)+' · เดือน '+esc(monLabel($('impMon').value)||'?')+(Er.length?'<br><b style="color:var(--red,#d50d2a)">✕ บันทึกไม่ได้: '+Er.map(esc).join(' · ')+'</b>':'')+(W.length?'<br><span style="color:var(--amber)">⚠ '+W.map(esc).join(' · ')+'</span>':Er.length?'':'<br><span style="color:var(--mintInk)">✓ ไม่พบปัญหา ตรวจแล้วกด บันทึกตารางกะ</span>');
  $('impTbl').innerHTML='<thead><tr><th>รหัส</th><th>ชื่อ-สกุล</th><th>ชื่อเล่น</th><th>ตำแหน่ง</th>'+[...Array(7)].map((_,i)=>`<th class="n">${i+1}</th>`).join('')+'</tr></thead><tbody>'+
    list.slice(0,8).map(s=>`<tr><td>${esc(s.id)}</td><td>${esc(s.name)}</td><td>${esc(s.nick)}</td><td>${esc(s.pos)}</td>${s.d.slice(0,7).map(c=>`<td class="n">${esc(c)}</td>`).join('')}</tr>`).join('')+'</tbody>'+(list.length>8?`<caption class="note" style="caption-side:bottom;text-align:left">… และอีก ${list.length-8} คน</caption>`:'');
}
async function getTemplate(m){const u='/templates/roster_'+m+'.xlsx';try{const r=await fetch(u);if(!r.ok)return false;const bl=await r.blob();if(bl.size<2000)return false;const a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download='roster_template_'+m+'.xlsx';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000);return true}catch(e){return false}}
async function downloadTemplate(want){const m0=(typeof want==='string'&&want)||$('impMon').value||key(new Date()).slice(0,7);if(await getTemplate(m0))return;
  try{await loadXlsx()}catch(e){return $('impMsg').textContent=e.message}
  const m=m0;const [y,mm]=m.split('-').map(Number);const nd=new Date(y,mm,0).getDate();
  const head=['ลำดับ','รหัส','ชื่อ-สกุล','ชื่อเล่น','ตำแหน่ง','เบอร์โทร','วันหยุด',...Array.from({length:nd},(_,i)=>i+1)];
  const ex=[1,'20000001','นายตัวอย่าง ใจดี','ตัวอย่าง','Staff 1 - Picker','','อา',...Array.from({length:nd},(_,i)=>new Date(y,mm-1,i+1).getDay()===0?'F':'5')];
  const ws=XLSX.utils.aoa_to_sheet([['ตารางกะ ประจำเดือน '+TH_MON[mm-1]+' '+(y+543)],head,ex]);ws['!cols']=[{wch:6},{wch:11},{wch:24},{wch:10},{wch:22},{wch:12},{wch:8},...Array(nd).fill({wch:4})];
  const lg=XLSX.utils.aoa_to_sheet([['รหัสกะ','ความหมาย'],['ตัวเลข เช่น 5, 14, 21','ชั่วโมงเริ่มงาน (กะละ '+LEN()+' ชม.)'],['W5','ทำงานวันหยุด กะ 05:00'],['F','วันหยุด'],['C','หยุดประเพณี'],['SF','วันหยุดพิเศษ'],['V','พักร้อน'],['S','ลาป่วย'],['ลา','ลากิจ / ลาอื่น ๆ'],[],['ตำแหน่ง','พิมพ์ให้เหมือนกันทุกครั้ง เช่น Staff 1 - Picker, Staff 1 - Loader, Temporary-Picker']]);lg['!cols']=[{wch:24},{wch:60}];
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,TH_MON[mm-1].replace(/\./g,'')+' '+(y+543));XLSX.utils.book_append_sheet(wb,lg,'คำอธิบายรหัส');XLSX.writeFile(wb,'roster_template_'+m+'.xlsx')}
function rosterInfo(){const b=S.branch;$('rosterInfo').textContent='ตารางกะของ '+brName(b)+' ที่มีในระบบ: '+(Object.keys(S.rosters).filter(k=>k.startsWith(b+'|')).sort().map(k=>k.split('|')[1]+' ('+S.rosters[k].length+' คน'+(S.rosters[k].__db?'':' ตัวอย่างในเว็บ')+')').join(', ')||'ยังไม่มี')}
let editId=null;
let editK=null;
function openEdit(id,kk){editId=id;editK=kk||S.day;const b=S.branch,s=staffById(b,id),k=editK,r=rows(b,k)[id]||{},h=startOf(codeOf(b,id,k));
  $('dlgT').textContent=s?s.nick+' · '+s.name:id;$('dlgS').textContent=thDate(k)+(h!=null?' · กะ '+pad(h)+':00':' · ไม่มีกะในตาราง');
  const reg=!!s&&selfReg(b,id),o={s:s||{id},r};$('dReg').hidden=!reg;$('dGrpL').hidden=h!=null;
  if(reg){$('dName').value=s.name||'';$('dNick').value=s.nick===id?'':s.nick;$('dType').innerHTML=TYPES.map(t=>`<option>${t}</option>`).join('');$('dType').value=typeOf(b,o);
    const PL=[...new Set([...POS(),s.pos].filter(Boolean))];$('dPos').innerHTML=PL.map(p=>`<option>${esc(p)}</option>`).join('');$('dPos').value=s.pos||PL[PL.length-1]}
  $('dGrp').innerHTML='<option value="">ตามเวลาเข้างาน</option>'+GROUPS().map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join('');$('dGrp').value=GROUPS().some(g=>g.id===r.grp)?r.grp:'';
  $('dIn').value=hm(r.in);$('dOut').value=hm(r.out);$('dNote').value=r.note||'';$('dlg').showModal()}
$('dlgF').addEventListener('submit',e=>{if(e.submitter&&e.submitter.value!=='save')return;const b=S.branch,k=editK||S.day,h=startOf(codeOf(b,editId,k));
  const toT=(v,ref)=>{if(!v)return null;const [a,c]=v.split(':').map(Number);const d=parseKey(k);d.setHours(a,c,0,0);let t=d.getTime();if(ref!=null&&t<ref)t+=864e5;return t};
  const base=h!=null?shiftStart(k,h)-4*36e5:null;const tin=toT($('dIn').value,base);const tout=toT($('dOut').value,tin??base);
  const r=rows(b,k)[editId]||{},same=$('dIn').value===hm(r.in)&&$('dOut').value===hm(r.out); // แก้แค่ข้อมูล ไม่แตะเวลาเดิม
  const patch={note:$('dNote').value.trim(),...(same?{}:{in:tin,out:tout,via:'manual'}),...(h==null&&(r.grp||'')!==$('dGrp').value?{grp:$('dGrp').value||null}:{})};
  if($('dReg').hidden)return void writeRec(b,k,editId,patch).catch(()=>{});
  const id=editId,name=$('dName').value.trim().slice(0,60),info={name,nick:$('dNick').value.trim().slice(0,60)||name.split(' ')[0]||id,pos:$('dPos').value,type:$('dType').value};
  call({op:'merge',path:'b/'+b+'/people',data:{list:{[id]:info}}}).then(()=>{const M=(S.gone[b]||{})[id]?S.gone[b]:S.people[b]=S.people[b]||{};M[id]={...(M[id]||{}),...info};return writeRec(b,k,id,{...patch,...info})}).catch(e=>banner('บันทึกไม่สำเร็จ: '+e.message))});

/* ---------- routing / roles ---------- */
const VIEWS={kiosk:['kiosk'],office:['office'],monitor:['monitor'],shift:['shift'],report:['report'],setup:['setup']};
function allowed(v){return S.role==='admin'||(S.role==='sup'&&v!=='setup')||(S.role==='kiosk'&&v==='kiosk')}
function route(){
  if(SC.b&&SC.t)return;
  let v=(location.hash||'').slice(1);if(!VIEWS[v])v=S.role==='kiosk'?'kiosk':S.role==='admin'?'monitor':'office';
  if(!allowed(v))v=S.role==='kiosk'?'kiosk':'office';
  for(const x of Object.keys(VIEWS))$(x).hidden=x!==v;
  for(const [id,x] of [['navK','kiosk'],['navO','office'],['navM','monitor'],['navE','shift'],['navR','report'],['navS','setup']]){$(id).hidden=!allowed(x);if(x===v)$(id).setAttribute('aria-current','page');else $(id).removeAttribute('aria-current')}
  $('brSel').hidden=S.role!=='admin'||v==='monitor'||v==='setup'||v==='report'||v==='shift';
  $('chPin').hidden=S.role!=='sup';
  if(v==='report')initReport();
  if(v==='shift')initShift();
  if(v==='kiosk'){setTimeout(()=>$('q').focus(),50);loadWx()}
  if(v==='monitor')loadMonitor();
  if(v==='setup')renderSetup();
  if(v==='office')renderOffice();
}
window.addEventListener('hashchange',route);
function fillBrSel(){const o=S.branches.map(b=>`<option value="${esc(b.id)}">${esc(b.name||b.id)}</option>`).join('');$('impBr').innerHTML=o;$('impBr').disabled=S.role!=='admin';$('brSel').innerHTML=o;$('brSel').value=S.branch||'';$('mBr').innerHTML='<option value="*">ทุกสาขา</option>'+o;$('rBr').innerHTML=(S.role==='admin'?'<option value="*">ทุกสาขา</option>':'')+o;$('rBrL').style.display=S.role==='admin'?'':'none';$('mBrL').style.display=S.role==='admin'?'':'none';$('mBrL').hidden=S.role!=='admin'}
function setBranch(b){S.branch=b;if(!$('kiosk').hidden)setTimeout(()=>loadWx(true),0);$('impBr').value=b;try{localStorage.setItem('cfw-branch',b)}catch(e){}$('brSel').value=b;for(const kk of Object.keys(S.subs)){S.subs[kk].stop();delete S.subs[kk]}prune();rosterInfo();renderLive()}
function applyCfg(){$('fPos').innerHTML='<option value="">ทุกตำแหน่ง</option>'+POS().map(p=>`<option>${esc(p)}</option>`).join('');$('appTitle').textContent=C().title||DEF.title;document.title=C().title||DEF.title}

/* ---------- events ---------- */
$('kShifts').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;S.kGroup=b.dataset.g===curGroup()?null:b.dataset.g;S.kGroupAt=Date.now();$('q').value='';renderKiosk()});
/* door PC: picked another shift tab -> jump back to the shift of the current time within 60 seconds, all roles (59 s + the 1 s tick) */
const KG_BACK=59e3;let kgLast=null;
setInterval(()=>{if($('kiosk').hidden||S.role==null)return;const now=Date.now(),cg=curGroup();
  if(S.kGroup&&now-(S.kGroupAt||0)>=KG_BACK){S.kGroup=null;kgLast=cg;renderKiosk();return}
  if(!S.kGroup&&kgLast!==cg){kgLast=cg;renderKiosk();return}
  const el=$('kgBack');if(el){const l=Math.max(0,KG_BACK-(now-(S.kGroupAt||0)));el.textContent=S.kGroup?'กลับไปกะตามเวลาปัจจุบันใน '+Math.floor(l/60e3)+':'+pad(Math.floor(l%60e3/1000)):''}},1000);
$('tiles').addEventListener('click',e=>{const b=e.target.closest('.tile');if(b)pick(b.dataset.id)});
$('q').addEventListener('input',renderKiosk);
$('q').addEventListener('keydown',async e=>{if(e.key==='Enter'){let s=findStaff($('q').value);if(!s){await loadPeople(S.branch);s=findStaff($('q').value)}if(s)pick(s.id);else{const t=$('tiles').querySelectorAll('.tile');if(t.length===1)pick(t[0].dataset.id);else showPick('<div class="res late">ไม่พบ “'+esc($('q').value)+'” ลองพิมพ์ชื่อเล่นหรือรหัส</div>')}}});
$('day').addEventListener('change',()=>{if($('day').value){S.day=$('day').value;prune();renderOffice()}});
$('toToday').onclick=()=>{S.day=key(new Date());$('day').value=S.day;prune();renderOffice()};
$('chips').addEventListener('click',e=>{const b=e.target.closest('button');if(b){S.filter=b.dataset.f;renderOffice()}});
$('list').addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(b)openEdit(b.dataset.edit)});
$('todo').addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(b)openEdit(b.dataset.edit,b.dataset.k)});
$('todo').addEventListener('change',e=>{const t=e.target,id=t.dataset.abs;if(!id)return;const r=rows(S.branch,S.day)[id]||{};writeRec(S.branch,S.day,id,{abs:{...(r.abs||{}),reason:t.value,at:Date.now()}}).catch(()=>{})});
$('fPos').addEventListener('change',renderOffice);$('fType').addEventListener('change',renderOffice);
$('audit').addEventListener('change',e=>{const t=e.target,id=t.dataset.abs||t.dataset.absn;if(!id)return;const r=rows(S.branch,S.day)[id]||{};const abs={...(r.abs||{})};if(t.dataset.abs)abs.reason=t.value;else abs.note=t.value.trim();abs.at=Date.now();writeRec(S.branch,S.day,id,{abs}).then(()=>t.blur()).catch(()=>{})});
$('loadMon').onclick=loadMonth;
/* --- อัปโหลดไฟล์ Excel --- */
const IMP={rows:null,wb:null,raw:null,src:''};
const TH_MON_KEYS=[['ม.ค','มกรา'],['ก.พ','กุมภา'],['มี.ค','มีนา'],['เม.ย','เมษา'],['พ.ค','พฤษภา'],['มิ.ย','มิถุนา'],['ก.ค','กรกฎา'],['ส.ค','สิงหา'],['ก.ย','กันยา'],['ต.ค','ตุลา'],['พ.ย','พฤศจิ'],['ธ.ค','ธันวา']];
function loadXlsx(){if(window.XLSX)return Promise.resolve();return new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='/vendor/xlsx.full.min.js';sc.onload=ok;sc.onerror=()=>no(new Error('โหลดตัวอ่าน Excel ไม่ได้ ตรวจอินเทอร์เน็ต'));document.head.appendChild(sc)})}
function sheetRows(name){const ws=IMP.wb.Sheets[name];return XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''}).map(r=>r.map(v=>String(v??'').trim()))}
function guessMonth(name,rows){
  const find=txt=>{let mi=-1;TH_MON_KEYS.forEach((ks,i)=>{if(mi<0&&ks.some(k=>txt.includes(k)||txt.includes(k.replace('.','')+' ')))mi=i});
    if(mi<0){const lt=txt.toLowerCase();['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].forEach((k,i)=>{if(mi<0&&new RegExp('\\b'+k).test(lt))mi=i})}
    if(mi<0){let q=/(?<!\d)(20\d\d)[-_](\d{1,2})(?!\d)/.exec(txt);if(q&&+q[2]>=1&&+q[2]<=12)mi=+q[2]-1;else{q=/(?<!\d)(\d{1,2})[\/-](2\d{3})(?!\d)/.exec(txt);if(q&&+q[1]>=1&&+q[1]<=12)mi=+q[1]-1}}return mi};
  const title=rows.slice(0,3).map(r=>r.filter(x=>x&&!headRole(x)&&wdOf(x)<0&&!/^\d+$/.test(x)).join(' ')).join(' ');
  let mi=find(name+' ');if(mi<0)mi=find(title+' ');if(mi<0)return null;
  const yr=t=>{const q=/(?<!\d)(25\d\d|20\d\d)(?!\d)/.exec(t);return q?(+q[1]>2400?+q[1]-543:+q[1]):null};let y=yr(name)||yr(title);
  // ไฟล์ไม่บอกปี: ใช้ปีที่ทำให้เดือนนั้นใกล้วันนี้ที่สุด (ธ.ค. อัปโหลด ม.ค. = ปีหน้า)
  if(!y){const n=new Date();y=n.getFullYear();const df=mi-n.getMonth();if(df<-6)y++;else if(df>6)y--}
  return y+'-'+pad(mi+1)}
function impParse(){if(!IMP.raw)return;const p=parseRows(IMP.raw,$('impMon').value);IMP.rows=p.list;rosterPreview(p.list,IMP.src,p.info)}
function pickSheet(name){const rows=sheetRows(name),m=guessMonth(name,rows);if(m){$('impMon').value=m;tplLabels()}IMP.raw=rows;IMP.src='ชีต "'+name+'"';impParse()}
async function readFile(f){if(!f)return;$('impMsg').textContent='';$('impPrev').textContent='กำลังอ่านไฟล์ '+f.name+'…';
  try{await loadXlsx();const buf=await f.arrayBuffer();IMP.wb=XLSX.read(buf,{type:'array'});const names=IMP.wb.SheetNames;
    // เลือกชีตของเดือนนี้ก่อน ถ้ามี
    const cur=TH_MON_KEYS[new Date().getMonth()];const def=names.find(n=>cur.some(k=>n.includes(k)))||names[0];
    $('impSheet').innerHTML=names.map(n=>`<option ${n===def?'selected':''}>${esc(n)}</option>`).join('');$('impSheetRow').hidden=names.length<2;pickSheet(def)}
  catch(e){$('impPrev').textContent='อ่านไฟล์ไม่ได้: '+e.message}}
$('impFile').addEventListener('change',e=>{const f=e.target.files[0];readFile(f).finally(()=>{e.target.value=''})});
$('impSheet').addEventListener('change',e=>pickSheet(e.target.value));
$('impTxt').addEventListener('input',()=>{IMP.rows=IMP.raw=null;const t=$('impTxt').value;if(!t.trim()){$('impPrev').textContent='';$('impTbl').innerHTML='';return}IMP.raw=t.replace(/^\n+|\s+$/g,'').split(/\r?\n/).map(l=>l.split('\t'));IMP.src='ข้อความที่วาง';impParse()});
$('impMon').addEventListener('change',impParse);
$('impTpl').onclick=()=>downloadTemplate();
const drop=$('drop');['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.style.borderColor='#2f9e64'}));['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.style.borderColor=''}));
drop.addEventListener('drop',e=>readFile(e.dataTransfer.files[0]));
// คนที่ไฟล์ไม่ใส่รหัส: ใช้รหัสเดิมในระบบถ้าชื่อเต็มตรงกัน จะได้ไม่กลายเป็นคนใหม่
function fillIds(list,known){const M=new Map(),used=new Set(list.map(s=>s.id));for(const s of known){const n=nameKey(s.name);if(n&&!String(s.id).startsWith('X-'))M.set(n,M.has(n)&&M.get(n)!==s.id?null:s.id)}
  return list.map(s=>{const id=String(s.id).startsWith('X-')&&M.get(nameKey(s.name));if(!id||used.has(id))return s;used.add(id);return {...s,id}})}
function diffRoster(a,b){const A=new Map(a.map(s=>[s.id,s])),B=new Set(b.map(s=>s.id));let add=0,chg=0;for(const s of b){const o=A.get(s.id);if(!o)add++;else if(s.d.some((c,i)=>c!==(o.d[i]||'')))chg++}return {add,chg,del:a.filter(s=>!B.has(s.id)).length}}
const whoRole=r=>r==='admin'?'HO':r==='sup'?'หัวหน้าสาขา':r==='hr'?'HR สาขา':'';
$('impBtn').onclick=async()=>{const m=$('impMon').value,b=$('impBr').value||S.branch;let list=IMP.rows||[];
  if(!m){$('impMsg').textContent='เลือกเดือนก่อน';return}if(!list.length){$('impMsg').textContent='ยังไม่มีข้อมูล ลากไฟล์มาวางก่อน';return}
  $('impBtn').disabled=true;$('impMsg').textContent='กำลังตรวจกับตารางที่มีอยู่…';
  try{const all=await eAll(b,true);list=fillIds(list,[...Object.entries(S.people[b]||{}).map(([id,p])=>({id,name:p.name})),...all.flatMap(x=>x[1])]);
    const Er=rosterErrors(list);if(Er.length)throw new Error(Er.join(' · '));
    const j=await call({op:'get',path:P.roster(b,m)}),old=j.exists&&Array.isArray(j.data.staff)?normStaff(j.data.staff,m):null,mine=E.dirty&&E.b===b&&E.m===m;
    if(old||mine){const d=old&&diffRoster(old,list);
      if(!confirm((old?brName(b)+' มีตารางกะ '+monLabel(m)+' อยู่แล้ว '+old.length+' คน'+(j.data.at?' (บันทึกล่าสุด '+shortDate(key(new Date(+j.data.at)))+' เวลา '+hm(+j.data.at)+' น.)':'')+'\n\nไฟล์ใหม่จะแทนที่ทั้งเดือน ไม่เพิ่มซ้ำ\n• กะเปลี่ยน '+d.chg+' คน\n• เพิ่มใหม่ '+d.add+' คน\n• ไม่มีในไฟล์ใหม่ (จะถูกเอาออก) '+d.del+' คน':'')+(mine?'\n\nหน้าตารางกะมีการแก้ไขที่ยังไม่ได้บันทึก ส่วนนั้นจะถูกทิ้ง':'')+'\n\nบันทึกแทนที่หรือไม่?')){$('impMsg').textContent='ยังไม่ได้บันทึก';$('impBtn').disabled=false;return}}
    const r=await call({op:'set',path:P.roster(b,m),data:{month:m,branch:b,staff:list,by:S.role,src:'file'},base:j.exists?+j.data.at||0:0});
    putRoster(b,m,{staff:list,at:r.at});E.all=null;if(E.b===b&&E.m===m){eSetDirty(false);E.m=''}
    $('impMsg').textContent='✓ บันทึกตารางกะ '+monLabel(m)+' ของ '+brName(b)+' แล้ว '+list.length+' คน';$('impTxt').value='';$('impFile').value='';IMP.rows=IMP.raw=null;$('impPrev').textContent='';$('impTbl').innerHTML=''}
  catch(e){$('impMsg').textContent='บันทึกไม่สำเร็จ: '+(e.code==='stale'?'มีคนบันทึกตารางเดือนนี้พร้อมกัน กดบันทึกอีกครั้งเพื่อตรวจใหม่':e.message)}
  $('impBtn').disabled=false;rosterInfo();renderLive()};
$('brSel').addEventListener('change',()=>setBranch($('brSel').value));
$('mLoad').onclick=loadMonitor;$('mDay').addEventListener('change',loadMonitor);$('mBr').addEventListener('change',loadMonitor);
$('mBranches').addEventListener('click',e=>{const a=e.target.closest('[data-br]');if(a)setBranch(a.dataset.br)});
$('sSave').onclick=saveSettings;$('sBrSave').onclick=saveBranches;$('sBrHr').onclick=fillHr;
$('sPosAdd').onclick=()=>{const L=readRows($('sPos'));L.push({name:'',kw:''});posRows(L)};
$('sPos').addEventListener('click',e=>{if(e.target.closest('[data-del]')){e.target.closest('tr').remove()}});
$('sBrAdd').onclick=()=>{const L=readRows($('sBr'));L.push({id:'',name:'',radius:200,geo:true});brRows(L)};
$('sBr').addEventListener('click',async e=>{const tr=e.target.closest('tr');if(e.target.closest('[data-del]')){tr.remove();return}
  if(e.target.closest('[data-here]')){const btn=e.target;btn.textContent='กำลังหา…';try{const g=await getGeo();tr.querySelector('[data-k=lat]').value=g.lat.toFixed(6);tr.querySelector('[data-k=lng]').value=g.lng.toFixed(6);btn.textContent='±'+Math.round(g.acc)+' ม.'}catch(err){btn.textContent='ไม่ได้';$('sBrMsg').textContent=err.message}}});
function logout(){for(const d of document.querySelectorAll('dialog[open]'))d.close();try{localStorage.removeItem('cfw-code')}catch(e){}API.code='';S.role=null;for(const kk of Object.keys(S.subs)){S.subs[kk].stop();delete S.subs[kk]}$('gate').hidden=false;$('gateM').textContent='';$('gateC').value=''}
$('logout').onclick=logout;
/* ---------- หัวหน้าสาขา / HR เปลี่ยนรหัสเข้าใช้ของตัวเอง ---------- */
$('chPin').onclick=()=>{const hr=S.by==='hr';$('pwF').reset();pwShow();$('pwM').textContent='';$('pwForm').hidden=false;$('pwOk').hidden=true;
  $('pwS').textContent=whoRole(S.by)+' · '+brName(S.branch);$('pwPre').hidden=!hr;$('pwPre').textContent=hr?API.code.slice(0,7).toUpperCase():'';$('pwDlg').showModal()};
function pwShow(){for(const i of ['pwOld','pwNew','pwNew2'])$(i).type=$('pwEye').checked?'text':'password'}
$('pwEye').onchange=pwShow;$('pwF').addEventListener('input',()=>{$('pwM').textContent=''});$('pwX').onclick=$('pwDone').onclick=()=>$('pwDlg').close();
$('pwF').addEventListener('submit',async e=>{e.preventDefault();const M=$('pwM'),pre=S.by==='hr'?$('pwPre').textContent:'';
  // HR พิมพ์มาทั้งรหัส (รวม HRM001-) ก็รับ
  const full=v=>{v=v.trim();if(!pre)return v;v=v.toUpperCase();return v.startsWith(pre)?v:pre+v};
  const next=full($('pwNew').value);
  if(next!==full($('pwNew2').value))return M.textContent='รหัสใหม่ 2 ช่องไม่ตรงกัน';
  if(!/^[A-Za-z0-9]{6,20}$/.test(next.slice(pre.length)))return M.textContent='รหัสใหม่ต้องเป็นตัวอักษรอังกฤษหรือตัวเลข 6-20 ตัว ไม่เว้นวรรค';
  $('pwGo').disabled=true;API.busy=true;M.textContent='กำลังเปลี่ยนรหัส…';
  try{await call({op:'chpin',old:$('pwOld').value.trim(),next});API.code=next;try{localStorage.setItem('cfw-code',next)}catch(x){}
    $('pwF').reset();$('pwForm').hidden=true;$('pwOk').hidden=false;$('pwCode').textContent=next}
  catch(x){M.textContent=x.status===401?'รหัสนี้ถูกเปลี่ยนไปแล้ว ออกจากระบบแล้วเข้าใหม่ด้วยรหัสล่าสุด':x.message}
  finally{$('pwGo').disabled=false;API.busy=false}});



/* ---------- Report (หัวหน้า: สาขาตัวเอง · HO: ทุกสาขา) ---------- */
const RST=[['ok','ปกติ'],['late','สาย'],['swap','สลับกะ'],['ex','นอกตาราง'],['miss','ลืมออกงาน'],['abs','ขาดงาน'],['leave','ลา / พักร้อน'],['wait','ยังไม่มา / รอเข้างาน']];
const RSTN=Object.fromEntries(RST);
const R={rows:[],sort:null};
function initReport(){
  if(!$('rFrom').value){const t=key(new Date());$('rTo').value=t;$('rFrom').value=t.slice(0,8)+'01'}
  $('rPos').innerHTML='<option value="">ทุกตำแหน่ง</option>'+POS().map(p=>`<option>${esc(p)}</option>`).join('');
  if($('rSt').options.length<2)$('rSt').innerHTML='<option value="">ทุกสถานะ</option>'+RST.map(([k,n])=>`<option value="${k}">${n}</option>`).join('');
  if(S.role!=='admin')$('rBr').value=S.branch;
  if(!$('uMon').value)$('uMon').value=nextMon();
  loadUploads();
}
/* which branches already have the roster of a month (default: next month), and when it was uploaded */
let uTk=0;
const upTime=t=>{if(!t)return 'ไม่ทราบเวลา';const d=new Date(t);return TH_DAYS[d.getDay()]+' '+d.getDate()+' '+monLabel(key(d).slice(0,7))+' เวลา '+hm(t)+' น.'};
const upBy=x=>[whoRole(x.by),x.src==='file'?'ไฟล์ Excel':x.src==='web'?'แก้ในหน้าตารางกะ':''].filter(Boolean).join(' · ')||'-';
const dayRuns=a=>{const o=[];for(const d of a){const l=o[o.length-1];if(l&&l[1]===d-1)l[1]=d;else o.push([d,d])}return o.map(([x,y])=>x===y?x:x+'–'+y).join(', ')};
function upCheck(c){if(!c)return '-';const nw=c.fresh.length?`<div class="note">พนักงานใหม่ ไม่นับ: ${esc(c.fresh.join(', '))}</div>`:'';
  if(!c.miss.length)return '<span class="tag ok">เรียบร้อย</span>'+nw;
  return `<span class="tag miss">ไม่ครบ ${c.miss.length} คน</span><details style="border:0;padding:0;margin:4px 0 0;background:none"><summary>ดูรายชื่อ</summary>${c.miss.map(x=>`<div class="note"><b>${esc(x.who)}</b> ว่างวันที่ ${dayRuns(x.days)}</div>`).join('')}</details>`+nw}
async function loadUploads(){
  const m=$('uMon').value,tk=++uTk;if(!m)return;
  $('uSub').textContent='กำลังโหลด…';$('uT').innerHTML='';
  let j;try{j=await call({op:'rosterlog',month:m})}catch(e){if(tk===uTk)$('uSub').textContent='โหลดไม่สำเร็จ: '+e.message;return}
  if(tk!==uTk)return;
  const L=(S.role==='admin'?S.branches:S.branches.filter(b=>b.id===S.branch)).map(b=>({n:b.name||b.id,log:j.branches[b.id]||[],ck:(j.checks||{})[b.id]})),bad=L.filter(x=>x.ck&&x.ck.miss.length).length,up=L.filter(x=>x.log.length).length,no=L.filter(x=>!x.log.length);
  $('uSub').textContent='ตารางกะเดือน '+monLabel(m)+' · อัปโหลดแล้ว '+(L.length-no.length)+' จาก '+L.length+' สาขา'+(up?' · เรียบร้อย '+(up-bad)+' · ไม่ครบ '+bad:'')+(no.length?' · ยังไม่อัปโหลด: '+no.map(x=>x.n).join(', '):' · ครบทุกสาขา');
  $('uT').innerHTML='<thead><tr><th>สาขา</th><th>สถานะ</th><th>กะครบทุกคนทุกวัน</th><th>อัปโหลดครั้งแรก</th><th>บันทึกล่าสุด</th><th>โดย</th><th class="n">พนักงาน (คน)</th><th>ประวัติ</th></tr></thead><tbody>'+L.map(({n,log,ck})=>{
    if(!log.length)return `<tr><td><b>${esc(n)}</b></td><td><span class="tag abs">ยังไม่อัปโหลด</span></td><td>-</td><td>-</td><td>-</td><td>-</td><td class="n">-</td><td>-</td></tr>`;
    const a=log[0],z=log[log.length-1];
    return `<tr><td><b>${esc(n)}</b></td><td><span class="tag ok">อัปโหลดแล้ว</span></td><td>${upCheck(ck)}</td><td>${a.p?'<span class="note">ไม่มีบันทึก</span>':esc(upTime(a.at))}</td><td>${esc(upTime(z.at))}</td><td>${esc(upBy(z))}</td><td class="n">${z.n}</td><td>${log.length>1?`<details style="border:0;padding:0;margin:0;background:none"><summary>${log.length} ครั้ง</summary>${log.slice().reverse().map(x=>`<div class="note">${esc(upTime(x.at)+' · '+upBy(x)+' · '+x.n+' คน')}</div>`).join('')}</details>`:'1 ครั้ง'}</td></tr>`}).join('')+'</tbody>';
}
function repStatus(o,now){
  const r=o.r||{};
  if(r.in&&o.plan&&(Math.abs(r.in-o.st)>3*36e5||((r.abs||{}).reason==='สลับกะ')))return 'swap';
  if((r.abs||{}).reason==='สลับกะ')return 'swap';
  if(r.in&&!r.out&&now>(o.plan?o.en:r.in+LEN()*36e5)+36e5)return 'miss';
  if(o.unplanned)return 'ex';
  if(r.in)return o.isLate?'late':'ok';
  if(o.leave)return 'leave';
  if(o.isAbs)return 'abs';
  if(o.plan)return 'wait';
  return null;
}
async function loadReport(){
  let f=$('rFrom').value,t=$('rTo').value;if(!f||!t)return $('rMsg').textContent='เลือกช่วงวันที่ก่อน';if(f>t)[f,t]=[t,f];
  const today=key(new Date());if(t>today)t=today;
  const nd=Math.round((parseKey(t)-parseKey(f))/864e5)+1;if(nd>93)return $('rMsg').textContent='เลือกได้ไม่เกิน 93 วันต่อครั้ง';
  const scope=S.role==='admin'?($('rBr').value||'*'):S.branch;
  $('rMsg').textContent='กำลังโหลด…';$('rLoad').disabled=true;
  const months=[];for(let m=f.slice(0,7);m<=t.slice(0,7);){months.push(m);const [y,mm]=m.split('-').map(Number);m=mm===12?(y+1)+'-01':y+'-'+pad(mm+1)}
  let days={};
  try{for(const m of months)Object.assign(days,await loadMonthData(scope,m));
    const brs=scope==='*'?S.branches.map(b=>b.id):[scope];await Promise.all(brs.map(b=>S.people[b]?null:loadPeople(b)));
    if(scope==='*'||scope==='cfw')for(const kk of Object.keys(DEFAULT_ROSTER))if(!S.rosters[kk])S.rosters[kk]=DEFAULT_ROSTER[kk];
    const now=Date.now(),rows=[];
    withDays(days,()=>{for(const b of brs)for(let k=f;k<=t;k=addDays(k,1)){if(!days[b+'|'+k])S.days[b+'|'+k]={};
      for(const o of dayList(b,k,now)){const st=repStatus(o,now);if(!st)continue;const r=o.r||{};
        rows.push({b,br:brName(b),k,id:o.s.id,nick:o.s.nick,name:o.s.name,pos:o.s.pos||'',grp:o.pos,type:typeOf(b,o),code:o.code||'',
          shift:o.h!=null?pad(o.h)+':00–'+pad((o.h+LEN())%24)+':00':o.daily?'รายวัน · '+gName(o.g):'',in:r.in||null,out:r.out||null,work:r.in&&r.out?Math.round(workMin(r)):null,
          late:st==='late'?o.late:0,early:o.early||0,st,reason:(r.abs||{}).reason||'',note:[r.note,(r.abs||{}).note].filter(Boolean).join(' / '),via:r.via||''})}}});
    R.rows=rows;R.f=f;R.t=t;R.scope=scope;$('rMsg').textContent='อัปเดต '+hm(Date.now())+' · '+rows.length+' แถว';renderReport();
  }catch(e){$('rMsg').textContent='โหลดไม่สำเร็จ: '+e.message}
  $('rLoad').disabled=false;
}
function repFiltered(){const p=$('rPos').value,st=$('rSt').value;return R.rows.filter(r=>(!p||r.grp===p)&&(!st||r.st===st))}
function repPeople(rows){const m=new Map();for(const r of rows){const kk=r.b+'|'+r.id;const a=m.get(kk)||{br:r.br,id:r.id,nick:r.nick,name:r.name,pos:r.pos,type:r.type,days:0,ok:0,late:0,lateMin:0,swap:0,ex:0,miss:0,abs:0,leave:0,work:0,wN:0};
  a.days++;a[r.st]=(a[r.st]||0)+1;if(r.st==='late')a.lateMin+=r.late;if(r.work!=null){a.work+=r.work;a.wN++}m.set(kk,a)}return [...m.values()]}
function renderReport(){
  if(!R.f)return;
  const rows=repFiltered(),c=k=>rows.filter(r=>r.st===k).length,w=rows.filter(r=>r.work!=null);
  $('rKpis').innerHTML=[['hl',rows.filter(r=>r.in).length,'ครั้งที่เข้างาน'],['',c('ok'),'ปกติ'],[c('late')?'warn':'',c('late'),'สาย'],['',c('swap'),'สลับกะ'],['',c('ex'),'นอกตาราง'],[c('miss')?'warn':'',c('miss'),'ลืมออกงาน'],[c('abs')?'bad':'',c('abs'),'ขาดงาน'],['',c('leave'),'ลา / พักร้อน'],['',dur(w.length?w.reduce((a,r)=>a+r.work,0)/w.length:null),'ชม.ทำงานเฉลี่ย/ครั้ง']]
    .map(([cl,n,l])=>`<div class="kpi ${cl}"><div class="num">${n}</div><p>${l}</p></div>`).join('');
  const P=repPeople(rows).sort((a,b)=>b.abs-a.abs||b.late-a.late||a.nick.localeCompare(b.nick,'th'));
  $('rSumSub').textContent=(R.scope==='*'?'ทุกสาขา':brName(R.scope))+' · '+thDate(R.f)+' ถึง '+thDate(R.t)+' · '+P.length+' คน';
  $('rSum').innerHTML='<thead><tr><th>สาขา</th><th>ชื่อ</th><th>ตำแหน่ง</th><th>ประเภท</th><th class="n">วันในรายงาน</th><th class="n">ปกติ</th><th class="n">สาย</th><th class="n">สายรวม (นาที)</th><th class="n">สลับกะ</th><th class="n">นอกตาราง</th><th class="n">ลืมออก</th><th class="n">ขาด</th><th class="n">ลา</th><th class="n">ชม.รวม</th><th class="n">ชม.เฉลี่ย</th></tr></thead><tbody>'+
    P.map(a=>`<tr><td>${esc(a.br)}</td><td><b>${esc(a.nick)}</b> <span class="note">${esc(a.id)}</span></td><td>${esc(a.pos)}</td><td>${esc(a.type)}</td><td class="n">${a.days}</td><td class="n">${a.ok}</td><td class="n ${a.late?'diff':''}">${a.late}</td><td class="n">${a.lateMin}</td><td class="n">${a.swap}</td><td class="n">${a.ex}</td><td class="n">${a.miss}</td><td class="n ${a.abs?'diff':''}">${a.abs}</td><td class="n">${a.leave}</td><td class="n">${dur(a.work)}</td><td class="n">${dur(a.wN?a.work/a.wN:null)}</td></tr>`).join('')+'</tbody>';
  const D=rows.slice().sort((a,b)=>b.k.localeCompare(a.k)||a.br.localeCompare(b.br)||(a.shift||'99').localeCompare(b.shift||'99')||a.nick.localeCompare(b.nick,'th'));
  const LIM=400;$('rDetSub').textContent=D.length>LIM?'แสดง '+LIM+' แถวล่าสุดจาก '+D.length+' แถว · ดาวน์โหลด Excel เพื่อดูทั้งหมด':D.length+' แถว';
  $('rDet').innerHTML='<thead><tr><th>วันที่</th><th>สาขา</th><th>ชื่อ</th><th>ตำแหน่ง</th><th>กะ</th><th>เข้า</th><th>ออก</th><th class="n">ชม.ทำงาน</th><th class="n">สาย (นาที)</th><th>สถานะ</th><th>เหตุผล / หมายเหตุ</th></tr></thead><tbody>'+
    D.slice(0,LIM).map(r=>`<tr><td>${esc(shortDate(r.k))}</td><td>${esc(r.br)}</td><td><b>${esc(r.nick)}</b> <span class="note">${esc(r.id)}</span></td><td>${esc(r.pos)}</td><td>${esc(r.shift||r.code||'-')}</td><td>${hm(r.in)}</td><td>${hm(r.out)}</td><td class="n">${r.work!=null?dur(r.work):''}</td><td class="n">${r.late||''}</td><td><span class="st st-${r.st}">${esc(RSTN[r.st])}</span></td><td>${esc([r.reason,r.note].filter(Boolean).join(' · '))}</td></tr>`).join('')+'</tbody>';
}
async function exportReport(){
  if(!R.rows.length)return $('rMsg').textContent='กด ดึงรายงาน ก่อน';
  try{await loadXlsx()}catch(e){return $('rMsg').textContent=e.message}
  const rows=repFiltered();const dt=t=>t?new Date(t).toLocaleString('sv-SE').slice(0,16):'';
  const det=rows.map(r=>({'วันที่':r.k,'สาขา':r.br,'รหัส':r.id,'ชื่อเล่น':r.nick,'ชื่อ-สกุล':r.name,'ตำแหน่ง':r.pos,'กลุ่มตำแหน่ง':r.grp,'ประเภท':r.type,'รหัสกะ':r.code,'กะ':r.shift,'เวลาเข้า':dt(r.in),'เวลาออก':dt(r.out),'ชม.ทำงาน':r.work!=null?+(r.work/60).toFixed(2):'','สาย (นาที)':r.late||0,'ออกก่อน (นาที)':r.early||0,'สถานะ':RSTN[r.st],'เหตุผล':r.reason,'หมายเหตุ':r.note,'ลงเวลาผ่าน':r.via}));
  const sum=repPeople(rows).map(a=>({'สาขา':a.br,'รหัส':a.id,'ชื่อเล่น':a.nick,'ชื่อ-สกุล':a.name,'ตำแหน่ง':a.pos,'ประเภท':a.type,'วันในรายงาน':a.days,'ปกติ':a.ok,'สาย':a.late,'สายรวม (นาที)':a.lateMin,'สลับกะ':a.swap,'นอกตาราง':a.ex,'ลืมออกงาน':a.miss,'ขาดงาน':a.abs,'ลา':a.leave,'ชม.รวม':+(a.work/60).toFixed(2),'ชม.เฉลี่ย':a.wN?+(a.work/a.wN/60).toFixed(2):''}));
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(det),'รายวัน');XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(sum),'สรุปรายคน');
  XLSX.writeFile(wb,'report_'+(R.scope==='*'?'all':R.scope)+'_'+R.f+'_'+R.t+'.xlsx');
}
$('uLoad').onclick=loadUploads;$('uMon').addEventListener('change',loadUploads);$('rLoad').onclick=loadReport;$('rXlsx').onclick=exportReport;$('rPos').onchange=renderReport;$('rSt').onchange=renderReport;


/* ---------- พยากรณ์อากาศ (Open-Meteo, ฟรี ไม่ต้องใช้คีย์) ตามพิกัดสาขา ---------- */
const WXC=[[0,'☀','ฟ้าใส'],[1,'🌤','มีเมฆบางส่วน'],[2,'⛅','มีเมฆเป็นส่วนมาก'],[3,'☁','เมฆมาก'],[45,'🌫','หมอก'],[48,'🌫','หมอกจัด'],[51,'🌦','ฝนปรอย'],[53,'🌦','ฝนปรอย'],[55,'🌦','ฝนปรอยหนัก'],[61,'🌧','ฝนเล็กน้อย'],[63,'🌧','ฝนปานกลาง'],[65,'🌧','ฝนหนัก'],[66,'🌧','ฝนเย็นจัด'],[67,'🌧','ฝนเย็นจัด'],[80,'🌦','ฝนตกเป็นช่วง'],[81,'🌧','ฝนตกเป็นช่วง ปานกลาง'],[82,'⛈','ฝนตกหนักเป็นช่วง'],[95,'⛈','พายุฝนฟ้าคะนอง'],[96,'⛈','พายุฝนฟ้าคะนอง ลูกเห็บ'],[99,'⛈','พายุฝนฟ้าคะนอง ลูกเห็บ']];
const wxOf=c=>{let r=WXC[0];for(const x of WXC)if(c>=x[0])r=x;return r};
const WX={at:0,br:null};
async function loadWx(force){
  const b=curBranch();if(!b||b.lat==null||b.lng==null||b.lat===''||isNaN(+b.lat)){$('wx').innerHTML='<div class="d">ยังไม่มีพิกัดสาขา จึงแสดงพยากรณ์อากาศไม่ได้ (HO ตั้งพิกัดได้ที่หน้า Setup)</div>';$('wx').hidden=S.role==='kiosk';WX.br=null;return}
  if(!force&&WX.br===b.id&&Date.now()-WX.at<15*6e4)return;
  WX.br=b.id;WX.at=Date.now();
  try{
    const u='https://api.open-meteo.com/v1/forecast?latitude='+(+b.lat).toFixed(4)+'&longitude='+(+b.lng).toFixed(4)+'&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,precipitation&hourly=temperature_2m,precipitation_probability,weather_code&forecast_hours=7&timezone=Asia%2FBangkok';
    const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();
    const c=j.current,[,ic,tx]=wxOf(c.weather_code),H=j.hourly;
    const hrs=H.time.slice(1,7).map((t,i)=>{const p=H.precipitation_probability[i+1];return `<div><span>${esc(t.slice(11,16))}</span><b>${wxOf(H.weather_code[i+1])[1]}</b><span>${Math.round(H.temperature_2m[i+1])}°</span><span class="${p>=50?'rain':''}">☂ ${p??'-'}%</span></div>`}).join('');
    $('wx').innerHTML=`<div class="now"><span class="ic">${ic}</span><span class="t">${Math.round(c.temperature_2m)}°C</span><span class="d">${esc(tx)}<br>รู้สึกเหมือน ${Math.round(c.apparent_temperature)}° · ความชื้น ${Math.round(c.relative_humidity_2m)}%</span></div><div class="hrs">${hrs}</div><small>พยากรณ์อากาศ ณ ${esc(brName(b.id))} · อัปเดต ${hm(Date.now())} · ข้อมูล Open-Meteo</small>`;
    $('wx').hidden=false;
  }catch(e){WX.at=Date.now()-12*6e4;$('wx').hidden=true}
}
setInterval(()=>{if(S.role&&!$('kiosk').hidden&&!document.hidden)loadWx()},60000);

/* ---------- QR หน้าประตู (เปลี่ยนทุก 30 วินาที) ---------- */
const QR={t:null,exp:0,br:null,busy:false};
function drawQR(u){try{const q=qrcode(0,'M');q.addData(u);q.make();$('qrBox').innerHTML=q.createSvgTag({cellSize:6,margin:0,scalable:true})}catch(e){$('qrBox').textContent='สร้าง QR ไม่ได้'}}
async function qrTick(){
  if(!S.role||!S.branch||$('kiosk').hidden||document.hidden)return;
  if(!QR.busy&&(QR.br!==S.branch||Date.now()>=QR.exp)){QR.busy=true;
    try{const j=await call({op:'qr',branch:S.branch});QR.t=j.t;QR.br=S.branch;QR.exp=j.exp+(Date.now()-j.now);drawQR(location.origin+'/?b='+encodeURIComponent(S.branch)+'&t='+encodeURIComponent(j.t))}
    catch(e){QR.exp=Date.now()+5000;$('qrBox').innerHTML='<p style="padding:10px">สร้าง QR ไม่ได้<br>'+esc(e.message)+'</p>'}
    QR.busy=false}
  const left=Math.max(0,Math.ceil((QR.exp-Date.now())/1000));$('qSec').textContent=left;$('qBar').style.width=Math.min(100,left/30*100)+'%';
}
setInterval(qrTick,1000);

/* ---------- มือถือพนักงาน: หน้าหลังสแกน QR ---------- */
const SC={b:null,t:null,type:'ประจำ',j:null};
const getMe=()=>{try{return JSON.parse(localStorage.getItem('cfw-me')||'null')}catch(e){return null}};
const setMe=m=>{try{m?localStorage.setItem('cfw-me',JSON.stringify(m)):localStorage.removeItem('cfw-me')}catch(e){}};
const scB=h=>{$('scBody').innerHTML=h};
const hmm=m=>m==null?'-':Math.floor(m/60)+':'+pad(m%60);
const BRK=()=>+(C().brk||60);
const mmss=ms=>{ms=Math.max(0,Math.round(ms/1000));const m=Math.floor(ms/60),x=ms%60;return pad(m)+":"+pad(x)};
const brkLeft=(bs,now)=>{const r=bs+BRK()*6e4-now;return r>=0?'เหลือ '+Math.ceil(r/6e4)+' นาที':'เกินเวลาพัก '+Math.floor(-r/6e4)+' นาที'};
const brkSave=v=>{try{v?localStorage.setItem('cfw-brk',JSON.stringify(v)):localStorage.removeItem('cfw-brk')}catch(e){}};
const brkGet=()=>{try{const v=JSON.parse(localStorage.getItem('cfw-brk')||'null');return v&&Date.now()-v.bs<4*36e5?v:null}catch(e){return null}};
let brkT=0;
function brkScreen(o){ // o:{nick,bs,be?,canEnd}
  $('scTitle').textContent='พักทานข้าว';const end=o.bs+BRK()*6e4;
  scB(`<div class="brkBox"><p class="note" style="margin:0">${esc(o.nick||'')} · เริ่มพัก ${hm(o.bs)} · กลับก่อน ${hm(end)}</p>
  <div class="brkRing"><div class="brkCd" id="brkCd">--:--</div><div class="note" id="brkLb">เวลาพักที่เหลือ</div></div>
  <div class="brkBar"><i id="brkBar"></i></div></div>
  ${o.canEnd?'<button class="pri sGo" id="scBe">กลับจากพัก</button>':'<div class="res info" style="font-size:16px">กลับมาแล้ว สแกน QR ที่หน้าประตูอีกครั้ง แล้วกด "กลับจากพัก"</div>'}
  <p class="note" id="scMsg" style="margin:0;color:var(--red)"></p>`);
  const tick=()=>{const el=$('brkCd');if(!el){clearInterval(brkT);return}const r=end-Date.now();el.textContent=r>=0?mmss(r):'+'+mmss(-r);el.classList.toggle('over',r<0);$('brkLb').textContent=r>=0?'เวลาพักที่เหลือ':'เกินเวลาพักแล้ว';$('brkBar').style.width=Math.max(0,Math.min(100,r/(BRK()*6e4)*100))+'%'};
  clearInterval(brkT);tick();brkT=setInterval(tick,1000);
  if($('scBe'))$('scBe').onclick=async()=>{$('scBe').disabled=true;try{const r=await call({op:'self',b:SC.b,t:SC.t,emp:o.emp,act:'be'});brkSave(null);clearInterval(brkT);brkBack(r)}catch(e){if(e.code==='qr'){$('scMsg').textContent='QR หมดอายุ สแกน QR ที่หน้าประตูใหม่ แล้วกดอีกครั้ง';$('scBe').disabled=false;return}$('scMsg').textContent=e.message;$('scBe').disabled=false}};
}
function brkBack(r){const over=Math.round((r.be-r.bs)/6e4)-BRK();$('scTitle').textContent='กลับจากพักแล้ว';
  scB(`<div class="okTick ${over>0?'late':''}">${over>0?'!':'✓'}</div><div class="sBig">${hm(r.t)}</div><p class="center" style="font-size:20px;margin:0">กลับจากพัก · พัก ${Math.round((r.be-r.bs)/6e4)} นาที${over>0?' (เกิน '+over+' นาที)':''}</p><p class="center note" style="margin:0">${esc(r.me.nick)} · ${esc(r.me.pos)}</p>`)}
function scErr(e){
  if(e.code==='qr'){const v=brkGet();if(v&&!$('brkCd'))return brkScreen({...v,canEnd:false})}
  if(e.code==='qr'){$('scTitle').textContent='QR หมดอายุ';scB(`<div class="okTick late">!</div><p class="center" style="font-size:20px">${esc(e.message)}</p><p class="center note">QR ที่หน้าประตูเปลี่ยนทุก 30 วินาที สแกนจากจอจริงเท่านั้น</p>`);return}
  if(e.code==='reg'){setMe(null);return scLoad()}
  scB(`<div class="res late">${esc(e.message)}</div><button id="scRetry">ลองใหม่</button>`);$('scRetry').onclick=scLoad;
}
async function scLoad(){
  const me=getMe();scB('<p class="hint">กำลังโหลด…</p>');
  let j;try{j=await call({op:'scan',b:SC.b,t:SC.t,emp:me&&me.emp||''})}catch(e){return scErr(e)}
  SC.j=j;$('scBr').textContent=j.branch.name;
  if(j.me)scReady(j);else{if(j.unknown)setMe(null);scReg(j)}
}
function scReg(j){
  $('scTitle').textContent='ลงชื่อครั้งแรก';const daily=SC.type==='รายวัน';
  scB(`<p class="note" style="margin:0">กรอกครั้งเดียว มือถือเครื่องนี้จะจำคุณไว้ ครั้งต่อไปสแกนแล้วกดปุ่มเดียว</p>
  <div><div class="note">ประเภท</div><div class="seg" id="scSeg">${TYPES.map(t=>`<button type="button" aria-pressed="${t===SC.type}" data-t="${t}">${t}</button>`).join('')}</div></div>
  <label>ตำแหน่ง<select id="scPos"><option value="">— เลือก —</option>${j.positions.map(p=>`<option>${esc(p)}</option>`).join('')}</select></label>
  ${daily?`<label>ชื่อ-นามสกุล<input id="scName" autocomplete="name" placeholder="เช่น สมชาย ใจดี"></label><p class="note" style="margin:0">ระบบจะออกรหัสชั่วคราว D-xxxx ให้</p>`
  :`<label>รหัสพนักงาน 8 หลัก<input id="scEmp" inputmode="numeric" maxlength="8" placeholder="เช่น 20287918" style="letter-spacing:.15em;font-size:20px"></label><label>ชื่อเล่น<input id="scNick" placeholder="เช่น จิ๊บ"></label>`}
  <p class="note" id="scMsg" style="margin:0;color:var(--red)"></p>
  <button class="pri sGo" id="scGo" style="margin-top:auto">เข้างาน</button>`);
  $('scSeg').onclick=e=>{const b=e.target.closest('button');if(b){SC.type=b.dataset.t;scReg(j)}};
  $('scGo').onclick=async()=>{
    const reg={type:SC.type,pos:$('scPos').value};
    if(daily)reg.name=$('scName').value.trim();else{reg.emp=$('scEmp').value.trim();reg.nick=$('scNick').value.trim()}
    if(!reg.pos)return $('scMsg').textContent='เลือกตำแหน่งก่อน';
    if(daily&&reg.name.length<2)return $('scMsg').textContent='ใส่ชื่อ-นามสกุลก่อน';
    if(!daily&&!/^\d{8}$/.test(reg.emp))return $('scMsg').textContent='รหัสพนักงานต้องเป็นตัวเลข 8 หลัก';
    if(!daily&&!reg.nick)return $('scMsg').textContent='ใส่ชื่อเล่นก่อน';
    $('scGo').disabled=true;$('scGo').textContent='กำลังบันทึก…';
    try{const r=await call({op:'self',b:SC.b,t:SC.t,reg});setMe({emp:r.emp,nick:r.me.nick});scDone(r,daily)}catch(e){if(e.code)return scErr(e);$('scMsg').textContent=e.message;$('scGo').disabled=false;$('scGo').textContent='เข้างาน'}
  };
}
function scReady(j){
  const me=j.me,n=j.next,L=n.len||LEN();
  if(n.act==='out'&&n.bs&&!n.be&&!n.alt){brkSave({emp:me.emp,nick:me.nick,bs:n.bs});return brkScreen({emp:me.emp,nick:me.nick,bs:n.bs,canEnd:true})}
  {const v=brkGet();if(v&&v.emp===me.emp&&(n.act!=='out'||n.be))brkSave(null)}
  $('scTitle').textContent=n.act==='out'||n.act==='late'?'ออกงาน':'เข้างาน';
  const sh=n.h==null?(me.type==='รายวัน'?'กะตามเวลาที่เข้างาน':'ไม่มีกะในตารางวันนี้'):'กะ '+pad(n.h)+':00–'+pad((n.h+L)%24)+':00';
  const worked=n.act==='out'&&n.in?' · ทำงานมาแล้ว '+hmm(Math.round(workMin({in:n.in,bs:n.bs,be:n.be})))+' ชม.':'';
  scB(`<div><h2 style="font-size:28px">สวัสดี ${esc(me.nick||me.emp)}</h2><p class="note" style="margin:4px 0 0">${esc(me.pos)} · ${esc(me.type)} · ${esc(me.emp)}<br>${esc(sh)}${n.act==='out'?'<br>เข้างาน '+hm(n.in)+esc(worked):''}</p></div>
  <div class="sBig" id="scClock">${hm(Date.now())}</div><p class="center note" style="margin:0">ระบบใช้เวลาจากเซิร์ฟเวอร์</p>
  ${n.act==='done'?`<div class="res info">วันนี้ลงเวลาครบแล้ว เข้า ${hm(n.in)} ออก ${hm(n.out)}</div>`:n.act==='late'?`<div class="res late">${esc(lateMsg(hm(n.in),hm(n.until)))}</div>`:`<button class="pri sGo ${n.act==='out'?'out':''}" id="scGo">${n.act==='out'?'ออกงาน':'เข้างาน'}</button>`}
  ${n.alt?`<p class="center note" style="margin:0">${esc(altMsg(hm(n.in)))}</p><button class="pri sGo" id="scNew">เข้างานกะใหม่</button>`:''}${n.act==='out'&&!n.bs&&!n.alt?`<button class="sBrk" id="scBs">🍚 พักทานข้าว (${BRK()} นาที)</button>`:''}${n.act==='out'&&n.bs&&n.be?`<p class="center note" style="margin:0">พักแล้ว ${hm(n.bs)}–${hm(n.be)}</p>`:''}
  <p class="note" id="scMsg" style="margin:0;color:var(--red)"></p>
  <div class="row"><button id="scHist" style="flex:1">ของฉัน</button><button id="scNot" style="flex:1">ไม่ใช่ฉัน</button></div>`);
  if($('scBs'))$('scBs').onclick=async()=>{$('scBs').disabled=true;try{const r=await call({op:'self',b:SC.b,t:SC.t,emp:me.emp,act:'bs'});brkSave({emp:me.emp,nick:me.nick,bs:r.bs});brkScreen({emp:me.emp,nick:me.nick,bs:r.bs,canEnd:true})}catch(e){if(e.code)return scErr(e);$('scMsg').textContent=e.message;$('scBs').disabled=false}};
  $('scHist').onclick=()=>scHist(j);
  $('scNot').onclick=()=>{setMe(null);SC.type='ประจำ';scReg(j)};
  const go=(el,act)=>async()=>{el.disabled=true;try{const r=await call({op:'self',b:SC.b,t:SC.t,emp:me.emp,...(act?{act}:{})});scDone(r)}catch(e){if(e.code)return scErr(e);$('scMsg').textContent=e.message;el.disabled=false}};
  if($('scGo'))$('scGo').onclick=go($('scGo'));
  if($('scNew'))$('scNew').onclick=go($('scNew'),'in');
}
function scDone(r,isNew){
  if(r.act==='out')brkSave(null);
  const late=r.act==='in'&&r.late>0;$('scTitle').textContent=r.act==='in'?'เข้างานแล้ว':'ออกงานแล้ว';
  const msg=r.act==='in'?(r.h==null?(r.me.type==='รายวัน'?'เข้างาน · พนักงานรายวัน':'เข้างาน · ไม่มีกะในตาราง (แจ้งหัวหน้า)'):late?'เข้างาน · สาย '+r.late+' นาที':'เข้างาน · ตรงเวลา'):'ออกงาน · ทำงาน '+hmm(r.worked)+' ชม.';
  scB(`<div class="okTick ${late?'late':''}">${late?'!':'✓'}</div><div class="sBig">${hm(r.t)}</div><p class="center" style="font-size:20px;margin:0">${esc(msg)}</p>
  <p class="center note" style="margin:0">${esc(r.me.nick)} · ${esc(r.me.pos)} · ${esc(r.branch.name)}</p>
  ${isNew&&String(r.emp).startsWith('D-')?`<div class="tempCode"><span class="note">รหัสชั่วคราวของคุณ</span><b>${esc(r.emp)}</b><span class="note">ถ้าไม่มีมือถือ พิมพ์รหัสนี้ที่จอหน้าประตูได้</span></div>`:''}
  <button id="scHist" style="margin-top:auto">ของฉัน</button>`);
  $('scHist').onclick=()=>scLoad().then(()=>SC.j&&SC.j.me&&scHist(SC.j));
}
function scHist(j){
  $('scTitle').textContent='ของฉัน';const H=j.hist||[];const lateN=H.filter(x=>x.late>0).length;
  scB(`<p class="note" style="margin:0">${esc(j.me.nick)} · 7 วันล่าสุด</p><div class="hist">${H.map(x=>{const off=startOf(x.code)==null;const tag=x.in?(x.out?(x.late?`<span class="tag late">สาย ${x.late} น.</span>`:'<span class="tag ok">ตรงเวลา</span>'):'<span class="tag ex">ทำงาน</span>'):(off?`<span class="tag wait">${esc(x.code||'-')}</span>`:(x.k===key(new Date())?'<span class="tag wait">รอ</span>':'<span class="tag abs">ไม่มา</span>'));return `<div><span>${esc(shortDate(x.k))}</span><span>${x.in?hm(x.in)+'–'+(x.out?hm(x.out):''):(off?'หยุด':'-')}</span>${tag}</div>`}).join('')}</div>
  ${lateN?`<div class="res late" style="font-size:16px">สาย ${lateN} ครั้งใน 7 วัน</div>`:''}<button id="scBack" style="margin-top:auto">กลับ</button>`);
  $('scBack').onclick=scLoad;
}
function scanMode(){
  const qs=new URLSearchParams(location.search);SC.b=qs.get('b');SC.t=qs.get('t');if(!SC.b||!SC.t)return false;
  document.querySelector('header').style.display='none';$('gate').hidden=true;for(const v of Object.keys(VIEWS))$(v).hidden=true;$('scan').hidden=false;
  scLoad();setInterval(()=>{const c=$('scClock');if(c)c.textContent=hm(Date.now())},5000);return true;
}

/* ---------- start ---------- */
async function login(code){
  API.code=code;let j;
  try{j=await call({op:'ping'})}catch(e){$('gate').hidden=false;$('gateM').textContent=e.status===401?(code?'รหัสไม่ถูกต้อง':''):'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้: '+e.message;return}
  try{localStorage.setItem('cfw-code',code)}catch(e){}
  $('gate').hidden=true;S.role=j.role;S.by=j.by||j.role;S.cfg={...DEF,...(j.settings||{})};S.branches=j.branches||[];applyCfg();
  let b=j.branch;if(!b){try{b=localStorage.getItem('cfw-branch')}catch(e){}if(!S.branches.find(x=>x.id===b))b=(S.branches[0]||{}).id||'cfw'}
  if(!S.branches.length)S.branches=[{id:b,name:b==='cfw'?'Fulfilment CFW':b}];
  $('mode').textContent=j.role==='admin'?'HO (ทุกสาขา)':(whoRole(j.by||j.role)||'จุดลงเวลา')+' · '+brName(b);
  if(j.role==='admin'&&!(j.branches||[]).length)banner('ยังไม่ได้ตั้งค่าสาขา ไปที่ Setup เพื่อเพิ่มสาขา พิกัด และ PIN');
  fillBrSel();setBranch(b);route();
}
/* ---------- ตารางกะ: สร้าง / แก้ในเว็บ (หัวหน้างาน = สาขาตัวเอง, HO = ทุกสาขา) ---------- */
const E={b:'',m:'',rows:[],code:'5',drag:false,dirty:false,src:''};
const WD_TH=['อา','จ','อ','พ','พฤ','ศ','ส'];
const E_CODES=['4','5','6','7','8','10','12','14','21','W5','W14','W21','F','C','SF','V','S','ลา'];
const posGroup3=raw=>{raw=String(raw||'').replace(/\s+/g,' ').trim();if(!raw||raw==='-')return 'อื่น ๆ';if(/supervisor|fulfil+ment\s*manager|section\s*manager|^ffm\b|^sm[_\s-]/i.test(raw))return 'Supervisor/FFM';return /loader/i.test(raw)?'Loader':/picker/i.test(raw)?'Picker':/planner|admin/i.test(raw)?'Planner':'อื่น ๆ'};
const eDays=()=>{const [y,mm]=E.m.split('-').map(Number);return new Date(y,mm,0).getDate()};
const eWd=d=>{const [y,mm]=E.m.split('-').map(Number);return new Date(y,mm-1,d).getDay()};
const cKind=c=>!c?'':c==='F'?'off':/^\**W\d/.test(c)?'w':/^\**\d+$/.test(c)?'on':/^(C|SF|V|S|ลา)$/.test(c)?'lv':'bad';
const prevMon=m=>{const [y,mm]=m.split('-').map(Number);const d=new Date(y,mm-2,1);return d.getFullYear()+'-'+pad(d.getMonth()+1)};
function eSetDirty(v){E.dirty=v;$('eSave').classList.toggle('pulse',v);$('eState').textContent=v?'● ยังไม่ได้บันทึก':(E.src||'')}
function initShift(){
  const o=S.branches.map(b=>`<option value="${esc(b.id)}">${esc(b.name||b.id)}</option>`).join('');
  if($('eBr').innerHTML!==o)$('eBr').innerHTML=o;$('eBr').disabled=S.role!=='admin';
  if(!$('eBr').value||S.role!=='admin')$('eBr').value=S.branch;
  if(!$('eMon').value){const n=new Date();n.setDate(1);n.setMonth(n.getMonth()+1);$('eMon').value=n.getFullYear()+'-'+pad(n.getMonth()+1)}
  if(!$('ePal').innerHTML){$('eInfo').checked=innerWidth>700;$('ePal').innerHTML=E_CODES.map(c=>`<button type="button" data-c="${esc(c)}" class="ec ${cKind(c)}">${esc(c)}</button>`).join('')+`<button type="button" data-c="" class="ec er" title="ยางลบ">ลบ</button><input id="eCust" placeholder="อื่น ๆ เช่น 9, W7" maxlength="4" size="8">`;eSelCode(E.code)}
  tplLabels();
  if(!E.mode)eMode('view');
  if(E.b!==$('eBr').value||E.m!==$('eMon').value||!E.dirty)eOpen();
}
function eSelCode(c){E.code=c;for(const x of $('ePal').querySelectorAll('.ec'))x.setAttribute('aria-pressed',x.dataset.c===c);$('eNow').innerHTML=c?'กำลังใส่รหัส <b class="ecell '+cKind(c)+'">'+esc(c)+'</b> · คลิกหรือลากบนช่องวันที่':'กำลังใช้ <b>ยางลบ</b> · คลิกหรือลากเพื่อล้างช่อง'}
const linkNote=r=>{const L=r&&r.links?Object.values(r.links):[];return L.length?'จับคู่รหัสให้ '+L.length+' คนที่ช่องรหัสว่าง จากชื่อเล่นที่ลงทะเบียนตอนสแกน QR: '+L.map(id=>((r.list.find(s=>s.id===id)||{}).nick||'')+' = '+id).join(', ')+' ตรวจแล้วกดบันทึกเพื่อยืนยัน ถ้าไม่ถูกให้แก้รหัส':''};
async function eFetch(b,m){try{const j=await call({op:'get',path:P.roster(b,m)});if(j.exists&&Array.isArray(j.data.staff)){const a=putRoster(b,m,j.data);return {list:a.map(s=>({...s,d:s.d.slice()})),db:1,at:a.__at,fix:a.__fix,links:a.__links}}}catch(e){throw new Error('โหลดตารางกะไม่สำเร็จ: '+e.message)}
  const loc=S.rosters[b+'|'+m];return loc&&loc.length?{list:loc.map(s=>({...s,d:s.d.slice()})),db:0}:null}
async function eAll(b,fresh){if(!fresh&&E.allB===b&&E.all)return E.all;const M=new Map();
  for(const kk of Object.keys(S.rosters))if(kk.startsWith(b+'|')&&S.rosters[kk].length)M.set(kk.split('|')[1],S.rosters[kk]);
  try{const j=await call({op:'list',kind:'roster',branch:b});for(const d of j.docs||[]){const m=d.path.split('/').pop();if(d.data&&Array.isArray(d.data.staff)&&d.data.staff.length)M.set(m,normStaff(d.data.staff,m))}}catch(e){}
  try{await loadPeople(b)}catch(e){}
  E.allB=b;E.all=[...M.entries()].sort((x,y)=>x[0].localeCompare(y[0]));return E.all}
async function eOpen(force){
  const b=$('eBr').value||S.branch,m=$('eMon').value;if(!m)return;
  if(!force&&E.dirty&&(E.b!==b||E.m!==m)&&!confirm('ตารางกะ '+E.m+' ยังไม่ได้บันทึก ต้องการเปิดเดือนอื่นโดยไม่บันทึกหรือไม่?')){$('eBr').value=E.b;$('eMon').value=E.m;return}
  E.b=b;E.m=m;$('eMsg').textContent='กำลังโหลด…';let r=null;const tk=E.tk=(E.tk||0)+1;try{r=await eFetch(b,m)}catch(e){if(tk===E.tk){$('eMsg').textContent=e.message;E.m='';E.rows=[];$('eGrid').innerHTML=$('eView').innerHTML=''}return}
  const all=await eAll(b);if(tk!==E.tk)return;E.at=r&&r.db?r.at:0;E.fix=[fixNote(r&&r.fix),linkNote(r)].filter(Boolean).join(' · ');
  const mk=s=>({id:String(s.id).startsWith('X-')?'':s.id,name:s.name,nick:s.nick,pos:s.pos,d:Array.from({length:31},(_,i)=>(s.d||[])[i]||'')});
  if(r){E.rows=r.list.map(mk);E.src=r.db?'✓ ตารางที่บันทึกในระบบ':'ตารางตัวอย่างในเว็บ (ยังไม่เคยบันทึก)';$('eMsg').textContent=E.fix?'⚠ '+E.fix:'';eSetDirty(false)}
  else{const base=[...all].reverse().find(([mm])=>mm<m)||all[all.length-1];
    if(base){E.rows=base[1].map(s=>({...mk(s),d:Array(31).fill('')}));E.src='เริ่มจากรายชื่อเดือน '+base[0];
      $('eMsg').textContent='เดือนนี้ยังไม่มีตารางกะ · ดึงรายชื่อและตำแหน่ง '+E.rows.length+' คน จากเดือน '+base[0]+' มาให้แล้ว ใส่กะแล้วกด บันทึก (กด "คัดลอกจากเดือนก่อน" ถ้าต้องการกะเดิมด้วย)';E.src='เริ่มจากรายชื่อเดือน '+base[0]+' · ยังไม่ได้บันทึก';eSetDirty(false)}
    else{E.rows=[];E.src='ยังไม่มีตารางกะเดือนนี้';$('eMsg').textContent='สาขานี้ยังไม่มีตารางกะในระบบ · กด "+ เพิ่มพนักงาน" หรืออัปโหลดไฟล์ Excel ที่หน้า Back-office';eSetDirty(false)}}
  eFillAdd();eRender()}
function eFillAdd(){const have=new Set(E.rows.map(r=>r.id).filter(Boolean));const P_=new Map();
  for(const [id,p] of Object.entries(S.people[E.b]||{}))P_.set(id,{id,name:p.name||'',nick:p.nick||id,pos:p.pos||''});
  for(const [,list] of (E.allB===E.b&&E.all)||[])for(const s of list)if(s.id&&!String(s.id).startsWith('X-'))P_.set(s.id,s);
  for(const s of staffOf(E.b))if(s.id&&!String(s.id).startsWith('X-')&&!P_.has(s.id))P_.set(s.id,s);
  const opts=[...P_.values()].filter(s=>!have.has(s.id)).sort((a,b)=>String(a.nick).localeCompare(String(b.nick),'th'));E.pool=P_;
  $('eAddSel').innerHTML='<option value="">พนักงานใหม่ (กรอกเอง)</option>'+(opts.length?'<optgroup label="คนที่เคยอยู่ในตาราง/ลงทะเบียน ('+opts.length+')">'+opts.map(s=>`<option value="${esc(s.id)}">${esc(s.nick)} · ${esc(s.id)}${s.pos?' · '+esc(s.pos):''}</option>`).join('')+'</optgroup>':'')}
function eRender(){
  const nd=eDays(),R=E.rows,showInfo=$('eInfo').checked;$('eGrid').classList.toggle('noinfo',!showInfo);
  const posList=[...new Set([...POS(),...staffOf(E.b).map(s=>s.pos),...R.map(r=>r.pos)].filter(p=>p&&p!=='อื่น ๆ'))].sort();
  $('ePosL').innerHTML=posList.map(p=>`<option value="${esc(p)}">`).join('');
  const dh=Array.from({length:nd},(_,i)=>{const w=eWd(i+1);return `<th class="dd${w===0?' sun':w===6?' sat':''}" data-col="${i}"><span>${WD_TH[w]}</span>${i+1}</th>`}).join('');
  const head=`<thead><tr><th class="sx">#</th><th class="sk">ชื่อเล่น</th><th class="inf">ตำแหน่ง</th><th class="inf">รหัส</th><th class="inf">ชื่อ-สกุล</th>${dh}<th class="n">วันทำงาน</th><th></th></tr></thead>`;
  const body=R.map((r,ri)=>{const wk=r.d.slice(0,nd).filter(c=>startOf(c)!=null).length;
    return `<tr data-r="${ri}"><td class="sx n">${ri+1}</td><td class="sk"><input data-f="nick" value="${esc(r.nick)}" placeholder="ชื่อเล่น"><small>${esc(posGroup3(r.pos))}</small></td><td class="inf"><input data-f="pos" list="ePosL" value="${esc(r.pos)}" placeholder="ไม่ระบุ = อื่น ๆ"></td><td class="inf"><input data-f="id" value="${esc(r.id)}" placeholder="8 หลัก" inputmode="numeric"></td><td class="inf"><input data-f="name" value="${esc(r.name)}" placeholder="ชื่อ-สกุล"></td>`+
      r.d.slice(0,nd).map((c,di)=>`<td class="ecell ${cKind(c)}" data-d="${di}">${esc(c)}</td>`).join('')+`<td class="n"><b>${wk}</b></td><td class="ra"><button type="button" class="eFill" title="เติมรหัสที่เลือกในช่องว่างทั้งแถว">เติมแถว</button><button type="button" class="eDel" title="ลบคนนี้ออกจากตาราง">✕</button></td></tr>`}).join('');
  const G=['Picker','Loader','Planner','อื่น ๆ'];const cnt=g=>Array.from({length:nd},(_,di)=>R.filter(r=>(g==='*'?posGroup3(r.pos)!=='Supervisor/FFM':posGroup3(r.pos)===g)&&startOf(r.d[di])!=null).length);
  const foot=`<tfoot>${[...G.filter(g=>R.some(r=>posGroup3(r.pos)===g)),'*'].map(g=>`<tr class="${g==='*'?'tot':''}"><td class="sx"></td><td class="sk"><b>${g==='*'?'รวมทำงาน':esc(g)}</b></td><td class="inf"></td><td class="inf"></td><td class="inf"></td>${cnt(g).map(n=>`<td class="n">${n||''}</td>`).join('')}<td></td><td></td></tr>`).join('')}</tfoot>`;
  $('eGrid').innerHTML=head+'<tbody>'+body+'</tbody>'+foot;
  $('eSum').textContent=R.length+' คน · '+new Set(R.map(r=>r.pos||'อื่น ๆ')).size+' ตำแหน่ง · ไม่รวม Supervisor/FFM/Section Manager ในแถวรวม';
  $('eEmpty').hidden=R.length>0;renderView()}
function eCellUpd(td){const ri=+td.parentNode.dataset.r,di=+td.dataset.d,c=E.code;const r=E.rows[ri];if(!r||r.d[di]===c)return;r.d[di]=c;td.textContent=c;td.className='ecell '+cKind(c);eSetDirty(true);eFootSoon()}
let eFT=0;function eFootSoon(){clearTimeout(eFT);eFT=setTimeout(()=>{const sx=$('eWrap').scrollLeft;eRender();$('eWrap').scrollLeft=sx},E.drag?400:60)}
$('ePal').addEventListener('click',e=>{const b=e.target.closest('.ec');if(b)eSelCode(b.dataset.c)});
$('ePal').addEventListener('input',e=>{if(e.target.id!=='eCust')return;const c=normCode(e.target.value);if(c)eSelCode(c)});
$('eGrid').addEventListener('pointerdown',e=>{const td=e.target.closest('td.ecell');if(!td)return;e.preventDefault();E.drag=e.pointerType==='mouse';eCellUpd(td)});
$('eGrid').addEventListener('pointerover',e=>{if(!E.drag)return;const td=e.target.closest('td.ecell');if(td)eCellUpd(td)});
window.addEventListener('pointerup',()=>{if(E.drag){E.drag=false;eFootSoon()}});
$('eGrid').addEventListener('input',e=>{const f=e.target.dataset.f;if(!f)return;const r=E.rows[+e.target.closest('tr').dataset.r];r[f]=f==='id'?e.target.value.trim():e.target.value;eSetDirty(true)});
$('eGrid').addEventListener('change',e=>{if(e.target.dataset.f==='pos'){e.target.value=normPos(e.target.value);E.rows[+e.target.closest('tr').dataset.r].pos=e.target.value;eFootSoon()}});
$('eGrid').addEventListener('click',e=>{const tr=e.target.closest('tr[data-r]');if(!tr)return;const ri=+tr.dataset.r;
  if(e.target.closest('.eDel')){const r=E.rows[ri];if(!confirm('ลบ '+(r.nick||r.name||'แถวนี้')+' ออกจากตารางเดือนนี้?'))return;E.rows.splice(ri,1);eSetDirty(true);eFillAdd();eRender()}
  else if(e.target.closest('.eFill')){const nd=eDays(),r=E.rows[ri];for(let i=0;i<nd;i++)if(!r.d[i])r.d[i]=E.code;eSetDirty(true);eRender()}});
$('eGrid').addEventListener('click',e=>{const th=e.target.closest('th.dd');if(!th)return;const di=+th.dataset.col;if(!E.rows.length)return;
  if(!confirm('ใส่รหัส "'+(E.code||'ว่าง')+'" ให้ทุกคน ในวันที่ '+(di+1)+' ?'))return;for(const r of E.rows)r.d[di]=E.code;eSetDirty(true);eRender()});
$('eAdd').onclick=()=>{const id=$('eAddSel').value,s=id?((E.pool&&E.pool.get(id))||staffById(E.b,id)):null;E.rows.push({id:s?s.id:'',name:s?s.name:'',nick:s?s.nick:'',pos:s?s.pos:'',d:Array(31).fill('')});eSetDirty(true);eFillAdd();eRender();
  const w=$('eWrap');w.scrollTop=w.scrollHeight;const tr=$('eGrid').querySelector('tbody tr:last-child');if(tr){tr.scrollIntoView({block:'nearest'});const i=tr.querySelector(s?'.ecell':'[data-f=nick]');if(!s&&i)i.focus()}};
$('eCopy').onclick=async()=>{const pm=prevMon(E.m);let r=null;try{r=await eFetch(E.b,pm)}catch(e){return $('eMsg').textContent=e.message}
  if(!r||!r.list.length)return $('eMsg').textContent='ไม่พบตารางกะเดือน '+pm+' ของสาขานี้';
  const withCodes=confirm('คัดลอกจากเดือน '+pm+' ('+r.list.length+' คน)\n\nกด OK = คัดลอกรายชื่อ + กะ (เรียงตามวันในสัปดาห์เดิม)\nกด Cancel = คัดลอกเฉพาะรายชื่อ');
  if(E.rows.some(x=>x.d.some(Boolean))&&!confirm('ตารางเดือนนี้มีข้อมูลอยู่แล้ว ต้องการแทนที่ทั้งหมดหรือไม่?'))return;
  const [py,pmm]=pm.split('-').map(Number),pnd=new Date(py,pmm,0).getDate(),nd=eDays();
  const firstOf=w=>{for(let d=1;d<=7;d++)if(new Date(py,pmm-1,d).getDay()===w)return d};
  E.rows=r.list.map(s=>({id:s.id.startsWith('X-')?'':s.id,name:s.name,nick:s.nick,pos:s.pos,d:Array.from({length:31},(_,i)=>{if(!withCodes||i>=nd)return '';const w=eWd(i+1);let pd=firstOf(w)+7*Math.floor(i/7);while(pd>pnd)pd-=7;return s.d[pd-1]||''})}));
  E.src='คัดลอกจาก '+pm;$('eMsg').textContent='✓ คัดลอก '+E.rows.length+' คนจากเดือน '+pm+(withCodes?' พร้อมกะ (ตามวันในสัปดาห์) ตรวจแล้วกด บันทึก':' · ใส่กะแล้วกด บันทึก');eSetDirty(true);eFillAdd();eRender()};
function eClean(){const nd=eDays();return E.rows.filter(r=>String(r.name||r.nick||r.id).trim()).map(r=>({id:normId(r.id),name:String(r.name||'').replace(/\s+/g,' ').trim(),nick:String(r.nick||'').trim(),pos:normPos(r.pos),d:Array.from({length:31},(_,i)=>i<nd?normCode(r.d[i]):'')}))}
$('eSave').onclick=async()=>{const list=eClean();if(!list.length)return $('eMsg').textContent='ยังไม่มีพนักงานในตาราง';
  const noName=list.filter(s=>!s.name&&!s.nick).length;if(noName)return $('eMsg').textContent='มี '+noName+' แถวที่ไม่มีชื่อ กรอกชื่อเล่นหรือชื่อ-สกุลก่อน';
  const ids=new Map();for(const s of list)if(s.id)ids.set(s.id,(ids.get(s.id)||0)+1);const dup=[...ids].filter(([,n])=>n>1).map(([k])=>k);if(dup.length)return $('eMsg').textContent='รหัสซ้ำ: '+dup.join(', ')+' แก้ให้ไม่ซ้ำก่อนบันทึก';
  const norm=normStaff(list,E.m),Er=rosterErrors(norm);if(Er.length)return $('eMsg').textContent='บันทึกไม่ได้: '+Er.join(' · ');
  const W=rosterCheck(norm).filter(w=>!/ไม่มีรหัส/.test(w));
  if(W.length&&!confirm('พบสิ่งที่ควรตรวจ:\n'+W.join('\n')+'\n\nบันทึกต่อหรือไม่?'))return;
  const b=E.b,m=E.m;$('eMsg').textContent='กำลังบันทึก…';$('eSave').disabled=true;
  try{const res=await call({op:'set',path:P.roster(b,m),data:{month:m,branch:b,staff:norm,by:S.role,src:'web'},base:E.at||0});putRoster(b,m,{staff:norm,at:res.at});E.at=res.at;E.fix='';
    E.src='✓ ตารางที่บันทึกในระบบ';E.all=null;eSetDirty(false);$('eMsg').textContent='✓ บันทึกตารางกะ '+E.m+' ของ '+brName(E.b)+' แล้ว '+norm.length+' คน';renderView();rosterInfo();renderLive()}
  catch(e){if(e.code==='stale'){const t='ตารางเดือนนี้ถูกบันทึกหรืออัปโหลดใหม่จาก'+(whoRole(e.info.by)||'เครื่องอื่น')+(e.info.at?' เวลา '+hm(e.info.at)+' น.':'')+' หลังจากที่คุณเปิดหน้านี้';
      if(confirm(t+'\n\nกด OK = เปิดตารางล่าสุด (สิ่งที่แก้ค้างไว้จะหาย)\nกด Cancel = อยู่หน้านี้ต่อ')){eSetDirty(false);$('eSave').disabled=false;return eOpen(true)}
      E.at=e.info.at||0;$('eMsg').textContent=t+' · กดบันทึกอีกครั้งถ้าต้องการใช้ของคุณแทน'}else $('eMsg').textContent='บันทึกไม่สำเร็จ: '+e.message}
  $('eSave').disabled=false};
async function exportStyled(list,m,brn){
  try{const r=await fetch('/templates/roster_'+m+'.xlsx',{cache:'no-store'});if(!r.ok){E.why='ไม่พบไฟล์ Template ของเดือน '+m+' ('+r.status+')';return false}const buf=new Uint8Array(await r.arrayBuffer());if(buf.length<2000)return false;
    const C_=XLSX.CFB,c=C_.read(buf,{type:'array'});const i=c.FullPaths.findIndex(p=>/xl\/worksheets\/sheet1\.xml$/.test(p));if(i<0)return false;
    let x=new TextDecoder().decode(c.FileIndex[i].content);
    const xe=v=>String(v).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]));
    const col=n=>{let q='';n++;while(n){const k=(n-1)%26;q=String.fromCharCode(65+k)+q;n=Math.floor((n-1)/26)}return q};
    const put=(ref,val,num)=>{if(val==null||val==='')return;const re=new RegExp('<c r="'+ref+'"((?: s="\\d+")?)[^>]*?(?:/>|>[\\s\\S]*?</c>)');x=x.replace(re,(m0,st)=>num?`<c r="${ref}"${st}><v>${val}</v></c>`:`<c r="${ref}"${st} t="inlineStr"><is><t>${xe(val)}</t></is></c>`)};
    if(list.length>60){E.why='มีพนักงานเกิน 60 คน';return false}
    put('H1',brn);
    list.forEach((s,k)=>{const r=4+k;put('B'+r,s.id);put('C'+r,s.name);put('D'+r,s.nick);put('E'+r,s.pos);
      s.d.forEach((cd,di)=>{if(cd)put(col(7+di)+r,cd,/^\d+$/.test(cd))})});
    const enc=new TextEncoder().encode(x);c.FileIndex[i].content=enc;c.FileIndex[i].size=enc.length;
    try{C_.utils.cfb_del(c,'/Sh33tJ5')}catch(e){}
    const out=C_.write(c,{type:'array',fileType:'zip'});const bl=new Blob([out],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download='roster_'+E.b+'_'+m+'.xlsx';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},2000);return true}catch(e){console.warn('styled export',e);E.why=e.message;return false}}
$('eXlsx').onclick=async()=>{try{await loadXlsx()}catch(e){return $('eMsg').textContent=e.message}
  E.why='';if(await exportStyled(eClean().filter(r=>r.name||r.nick),E.m,brName(E.b))){$('eMsg').textContent='✓ ดาวน์โหลดไฟล์แบบ Template แล้ว';return}
  $('eMsg').textContent='ดาวน์โหลดเป็นไฟล์แบบธรรมดา: '+(E.why||'ไม่ทราบสาเหตุ');
  const [y,mm]=E.m.split('-').map(Number),nd=eDays(),list=eClean();
  const ws=XLSX.utils.aoa_to_sheet([['ตารางกะ ประจำเดือน '+TH_MON[mm-1]+' '+(y+543)+' · '+brName(E.b)],['ลำดับ','รหัส','ชื่อ-สกุล','ชื่อเล่น','ตำแหน่ง','เบอร์โทร','วันหยุด',...Array.from({length:nd},(_,i)=>i+1)],['','','','','','','',...Array.from({length:nd},(_,i)=>WD_TH[eWd(i+1)])],
    ...list.map((s,i)=>[i+1,s.id,s.name,s.nick,s.pos,'','',...s.d.slice(0,nd).map(c=>/^\d+$/.test(c)?+c:c)])]);
  ws['!cols']=[{wch:6},{wch:11},{wch:26},{wch:10},{wch:24},{wch:12},{wch:8},...Array(nd).fill({wch:4.5})];
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,(TH_MON[mm-1].replace(/\./g,'')+' '+(y+543)));XLSX.writeFile(wb,'roster_'+E.b+'_'+E.m+'.xlsx')};
$('eTpl').onclick=()=>downloadTemplate($('eMon').value);$('eLoad').onclick=()=>eOpen();$('eBr').onchange=()=>eOpen();$('eMon').onchange=()=>eOpen();$('eInfo').onchange=()=>eRender();
window.addEventListener('beforeunload',e=>{if(E.dirty){e.preventDefault();e.returnValue=''}});

/* ---------- ดูตารางกะ (อ่านอย่างเดียว แบบไฟล์ Excel) ---------- */
const EN_WD=['SUN','MON','TUE','WED','THU','FRI','SAT'];
const rvPos=p=>{p=String(p||'');return /lead/i.test(p)?'pLead':/supervisor|ffm|manager|^sm_/i.test(p)?'pSup':/temporary/i.test(p)?'pTmp':/loader/i.test(p)?'pLd':/picker/i.test(p)?'pPk':/admin|planner/i.test(p)?'pAd':''};
const rvCode=c=>!c?'':c==='F'?'cF':/^\**W/.test(c)?'cW':c==='C'?'cC':c==='SF'?'cSF':c==='V'?'cV':/^(S|ลา)$/.test(c)?'cS':(/^\d+$/.test(c)&&(+c>=17||+c<=3))?'cN':'';
function eMode(v){E.mode=v;$('eTabV').setAttribute('aria-selected',v==='view');$('eTabE').setAttribute('aria-selected',v==='edit');$('eViewBox').hidden=v!=='view';$('eEditBox').hidden=v!=='edit';$('ePrint').hidden=v!=='view';if(v==='view')renderView()}
function renderView(){if(E.mode!=='view')return;const nd=eDays(),[y,mm]=E.m.split('-').map(Number),R=eClean();
  const saved=!E.dirty&&/บันทึกในระบบ/.test(E.src||'');
  let h=`<div class="rvHead"><h2>ตารางกะ O2O ประจำเดือน ${TH_MON_FULL[mm-1]} ${y+543}</h2><span class="note">สาขา <b>${esc(brName(E.b))}</b> · ${R.length} คน · ${saved?'<span style="color:var(--mintInk)">✓ ตารางที่บันทึกในระบบ</span>':'<span style="color:var(--amber)">'+esc(E.dirty?'มีการแก้ไขที่ยังไม่ได้บันทึก':(E.src||'ยังไม่ได้บันทึก'))+'</span>'}</span></div>`+(E.fix?`<p class="note" style="color:var(--amber);font-weight:600">⚠ ${esc(E.fix)}</p>`:'');
  if(!R.length){$('eView').innerHTML=h+'<p class="note">ยังไม่มีรายชื่อในตารางกะเดือนนี้ · ไปที่แท็บ "แก้ไข / สร้าง" เพื่อเริ่ม</p>';return}
  const SUM=[['ทำงาน',c=>startOf(c)!=null||/^W$/.test(c)],['F',c=>c==='F'],['W',c=>/^W/.test(c)],['C',c=>c==='C'],['SF',c=>c==='SF'],['V',c=>c==='V'],['S',c=>c==='S'],['ลา',c=>c==='ลา']];
  const days=[...Array(31)].map((_,i)=>{const ok=i<nd,w=ok?eWd(i+1):-1;return {ok,we:ok&&(w===0||w===6),w}});
  h+='<div class="rvWrap"><table class="rv"><thead><tr>'+['ลำดับ','รหัส','ชื่อ-สกุล','ชื่อเล่น','ตำแหน่ง'].map(t=>`<th class="hR" rowspan="2">${t}</th>`).join('')+
    days.map(d=>`<th class="${d.ok?(d.we?'hW':'hN'):'hX'}">${d.ok?EN_WD[d.w]:''}</th>`).join('')+`<th class="hB" colspan="${SUM.length}">สรุปรายคน</th></tr><tr>`+
    days.map((d,i)=>`<th class="${d.ok?(d.we?'hW':'hN'):'hX'}">${d.ok?i+1:'-'}</th>`).join('')+SUM.map(([t])=>`<th class="hB">${t}</th>`).join('')+'</tr></thead><tbody>';
  h+=R.map((s,ri)=>`<tr><td class="no">${ri+1}</td><td class="l">${esc(s.id)}</td><td class="nm">${esc(s.name)}</td><td>${esc(s.nick)}</td><td class="l ${rvPos(s.pos)}">${esc(s.pos||'อื่น ๆ')}</td>`+
    days.map((d,i)=>{const c=s.d[i]||'';return d.ok?`<td class="c ${rvCode(c)||(d.we?'we':'')}">${esc(c)}</td>`:'<td class="na"></td>'}).join('')+
    SUM.map(([,f],j)=>`<td class="${j?'':'sm'}">${s.d.slice(0,nd).filter(f).length}</td>`).join('')+'</tr>').join('');
  const hrs=[...new Set(R.flatMap(s=>s.d.slice(0,nd).map(startOf).filter(x=>x!=null)))].sort((a,b)=>a-b);
  const rowsF=[...hrs.map(x=>[`กะ ${pad(x)} (${pad(x)}.00–${pad((x+(C().len||9))%24)}.00)`,c=>startOf(c)===x,'']),['รวมคนทำงาน',c=>startOf(c)!=null||c==='W','tot'],['วันหยุด (F)',c=>c==='F','sep'],['ทำงานวันหยุด (W)',c=>/^W/.test(c),''],['หยุดประเพณี (C)',c=>c==='C',''],['วันหยุดพิเศษ (SF)',c=>c==='SF',''],['พักร้อน (V)',c=>c==='V',''],['ลาป่วย (S)',c=>c==='S',''],['ลากิจ (ลา)',c=>c==='ลา','']];
  h+='</tbody><tfoot>'+rowsF.map(([lab,f,cl],k)=>`<tr class="${cl}${k===0?' sep':''}"><td class="fl" colspan="5">${esc(lab)}</td>`+days.map((d,i)=>{if(!d.ok)return '<td class="na"></td>';const n=R.filter(s=>f(s.d[i]||'')).length;return `<td class="${n?'':'z'}">${n}</td>`}).join('')+`<td colspan="${SUM.length}"></td></tr>`).join('')+'</tfoot></table></div>';
  h+='<div class="rvLeg"><span style="background:#fad4d8">F วันหยุด</span><span style="background:#ffe000">W ทำงานวันหยุด</span><span style="background:#d5f0dc">C ประเพณี</span><span style="background:#ffd9b8">SF วันหยุดพิเศษ</span><span style="background:#d6e8f8">V พักร้อน</span><span style="background:#e9ddf7">S ลาป่วย / ลา ลากิจ</span><span>ตัวเลข = ชั่วโมงเริ่มกะ (ตัวสีน้ำเงิน = กะดึก)</span><span style="background:#ffe000">หัวสีเหลือง = เสาร์-อาทิตย์</span></div>';
  $('eView').innerHTML=h}
$('eTabV').onclick=()=>eMode('view');$('eTabE').onclick=()=>eMode('edit');$('ePrint').onclick=()=>{eMode('view');setTimeout(()=>print(),100)};
function nextMon(){const n=new Date();n.setDate(1);n.setMonth(n.getMonth()+1);return n.getFullYear()+'-'+pad(n.getMonth()+1)}
const monLabel=m=>{if(!/^\d{4}-\d{2}$/.test(m||''))return '';const [y,mm]=m.split('-').map(Number);return TH_MON[mm-1]+' '+(y+543)};
function tplLabels(){const a=$('impMon').value,b=$('eMon').value,nm=nextMon();$('impTpl').textContent='ดาวน์โหลด Template '+(a===nm?'เดือนหน้า ':'')+monLabel(a);$('eTpl').textContent='ดาวน์โหลด Template '+(b===nm?'เดือนหน้า ':'')+monLabel(b)}
$('impMon').addEventListener('change',tplLabels);$('eMon').addEventListener('change',tplLabels);
$('gateF').addEventListener('submit',e=>{e.preventDefault();login($('gateC').value.trim())});
$('day').value=S.day;$('mon').value=S.day.slice(0,7);$('impMon').value=nextMon();$('mDay').value=S.day;setTimeout(tplLabels,0);
renderRecent();const SCAN=scanMode();if(!SCAN)login(API.code);
setInterval(()=>{if(SCAN||!S.role)return;renderKiosk();if(!document.querySelector('dialog[open]'))renderOffice()},20000);
setInterval(()=>{if(S.role&&S.branch&&!document.hidden)loadPeople(S.branch)},60000);
// หน้าที่เปิดค้างข้ามคืน: เปลี่ยนเป็นวันใหม่และดึงเวลาเช็คอินของวันใหม่เอง
let today0=key(new Date());
setInterval(()=>{const t=key(new Date());if(t===today0||!S.role||!S.branch)return;const ae=document.activeElement;if(document.querySelector('dialog[open]')||(ae&&ae.closest&&ae.closest('#office table')))return;
  if(S.day===today0){S.day=t;$('day').value=t}today0=t;prune();renderLive()},15000);
// จุดลงเวลาที่เปิดค้าง: โหลดหน้าใหม่เองเมื่อเว็บอัปเดต (ไม่รบกวนตอนมีคนกำลังลงเวลา)
let ver0=null;const kioskBusy=()=>$('kiosk').hidden||document.hidden||$('q').value||$('bAct')||$('bBrk')||[$('kMonOv'),$('kBrkOv')].some(x=>x&&!x.hidden);
async function checkVer(){try{const h=await fetch('/',{method:'HEAD',cache:'no-store'}),v=h.ok&&h.headers.get('etag');if(!v)return;if(!ver0)ver0=v;else if(v!==ver0&&!kioskBusy())location.reload()}catch(e){}}
checkVer();setInterval(checkVer,600000);
// ตารางกะที่แก้หรืออัปโหลดจากเครื่องอื่น จะขึ้นทุกหน้าภายใน 1 นาที
setInterval(async()=>{if(!S.role||!S.branch||document.hidden)return;const b=S.branch,t=key(new Date());const ms=[...new Set([t,addDays(t,-1),S.day].map(k=>k.slice(0,7)))];
  if((await Promise.all(ms.map(m=>loadRoster(b,m)))).some(Boolean)&&S.branch===b){rosterInfo();renderLive()}},60000);
setInterval(()=>{if(S.role&&!$('monitor').hidden&&!document.hidden)loadMonitor()},120000);
setInterval(()=>{const n=new Date();$('clock').textContent=pad(n.getHours())+':'+pad(n.getMinutes())},1000);
}

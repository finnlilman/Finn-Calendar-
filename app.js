const $=i=>document.getElementById(i);
const MO=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],MF=['January','February','March','April','May','June','July','August','September','October','November','December'],DN=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
let T0=(()=>{const d=new Date();d.setHours(0,0,0,0);return d})();const B=new Date(2024,0,1);/* fixed Monday: week numbers never shift */
const add=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const K=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const P=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const diff=(a,b)=>Math.round((a-b)/864e5);
const di=d=>(d.getDay()+6)%7;
const wOf=k=>Math.floor(diff(P(k),B)/7);
const fmt=d=>DN[di(d)]+' '+MO[d.getMonth()]+' '+d.getDate();
const ft=t=>{if(!t)return'';let[h,m]=t.split(':').map(Number);const ap=h>=12?'pm':'am';h=h%12||12;return h+(m?':'+String(m).padStart(2,'0'):'')+ap};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const HRS=[.25,.5,1,2,3,5,8,12,20],hl=h=>h<1?Math.round(h*60)+' min':h+'h';
const UNT=[['1 week',7],['2 weeks',14],['1 month',30],['2 months',61],['3 months',91],['6 months',182],['1 year',365],['Forever',null]];
const FQ=[[1,'Once a month',.25],[2,'Twice a month',.5],[3,'3 times a month',.75],[4,'4 times a month (about weekly)',1],[6,'6 times a month',1.5],[8,'8 times a month (about twice a week)',2],[12,'12 times a month (about 3 times a week)',3],[20,'20 times a month (most weekdays)',5],[30,'Daily',7]];
const PAL={light:{D:['#FAC775','#412402'],C:['#E6F1FB','#0C447C'],M:['#B5D4F4','#042C53'],K:['#C0DD97','#173404'],O:['#EAF3DE','#27500A'],A:['#FBEAF0','#72243E'],N:['#F4C0D1','#4B1528'],Y:['#FFE566','#3D3200']},dark:{D:['#854F0B','#FAEEDA'],C:['#0C447C','#E6F1FB'],M:['#185FA5','#FFFFFF'],K:['#3B6D11','#EAF3DE'],O:['#27500A','#C0DD97'],A:['#72243E','#FBEAF0'],N:['#C04A7A','#FFFFFF'],Y:['#B8960B','#FFFBE0']}};
const CL={D:['#FAC775','#412402','Deadlines','Deadline'],C:['#E6F1FB','#0C447C','Compounding','Compounding'],M:['#B5D4F4','#042C53','Maintenance','Maintenance'],K:['#C0DD97','#173404','Commitments','Commitment'],O:['#EAF3DE','#27500A','Opportunities','Opportunity'],N:['#F4C0D1','#4B1528','Need to do','Need to do'],A:['#FBEAF0','#72243E','Personal agenda','Personal agenda'],Y:['#FFE566','#3D3200','Yearly events','Yearly event']};
let X=[],AG=[],IM=[],TRASH=[];const openC=new Set();
const newId=()=>Math.floor(Math.random()*9e15)+1000;
let ty=null,view='two',mY=T0.getFullYear(),mM=T0.getMonth(),editId=null,editDay=null,editW=null,undoSnap=null,undoT=null,pop=null;
/* what each calendar view shows: remembered on this device, separately for each view */
const FDEF={D:1,C:1,M:1,K:1,O:1,N:1,A:1,Y:1,G:1,I:1};
const FILT=(()=>{let f={};try{f=JSON.parse(localStorage.getItem('planner.filters')||'{}')}catch(e){}const o={};['two','month','year','multi'].forEach(v=>o[v]=Object.assign({},FDEF,f[v]||{}));return o;})();
let SH=FILT.two;const saveF=()=>{try{localStorage.setItem('planner.filters',JSON.stringify(FILT))}catch(e){}};
let FEAT={ag:1,nd:1};let openN=true,openNm=false,openAT=true,openAm=false;const openMW={};
let yY=new Date().getFullYear(),YN={},pickOpen=false,pk={y:0,m:0};const openY=new Set();
let TK=K(T0);const CW=wOf(TK);let wk=CW;
const find=id=>X.find(x=>x.id===id),findA=id=>AG.find(a=>a.id===id);
const vis=x=>x.c==='N'&&!FEAT.nd?false:(x.im||x.g)?!!((x.im&&SH.I)||(x.g&&SH.G)):!!SH[x.c];
const isRep=x=>!!(x.w||x.c==='M'||x.c==='Y');
const occ=(x,w)=>Math.ceil((w+1)*x.r-1e-9)-Math.ceil(w*x.r-1e-9);
const I=(x,w)=>{x.I=x.I||{};const a=x.I[w]||(x.I[w]=[]);const n=occ(x,w);while(a.length<n)a.push({d:null,dn:0});if(a.length>n)a.length=n;return a;};
const isDone=(x,day,w,ix)=>x.c==='M'?false:!!(x.done||(day&&x.dd&&x.dd.includes(day)));
const isOver=x=>x.c==='D'&&!x.done&&x.d<TK;
const chip=(x,o={})=>{const dn=isDone(x,o.day,o.w,o.ix),ov=isOver(x);return`<span class="ch${dn?' dn':''}${ov?' ov':''}${o.plc?' plc':''}${o.past?' pp':''}" role="button" tabindex="0" data-eid="${x.id}"${o.day?` data-day="${o.day}"`:''}${o.w!=null?` data-w="${o.w}"`:''}${o.ix!=null?` data-ix="${o.ix}"`:''}${o.drag?` data-drag="${o.drag===1?'m':o.drag}" title="Click for details · hold and drag to a day"`:''}${ov?' title="Overdue"':''} style="background:${CL[x.c][0]};color:${CL[x.c][1]}">${o.drag?'<span class="gr" aria-hidden="true">⠿</span>':''}<span class="nm">${x.t?ft(x.t)+' · ':''}${esc(x.n)}</span>${x.i?`<span class="impn" title="Importance ${x.i} of 3">(${x.i})</span>`:''}${x.ps||x.src?'<span class="pst" title="Persistent Need to do">★</span>':''}${o.tag?`<span class="x">${o.tag}</span>`:''}${x.im?'<span class="ist" title="Important date" aria-label="Important date">★</span>':''}${x.g?'<span class="lg" title="Long-term goal"></span>':''}${x.conf?'<i class="ti ti-alert-triangle" title="Changed on two devices" aria-label="Changed on two devices"></i>':''}</span>`;};
const achip=(a,o={})=>{const dn=o.from&&a.dd.includes(o.from);return`<span class="ch${dn?' dn':''}" role="button" tabindex="0" data-aid="${a.id}" data-drag="a"${o.from?` data-from="${o.from}"`:''} title="Click for details · hold and drag to a day" style="background:${CL.A[0]};color:${CL.A[1]}"><span class="gr" aria-hidden="true">⠿</span>${a.ps?'<span class="pdot" title="Persistent"></span>':''}<span class="nm">${esc(a.n)}</span>${o.tag?`<span class="x">${o.tag}</span>`:''}</span>`;};
const maint=(w,s)=>X.filter(x=>x.c==='M'&&(!x.u||P(x.u)>=s)&&!(x.skipW||[]).includes(w)).map(x=>[x,occ(x,w)]).filter(a=>a[1]>0);
const minst=w=>maint(w,add(B,7*w)).flatMap(([x])=>I(x,w).map((it,ix)=>({x,it,ix})));
const needs=()=>X.filter(x=>x.c==='N'&&!x.d).sort((a,b)=>b.i-a.i||(a.k||0)-(b.k||0));
const dchip=(x,k)=>chip(x,{day:k,drag:x.c==='N'&&(view==='two'||view==='month')?'n':0});
const inTray=a=>a.ps||(!a.dd.length&&!a.pl.some(p=>p>=TK));
function ntray(mon){const L=needs(),op=mon?openNm:openN;return`<div class="ntb" data-drop="nbox"><div class="abh nbh" role="button" tabindex="0" data-act="ntog" aria-expanded="${op}"><i class="ti ti-chevron-${op?'down':'right'}" aria-hidden="true"></i><i class="ti ti-list-check" aria-hidden="true"></i> Need to do <span style="font-weight:400;opacity:.8">(${L.length})</span>${op?'':'<span style="margin-left:auto;font-weight:400;font-size:11px;opacity:.8">Click to open</span>'}</div>${op?`<div class="abc">${L.map(x=>chip(x,{drag:'n'})).join('')||'<span>Nothing waiting. Add one with “Need to do” above.</span>'}<span class="ahint">Hold and drag onto a day to take the chance</span></div>`:''}</div>`;}
/* yearly events: a fixed date (md "12-25") or a rule ("nth:4:3:11" = 4th Thursday of November, "last:0:5", "easter") */
const ORD=['','1st','2nd','3rd','4th','5th'];
function yOn(x,y){let d;const r=x.rule;
if(r==='easter'){const a=y%19,b=Math.floor(y/100),c=y%100,dd=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-dd-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);d=new Date(y,Math.floor((h+l-7*m+114)/31)-1,((h+l-7*m+114)%31)+1);}
else if(r&&r.startsWith('nth:')){const[,n,wd,mo]=r.split(':').map(Number);d=new Date(y,mo-1,1);while(di(d)!==wd)d=add(d,1);d=add(d,7*(n-1));}
else if(r&&r.startsWith('last:')){const[,wd,mo]=r.split(':').map(Number);d=new Date(y,mo,0);while(di(d)!==wd)d=add(d,-1);}
else if(x.md){const[mo,da]=x.md.split('-').map(Number);d=new Date(y,mo-1,Math.min(da,new Date(y,mo,0).getDate()));}
else return null;return K(d);}
const yearly=k=>{const y=+k.slice(0,4);return X.filter(x=>x.c==='Y'&&vis(x)&&yOn(x,y)===k&&!(x.skip||[]).includes(k)&&(!x.u||k<=x.u));};
const yDesc=x=>{const r=x.rule;if(r==='easter')return'Easter Sunday';if(r&&r.startsWith('nth:')){const[,n,wd,mo]=r.split(':').map(Number);return`the ${ORD[n]} ${DN[wd]} of ${MF[mo-1]}`;}if(r&&r.startsWith('last:')){const[,wd,mo]=r.split(':').map(Number);return`the last ${DN[wd]} of ${MF[mo-1]}`;}const[mo,da]=x.md.split('-').map(Number);return MF[mo-1]+' '+da;};
const dated=k=>X.filter(x=>x.d===k&&vis(x)).sort((a,b)=>(a.t||'99').localeCompare(b.t||'99'));
const routines=(day,all)=>X.filter(x=>x.c==='C'&&x.w&&(all||vis(x))&&x.w.includes(di(day))&&(!x.u||P(x.u)>=day)&&!(x.skip||[]).includes(K(day)));
function count(x,day,w){
if(x.c==='Y')return x.u?`It's on your calendar every year until ${fmt(P(x.u))}.`:`It's on your calendar every year on ${yDesc(x)}.`;
if(x.w){const per=x.w.length===7?'every day':x.w.length+'× a week';if(!x.u)return`It's on your calendar ${per} (about ${Math.round(x.w.length*30/7)} times a month) with no end date.`;
let n=0;for(let d=P(day);d<=P(x.u);d=add(d,1))if(x.w.includes(di(d))&&!(x.skip||[]).includes(K(d)))n++;return`It's on your calendar ${per}: ${n} more time${n===1?'':'s'} through ${fmt(P(x.u))}.`;}
const f=FQ.find(f=>f[2]===x.r),lbl=f?f[1].toLowerCase():'repeating';if(!x.u)return`It's in your weekly boxes ${lbl}, with no end date.`;
let n=0;const end=Math.floor(diff(P(x.u),B)/7);for(let v=w;v<=end;v++)if(!(x.skipW||[]).includes(v))n+=occ(x,v);return`It's in your weekly boxes ${lbl}: ${n} more time${n===1?'':'s'} through ${fmt(P(x.u))}.`;}
function delRep(x,day,w,s){if(x.c==='Y'){if(s==='one')(x.skip=x.skip||[]).push(day);else x.u=K(add(P(day),-1));return;}if(x.w){if(s==='one')(x.skip=x.skip||[]).push(day);else x.u=K(add(P(day),-1));}else{if(s==='one')(x.skipW=x.skipW||[]).push(w);else x.u=K(add(add(B,7*w),-1));}}
const oneLbl=(x,day,w)=>x.c==='Y'?'Just '+day.slice(0,4):x.w?'Just '+fmt(P(day)):'Just this week';
const arrows=lbl=>`<span class="fl" style="margin:0">${lbl}</span><button class="nb" data-act="prev" aria-label="Previous ${lbl.toLowerCase()}"><i class="ti ti-chevron-up" aria-hidden="true"></i></button><button class="nb" data-act="next" aria-label="Next ${lbl.toLowerCase()}"><i class="ti ti-chevron-down" aria-hidden="true"></i></button>`;
const ORDER=['two','month','year','multi'];
function calHead(title,lbl){const i=ORDER.indexOf(view);
$('calhead').innerHTML=`<button type="button" class="ttlb" data-act="pick" aria-expanded="${pickOpen}" title="Pick dates">${title} <i class="ti ti-chevron-down" aria-hidden="true"></i></button><span class="hctl">${arrows(lbl)}<span class="navb"><button data-act="back"${i===0?' disabled aria-disabled="true" title="Already the closest view"':''}><i class="ti ti-arrow-left" aria-hidden="true"></i> Back</button><button data-act="expand"${i===3?' disabled aria-disabled="true" title="Already the widest view"':''}>Expand <i class="ti ti-arrow-right" aria-hidden="true"></i></button></span></span>`;picker();}
function atray(mon){const L=AG.filter(inTray),op=mon?openAm:openAT;
const days=a=>{const r=a.pl.filter(p=>mon?(P(p).getMonth()===mM&&P(p).getFullYear()===mY):(wOf(p)>=wk&&wOf(p)<=wk+1)).sort().map(p=>DN[di(P(p))]+' '+P(p).getDate());return r.length?'· '+r.join(', '):'';};
return`<div class="ab" data-drop="abox"><div class="abh" role="button" tabindex="0" data-act="atog" aria-expanded="${op}"><i class="ti ti-chevron-${op?'down':'right'}" aria-hidden="true"></i><i class="ti ti-notebook" aria-hidden="true"></i> Personal agenda <span style="font-weight:400;opacity:.8">(${L.length})</span>${op?'':'<span style="margin-left:auto;font-weight:400;font-size:11px;opacity:.8">Click to open</span>'}</div>${op?`<div class="abc">${L.map(a=>achip(a,{tag:days(a)})).join('')||'<span>Nothing waiting</span>'}<span class="ahint">Hold and drag onto any day</span></div>`:''}</div>`;}
const yrs=(a,b)=>a.getFullYear()!==T0.getFullYear()||b.getFullYear()!==T0.getFullYear()?', '+b.getFullYear():'';
const wkLbl=s=>{const e=add(s,6);return'Week of '+MO[s.getMonth()]+' '+s.getDate()+' – '+(e.getMonth()!==s.getMonth()?MO[e.getMonth()]+' ':'')+e.getDate();};
function two(){const s0=add(B,7*wk),e0=add(s0,13);
calHead(MO[s0.getMonth()]+' '+s0.getDate()+' – '+MO[e0.getMonth()]+' '+e0.getDate()+yrs(s0,e0),'Week');
let h=FEAT.nd&&SH.N?ntray(0):'';for(let w=wk;w<wk+2;w++){const s=add(B,7*w);const mi=minst(w);
if(SH.M){h+=`<div class="mt wkh${w>wk?' wk2':''}" data-drop="box" data-wk="${w}"><span class="wkl">${wkLbl(s)}</span>${[...mi.filter(o=>!o.it.d),...mi.filter(o=>o.it.d)].map(o=>chip(o.x,{w,ix:o.ix,drag:1,plc:!!o.it.d,past:!!o.it.d&&o.it.d<TK,tag:o.it.d?'· '+DN[di(P(o.it.d))]:''})).join('')}</div>`;}
else h+=`<div class="mt wkh${w>wk?' wk2':''}"><span class="wkl">${wkLbl(s)}</span></div>`;
if(w===wk&&FEAT.ag&&SH.A)h+=atray(0);
for(let d=0;d<7;d++){const day=add(s,d),k=K(day),df=diff(day,T0);
const placed=SH.M?mi.filter(o=>o.it.d===k):[];
const ap=FEAT.ag&&SH.A?AG.filter(a=>a.pl.includes(k)):[];
h+=`<div class="dr${df===0?' t':''}${df<0?' p':''}" data-drop="day" data-wk="${w}" data-day="${k}"><div class="dl"><b>${day.getDate()}</b>${DN[d]}${df===0?'<br><span class="tdy">Today</span>':''}</div><div class="cw">${[...dated(k).map(x=>dchip(x,k)),...routines(day).map(x=>chip(x,{day:k})),...placed.map(o=>chip(o.x,{w,ix:o.ix,day:k,drag:1})),...ap.map(a=>achip(a,{from:k})),...yearly(k).map(x=>chip(x,{day:k}))].join('')||'<span style="font-size:12px;color:var(--text-muted)">Free</span>'}</div></div>`;}}
$('calbody').innerHTML=h;}
function month(){const f=new Date(mY,mM,1),off=di(f),dim=new Date(mY,mM+1,0).getDate(),st=add(f,-off),n=Math.ceil((off+dim)/7)*7;
calHead(MF[mM]+' '+mY,'Month');
let h='';
for(let r=0;r<n/7;r++){const ws=add(st,7*r),w=wOf(K(ws)),mi=SH.M?minst(w):[],op=!!openMW[w],left=mi.filter(q=>!q.it.d&&!q.it.dn).length;
if(op)h+=`<div></div><div class="mt mmt" data-drop="box" data-wk="${w}"><span style="font-weight:500;color:var(--text-primary);margin-right:4px"><i class="ti ti-checklist" aria-hidden="true"></i> Week of ${MO[ws.getMonth()]} ${ws.getDate()} · Maintenance</span>${[...mi.filter(q=>!q.it.d),...mi.filter(q=>q.it.d)].map(q=>chip(q.x,{w,ix:q.ix,drag:1,plc:!!q.it.d,past:!!q.it.d&&q.it.d<TK,tag:q.it.d?'· '+DN[di(P(q.it.d))]:''})).join('')||'<span>Nothing this week</span>'}<span style="margin-left:auto;font-size:11px;color:var(--text-muted)">Drag onto a day this week</span><span class="ib" role="button" tabindex="0" data-act="mwk" data-w="${w}" aria-label="Close"><i class="ti ti-x" aria-hidden="true"></i></span></div>`;
h+=SH.M?`<div class="mwa" role="button" tabindex="0" data-act="mwk" data-w="${w}" aria-expanded="${op}" title="Maintenance for the week of ${MO[ws.getMonth()]} ${ws.getDate()}"><i class="ti ti-chevron-${op?'down':'right'}" aria-hidden="true"></i>${left?`<span class="mwn">${left}</span>`:''}</div>`:'<div></div>';
for(let d=0;d<7;d++){const day=add(ws,d),k=K(day),df=diff(day,T0),o=day.getMonth()!==mM,rts=routines(day);
const pm=mi.filter(q=>q.it.d===k),ap=FEAT.ag&&SH.A?AG.filter(a=>a.pl.includes(k)):[];
h+=`<div class="mc${o?' o':''}${df===0?' t':''}${df<0&&!o?' p':''}" data-drop="day" data-wk="${w}" data-day="${k}"><div style="font-weight:500">${day.getDate()}</div>${dated(k).map(x=>dchip(x,k)).join('')}${pm.map(q=>chip(q.x,{w,ix:q.ix,day:k,drag:1})).join('')}${ap.map(a=>achip(a,{from:k})).join('')}${yearly(k).map(x=>chip(x,{day:k})).join('')}${rts.length?`<div class="rtw">${rts.map(x=>`<span class="rc${isDone(x,k)?' dn':''}" role="button" tabindex="0" data-eid="${x.id}" data-day="${k}" title="${esc(x.n)}">${esc(x.n)}</span>`).join('')}</div>`:''}</div>`;}}
$('calbody').innerHTML=(FEAT.nd&&SH.N?ntray(1):'')+(FEAT.ag&&SH.A?atray(1):'')+'<div class="mg"><div></div>'+DN.map(d=>`<div class="mh">${d}</div>`).join('')+h+'</div>';}
function year(){const e=new Date(mY,mM+11,1);
calHead(MO[mM]+' '+mY+' – '+MO[e.getMonth()]+' '+e.getFullYear(),'Year');
let h='<div class="sub" style="margin-top:4px">Click a month to open it · routines hidden</div><div class="yg">';for(let i=0;i<12;i++){const m=new Date(mY,mM+i,1),y=m.getFullYear(),mo=m.getMonth();
const its=[...X.filter(x=>x.d&&vis(x)&&P(x.d).getFullYear()===y&&P(x.d).getMonth()===mo).sort((a,b)=>a.d.localeCompare(b.d)),...X.filter(x=>x.c==='Y').map(x=>({x,k:yOn(x,y)})).filter(o=>o.k&&+o.k.slice(5,7)===mo+1&&yearly(o.k).includes(o.x)).sort((a,b)=>a.k.localeCompare(b.k)).map(o=>({...o.x,d:o.k}))];
h+=`<div class="yc" data-act="open" data-y="${y}" data-m="${mo}"><div style="font-weight:500;font-size:14px">${MF[mo]} ${y}</div>${its.map(x=>`<div class="yr"><span style="min-width:20px;color:var(--text-secondary)">${P(x.d).getDate()}</span>${chip(x,{day:x.d})}</div>`).join('')||'<div class="yr" style="color:var(--text-muted);font-size:12px">Nothing scheduled</div>'}</div>`;}
$('calbody').innerHTML=h+'</div>';}
function multi(){calHead(yY+' – '+(yY+3),'Years');
let h='<div class="sub" style="margin-top:4px">Important dates and long-term goals only · click a year to open it · ▸ for that year’s notes</div><div class="myg">';
for(let y=yY;y<yY+4;y++){const its=[...X.filter(x=>x.d&&(x.im||x.g)&&vis(x)&&x.d.startsWith(y+'-')),...(SH.I?IM.filter(m=>m.d&&m.d.startsWith(y+'-')).map(m=>({...m,u:1})):[])].sort((a,b)=>a.d.localeCompare(b.d));
const op=openY.has(y);
h+=`<div class="myc${y===T0.getFullYear()?' t':''}"><div class="myh"><span class="myy" role="button" tabindex="0" data-act="openyear" data-y="${y}">${y}</span><span class="ib" role="button" tabindex="0" data-act="ynote" data-y="${y}" aria-expanded="${op}" aria-label="${op?'Hide':'Show'} notes for ${y}" title="Notes for ${y}"><i class="ti ti-chevron-${op?'down':'right'}" aria-hidden="true"></i></span>${YN[y]&&!op?'<span class="ynd" title="Has notes"></span>':''}</div>${op?`<textarea class="ynt" rows="2" data-yn="${y}" placeholder="Anything about ${y} that matters for the future" aria-label="Notes for ${y}">${esc(YN[y]||'')}</textarea>`:''}${its.map(x=>{const d=P(x.d);return`<div class="yr"><span style="min-width:46px;color:var(--text-secondary)">${MO[d.getMonth()]} ${d.getDate()}</span>${x.u?`<span class="ch" style="background:${CL.A[0]};color:${CL.A[1]}"><span class="nm">${esc(x.n)}</span><span class="ist">★</span></span>`:chip(x,{day:x.d})}</div>`;}).join('')||'<div class="sub">No important dates or goals</div>'}</div>`;}
$('calbody').innerHTML=h+'</div>';fitY();}
function fitY(){document.querySelectorAll('#calbody textarea.ynt').forEach(t=>{t.style.height='auto';t.style.height=(t.scrollHeight+t.offsetHeight-t.clientHeight)+'px';});}
/* date picker under the calendar title */
function picker(){const p=$('calpick');if(!pickOpen){p.style.display='none';p.innerHTML='';return;}p.style.display='block';
const step=view==='multi'?12:1;
let h=`<div class="pky"><button type="button" data-pk="y" data-v="${-step}" aria-label="Earlier">‹</button><b>${view==='multi'?(pk.y-4)+'–'+(pk.y+7):pk.y}</b><button type="button" data-pk="y" data-v="${step}" aria-label="Later">›</button><button type="button" class="pkt" data-pk="today">Today</button></div>`;
if(view==='multi'){h+=`<div class="pkl">Pick the first year to show</div><div class="pkg">${Array.from({length:12},(_,i)=>pk.y-4+i).map(y=>`<button type="button" data-pk="sy" data-v="${y}" class="${y===yY?'on':''}${y===T0.getFullYear()?' cur':''}">${y}</button>`).join('')}</div>`;}
else{const lbl=view==='two'?'Month':view==='month'?'Pick a month':'Start the 12 months in';
h+=`<div class="pkl">${lbl}</div><div class="pkg">${MO.map((m,i)=>`<button type="button" data-pk="m" data-v="${i}" class="${i===pk.m?'on':''}${pk.y===T0.getFullYear()&&i===T0.getMonth()?' cur':''}">${m}</button>`).join('')}</div>`;
if(view==='two'){const dim=new Date(pk.y,pk.m+1,0).getDate(),L=[];for(let d=1;d<=dim;d++){const x=new Date(pk.y,pk.m,d);if(di(x)===0)L.push(x);}
h+=`<div class="pkl">Two weeks starting</div><div class="pkw">${L.map(x=>{const e=add(x,13),w=wOf(K(x));return`<button type="button" data-pk="wk" data-v="${w}" class="${w===wk?'on':''}">${MO[x.getMonth()]} ${x.getDate()} – ${MO[e.getMonth()]} ${e.getDate()}</button>`;}).join('')}</div>`;}}
p.innerHTML=h;}
function openPick(){pickOpen=!pickOpen;if(pickOpen){if(view==='two'){const s=add(B,7*wk);pk={y:s.getFullYear(),m:s.getMonth()};}else if(view==='multi')pk={y:yY,m:0};else pk={y:mY,m:mM};}cal();}
$('calpick').addEventListener('click',e=>{const b=e.target.closest('[data-pk]');if(!b)return;const a=b.dataset.pk,v=+b.dataset.v;
if(a==='y'){pk.y+=v;picker();return;}
if(a==='today'){pickOpen=false;wk=CW;mY=T0.getFullYear();mM=T0.getMonth();yY=T0.getFullYear();cal('fi');return;}
if(a==='sy'){yY=v;pickOpen=false;cal('fi');return;}
if(a==='m'){pk.m=v;if(view==='two'){picker();return;}mY=pk.y;mM=v;pickOpen=false;cal('fi');return;}
if(a==='wk'){wk=v;pickOpen=false;cal('fi');}});
function cal(anim){SH=FILT[view];drawLeg();({two,month,year,multi})[view]();if(anim){const el=$('calbody');el.style.animation='none';void el.offsetHeight;el.style.animation=anim+(anim==='fi'?' .25s':' .3s')+' ease';}}
function go(v){pickOpen=false;view=v;cal('fi');}
$('calcard').addEventListener('click',e=>{if(e.target.closest('[data-eid],.ch[data-aid],#calpick'))return;const b=e.target.closest('[data-act]');if(!b||b.disabled)return;const a=b.dataset.act;closePop();
if(a==='pick'){openPick();return;}
if(a==='atog'){if(view==='month')openAm=!openAm;else openAT=!openAT;cal();return;}
if(a==='ntog'){if(view==='month')openNm=!openNm;else openN=!openN;cal();return;}
if(a==='mwk'){const w=+b.dataset.w;openMW[w]=!openMW[w];cal();return;}
if(a==='ynote'){const y=+b.dataset.y;openY.has(y)?openY.delete(y):openY.add(y);cal();if(openY.has(y)){const t=document.querySelector(`textarea[data-yn="${y}"]`);if(t)t.focus();}return;}
if(a==='prev'||a==='next'){const d=a==='next'?1:-1;pickOpen=false;if(view==='two')wk+=d;else if(view==='month'){mM+=d;if(mM>11){mM=0;mY++}if(mM<0){mM=11;mY--}}else if(view==='year')mY+=d;else yY+=d;cal(d>0?'su':'sd');return;}
if(a==='back'){go(view==='multi'?'year':view==='year'?'month':'two');return;}
if(a==='expand'){if(view==='two'){const s=add(B,7*wk);mY=s.getFullYear();mM=s.getMonth();if(wk===CW){mY=T0.getFullYear();mM=T0.getMonth()}go('month');}else if(view==='month')go('year');else if(view==='year'){yY=mY;go('multi');}return;}
if(a==='open'){mY=+b.dataset.y;mM=+b.dataset.m;go('month');return;}
if(a==='openyear'){mY=+b.dataset.y;mM=0;go('year');}});
$('calbody').addEventListener('input',e=>{const y=e.target.dataset&&e.target.dataset.yn;if(!y)return;const v=e.target.value;if(v.trim())YN[y]=v;else delete YN[y];fitY();if(window.PlannerStore)PlannerStore.changed();});
let dg=null,suppress=false,showAll=false,ovConfirm=false;
document.addEventListener('click',e=>{const t=e.target;if(t.closest('[data-ovdel]')){ovConfirm=true;focus();}else if(t.closest('[data-ovno]')){ovConfirm=false;focus();}else if(t.closest('[data-ovyes]')){const L=X.filter(isOver),n=L.length;snap();L.forEach(x=>markDone(x));ovConfirm=false;render();showUndo('Marked '+n+' overdue task'+(n>1?'s':'')+' as done');}});
document.addEventListener('click',e=>{if(e.target.closest('[data-more]')){showAll=!showAll;focus();}});
function target(cx,cy){const el=document.elementFromPoint(cx,cy);return el?el.closest('[data-drop]'):null;}
const instOf=el=>I(find(+el.dataset.eid),+el.dataset.w)[+el.dataset.ix];
function canDrop(t,el){if(!t||!el)return false;const ty=el.dataset.drag,dp=t.dataset.drop,from=el.dataset.from||null;
if(ty==='m'){if(+t.dataset.wk!==+el.dataset.w)return false;const it=instOf(el);if(!it)return false;if(dp==='day')return t.dataset.day!==it.d;if(dp==='box')return !!it.d;return false;}
if(ty==='a'){const a=findA(+el.dataset.aid);if(dp==='day')return t.dataset.day!==from&&!(a&&a.pl.includes(t.dataset.day));if(dp==='abox')return !!from;return false;}
if(ty==='n'){const x=find(+el.dataset.eid);if(!x)return false;if(dp==='day')return t.dataset.day!==x.d&&t.dataset.day>=TK;if(dp==='nbox')return !!x.d&&!x.ps;return false;}
if(ty==='r')return dp==='arow'&&t.dataset.rid!==el.dataset.rid;return false;}
function clearHi(){document.querySelectorAll('.dropok,.dropno').forEach(n=>n.classList.remove('dropok','dropno'));}
function startDrag(cx,cy){if(!dg||dg.on)return;dg.on=true;closePop();const r=dg.src.getBoundingClientRect();dg.ox=cx-r.left;dg.oy=cy-r.top;
const g=dg.src.cloneNode(true);g.id='ghost';g.style.width=(r.width/zf())+'px';g.classList.remove('sel');g.querySelectorAll('*').forEach(n=>{['drop','drag','rid','aid','eid','ren','adel'].forEach(k=>delete n.dataset[k]);});['data-eid','data-aid','data-drag','data-drop','data-rid'].forEach(a=>g.removeAttribute(a));$('page').appendChild(g);dg.src.classList.add('lift');moveGhost(cx,cy);
dg.as=setInterval(()=>{if(!dg||!dg.on||!dg.moved)return;const y=dg.ly,hh=window.innerHeight;const dy=y<70?-14:y>hh-70?14:0;if(dy){window.scrollBy(0,dy);moveGhost(dg.lx,dg.ly);}},16);}
function moveGhost(cx,cy){const g=$('ghost');if(!g)return;const pr=$('page').getBoundingClientRect();const z=zf();g.style.left=((cx-pr.left-dg.ox)/z)+'px';g.style.top=((cy-pr.top-dg.oy)/z)+'px';
clearHi();const t=target(cx,cy);if(t)t.classList.add(canDrop(t,dg.el)?'dropok':'dropno');}
function endDrag(){if(!dg)return null;clearTimeout(dg.t);clearInterval(dg.as);const g=$('ghost');if(g)g.remove();clearHi();if(dg.src)dg.src.classList.remove('lift');const d=dg;dg=null;return d;}
document.addEventListener('pointerdown',e=>{const c=e.target.closest('[data-drag]');if(!c||e.button>0)return;const t=c.dataset.drag;if(t!=='r'&&(view==='year'||view==='multi'))return;
dg={el:c,src:t==='r'?c.closest('.awrap'):c,x:e.clientX,y:e.clientY,on:false,lx:e.clientX,ly:e.clientY,touch:e.pointerType!=='mouse'};dg.t=setTimeout(()=>{if(dg){startDrag(dg.lx,dg.ly);if(dg&&dg.touch&&navigator.vibrate)try{navigator.vibrate(15)}catch(e){}}},dg.touch?350:250);});
document.addEventListener('pointermove',e=>{if(!dg)return;dg.lx=e.clientX;dg.ly=e.clientY;if(!dg.on){if(Math.hypot(e.clientX-dg.x,e.clientY-dg.y)>(dg.touch?10:6)){clearTimeout(dg.t);if(dg.touch){dg=null;return;}startDrag(e.clientX,e.clientY);}else return;}if(!dg.moved&&Math.hypot(e.clientX-dg.x,e.clientY-dg.y)>12)dg.moved=true;e.preventDefault();moveGhost(e.clientX,e.clientY);},{passive:false});
document.addEventListener('pointerup',e=>{if(!dg)return;if(!dg.on){endDrag();return;}
const el=dg.el,t=target(e.clientX,e.clientY),good=canDrop(t,el);endDrag();
suppress=true;setTimeout(()=>{suppress=false;},80);
const ty=el.dataset.drag,from=el.dataset.from||null;
if(ty==='m'){const x=find(+el.dataset.eid),w=+el.dataset.w,ix=+el.dataset.ix;
if(good&&x){snap();const it=I(x,w)[ix];if(t.dataset.drop==='day'){it.d=t.dataset.day;render();showUndo((t.dataset.day<TK?'Put “'+x.n+'” on '+fmt(P(t.dataset.day))+' (already past, so it shows greyed)':'Scheduled “'+x.n+'” for '+fmt(P(t.dataset.day))));}else{it.d=null;render();showUndo('Moved “'+x.n+'” back to the weekly box');}}
else if(t&&x&&t.dataset.wk!=null&&+t.dataset.wk!==w&&(t.dataset.drop==='day'||t.dataset.drop==='box')){undoSnap=null;showUndo('“'+x.n+'” belongs to a different week. Drop it on a day in its own week.');}}
else if(ty==='a'&&good){const a=findA(+el.dataset.aid);snap();if(from){const i=a.pl.indexOf(from);if(i>=0)a.pl.splice(i,1);a.dd=a.dd.filter(d=>d!==from);}
if(t.dataset.drop==='day'){if(!a.pl.includes(t.dataset.day))a.pl.push(t.dataset.day);render();showUndo('Scheduled “'+a.n+'” for '+fmt(P(t.dataset.day)));}else{render();showUndo('Took “'+a.n+'” off '+fmt(P(from)));}}
else if(ty==='n'){const x=find(+el.dataset.eid);
if(good&&x){snap();if(t.dataset.drop==='day'&&x.ps){X.push({id:newId(),k:Date.now(),c:'N',n:x.n,i:x.i,det:x.det||null,d:t.dataset.day,src:x.id});render();showUndo('Placed a copy of “'+x.n+'” on '+fmt(P(t.dataset.day))+'. It stays in Need to do too.');}
else if(t.dataset.drop==='day'){x.d=t.dataset.day;render();showUndo('Placed “'+x.n+'” on '+fmt(P(x.d)));}
else if(x.src){X=X.filter(y=>y!==x);render();showUndo('Took the copy of “'+x.n+'” off its day');}
else{delete x.d;delete x.done;delete x.at;render();showUndo('Moved “'+x.n+'” back to Need to do');}}
else if(t&&x&&t.dataset.drop==='day'&&t.dataset.day<TK){undoSnap=null;showUndo('That day has already passed. Pick today or a later day.');}}
else if(ty==='r'&&good){snap();const fi=AG.findIndex(a=>a.id===+el.dataset.rid),ti=AG.findIndex(a=>a.id===+t.dataset.rid);const [m]=AG.splice(fi,1);AG.splice(ti,0,m);AG.forEach((x,i)=>{if(x.p==null)x.p=i+1;});const pv=AG[ti-1],nx=AG[ti+1];m.p=pv&&nx?(pv.p+nx.p)/2:pv?pv.p+1:nx?nx.p-1:1;render();}});
document.addEventListener('pointercancel',()=>endDrag());
document.addEventListener('touchmove',e=>{if(dg&&dg.on)e.preventDefault();},{passive:false});
document.addEventListener('contextmenu',e=>{if(e.target.closest('[data-drag]'))e.preventDefault();});
document.addEventListener('dragstart',e=>{if(e.target.closest&&e.target.closest('[data-drag]'))e.preventDefault();});
document.addEventListener('click',e=>{if(suppress){suppress=false;e.stopPropagation();e.preventDefault();}},true);
function focus(){const L=[],when=dl=>dl===0?'today':dl===1?'tomorrow':fmt(add(T0,dl));
/* Today (overdue first), a gap, then day groups; inside a group the riskiest comes first */
const bk=dl=>dl<=0?'t':dl===1?'1':dl<=7?'w':dl<=14?'n':'l';
const RK={K:500,D:300,C:250,O:100,A:60,N:50,M:40};
const put=(o,dl)=>{o.b=o.b||bk(dl);o.r=(RK[o.x.c]||0)+(o.x.c==='D'||o.x.c==='O'||o.x.c==='N'||o.x.c==='M'?10*(o.x.i||0):0);o.dl=dl;L.push(o);};
X.forEach(x=>{const dn=isDone(x,TK,CW);
if(x.c==='D'){const dl=diff(P(x.d),T0);
 if(dl<0){put({x,s:100,sub:'Was due '+fmt(P(x.d))+' · '+hl(x.h),dn,ov:!dn},dl);return;}
 const sl=dl-x.h/3,u=Math.min(1,1/(1+Math.max(sl,0)/2)),sc=Math.round(100*(.3*x.i/3+.7*u)),sub='Due '+when(dl)+(x.t?' '+ft(x.t):'')+' · '+hl(x.h);
 if(dl<=21)put({x,s:sc,sub,dn},dl);else if(x.g)put({x,s:sc,sub:dl+' days left · due '+fmt(P(x.d)),dn,b:'g'},dl);return;}
if(x.c==='K'||x.c==='O'){const dl=diff(P(x.d),T0);if(dl<0||dl>(x.c==='K'?7:10))return;const sc=x.c==='K'?(dl<=2?90:Math.round(60/(1+dl/5))):Math.round(x.i/3*90/(1+dl/2));put({x,s:sc,sub:(x.c==='K'?'Commitment · ':'Window closes ')+when(dl)+(x.t?' '+ft(x.t):''),dn},dl);return;}
if(x.c==='C'){const tdy=x.w?routines(T0,1).includes(x):x.d===TK;if(tdy)put({x,s:30+15*x.i,sub:x.w?'Protected block today':'Today only',dn},0);return;}
if(x.c==='N'&&x.d&&FEAT.nd){const dl=diff(P(x.d),T0);if(dl>=0&&dl<=7)put({x,s:30+5*x.i,sub:'Need to do · placed on '+when(dl),dn},dl);}});
const byX={};minst(CW).forEach(o=>{(byX[o.x.id]=byX[o.x.id]||[]).push(o);});
Object.values(byX).forEach(arr=>{const tot=arr.length;arr.forEach((o,k)=>{if(o.it.fh&&o.it.fh===(o.it.d||'-'))return;const lbl=tot>1?` (${k+1} of ${tot})`:'';
 if(!o.it.d)put({x:o.x,s:15+5*o.x.i,sub:'This week · not on a day yet'+lbl,ix:o.ix,b:'c'},99);
 else if(o.it.d>=TK){const dl=diff(P(o.it.d),T0);put({x:o.x,s:dl?20+5*o.x.i:45+5*o.x.i,sub:'Scheduled for '+when(dl)+lbl,ix:o.ix},dl);}});});
if(FEAT.ag)AG.forEach(a=>{if(a.pl.includes(TK))put({a,x:{c:'A'},s:0,dn:a.dd.includes(TK)},0);});
const uc=s=>s>=70?'r':s>=45?'a':s>=25?'y':'g';
const row=o=>{if(o.a){const a=o.a,dn=o.dn,at=dn?(a.da||{})[TK]:null;return`<div class="it${dn?' fd':''}"><input type="checkbox" data-adone="${a.id}"${dn?' checked':''} aria-label="Cross off ${esc(a.n)}"><span class="sc y">–</span><span style="flex:1"><span class="lk ch" style="padding:0;background:none" data-aid="${a.id}" data-from="${TK}">${esc(a.n)}</span> <span class="tag">Personal agenda</span>${a.ps?' <span class="pdot"></span>':''}<br><span class="sub" style="font-size:11px">${at?'Crossed off '+ago(at)+' · '+clears(at):'Scheduled for today'}</span></span></div>`;}
const x=o.x,ixa=o.ix!=null?` data-ix="${o.ix}"`:'';const at=o.dn?doneAt(x,TK,CW,o.ix):null;const sub=at?'Crossed off '+ago(at)+' · '+clears(at):o.sub;
const box=x.c==='M'?`<input type="checkbox" data-mhide="${x.id}"${ixa} title="Hide from Focus now" aria-label="Hide ${esc(x.n)} from Focus now">`:`<input type="checkbox" data-done="${x.id}"${ixa}${o.dn?' checked':''} aria-label="Cross off ${esc(x.n)}">`;
return`<div class="it${o.dn?' fd':''}">${box}<span class="sc ${uc(o.s)}">${o.s}</span><span style="flex:1"><span class="lk" data-eid="${x.id}" data-day="${x.w||x.c==='M'?TK:(x.d||'')}" data-w="${CW}"${ixa}>${esc(x.n)}</span>${x.im?' <span class="ist" title="Important date">★</span>':''}${x.g?' <span class="lg" style="vertical-align:-1px"></span>':''} ${o.ov?'<span class="ovd">Overdue</span> ':''}<span style="font-size:11px;background:${CL[x.c][0]};color:${CL[x.c][1]};padding:1px 6px;border-radius:4px">${CL[x.c][3]}</span>${x.i?` <span class="impn" title="Importance ${x.i} of 3">(${x.i})</span>`:''}${x.ps||x.src?' <span class="pst" title="Persistent Need to do">★</span>':''}<br><span class="${o.ov?'ovt':'sub'}" style="font-size:11px">${sub}</span></span>${x.det?`<span class="fdet">${esc(x.det)}</span>`:''}</div>`;};
const open=L.filter(o=>!o.dn),done=L.filter(o=>o.dn&&fresh(o.a?(o.a.da||{})[TK]:doneAt(o.x,TK,CW,o.ix)));
const ord=(p,q)=>((q.ov?1:0)-(p.ov?1:0))||(q.r-p.r)||(p.dl-q.dl)||((p.x.t||'99').localeCompare(q.x.t||'99'));
const G=[['t','Today'],['1','Tomorrow'],['w','This week'],['n','Next week'],['l','Later (15–21 days)'],['c','Chores not on a day yet'],['g','Long-term goals further out']];
const today=open.filter(o=>o.b==='t').sort(ord);
let h=`<div class="fgh">Today · ${fmt(T0)}</div>`+(today.map(row).join('')||'<div class="it" style="color:var(--text-muted)">Nothing due today</div>');
let shown=0,more=0;const cap=showAll?1e9:12;let up='';
G.slice(1).forEach(([k,lab])=>{const g=open.filter(o=>o.b===k).sort(k==='g'?(p,q)=>p.dl-q.dl:ord);if(!g.length)return;
 const vis=g.slice(0,Math.max(0,cap-shown));shown+=vis.length;more+=g.length-vis.length;if(!vis.length)return;
 up+=`<div class="fgh">${lab}</div>`+vis.map(row).join('');});
h+='<div class="fgap"></div>'+(up||'<div class="sub" style="padding:6px 0">Nothing coming up in the next three weeks.</div>');
if(more||showAll&&shown>12)h+=`<button data-more style="margin-top:8px;font-size:12px">${showAll?'Show fewer':'Show '+more+' more'}</button>`;
if(done.length)h+=`<div class="th">Completed (${done.length})</div>`+done.map(row).join('');
const ovs=X.filter(isOver);$('ovbar').innerHTML=!ovs.length?'':ovConfirm?`<div class="cf" style="margin:8px 0 2px"><b style="font-weight:500">Mark ${ovs.length} overdue task${ovs.length>1?'s':''} as done?</b> ${ovs.map(x=>esc(x.n)).join(', ')}. ${ovs.length>1?'They':'It'} stay${ovs.length>1?'':'s'} on the calendar, crossed off.<br><button data-ovyes class="pri">Yes, mark done</button> <button data-ovno>Cancel</button></div>`:`<button data-ovdel style="margin:8px 0 2px;font-size:12px"><i class="ti ti-check" aria-hidden="true"></i> Hide overdue (${ovs.length})</button>`;
$('list').innerHTML=h;}
function imp(){const L=[...IM.map(m=>({...m,u:1})),...X.filter(x=>x.g||x.im)].filter(x=>x.d&&x.d>=TK).sort((a,b)=>a.d.localeCompare(b.d));
$('imp').innerHTML=L.map((x,i)=>{const d=P(x.d),lbl=MO[d.getMonth()]+' '+d.getDate()+(d.getFullYear()!==T0.getFullYear()?', '+d.getFullYear():'');
return`<div class="it${x.done?' fd':''}"${i===L.length-1?' style="border:none"':''}><span style="min-width:96px;font-size:13px">${lbl}</span><span style="flex:1;font-size:13px;color:var(--text-secondary)"${x.u?'':` class="lk" data-eid="${x.id}" data-day="${x.d}"`}>${esc(x.n)}</span>${x.im?'<span class="ist" title="Important date">★</span>':''}${x.g?'<span class="lg" title="Long-term goal"></span>':''}${x.u?`<span class="ib" role="button" tabindex="0" data-imdel="${x.id}" aria-label="Remove ${esc(x.n)}"><i class="ti ti-x" aria-hidden="true"></i></span>`:''}</div>`}).join('')||'<div class="sub" style="padding:4px 0">Nothing here yet. Tick “Important date” or “Long-term goal” when adding a task.</div>';}
$('imp').addEventListener('click',e=>{const b=e.target.closest('[data-imdel]');if(!b)return;const m=IM.find(x=>x.id===+b.dataset.imdel);if(!m)return;snap();IM=IM.filter(x=>x!==m);render();showUndo('Removed “'+m.n+'” from important dates');});
function catPanel(a){return`<div class="acat"><label class="psl"><input type="checkbox" data-aps="${a.id}"${a.ps?' checked':''}> <span class="pdot"></span> Make persistent <span class="sub">· stays in your agenda and can go on any number of days</span></label>${(a.cats||[]).map(c=>`<div class="cat"><div class="cath"><input class="catn" data-cn="${a.id}:${c.id}" value="${esc(c.n)}" aria-label="Category name"><span class="ib cdel" role="button" tabindex="0" data-cdel="${a.id}:${c.id}" aria-label="Delete category ${esc(c.n)}"><i class="ti ti-x" aria-hidden="true"></i></span></div><input class="catd" data-cd="${a.id}:${c.id}" value="${esc(c.d||'')}" placeholder="Description" aria-label="Description for ${esc(c.n)}"><textarea class="catl" data-cl="${a.id}:${c.id}" rows="1" placeholder="List things here, one per line" aria-label="List for ${esc(c.n)}">${esc(c.t||'')}</textarea></div>`).join('')}<div class="cadd"><input data-cnew="${a.id}" placeholder="New category name" aria-label="New category name"><button data-cadd="${a.id}"><i class="ti ti-plus" aria-hidden="true"></i> Add</button></div><div class="cmsg" id="cmsg${a.id}"></div></div>`;}
function alist(){$('alist').innerHTML=AG.map(a=>{const up=a.pl.filter(p=>p>=TK).sort(),op=openC.has(a.id),nc=(a.cats||[]).length;return`<div class="awrap${!a.ps&&a.dd.length?' fd':''}" data-drop="arow" data-rid="${a.id}"><div class="ar"><span class="grp" data-drag="r" data-rid="${a.id}" aria-label="Drag to reorder" title="Drag to reorder">⠿</span><span class="ib ctog" role="button" tabindex="0" data-ctog="${a.id}" aria-expanded="${op}" aria-label="${op?'Hide':'Show'} categories for ${esc(a.n)}" title="Categories"><i class="ti ti-chevron-${op?'up':'down'}" aria-hidden="true"></i></span>${a.ps?'<span class="pdot" title="Persistent"></span>':''}<textarea class="ain" rows="1" data-ren="${a.id}" aria-label="Rename item">${esc(a.n)}</textarea>${nc?`<span class="cnt">${nc} categor${nc>1?'ies':'y'}</span>`:''}${up.slice(0,2).map(p=>`<span class="tag">${DN[di(P(p))]} ${P(p).getDate()}</span>`).join('')}<span class="ib xb" role="button" tabindex="0" data-adel="${a.id}" aria-label="Remove ${esc(a.n)}"><i class="ti ti-x" aria-hidden="true"></i></span></div>${op?catPanel(a):''}</div>`;}).join('')||'<div style="font-size:12px;color:var(--text-muted);padding:6px 0">Add your first project above.</div>';fitNames();}
const catOf=k=>{const[a,c]=k.split(':').map(Number);const ag=findA(a);return[ag,ag&&(ag.cats||[]).find(x=>x.id===c)];};
function addCat(id){const inp=document.querySelector(`[data-cnew="${id}"]`),v=inp.value.trim(),m=$('cmsg'+id);if(!v){m.textContent='Type a category name first';inp.focus();return;}const a=findA(id);(a.cats=a.cats||[]).push({id:newId(),n:v,d:'',t:'',o:a.cats.reduce((m,c,i)=>Math.max(m,c.o!=null?c.o:i),-1)+1});alist();const n=document.querySelectorAll(`[data-cl^="${id}:"]`);if(n.length)n[n.length-1].previousElementSibling.focus();}
function render(){cal();focus();imp();alist();if(window.PlannerStore)PlannerStore.changed();}
function addAG(){const v=$('anew').value.trim();if(!v)return;AG.push({id:newId(),k:Date.now(),p:AG.reduce((m,x)=>Math.max(m,x.p||0),0)+1,n:v,pl:[],dd:[],cats:[]});$('anew').value='';render();}
$('aadd').onclick=addAG;$('anew').addEventListener('keydown',e=>{if(e.key==='Enter')addAG();});
$('alist').addEventListener('change',e=>{const d=e.target.dataset;if(d.aps){const a=findA(+d.aps);snap();if(e.target.checked)a.ps=1;else delete a.ps;render();return;}if(d.ren){const a=findA(+d.ren),v=e.target.value.trim();if(!v){e.target.value=a.n;return;}a.n=v;cal();focus();if(window.PlannerStore)PlannerStore.changed();}
else if(d.cn){const[,c]=catOf(d.cn),v=e.target.value.trim();if(!v){e.target.value=c.n;return;}c.n=v;}else if(d.cd){catOf(d.cd)[1].d=e.target.value.trim();}else if(d.cl){catOf(d.cl)[1].t=e.target.value.replace(/\s+$/,'');}if(window.PlannerStore)PlannerStore.changed();});
$('alist').addEventListener('input',e=>{if(e.target.dataset.ren){e.target.value=e.target.value.replace(/\n/g,' ');fitNames();}if(e.target.dataset.cl)fitNames();if(e.target.dataset.cnew){const m=$('cmsg'+e.target.dataset.cnew);if(m)m.textContent='';}});
$('alist').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset.cnew){e.preventDefault();addCat(+e.target.dataset.cnew);}else if(e.key==='Enter'&&e.target.dataset.ren){e.preventDefault();e.target.blur();}});
$('alist').addEventListener('click',e=>{const t=e.target.closest('[data-ctog],[data-cadd],[data-cdel]');if(t){const d=t.dataset;if(d.ctog){const id=+d.ctog;openC.has(id)?openC.delete(id):openC.add(id);alist();}else if(d.cadd)addCat(+d.cadd);else{const[a,c]=catOf(d.cdel);snap();a.cats=a.cats.filter(x=>x!==c);alist();showUndo('Deleted the “'+c.n+'” category from “'+a.n+'”');}return;}
const b=e.target.closest('[data-adel]');if(!b)return;const a=findA(+b.dataset.adel);snap();AG=AG.filter(y=>y!==a);render();showUndo('Removed “'+a.n+'” from your personal agenda');});
function info(x,day,w,ix){const im='Importance '+x.i+' of 3',L=[];
if(x.c==='D'){L.push((isOver(x)?'<b class="ovt" style="font-weight:500">Overdue</b> · was due ':'Due ')+fmt(P(x.d))+(x.t?' at '+ft(x.t):''));L.push(im+' · about '+hl(x.h)+' of work');if(x.g)L.push('<span class="lg" style="vertical-align:-1px"></span> Long-term goal');if(x.im)L.push('<span class="ist">★</span> Important date');}
else if(x.c==='C'&&x.w){L.push('Repeats '+(x.w.length===7?'every day':x.w.map(i=>DN[i]).join(', ')));L.push(im+' · '+(x.u?'until '+fmt(P(x.u)):'no end date'));if(day)L.push('This one: '+fmt(P(day)));}
else if(x.c==='C'){L.push('One-day change on '+fmt(P(x.d)));L.push(im);}
else if(x.c==='M'){const f=FQ.find(f=>f[2]===x.r);L.push(f?f[1]:'Repeats');L.push(im+' · '+(x.u?'until '+fmt(P(x.u)):'no end date'));const it=ix!=null&&w!=null?I(x,w)[ix]:null,tot=w!=null?I(x,w).length:0;
if(it){const s=add(B,7*w);L.push((tot>1?`Copy ${ix+1} of ${tot} for the week of ${MO[s.getMonth()]} ${s.getDate()}`:`Week of ${MO[s.getMonth()]} ${s.getDate()}`));L.push(it.d&&it.d<TK?'Was on '+fmt(P(it.d))+' · already past. If it still needs doing, drag it to another day.':it.d?'<b style="font-weight:500;color:var(--text-primary)">Scheduled for '+fmt(P(it.d))+'</b>':'Not on a day yet. Hold and drag it onto a day.');}}
else if(x.c==='Y'){L.push('Every year on '+yDesc(x)+(day?' · this one: '+fmt(P(day)):''));if(x.u)L.push('Until '+fmt(P(x.u)));}
else if(x.c==='N'&&x.ps){L.push('<span class="pst">★</span> Persistent · stays in Need to do, and every drag onto a day places a new copy');L.push(im);}
else if(x.c==='N'){if(x.src)L.push('<span class="pst">★</span> A copy of a persistent Need to do');L.push(x.d?'<b style="font-weight:500;color:var(--text-primary)">Placed on '+fmt(P(x.d))+'</b>':'Waiting in Need to do. Hold and drag it onto a day when the chance comes up.');L.push(im);}
else{L.push(fmt(P(x.d))+(x.t?' at '+ft(x.t):''));L.push(im);if(x.im)L.push('<span class="ist">★</span> Important date');}
return L.map(l=>`<div class="pl">${l}</div>`).join('');}
const head=(c,n,extra)=>`<div style="display:flex;align-items:center;gap:8px"><span class="sw" style="background:${CL[c][0]};border:0.5px solid ${CL[c][1]};margin:0"></span><span style="font-weight:500;font-size:14px;flex:1">${esc(n)}</span><span class="ib" role="button" tabindex="0" data-p="x" aria-label="Close"><i class="ti ti-x" aria-hidden="true"></i></span></div><div style="font-size:12px;color:${CL[c][1]};background:${CL[c][0]};display:inline-block;padding:1px 7px;border-radius:4px;margin-top:6px">${CL[c][3]}${extra||''}</div>`;
function popBody(x,day,w,ix){const dn=isDone(x,day,w,ix),it=x.c==='M'&&ix!=null&&w!=null?I(x,w)[ix]:null;
return head(x.c,x.n,dn?' · Done':'')+info(x,day,w,ix)+`<div style="margin-top:8px;padding:8px 10px;background:var(--bg-neutral);border-radius:8px;white-space:pre-wrap;line-height:1.5;${x.det?'':'color:var(--text-muted)'}">${x.det?esc(x.det):'No details yet. Use Edit, then More details, to add some.'}</div>${x.conf&&x.conf.det!=null?`<div class="cf"><b style="font-weight:500"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Changed on two devices.</b> The details above are the newer version. The other version was:<div style="white-space:pre-wrap;margin-top:4px;padding:6px 8px;border-radius:6px;background:rgba(255,255,255,.55);color:inherit">${esc(x.conf.det)}</div><button data-p="cuse">Use the other version</button> <button data-p="ckeep">Keep the newer one</button></div>`:''}
<div id="pbtns" style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap"><button data-p="edit" class="pri"><i class="ti ti-edit" aria-hidden="true"></i> Edit</button>${x.c==='M'||(x.c==='N'&&!x.d)||x.c==='Y'?'':`<button data-p="done"><i class="ti ti-${dn?'arrow-back-up':'check'}" aria-hidden="true"></i> ${dn?'Not done':'Mark done'}</button>`}${it&&it.d?'<button data-p="unplace"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Back to weekly box</button>':''}${x.c==='N'&&x.d?`<button data-p="nback"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> ${x.src?'Take off this day':'Back to Need to do'}</button>`:''}<button data-p="del" class="dang"><i class="ti ti-trash" aria-hidden="true"></i> Delete</button></div><div id="pconf"></div>`;}
function apopBody(a,from){const dn=from&&a.dd.includes(from),others=a.pl.filter(p=>p!==from&&p>=TK).sort();
return head('A',a.n,dn?' · Done':'')+`<div class="pl">${a.ps?'<span class="pdot"></span> Persistent · can go on any number of days':'One-time · goes on one day; once crossed off it stays crossed off in your agenda'}</div><div class="pl">${from?'<b style="font-weight:500;color:var(--text-primary)">Scheduled for '+fmt(P(from))+'</b>':'Not on a day this week. Hold and drag it onto a day.'}</div>${others.length?`<div class="pl">${from?'Also on':'Coming up'}: ${others.slice(0,3).map(p=>fmt(P(p))).join(', ')}</div>`:''}${(a.cats||[]).length?`<div class="pl" style="margin-top:6px">${a.cats.map(c=>{const n=(c.t||'').split('\n').filter(Boolean).length;return`<div><b style="font-weight:500;color:var(--text-primary)">${esc(c.n)}</b>${n?` · ${n} item${n>1?'s':''}`:''}</div>`;}).join('')}</div>`:''}<div class="pl">Rename, reorder, remove or add categories in your Personal agenda list.</div>
<div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">${from?`<button data-p="adone"${dn?'':' class="pri"'}><i class="ti ti-${dn?'arrow-back-up':'check'}" aria-hidden="true"></i> ${dn?'Not done':'Mark done'}</button><button data-p="aoff"><i class="ti ti-calendar-minus" aria-hidden="true"></i> Take off this day</button>`:''}<button data-p="x">Close</button></div>`;}
let popEl=null;
function place(el){popEl=el;const p=$('pop');p.style.display='block';const pr=$('page').getBoundingClientRect(),r=el.getBoundingClientRect();
const z=zf(),ph=p.offsetHeight,pageH=pr.height/z,below=(r.bottom-pr.top)/z+6,above=(r.top-pr.top)/z-6-ph;
const fitsBelow=below+ph<=pageH-4&&r.bottom+ph*z+6<=window.innerHeight+Math.max(0,pr.bottom-window.innerHeight);
p.style.top=(fitsBelow||above<0?Math.min(below,Math.max(0,pageH-ph-4)):above)+'px';p.style.left=Math.max(0,Math.min((r.left-pr.left)/z,pr.width/z-p.offsetWidth-2))+'px';
document.querySelectorAll('.ch.sel').forEach(c=>c.classList.remove('sel'));if(el.classList.contains('ch'))el.classList.add('sel');}
function openPop(el){const id=+el.dataset.eid,x=find(id);if(!x)return;const w=el.dataset.w!=null&&el.dataset.w!==''?+el.dataset.w:(x.c==='M'?CW:null),day=el.dataset.day||null,ix=el.dataset.ix!=null&&el.dataset.ix!==''?+el.dataset.ix:null;
pop={id,day,w,ix};$('pop').innerHTML=popBody(x,day,w,ix);place(el);}
function openApop(el){const a=findA(+el.dataset.aid);if(!a)return;const from=el.dataset.from||null;pop={aid:a.id,from};$('pop').innerHTML=apopBody(a,from);place(el);}
function closePop(){pop=null;$('pop').style.display='none';document.querySelectorAll('.ch.sel').forEach(c=>c.classList.remove('sel'));}
$('pop').addEventListener('click',e=>{const b=e.target.closest('[data-p]');if(!b||!pop)return;const a=b.dataset.p;
if(a==='x')return closePop();
if(pop.aid){const g=findA(pop.aid),from=pop.from;
if(a==='adone'){const dn=g.dd.includes(from);snap();g.dd=dn?g.dd.filter(d=>d!==from):[...g.dd,from];g.da=g.da||{};if(dn)delete g.da[from];else g.da[from]=Date.now();closePop();render();showUndo('Marked “'+g.n+(dn?'” not done':'” done'));}
else if(a==='aoff'){snap();const i=g.pl.indexOf(from);if(i>=0)g.pl.splice(i,1);g.dd=g.dd.filter(d=>d!==from);closePop();render();showUndo('Took “'+g.n+'” off '+fmt(P(from)));}return;}
const x=find(pop.id),{day,w,ix}=pop;
if(a==='edit'){closePop();loadEdit(x.id,day,w);}
else if(a==='cuse'||a==='ckeep'){snap();if(a==='cuse')x.det=x.conf.det;delete x.conf;closePop();render();showUndo(a==='cuse'?'Switched to the other version':'Kept the newer version');}
else if(a==='unplace'){snap();I(x,w)[ix].d=null;closePop();render();showUndo('Moved “'+x.n+'” back to the weekly box');}
else if(a==='nback'&&x.src){snap();X=X.filter(y=>y!==x);closePop();render();showUndo('Took the copy of “'+x.n+'” off its day');}
else if(a==='nback'){snap();delete x.d;delete x.done;delete x.at;closePop();render();showUndo('Moved “'+x.n+'” back to Need to do');}
else if(a==='done'){const dn=isDone(x,day,w,ix);snap();dn?unDone(x,day,w,ix):markDone(x,day,w,ix);closePop();render();showUndo('Marked “'+x.n+(dn?'” not done':'” done'));}
else if(a==='del'){if(!isRep(x)){snap();X=X.filter(y=>y!==x);closePop();render();showUndo('Deleted “'+x.n+'”');return;}
$('pbtns').style.display='none';$('pconf').innerHTML=`<div class="cf"><b>Delete “${esc(x.n)}”?</b> ${count(x,day||TK,w!=null?w:CW)}<br><button data-p="one">${oneLbl(x,day,w)}</button> <button data-p="all" class="dang">This and all after</button> <button data-p="cx">Cancel</button></div>`;if(popEl)place(popEl);}
else if(a==='one'||a==='all'){snap();delRep(x,day||TK,w!=null?w:CW,a);closePop();render();showUndo('Deleted “'+x.n+'”'+(a==='one'?(x.w?' for '+fmt(P(day)):' for that week'):(x.w?' from '+fmt(P(day))+' on':' from that week on')));}
else if(a==='cx'){$('pconf').innerHTML='';$('pbtns').style.display='flex';if(popEl)place(popEl);}});
document.addEventListener('click',e=>{if(e.target.closest('#pop'))return;const c=e.target.closest('[data-eid]');if(c){e.preventDefault();openPop(c);return;}const ac=e.target.closest('.ch[data-aid]');if(ac){e.preventDefault();openApop(ac);return;}if(pop&&!e.target.closest('[data-done],[data-adone]'))closePop();});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('.abh,.ib')){e.preventDefault();e.target.click();return;}if(e.key==='Escape')closePop();if(e.key==='Enter'&&e.target.matches('.ch[data-eid]'))openPop(e.target);if(e.key==='Enter'&&e.target.matches('.ch[data-aid]'))openApop(e.target);});
const zf=()=>parseFloat($('page').style.zoom)||1;
const ZS={xs:.8,s:.9,m:1,l:1.12,xl:1.25};
function applySize(v){const p=$('page');p.style.zoom=ZS[v]||1;p.classList.toggle('zxs',v==='xs');p.classList.toggle('zbig',v==='l'||v==='xl');closePop();fitNames();}
function fitNames(){document.querySelectorAll('#alist textarea.ain,#alist textarea.catl').forEach(t=>{t.style.height='auto';t.style.height=(t.scrollHeight+t.offsetHeight-t.clientHeight)+'px';});}
function applyTheme(v){const p=$('page');p.classList.remove('light','dark');p.classList.add(v);Object.keys(PAL[v]).forEach(k=>{CL[k][0]=PAL[v][k][0];CL[k][1]=PAL[v][k][1];});drawLeg();render();}
function drawLeg(){const sw=(k,v)=>`<label class="kf"><input type="checkbox" data-k="${k}"${SH[k]?' checked':''}><span class="sw" style="background:${v[0]};border:0.5px solid ${v[1]};margin:0"></span>${v[2]}</label>`;
const nm={two:'two-week view',month:'month view',year:'year view',multi:'multi-year view'}[view];
$('leg').innerHTML=`<span class="fl" style="margin:0;align-self:center" title="Remembered separately for each view">Show in ${nm}:</span>`+(view==='multi'?'':Object.entries(CL).filter(([k])=>!(k==='N'&&!FEAT.nd)&&!(k==='A'&&!FEAT.ag)).map(([k,v])=>sw(k,v)).join(''))+`<label class="kf"><input type="checkbox" data-k="I"${SH.I?' checked':''}><span class="ist">★</span>Important dates</label><label class="kf"><input type="checkbox" data-k="G"${SH.G?' checked':''}><span class="lg"></span>Long-term goals</label>`;}
$('leg').addEventListener('change',e=>{const k=e.target.dataset.k;if(!k)return;SH[k]=e.target.checked?1:0;saveF();cal('fi');});
function showType(t){ty=t;document.querySelectorAll('.opt input').forEach(o=>o.checked=o.dataset.t===t);['1','2','3','4','5'].forEach(n=>{$('q'+n).style.display=ty===n?'grid':'none';$('o'+n).classList.toggle('on',ty===n)});$('mdbox').style.display=t?'block':'none';}
document.querySelectorAll('.opt input').forEach(cb=>cb.addEventListener('change',()=>{showType(cb.checked?cb.dataset.t:null);$('msg').textContent='';}));
$('mdc').onchange=()=>$('mdt').style.display=$('mdc').checked?'block':'none';
const isOneOff=()=>{const x=editId&&find(editId);return !!(x&&x.c==='C'&&!x.w);};
function setSeg(id,v){const p=document.querySelector(`.seg[data-id="${id}"]`);p.dataset.v=String(v);p.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.v===String(v)));if(id==='k2')k2vis();if(id==='fs')applySize(String(v));if(id==='th')applyTheme(String(v));}
function k2vis(){const c=document.querySelector('.seg[data-id="k2"]').dataset.v==='C',oo=c&&isOneOff();$('dwrap').style.display=c&&!oo?'block':'none';$('oneoff').style.display=oo?'block':'none';$('fwrap').style.display=c?'none':'block';$('uwrap').style.display=oo?'none':'block';}
document.addEventListener('click',e=>{const b=e.target.closest('.seg button');if(!b)return;const p=b.parentElement;
if(p.dataset.multi)b.classList.toggle('on');else setSeg(p.dataset.id,b.dataset.v);$('msg').textContent='';});
const fq=()=>$('fv').textContent=FQ[$('f2').value][1];$('f2').oninput=fq;
const hv=()=>$('hv').textContent=hl(HRS[$('h1').value]);$('h1').oninput=hv;
const uv=()=>{const u=UNT[$('u2').value];$('uv').textContent=u[1]?u[0]+' (until '+fmt(add(T0,u[1]))+')':'Forever';};$('u2').oninput=uv;
$('tt').onchange=()=>$('t1').disabled=!$('tt').checked;
$('txt').oninput=()=>$('msg').textContent='';
const sv=id=>document.querySelector(`.seg[data-id="${id}"]`).dataset.v;
const err=m=>{$('msg').style.color='#E24B4A';$('msg').textContent=m;};
const near=(arr,v)=>arr.reduce((bi,a,i)=>Math.abs(a-v)<Math.abs(arr[bi]-v)?i:bi,0);
function resetForm(){editId=null;$('txt').value='';showType(null);['i1','i2','i3','i4'].forEach(s=>setSeg(s,2));setSeg('k2','C');setSeg('k3','K');
$('d1').value=K(add(T0,2));$('d3').value=K(add(T0,8));$('d5').value=K(add(T0,8));$('tt').checked=false;$('t1').disabled=true;$('t1').value='17:00';$('lg1').checked=false;$('ps4').checked=false;$('ps4w').style.display='';$('im1').checked=false;$('im3').checked=false;$('h1').value=3;$('f2').value=3;$('u2').value=7;
$('mdc').checked=false;$('mdt').value='';$('mdt').style.display='none';
document.querySelectorAll('#dw button').forEach(b=>b.classList.remove('on'));fq();hv();uv();k2vis();
$('fhead').innerHTML='<i class="ti ti-plus" aria-hidden="true"></i> New entry';$('form').classList.remove('ed');
$('addb').style.display='';['saveb','delb','canb'].forEach(i=>$(i).style.display='none');$('scope').style.display='none';$('msg').textContent='';}
function loadEdit(id,day,w){const x=find(id);if(!x)return;resetForm();editId=id;editDay=day||x.d||TK;editW=w!=null?w:Math.floor(diff(P(editDay),B)/7);
$('txt').value=x.n;
if(x.c==='D'){showType('1');setSeg('i1',x.i);$('d1').value=x.d;$('tt').checked=!!x.t;$('t1').disabled=!x.t;if(x.t)$('t1').value=x.t;$('h1').value=near(HRS,x.h);$('lg1').checked=!!x.g;$('im1').checked=!!x.im;hv();}
else if(x.c==='C'||x.c==='M'){showType('2');setSeg('i2',x.i);setSeg('k2',x.c);if(x.w)document.querySelectorAll('#dw button').forEach(b=>b.classList.toggle('on',x.w.includes(+b.dataset.v)));
if(!x.w&&x.c==='C')$('oodate').textContent=fmt(P(x.d));
if(x.c==='M'){const fi=FQ.findIndex(f=>f[2]===x.r);$('f2').value=fi<0?3:fi;fq();}
$('u2').value=x.u?near(UNT.map(u=>u[1]||1e9),diff(P(x.u),T0)):7;uv();}
else if(x.c==='Y'){showType('5');$('d5').value=yOn(x,+(editDay||TK).slice(0,4));}
else if(x.c==='N'){showType('4');setSeg('i4',x.i);$('ps4').checked=!!x.ps;$('ps4w').style.display=x.src?'none':'';}
else{showType('3');setSeg('k3',x.c);$('d3').value=x.d;setSeg('i3',x.i);$('im3').checked=!!x.im;}
if(x.det){$('mdc').checked=true;$('mdt').value=x.det;$('mdt').style.display='block';}
$('fhead').innerHTML=`<i class="ti ti-edit" aria-hidden="true"></i> Editing: ${esc(x.n)}${isRep(x)||isOneOff()?` <span style="font-size:13px;color:var(--text-secondary);font-weight:400">(${x.c==='M'?'week of '+MO[add(B,7*editW).getMonth()]+' '+add(B,7*editW).getDate():fmt(P(editDay))})</span>`:''}`;
$('form').classList.add('ed');$('addb').style.display='none';['saveb','delb','canb'].forEach(i=>$(i).style.display='');
$('form').scrollIntoView({behavior:'smooth',block:'start'});}
function readForm(){const n=$('txt').value.trim();if(!n)return'Write what the entry is first';if(!ty)return'Pick one of the five types';
const det=$('mdc').checked&&$('mdt').value.trim()?$('mdt').value.trim():null;let o;
if(ty==='1'){const d=$('d1').value;if(!d)return'Pick a due date';o={c:'D',n,d,t:$('tt').checked?$('t1').value:null,i:+sv('i1'),h:HRS[$('h1').value],g:$('lg1').checked?1:0,im:$('im1').checked?1:0};}
else if(ty==='2'){const u=UNT[$('u2').value][1],uu=u?K(add(T0,u)):null;if(sv('k2')==='C'){if(isOneOff())o={c:'C',n,d:find(editId).d,i:+sv('i2'),u:null};else{const w=[...document.querySelectorAll('#dw button.on')].map(b=>+b.dataset.v);if(!w.length)return'Pick at least one day';o={c:'C',n,w,i:+sv('i2'),u:uu};}}else o={c:'M',n,i:+sv('i2'),u:uu,r:FQ[$('f2').value][2]};}
else if(ty==='4'){o={c:'N',n,i:+sv('i4')};const x=editId&&find(editId);if(x&&x.c==='N'&&x.d)o.d=x.d;if(x&&x.src)o.src=x.src;if($('ps4').checked&&!o.src){o.ps=1;delete o.d;}}
else if(ty==='5'){const d=$('d5').value;if(!d)return'Pick the date';o={c:'Y',n,md:d.slice(5)};const x=editId&&find(editId);if(x&&x.c==='Y'){if(x.rule&&d===yOn(x,+d.slice(0,4))){o.rule=x.rule;delete o.md;}if(x.skip)o.skip=x.skip;if(x.u)o.u=x.u;if(x.hol)o.hol=x.hol;}}
else{const d=$('d3').value;if(!d)return'Pick a date';o={c:sv('k3'),n,d,i:+sv('i3'),im:$('im3').checked?1:0};}
o.det=det;return o;}
function jump(d){if(!d)return;const dd=P(d);if(view==='two'){const w=Math.floor(diff(dd,B)/7);if(w<wk||w>wk+1)wk=w;}else if(view==='month'){mY=dd.getFullYear();mM=dd.getMonth();}}
const snap=()=>{undoSnap={X:JSON.parse(JSON.stringify(X)),AG:JSON.parse(JSON.stringify(AG)),IM:JSON.parse(JSON.stringify(IM))};};
function showUndo(m){$('undot').textContent=m;$('undo').style.display='flex';$('undob').style.display=undoSnap?'':'none';clearTimeout(undoT);undoT=setTimeout(()=>$('undo').style.display='none',8000);}
$('undob').onclick=()=>{if(undoSnap){X=undoSnap.X;AG=undoSnap.AG;IM=undoSnap.IM;undoSnap=null;render();}$('undo').style.display='none';};
function finish(m){resetForm();render();showUndo(m);}
function ask(html,a,b,cb){const s=$('scope');s.style.display='block';s.innerHTML=`${html}<br><button data-s="one">${a}</button> <button data-s="all"${b.startsWith('This and')?' class="dang"':''}>${b}</button> <button data-s="x">Cancel</button>`;
s.onclick=e=>{const k=e.target.closest('button');if(!k)return;s.style.display='none';if(k.dataset.s!=='x')cb(k.dataset.s);};}
function markDone(x,day,w,ix){const now=Date.now();if(x.c==='M'){if(ix!=null){const it=I(x,w)[ix];it.dn=1;it.at=now;}}else if(x.w){(x.dd=x.dd||[]).push(day);(x.da=x.da||{})[day]=now;}else{x.done=1;x.at=now;}}
function unDone(x,day,w,ix){if(x.c==='M'){if(ix!=null){const it=I(x,w)[ix];it.dn=0;delete it.at;}}else if(x.w){x.dd=(x.dd||[]).filter(d=>d!==day);if(x.da)delete x.da[day];}else{x.done=0;delete x.at;}}
const doneAt=(x,day,w,ix)=>x.c==='M'?(I(x,w)[ix]||{}).at:x.w?(x.da||{})[day]:x.at;
const DAY=864e5,fresh=t=>t&&Date.now()-t<DAY;
const ago=t=>{const m=Math.round((Date.now()-t)/6e4);return m<1?'just now':m<60?m+' min ago':Math.floor(m/60)+'h ago';};
const clears=t=>{const h=Math.ceil((t+DAY-Date.now())/36e5);return h<=1?'clears within the hour':'clears in '+h+'h';};
$('addb').onclick=()=>{const o=readForm();if(typeof o==='string')return err(o);o.id=newId();o.k=Date.now();X.push(o);jump(o.d);resetForm();render();$('msg').style.color='#639922';$('msg').textContent='Added';};
$('saveb').onclick=()=>{const o=readForm();if(typeof o==='string')return err(o);const x=find(editId);
const all=()=>{snap();const i=X.indexOf(x);X[i]={...o,id:x.id,k:x.k,dd:x.dd,da:x.da,at:x.at,I:x.I,skip:x.skip,skipW:x.skipW,done:x.done,conf:x.conf};jump(o.d);finish('Saved changes to “'+o.n+'”');};
if(x.w)ask('<b>Change which?</b>','Just '+fmt(P(editDay)),'Every time it repeats',s=>{if(s==='all')return all();snap();(x.skip=x.skip||[]).push(editDay);if(o.c==='C'){delete o.w;o.d=editDay;o.u=null;}o.id=newId();o.k=Date.now();X.push(o);finish('Changed “'+x.n+'” for '+fmt(P(editDay))+' only');});
else all();};
$('delb').onclick=()=>{const x=find(editId);
if(isRep(x))ask(`<b>Delete “${esc(x.n)}”?</b> ${count(x,editDay,editW)}`,oneLbl(x,editDay,editW),'This and all after',s=>{snap();delRep(x,editDay,editW,s);finish('Deleted “'+x.n+'”'+(s==='one'?' for one time':' from here on'));});
else{snap();X=X.filter(y=>y!==x);finish('Deleted “'+x.n+'”');}};
$('canb').onclick=resetForm;
document.addEventListener('change',e=>{const d=e.target.dataset||{};
if(d.mhide){const x=find(+d.mhide),it=I(x,CW)[+d.ix];snap();it.fh=it.d||'-';render();showUndo('Hid “'+x.n+'” from Focus now. Move it to another day and it comes back.');return;}
if(d.done){const x=find(+d.done),ix=d.ix!=null?+d.ix:null;if(e.target.checked)markDone(x,TK,CW,ix);else unDone(x,TK,CW,ix);render();}
else if(d.adone){const a=findA(+d.adone);a.dd=e.target.checked?[...a.dd,TK]:a.dd.filter(v=>v!==TK);a.da=a.da||{};if(e.target.checked)a.da[TK]=Date.now();else delete a.da[TK];render();}});
const LS={get:k=>{try{return localStorage.getItem('planner.'+k)}catch(e){return null}},set:(k,v)=>{try{localStorage.setItem('planner.'+k,v)}catch(e){}}};
document.addEventListener('click',e=>{const b=e.target.closest('.seg[data-id="fs"] button,.seg[data-id="th"] button');if(b)LS.set(b.parentElement.dataset.id,b.dataset.v);});
resetForm();
{const fs=LS.get('fs');if(fs&&ZS[fs])setSeg('fs',fs);}
setSeg('th',LS.get('th')||(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
const busy=()=>{const a=document.activeElement;return !!(a&&a.closest&&a.closest('#alist,#form,#impcard,#syncp,#calbody')&&/INPUT|TEXTAREA|SELECT/.test(a.tagName))||!!dg||!!editId||!!pop;};
setInterval(()=>{const now=new Date();if(K(now)!==TK&&!busy()&&!document.hidden)location.reload();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&K(new Date())!==TK&&!busy())location.reload();});
const HOLIDAYS=[["New Year's Day",'01-01'],['Martin Luther King Jr. Day',0,'nth:3:0:1'],["Valentine's Day",'02-14'],["Presidents' Day",0,'nth:3:0:2'],["St. Patrick's Day",'03-17'],['Easter',0,'easter'],["Mother's Day",0,'nth:2:6:5'],['Memorial Day',0,'last:0:5'],["Father's Day",0,'nth:3:6:6'],['Juneteenth','06-19'],['Independence Day','07-04'],['Labor Day',0,'nth:1:0:9'],['Columbus Day / Indigenous Peoples\' Day',0,'nth:2:0:10'],['Halloween','10-31'],['Veterans Day','11-11'],['Thanksgiving',0,'nth:4:3:11'],['Christmas Eve','12-24'],['Christmas','12-25'],["New Year's Eve",'12-31']]
 .map(([n,md,rule],i)=>{const o={id:9000000000001+i,k:1,c:'Y',n,hol:1};if(rule)o.rule=rule;else o.md=md;return o;});
window.PlannerApp={
 holidays:()=>HOLIDAYS.map(h=>({...h})),
 setFeatures(f){FEAT={ag:f.ag?1:0,nd:f.nd?1:0};const p=$('page');p.classList.toggle('noag',!FEAT.ag);p.classList.toggle('nond',!FEAT.nd);if(ty==='4'&&!FEAT.nd)resetForm();render();},
 state:()=>({X,AG,IM,YN}),
 busy,
 load(st){undoSnap=null;X=st.X;AG=st.AG;IM=st.IM;YN=st.YN||{};TRASH=st.trash||[];if(pop)closePop();render();},
 restore(r){if(r.type==='t')X.push(r.obj);else if(r.type==='a')AG.push(r.obj);else IM.push(r.obj);render();showUndo('Restored “'+r.name+'”');},
 trash:()=>TRASH,
 setTrash:t=>{TRASH=t;},
 toast:m=>{undoSnap=null;showUndo(m);}
};

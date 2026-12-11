/*
 * Design notes editor engine.
 * The same editor as the single-file version, mounted inside a Next.js page and synced with the server:
 * every change marks the file dirty; flush() diffs the model against the last synced copy and sends the
 * minimum API calls. Other people's changes are picked up by polling the file version.
 */
import { EDITOR_HTML, BODY_HTML } from './markup';

export function createEditor(root, opts) {
const { fileId, shareToken = null, user = null } = opts;
const ac = new AbortController();
const on = (t, ev, fn, o) => t.addEventListener(ev, fn, { ...(o || {}), signal: ac.signal });
root.innerHTML = EDITOR_HTML;
const extras = document.createElement('div');
extras.innerHTML = BODY_HTML;
const bodyEls = [...extras.children];
bodyEls.forEach((c) => document.body.appendChild(c));
let pollTimer = null;
/* ================= Helpers ================= */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9)+Date.now().toString(36).slice(-5);
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const short=(t,n=80)=>{t=(t||'').replace(/\s+/g,' ').trim();return t.length>n?t.slice(0,n)+'…':t};
const linkify=s=>s.replace(/(https?:\/\/[^\s<]+)/g,'<a href="$1" target="_blank" rel="noopener">$1</a>');
const DF=new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory',{year:'numeric',month:'short',day:'numeric'});
const DTF=new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory',{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const fmtDate=t=>DF.format(t), fmtDT=t=>DTF.format(t);
const TF=new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory',{hour:'numeric',minute:'2-digit'});
const MF=new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory',{month:'short',day:'numeric'});
const fmtRel=t=>{const d=new Date(t),n=new Date();if(d.toDateString()===n.toDateString())return TF.format(t);
  const y=new Date(n);y.setDate(n.getDate()-1);if(d.toDateString()===y.toDateString())return 'أمس';
  return d.getFullYear()===n.getFullYear()?MF.format(t):DF.format(t)};
const plural=(n,one,two,few,many)=>n===0?`لا ${many}`:n===1?one:n===2?two:(n>=3&&n<=10)?`${n} ${few}`:`${n} ${many}`;
const pagesTxt=n=>plural(n,'صفحة واحدة','صفحتان','صفحات','صفحة');
const notesTxt=n=>plural(n,'ملاحظة واحدة','ملاحظتان','ملاحظات','ملاحظة');

const TYPES=[['dev','تطوير'],['bug','مشكلة تقنية'],['design','تعديل تصميم'],['content','محتوى ونصوص'],['question','استفسار']];
const STATUSES=[['open','مفتوحة'],['progress','قيد التنفيذ'],['done','منجزة']];
const SCOLOR={open:'#e8590c',progress:'#2563eb',done:'#15a34a'};
const ROLES={designer:'المصمم',developer:'المطور'};
const typeLabel=k=>(TYPES.find(t=>t[0]===k)||TYPES[0])[1];
const statusLabel=k=>(STATUSES.find(t=>t[0]===k)||STATUSES[0])[1];
const SUMMARY='__summary__';

const I={
 back:'<path d="M5 12h14M13 6l6 6-6 6"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 minus:'<path d="M5 12h14"/>',
 trash:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
 x:'<path d="M18 6 6 18M6 6l12 12"/>',
 image:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
 link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
 table:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
 download:'<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
 upload:'<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
 file:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
 share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
 note:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v6M9 10h6"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
 eyeoff:'<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6C3.9 8.4 2 12 2 12s4 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/>',
 swap:'<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
 fit:'<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
 chev:'<path d="m6 9 6 6 6-6"/>',
 edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
 folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
 sidebar:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
 keyboard:'<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
 check:'<path d="M20 6 9 17l-5-5"/>',
 okc:'<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16 9.5"/>',
 dots:'<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
 send:'<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
 msg:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
 code:'<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
 cursor:'<path d="M5 3l6.5 17 2.4-7.1L21 10.5z"/>',
 pen:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
 hl:'<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>',
 arrow:'<path d="M5 19 19 5M10 5h9v9"/>',
 rect:'<rect x="4" y="5" width="16" height="14" rx="1.5"/>',
 ellipse:'<ellipse cx="12" cy="12" rx="9" ry="7"/>',
 text:'<path d="M5 7V5h14v2M12 5v14M9 19h6"/>',
 eraser:'<path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L13 19"/><path d="M22 21H7M5.5 11.5l7 7"/>',
 undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
 redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
 broom:'<path d="M3 21h18M6 17l3-9 6 0 3 9M9 8V3h6v5"/>',
 target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
 pin:'<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
 paste:'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/>'
};
const ic=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[n]}</svg>`;
const fillIcons=(r=document)=>$$('[data-ic]',r).forEach(e=>{e.outerHTML=ic(e.dataset.ic)});

function toast(msg,ms=2600){const t=$('#toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.add('hidden'),ms)}
function lightbox(src){const l=$('#lightbox');l.querySelector('img').src=src;l.classList.remove('hidden')}
$('#lightbox').onclick=()=>$('#lightbox').classList.add('hidden');
async function toDataURL(url){const b=await (await fetch(url)).blob();return await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(b)})}

function dialog({title,text='',input=false,value='',ok='حفظ',danger=false}){
  return new Promise(res=>{
    const o=document.createElement('div');o.className='overlay';o.id='modal';
    o.innerHTML=`<div class="modal"><h3>${esc(title)}</h3>${text?`<p>${esc(text)}</p>`:''}${input?`<input value="${esc(value)}">`:''}<div class="acts"><button class="btn ${danger?'danger':'primary'}" data-ok>${esc(ok)}</button><button class="btn" data-no>إلغاء</button></div></div>`;
    document.body.appendChild(o);
    const inp=o.querySelector('input');
    const done=v=>{o.remove();res(v)};
    o.querySelector('[data-ok]').onclick=()=>done(input?(inp.value.trim()||null):true);
    o.querySelector('[data-no]').onclick=()=>done(input?null:false);
    o.onclick=e=>{if(e.target===o)done(input?null:false)};
    o.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();o.querySelector('[data-ok]').click()}if(e.key==='Escape'){e.stopPropagation();done(input?null:false)}});
    setTimeout(()=>{if(inp){inp.focus();inp.select()}else o.querySelector('[data-ok]').focus()},20);
  });
}
function download(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1500)}
const safeName=s=>(s||'ملف').replace(/[\\/:*?"<>|]+/g,'-').trim();

function pickFile(cb){const p=$('#filePick');p.value='';p.onchange=()=>{if(p.files[0])cb(p.files[0])};p.click()}
function loadImg(src){return new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=src})}
async function readImage(file,maxW=2560){
  const url=URL.createObjectURL(file);
  try{
    const img=await loadImg(url);
    let w=img.naturalWidth,h=img.naturalHeight;
    if(w>maxW){h=Math.round(h*maxW/w);w=maxW}
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(img,0,0,w,h);
    let src=c.toDataURL('image/png');
    if(src.length>2600000)src=c.toDataURL('image/jpeg',.9);
    return {src,w,h};
  }finally{URL.revokeObjectURL(url)}
}
/* ================= State ================= */
const prefs=(()=>{try{return JSON.parse(localStorage.getItem('dn-prefs')||'{}')}catch(e){return{}}})();
const S={file:null,base:null,version:0,level:'view',needReload:false,pageId:null,lastPage:null,noteId:null,adding:false,placing:null,zoom:1,hideDone:false,filter:{status:'all',type:'all'},
  role:user?user.role:(prefs.guestRole||'developer'),name:user?user.name:(prefs.guestName||''),dragId:null,
  tool:'select',color:prefs.color||'#ef4444',size:prefs.size??1,selShape:null,hideDraw:false,textEdit:null,side:prefs.side!==false};
function savePrefs(){try{localStorage.setItem('dn-prefs',JSON.stringify({...prefs,guestRole:user?prefs.guestRole:S.role,guestName:user?prefs.guestName:S.name,color:S.color,size:S.size,side:S.side}))}catch(e){}}
const LV={view:0,comment:1,edit:2};
const can=l=>LV[S.level]>=LV[l];
function setSaved(st){const e=$('#saved');if(!e)return;e.className='saved'+(st==='busy'?' busy':st==='err'?' err':'');
  e.innerHTML=st==='busy'?ic('swap'):st==='err'?ic('x'):ic('okc');
  e.title=st==='busy'?'جارٍ الحفظ…':st==='err'?'تعذّر الحفظ، ستُعاد المحاولة':'كل التغييرات محفوظة على الخادم'}
const COLORS=[['#ef4444','أحمر'],['#f59e0b','برتقالي'],['#facc15','أصفر'],['#22c55e','أخضر'],['#3b82f6','أزرق'],['#a855f7','بنفسجي'],['#111827','أسود']];
const PEN=[2,4,8],HLW=[12,20,32],TXT=[14,20,30];
const U={undo:[],redo:[]};

const page=()=>S.file&&S.file.pages.find(p=>p.id===S.pageId);
function findNote(id){if(!S.file||!id)return{};for(const p of S.file.pages){const n=p.notes.find(x=>x.id===id);if(n)return{p,n}}return{}}
const note=(id=S.noteId)=>findNote(id).n;
const allNotes=f=>f.pages.flatMap(p=>p.notes);

/* ================= Server sync ================= */
const imgUrl=id=>id?`/api/images/${id}${shareToken?`?t=${encodeURIComponent(shareToken)}`:''}`:null;
async function api(method,url,body,isForm){
  const h={};
  if(shareToken){h['x-share-token']=shareToken;h['x-guest-name']=encodeURIComponent(S.name||'');h['x-guest-role']=S.role}
  if(body!==undefined&&!isForm)h['content-type']='application/json';
  const r=await fetch(url,{method,headers:h,body:isForm?body:body!==undefined?JSON.stringify(body):undefined,credentials:'same-origin'});
  const j=await r.json().catch(()=>({}));
  if(!r.ok){const e=new Error(j.error||'تعذّر الاتصال بالخادم');e.status=r.status;throw e}
  if(typeof j.version==='number'){if(j.version!==S.version+1)S.needReload=true;S.version=Math.max(S.version,j.version)}
  return j;
}
async function uploadImage(d){
  const blob=await (await fetch(d.src)).blob();
  const fd=new FormData();fd.append('image',blob,'image');fd.append('w',String(d.w));fd.append('h',String(d.h));
  const j=await api('POST',`/api/files/${fileId}/images`,fd,true);
  return j.id;
}
function hydrate(f){f.pages.forEach(p=>{p.image=imgUrl(p.imageId);p.drawings=p.drawings||[];p.notes.forEach(n=>{n.links=n.links||[];n.images=n.images||[];n.replies=n.replies||[]})});return f}
/** Plain comparable copy of everything that is persisted. */
function norm(f){return{name:f.name,order:f.pages.map(p=>p.id).join(','),pages:Object.fromEntries(f.pages.map(p=>[p.id,{name:p.name,imageId:p.imageId||null,w:p.w,h:p.h,drawings:JSON.stringify(p.drawings||[])}])),
  notes:Object.fromEntries(f.pages.flatMap(p=>p.notes.map(n=>[n.id,{pageId:p.id,x:n.x??null,y:n.y??null,type:n.type,status:n.status,text:n.text,links:JSON.stringify(n.links),images:JSON.stringify(n.images)}]))),
  replies:Object.fromEntries(f.pages.flatMap(p=>p.notes.flatMap(n=>n.replies.map(r=>[r.id,n.id]))))}}
function pendingChanges(){return !!(S.file&&S.base&&JSON.stringify(norm(S.file))!==JSON.stringify(S.base))}
let dirtyT=null,flushing=false;
function save(){if(!S.file)return;setSaved('busy');clearTimeout(dirtyT);dirtyT=setTimeout(flush,450)}
async function flush(){
  clearTimeout(dirtyT);dirtyT=null;if(!S.file||!S.base)return;
  if(flushing){dirtyT=setTimeout(flush,300);return}
  flushing=true;
  const cur=norm(S.file),b=S.base;
  try{
    if(cur.name!==b.name)await api('PATCH',`/api/files/${fileId}`,{name:cur.name});
    for(const id of Object.keys(cur.pages))if(!b.pages[id])await api('POST',`/api/files/${fileId}/pages`,{id,name:cur.pages[id].name});
    for(const [id,n] of Object.entries(cur.notes)){
      if(b.notes[id])continue;
      const m=note(id);
      const j=await api('POST',`/api/pages/${n.pageId}/notes`,{id,x:n.x,y:n.y,type:n.type,status:n.status,text:n.text,links:JSON.parse(n.links),images:JSON.parse(n.images)});
      if(m&&m.seq!==j.seq){m.seq=j.seq;renderMarkers();if(S.noteId===id)renderPop();if(S.pageId===SUMMARY)renderSummaryKeepFocus()}
      if(m){m.created=j.created;m.author=j.author}
    }
    for(const [id,n] of Object.entries(cur.notes)){
      const o=b.notes[id];if(!o)continue;
      const d={};for(const k of ['pageId','x','y','type','status','text','links','images'])if(n[k]!==o[k])d[k]=(k==='links'||k==='images')?JSON.parse(n[k]):n[k];
      if(Object.keys(d).length)await api('PATCH',`/api/notes/${id}`,d);
    }
    for(const id of Object.keys(b.notes))if(!cur.notes[id]&&cur.pages[b.notes[id].pageId]!==undefined)await api('DELETE',`/api/notes/${id}`).catch(e=>{if(e.status!==404)throw e});
    for(const [rid,nid] of Object.entries(cur.replies)){
      if(b.replies[rid])continue;
      const r=note(nid)?.replies.find(x=>x.id===rid);if(!r)continue;
      const j=await api('POST',`/api/notes/${nid}/replies`,{id:rid,text:r.text});r.created=j.created;
    }
    for(const rid of Object.keys(b.replies))if(!cur.replies[rid]&&cur.notes[b.replies[rid]])await api('DELETE',`/api/replies/${rid}`).catch(e=>{if(e.status!==404)throw e});
    for(const [id,p] of Object.entries(cur.pages)){
      const o=b.pages[id]||{name:null,imageId:null,w:0,h:0,drawings:'[]'};const d={};
      if(p.name!==o.name&&b.pages[id])d.name=p.name;
      if(p.imageId!==o.imageId){d.imageId=p.imageId;d.w=p.w;d.h=p.h}
      if(p.drawings!==o.drawings)d.drawings=JSON.parse(p.drawings);
      if(Object.keys(d).length)await api('PATCH',`/api/pages/${id}`,d);
    }
    if(cur.order!==b.order)await api('PUT',`/api/files/${fileId}/pages`,{ids:cur.order.split(',')});
    for(const id of Object.keys(b.pages))if(!cur.pages[id])await api('DELETE',`/api/pages/${id}`).catch(e=>{if(e.status!==404)throw e});
    S.base=cur;setSaved('ok');
  }catch(e){
    setSaved('err');toast(e.message||'تعذّر الحفظ',4500);
    flushing=false;await reload(true);return;
  }
  flushing=false;
  if(pendingChanges())save();
  else if(S.needReload){S.needReload=false;maybeReload()}
}
const busyEditing=()=>{const a=document.activeElement;return !!(S.textEdit||S.dragId||(a&&root.contains(a)&&/INPUT|TEXTAREA/.test(a.tagName)&&a.value!==undefined&&(a.closest('.popover')||a.closest('#sumBody')||a.id==='pageTitle'||a.id==='fileName')))};
async function maybeReload(){if(flushing||dirtyT||busyEditing()||$('#modal')){S.needReload=true;return}await reload()}
async function reload(force){
  try{
    const j=await api('GET',`/api/files/${fileId}`);
    const sc=$('#scroll')||$('.summary-scroll'),st=sc?[sc.scrollTop,sc.scrollLeft]:null;
    S.level=j.level;S.file=hydrate(j.file);S.base=norm(S.file);S.version=j.file.version;S.needReload=false;
    if(S.pageId!==SUMMARY&&!S.file.pages.some(p=>p.id===S.pageId))S.pageId=S.file.pages[0]?.id;
    if(S.noteId&&!note())S.noteId=null;
    applyAccess();$('#fileName').value=S.file.name;$('#fileName').size=Math.max(4,S.file.name.length+1);
    renderSidebar();renderMain();
    const sc2=$('#scroll')||$('.summary-scroll');if(sc2&&st){sc2.scrollTop=st[0];sc2.scrollLeft=st[1]}
    if(!force)setSaved('ok');
  }catch(e){if(force)toast('تعذّر الاتصال بالخادم')}
}
async function poll(){
  if(document.hidden||!S.file)return;
  try{
    const h={};if(shareToken)h['x-share-token']=shareToken;
    const r=await fetch(`/api/files/${fileId}/version`,{headers:h});if(!r.ok)return;
    const {version}=await r.json();
    if(version>S.version||S.needReload)maybeReload();
  }catch(e){}
}
function renderSummaryKeepFocus(){if(!busyEditing())renderSummary()}
/* ================= Editor ================= */
async function init(){
  try{
    const j=await api('GET',`/api/files/${fileId}`);
    S.level=j.level;S.file=hydrate(j.file);S.base=norm(S.file);S.version=j.file.version;
  }catch(err){$('#main').innerHTML=`<div class="loading">${esc(err.message)}</div>`;return}
  S.pageId=S.file.pages[0]?.id;S.lastPage=S.pageId;
  $('#fileName').value=S.file.name;$('#fileName').size=Math.max(4,S.file.name.length+1);document.title=S.file.name;
  setSaved('ok');$('.layout').classList.toggle('collapsed',!S.side);
  applyAccess();renderRole();renderSidebar();renderMain();
  pollTimer=setInterval(poll,4000);
  if(shareToken&&!S.name)askGuestName();
}
const LEVEL_TXT={view:'عرض فقط',comment:'تعليق وردود',edit:'تعديل'};
function applyAccess(){
  root.classList.toggle('ro',!can('edit'));root.classList.toggle('no-comment',!can('comment'));
  $('#fileName').readOnly=!can('edit');
  $('#backBtn').classList.toggle('hidden',!user);
  $('#shareBtn').classList.toggle('hidden',!user);
  const lc=$('#levelChip');lc.classList.toggle('hidden',!!user);lc.textContent=LEVEL_TXT[S.level]||'';
  if(!can('edit')&&S.tool!=='select'){S.tool='select';S.adding=false}
}
async function askGuestName(){
  const v=await dialog({title:'مرحباً بك',text:'اكتب اسمك ليظهر مع ردودك وملاحظاتك في هذا الملف.',input:true,value:'',ok:'متابعة'});
  if(v){S.name=v;savePrefs();renderRole()}
}
async function showShare(){
  if($('#modal'))return;
  let sh=S.file.share||{mode:'off',token:null};
  const o=document.createElement('div');o.className='overlay';o.id='modal';document.body.appendChild(o);
  const link=()=>sh.token?`${location.origin}/s/${sh.token}`:'';
  const draw=()=>{o.innerHTML=`<div class="modal share-modal"><h3>مشاركة «${esc(S.file.name)}»</h3>
    <p>أعضاء الفريق يرون كل الملفات تلقائياً. للمشاركة مع شخص بلا حساب، فعّل الرابط واختر صلاحيته.</p>
    <div class="seg share-seg">${[['off','إيقاف'],['view','عرض فقط'],['comment','تعليق وردود'],['edit','تعديل']].map(([k,l])=>`<button data-m="${k}" class="${sh.mode===k?'on':''}">${l}</button>`).join('')}</div>
    ${sh.mode!=='off'?`<div class="share-link"><input readonly value="${esc(link())}"><button class="btn sm primary" data-copy>${ic('link')}نسخ</button></div>
    <button class="link-btn" data-rotate>إنشاء رابط جديد (يُبطل الرابط الحالي)</button>`:''}
    <div class="acts"><button class="btn" data-close>تم</button></div></div>`};
  draw();
  const set=async body=>{try{const j=await api('PATCH',`/api/files/${fileId}/share`,body);sh=j.share;S.file.share=sh;draw()}catch(err){toast(err.message)}};
  o.onclick=async ev=>{
    if(ev.target===o||ev.target.closest('[data-close]'))return o.remove();
    const m=ev.target.closest('[data-m]');if(m)return set({mode:m.dataset.m});
    if(ev.target.closest('[data-copy]')){try{await navigator.clipboard.writeText(link());toast('تم نسخ الرابط')}catch(err){o.querySelector('.share-link input').select()}}
    if(ev.target.closest('[data-rotate]'))set({rotate:true});
  };
  o.addEventListener('keydown',ev=>{if(ev.key==='Escape')o.remove()});
}
$('#sideBtn').onclick=()=>{S.side=!S.side;savePrefs();$('.layout').classList.toggle('collapsed',!S.side);setTimeout(applyZoom,200)};
$('#helpBtn').onclick=showHelp;
$('#shareBtn').onclick=showShare;
$('#meBtn').onclick=e=>{e.stopPropagation();const m=$('#meMenu');const was=m.classList.contains('hidden');closeMenus();m.classList.toggle('hidden',!was)};
$('#meMenu').onclick=e=>e.stopPropagation();
function closeMenus(){$$('.dd-menu,.style-pop,.dock-menu').forEach(m=>m.classList.add('hidden'))}
function showHelp(){
  if($('#modal'))return;
  const K=[['V','تحديد ونقل'],['N','إضافة ملاحظة'],['P','قلم'],['H','قلم تظليل'],['A','سهم'],['R','مستطيل'],['O','دائرة'],['T','نص'],['E','ممحاة'],['Ctrl+V','لصق صورة كصفحة'],['Ctrl+Z','تراجع'],['Ctrl+Shift+Z','إعادة'],['Delete','حذف الرسم المحدد'],['Esc','إلغاء / إغلاق'],['Shift','خطوط وأشكال متساوية'],['Ctrl+عجلة','تكبير وتصغير'],['دبل كليك','ملاحظة سريعة على الصورة'],['Enter','إرسال الرد']];
  const o=document.createElement('div');o.className='overlay';o.id='modal';
  o.innerHTML=`<div class="modal help"><h3>اختصارات لوحة المفاتيح</h3><div class="grid2">${K.map(([k,l])=>`<div class="k"><span>${l}</span><kbd>${k}</kbd></div>`).join('')}</div><div class="acts"><button class="btn primary">تم</button></div></div>`;
  document.body.appendChild(o);const close=()=>o.remove();
  o.onclick=e=>{if(e.target===o||e.target.closest('.btn'))close()};
  o.addEventListener('keydown',e=>{if(e.key==='Escape')close()});o.tabIndex=-1;o.focus();
}
$('#fileName').oninput=e=>{if(!can('edit'))return;e.target.size=Math.max(4,e.target.value.length+1);S.file.name=e.target.value||'بدون اسم';document.title=S.file.name;save()};
function renderRole(){
  $$('#roleSeg button').forEach(b=>b.classList.toggle('on',b.dataset.role===S.role));$('#nameIn').value=S.name;
  const a=$('#meBtn');a.classList.toggle('dev',S.role==='developer');
  a.innerHTML=S.name?esc(S.name.trim()[0]):ic(S.role==='developer'?'code':'user');
  a.title=`أنت: ${ROLES[S.role]}${S.name?' ('+S.name+')':''} — اضغط للتغيير`;
  $('#meLabel').textContent=user?(user.email||'حسابي'):'أنت (ضيف)';
  $('#meExtra').innerHTML=user?`<hr><a class="mm-link" href="/">${ic('folder')}كل الملفات</a><button class="mm-link" id="logoutBtn">${ic('back')}تسجيل الخروج</button>`:'';
  const lo=$('#logoutBtn');if(lo)lo.onclick=async()=>{await fetch('/api/auth/logout',{method:'POST'});location.href='/login'};
}
let meT;
function saveMe(){if(!user){savePrefs();return}clearTimeout(meT);meT=setTimeout(()=>fetch('/api/auth/me',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({name:S.name||user.name,role:S.role})}).catch(()=>{}),500)}
$('#roleSeg').onclick=e=>{const b=e.target.closest('button');if(!b)return;S.role=b.dataset.role;saveMe();renderRole()};
$('#nameIn').oninput=e=>{S.name=e.target.value.trim();saveMe();
  const a=$('#meBtn');a.innerHTML=S.name?esc(S.name.trim()[0]):ic(S.role==='developer'?'code':'user')};

$('#exportBtn').onclick=e=>{e.stopPropagation();const m=$('#exportMenu');const was=m.classList.contains('hidden');closeMenus();m.classList.toggle('hidden',!was)};
on(document,'click',closeMenus);
$('#exportMenu').onclick=e=>{const b=e.target.closest('[data-x]');if(!b)return;const x=b.dataset.x;$('#exportMenu').classList.add('hidden');closePopover();
  if(x==='pdf')exportPDF();else if(x==='word')exportWord();else exportJSON()};

/* ---- Sidebar ---- */
function renderSidebar(){
  const f=S.file;
  $('#pageList').innerHTML=f.pages.map(p=>{
    const open=p.notes.filter(n=>n.status!=='done').length;
    return `<div class="page-item ${p.id===S.pageId?'active':''}" data-id="${p.id}" draggable="${can('edit')}">
      <div class="pthumb" style="${p.image?`background-image:url('${p.image}')`:''}"></div>
      <div class="pname">${esc(p.name)}</div>
      ${p.notes.length?`<span class="count ${open?'has-open':''}" title="${open?open+' مفتوحة':'كل الملاحظات منجزة'}">${open||'✓'}</span>`:''}
    </div>`}).join('');
  const total=allNotes(f).length;
  $('#sumItem').innerHTML=`<div class="page-item ${S.pageId===SUMMARY?'active':''}" data-id="${SUMMARY}">
    <div class="sum-ic">${ic('table')}</div><div class="pname">جدول الملاحظات</div>${total?`<span class="count" style="background:#ecece9;color:var(--muted)">${total}</span>`:''}</div>`;
}
function goPage(id){if(id===S.pageId)return;closePopover();setAdding(false);S.pageId=id;if(id!==SUMMARY)S.lastPage=id;S.zoom=1;renderSidebar();renderMain()}
$('#pageList').addEventListener('click',e=>{const it=e.target.closest('.page-item');if(it)goPage(it.dataset.id)});
$('#sumItem').addEventListener('click',()=>goPage(SUMMARY));
$('#addPageBtn').onclick=()=>{if(!can('edit'))return;closePopover();newPage();renderSidebar();renderMain();save()};
function newPage(){
  const p={id:uid(),name:'صفحة '+(S.file.pages.length+1),image:null,imageId:null,w:0,h:0,notes:[],drawings:[]};
  S.file.pages.push(p);S.pageId=p.id;S.zoom=1;return p;
}
// drag to reorder pages
const pl=$('#pageList');
pl.addEventListener('dragstart',e=>{const it=e.target.closest('.page-item');if(!it)return;S.dragId=it.dataset.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',it.dataset.id)});
pl.addEventListener('dragover',e=>{if(!S.dragId)return;e.preventDefault();$$('.page-item.drop',pl).forEach(x=>x.classList.remove('drop'));e.target.closest('.page-item')?.classList.add('drop')});
pl.addEventListener('dragleave',e=>e.target.closest?.('.page-item')?.classList.remove('drop'));
pl.addEventListener('drop',e=>{
  if(!S.dragId)return;e.preventDefault();
  const tgt=e.target.closest('.page-item');const from=S.file.pages.findIndex(p=>p.id===S.dragId);
  if(tgt&&from>-1&&tgt.dataset.id!==S.dragId){const [m]=S.file.pages.splice(from,1);const to=S.file.pages.findIndex(p=>p.id===tgt.dataset.id);S.file.pages.splice(to,0,m);save()}
  S.dragId=null;renderSidebar();
});
pl.addEventListener('dragend',()=>{S.dragId=null;renderSidebar()});

/* ---- Main page view ---- */
function renderMain(){
  if(S.textEdit)finishText();
  S.selShape=null;
  if(S.pageId===SUMMARY)return renderSummary();
  const p=page();if(!p){S.pageId=S.file.pages[0].id;return renderMain()}
  const open=p.notes.filter(n=>n.status!=='done').length,done=p.notes.length-open;
  const unloc=p.notes.filter(n=>n.x==null).sort((a,b)=>a.seq-b.seq);
  $('#main').innerHTML=`
  <div class="toolbar">
    <input class="page-title" id="pageTitle" value="${esc(p.name)}" spellcheck="false" title="اسم الصفحة" ${can('edit')?'':'readonly'}>
    <span class="spacer"></span>
    ${unloc.length?`<div class="dd"><button class="icon-btn badge-btn" id="unlocBtn" title="ملاحظات بدون موقع على الصورة (${unloc.length})">${ic('pin')}<b>${unloc.length}</b></button>
      <div class="dd-menu hidden" id="unlocMenu">${unloc.map(n=>`<button data-id="${n.id}"><b>#${n.seq}</b><span>${esc(short(n.text,40))||'بدون نص'}</span></button>`).join('')}</div></div>`:''}
    ${p.image&&done?`<button class="icon-btn ${S.hideDone?'on':''}" id="hideDoneBtn" title="${S.hideDone?'إظهار':'إخفاء'} الملاحظات المنجزة (${done})">${ic(S.hideDone?'eyeoff':'eye')}</button>`:''}
    <div class="dd ${can('edit')?'':'hidden'}"><button class="icon-btn" id="pageMore" title="خيارات الصفحة">${ic('dots')}</button>
      <div class="dd-menu hidden" id="pageMenu">
        ${p.image?`<button data-m="replace">${ic('swap')}استبدال الصورة</button>`:''}
        <button data-m="delete" class="danger">${ic('trash')}حذف الصفحة</button>
      </div></div>
  </div>
  <div class="hint ${S.adding?'':'hidden'}" id="hint">انقر على الموضع المطلوب في الصورة · Esc للإلغاء</div>
  <div class="canvas-scroll" id="scroll">
    ${p.image?`<div class="stage ${S.adding?'adding':''}" id="stage" data-tool="${S.tool}"><img id="pimg" src="${p.image}" draggable="false" alt=""><svg id="draw" viewBox="0 0 ${p.w} ${p.h}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"></svg><div id="markers"></div><div id="pop" class="popover hidden"></div></div>`
    :!can('edit')?`<div class="dropzone"><h3>لا توجد صورة لهذه الصفحة بعد</h3></div>`:`<div class="dropzone" id="drop"><div class="big">${ic('paste')}</div><h3>ألصق صورة الواجهة هنا</h3><p>اضغط <b>Ctrl + V</b> (أو ⌘ + V) لِلصق لقطة الشاشة مباشرة،<br>أو اسحب ملف الصورة وأفلته هنا.</p><button class="btn" id="chooseImg">${ic('image')}اختيار صورة من الجهاز</button></div>`}
  </div>${p.image?`<div class="zoom zoom-float"><button id="zOut" title="تصغير (Ctrl+عجلة)">${ic('minus')}</button><span id="zoomVal" title="ملاءمة العرض">100%</span><button id="zIn" title="تكبير">${ic('plus')}</button></div>`+(can('edit')?dockHTML():''):''}`;
  $('#pageTitle').oninput=e=>{if(!can('edit'))return;p.name=e.target.value||'بدون اسم';renderSidebar();save()};
  $('#pageMore').onclick=e=>{e.stopPropagation();const m=$('#pageMenu'),was=m.classList.contains('hidden');closeMenus();m.classList.toggle('hidden',!was)};
  $('#pageMenu').onclick=e=>{const b=e.target.closest('[data-m]');if(!b)return;closeMenus();if(b.dataset.m==='delete')deletePage();else replaceImage()};
  if($('#unlocBtn')){
    $('#unlocBtn').onclick=e=>{e.stopPropagation();const m=$('#unlocMenu'),was=m.classList.contains('hidden');closeMenus();m.classList.toggle('hidden',!was)};
    $('#unlocMenu').onclick=e=>{const b=e.target.closest('[data-id]');if(!b)return;$('#unlocMenu').classList.add('hidden');
      if(p.image)openNote(b.dataset.id);else{toast('ألصق صورة الصفحة أولاً لتحديد مواقع الملاحظات');goPage(SUMMARY)}};
  }
  const sc=$('#scroll');
  sc.addEventListener('dragover',e=>{if(S.dragId)return;e.preventDefault();$('#drop')?.classList.add('over')});
  sc.addEventListener('dragleave',e=>{if(e.target===sc||e.target.id==='drop')$('#drop')?.classList.remove('over')});
  sc.addEventListener('drop',async e=>{if(S.dragId)return;e.preventDefault();if(!can('edit'))return;$('#drop')?.classList.remove('over');const f=[...e.dataTransfer.files].find(x=>x.type.startsWith('image/'));if(f)placeImage(await readImage(f))});
  if(!p.image){if($('#chooseImg'))$('#chooseImg').onclick=()=>pickFile(async f=>placeImage(await readImage(f)));return}
  if($('#hideDoneBtn'))$('#hideDoneBtn').onclick=()=>{S.hideDone=!S.hideDone;renderMain();if(S.noteId)renderPop()};
  $('#zIn').onclick=()=>{S.zoom=clamp(S.zoom*1.25,.25,4);applyZoom()};
  $('#zOut').onclick=()=>{S.zoom=clamp(S.zoom/1.25,.25,4);applyZoom()};
  $('#zoomVal').onclick=()=>{S.zoom=1;applyZoom()};
  sc.addEventListener('wheel',e=>{if(!(e.ctrlKey||e.metaKey))return;e.preventDefault();S.zoom=clamp(S.zoom*(e.deltaY<0?1.1:1/1.1),.25,4);applyZoom()},{passive:false});
  p.drawings=p.drawings||[];
  bindStage();bindDraw();if(can('edit'))bindDock();applyZoom();renderMarkers();renderDraw();refreshTool();
  if(S.noteId&&findNote(S.noteId).p===p)renderPop();
}
async function replaceImage(){
  const p=page();
  if((p.notes.length||(p.drawings||[]).length)&&!(await dialog({title:'استبدال الصورة؟',text:'ستبقى الملاحظات والرسوم في مواضعها النسبية على الصورة الجديدة، ويمكنك سحبها لتعديل أماكنها.',ok:'اختيار صورة'})))return;
  pickFile(async f=>{const d=await readImage(f);let id;try{toast('جارٍ رفع الصورة…');id=await uploadImage(d)}catch(err){return toast(err.message)}
    const kx=d.w/(p.w||d.w),ky=d.h/(p.h||d.h);
    (p.drawings||[]).forEach(s=>{if(s.pts)s.pts=s.pts.map(([x,y])=>[x*kx,y*ky]);if('x1'in s){s.x1*=kx;s.x2*=kx;s.y1*=ky;s.y2*=ky}if(s.tool==='text'){s.x*=kx;s.y*=ky;s.size*=kx}if(s.w)s.w*=kx});
    p.imageId=id;p.image=imgUrl(id);p.w=d.w;p.h=d.h;renderSidebar();renderMain();save()});
}
async function placeImage(d){
  if(!can('edit'))return;
  let id;try{toast('جارٍ رفع الصورة…',1500);id=await uploadImage(d)}catch(err){return toast(err.message)}
  const p=page();
  if(S.pageId===SUMMARY||(p&&p.image)){closePopover();const np=newPage();np.imageId=id;np.image=imgUrl(id);np.w=d.w;np.h=d.h;toast('أُضيفت الصورة كصفحة جديدة')}
  else{p.imageId=id;p.image=imgUrl(id);p.w=d.w;p.h=d.h}
  S.zoom=1;renderSidebar();renderMain();save();
}
async function deletePage(){
  const p=page();
  if(!(await dialog({title:'حذف الصفحة؟',text:p.notes.length?`ستُحذف «${p.name}» مع ${notesTxt(p.notes.length)}.`:`ستُحذف «${p.name}».`,ok:'حذف',danger:true})))return;
  S.noteId=null;const i=S.file.pages.indexOf(p);S.file.pages.splice(i,1);
  if(!S.file.pages.length)S.file.pages.push({id:uid(),name:'صفحة 1',image:null,imageId:null,w:0,h:0,notes:[],drawings:[]});
  S.pageId=S.file.pages[Math.max(0,i-1)].id;renderSidebar();renderMain();save();
}
function setAdding(v,placeId=null){
  if(v&&S.noteId){const keep=S.noteId;S.noteId=null;$('#pop')?.classList.add('hidden');if(keep!==placeId)cleanupEmpty(keep);renderMarkers()}
  S.adding=v;S.placing=v?placeId:null;
  S.tool=v?'note':(S.tool==='note'?'select':S.tool);refreshTool();
  $('#stage')?.classList.toggle('adding',v);
  const h=$('#hint');if(h){h.classList.toggle('hidden',!v);
    h.textContent=placeId?`انقر على الصورة لتحديد موقع الملاحظة #${note(placeId)?.seq} · Esc للإلغاء`:'انقر على الموضع المطلوب في الصورة · Esc للإلغاء'}
  const b=$('#addNoteBtn');if(b){b.classList.toggle('active',v&&!placeId);b.classList.toggle('primary',!(v&&!placeId))}
}
function placeAt(e){
  const id=S.placing,n=note(id);if(!n)return setAdding(false);
  const r=$('#pimg').getBoundingClientRect();
  n.x=clamp((e.clientX-r.left)/r.width);n.y=clamp((e.clientY-r.top)/r.height);
  setAdding(false);renderMain();openNote(id);save();toast(`تم تحديد موقع الملاحظة #${n.seq}`);
}
function startPlacing(id){
  const {p}=findNote(id);if(!p)return;
  if(!p.image){toast(`أضف صورة لصفحة «${p.name}» أولاً، ثم حدّد موقع الملاحظة`,3500);return}
  closePopover();S.pageId=p.id;S.lastPage=p.id;S.zoom=1;renderSidebar();renderMain();setAdding(true,id);
}
function goToNote(id){
  const {p,n}=findNote(id);if(!n)return;
  if(n.x==null)return startPlacing(id);
  if(S.hideDone&&n.status==='done')S.hideDone=false;
  closePopover();S.pageId=p.id;S.lastPage=p.id;S.zoom=1;S.noteId=id;renderSidebar();renderMain();
  setTimeout(()=>$(`.marker[data-id="${id}"]`)?.scrollIntoView({block:'center',inline:'center',behavior:'smooth'}),30);
}
function applyZoom(){
  const st=$('#stage'),p=page(),sc=$('#scroll');if(!st||!p||!p.image)return;
  const base=Math.min(p.w,sc.clientWidth-56);
  st.style.width=Math.round(base*S.zoom)+'px';
  $('#zoomVal').textContent=Math.round(base*S.zoom/p.w*100)+'%';
  positionPop();
}
on(window,'resize',()=>applyZoom());

function renderMarkers(){
  const m=$('#markers'),p=page();if(!m||!p)return;
  m.innerHTML=p.notes.filter(n=>n.x!=null).filter(n=>!(S.hideDone&&n.status==='done')||n.id===S.noteId).map(n=>
    `<button class="marker s-${n.status} ${n.id===S.noteId?'sel':''}" data-id="${n.id}" style="left:${n.x*100}%;top:${n.y*100}%" title="#${n.seq} · ${esc(short(n.text,60)||typeLabel(n.type))}">${n.status==='done'?'✓':'!'}<i>${n.seq}</i></button>`).join('');
}
function bindStage(){
  const st=$('#stage');
  st.addEventListener('pointerdown',e=>{
    const mk=e.target.closest('.marker');if(!mk)return;
    e.preventDefault();
    const id=mk.dataset.id,n=note(id),r=st.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;let moved=false;
    if(!can('edit')){openNote(id);return}
    mk.setPointerCapture(e.pointerId);
    const mv=ev=>{if(!moved&&Math.hypot(ev.clientX-sx,ev.clientY-sy)<4)return;moved=true;mk.classList.add('dragging');
      n.x=clamp((ev.clientX-r.left)/r.width);n.y=clamp((ev.clientY-r.top)/r.height);
      mk.style.left=n.x*100+'%';mk.style.top=n.y*100+'%';if(S.noteId===id)positionPop()};
    const up=()=>{mk.removeEventListener('pointermove',mv);mk.removeEventListener('pointerup',up);mk.classList.remove('dragging');
      if(moved)save();else openNote(id)};
    mk.addEventListener('pointermove',mv);mk.addEventListener('pointerup',up);
  });
  st.addEventListener('click',e=>{
    if(e.target.closest('.marker')||e.target.closest('.popover')||e.target.closest('.text-edit'))return;
    if(S.selShape&&!e.target.closest('[data-sid]')){S.selShape=null;renderDraw();updateDock()}
    if(e.target.id==='pimg'&&S.adding){if(S.placing)placeAt(e);else createNoteAt(e)}
    else if(S.noteId)closePopover();
  });
  st.addEventListener('dblclick',e=>{if(e.target.id==='pimg'&&!S.adding&&can('edit'))createNoteAt(e)});
  bindPop($('#pop'));
}
function createNoteAt(e){
  if(!can('edit'))return;
  const r=$('#pimg').getBoundingClientRect();
  const n={id:uid(),seq:++S.file.seq,x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height),
    type:'dev',status:'open',text:'',images:[],links:[],created:Date.now(),author:{role:S.role,name:S.name},replies:[]};
  page().notes.push(n);setAdding(false);openNote(n.id);renderSidebar();save();
  $('#pop .note-text')?.focus();
}
function openNote(id){
  if(S.noteId&&S.noteId!==id){const old=S.noteId;S.noteId=null;cleanupEmpty(old)}
  S.noteId=id;renderMarkers();renderPop();
}
function closePopover(){
  const ae=document.activeElement;if(ae&&$('#pop')?.contains(ae))ae.blur();
  const id=S.noteId;S.noteId=null;$('#pop')?.classList.add('hidden');
  if(id)cleanupEmpty(id);renderMarkers();
}
function cleanupEmpty(id){
  const {p,n}=findNote(id);if(!n)return;
  if(!can('edit'))return;
  if(!n.text.trim()&&!n.images.length&&!n.links.length&&!n.replies.length){
    p.notes=p.notes.filter(x=>x!==n);renderSidebar();save();
  }
}
function removeNote(id){
  const {p}=findNote(id);if(!p)return;p.notes=p.notes.filter(x=>x.id!==id);
  S.noteId=null;$('#pop')?.classList.add('hidden');renderMarkers();renderSidebar();save();
}

/* ---- Drawing tools & dock ---- */
const TOOLS=[['pen','قلم','P'],['hl','قلم تظليل','H'],['arrow','سهم','A'],['rect','مستطيل','R'],['ellipse','دائرة','O'],['text','نص','T'],['eraser','ممحاة','E']];
function dockHTML(){
  const tb=(t,l,k,extra='')=>`<button class="t ${extra}" data-t="${t}" data-tip="${l} (${k})">${ic(t==='note'?'note':t==='select'?'cursor':t)}</button>`;
  return `<div class="dock show" id="dock">
    ${tb('select','تحديد ونقل','V')}
    ${tb('note','إضافة ملاحظة','N','note-t')}
    <span class="dsep"></span>
    ${TOOLS.map(([t,l,k])=>tb(t,l,k)).join('')}
    <span class="dsep"></span>
    <div class="dd"><button class="t" data-x="style" data-tip="اللون والسماكة"><span class="cdot" id="cdot"></span></button>
      <div class="style-pop hidden" id="stylePop">
        <div class="row">${COLORS.map(([c,l])=>`<button class="sw" data-c="${c}" style="background:${c}" title="${l}"></button>`).join('')}</div>
        <div class="row">${[0,1,2].map(i=>`<button class="sz" data-s="${i}" title="${['رفيع','متوسط','عريض'][i]}"><i style="width:${[5,8,12][i]}px;height:${[5,8,12][i]}px"></i></button>`).join('')}</div>
      </div></div>
    <span class="dsep"></span>
    <button class="t" data-x="undo" data-tip="تراجع (Ctrl+Z)">${ic('undo')}</button>
    <button class="t" data-x="redo" data-tip="إعادة (Ctrl+Shift+Z)">${ic('redo')}</button>
    <div class="dd"><button class="t" data-x="more" data-tip="المزيد">${ic('dots')}</button>
      <div class="dock-menu hidden" id="dockMenu">
        <button data-x="vis"></button>
        <button data-x="clear">${ic('broom')}مسح رسوم الصفحة</button>
      </div></div>
  </div>`;
}
function updateDock(){
  const d=$('#dock');if(!d)return;
  $$('[data-t]',d).forEach(b=>b.classList.toggle('on',b.dataset.t===S.tool));
  const sel=selShape(),col=sel?sel.color:S.color;
  $('#cdot').style.background=col;
  $$('[data-c]',d).forEach(b=>b.classList.toggle('on',b.dataset.c===col));
  $$('[data-s]',d).forEach(b=>b.classList.toggle('on',+b.dataset.s===S.size));
  d.querySelector('[data-x=undo]').disabled=!U.undo.length;
  d.querySelector('[data-x=redo]').disabled=!U.redo.length;
  d.querySelector('[data-x=vis]').innerHTML=S.hideDraw?`${ic('eye')}إظهار الرسوم`:`${ic('eyeoff')}إخفاء الرسوم`;
  d.querySelector('[data-x=clear]').disabled=!(page()?.drawings||[]).length;
}
function bindDock(){
  const d=$('#dock');
  d.addEventListener('click',async e=>{
    e.stopPropagation();
    const b=e.target.closest('button');if(!b||b.disabled)return;const x=b.dataset.x;
    if(x==='style'||x==='more'){const m=x==='style'?$('#stylePop'):$('#dockMenu'),was=m.classList.contains('hidden');closeMenus();m.classList.toggle('hidden',!was);return}
    if(b.dataset.t){closeMenus();setTool(b.dataset.t==='note'&&S.tool==='note'?'select':b.dataset.t)}
    else if(b.dataset.c){S.color=b.dataset.c;savePrefs();const s=selShape();if(s){pushUndo();s.color=S.color;renderDraw();save()}
      else if(S.tool==='select'||S.tool==='note'||S.tool==='eraser')setTool('pen');updateDock()}
    else if(b.dataset.s!=null){S.size=+b.dataset.s;savePrefs();const s=selShape();if(s){pushUndo();const sc=scale();
      if(s.tool==='text')s.size=TXT[S.size]/sc;else s.w=(s.tool==='hl'?HLW:PEN)[S.size]/sc;renderDraw();save()}updateDock()}
    else if(x==='undo')undo();
    else if(x==='redo')redo();
    else if(x==='vis'){closeMenus();S.hideDraw=!S.hideDraw;renderDraw();updateDock()}
    else if(x==='clear'){closeMenus();if(await dialog({title:'مسح كل الرسوم؟',text:'ستُمسح جميع الرسوم من هذه الصفحة، ولن تتأثر الملاحظات. يمكنك التراجع بـ Ctrl+Z.',ok:'مسح',danger:true})){pushUndo();page().drawings=[];S.selShape=null;renderDraw();save();updateDock()}}
  });
}
function setTool(t){
  if(!can('edit')&&t!=='select')return;
  if(S.textEdit)finishText();
  if(t==='note'){S.selShape=null;renderDraw();setAdding(true);return}
  if(S.adding)setAdding(false);
  if(t!=='select'&&S.noteId)closePopover();
  S.tool=t;if(t!=='select'){S.selShape=null;renderDraw()}
  if(S.hideDraw&&t!=='select'&&t!=='note'){S.hideDraw=false;renderDraw()}
  refreshTool();
}
function refreshTool(){const st=$('#stage');if(st)st.dataset.tool=S.tool;updateDock()}
const selShape=()=>S.selShape&&(page()?.drawings||[]).find(s=>s.id===S.selShape);
const scale=()=>$('#stage').clientWidth/page().w;
function toImg(e){const r=$('#pimg').getBoundingClientRect(),p=page();return[+((e.clientX-r.left)/r.width*p.w).toFixed(1),+((e.clientY-r.top)/r.height*p.h).toFixed(1)]}

function ptsD(pts){
  if(pts.length===1){const[x,y]=pts[0];return`M${x} ${y}L${x+.01} ${y}`}
  let d=`M${pts[0][0]} ${pts[0][1]}`;
  for(let i=1;i<pts.length-1;i++){const[x0,y0]=pts[i],[x1,y1]=pts[i+1];d+=`Q${x0} ${y0} ${((x0+x1)/2).toFixed(1)} ${((y0+y1)/2).toFixed(1)}`}
  const l=pts[pts.length-1];return d+`L${l[0]} ${l[1]}`;
}
function arrowGeo(s){
  const a=Math.atan2(s.y2-s.y1,s.x2-s.x1),L=s.w*4.2,sp=.42;
  return{ex:s.x2-L*.55*Math.cos(a),ey:s.y2-L*.55*Math.sin(a),
    h:[[s.x2,s.y2],[s.x2-L*Math.cos(a-sp),s.y2-L*Math.sin(a-sp)],[s.x2-L*Math.cos(a+sp),s.y2-L*Math.sin(a+sp)]]};
}
const box=s=>({x:Math.min(s.x1,s.x2),y:Math.min(s.y1,s.y2),w:Math.abs(s.x2-s.x1),h:Math.abs(s.y2-s.y1)});
function geo(s,hit){
  const sc=scale();
  const st=hit?`class="hit" stroke="transparent" stroke-width="${Math.max(s.w,14/sc)}" fill="none" stroke-linecap="round" stroke-linejoin="round"`
              :`stroke="${s.color}" stroke-width="${s.w}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  switch(s.tool){
    case'pen':return`<path d="${ptsD(s.pts)}" ${st}/>`;
    case'hl':return hit?`<path d="${ptsD(s.pts)}" ${st}/>`:`<path d="${ptsD(s.pts)}" ${st} stroke-opacity=".42" style="mix-blend-mode:multiply"/>`;
    case'rect':{const b=box(s);return`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${s.w}" ${st}/>`}
    case'ellipse':{const b=box(s);return`<ellipse cx="${b.x+b.w/2}" cy="${b.y+b.h/2}" rx="${b.w/2}" ry="${b.h/2}" ${st}/>`}
    case'arrow':{const a=arrowGeo(s);const line=`<path d="M${s.x1} ${s.y1}L${a.ex} ${a.ey}" ${st}/>`;
      return hit?line:line+`<path d="M${a.h.map(p=>p.join(' ')).join('L')}Z" fill="${s.color}" stroke="${s.color}" stroke-width="${s.w*.6}" stroke-linejoin="round"/>`}
    case'text':{if(hit)return'';const lines=s.text.split('\n');
      return`<text x="${s.x}" y="${s.y}" font-size="${s.size}" fill="${s.color}" text-anchor="end" font-weight="600" font-family="IBM Plex Sans Arabic, Segoe UI, Tahoma, Arial, sans-serif">${lines.map((l,i)=>`<tspan x="${s.x}" dy="${i?s.size*1.25:0}">${esc(l)||' '}</tspan>`).join('')}</text>`}
  }
  return'';
}
function renderDraw(){
  const svg=$('#draw'),p=page();if(!svg||!p)return;
  svg.style.display=S.hideDraw?'none':'';
  svg.innerHTML=(p.drawings||[]).filter(s=>!(S.textEdit&&S.textEdit.id===s.id)).map(s=>`<g data-sid="${s.id}" class="${s.id===S.selShape?'sel':''}">${geo(s)}${geo(s,true)}</g>`).join('');
}
function moveShape(s,dx,dy){
  if(s.pts)s.pts=s.pts.map(([x,y])=>[+(x+dx).toFixed(1),+(y+dy).toFixed(1)]);
  if('x1'in s){s.x1+=dx;s.y1+=dy;s.x2+=dx;s.y2+=dy}
  if(s.tool==='text'){s.x+=dx;s.y+=dy}
}
function deleteShape(id){const p=page();pushUndo();p.drawings=p.drawings.filter(s=>s.id!==id);S.selShape=null;renderDraw();save();updateDock()}
function bindDraw(){
  const svg=$('#draw');
  const track=(mv,up)=>{const u=ev=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',u);up(ev)};addEventListener('pointermove',mv);addEventListener('pointerup',u)};
  svg.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;const p=page(),t=S.tool;
    if(t==='select'){
      const g=e.target.closest('[data-sid]');if(!g)return;
      e.preventDefault();e.stopPropagation();
      const s=p.drawings.find(x=>x.id===g.dataset.sid);if(!s)return;
      if(S.noteId)closePopover();
      S.selShape=s.id;renderDraw();updateDock();
      const[sx,sy]=toImg(e),orig=JSON.stringify(s);let moved=false;
      track(ev=>{const[x,y]=toImg(ev);if(!moved&&Math.hypot(x-sx,y-sy)*scale()<3)return;
        if(!moved){pushUndo();moved=true}Object.assign(s,JSON.parse(orig));moveShape(s,x-sx,y-sy);renderDraw()},
        ()=>{if(moved)save()});
      return;
    }
    if(t==='eraser'){
      e.preventDefault();pushUndo();let changed=false;
      let last=null;
      const hitAt=(cx,cy)=>{const el=document.elementFromPoint(cx,cy);const g=el&&el.closest&&el.closest('#draw [data-sid]');
        if(g){p.drawings=p.drawings.filter(x=>x.id!==g.dataset.sid);changed=true;renderDraw()}};
      const er=ev=>{const cx=ev.clientX,cy=ev.clientY;
        if(last){const d=Math.hypot(cx-last[0],cy-last[1]),n=Math.ceil(d/4);for(let i=1;i<=n;i++)hitAt(last[0]+(cx-last[0])*i/n,last[1]+(cy-last[1])*i/n)}
        else hitAt(cx,cy);last=[cx,cy]};
      er(e);track(er,()=>{if(changed){save();updateDock()}else{U.undo.pop();updateDock()}});
      return;
    }
    if(t==='text'){e.preventDefault();startText(toImg(e));return}
    if(!['pen','hl','arrow','rect','ellipse'].includes(t))return;
    e.preventDefault();pushUndo();
    const[x,y]=toImg(e),sc=scale();
    const s=(t==='pen'||t==='hl')?{id:uid(),tool:t,color:S.color,w:+((t==='hl'?HLW:PEN)[S.size]/sc).toFixed(2),pts:[[x,y]]}
      :{id:uid(),tool:t,color:S.color,w:+(PEN[S.size]/sc).toFixed(2),x1:x,y1:y,x2:x,y2:y};
    p.drawings.push(s);renderDraw();
    track(ev=>{const[nx,ny]=toImg(ev);
      if(s.pts){const l=s.pts[s.pts.length-1];if(Math.hypot(nx-l[0],ny-l[1])*sc>=1.5)s.pts.push([nx,ny])}
      else{s.x2=nx;s.y2=ny;
        if(ev.shiftKey&&(t==='rect'||t==='ellipse')){const d=Math.max(Math.abs(nx-s.x1),Math.abs(ny-s.y1));s.x2=s.x1+Math.sign(nx-s.x1||1)*d;s.y2=s.y1+Math.sign(ny-s.y1||1)*d}
        if(ev.shiftKey&&t==='arrow'){const a=Math.round(Math.atan2(ny-s.y1,nx-s.x1)/(Math.PI/4))*(Math.PI/4),L=Math.hypot(nx-s.x1,ny-s.y1);s.x2=s.x1+L*Math.cos(a);s.y2=s.y1+L*Math.sin(a)}}
      renderDraw()},
    ()=>{if(!s.pts&&Math.hypot(s.x2-s.x1,s.y2-s.y1)*sc<4){p.drawings=p.drawings.filter(x=>x!==s);U.undo.pop()}renderDraw();save();updateDock()});
  });
  svg.addEventListener('dblclick',e=>{
    const g=e.target.closest('[data-sid]');if(!g||S.tool!=='select')return;e.stopPropagation();
    const s=page().drawings.find(x=>x.id===g.dataset.sid);if(s&&s.tool==='text')startText([s.x,s.y],s);
  });
}
function startText([x,y],s=null){
  if(S.textEdit)finishText();
  const st=$('#stage'),sc=scale(),size=s?s.size:TXT[S.size]/sc,color=s?s.color:S.color;
  const top=s?s.y-s.size*.95:y,right=s?s.x:x;
  const ta=document.createElement('textarea');ta.className='text-edit';ta.dir='rtl';ta.rows=1;ta.value=s?s.text:'';
  Object.assign(ta.style,{top:top*sc+'px',right:(st.clientWidth-right*sc)+'px',fontSize:size*sc+'px',color});
  S.textEdit={ta,x:right,y:top,size,color,id:s?.id||null,pid:page().id};
  S.selShape=null;renderDraw();st.appendChild(ta);
  const fit=()=>{ta.style.width='0';ta.style.width=Math.max(40,ta.scrollWidth+6)+'px';ta.style.height='0';ta.style.height=ta.scrollHeight+'px'};
  fit();ta.addEventListener('input',fit);
  ta.addEventListener('pointerdown',e=>e.stopPropagation());
  ta.addEventListener('keydown',e=>{
    if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();finishText()}
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finishText(true)}
  });
  ta.addEventListener('blur',()=>finishText());
  setTimeout(()=>ta.focus(),0);
}
function finishText(cancel){
  const T=S.textEdit;if(!T)return;S.textEdit=null;
  const v=T.ta.value.replace(/\s+$/,'');T.ta.remove();
  const p=S.file.pages.find(x=>x.id===T.pid);if(!p)return;
  if(T.id){const s=p.drawings.find(x=>x.id===T.id);
    if(s&&!cancel&&v!==s.text){U.undo.push({pid:p.id,d:JSON.stringify(p.drawings)});U.redo=[];if(v)s.text=v;else p.drawings=p.drawings.filter(x=>x!==s);save()}}
  else if(!cancel&&v){U.undo.push({pid:p.id,d:JSON.stringify(p.drawings)});U.redo=[];
    p.drawings.push({id:uid(),tool:'text',x:+T.x.toFixed(1),y:+(T.y+T.size*.95).toFixed(1),size:+T.size.toFixed(2),color:T.color,text:v});save()}
  if(p.id===S.pageId){renderDraw();updateDock()}
}
function pushUndo(){const p=page();if(!p)return;U.undo.push({pid:p.id,d:JSON.stringify(p.drawings||[])});if(U.undo.length>80)U.undo.shift();U.redo=[]}
function applyHist(from,to){
  const s=from.pop();if(!s)return;const p=S.file.pages.find(x=>x.id===s.pid);if(!p)return;
  to.push({pid:p.id,d:JSON.stringify(p.drawings||[])});p.drawings=JSON.parse(s.d);S.selShape=null;
  if(p.id!==S.pageId){closePopover();S.pageId=p.id;renderSidebar();renderMain()}else renderDraw();
  save();updateDock();
}
const undo=()=>applyHist(U.undo,U.redo),redo=()=>applyHist(U.redo,U.undo);

function drawShapesCanvas(g,list,k=1){
  list.forEach(s=>{
    g.save();g.scale(k,k);g.strokeStyle=s.color;g.fillStyle=s.color;g.lineWidth=s.w;g.lineCap='round';g.lineJoin='round';
    if(s.tool==='pen'||s.tool==='hl'){
      if(s.tool==='hl'){g.globalAlpha=.42;g.globalCompositeOperation='multiply'}
      g.stroke(new Path2D(ptsD(s.pts)));
    }else if(s.tool==='rect'){const b=box(s);g.beginPath();g.roundRect?g.roundRect(b.x,b.y,b.w,b.h,s.w):g.rect(b.x,b.y,b.w,b.h);g.stroke()}
    else if(s.tool==='ellipse'){const b=box(s);g.beginPath();g.ellipse(b.x+b.w/2,b.y+b.h/2,b.w/2,b.h/2,0,0,Math.PI*2);g.stroke()}
    else if(s.tool==='arrow'){
      const a=Math.atan2(s.y2-s.y1,s.x2-s.x1),L=s.w*4.2,sp=.42;
      g.beginPath();g.moveTo(s.x1,s.y1);g.lineTo(s.x2-L*.55*Math.cos(a),s.y2-L*.55*Math.sin(a));g.stroke();
      g.beginPath();g.moveTo(s.x2,s.y2);g.lineTo(s.x2-L*Math.cos(a-sp),s.y2-L*Math.sin(a-sp));g.lineTo(s.x2-L*Math.cos(a+sp),s.y2-L*Math.sin(a+sp));g.closePath();
      g.lineWidth=s.w*.6;g.fill();g.stroke();
    }else if(s.tool==='text'){
      g.font=`600 ${s.size}px "IBM Plex Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif`;g.textAlign='right';g.direction='rtl';g.textBaseline='alphabetic';
      s.text.split('\n').forEach((l,i)=>g.fillText(l,s.x,s.y+i*s.size*1.25));
    }
    g.restore();
  });
}

/* ---- Popover ---- */
const roleName=a=>`${ROLES[a?.role]||''}${a?.name?` (${esc(a.name)})`:''}`;
function renderPop(){
  const pop=$('#pop'),n=note();if(!pop)return;
  if(!n){pop.classList.add('hidden');return}
  const done=n.status==='done',E=can('edit'),C=can('comment');
  pop.innerHTML=`
  <div class="pop-head">
    <span class="seq">#${n.seq}</span>
    <select class="pill-select" data-f="type" title="نوع الملاحظة" ${E?'':'disabled'}>${TYPES.map(([k,l])=>`<option value="${k}" ${n.type===k?'selected':''}>${l}</option>`).join('')}</select>
    <select class="pill-select status s-${n.status}" data-f="status" title="الحالة" ${C?'':'disabled'}>${STATUSES.map(([k,l])=>`<option value="${k}" ${n.status===k?'selected':''}>${l}</option>`).join('')}</select>
    <span class="spacer"></span>
    ${C?`<button class="icon-btn resolve ${done?'on':''}" data-a="toggleDone" title="${done?'إعادة فتح':'تحديد كمنجزة'}">${ic('check')}</button>`:''}
    ${E?`<button class="icon-btn" data-a="del" title="حذف الملاحظة">${ic('trash')}</button>`:''}
    <button class="icon-btn" data-a="close" title="إغلاق (Esc)">${ic('x')}</button>
  </div>
  <div class="pop-scroll">
    <div class="pop-body">
      ${n.x==null&&E?`<div class="noloc-bar">${ic('pin')}<span>بدون موقع</span><span class="spacer"></span><button class="link-btn" data-a="place">تحديد على الصورة</button></div>`:''}
      <textarea class="note-text" data-f="text" rows="2" placeholder="${E?'اكتب الملاحظة…':''}" ${E?'':'readonly'}>${esc(n.text)}</textarea>
      ${n.images.length?`<div class="attach-imgs">${n.images.map((s,i)=>`<div class="ai"><img src="${imgUrl(s)}" data-a="view" data-i="${i}" alt="">${E?`<button data-a="rmimg" data-i="${i}" title="إزالة">×</button>`:''}</div>`).join('')}</div>`:''}
      ${n.links.length?`<div class="links">${n.links.map((l,i)=>`<div class="link"><a href="${esc(l)}" target="_blank" rel="noopener">${ic('link')}<span>${esc(l)}</span></a>${E?`<button data-a="rmlink" data-i="${i}" title="إزالة">×</button>`:''}</div>`).join('')}</div>`:''}
      <div class="link-input hidden"><input placeholder="https://…"><button class="btn sm" data-a="savelink">إضافة</button></div>
      <div class="pop-meta"><span title="${fmtDT(n.created)}">${roleName(n.author)} · ${fmtRel(n.created)}</span><span class="spacer"></span>
        ${E?`<button class="icon-btn" data-a="addimg" title="إرفاق صورة (أو الصقها بـ Ctrl+V)">${ic('image')}</button>
        <button class="icon-btn" data-a="addlink" title="إضافة رابط">${ic('link')}</button>`:''}</div>
    </div>
    ${n.replies.length?`<div class="replies">${n.replies.map(r=>`<div class="reply"><div class="r-head"><span class="role r-${r.role}">${ROLES[r.role]}</span>${r.name?`<b>${esc(r.name)}</b>`:''}<span class="faint" title="${fmtDT(r.created)}">${fmtRel(r.created)}</span>${E||(user&&r.userId===user.id)?`<button class="icon-btn xs" data-a="rmreply" data-id="${r.id}" title="حذف الرد">${ic('x')}</button>`:''}</div><div class="r-text">${linkify(esc(r.text))}</div></div>`).join('')}</div>`:''}
  </div>
  ${C?`<div class="reply-box"><textarea rows="1" placeholder="رد…"></textarea><button class="icon-btn send hidden" data-a="reply" title="إرسال (Enter)">${ic('send')}</button></div>`:''}`;
  pop.classList.remove('hidden');
  const ta=pop.querySelector('.note-text');autoGrow(ta);
  positionPop();
}
function autoGrow(t){t.style.height='auto';t.style.height=Math.min(t.scrollHeight,260)+'px'}
function positionPop(){
  const pop=$('#pop'),st=$('#stage'),n=note();if(!pop||!st||!n||pop.classList.contains('hidden'))return;
  const W=st.clientWidth,H=st.clientHeight,pw=pop.offsetWidth,ph=pop.offsetHeight;
  if(n.x==null){pop.style.left=Math.max(8,W-pw-12)+'px';pop.style.top='12px';return}
  const x=n.x*W,y=n.y*H;
  let left=x+24;if(left+pw>W-8)left=x-24-pw;if(left<8)left=clamp(x-pw/2,8,Math.max(8,W-pw-8));
  let top=y-22;if(top+ph>H-8)top=H-ph-8;if(top<8)top=8;
  pop.style.left=left+'px';pop.style.top=top+'px';
}
function afterStatus(){save();renderMarkers();renderPop();renderSidebar();
  const p=page(),open=p.notes.filter(n=>n.status!=='done').length,done=p.notes.length-open;
  const s=$('.tb-stats');if(s)s.textContent=`${notesTxt(p.notes.length)}${done?` · ${done} منجزة`:''}`}
function bindPop(pop){
  pop.addEventListener('pointerdown',e=>e.stopPropagation());
  pop.addEventListener('dblclick',e=>e.stopPropagation());
  pop.addEventListener('click',async e=>{
    e.stopPropagation();
    const b=e.target.closest('[data-a]');if(!b)return;const n=note();if(!n)return;const a=b.dataset.a;
    if(a==='close')closePopover();
    else if(a==='place')setAdding(true,n.id);
    else if(a==='del'){if(await dialog({title:`حذف الملاحظة #${n.seq}؟`,text:'ستُحذف الملاحظة وردودها نهائياً.',ok:'حذف',danger:true}))removeNote(n.id)}
    else if(a==='addimg')pickFile(async f=>{const d=await readImage(f,1800);try{n.images.push(await uploadImage(d));save();renderPop()}catch(err){toast(err.message)}});
    else if(a==='addlink'){const li=pop.querySelector('.link-input');li.classList.toggle('hidden');li.querySelector('input').focus();positionPop()}
    else if(a==='savelink')addLink();
    else if(a==='rmimg'){n.images.splice(+b.dataset.i,1);save();renderPop()}
    else if(a==='rmlink'){n.links.splice(+b.dataset.i,1);save();renderPop()}
    else if(a==='view')lightbox(imgUrl(n.images[+b.dataset.i]));
    else if(a==='reply')sendReply();
    else if(a==='rmreply'){if(await dialog({title:'حذف الرد؟',ok:'حذف',danger:true})){n.replies=n.replies.filter(r=>r.id!==b.dataset.id);save();renderPop()}}
    else if(a==='toggleDone'){n.status=n.status==='done'?'open':'done';afterStatus()}
  });
  pop.addEventListener('change',e=>{const n=note();const f=e.target.dataset.f;
    if(f==='type'){n.type=e.target.value;save()}
    if(f==='status'){n.status=e.target.value;afterStatus()}});
  pop.addEventListener('input',e=>{
    if(e.target.dataset.f==='text'&&can('edit')){note().text=e.target.value;autoGrow(e.target);save()}
    if(e.target.matches('.reply-box textarea')){const t=e.target;t.style.height='auto';t.style.height=t.scrollHeight+'px';pop.querySelector('.send').classList.toggle('hidden',!t.value.trim())}
  });
  pop.addEventListener('keydown',e=>{
    if(e.target.matches('.reply-box textarea')&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendReply()}
    if(e.target.matches('.link-input input')&&e.key==='Enter'){e.preventDefault();addLink()}
  });
}
function addLink(){
  const inp=$('#pop .link-input input');let v=inp.value.trim();if(!v)return;
  if(!/^https?:\/\//i.test(v))v='https://'+v;note().links.push(v);save();renderPop();
}
function sendReply(){
  const t=$('#pop .reply-box textarea'),v=t.value.trim();if(!v)return;
  note().replies.push({id:uid(),role:S.role,name:S.name||(user?user.name:'ضيف'),text:v,created:Date.now(),userId:user?user.id:null});save();renderPop();
  const sc=$('#pop .pop-scroll');sc.scrollTop=sc.scrollHeight;$('#pop .reply-box textarea').focus();
}

/* ---- Summary table ---- */
function renderSummary(){
  const rows=[];S.file.pages.forEach((p,pi)=>p.notes.forEach(n=>rows.push({p,pi,n})));
  rows.sort((a,b)=>a.n.seq-b.n.seq);
  const c=k=>rows.filter(r=>r.n.status===k).length,F=S.filter;
  const shown=rows.filter(r=>(F.status==='all'||r.n.status===F.status)&&(F.type==='all'||r.n.type===F.type));
  const pct=rows.length?Math.round(c('done')/rows.length*100):0;
  const pageOpts=sel=>S.file.pages.map(p=>`<option value="${p.id}" ${p.id===sel?'selected':''}>${esc(p.name)}</option>`).join('');
  const cnt={all:rows.length,open:c('open'),progress:c('progress'),done:c('done')};
  const E=can('edit'),C=can('comment'),dis=E?'':'disabled';
  $('#main').innerHTML=`
  <div class="summary-scroll"><div class="summary">
    <div class="sum-head"><h1>جدول الملاحظات</h1>
      ${rows.length?`<div class="prog" title="نسبة الإنجاز"><div class="bar"><i style="width:${pct}%"></i></div>${pct}% منجزة</div>`:''}</div>
    <div class="filters">
      ${[['all','الكل'],...STATUSES].map(([k,l])=>`<button class="chip ${F.status===k?'on':''}" data-st="${k}">${l}<b>${cnt[k]}</b></button>`).join('')}
      <span class="spacer"></span>
      <select id="typeFilter"><option value="all">كل الأنواع</option>${TYPES.map(([k,l])=>`<option value="${k}" ${F.type===k?'selected':''}>${l}</option>`).join('')}</select>
    </div>
    <div class="tbl-wrap"><table class="tbl">
      <thead><tr><th>#</th><th>الصفحة</th><th style="width:42%">الملاحظة</th><th>النوع</th><th>الحالة</th><th>التاريخ</th><th title="الردود">${ic('msg')}</th><th>الموقع</th><th></th></tr></thead>
      <tbody id="sumBody">${shown.map(({p,n})=>`<tr data-n="${n.id}">
        <td class="num">${n.seq}</td>
        <td class="edit"><select class="pill-select plain" data-e="page" title="نقل الملاحظة إلى صفحة أخرى" ${dis}>${pageOpts(p.id)}</select></td>
        <td class="edit"><textarea class="cell-in" data-e="text" rows="1" placeholder="اكتب الملاحظة…" ${E?'':'readonly'}>${esc(n.text)}</textarea></td>
        <td class="edit"><select class="pill-select" data-e="type" ${dis}>${TYPES.map(([k,l])=>`<option value="${k}" ${n.type===k?'selected':''}>${l}</option>`).join('')}</select></td>
        <td class="edit"><select class="pill-select status s-${n.status}" data-e="status" ${C?'':'disabled'}>${STATUSES.map(([k,l])=>`<option value="${k}" ${n.status===k?'selected':''}>${l}</option>`).join('')}</select></td>
        <td class="muted nowrap" title="${fmtDT(n.created)}">${fmtRel(n.created)}</td>
        <td class="pt">${n.replies.length?`<span class="rep-c" title="${n.replies.length} رد">${n.replies.length}</span>`:''}</td>
        <td class="edit">${n.x!=null
          ?`<button class="go-ic" data-a="go" title="الانتقال إلى موضع الملاحظة">${ic('target')}</button>`
          :`<span class="noloc">بدون موقع ${E?`<button class="link-btn" data-a="place" title="حدّد موضعها على صورة الصفحة">تحديد</button>`:''}</span>`}</td>
        <td class="edit">${E?`<button class="icon-btn xs row-del" data-a="del" title="حذف الملاحظة">${ic('trash')}</button>`:''}</td>
      </tr>`).join('')}
      ${E?`<tr class="add-tr"><td colspan="9"><button id="addRowBtn">${ic('plus')}ملاحظة جديدة</button></td></tr>`:''}
      </tbody>
    </table>${shown.length||!rows.length?'':`<div class="tbl-empty">لا توجد ملاحظات تطابق التصفية.</div>`}
    </div>
  </div></div>`;
  $$('.chip[data-st]').forEach(b=>b.onclick=()=>{S.filter.status=b.dataset.st;renderSummary()});
  $('#typeFilter').onchange=e=>{S.filter.type=e.target.value;renderSummary()};
  $$('#sumBody .cell-in').forEach(t=>autoGrowCell(t));
  const tb=$('#sumBody');
  tb.addEventListener('input',e=>{if(e.target.dataset.e!=='text'||!can('edit'))return;const n=note(e.target.closest('tr').dataset.n);n.text=e.target.value;autoGrowCell(e.target);save()});
  tb.addEventListener('change',e=>{
    const k=e.target.dataset.e;if(!k||k==='text')return;const {p,n}=findNote(e.target.closest('tr').dataset.n);
    if(k==='type'){n.type=e.target.value;save()}
    else if(k==='status'){n.status=e.target.value;save();renderSidebar();renderSummary()}
    else if(k==='page'){
      const to=S.file.pages.find(x=>x.id===e.target.value);if(!to||to===p)return;
      p.notes=p.notes.filter(x=>x!==n);to.notes.push(n);
      if(n.x!=null){n.x=null;n.y=null;toast(`نُقلت الملاحظة #${n.seq} إلى «${to.name}». حدّد موقعها على صورتها من عمود الموقع.`,4000)}
      save();renderSidebar();renderSummary();
    }
  });
  tb.addEventListener('click',async e=>{
    const b=e.target.closest('[data-a]');if(!b||!b.closest('tr[data-n]'))return;const id=b.closest('tr').dataset.n,n=note(id);
    if(b.dataset.a==='go')goToNote(id);
    else if(b.dataset.a==='place')startPlacing(id);
    else if(b.dataset.a==='del'&&await dialog({title:`حذف الملاحظة #${n.seq}؟`,text:'ستُحذف الملاحظة وردودها نهائياً.',ok:'حذف',danger:true})){
      const {p}=findNote(id);p.notes=p.notes.filter(x=>x.id!==id);save();renderSidebar();renderSummary()}
  });
  if($('#addRowBtn'))$('#addRowBtn').onclick=()=>{
    const p=S.file.pages.find(x=>x.id===S.lastPage)||S.file.pages[0];S.lastPage=p.id;
    const n={id:uid(),seq:++S.file.seq,x:null,y:null,type:'dev',status:'open',text:'',images:[],links:[],created:Date.now(),author:{role:S.role,name:S.name},replies:[]};
    p.notes.push(n);S.filter.status='all';S.filter.type='all';save();renderSidebar();renderSummary();
    const t=$(`#sumBody tr[data-n="${n.id}"] .cell-in`);if(t){t.focus();t.scrollIntoView({block:'center'})}
  };
}
function autoGrowCell(t){t.style.height='auto';t.style.height=t.scrollHeight+2+'px'}

/* ================= Global input ================= */
on(document,'paste',async e=>{
  if(!S.file||$('#modal')||!can('edit'))return;
  const it=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(!it)return;
  e.preventDefault();
  const file=it.getAsFile();
  if(e.target.closest&&e.target.closest('.popover')&&note()){const d=await readImage(file,1800);try{note().images.push(await uploadImage(d));save();renderPop()}catch(err){toast(err.message)}return}
  placeImage(await readImage(file));
});
on(document,'keydown',e=>{
  if(!S.file||$('#modal'))return;
  if(e.key==='Escape'){if(!$('#lightbox').classList.contains('hidden')){$('#lightbox').classList.add('hidden');return}
    if(S.adding)setAdding(false);else if(S.noteId)closePopover();
    else if(S.selShape){S.selShape=null;renderDraw();updateDock()}else if(S.tool!=='select')setTool('select');return}
  if(/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;
  if(e.key==='?'){e.preventDefault();showHelp();return}
  if(!page()?.image||!can('edit'))return;
  const mod=e.ctrlKey||e.metaKey;
  if(mod&&e.code==='KeyZ'){e.preventDefault();e.shiftKey?redo():undo();return}
  if(mod&&e.code==='KeyY'){e.preventDefault();redo();return}
  if((e.key==='Delete'||e.key==='Backspace')&&S.selShape){e.preventDefault();deleteShape(S.selShape);return}
  if(mod||e.altKey)return;
  const map={KeyV:'select',KeyN:'note',KeyP:'pen',KeyH:'hl',KeyA:'arrow',KeyR:'rect',KeyO:'ellipse',KeyT:'text',KeyE:'eraser'};
  if(map[e.code]){e.preventDefault();const t=map[e.code];setTool(S.tool===t&&t!=='select'?'select':t)}
});

/* ================= Export ================= */
async function annotate(p){
  const img=await loadImg(p.image);const c=document.createElement('canvas');
  c.width=img.naturalWidth;c.height=img.naturalHeight;const g=c.getContext('2d');
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0);
  drawShapesCanvas(g,p.drawings||[],c.width/(p.w||c.width));
  const r=Math.max(13,Math.round(c.width*.011));
  [...p.notes].filter(n=>n.x!=null).sort((a,b)=>a.seq-b.seq).forEach(n=>{
    const x=n.x*c.width,y=n.y*c.height;
    g.save();g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=r*.5;g.shadowOffsetY=r*.12;
    g.beginPath();g.arc(x,y,r+Math.max(2,r*.16),0,Math.PI*2);g.fillStyle='#fff';g.fill();g.restore();
    g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=SCOLOR[n.status];g.fill();
    g.fillStyle='#fff';g.font=`700 ${Math.round(r*(n.seq>99?.8:1.05))}px Arial,sans-serif`;g.textAlign='center';g.textBaseline='middle';
    g.fillText(String(n.seq),x,y+r*.06);
  });
  return c.toDataURL('image/jpeg',.9);
}
const nl2br=s=>esc(s).replace(/\n/g,'<br>');
async function buildReport(img,word){
  const f=S.file,rows=[];f.pages.forEach(p=>p.notes.forEach(n=>rows.push({p,n})));rows.sort((a,b)=>a.n.seq-b.n.seq);
  const c=k=>rows.filter(r=>r.n.status===k).length;
  const brk=word?' style="page-break-before:always"':'';
  const st=k=>`<span style="color:${SCOLOR[k]};font-weight:bold">${statusLabel(k)}</span>`;
  let h=`<div class="r-cover"><h1>${esc(f.name)}</h1><p class="r-sub">تقرير ملاحظات التصميم · ${fmtDate(Date.now())}</p>
    <p class="r-sub">${pagesTxt(f.pages.length)} · ${notesTxt(rows.length)} — مفتوحة ${c('open')} · قيد التنفيذ ${c('progress')} · منجزة ${c('done')}</p></div>`;
  for(const [i,p] of f.pages.entries()){
    h+=`<div class="r-page"><h2${brk}>${i+1}. ${esc(p.name)}</h2>`;
    h+=p.image?img(await annotate(p),p.w,p.h,'r-img'):`<p class="r-muted">لا توجد صورة لهذه الصفحة.</p>`;
    const ns=[...p.notes].sort((a,b)=>a.seq-b.seq);
    if(ns.length){
      h+=`<table class="r-tbl" dir="rtl" width="100%"><thead><tr><th width="40">#</th><th width="110">النوع</th><th width="95">الحالة</th><th>الملاحظة</th></tr></thead><tbody>`;
      for(const n of ns){
        let body=n.text?`<div>${nl2br(n.text)}</div>`:'<div class="r-muted">بدون نص</div>';
        if(n.links.length)body+=`<div class="r-links">${n.links.map(l=>`<a href="${esc(l)}">${esc(l)}</a>`).join('<br>')}</div>`;
        if(n.images.length){const ims=[];for(const s of n.images){const du=await toDataURL(imgUrl(s));const im=await loadImg(du);ims.push(img(du,im.naturalWidth,im.naturalHeight,'r-att'))}body+=`<div>${ims.join(' ')}</div>`}
        body+=`<div class="r-muted" style="font-size:9pt;color:#888">${roleName(n.author)} · ${fmtDT(n.created)}</div>`;
        n.replies.forEach(r=>{body+=`<div class="r-reply"><b>${ROLES[r.role]}${r.name?' ('+esc(r.name)+')':''}</b> <span style="color:#888;font-size:9pt">${fmtDT(r.created)}</span><br>${nl2br(r.text)}</div>`});
        h+=`<tr><td align="center"><b>${n.seq}</b>${n.x==null?'<br><span style="font-size:8pt;color:#888">بدون موقع</span>':''}</td><td>${typeLabel(n.type)}</td><td>${st(n.status)}</td><td>${body}</td></tr>`;
      }
      h+='</tbody></table>';
    }
    h+='</div>';
  }
  h+=`<div class="r-page"><h2${brk}>جدول الملاحظات</h2>${rows.length?`<table class="r-tbl" dir="rtl" width="100%"><thead><tr><th width="55">التسلسل</th><th width="150">اسم الصفحة</th><th>مختصر الملاحظة</th><th width="110">تاريخ الإنشاء</th><th width="90">الحالة</th><th width="110">نوع الملاحظة</th></tr></thead><tbody>
    ${rows.map(({p,n})=>`<tr><td align="center">${n.seq}</td><td>${esc(p.name)}${n.x==null?' <span style="color:#888;font-size:8pt">(بدون موقع)</span>':''}</td><td>${esc(short(n.text,120))||'—'}</td><td>${fmtDate(n.created)}</td><td>${st(n.status)}</td><td>${typeLabel(n.type)}</td></tr>`).join('')}
  </tbody></table>`:'<p class="r-muted">لا توجد ملاحظات.</p>'}</div>`;
  return h;
}
let printing=false;
async function exportPDF(){
  if(printing)return;printing=true;toast('جارٍ تجهيز التقرير…');
  try{
    const box=$('#print');
    box.innerHTML=await buildReport((src,w,h,cls)=>`<img class="${cls}" src="${src}" alt="">`);
    await Promise.all($$('img',box).map(i=>i.decode().catch(()=>{})));
    const t=document.title;document.title=S.file.name;
    setTimeout(()=>{window.print();document.title=t;printing=false},60);
  }catch(e){printing=false;toast('تعذّر تجهيز التقرير.')}
}
on(window,'afterprint',()=>{$('#print').innerHTML=''});

async function exportWord(){
  toast('جارٍ إنشاء ملف Word…');
  try{
    const parts=[];
    const img=(src,w,h,cls)=>{
      const m=/^data:(.*?);base64,(.*)$/.exec(src);const k=parts.length+1;
      const ext=m[1].includes('png')?'png':'jpg';const loc=`file:///C:/dn_files/img${k}.${ext}`;
      parts.push({mime:m[1],b64:m[2],loc});
      const maxW=cls==='r-img'?900:220,maxH=cls==='r-img'?520:160;
      const s=Math.min(1,maxW/w,maxH/h);
      return `<img src="${loc}" width="${Math.round(w*s)}" height="${Math.round(h*s)}">`;
    };
    const body=await buildReport(img,true);
    const html=`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" dir="rtl">
<head><meta charset="utf-8"><title>${esc(S.file.name)}</title>
<style>
@page Section1{size:841.9pt 595.3pt;mso-page-orientation:landscape;margin:1.6cm 1.6cm 1.6cm 1.6cm}
div.Section1{page:Section1}
body{font-family:Arial,sans-serif;font-size:11pt;direction:rtl}
h1{font-size:24pt;text-align:center;margin:0} h2{font-size:15pt;color:#1d1d1b}
.r-cover{text-align:center;padding-top:120pt}.r-sub{color:#555;text-align:center}
table{border-collapse:collapse} td,th{border:1px solid #c8c8c8;padding:5pt;vertical-align:top;text-align:right;font-size:10pt}
th{background:#f2f2f2} .r-muted{color:#888} .r-reply{border-top:1px dashed #ccc;margin-top:4pt;padding-top:4pt}
</style></head><body dir="rtl"><div class="Section1">${body}</div></body></html>`;
    const B='----=_DN_'+uid();
    const b64u=s=>{const bytes=new TextEncoder().encode(s);let bin='';for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(bin)};
    const wrap=s=>s.replace(/(.{76})/g,'$1\r\n');
    let out=`MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${B}"; type="text/html"\r\n\r\n--${B}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/dn.htm\r\n\r\n${wrap(b64u(html))}\r\n`;
    const chunks=[out];
    parts.forEach(p=>chunks.push(`--${B}\r\nContent-Type: ${p.mime}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${p.loc}\r\n\r\n${wrap(p.b64)}\r\n`));
    chunks.push(`--${B}--\r\n`);
    download(safeName(S.file.name)+'.doc',new Blob(chunks,{type:'application/msword'}));
    toast('تم إنشاء ملف Word');
  }catch(e){console.error(e);toast('تعذّر إنشاء ملف Word.')}
}
async function exportJSON(){
  toast('جارٍ تجهيز ملف المشروع…');
  try{
    const f=JSON.parse(JSON.stringify(S.file));
    for(const p of f.pages){
      p.image=p.imageId?await toDataURL(imgUrl(p.imageId)):null;delete p.imageId;
      for(const n of p.notes)n.images=await Promise.all(n.images.map(id=>toDataURL(imgUrl(id))));
    }
    delete f.share;
    download(safeName(f.name)+'.json',new Blob([JSON.stringify({app:'design-notes',version:2,exported:Date.now(),file:f})],{type:'application/json'}));
    toast('تم تصدير ملف المشروع');
  }catch(err){toast('تعذّر تصدير ملف المشروع')}
}

/* ================= Boot ================= */
on(document,'visibilitychange',()=>{if(document.hidden)flush();else poll()});
on(window,'beforeunload',e=>{if(dirtyT||flushing||pendingChanges()){flush();e.preventDefault();e.returnValue=''}});
fillIcons(root);
init();

return function destroy(){
  ac.abort();clearInterval(pollTimer);clearTimeout(dirtyT);
  if(pendingChanges())flush();
  bodyEls.forEach(el=>el.remove());$('#modal')?.remove();
};
}

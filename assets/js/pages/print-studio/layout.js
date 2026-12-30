import {foldPanels,mmRound} from './layout-model.js';
import {openSource,renderSource} from './layout-source.js';
import {autoTrim,checkPages,mainSize} from './layout-check.js';
import {loadStudioSettings} from './settings-client.js?v=2';
import {sendStudioFile} from './handoff.js';
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg',MM=25.4/72;
const embedded=new URLSearchParams(location.search).get('embed')==='1'&&window.parent!==window;
const defaults={bleed:3,margin:10,compensation:3,fold:'none',direction:'right',imageDpi:300};
const names=['front','back'],slots=Object.fromEntries(names.map(n=>[n,{source:null,preview:null,sizes:[],page:1,token:0,loading:0}]));
let touched=false,activeFace='front',sheet=0,chosen=null;
function selectFace(n){activeFace=n;for(const face of names){$('face-panel-'+face).hidden=face!==n;$('face-'+face).setAttribute('aria-pressed',String(face===n));}}
for(const face of names)$('face-'+face).onclick=()=>selectFace(face);
function el(tag,attrs={},text){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!=null)n.textContent=text;return n;}
function rect(root,x,y,w,h,stroke,dash='',fill='none',cls=''){if(w>0&&h>0)root.append(el('rect',{x,y,width:w,height:h,fill,stroke,'stroke-width':.45,'stroke-dasharray':dash,class:cls}));}
const label=n=>n==='front'?'앞면':'뒷면',status=(t,error=false)=>{$('layout-status').textContent=t;$('layout-status').classList.toggle('is-error',error);};
function num(id,min,max){const v=$(id).valueAsNumber;if(!Number.isFinite(v)||v<min||v>max)throw Error($(id).closest('label').textContent+' 값을 확인하세요.');return v;}

/* 한 파일을 양면으로 볼 때 뒷면은 앞면 파일의 다음 쪽입니다. */
const shared=()=>!!slots.front.source&&slots.front.source.pages>1&&(!slots.back.source||slots.back.source===slots.front.source);
const paired=()=>shared()&&$('duplex').checked;
const step=()=>paired()?2:1;
const sheets=()=>Math.max(1,...names.map(n=>Math.ceil((slots[n].source?.pages||0)/(shared()?step():1))));
function release(source){if(source?.kind==='pdf'&&!names.some(n=>slots[n].source===source))void source.doc.destroy().catch(()=>{});}
function clearSlot(n){const a=slots[n],old=a.source;++a.token;++a.loading;Object.assign(a,{source:null,preview:null,sizes:[],page:1,busy:false});release(old);}
/** 지금 장에 맞춰 앞뒤 쪽을 다시 정하고 필요한 면만 그립니다. */
function arrange(force=false){
 const {front,back}=slots,isShared=shared();
 sheet=Math.max(0,Math.min(sheet,sheets()-1));
 if(isShared&&paired()){back.source=front.source;}else if(isShared&&back.source===front.source)Object.assign(back,{source:null,preview:null});
 for(const n of names){
  const a=slots[n],page=isShared?sheet*step()+(n==='back'?2:1):sheet+1,changed=a.page!==page;a.page=page;
  if(!a.source||page>a.source.pages){++a.token;a.preview=null;continue;}
  if(force||changed||!a.preview)void refresh(n);
 }
 draw();
}
async function refresh(n){
 const a=slots[n],token=++a.token,source=a.source;a.preview=null;
 try{const p=await renderSource(source,a.page,num('imageDpi',36,2400));if(a.token!==token)return;a.preview=p;if(source.kind==='image')a.sizes=[{w:p.w,h:p.h}];draw();}
 catch(e){if(a.token===token){console.warn(e);status(`${label(n)} ${a.page}쪽을 그리지 못했습니다. 다른 쪽은 계속 볼 수 있습니다.`,true);}}
}
function report(trim,bleed,extra){
 const {front,back}=slots,items=[];
 if(front.sizes.length)items.push(...checkPages(front.sizes,{trim,bleed,chosen}).map(x=>({...x,face:'front'})));
 if(back.source&&back.source!==front.source&&back.sizes.length)items.push(...checkPages(back.sizes,{trim,bleed,chosen:front.source?null:chosen}).map(x=>({...x,text:'뒷면 파일: '+x.text,face:'back'})));
 for(const n of names){const p=slots[n].preview;if(p?.kind!=='image')continue;const dpi=Math.round(Math.min(p.pixels.w/(trim.w/25.4),p.pixels.h/(trim.h/25.4)));if(dpi<200)items.push({text:`${label(n)} 사진은 이 크기로 인쇄하면 흐릴 수 있습니다. (약 ${dpi}dpi, 200dpi 이상 권장)`});}
 for(const text of extra)items.push({text});
 const root=$('layout-report'),any=front.source||back.source;root.classList.toggle('is-ok',!!any&&!items.length);
 if(!any){root.textContent='파일을 올리면 확인 결과가 여기에 나옵니다.';return;}
 const total=(front.source?.pages||0)+(back.source&&back.source!==front.source?back.source.pages:0);
 if(!items.length){root.textContent=`${total}쪽을 모두 확인했습니다. 크기와 도련에 문제가 없습니다.`;return;}
 const title=document.createElement('strong'),list=document.createElement('ul');title.textContent=`확인할 점 ${items.length}가지`;
 list.append(...items.map(x=>{const li=document.createElement('li');li.textContent=x.text+' ';if(x.page&&total>1){const b=document.createElement('button');b.type='button';b.textContent=x.page+'쪽 보기';b.onclick=()=>goTo(x.face,x.page);li.append(b);}return li;}));
 root.replaceChildren(title,list);
}
function goTo(face,page){const isPair=paired();sheet=isPair?Math.floor((page-1)/2):page-1;selectFace(isPair?(page%2?'front':'back'):face);arrange();}
function draw(){
 const auto=$('trimPreset').value==='auto',{front,back}=slots,reference=mainSize(front.sizes)||mainSize(back.sizes);
 $('trimW').disabled=$('trimH').disabled=auto;$('roll-options').hidden=$('fold').value!=='roll';
 $('duplex-box').hidden=!shared();$('dpi-box').hidden=!names.some(n=>slots[n].source?.kind==='image');
 $('layout-attach').disabled=!front.source&&!back.source;$('clear-front').disabled=!front.source;$('clear-back').disabled=!back.source||back.source===front.source;
 const count=sheets(),any=front.source||back.source,visible=[front,back].filter(a=>a.source&&a.page<=a.source.pages).map(a=>a.page);
 $('page-prev').disabled=!any||sheet<=0;$('page-next').disabled=!any||sheet>=count-1;
 $('page-now').textContent=!any?'-':shared()?`${[...new Set(visible)].join('·')}쪽 / ${front.source.pages}쪽`:`${sheet+1} / ${count}`;
 for(const n of names){const a=slots[n];$('review-'+n).replaceChildren();$('summary-'+n).textContent=!a.source?'파일이 없습니다.':a.page>a.source.pages?'이 장에는 쪽이 없습니다.':'그리는 중입니다…';}
 try{
  const b=num('bleed',0,15),m=num('margin',0,50),fold=$('fold').value,direction=$('direction').value,c=num('compensation',0,10);
  const size=auto?(reference?autoTrim(reference,b):{w:210,h:297}):{w:num('trimW',10,1500),h:num('trimH',10,1500)},{w,h}=size,extra=[];
  if(w<=0||h<=0)throw Error('파일 크기에 비해 도련이 너무 큽니다.');
  if(auto){$('trimW').value=mmRound(w);$('trimH').value=mmRound(h);}
  const panels=foldPanels(w,fold,c,false,direction);
  $('panel-widths').hidden=fold==='none';$('panel-widths').textContent=panels.map((v,i)=>(i+1)+'면 '+mmRound(v)+'mm').join(' / ');
  if(panels.some(p=>p<=2*m)||h<=2*m)extra.push('안전 여백이 자른 뒤 크기나 접는 면에 비해 큽니다.');
  const vw=Math.max(w+2*b,...names.map(n=>slots[n].preview?.w||0)),vh=Math.max(h+2*b,...names.map(n=>slots[n].preview?.h||0)),x=(vw-w)/2,y=(vh-h)/2;
  $('layout-dimensions').textContent='자른 뒤 '+mmRound(w)+' × '+mmRound(h)+' mm';
  for(const n of names){
   const a=slots[n],p=a.preview,root=$('review-'+n);root.setAttribute('viewBox','0 0 '+vw+' '+vh);root.setAttribute('width',vw);root.setAttribute('height',vh);
   rect(root,0,0,vw,vh,'#94a3b8','','#fff');
   if(p){
    root.append(el('image',{href:p.preview,x:(vw-p.w)/2,y:(vh-p.h)/2,width:p.w,height:p.h,preserveAspectRatio:'none'}));
    $('summary-'+n).textContent=p.name+' · '+mmRound(p.w)+' × '+mmRound(p.h)+' mm'+(p.kind==='pdf'?' · '+a.page+'/'+p.pages+'쪽':' · '+p.pixels.w+'×'+p.pixels.h+'px');
   }else if(!a.source||a.page>a.source.pages)root.append(el('text',{x:vw/2,y:vh/2,'text-anchor':'middle','font-size':Math.max(2,Math.min(vw,vh)*.045),fill:'#55616e'},a.source?'빈 면':label(n)+' 파일 없음'));
   if(b)rect(root,x-b,y-b,w+2*b,h+2*b,'#64748b','2 2','none','bleed-guide');
   if($('show-trim').checked)rect(root,x,y,w,h,'#dc2626','3 1','none','trim-guide');
   const ps=foldPanels(w,fold,c,n==='back',direction);let offset=0;
   for(const [i,v] of ps.entries()){if($('show-safe').checked)rect(root,x+offset+m,y+m,v-2*m,h-2*m,'#147d54','2 2','none','safe-guide');offset+=v;
    if(i<ps.length-1&&$('show-fold').checked)root.append(el('line',{x1:x+offset,x2:x+offset,y1:y,y2:y+h,stroke:'#2563eb','stroke-width':.55,'stroke-dasharray':'3 2',class:'fold-guide'}));}
  }
  const f=mainSize(front.sizes),r=mainSize(back.sizes);if(f&&r&&back.source!==front.source&&(Math.abs(f.w-r.w)>.6||Math.abs(f.h-r.h)>.6))extra.push('앞면과 뒷면의 파일 크기가 다릅니다.');
  report(size,b,extra);
 }catch(e){for(const n of names)$('review-'+n).replaceChildren();$('layout-report').classList.remove('is-ok');$('layout-report').textContent=e.message;$('layout-dimensions').textContent='';$('panel-widths').textContent='';}
}
async function load(n,file){
 const a=slots[n];
 if(n==='front'&&slots.back.source===a.source)Object.assign(slots.back,{source:null,preview:null});
 clearSlot(n);const job=a.loading;a.busy=true;sheet=0;arrange();status(`${file.name} 파일을 읽는 중입니다…`);
 let source;
 try{
  source=await openSource(file);const sizes=[];
  if(source.kind==='pdf')for(let i=1;i<=source.pages;i++){const v=(await source.doc.getPage(i)).getViewport({scale:1});sizes.push({w:v.width*MM,h:v.height*MM});if(a.loading!==job)break;}
  if(a.loading!==job){release(source);return;}
  if(slots.back.source===slots.front.source)Object.assign(slots.back,{source:null,preview:null});
  Object.assign(a,{source,sizes});status('');selectFace(n);arrange(true);
 }catch(e){
  if(source)release(source);if(a.loading!==job)return;
  status(e?.name==='PasswordException'?'비밀번호가 걸린 PDF입니다. 비밀번호를 풀고 다시 올려 주세요.':/[가-힣]/.test(e.message)?e.message:'파일을 읽지 못했습니다. 손상되지 않았는지 확인해 주세요.',true);draw();
 }finally{if(a.loading===job)a.busy=false;}
}
for(const n of names){
 $('file-'+n).onchange=()=>{const f=$('file-'+n).files[0];$('file-'+n).value='';if(f)void load(n,f);};
 $('clear-'+n).onclick=()=>{if(n==='front'&&slots.back.source===slots.front.source)Object.assign(slots.back,{source:null,preview:null});clearSlot(n);sheet=0;arrange();};
}
$('page-prev').onclick=()=>{sheet--;arrange();};$('page-next').onclick=()=>{sheet++;arrange();};
$('duplex').onchange=()=>{const page=slots.front.page;sheet=paired()?Math.floor((page-1)/2):page-1;if(!paired())selectFace('front');arrange();};
$('trimPreset').onchange=()=>{const v=$('trimPreset').value;if(v!=='auto'&&v!=='custom')[$('trimW').value,$('trimH').value]=v.split(',');draw();};
for(const id of ['trimW','trimH','bleed','margin','fold','direction','compensation','show-trim','show-safe','show-fold'])$(id).onchange=draw;
$('imageDpi').onchange=()=>{try{num('imageDpi',36,2400);}catch(e){status(e.message,true);return;}for(const n of names)if(slots[n].source?.kind==='image')void refresh(n);};
function reset(){for(const [k,v] of Object.entries(defaults))$(k).value=v;$('trimPreset').value='auto';for(const id of ['show-trim','show-safe','show-fold'])$(id).checked=true;for(const n of names)if(slots[n].source?.kind==='image')void refresh(n);draw();}
$('layout-reset').onclick=reset;
$('layout-attach').onclick=async()=>{
 const files=[...new Set(names.map(n=>slots[n].source?.file).filter(Boolean))];if(!files.length)return;
 if(embedded){window.parent.postMessage({type:'studio-files',kind:'print',files},location.origin);status('견적에 첨부했습니다.');return;}
 if(files.length>1||!/\.pdf$/i.test(files[0].name)){status('사진이나 앞뒤 파일이 따로인 경우는 디지털출력 견적 화면에서 직접 첨부해 주세요.',true);return;}
 try{status('견적 화면으로 옮기는 중입니다…');await sendStudioFile('print',files[0]);}catch(e){status(e.message,true);}
};
// 고객이 고른 파일을 읽는 동안 견적의 파일이 넘어와도 덮어쓰지 않습니다.
window.addEventListener('message',e=>{
 if(!embedded||e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='print-spec')return;
 const c=e.data.chosen;chosen=c&&c.w>0&&c.h>0?{name:String(c.name).slice(0,30),w:c.w,h:c.h}:null;
 if(e.data.file instanceof File&&!slots.front.source&&!slots.front.busy)void load('front',e.data.file);else draw();
});
selectFace(activeFace);reset();
for(const n of names)if($('file-'+n).files[0])$('file-'+n).onchange(); // 화면이 준비되기 전에 고른 파일
for(const type of ['input','change'])document.querySelector('main').addEventListener(type,e=>{if(e.target.type!=='file')touched=true;},{capture:true});
if(embedded)window.parent.postMessage({type:'studio-ready',kind:'print'},location.origin);
void loadStudioSettings().then(settings=>{if(!settings)return;defaults.bleed=settings.layout.bleed;defaults.compensation=settings.layout.compensation;if(!touched)reset();});

import {bookletPlan,cutPlan,bookletLayout,pagePlacement,printableSheets,pairText} from './booklet-model.js?v=1';
import {createBookletPDF} from './booklet-export.js';
import {openSource} from './layout-source.js';
import {sendStudioFile} from './handoff.js';
const $=id=>document.getElementById(id),MM=25.4/72;
const embedded=new URLSearchParams(location.search).get('embed')==='1'&&window.parent!==window;
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;};
let source=null,sizes=[],plan=null,layout=null,opening=0,busy=false,drawing=0;
const method=()=>document.querySelector('input[name="booklet-method"]:checked').value;
const say=(text,error=false)=>{$('booklet-status').textContent=text;$('booklet-status').classList.toggle('is-error',error);};

/* 보이는 칸만 그려 쪽이 많아도 가볍게 유지합니다. */
let queue=Promise.resolve();
const observer=new IntersectionObserver(entries=>{for(const {target,isIntersecting} of entries){target.dataset.near=isIntersecting?'1':'';if(isIntersecting)queue=queue.then(()=>paint(target)).catch(()=>{});else{target.width=target.height=1;target.dataset.done='';}}},{rootMargin:'600px 0px'});
async function paint(canvas){
 if(!canvas.dataset.near||canvas.dataset.done||!canvas.isConnected||!source)return;
 const doc=source.doc,cell=layout.cells[0],page=await doc.getPage(Number(canvas.dataset.page)),base=page.getViewport({scale:1}),size={w:base.width*MM,h:base.height*MM};
 const placed=pagePlacement(size,{x:0,y:0,w:cell.w,h:cell.h},layout),px=Math.min(3,360*(window.devicePixelRatio>1?1.6:1)/cell.w),art=document.createElement('canvas');
 const viewport=page.getViewport({scale:placed.scale*px*MM});art.width=Math.max(1,Math.ceil(viewport.width));art.height=Math.max(1,Math.ceil(viewport.height));
 await page.render({canvasContext:art.getContext('2d'),viewport}).promise;page.cleanup();
 if(!canvas.dataset.near||!canvas.isConnected||source?.doc!==doc)return;
 canvas.width=Math.round(cell.w*px);canvas.height=Math.round(cell.h*px);const x=canvas.getContext('2d'),c=placed.clip;
 x.beginPath();x.rect(c.x*px,c.y*px,c.w*px,c.h*px);x.clip();x.translate(canvas.width/2,canvas.height/2);x.rotate(placed.rotate*Math.PI/180);x.drawImage(art,-art.width/2,-art.height/2);canvas.dataset.done='1';
}
function pageCell(page){
 const label=page===null?null:plan.coverLabels[page],blank=page===null,numbered=typeof page==='number';
 const cell=el('div','booklet-page'+(blank?' is-blank':label?' is-cover':''));
 if(layout)cell.style.aspectRatio=layout.cells[0].w+'/'+layout.cells[0].h;
 if(blank)cell.textContent='빈 페이지';
 else if(numbered&&source){const canvas=el('canvas');canvas.dataset.page=page;canvas.width=canvas.height=1;cell.classList.add('has-art');cell.append(canvas,el('span','page-tag',page+'쪽'+(label?' · '+label:'')));observer.observe(canvas);}
 else if(numbered){cell.append(el('span','page-number',page));if(label)cell.append(el('span','cover-label',label));}
 else cell.append(el('span','cover-label cover-label-only',label));
 cell.setAttribute('aria-label',blank?'빈 페이지':(numbered?page+'쪽':'')+(label?' '+label:''));
 return cell;
}
function draw(){
 const saddle=method()==='saddle',cover=$('booklet-cover').value,included=cover==='included',input=$('booklet-pages'),error=$('booklet-error'),root=$('booklet-sheets'),id=++drawing;
 observer.disconnect();root.replaceChildren();
 $('booklet-pages-box').hidden=!!source;$('booklet-saddle-options').hidden=!saddle;$('booklet-cut-options').hidden=saddle;$('booklet-file-options').hidden=!source;$('booklet-attach').disabled=!source;
 input.min=saddle&&included?'4':'1';
 $('booklet-input-label').textContent=!saddle?'총 페이지 수':included?'총 페이지 수 (표지 포함)':'내지 페이지 수 (표지 미포함)';
 $('booklet-cover-note').textContent=included?'원고의 첫 두 쪽과 마지막 두 쪽을 표지로 씁니다. 4의 배수가 아니면 뒤표지 앞에 빈 쪽을 넣습니다.':'원고를 모두 내지로 쓰고 표지는 따로 만듭니다. 4의 배수가 아니면 맨 끝에 빈 쪽을 넣습니다.';
 plan=layout=null;const pages=source?source.pages:input.valueAsNumber;
 try{
  if(source){
   layout=bookletLayout(sizes,$('booklet-sheet').value);
   if(saddle&&layout.landscape)throw Error('가로로 긴 원고는 반으로 접는 책으로 배치할 수 없습니다. "같은 쪽 2개씩"을 고르거나 매장에 문의해 주세요.');
   if(saddle&&included&&pages<4)throw Error('반으로 접는 책은 표지까지 4쪽 이상이어야 합니다. 표지를 따로 만들면 "표지 미포함"을 골라 주세요.');
  }
  plan=saddle?bookletPlan(pages,$('booklet-direction').value,cover):cutPlan(pages,Number($('booklet-sides').value));
 }catch(e){error.textContent=e.message;error.hidden=false;$('booklet-metrics').hidden=true;$('booklet-download').disabled=true;$('booklet-size').textContent='';source?input.removeAttribute('aria-invalid'):input.setAttribute('aria-invalid','true');return;}
 error.hidden=true;$('booklet-metrics').hidden=false;input.removeAttribute('aria-invalid');
 $('booklet-total').textContent=plan.total+'쪽';$('booklet-count').textContent=plan.count+'장';$('booklet-cover-count').textContent='1장';$('booklet-inner-count').textContent=plan.innerCount+'장';$('booklet-blanks').textContent=plan.blanks+'쪽';
 for(const cell of document.querySelectorAll('[data-saddle-only]'))cell.hidden=!saddle;
 $('booklet-download').disabled=!source||busy;
 const vertical=layout?.stack==='v',notes=[];
 if(layout){
  notes.push(pairText(layout));if(layout.bleed)notes.push('도련은 잘라 내고 재단 크기로 놓습니다.');if(layout.mixed)notes.push(`크기나 방향이 다른 ${layout.mixed}쪽은 칸에 맞춰 놓습니다.`);
 }
 $('booklet-size').textContent=notes.join(' · ');
 $('booklet-print-note').textContent=(saddle||$('booklet-sides').value==='2'?`양면 인쇄에서 "${vertical?'긴':'짧은'} 쪽으로 넘기기"를 고르고, `:'')+'배율은 100%(실제 크기)로 인쇄하세요.'+(saddle?' 인쇄한 뒤 순서대로 겹쳐 반으로 접고 가운데를 묶습니다.':' 인쇄한 뒤 가운데를 자르면 같은 책이 2부 나옵니다.');
 $('booklet-results-note').textContent=saddle?'바깥쪽 → 안쪽':'인쇄 순서';
 const make=sheet=>{
  const card=el('article','booklet-sheet'+(saddle&&sheet.number===1?' cover-sheet':''));
  card.append(el('h2','',sheet.number+'번 용지'+(!saddle?'':sheet.number===1?' · 표지 (가장 바깥쪽)':sheet.number===plan.count?' · 내지 (가장 안쪽)':' · 내지 '+(sheet.number-1))));
  const faces=el('div','booklet-faces');
  for(const [name,label] of [['front','앞면'],['back','뒷면']]){
   if(!sheet[name])continue;const face=el('section','booklet-face');face.dataset.face=name;face.append(el('h3','',label));
   const spread=el('div','booklet-spread'+(vertical?' is-vertical':''));for(const page of sheet[name])spread.append(pageCell(page));face.append(spread);faces.append(face);
  }
  card.append(faces);return card;
 };
 // 많은 장수는 나눠서 넣어 입력이 끊기지 않게 합니다.
 const chunk=(from=0)=>{if(id!==drawing)return;root.append(...plan.sheets.slice(from,from+40).map(make));if(from+40<plan.sheets.length)setTimeout(()=>chunk(from+40));};
 chunk();
}
async function load(file){
 const token=++opening;say('원고를 여는 중입니다…');
 if(!/\.pdf$/i.test(file.name)){say('PDF 파일만 올릴 수 있습니다. 한글·워드 파일은 PDF로 저장해서 올려 주세요.',true);return;}
 let next;
 try{
  next=await openSource(file);if(next.pages>1000)throw Error('1,000쪽까지 배치할 수 있습니다.');
  const found=[];for(let n=1;n<=next.pages;n++){const v=(await next.doc.getPage(n)).getViewport({scale:1});found.push({w:v.width*MM,h:v.height*MM});if(token!==opening)throw Error('취소');}
  void source?.doc.destroy().catch(()=>{});source=next;sizes=found;
  $('booklet-file-name').textContent=`${file.name} · ${next.pages}쪽`;say('');draw();
 }catch(e){
  void next?.doc?.destroy().catch(()=>{});if(token!==opening)return;
  say(e?.name==='PasswordException'?'비밀번호가 걸린 PDF입니다. 비밀번호를 풀고 다시 올려 주세요.':/[가-힣]/.test(e.message)?e.message:'PDF를 읽지 못했습니다. 다른 파일로 시도해 주세요.',true);
 }
}
$('booklet-file').onchange=()=>{const file=$('booklet-file').files[0];$('booklet-file').value='';if(file)void load(file);};
$('booklet-clear').onclick=()=>{opening++;void source?.doc.destroy().catch(()=>{});source=null;sizes=[];say('');draw();};
$('booklet-download').onclick=async()=>{
 if(!source||!plan||busy)return;busy=true;$('booklet-download').disabled=true;const file=source.file,used=layout,chosen=plan;say('인쇄용 PDF를 만드는 중입니다…');
 try{
  const bytes=await createBookletPDF(await file.arrayBuffer(),chosen,used,{marks:$('booklet-marks').checked,onProgress:(n,all)=>say(`인쇄용 PDF를 만드는 중입니다… ${n}/${all}장`)});
  const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=el('a');a.href=url;a.download=file.name.replace(/\.pdf$/i,'')+`_${used.sheet}_${chosen.cover?'소책자':'2부씩'}.pdf`;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
  say(`${a.download} 파일을 만들었습니다. ${used.sheet} 용지 ${printableSheets(chosen).length}장입니다.`);
 }catch(e){console.warn(e);say(/[가-힣]/.test(e.message)?e.message:'이 PDF는 배치할 수 없습니다. 원본을 매장에 보내 주시면 도와드립니다.',true);}
 finally{busy=false;$('booklet-download').disabled=!source||!plan;}
};
$('booklet-attach').onclick=async()=>{
 if(!source)return;const file=source.file;
 if(embedded){window.parent.postMessage({type:'studio-file',kind:'booklet',file},location.origin);say('원본을 견적에 첨부했습니다.');return;}
 try{say('견적 화면으로 옮기는 중입니다…');await sendStudioFile('book',file);}catch(e){say(e.message,true);}
};
$('booklet-pages').addEventListener('input',draw);
for(const node of document.querySelectorAll('#booklet-direction,#booklet-cover,#booklet-sides,#booklet-sheet,input[name="booklet-method"]'))node.addEventListener('change',draw);
window.addEventListener('message',e=>{if(embedded&&e.origin===location.origin&&e.source===window.parent&&e.data?.type==='booklet-file'&&e.data.file instanceof File&&!source)void load(e.data.file);});
draw();
if(embedded)window.parent.postMessage({type:'studio-ready',kind:'booklet'},location.origin);

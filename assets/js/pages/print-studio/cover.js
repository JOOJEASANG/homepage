import {PAPER_SIZES,TEMPLATES,FONTS,MODES,SAMPLE_TEXTS,isSheetMode,mergePapers,coverGeometry,spineFromSections,defaultCover,normalizeCover,fillPlacement,ownFaces,ownPlacement,ownSpineGap,alignShift,coversArea,imageBox,imageDpi,coverFileName,roundMm} from './cover-model.js?v=5';
import {textRuns,textBox} from './cover-text.js';
import {loadCoverFont,loadedFont,missingGlyphs} from './cover-fonts.js';
import {createCoverPDF,orderedLayers} from './cover-export.js';
import {readCoverImage,toBase64,fromBase64} from './cover-image.js';
import {readOwnCover} from './cover-own.js';
import {DESIGN_NAMES,DESIGN_GROUPS,designShapes,designThumbnail} from './cover-designs.js';
import {loadStudioSettings} from './settings-client.js';
import {sendStudioFile} from './handoff.js';
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg';
const embedded=new URLSearchParams(location.search).get('embed')==='1'&&window.parent!==window;
const names={plain:'무늬 없음 (흰색)',...DESIGN_NAMES},faces={front:'앞표지',back:'뒷표지',spine:'책등',all:'앞뒤 전체'};
let state=defaultCover(),selected='title',g=null,history=[],future=[],drag=null,busy=false,touched=false;
let papers=mergePapers(),catalog=[],hiddenBuiltins=[],spec=null,specNote='';
let typing=false,group='전체';
const assets=new Map(),images=new Map(),fontErrors=new Set();
const fields=['size','width','height','mode','pages','sides','paper','caliper','adjust','spineMode','manualSpine','bleed','margin','frontTemplate','backTemplate','spineColor'];
const textFields=['text','font','size','color','bold','lineHeight','writing'],placeFields=['x','y'];
const copy=s=>JSON.parse(JSON.stringify(s)),clamp=(v,digits=2)=>Math.round(Math.max(0,Math.min(100,v))*10**digits)/10**digits;
const msg=(text,error=false)=>{$('studio-status').textContent=text;$('studio-status').classList.toggle('is-error',error);};
const layerName=l=>l.type==='image'?(l.own?'내 표지 ':'사진 ')+l.name:l.text.split('\n')[0]||'(빈 글자)';
const current=()=>state.layers.find(l=>l.id===selected);
const visibleFace=face=>face==='all'?isSheetMode(state.mode):MODES[state.mode].faces.includes(face);
const templateKeys=()=>['front','back'].filter(visibleFace).map(face=>face+'Template');
function svg(tag,attrs={},content){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(content!=null)n.textContent=content;return n;}
function snapshot(){touched=true;history.push(copy(state));if(history.length>80)history.shift();future=[];}
function change(fn){typing=false;snapshot();fn();render();}

function syncControls(){
 if(!papers.some(p=>p.key===state.paper))state.paper='';
 for(const k of fields)$(k).value=state[k];
 const joined=isSheetMode(state.mode),spread=state.mode==='spread';
 $('custom-size').hidden=state.size!=='CUSTOM';$('manualSpine').disabled=state.spineMode!=='manual';$('caliper').disabled=$('adjust').disabled=state.spineMode==='manual';
 $('spine-settings').hidden=$('spine-legend').hidden=$('spine-design-label').hidden=!spread;
 $('design-step').textContent=spread?'3':'2';$('content-step').textContent=spread?'4':'3';
 $('front-design-label').hidden=!visibleFace('front');$('back-design-label').hidden=!visibleFace('back');
 for(const id of ['add-face','image-face','own-face'])for(const o of $(id).options)o.disabled=o.hidden=o.value!=='auto'&&!visibleFace(o.value);
 $('image-face').options[2].textContent=spread?'앞뒤 전체 (책등 포함)':'앞뒤 전체';
 if($('own-face').selectedOptions[0]?.disabled)$('own-face').value='auto';$('own-face-label').hidden=MODES[state.mode].faces.length<2;
 if(!visibleFace($('add-face').value))$('add-face').value=MODES[state.mode].faces[0];
 $('add-face-label').hidden=MODES[state.mode].faces.length<2;
 $('spine-note').textContent=specNote&&state.spineMode==='manual'?specNote:'쪽수를 넣으면 단면·양면에 맞춰 자동으로 계산합니다. 최종 두께는 매장에서 확인합니다.';
 $('cover-mode-name').textContent=MODES[state.mode].name+(joined?' · 펼친 모습':state.mode==='both'?' · PDF 2쪽':'');
}
// 디자인은 자른 뒤 크기에 맞추고, 도련까지 이어 그립니다.
function drawTemplate(root,key,face){
 const area=g.areas[face],r=g.rects[face],source=assets.get(key);
 if(source){root.append(svg('image',{href:source.url,x:area.x,y:area.y,width:area.w,height:area.h,preserveAspectRatio:'xMidYMid slice'}));return;}
 const box=[roundMm(area.x-r.x),roundMm(area.y-r.y),area.w,area.h],n=svg('svg',{x:area.x,y:area.y,width:area.w,height:area.h,viewBox:box.join(' '),class:'art-design'});
 n.append(svg('rect',{x:box[0],y:box[1],width:box[2],height:box[3],fill:'#ffffff'}));
 for(const s of designShapes(key,face,r.w,r.h))n.append(svg('path',{d:s.d,fill:s.fill||'none',...(s.stroke?{stroke:s.stroke,'stroke-width':s.width}:{})}));
 root.append(n);
}
function drawImage(root,l){
 const image=images.get(l.image),r=g.rects[l.face],area=g.areas[l.face];if(!image||!r)return;
 const clip=svg('svg',{x:area.x,y:area.y,width:area.w,height:area.h,viewBox:[area.x,area.y,area.w,area.h].join(' ')}),box=imageBox(l,r);
 clip.append(svg('image',{href:image.url,x:box.x,y:box.y,width:box.w,height:box.h,preserveAspectRatio:'none',class:'art-image','data-layer':l.id}));root.append(clip);
}
function drawText(root,l){
 const r=g.rects[l.face];if(!r||r.w<=0||!l.text)return;
 const t=textRuns(l,r),node=svg('text',{'font-family':FONTS[l.font],'font-size':t.size,'font-weight':l.bold?'700':'400',fill:l.color,'text-anchor':({left:'start',center:'middle',right:'end'})[t.vertical?'center':l.align],class:'art-text','data-layer':l.id});
 if(t.rotate)node.setAttribute('transform',`rotate(90 ${t.x} ${t.y})`);
 for(const run of t.runs)node.append(svg('tspan',{x:run.x,y:run.y},run.text.replace(/ /g,'\u00a0')||'\u00a0'));
 root.append(node);
}
function guide(root,r,color){if(!r||r.w<=0||r.h<=0)return;root.append(svg('rect',{x:r.x,y:r.y,width:r.w,height:r.h,fill:'none',stroke:color,'stroke-width':.45,'stroke-dasharray':'2 1',class:'guide','pointer-events':'none'}));}
function draw(){
 const root=$('cover-svg');root.replaceChildren();
 root.setAttribute('viewBox',`0 0 ${g.viewWidth} ${g.totalHeight}`);root.setAttribute('width',g.viewWidth+'mm');root.setAttribute('height',g.totalHeight+'mm');root.style.setProperty('--ratio',g.viewWidth/g.totalHeight);
 for(const face of ['back','front'])if(g.areas[face])drawTemplate(root,state[face+'Template'],face);
 if(g.areas.spine)root.append(svg('rect',{x:g.areas.spine.x,y:0,width:g.areas.spine.w,height:g.totalHeight,fill:state.spineColor}));
 for(const l of orderedLayers(state))if(visibleFace(l.face))(l.type==='image'?drawImage:drawText)(root,l);
 if($('show-guides').checked){
  for(const p of g.pages)guide(root,{x:p.x+g.b,y:g.b,w:g.trimWidth,h:g.h},'#dc2626');
  for(const r of [g.front,g.back])if(r)guide(root,{x:r.x+g.m,y:r.y+g.m,w:r.w-2*g.m,h:r.h-2*g.m},'#147d54');
  guide(root,g.spineRect,'#2563eb');
 }
}
/** 항목이 실제로 보이는 상자(mm). 그려져 있지 않으면 null */
function layerBox(l){
 const r=g?.rects[l.face];if(!r||r.w<=0||!visibleFace(l.face))return null;
 if(l.type==='image')return imageBox(l,r);
 const node=l.text.trim()&&$('cover-svg').querySelector(`[data-layer="${CSS.escape(l.id)}"]`);
 return node?textBox(l,r,node.getBBox().width):null;
}
function shift(l,axis,mm){const r=g.rects[l.face];l[axis]=clamp(l[axis]+mm/r[axis==='x'?'w':'h']*100);}
/** 면 안에서 맞추기. 글자는 정렬 방식도 함께 바꿔, 나중에 내용을 고쳐도 맞춘 자리를 지킵니다. */
function alignLayer(l,axis,to){
 if(l.type==='text'&&(axis==='y')===(l.face==='spine')){l.align={start:'left',center:'center',end:'right'}[to];draw();}
 const box=layerBox(l);if(box)shift(l,axis,alignShift(g,l.face,box,axis,to));
}
/** 인쇄 전에 알려 줄 내용. stop은 PDF를 만들기 전에 꼭 고쳐야 하는 것입니다. */
function inspect(){
 const warnings=[],stops=[];
 for(const l of state.layers){
  if(!visibleFace(l.face))continue;
  const r=g.rects[l.face];if(!r||r.w<=0)continue;
  if(l.type==='image'){
   const image=images.get(l.image);if(!image)continue;
   if(l.own){
    if(!coversArea(l,g))warnings.push('직접 올린 표지가 도련까지 채우지 않습니다. 가장자리에 색이나 그림이 있으면 흰 테두리가 보일 수 있습니다.');
    const gap=l.face==='all'&&state.mode==='spread'&&image.mm&&Math.abs(l.width-image.mm.w)<.1?ownSpineGap(g,image.mm):0;
    if(Math.abs(gap)>1)warnings.push(`올린 파일의 책등이 계산한 책등(${g.spine}mm)보다 ${Math.abs(gap).toFixed(1)}mm ${gap>0?'넓':'좁'}습니다. 파일의 책등 두께를 확인해 주세요.`);
   }
   if(!image.pixels)continue;const dpi=imageDpi(l,image.pixels);
   if(dpi<200)warnings.push(`"${l.name}" 사진은 이 크기에서 흐리게 인쇄될 수 있습니다. (${dpi}dpi, 200dpi 이상 권장)`);continue;
  }
  if(!l.text.trim())continue;
  if(SAMPLE_TEXTS.includes(l.text.trim()))stops.push([l.id,`${faces[l.face]}에 예시 문구가 남아 있습니다. 내용을 바꾸거나 삭제해 주세요.`]);
  const font=loadedFont(l.font,l.bold);
  if(font){const missing=missingGlyphs(font,l.text);if(missing.length)stops.push([l.id,`"${missing.join(' ')}" 글자는 이 글꼴로 인쇄할 수 없습니다. 다른 글자로 바꾸거나 사진으로 넣어 주세요.`]);}
  try{
   const box=layerBox(l),slack=.1,over=(axis,size,margin)=>box[axis]+slack<r[axis]+margin||box[axis]+box[size]-slack>r[axis]+r[size]-margin;
   if(l.face==='spine'){if(over('x','w',0)||over('y','h',g.m))warnings.push('책등 글자가 책등보다 큽니다. 글자 크기를 줄이거나 위치를 옮겨 주세요.');}
   else if(over('x','w',g.m)||over('y','h',g.m))warnings.push(faces[l.face]+' 글자가 안전선 밖으로 나갔습니다. 잘릴 수 있습니다.');
  }catch{}
 }
 for(const face of ['front','back']){const t=assets.get(state[face+'Template']),a=g.areas[face];if(a&&t?.url&&25.4*Math.min(t.width/a.w,t.height/a.h)<300)warnings.push('배경 디자인의 해상도가 300dpi보다 낮습니다.');}
 if(g.totalWidth>487)warnings.push(`펼친 표지가 ${g.totalWidth}mm로 깁니다. 한 장으로 인쇄할 수 있는지 매장에 확인해 주세요.`);
 return {warnings:[...new Set(warnings)],stops};
}
function renderLayers(){
 const visible=state.layers.filter(l=>visibleFace(l.face));
 if(!visible.some(l=>l.id===selected))selected=visible[0]?.id||'';
 $('layer-list').replaceChildren(...visible.map(l=>{
  const row=document.createElement('div'),button=document.createElement('button'),del=document.createElement('button');row.className='layer-row';
  button.type=del.type='button';button.className='layer-select';button.textContent=faces[l.face]+' · '+layerName(l);button.setAttribute('aria-pressed',String(selected===l.id));button.onclick=()=>{selected=l.id;render();};
  del.className='layer-delete danger';del.textContent='삭제';del.setAttribute('aria-label',faces[l.face]+' '+layerName(l)+' 삭제');del.onclick=()=>removeLayer(l.id);
  row.append(button,del);return row;
 }));
 const l=current(),image=l?.type==='image',list=$('layer-list'),row=list.querySelector('[aria-pressed="true"]')?.parentElement;
 if(row&&(row.offsetTop<list.scrollTop+list.offsetTop||row.offsetTop+row.offsetHeight>list.scrollTop+list.offsetTop+list.clientHeight))list.scrollTop=row.offsetTop-list.offsetTop;
 $('layer-editor').hidden=!l;$('text-editor').hidden=!l||image;$('image-editor').hidden=!image;if(!l)return;
 for(const k of placeFields)$('layer-'+k).value=roundMm(l[k]);
 const box=layerBox(l),texts=visible.filter(x=>x.type==='text'&&x.face===l.face);
 $('align-title').textContent=faces[l.face]+' 안에서 맞추기';
 for(const b of $('layer-align').querySelectorAll('button')){const {axis,to}=b.dataset;b.disabled=!box||l.face==='spine'&&axis==='x'&&to!=='center';b.setAttribute('aria-pressed',String(!!box&&Math.abs(alignShift(g,l.face,box,axis,to))<.1));}
 $('align-all').hidden=image||texts.length<2;$('align-all').textContent=faces[l.face]+' 글자 모두 가운데로';
 if(image){
  const r=g.rects[l.face],pixels=images.get(l.image)?.pixels;$('image-face').value=l.face;$('image-width').max=Math.ceil(Math.max(r.w*2,l.width));$('image-width').value=l.width;
  $('image-actual').hidden=!images.get(l.image)?.mm;
  $('image-info').textContent=`가로 ${Math.round(l.width)}mm × 세로 ${Math.round(l.width*l.ratio)}mm`+(pixels?` · 해상도 ${imageDpi(l,pixels)}dpi`:'');$('image-face-label').hidden=MODES[state.mode].faces.length<2;return;
 }
 $('writing-control').hidden=l.face!=='spine';
 for(const k of textFields)if(k==='bold')$('layer-bold').checked=l.bold;else if($('layer-'+k).value!==String(l[k]))$('layer-'+k).value=l[k];
}
function render(){
 syncControls();$('undo').disabled=!history.length;$('redo').disabled=!future.length;
 try{g=coverGeometry(state);}catch(e){g=null;$('cover-svg').replaceChildren();$('cover-warning').textContent=e.message;$('download-pdf').disabled=$('attach-pdf').disabled=true;return;}
 $('sheet-count').textContent=g.sheets;$('spine-width').textContent=g.spine;$('cover-dimensions').textContent=`${g.totalWidth} × ${g.totalHeight} mm (도련 포함)`;
 draw();renderLayers();
 const report=inspect();$('cover-warning').textContent=[...report.warnings,...fontErrors].join('\n');
 $('download-pdf').disabled=$('attach-pdf').disabled=busy||!templateKeys().every(k=>TEMPLATES.includes(state[k])||assets.has(state[k]));
 for(const b of $('template-gallery').children)b.setAttribute('aria-pressed',String(templateKeys().every(k=>state[k]===b.dataset.template)));
 for(const l of state.layers)if(l.type==='text'&&!loadedFont(l.font,l.bold)&&!fontErrors.size)loadCoverFont(l.font,l.bold).then(scheduleRender,e=>{fontErrors.add(e.message);scheduleRender();});
}
let scheduled=false;
function scheduleRender(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;if(!drag)render();});}

function rebuildGallery(){
 const entries=[...TEMPLATES.filter(id=>!hiddenBuiltins.includes(id)||[state.frontTemplate,state.backTemplate].includes(id)).map(id=>({id,name:names[id],url:designThumbnail(id),hidden:hiddenBuiltins.includes(id)})),...catalog];
 for(const key of ['frontTemplate','backTemplate'])$(key).replaceChildren(...entries.map(entry=>{const o=new Option(entry.name+(entry.hidden?' (기존 선택)':''),entry.id);o.disabled=!!entry.hidden&&state[key]!==entry.id;return o;}));
 const shown=entries.filter(x=>!x.hidden&&x.id!=='plain'),kind=id=>Object.keys(DESIGN_GROUPS).find(k=>Object.hasOwn(DESIGN_GROUPS[k],id))||'등록 디자인';
 const kinds=['전체',...new Set(shown.map(x=>kind(x.id)))];if(!kinds.includes(group))group='전체';
 const filter=()=>{for(const b of $('template-gallery').children)b.hidden=group!=='전체'&&kind(b.dataset.template)!==group;for(const b of $('template-groups').children)b.setAttribute('aria-pressed',String(b.dataset.group===group));$('template-gallery').scrollTop=0;};
 $('template-groups').replaceChildren(...kinds.map(k=>{const b=document.createElement('button');b.type='button';b.dataset.group=k;b.textContent=`${k} ${k==='전체'?shown.length:shown.filter(x=>kind(x.id)===k).length}`;b.onclick=()=>{group=k;filter();};return b;}));
 $('template-gallery').replaceChildren(...shown.map(entry=>{
  const b=document.createElement('button'),img=document.createElement('img'),name=document.createElement('span');b.type='button';b.dataset.template=entry.id;img.src=entry.url;img.alt='';name.textContent=entry.name;b.title=entry.category||entry.name;b.append(img,name);
  b.onclick=()=>change(()=>{for(const k of templateKeys())state[k]=entry.id;state.spineColor='#ffffff';});return b;
 }));
 filter();
}
function rebuildPapers(){$('paper').replaceChildren(...papers.map(p=>new Option(`${p.name} (${p.caliper}mm)`,p.key)),new Option('직접 입력',''));}

for(const k of fields)$(k).addEventListener('change',()=>{
 const el=$(k),v=el.type==='number'?(el.value===''?NaN:Number(el.value)):el.value;
 if(Number.isNaN(v)){msg('숫자를 입력해 주세요.',true);render();return;}
 change(()=>{
  state[k]=v;if(k==='size'&&PAPER_SIZES[v])[state.width,state.height]=PAPER_SIZES[v];
  if(k==='paper'){const p=papers.find(x=>x.key===v);if(p)state.caliper=p.caliper;}
  if(k==='caliper')state.paper='';
  // 쪽수나 용지를 다시 고르면 직접 넣은 책등 대신 자동 계산으로 돌아갑니다.
  if(['pages','sides','paper'].includes(k))state.spineMode='auto';
 });
});
function setText(l,text){
 // 제목을 바꾸면 같은 문구를 쓰던 책등 글자도 함께 바꿉니다.
 if(l.face==='front'&&l.text.trim())for(const s of state.layers)if(s.face==='spine'&&s.type==='text'&&s.text===l.text.replace(/\n/g,' '))s.text=text.replace(/\n/g,' ');
 l.text=text;
}
// 글자는 치는 동안 바로 보여 주고, 실행 취소는 한 번에 되돌립니다.
$('layer-text').addEventListener('input',()=>{const l=current();if(l?.type!=='text')return;if(!typing){snapshot();typing=true;}setText(l,$('layer-text').value);render();});
for(const type of ['change','blur'])$('layer-text').addEventListener(type,()=>{typing=false;});
for(const k of [...textFields,...placeFields].filter(k=>k!=='text'))$('layer-'+k).addEventListener('change',()=>{
 const l=current(),el=$('layer-'+k);if(!l)return;const v=k==='bold'?el.checked:el.type==='number'?Number(el.value):el.value;
 if(el.type==='number'&&(el.value===''||!Number.isFinite(v)||v<Number(el.min)||v>Number(el.max))){msg('입력 범위를 확인해 주세요.',true);render();return;}
 // 책등 글자는 크기나 방향을 바꿔도 책등 안에서 좌우 위치를 지킵니다.
 change(()=>{
  const before=l.type==='text'&&l.face==='spine'&&k!=='x'&&k!=='y'&&g?layerBox(l):null;l[k]=v;
  if(before){draw();const after=layerBox(l);if(after)shift(l,'x',before.x+before.w/2-after.x-after.w/2);}
 });
});
for(const b of $('layer-align').querySelectorAll('button[data-to]'))b.onclick=()=>{const l=current();if(l&&g)change(()=>alignLayer(l,b.dataset.axis,b.dataset.to));};
$('align-all').onclick=()=>{const face=current()?.face;if(face&&g)change(()=>{for(const l of state.layers)if(l.type==='text'&&l.face===face){if(face!=='spine')alignLayer(l,'x','center');else{const box=layerBox(l);if(box)shift(l,'x',alignShift(g,face,box,'x','center'));}}});};
$('show-guides').onchange=render;
$('add-text').onclick=()=>{
 if(state.layers.length>=60){msg('글자와 사진은 모두 60개까지 넣을 수 있습니다.',true);return;}
 change(()=>{const face=$('add-face').value;selected=crypto.randomUUID();state.layers.push({id:selected,type:'text',face,text:'새 문구',font:'sans',size:14,color:'#1f2933',align:'center',bold:false,x:50,y:55,lineHeight:1.25,writing:face==='spine'?'vertical':'rotated'});});
 $('layer-text').focus();$('layer-text').select();
};
$('add-image').onchange=async()=>{
 const file=$('add-image').files[0];$('add-image').value='';if(!file)return;
 if(state.layers.length>=60){msg('글자와 사진은 모두 60개까지 넣을 수 있습니다.',true);return;}
 try{
  msg('사진을 읽는 중입니다…');const image=await readCoverImage(file,file.name),id=crypto.randomUUID();images.set(id,image);
  change(()=>{
   const chosen=$('add-face').value,face=chosen==='spine'?'front':chosen,r=g?.rects[face]||{w:state.width,h:state.height},ratio=image.pixels.h/image.pixels.w;
   selected=crypto.randomUUID();state.layers.push({id:selected,type:'image',face,image:id,name:image.name,ratio,width:roundMm(Math.min(r.w*.6,r.h*.5/ratio)),x:50,y:65});
  });
  msg('사진을 넣었습니다. 끌어서 옮기고, 크기를 조절하거나 "꽉 채우기"를 눌러 주세요.');
 }catch(e){msg(e.message,true);}
};
/* 직접 만든 표지: 파일 크기를 보고 면과 크기를 자동으로 맞춥니다. */
$('own-cover').onchange=async()=>{
 const file=$('own-cover').files[0];$('own-cover').value='';if(!file)return;
 try{
  msg('표지 파일을 읽는 중입니다…');const {assets:files,total}=await readOwnCover(file,file.name);
  if(!g)throw Error('책 크기를 먼저 확인해 주세요.');
  const placed=ownFaces(g,files,$('own-face').value),covered=new Set(placed.flatMap(p=>p.face==='all'?['front','back','spine','all']:[p.face,'all'])),fits=[];
  change(()=>{
   // 새 표지가 덮는 면의 이전 표지와 예시 문구는 치우고, 배경은 흰색으로 둡니다.
   state.layers=state.layers.filter(l=>!(l.own&&covered.has(l.face))&&!(l.type==='text'&&covered.has(l.face)&&SAMPLE_TEXTS.includes(l.text.trim())));
   for(const p of [...placed].reverse()){const file=files[p.file],id=crypto.randomUUID(),{fit,...place}=ownPlacement(g,p.face,file);images.set(id,file);fits.push(fit);selected=crypto.randomUUID();state.layers.unshift({id:selected,type:'image',own:true,face:p.face,image:id,name:file.name,ratio:roundMm(file.ratio*100)/100,...place,x:clamp(place.x),y:clamp(place.y)});}
   state.frontTemplate=state.backTemplate='plain';state.spineColor='#ffffff';
  });
  const where=placed.map(p=>faces[p.face]).join(', '),how=fits.includes('contain')?'파일 비율이 표지와 달라 전체가 보이게 넣었습니다. 크기를 조절하거나 "꽉 채우기"를 눌러 주세요.':fits.includes('fill')?'표지 크기에 맞춰 넣었습니다.':'원래 크기 그대로 넣었습니다.';
  msg(`${where}에 올린 표지를 배치했습니다. ${how}${total>2?` ${total}쪽 가운데 ${placed.length>1?'첫 쪽과 마지막 쪽':'한 쪽'}만 썼습니다.`:''}`);
 }catch(e){console.warn(e);msg(/[가-힣]/.test(e.message)?e.message:'표지 파일을 읽지 못했습니다. 다른 파일로 시도해 주세요.',true);}
};
$('image-actual').onclick=()=>{const l=current(),mm=images.get(l?.image)?.mm;if(mm)change(()=>{l.width=roundMm(mm.w);l.x=l.y=50;});};
function moveBehind(l){state.layers=[l,...state.layers.filter(x=>x!==l)];}
function fill(l){const p=fillPlacement(g,l.face,l.ratio);l.width=p.width;l.x=clamp(p.x);l.y=clamp(p.y);moveBehind(l);}
$('image-face').onchange=()=>{const l=current();if(l&&g)change(()=>{l.face=$('image-face').value;if(l.face==='all')fill(l);else l.width=Math.min(l.width,roundMm(g.rects[l.face].w*2));});};
let sliding=false;
$('image-width').addEventListener('input',()=>{const l=current();if(l?.type!=='image')return;if(!sliding){snapshot();sliding=true;}l.width=Number($('image-width').value);render();});
$('image-width').addEventListener('change',()=>{sliding=false;});
$('image-fill').onclick=()=>{const l=current();if(l?.type==='image'&&g)change(()=>fill(l));};
function removeLayer(id){if(!state.layers.some(l=>l.id===id))return;change(()=>{state.layers=state.layers.filter(l=>l.id!==id);if(selected===id)selected='';});}
$('remove-text').onclick=()=>removeLayer(selected);
for(const button of $('layer-move').querySelectorAll('button'))button.onclick=()=>{
 const l=current(),r=l&&g?.rects[l.face];if(!r||r.w<=0)return;
 change(()=>{l.x=clamp(l.x+Number(button.dataset.dx)*50/r.w);l.y=clamp(l.y+Number(button.dataset.dy)*50/r.h);});
};
$('undo').onclick=()=>{if(!history.length)return;future.push(copy(state));state=history.pop();render();};
$('redo').onclick=()=>{if(!future.length)return;history.push(copy(state));state=future.pop();render();};

const stage=$('cover-svg');
function position(event){const p=stage.createSVGPoint();p.x=event.clientX;p.y=event.clientY;return p.matrixTransform(stage.getScreenCTM().inverse());}
stage.addEventListener('pointerdown',e=>{
 const node=e.target.closest('[data-layer]'),l=node&&state.layers.find(x=>x.id===node.dataset.layer),r=l&&g?.rects[l.face];if(!r||!r.w)return;
 selected=l.id;drag={id:l.id,r,start:position(e),x:l.x,y:l.y,box:layerBox(l),moved:false};stage.setPointerCapture(e.pointerId);render();
});
stage.addEventListener('pointermove',e=>{
 const l=drag&&state.layers.find(x=>x.id===drag.id);if(!l)return;const p=position(e);
 if(!drag.moved){if(Math.hypot(p.x-drag.start.x,p.y-drag.start.y)<.5)return;snapshot();drag.moved=true;}
 // 자석: 화면에서 8px(최대 6mm) 안으로 다가오면 그 면의 정중앙에 붙습니다.
 const near=Math.min(6,8/stage.getScreenCTM().a),stuck=[];
 for(const [axis,size] of [['x','w'],['y','h']]){
  let move=p[axis]-drag.start[axis];const off=drag.box&&$('snap-center').checked?alignShift(g,l.face,drag.box,axis,'center')-move:NaN,snap=Math.abs(off)<=near;
  if(snap){move+=off;stuck.push(axis);}
  l[axis]=clamp(drag[axis]+move/drag.r[size]*100,snap?2:1);
 }
 draw();
 for(const axis of stuck){const r=drag.r,cx=r.x+r.w/2,cy=r.y+r.h/2;stage.append(svg('line',{...(axis==='x'?{x1:cx,x2:cx,y1:r.y,y2:r.y+r.h}:{x1:r.x,x2:r.x+r.w,y1:cy,y2:cy}),stroke:'#d6249f','stroke-width':.8,class:'snap-line','data-axis':axis,'pointer-events':'none'}));}
for(const k of placeFields)$('layer-'+k).value=l[k];
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(type,()=>{if(!drag)return;const moved=drag.moved;drag=null;for(const line of stage.querySelectorAll('.snap-line'))line.remove();if(moved)render();});

const available=()=>[...TEMPLATES,...catalog.map(t=>t.id)];
const save=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};
$('save-project').onclick=()=>{try{
 const data=normalizeCover(state,available()),used=new Set(data.layers.filter(l=>l.type==='image').map(l=>l.image));
 data.images=Object.fromEntries([...used].filter(id=>images.has(id)).map(id=>[id,{name:images.get(id).name,data:toBase64(images.get(id).bytes),...(images.get(id).page?{page:images.get(id).page}:{})}]));
 save(new Blob([JSON.stringify(data)],{type:'application/json'}),'그린오피스-표지편집.json');msg('편집 파일을 저장했습니다. 나중에 "불러오기"로 이어서 만들 수 있습니다.');
}catch(e){msg(e.message,true);}};
$('load-project').onchange=async()=>{const file=$('load-project').files[0];$('load-project').value='';if(!file)return;try{
 if(file.size>300000000)throw Error('편집 파일이 너무 큽니다.');
 let raw;try{raw=JSON.parse(await file.text());}catch{throw Error('표지 편집 파일이 아닙니다.');}
 const loaded=normalizeCover(raw,available()),read=new Map();
 for(const [id,item] of Object.entries(raw.images||{}).slice(0,60)){if(!loaded.layers.some(l=>l.image===id))continue;const blob=new Blob([fromBase64(String(item?.data||''))]);read.set(id,item?.page?(await readOwnCover(blob,String(item.name||'표지.pdf'),Math.max(1,Math.floor(Number(item.page))||1))).assets[0]:await readCoverImage(blob,item?.name));}
 loaded.layers=loaded.layers.filter(l=>l.type!=='image'||read.has(l.image)||images.has(l.image));
 for(const [id,image] of read)images.set(id,image);
 change(()=>{state=loaded;selected=state.layers[0]?.id;});msg('편집 파일을 불러왔습니다.');
}catch(e){msg(e.message,true);}};

async function templateSource(key,face){
 const t=assets.get(key),r=g.rects[face];if(!t)return {shapes:designShapes(key,face,r.w,r.h)};
 if(!t.bytes){const r=await fetch(t.url).catch(()=>null);if(!r?.ok)throw Error('배경 디자인을 불러오지 못했습니다. 다른 디자인을 골라 주세요.');t.bytes=new Uint8Array(await r.arrayBuffer());t.type=t.bytes[0]===0x89?'png':'jpg';}
 return t;
}
async function buildPDF(){
 const stop=inspect().stops[0];if(stop){selected=stop[0];render();throw Error(stop[1]);}
 fontErrors.clear();
 const used=state.layers.filter(l=>l.type==='text'&&visibleFace(l.face)&&l.text.trim());
 await Promise.all(used.map(l=>loadCoverFont(l.font,l.bold)));
 const missing=inspect().stops[0];if(missing){selected=missing[0];render();throw Error(missing[1]);}
 const templates=new Map();for(const k of templateKeys())templates.set(k,await templateSource(state[k],k.replace('Template','')));
 const bytes=await createCoverPDF(copy(state),{template:(key,face)=>templates.get(face+'Template'),image:id=>images.get(id),font:loadedFont});
 return new File([bytes],coverFileName(state,spec?.title||''),{type:'application/pdf',lastModified:Date.now()});
}
async function run(done){
 if(busy||!g)return;busy=true;render();msg('인쇄용 PDF를 만드는 중입니다…');
 try{await done(await buildPDF());}catch(e){console.warn(e);msg(/[가-힣]/.test(e.message)?e.message:'PDF를 만들지 못했습니다. 다시 시도하거나 매장에 문의해 주세요.',true);}
 finally{busy=false;render();}
}
$('download-pdf').onclick=()=>run(file=>{save(file,file.name);msg(`${file.name} 파일을 만들었습니다.`);});
$('attach-pdf').onclick=()=>run(async file=>{
 if(embedded){window.parent.postMessage({type:'studio-file',kind:'cover',file,mode:state.mode,spine:g.spine},location.origin);msg('견적에 첨부했습니다.');}
 else{msg('견적 화면으로 옮기는 중입니다…');await sendStudioFile('book',file);}
});

/** 견적 화면에서 고른 사양을 받아 규격과 책등을 맞춥니다. */
function applySpec(){
 if(!spec)return;
 const [w,h]=PAPER_SIZES[spec.size]||PAPER_SIZES.A4;state.mode=spec.mode;
 if(spec.landscape){state.size='CUSTOM';state.width=h;state.height=w;}else{state.size=spec.size;state.width=w;state.height=h;}
 const first=spec.sections[0];if(first){
  const single=spec.sections.length===1&&!spec.interleaf;
  state.pages=spec.sections.reduce((sum,s)=>sum+s.pages,0);state.sides=first.sides;state.paper=first.paper;state.caliper=papers.find(p=>p.key===first.paper)?.caliper||.1;state.spineMode=single?'auto':'manual';state.adjust=single?state.adjust:0;
  specNote='';if(!single){state.manualSpine=spineFromSections(spec.sections,papers,spec.interleaf);specNote='견적에 넣은 내지 구간과 간지를 모두 더한 두께입니다. 최종 두께는 매장에서 확인합니다.';}
 }
 render();
}
window.addEventListener('message',e=>{
 if(!embedded||e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='cover-spec')return;
 const next=e.data.spec;if(!next||!Object.hasOwn(MODES,next.mode)||!Array.isArray(next.sections))return;
 const same=spec&&JSON.stringify({...spec,title:''})===JSON.stringify({...next,title:''});spec=next;if(!same)applySpec();
});

rebuildPapers();rebuildGallery();render();
if(embedded)window.parent.postMessage({type:'studio-ready',kind:'cover'},location.origin);
void loadStudioSettings().then(async settings=>{
 if(!settings)return;
 papers=mergePapers(settings.papers);rebuildPapers();
 const results=await Promise.all(settings.templates.map(async t=>{try{const image=new Image();image.src=t.url;await image.decode();assets.set(t.id,t);return t;}catch{return null;}}));
 catalog=results.filter(Boolean);hiddenBuiltins=settings.hiddenBuiltins;
 if(!touched){Object.assign(state,settings.cover);const p=papers.find(x=>x.key===state.paper);if(p)state.caliper=p.caliper;for(const k of ['frontTemplate','backTemplate'])if(hiddenBuiltins.includes(state[k]))state[k]='plain';if(spec)applySpec();}
 rebuildGallery();render();if(results.some(t=>!t))msg('일부 등록 디자인을 불러오지 못했습니다. 기본 디자인은 사용할 수 있습니다.');
});

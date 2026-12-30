import {PAPER_SIZES,TEMPLATES,FONTS,MODES,SAMPLE_TEXTS,isSheetMode,mergePapers,coverGeometry,coverExportPages,spineFromSections,defaultCover,normalizeCover,MAX_LAYERS,fillPlacement,ownFaces,ownPlacement,ownSpineGap,alignShift,coversArea,imageBox,imageDpi,coverFileName,roundMm} from './cover-model.js?v=11';
import {GROUPS as DESIGN_GROUPS,PALETTES,DESIGNS,designOf,designId,designColors,faceDesignState,designFaceState,backgroundMode,spinePointKey,backLayout,usesColor,inkOn,designArt,designSlot,designLook,designTexts,guessWidth} from './cover-designs.js?v=20261230-white';
import {textRuns,textBox} from './cover-text.js';
import {loadCoverFont,loadedFont,missingGlyphs} from './cover-fonts.js';
import {createCoverPDF} from './cover-export.js?v=20261230-white';
import {readCoverImage,cropCoverImage,toBase64,fromBase64} from './cover-image.js';
import {readOwnCover} from './cover-own.js';
import {SHAPES,SHAPE_GROUPS,newShape,edgePlacement,wrapPlacement,shapeBox,shapeCenter,shapePaths,shapeThumbnail,pathData,softColor} from './cover-shapes.js?v=20261230-editorial';
import {loadStudioSettings} from './settings-client.js';
import {sendStudioFile} from './handoff.js';
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg';
const stage=$('cover-svg'),coarse=matchMedia('(pointer:coarse)').matches;
const embedded=new URLSearchParams(location.search).get('embed')==='1'&&window.parent!==window;
const faces={front:'앞표지',back:'뒷표지',spine:'책등',all:'앞뒤 전체'};
let previewFace='all',exportFace='all';
let state=defaultCover(),selected='title',g=null,history=[],future=[],drag=null,busy=false,touched=false;
let papers=mergePapers(),catalog=[],spec=null,specNote='';
let typing=false,sliding='',nudged=0,group=Object.keys(SHAPE_GROUPS)[0];
const assets=new Map(),images=new Map(),fontErrors=new Set();
const fields=['size','width','height','mode','pages','sides','paper','caliper','adjust','spineMode','manualSpine','bleed','margin','frontTemplate','backTemplate','frontColor','backColor','spineColor'];
const COLORS={먹색:'#1f2933',회색:'#64748b',연회색:'#c3ccd4',흰색:'#ffffff',남색:'#24405e',파랑:'#2f6c94',청록:'#1d7a80',초록:'#3f7d5b',연녹색:'#8fb5a5',금색:'#e0a030',주황:'#e8893f',산호색:'#e4674f',와인색:'#a83246',분홍:'#d46a86',보라:'#6a4c93',갈색:'#8a5a3c'};
const textFields=['text','font','size','color','bold','lineHeight','tracking','writing'],placeFields=['x','y'];
const wordFields={title:'word-title',subtitle:'word-subtitle',org:'word-org'},designTextFaces={title:'front',subtitle:'front',org:'front','back-title':'back','back-subtitle':'back','back-org':'back',spine:'spine','spine-org':'spine'},colorFields=['designPaper','designMain','designPoint'],photoId='design-photo';
const copy=s=>JSON.parse(JSON.stringify(s)),clamp=(v,digits=2)=>Math.round(Math.max(0,Math.min(100,v))*10**digits)/10**digits;
const msg=(text,error=false)=>{$('studio-status').textContent=text;$('studio-status').classList.toggle('is-error',error);};
const layerName=l=>l.type==='shape'?SHAPES[l.shape].name:l.type==='image'?(l.own?'내 표지 ':'사진 ')+l.name:source(l).split('\n')[0]||'(빈 글자)';
const current=()=>state.layers.find(l=>l.id===selected);
const visibleFace=face=>face==='all'?isSheetMode(state.mode):MODES[state.mode].faces.includes(face);
const faceAvailable=face=>visibleFace(face)&&(face!=='spine'||(g?.spine||0)>0);
const activeTarget=()=>previewFace==='all'?(MODES[state.mode].faces.length===1?MODES[state.mode].faces[0]:'all'):previewFace;
const targetFaces=()=>activeTarget()==='all'?MODES[state.mode].faces.filter(faceAvailable):[activeTarget()];
const targetDesign=()=>designOf(state[(activeTarget()==='all'?'front':activeTarget())+'Template'])||(activeTarget()==='all'?targetFaces().map(f=>designOf(state[f+'Template'])).find(Boolean):null);
const wordMap=()=>activeTarget()==='back'?{title:'back-title',subtitle:'back-subtitle',org:'back-org'}:activeTarget()==='spine'?{title:'spine',org:'spine-org'}:{title:'title',subtitle:'subtitle',org:'org'};
const lookFor=(design,id)=>id.startsWith('back-')?designLook(backLayout(design),id.slice(5)):designLook(design,id);
const shownLayer=l=>faceAvailable(l.face)&&(previewFace==='all'||l.face===previewFace||l.face==='all');
const templateKeys=()=>['front','back'].filter(visibleFace).map(face=>face+'Template');
function svg(tag,attrs={},content){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(content!=null)n.textContent=content;return n;}
function snapshot(){touched=true;nudged=0;history.push(copy(state));if(history.length>80)history.shift();future=[];}
function change(fn){typing=false;sliding='';snapshot();fn();place();render();}

/* 완성 디자인: 손으로 옮기지 않은 글자는 문구나 책 크기가 바뀔 때마다 디자인에 맞게 다시 놓습니다. */
const placed=l=>!!l.spot&&['x','y',l.type==='image'?'width':'size'].every((k,i)=>l[k]===l.spot[i]);
/** 자동으로 줄을 바꾸기 전의 문구 */
const source=l=>placed(l)?l.flow:l.text;
const flat=text=>text.replace(/\s*\n\s*/g,' '),isSample=l=>SAMPLE_TEXTS.includes(flat(source(l)).trim());
function measureText(text,size,{font,bold,tracking=0}){const f=loadedFont(font,bold),n=Array.from(text).length;return (f?Array.from(text).reduce((sum,ch)=>sum+(f.charToGlyph(ch).advanceWidth||0),0)*size/f.unitsPerEm:guessWidth(text,size))+Math.max(0,n-1)*size*tracking/100;}
function place(){
 let geo;try{geo=coverGeometry(state);}catch{return;}
 for(const face of ['front','back','spine']){
  const design=designOf(state[face+'Template'])||(face==='spine'&&state.spineTemplate==='plain'&&designOf(state.frontTemplate)&&!state.faceColors.spine?designOf(state.frontTemplate):null),items=state.layers.filter(l=>l.type==='text'&&l.spot&&l.face===face);
  if(!design){for(const l of items){if(l.color===l.spot[3])l.color=inkOn(state[face+'Color']);delete l.spot;delete l.flow;}continue;}
  const key=l=>face==='back'?l.id.replace(/^back-/,''):l.id;
  const named=read=>Object.fromEntries(items.map(l=>[key(l),read(l)]));
  const context=face==='back'?{...geo,rects:{...geo.rects,front:geo.back,spine:null}}:face==='spine'?{...geo,rects:{...geo.rects,front:null}}:{...geo,rects:{...geo.rects,spine:null}};
  const colors=designFaceState(design,state,face);if(face==='spine'&&designOf(state.spineTemplate))colors.spineColor=colors.designMain;
  const texts=designTexts(face==='back'?backLayout(design):design,named(source),named(l=>l),context,colors,measureText);
  for(const l of items){const t=texts[key(l)];if(!t)continue;const auto=placed(l);if(l.color===l.spot[3])l.color=l.spot[3]=t.color;if(auto){Object.assign(l,{text:t.text,x:t.x,y:t.y,size:t.size});l.spot=[t.x,t.y,t.size,l.spot[3]];}}
 }
 const design=designOf(state.frontTemplate),photo=state.layers.find(l=>l.id===photoId),slot=design&&photo&&placed(photo)&&designSlot(design,geo);if(slot)Object.assign(photo,slotPlacement(slot,geo.front,photo.ratio));
}
function slotPlacement(slot,r,ratio){const width=roundMm(Math.max(slot.w,slot.h/ratio)+.02),x=clamp((slot.x+slot.w/2-r.x)/r.w*100),y=clamp((slot.y+slot.h/2-r.y)/r.h*100);return {width,x,y,spot:[x,y,width]};}

function syncControls(){
 if(!papers.some(p=>p.key===state.paper))state.paper='';
 for(const k of ['frontTemplate','backTemplate']){const design=designOf(state[k]);if(design&&![...$(k).options].some(o=>o.value===state[k]))$(k).append(new Option(design.name,state[k]));}
 for(const k of fields)$(k).value=state[k];
 if(previewFace!=='all'&&!faceAvailable(previewFace))previewFace='all';
 if(exportFace!=='all'&&!faceAvailable(exportFace))exportFace='all';
 for(const b of $('cover-face-tabs').children){const f=b.dataset.face;b.hidden=f!=='all'&&!faceAvailable(f);b.setAttribute('aria-pressed',String(f===previewFace));}
 for(const o of $('export-face').options)o.disabled=o.hidden=o.value!=='all'&&!faceAvailable(o.value);
 $('export-face').value=exportFace;$('link-spine').checked=state.linkSpineText;
 $('design-target-note').textContent=activeTarget()==='all'?'전체 세트에 디자인 적용':activeTarget()==='spine'?'색상과 포인트만 들어갑니다.':faces[activeTarget()]+' 디자인만 변경';
 syncDesign();
 const joined=isSheetMode(state.mode),spread=state.mode==='spread';
 $('custom-size').hidden=state.size!=='CUSTOM';$('manualSpine').disabled=state.spineMode!=='manual';$('caliper').disabled=$('adjust').disabled=state.spineMode==='manual';
 $('spine-settings').hidden=$('spine-legend').hidden=$('spine-design-label').hidden=!spread;
 $('spine-design-label').hidden=!spread||!!designOf(state.spineTemplate);
 ['pick-step','design-step','content-step'].forEach((id,i)=>{$(id).textContent=i+(spread?3:2);});
 for(const face of ['front','back']){$(face+'-color-label').hidden=!visibleFace(face)||!!designOf(state[face+'Template']);$(face+'-design-label').hidden=!visibleFace(face)||!catalog.length;}
 for(const id of ['add-face','image-face','shape-face','own-face'])for(const o of $(id).options)o.disabled=o.hidden=o.value!=='auto'&&!faceAvailable(o.value);
 $('image-face').options[2].textContent=spread?'앞뒤 전체 (책등 포함)':'앞뒤 전체';
 if($('own-face').selectedOptions[0]?.disabled)$('own-face').value='auto';$('own-face-label').hidden=MODES[state.mode].faces.length<2;
 if(previewFace!=='all')$('add-face').value=previewFace;else if(!faceAvailable($('add-face').value))$('add-face').value=MODES[state.mode].faces[0];
 $('add-face-label').hidden=MODES[state.mode].faces.length<2||previewFace!=='all';
 $('spine-note').textContent=specNote&&state.spineMode==='manual'?specNote:'쪽수를 넣으면 단면·양면에 맞춰 자동으로 계산합니다. 최종 두께는 매장에서 확인합니다.';
 $('cover-mode-name').textContent=MODES[state.mode].name+(joined?' · 펼친 모습':state.mode==='both'?' · PDF 2쪽':'');
}
// 바탕은 도련까지 이어 그립니다.
function drawTemplate(root,key,face){
 const area=g.areas[face],picture=assets.get(key),design=designOf(key);
 if(!area||area.w<=0)return;
 if(design){if(face!=='spine'&&backgroundMode(state,face)==='transparent')root.append(svg('rect',{x:area.x,y:area.y,width:area.w,height:area.h,fill:'#ffffff',class:'art-paper','data-face':face}));const n=svg('g',{class:'art-design','data-face':face});clipTo(root,area).append(n);drawArt(n,designArt(design,face,g,state),area);return;}
 if(picture){root.append(svg('image',{href:picture.url,x:area.x,y:area.y,width:area.w,height:area.h,preserveAspectRatio:'xMidYMid slice'}));return;}
 root.append(svg('rect',{x:area.x,y:area.y,width:area.w,height:area.h,fill:state[face+'Color'],class:'art-paper','data-face':face}));
}
/** 디자인 그림을 그립니다. 인쇄 파일과 같은 도형입니다. */
let glowCount=0;
function drawArt(root,items,area,attrs={}){
 for(const {path,color,width,alpha=1,glow} of items){
  if(glow){
   const id='glow-'+ ++glowCount,fade=svg('radialGradient',{id,gradientUnits:'userSpaceOnUse',cx:glow.x,cy:glow.y,r:glow.r});
   fade.append(svg('stop',{offset:0,'stop-color':color,'stop-opacity':alpha}),svg('stop',{offset:1,'stop-color':color,'stop-opacity':0}));
   root.append(fade,svg('rect',{x:area.x,y:area.y,width:area.w,height:area.h,fill:`url(#${id})`,...attrs}));
  }else root.append(svg('path',width?{d:pathData(path),fill:'none',stroke:color,'stroke-width':roundMm(width),'stroke-opacity':alpha,'stroke-linejoin':'round','stroke-linecap':'round',...attrs}:{d:pathData(path),fill:color,'fill-opacity':alpha,...attrs}));
 }
}
/** 면(도련 포함) 밖으로 나간 부분은 잘라 보여 줍니다. */
function clipTo(root,area){const n=svg('svg',{x:area.x,y:area.y,width:area.w,height:area.h,viewBox:[area.x,area.y,area.w,area.h].join(' ')});root.append(n);return n;}
function drawImage(root,l){
 const image=images.get(l.image),r=g.rects[l.face];if(!image||!r)return;
 const box=imageBox(l,r);
 clipTo(root,g.areas[l.face]).append(svg('image',{href:image.url,x:box.x,y:box.y,width:box.w,height:box.h,preserveAspectRatio:'none',class:'art-image','data-layer':l.id}));
}
/** 화면 1px에 해당하는 mm. 손잡이는 표지를 얼마나 줄여 보든 같은 크기로 보입니다. */
const pixel=()=>1/(stage.getScreenCTM()?.a||3);
const boxPoints=(l,r,pad=0)=>{const c=shapeCenter(l,r),a=l.rotate*Math.PI/180;return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{const x=i*(l.width/2+pad),y=j*(l.height/2+pad);return [c.x+x*Math.cos(a)-y*Math.sin(a),c.y+x*Math.sin(a)+y*Math.cos(a)].map(roundMm);});};
function drawShape(root,l){
 const r=g.rects[l.face];if(!r||r.w<=0)return;
 const n=svg('g',{class:'art-shape','data-layer':l.id}),px=pixel(),grip=coarse?22:14;
 for(const p of shapePaths(l,r)){
  const d=pathData(p.path);n.append(svg('path',p.width?{d,fill:'none',stroke:p.color,'stroke-width':p.width,'stroke-linecap':'round','stroke-linejoin':'round'}:{d,fill:p.color}));
  // 테두리 모양은 안쪽의 글자를 가리지 않도록 선 둘레만 잡히게 합니다.
  if(SHAPES[l.shape].open)n.append(svg('path',{d,fill:'none',stroke:'#000','stroke-opacity':0,'stroke-width':Math.max(p.width,grip*px),'pointer-events':'stroke'}));
 }
 if(!SHAPES[l.shape].open)n.append(svg('polygon',{points:boxPoints(l,r,Math.max(0,(grip*px-Math.min(l.width,l.height))/2)).join(' '),fill:'#000','fill-opacity':0,'pointer-events':'all'}));
 clipTo(root,g.areas[l.face]).append(n);
}
function drawText(root,l,r=g.rects[l.face]){
 if(!r||r.w<=0||!l.text)return;
 const t=textRuns(l,r),node=svg('text',{'font-family':FONTS[l.font],'font-size':t.size,'font-weight':l.bold?'700':'400','letter-spacing':t.vertical?'0':t.size*(l.tracking||0)/100,fill:l.color,'text-anchor':({left:'start',center:'middle',right:'end'})[t.vertical?'center':l.align],class:'art-text','data-layer':l.id});
 if(t.rotate)node.setAttribute('transform',`rotate(90 ${t.x} ${t.y})`);
 for(const run of t.runs)node.append(svg('tspan',{x:run.x,y:run.y},run.text.replace(/ /g,'\u00a0')||'\u00a0'));
 root.append(node);
}
function guide(root,r,color){if(!r||r.w<=0||r.h<=0)return;root.append(svg('rect',{x:r.x,y:r.y,width:r.w,height:r.h,fill:'none',stroke:color,'stroke-width':.45,'stroke-dasharray':'2 1',class:'guide','pointer-events':'none'}));}
function draw(){
 const root=$('cover-svg');root.replaceChildren();
 const focus=previewFace==='all'?null:g.areas[previewFace],view=focus||{x:0,y:0,w:g.viewWidth,h:g.totalHeight};
 root.setAttribute('viewBox',[view.x,view.y,view.w,view.h].join(' '));root.setAttribute('width',view.w+'mm');root.setAttribute('height',view.h+'mm');root.style.setProperty('--ratio',view.w/view.h);
 root.classList.toggle('face-focused',!!focus);
 for(const face of ['back','front','spine'])if(g.areas[face]&&(!focus||face===previewFace))drawTemplate(root,state[face+'Template'],face);
 for(const l of state.layers)if(shownLayer(l))(l.type==='text'?((root,l)=>drawText(clipTo(root,g.areas[l.face]),l)):({image:drawImage,shape:drawShape})[l.type])(root,l);
 if($('show-guides').checked){
  if(focus)guide(root,g.rects[previewFace],'#dc2626');
  else for(const p of g.pages)guide(root,{x:p.x+g.b,y:g.b,w:g.trimWidth,h:g.h},'#dc2626');
  for(const face of ['front','back']){const r=g.rects[face];if(r&&(!focus||previewFace===face))guide(root,{x:r.x+g.m,y:r.y+g.m,w:r.w-2*g.m,h:r.h-2*g.m},'#147d54');}
  if(!focus||previewFace==='spine')guide(root,g.spineRect,'#2563eb');
 }
 drawSelection(root);
}
/** 고른 항목의 네모 틀(mm): 가운데, 크기, 각도 */
function frameOf(l){
 const r=g?.rects[l.face];if(!r||r.w<=0||!shownLayer(l))return null;
 if(l.type==='shape')return {...shapeCenter(l,r),w:l.width,h:l.height,turn:l.rotate};
 const b=layerBox(l);return b&&{x:b.x+b.w/2,y:b.y+b.h/2,w:b.w,h:b.h,turn:0};
}
// 고른 항목의 틀과 손잡이. 화면에만 보이고 인쇄 파일에는 들어가지 않습니다.
function drawSelection(root){
 const l=current(),f=l&&frameOf(l);if(!f)return;
 const px=pixel(),sw=f.w/px,sh=f.h/px,pad=size=>Math.max(4,((coarse?34:22)-size)/2)*px,w=f.w/2+pad(sw),h=f.h/2+pad(sh),n=svg('g',{class:'selection',transform:`translate(${f.x} ${f.y}) rotate(${f.turn})`});
 n.append(svg('rect',{x:-w,y:-h,width:2*w,height:2*h,fill:'none','pointer-events':'none',stroke:'#ffffff','stroke-width':3*px,'stroke-opacity':.8}),svg('rect',{x:-w,y:-h,width:2*w,height:2*h,fill:'none','pointer-events':'none',stroke:'#7c3aed','stroke-width':1.5*px}));
 // 올린 표지는 원래 크기를 지키는 것이 중요하므로 손잡이 대신 오른쪽 크기 조절만 씁니다.
 if(!l.own){
  const shape=l.type==='shape',flat=shape&&sh<24,thin=shape&&sw<24,spots=[];
  if(!(flat!==thin))spots.push([-1,-1],[1,-1],[1,1],[-1,1]);
  if(shape&&!thin&&(flat||sh>70))spots.push([-1,0],[1,0]);
  if(shape&&!flat&&(thin||sw>70))spots.push([0,-1],[0,1]);
  const reach=Math.min(coarse?20:12,Math.max(8,Math.min(Math.max(sw,24),Math.max(sh,24))*.35))*px;
  const knob=(x,y,name,attrs)=>{const k=svg('g',{'data-handle':name,...attrs});k.append(svg('circle',{cx:x,cy:y,r:reach,fill:'#000','fill-opacity':0}),svg('circle',{cx:x,cy:y,r:(coarse?7:5.5)*px,fill:'#ffffff',stroke:'#7c3aed','stroke-width':1.8*px}));n.append(k);};
  for(const [i,j] of spots){const side=(Math.round((Math.atan2(j,i)*180/Math.PI+f.turn)/45)%4+4)%4;knob(i*w,j*h,'size',{'data-x':i,'data-y':j,style:'cursor:'+['ew','nwse','ns','nesw'][side]+'-resize'});}
  if(shape){
   // 돌리기 손잡이는 위쪽에 두되, 표지 밖으로 나가면 아래쪽에 둡니다.
   const a=f.turn*Math.PI/180,off=h+26*px,up=f.y-off*Math.cos(a)>0&&f.x+off*Math.sin(a)>0&&f.x+off*Math.sin(a)<g.viewWidth?-1:1;
   n.prepend(svg('line',{x1:0,x2:0,y1:up*h,y2:up*off,stroke:'#7c3aed','stroke-width':1.5*px}));knob(0,up*off,'turn',{style:'cursor:grab'});
  }
 }
 root.append(n);
}
/** 항목이 실제로 보이는 상자(mm). 그려져 있지 않으면 null */
function layerBox(l){
 const r=g?.rects[l.face];if(!r||r.w<=0||!shownLayer(l))return null;
 if(l.type==='image')return imageBox(l,r);
 if(l.type==='shape')return shapeBox(l,r);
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
function inspect(target=previewFace){
 const warnings=[],stops=[];
 for(const l of [...state.layers].reverse()){
  if(!faceAvailable(l.face)||(target!=='all'&&l.face!==target&&l.face!=='all'))continue;
  const r=g.rects[l.face];if(!r||r.w<=0)continue;
  if(l.type==='image'){
   const image=images.get(l.image);if(!image)continue;
   if(l.own){
    const check=target!=='all'&&l.face===target?{...g,areas:{...g.areas,[target]:{x:r.x-g.b,y:0,w:r.w+2*g.b,h:g.totalHeight}}}:g;
    if(!coversArea(l,check))warnings.push('직접 올린 표지가 도련까지 채우지 않습니다. 가장자리에 색이나 그림이 있으면 흰 테두리가 보일 수 있습니다.');
    const gap=l.face==='all'&&state.mode==='spread'&&image.mm&&Math.abs(l.width-image.mm.w)<.1?ownSpineGap(g,image.mm):0;
    if(Math.abs(gap)>1)warnings.push(`올린 파일의 책등이 계산한 책등(${g.spine}mm)보다 ${Math.abs(gap).toFixed(1)}mm ${gap>0?'넓':'좁'}습니다. 파일의 책등 두께를 확인해 주세요.`);
   }
   if(!image.pixels)continue;const dpi=imageDpi(l,image.pixels);
   if(dpi<300)warnings.push(`"${l.name}" 사진은 이 크기에서 흐리게 인쇄될 수 있습니다. (${dpi}dpi, 300dpi 이상 권장)`);continue;
  }
  if(l.type==='shape'){
   // 재단선에 닿는 모양이 도련까지 이어지지 않으면 가장자리에 흰 줄이 남습니다.
   const b=shapeBox(l,r),a=g.areas[l.face],short=(inside,outer)=>outer&&inside<.5&&inside>.3-g.b;
   if(g.b>=1&&b.w>5&&b.h>5&&[[b.x-r.x,a.x<r.x],[r.x+r.w-b.x-b.w,a.x+a.w>r.x+r.w+.01],[b.y-r.y,true],[r.y+r.h-b.y-b.h,true]].some(v=>short(...v)))warnings.push(`${faces[l.face]} "${layerName(l)}" 모양이 잘리는 선에 걸쳐 있습니다. 가장자리까지 색을 채우려면 빨간 선 밖으로 끝까지 넓혀 주세요.`);
   continue;
  }
  if(!l.text.trim())continue;
  if(isSample(l))stops.push([l.id,`${faces[l.face]}에 예시 문구가 남아 있습니다. 내용을 바꾸거나 삭제해 주세요.`]);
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
const sameFace=(a,b)=>a.face===b.face||a.face==='all'||b.face==='all';
/** 겹치는 순서에서 바로 앞(1)이나 뒤(-1)에 있는 항목의 자리 */
function neighbour(l,step){for(let i=state.layers.indexOf(l)+step;i>=0&&i<state.layers.length;i+=step)if(visibleFace(state.layers[i].face)&&sameFace(state.layers[i],l))return i;return -1;}
function renderLayers(){
 const visible=state.layers.filter(shownLayer).reverse();
 if(!visible.some(l=>l.id===selected))selected=null;
 $('layer-list').replaceChildren(...visible.map(l=>{
  const row=document.createElement('div'),button=document.createElement('button'),del=document.createElement('button');row.className='layer-row';
  button.type=del.type='button';button.className='layer-select';button.textContent=faces[l.face]+' · '+layerName(l);button.setAttribute('aria-pressed',String(selected===l.id));button.onclick=()=>{selected=l.id;render();};
  if(l.type==='shape'){const dot=document.createElement('i');dot.className='layer-dot';dot.style.background=l.color;button.prepend(dot);}
  del.className='layer-delete danger';del.textContent='삭제';del.setAttribute('aria-label',faces[l.face]+' '+layerName(l)+' 삭제');del.onclick=()=>removeLayer(l.id);
  row.append(button,del);return row;
 }));
 const l=current(),image=l?.type==='image',shape=l?.type==='shape',list=$('layer-list'),row=list.querySelector('[aria-pressed="true"]')?.parentElement;
 if(row&&(row.offsetTop<list.scrollTop+list.offsetTop||row.offsetTop+row.offsetHeight>list.scrollTop+list.offsetTop+list.clientHeight))list.scrollTop=row.offsetTop-list.offsetTop;
 for(const b of $('quick-bar').querySelectorAll('button'))b.disabled=!l||!!b.dataset.order&&neighbour(l,Number(b.dataset.order))<0;
 $('layer-empty').hidden=!!l;$('layer-editor').hidden=!l;$('text-editor').hidden=!l||image||shape;$('image-editor').hidden=!image;$('shape-editor').hidden=!shape;$('color-editor').hidden=!l||image;if(!l)return;
 for(const k of placeFields)$('layer-'+k).value=roundMm(l[k]);
 const box=layerBox(l),texts=visible.filter(x=>x.type==='text'&&x.face===l.face);
 $('align-title').textContent=faces[l.face]+' 안에서 맞추기';
 for(const b of $('layer-align').querySelectorAll('button')){const {axis,to}=b.dataset;b.disabled=!box||l.face==='spine'&&axis==='x'&&to!=='center';b.setAttribute('aria-pressed',String(!!box&&Math.abs(alignShift(g,l.face,box,axis,to))<.1));}
 $('align-all').hidden=image||shape||texts.length<2;$('align-all').textContent=faces[l.face]+' 글자 모두 가운데로';
 const r=g.rects[l.face];
 if(image){
  const pixels=images.get(l.image)?.pixels;$('image-face').value=l.face;$('image-width').min=l.face==='spine'?.1:5;$('image-width').step=l.face==='spine'?.1:1;$('image-width').max=Math.ceil(Math.max(r.w*2,l.width));$('image-width').value=l.width;
  $('image-actual').hidden=!images.get(l.image)?.mm;
  $('image-info').textContent=`가로 ${Math.round(l.width)}mm × 세로 ${Math.round(l.width*l.ratio)}mm`+(pixels?` · 해상도 ${imageDpi(l,pixels)}dpi`:'');$('image-face-label').hidden=MODES[state.mode].faces.length<2;return;
 }
 $('layer-color').value=l.color;for(const b of $('color-swatches').children)b.setAttribute('aria-pressed',String(b.dataset.color===l.color.toLowerCase()));
 if(shape){
  const s=SHAPES[l.shape];
  $('shape-face').value=l.face;$('shape-face-label').hidden=MODES[state.mode].faces.length<2;
  $('second-color').hidden=!s.twoTone;$('shape-color2').value=l.color2||softColor(l.color);$('shape-color2-auto').disabled=!l.color2;
  $('shape-size').max=Math.ceil(Math.max(Math.min(g.w,g.h)*1.5,l.width));$('shape-size').value=l.width;$('shape-width').value=roundMm(l.width);$('shape-height').value=roundMm(l.height);
  $('shape-rotate').value=$('shape-angle').value=Math.round(l.rotate);$('shape-flip').setAttribute('aria-pressed',String(l.flip));
  $('shape-weight-label').hidden=!s.stroked;$('shape-weight').value=l.weight;return;
 }
 $('writing-control').hidden=l.face!=='spine';
 for(const k of textFields)if(k==='bold')$('layer-bold').checked=l.bold;else{const v=String(k==='text'?source(l):l[k]??0);if($('layer-'+k).value!==v)$('layer-'+k).value=v;}
}
function render(){
 $('undo').disabled=!history.length;$('redo').disabled=!future.length;
 try{g=coverGeometry(state);}catch(e){g=null;syncControls();$('cover-svg').replaceChildren();$('cover-warning').textContent=e.message;$('download-pdf').disabled=$('attach-pdf').disabled=true;return;}
 syncControls();
 $('sheet-count').textContent=g.sheets;$('spine-width').textContent=g.spine;$('cover-dimensions').textContent=previewFace==='all'?`${g.totalWidth} × ${g.totalHeight} mm (도련 포함)`:(()=>{const r=g.rects[previewFace],p=coverExportPages(g,previewFace)[0];return `${r.w} × ${r.h} mm · PDF ${p.w} × ${p.h} mm (도련 포함)`;})();
 draw();renderLayers();
 const report=inspect();$('cover-warning').textContent=[...report.warnings,...fontErrors].join('\n');
 $('download-pdf').disabled=$('attach-pdf').disabled=busy||!templateKeys().every(k=>TEMPLATES.includes(state[k])||designOf(state[k])||assets.has(state[k]));
 for(const b of $('template-gallery').children)b.setAttribute('aria-pressed',String(templateKeys().every(k=>state[k]===b.dataset.template)));
 for(const l of state.layers)if(l.type==='text'&&!loadedFont(l.font,l.bold)&&!fontErrors.size)loadCoverFont(l.font,l.bold).then(()=>{if(!drag)place();scheduleRender();},e=>{fontErrors.add(e.message);scheduleRender();});
}
let scheduled=false;
function scheduleRender(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;if(!drag)render();});}

const button=(text,data={})=>{const b=document.createElement('button');b.type='button';b.textContent=text;Object.assign(b.dataset,data);return b;};
const card=(url,text,data)=>{const b=button('',data),img=document.createElement('img'),name=document.createElement('span');img.src=url;img.alt='';img.draggable=false;name.textContent=text;b.append(img,name);return b;};
function buildShapes(){
 const show=()=>{
  for(const b of $('shape-groups').children)b.setAttribute('aria-pressed',String(b.dataset.group===group));
  $('shape-gallery').replaceChildren(...SHAPE_GROUPS[group].map(id=>{const b=card(shapeThumbnail(id),SHAPES[id].name,{shape:id});b.draggable=true;b.title='누르면 표지에 들어갑니다';b.onclick=()=>addShape(id);b.ondragstart=e=>{e.dataTransfer.setData('text/x-cover-shape',id);e.dataTransfer.effectAllowed='copy';};return b;}));$('shape-gallery').scrollTop=0;
 };
 $('shape-groups').replaceChildren(...Object.keys(SHAPE_GROUPS).map(k=>{const b=button(k,{group:k});b.onclick=()=>{group=k;show();};return b;}));show();
 $('color-swatches').replaceChildren(...Object.entries(COLORS).map(([name,color])=>{const b=button('',{color});b.style.background=color;b.title=name;b.setAttribute('aria-label',name);b.onclick=()=>{const l=current();if(l)change(()=>{l.color=color;});};return b;}));
}
// 매장에서 등록한 디자인이 있을 때만 보입니다.
function rebuildGallery(){
 const entries=[{id:'plain',name:'바탕색만'},...catalog];$('registered-designs').hidden=!catalog.length;
 for(const key of ['frontTemplate','backTemplate'])$(key).replaceChildren(...entries.map(entry=>new Option(entry.name,entry.id)));
 $('template-gallery').replaceChildren(...entries.map(entry=>{
  const b=entry.url?card(entry.url,entry.name,{template:entry.id}):button(entry.name,{template:entry.id});if(entry.category)b.title=entry.category;
  b.onclick=()=>change(()=>{for(const f of targetFaces())if(f!=='spine')state[f+'Template']=entry.id;});return b;
 }));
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
 const before=source(l).replace(/\n/g,' '),write=(x,value)=>{x.text=value;if(x.spot)x.flow=value;};
 if(l.face==='spine')state.linkSpineText=false;
 if(state.linkSpineText&&l.face==='front'&&before.trim())for(const s of state.layers)if(s.face==='spine'&&s.type==='text'&&(source(s)===before||l.id==='title'&&s.id==='spine'||l.id==='org'&&s.id==='spine-org'))write(s,text.replace(/\n/g,' '));
 write(l,text);
}
// 글자는 치는 동안 바로 보여 주고, 실행 취소는 한 번에 되돌립니다.
$('layer-text').addEventListener('input',()=>{const l=current();if(l?.type!=='text')return;if(!typing){snapshot();typing=true;}setText(l,$('layer-text').value);place();render();});
for(const type of ['change','blur'])$('layer-text').addEventListener(type,()=>{typing=false;});
for(const k of [...textFields,...placeFields].filter(k=>k!=='text'))$('layer-'+k).addEventListener('change',()=>{
 const l=current(),el=$('layer-'+k);if(!l)return;const v=k==='bold'?el.checked:el.type==='number'?Number(el.value):el.value;
 if(el.type==='number'&&(el.value===''||!Number.isFinite(v)||v<Number(el.min)||v>Number(el.max))){msg('입력 범위를 확인해 주세요.',true);render();return;}
 // 책등 글자는 크기나 방향을 바꿔도 책등 안에서 좌우 위치를 지킵니다.
 change(()=>{
  const before=l.type==='text'&&l.face==='spine'&&k!=='x'&&k!=='y'&&g&&(k==='size'||!placed(l))?layerBox(l):null;
  // 디자인이 놓은 책등 글자는 제목과 이름의 방향을 함께 바꿉니다.
  if(k==='writing'&&placed(l))for(const s of state.layers)if(s.face==='spine'&&placed(s))s.writing=v;
  l[k]=v;
  if(before){draw();const after=layerBox(l);if(after)shift(l,'x',before.x+before.w/2-after.x-after.w/2);}
 });
});
for(const b of $('layer-align').querySelectorAll('button[data-to]'))b.onclick=()=>{const l=current();if(l&&g)change(()=>alignLayer(l,b.dataset.axis,b.dataset.to));};
$('align-all').onclick=()=>{const face=current()?.face;if(face&&g)change(()=>{for(const l of state.layers)if(l.type==='text'&&l.face===face){if(face!=='spine')alignLayer(l,'x','center');else{const box=layerBox(l);if(box)shift(l,'x',alignShift(g,face,box,'x','center'));}}});};
$('show-guides').onchange=render;
for(const b of $('cover-face-tabs').children)b.onclick=()=>{previewFace=b.dataset.face;if(previewFace!=='all'){$('add-face').value=previewFace;$('own-face').value=previewFace;}else $('own-face').value='auto';selected=null;render();};
$('export-face').onchange=()=>{exportFace=$('export-face').value;};
$('link-spine').onchange=()=>change(()=>{state.linkSpineText=$('link-spine').checked;if(state.linkSpineText)for(const [id,partner] of [['title','spine'],['org','spine-org']]){const a=state.layers.find(l=>l.id===id),b=state.layers.find(l=>l.id===partner);if(a&&b){b.text=flat(source(a));if(b.spot)b.flow=b.text;}}});

const full=()=>state.layers.length>=MAX_LAYERS&&(msg(`글자, 사진, 모양은 모두 ${MAX_LAYERS}개까지 넣을 수 있습니다.`,true),true);
/** 새 사진과 모양은 맨 위에 모여 있는 글자들 바로 아래에 넣어 글자를 가리지 않게 합니다. */
function insertUnderText(l){let i=state.layers.length;while(i&&state.layers[i-1].type==='text')i--;state.layers.splice(i,0,l);}
/** 면 위쪽에 모인 글자들의 상자. which가 title이면 가장 큰 글자만 잽니다. */
function titleBox(face,which){
 const r=g.rects[face],texts=state.layers.filter(l=>l.type==='text'&&l.face===face&&l.text.trim()).sort((a,b)=>b.size-a.size),main=texts[0]&&layerBox(texts[0]);if(!main)return null;
 let {x,y,w,h}=main;if(which==='all')for(const l of texts.slice(1)){const b=layerBox(l);if(!b||Math.max(y+h,b.y+b.h)-Math.min(y,b.y)>r.h*.3)continue;const x2=Math.max(x+w,b.x+b.w),y2=Math.max(y+h,b.y+b.h);x=Math.min(x,b.x);y=Math.min(y,b.y);w=x2-x;h=y2-y;}
 return {x,y,w,h};
}
function addShape(id,spot){
 if(!g||!id.startsWith('ed-')||!Object.hasOwn(SHAPES,id)||full())return;
 const face=spot?.face||$('add-face').value,l=newShape(crypto.randomUUID(),id,face),s=SHAPES[id],r=g.rects[face],a=g.areas[face];if(!r||r.w<=0){msg('책등이 없어 책등에는 넣을 수 없습니다.',true);return;}
 change(()=>{
  const design=designOf(state[face+'Template']);
  if(design){const colors=faceDesignState(state,face);l.color=face==='spine'?inkOn(colors.designMain):colors.designMain;if(s.twoTone)l.color2=colors.designPoint;}
  const scale=w=>{l.height=roundMm(l.height*w/l.width);l.width=roundMm(w);};
  const put=p=>{l.width=roundMm(p.width);l.height=roundMm(p.height);l.flip=!!p.flip;l.x=clamp((p.cx-r.x)/r.w*100);l.y=clamp((p.cy-r.y)/r.h*100);};
  // 책등에 넣는 색면은 앞표지와 같은 높이로 이어지게 합니다.
  if(face==='spine'&&s.fill?.includes('w'))put({...edgePlacement(id,g.areas.front),width:a.w,cx:a.x+a.w/2});
  else if(face==='spine')scale(Math.max(1,Math.min(l.width,r.w*.7)));
  else if(s.page){const gap=g.m*.7;l.width=roundMm(r.w-2*gap);l.height=roundMm(r.h-2*gap);}
  else if(s.at)put(edgePlacement(id,a,face==='back'));
  else if(s.wrap&&!spot&&titleBox(face,s.wrap))put(wrapPlacement(id,titleBox(face,s.wrap),r,g.m));
  else{
   scale(Math.min(l.width,(r.w-2*g.m)*.95,r.h*.7*l.width/l.height));
   if(spot){l.x=clamp((spot.x-r.x)/r.w*100);l.y=clamp((spot.y-r.y)/r.h*100);}
   else{l.y=s.wrap?36:62;while(state.layers.some(o=>o.type==='shape'&&o.face===face&&Math.abs(o.x-l.x)<1&&Math.abs(o.y-l.y)<1)&&l.x<90){l.x+=4;l.y=clamp(l.y+3);}}
  }
  insertUnderText(l);selected=l.id;
 });
 msg('');
}
$('add-text').onclick=()=>{
 if(full())return;
 change(()=>{const face=$('add-face').value;selected=crypto.randomUUID();state.layers.push({id:selected,type:'text',face,text:'새 문구',font:'sans',size:14,color:'#1f2933',align:'center',bold:false,tracking:0,x:50,y:55,lineHeight:1.25,writing:face==='spine'?'vertical':'rotated'});});
 $('layer-text').focus();$('layer-text').select();
};
$('add-image').onchange=async()=>{
 const file=$('add-image').files[0];$('add-image').value='';if(!file)return;
 if(full())return;
 try{
  msg('사진을 읽는 중입니다…');const image=await readCoverImage(file,file.name),id=crypto.randomUUID();images.set(id,image);
  change(()=>{
   const face=$('add-face').value,r=g?.rects[face]||{w:state.width,h:state.height},ratio=image.pixels.h/image.pixels.w;
   selected=crypto.randomUUID();insertUnderText({id:selected,type:'image',face,image:id,name:image.name,ratio,width:roundMm(Math.max(.1,Math.min(r.w*.6,r.h*.5/ratio))),x:50,y:65});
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
   state.layers=state.layers.filter(l=>!(l.own&&covered.has(l.face))&&!(l.type==='text'&&covered.has(l.face)&&isSample(l)));
   for(const p of placed){const file=files[p.file],id=crypto.randomUUID(),{fit,...place}=ownPlacement(g,p.face,file);images.set(id,file);fits.push(fit);const key=crypto.randomUUID();if(p===placed[0])selected=key;state.layers.unshift({id:key,type:'image',own:true,face:p.face,image:id,name:file.name,ratio:file.ratio,...place,x:clamp(place.x),y:clamp(place.y)});}
   for(const face of ['front','back','spine'])if(covered.has(face)){state[face+'Template']='plain';state[face+'Color']='#ffffff';delete state.faceColors[face];delete state.faceBackgrounds[face];if(face==='spine')state.faceColors.spine={};}
  });
  const where=placed.map(p=>faces[p.face]).join(', '),how=fits.includes('contain')?'파일 비율이 표지와 달라 전체가 보이게 넣었습니다. 크기를 조절하거나 "꽉 채우기"를 눌러 주세요.':fits.includes('fill')?'표지 크기에 맞춰 넣었습니다.':'원래 크기 그대로 넣었습니다.';
  msg(`${where}에 올린 표지를 배치했습니다. ${how}${total>2?` ${total}쪽 가운데 ${placed.length>1?'첫 쪽과 마지막 쪽':'한 쪽'}만 썼습니다.`:''}`);
 }catch(e){console.warn(e);msg(/[가-힣]/.test(e.message)?e.message:'표지 파일을 읽지 못했습니다. 다른 파일로 시도해 주세요.',true);}
};
$('image-actual').onclick=()=>{const l=current(),mm=images.get(l?.image)?.mm;if(mm)change(()=>{l.width=roundMm(mm.w);l.x=l.y=50;});};
function moveBehind(l){state.layers=[l,...state.layers.filter(x=>x!==l)];}
function fill(l){const p=fillPlacement(g,l.face,l.ratio);l.width=p.width;l.x=clamp(p.x);l.y=clamp(p.y);moveBehind(l);}
$('image-face').onchange=()=>{const l=current();if(l&&g)change(()=>{l.face=$('image-face').value;if(l.face==='all')fill(l);else l.width=Math.min(l.width,roundMm(g.rects[l.face].w*2));});};
/** 막대를 움직이는 동안 바로 보여 주고, 실행 취소는 한 번에 되돌립니다. */
function slide(id,type,apply){
 $(id).addEventListener('input',()=>{const l=current();if(l?.type!==type)return;if(sliding!==id){snapshot();sliding=id;}apply(l,Number($(id).value));render();});
 $(id).addEventListener('change',()=>{sliding='';});
}
slide('image-width','image',(l,v)=>{l.width=v;});
slide('shape-size','shape',(l,v)=>{l.height=roundMm(Math.max(.5,l.height*v/l.width));l.width=v;});
slide('shape-rotate','shape',(l,v)=>{l.rotate=v;});
slide('shape-weight','shape',(l,v)=>{l.weight=v;});
for(const [id,key] of [['shape-width','width'],['shape-height','height'],['shape-angle','rotate']])$(id).addEventListener('change',()=>{
 const l=current(),el=$(id),v=Number(el.value);if(l?.type!=='shape')return;
 if(el.value===''||!Number.isFinite(v)||v<Number(el.min)||v>Number(el.max)){msg('입력 범위를 확인해 주세요.',true);render();return;}
 change(()=>{l[key]=v;});
});
const turned=v=>{const a=((v%360)+360)%360;return a>180?a-360:a;};
$('shape-turn').onclick=()=>{const l=current();if(l?.type==='shape')change(()=>{l.rotate=turned(l.rotate+90);});};
$('shape-flip').onclick=()=>{const l=current();if(l?.type==='shape')change(()=>{l.flip=!l.flip;});};
$('shape-face').onchange=()=>{const l=current(),face=$('shape-face').value,r=g?.rects[face];if(l?.type==='shape'&&r?.w>0)change(()=>{l.face=face;if(face==='spine'&&l.width>r.w){l.height=roundMm(Math.max(.5,l.height*r.w*.7/l.width));l.width=roundMm(r.w*.7);l.x=50;}});else render();};
$('shape-color2').onchange=()=>{const l=current();if(l?.type==='shape')change(()=>{l.color2=$('shape-color2').value;});};
$('shape-color2-auto').onclick=()=>{const l=current();if(l?.type==='shape')change(()=>{l.color2='';});};
function duplicate(){
 const l=current(),r=l&&g?.rects[l.face];if(!r||full())return;
 change(()=>{const twin={...copy(l),id:crypto.randomUUID()};delete twin.own;if(l.face!=='spine')twin.x=clamp(l.x+(l.x>85?-8:8)*100/r.w);twin.y=clamp(l.y+(l.y>85?-8:8)*100/r.h);state.layers.splice(state.layers.indexOf(l)+1,0,twin);selected=twin.id;});
}
function reorder(to){
 const l=current(),step=['front','up'].includes(to)?1:-1;if(!l||neighbour(l,step)<0)return;
 change(()=>{
  let i=neighbour(l,step);if(to==='front')i=state.layers.length-1;if(to==='back')i=0;
  const under=state.layers.findLastIndex(x=>x.own&&x!==l&&sameFace(x,l)); // 직접 올린 표지 뒤로 숨지 않게 합니다.
  const rest=state.layers.filter(x=>x!==l);if(to==='back'&&under>=0&&under<state.layers.indexOf(l))i=under+1;rest.splice(i,0,l);state.layers=rest;
 });
}
$('copy-layer').onclick=duplicate;for(const b of $('quick-bar').querySelectorAll('[data-to]'))b.onclick=()=>reorder(b.dataset.to);
$('edit-jump').onclick=()=>$('content-panel').scrollIntoView({behavior:'smooth'});
$('image-fill').onclick=()=>{const l=current();if(l?.type==='image'&&g)change(()=>fill(l));};
function removeLayer(id){if(!state.layers.some(l=>l.id===id))return;change(()=>{state.layers=state.layers.filter(l=>l.id!==id);if(selected===id)selected='';});}
$('remove-text').onclick=()=>removeLayer(selected);
function nudge(dx,dy){const l=current(),r=l&&g?.rects[l.face];if(!r||r.w<=0)return;l.x=clamp(l.x+dx*100/r.w);l.y=clamp(l.y+dy*100/r.h);}
for(const b of $('layer-move').querySelectorAll('button'))b.onclick=()=>{if(current())change(()=>nudge(Number(b.dataset.dx)*.5,Number(b.dataset.dy)*.5));};
$('undo').onclick=()=>{if(!history.length)return;nudged=0;future.push(copy(state));state=history.pop();render();};
$('redo').onclick=()=>{if(!future.length)return;history.push(copy(state));state=future.pop();render();};
// 단축키: 입력 칸에서 글을 쓰는 동안에는 쓰지 않습니다.
document.addEventListener('keydown',e=>{
 if(e.isComposing||busy||drag||$('design-dialog').open||e.target.closest('input:not([type=checkbox]):not([type=range]):not([type=color]):not([type=file]),select,textarea'))return;
 const key=e.key.toLowerCase(),command=e.ctrlKey||e.metaKey;
 if(command){const run=key==='z'?(e.shiftKey?'redo':'undo'):key==='y'?'redo':key==='d'?'copy-layer':'';if(run){e.preventDefault();$(run).click();}return;}
 if(e.altKey||!current()||e.target.closest('input,.template-gallery,.layer-list'))return;
 if(key==='delete'||key==='backspace'){e.preventDefault();removeLayer(selected);return;}
 if(key==='escape'){selected=null;render();return;}
 const step={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[key];if(!step)return;
 e.preventDefault();if(Date.now()-nudged>800)snapshot();nudged=Date.now();nudge(...step.map(v=>v*(e.shiftKey?5:.5)));render();
});

function position(event){const p=stage.createSVGPoint();p.x=event.clientX;p.y=event.clientY;return p.matrixTransform(stage.getScreenCTM().inverse());}
const faceAt=p=>['spine','front','back'].find(f=>{const a=visibleFace(f)&&g?.areas[f];return a&&a.w>0&&p.x>=a.x&&p.x<=a.x+a.w&&p.y>=a.y&&p.y<=a.y+a.h;});
/** 틀의 각도로 되돌린 좌표 */
const unturn=(x,y,turn)=>{const a=-turn*Math.PI/180;return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)];};
stage.addEventListener('pointerdown',e=>{
 if(drag||!g||e.button)return;
 stage.focus({preventScroll:true}); // 입력하던 값을 먼저 적용한 뒤 다른 항목을 고릅니다.
 const p=position(e),node=e.target.closest('[data-layer],[data-handle]'),handle=node?.dataset.handle;let l=handle?current():node&&state.layers.find(x=>x.id===node.dataset.layer),empty=false;
 if(!l){
  // 고른 항목의 틀 안쪽 빈 곳을 잡아도 옮겨지고, 그냥 누르기만 하면 선택이 풀립니다.
  const chosen=current(),f=chosen&&frameOf(chosen),[x,y]=f?unturn(p.x-f.x,p.y-f.y,f.turn):[];empty=true;
  if(f&&Math.abs(x)<=f.w/2&&Math.abs(y)<=f.h/2)l=chosen;
  else{const face=faceAt(p);if(face)$('add-face').value=face;selected=null;render();return;}
 }
 const r=g.rects[l.face];if(!r||!r.w)return;
 e.preventDefault();selected=l.id;
 drag={id:l.id,kind:handle||'move',empty,start:p,from:copy(l),cx:r.x+r.w*l.x/100,cy:r.y+r.h*l.y/100,box:layerBox(l),frame:frameOf(l),dir:[Number(node?.dataset.x)||0,Number(node?.dataset.y)||0],moved:false};
 stage.setPointerCapture(e.pointerId);render();
});
function moveLayer(l,p){
 const near=Math.min(6,8*pixel()),magnet=drag.box&&$('snap-center').checked,stuck=[],to={x:drag.cx+p.x-drag.start.x,y:drag.cy+p.y-drag.start.y};
 // 가운데가 반대쪽 표지로 넘어가면 그 면의 항목이 됩니다.
 if(!l.own&&['front','back'].includes(l.face)){const next=(previewFace==='all'?['front','back']:[]).find(f=>{const r=visibleFace(f)&&g.rects[f];return r&&to.x>=r.x&&to.x<=r.x+r.w;});if(next)l.face=next;}
 const r=g.rects[l.face],a=g.areas[l.face];
 for(const [axis,size,start] of [['x','w',drag.cx],['y','h',drag.cy]]){
  let snap=false;
  if(magnet){
   // 자석: 화면에서 8px(최대 6mm) 안으로 다가오면 면의 정중앙에, 사진과 모양은 도련 끝에도 붙습니다.
   const move=to[axis]-start,box=drag.box,center=alignShift(g,l.face,box,axis,'center')-move,spots=[[center,r[axis]+r[size]/2]];
   if(l.type!=='text'&&Math.abs(center)>near)spots.push([a[axis]-box[axis]-move,a[axis]],[a[axis]+a[size]-box[axis]-box[size]-move,a[axis]+a[size]]);
   const best=spots.sort((m,n)=>Math.abs(m[0])-Math.abs(n[0]))[0];if(Math.abs(best[0])<=near){to[axis]+=best[0];stuck.push([axis,best[1]]);snap=true;}
  }
  l[axis]=clamp((to[axis]-r[axis])/r[size]*100,snap?2:1);
 }
 draw();
 for(const [axis,at] of stuck)stage.append(svg('line',{...(axis==='x'?{x1:at,x2:at,y1:r.y,y2:r.y+r.h}:{x1:r.x,x2:r.x+r.w,y1:at,y2:at}),stroke:'#d6249f','stroke-width':.8,class:'snap-line','data-axis':axis,'pointer-events':'none'}));
}
/** 잡은 손잡이의 반대쪽은 그대로 두고 크기를 바꿉니다. 모서리는 비율을 지키고, 변은 그 방향으로만 늘입니다. */
function resizeLayer(l,p){
 const {frame:f,from,dir:[i,j]}=drag,r=g.rects[l.face],[dx,dy]=unturn(p.x-drag.start.x,p.y-drag.start.y,f.turn);
 let w=f.w,h=f.h;
 if(i&&j){const k=Math.max(.02,((w+i*dx)*w+(h+j*dy)*h)/(w*w+h*h));w*=k;h*=k;}else if(i)w=Math.max(1,w+i*dx);else h=Math.max(1,h+j*dy);
 if(l.type==='text'){
  l.size=Math.min(120,Math.max(4,Math.round(from.size*w/f.w*2)/2));l.x=from.x;l.y=from.y;draw();
  const box=layerBox(l);if(!box)return;
  shift(l,'x',i>0?f.x-f.w/2-box.x:f.x+f.w/2-box.x-box.w);shift(l,'y',j>0?f.y-f.h/2-box.y:f.y+f.h/2-box.y-box.h);draw();return;
 }
 const top=l.type==='shape'?1200:2000,k=Math.min(1,top/w,top/h);w*=k;h*=k;
 const a=f.turn*Math.PI/180,ox=i*(w-f.w)/2,oy=j*(h-f.h)/2;
 l.width=roundMm(Math.max(1,w));if(l.type==='shape')l.height=roundMm(Math.max(.5,h));
 l.x=clamp((f.x+ox*Math.cos(a)-oy*Math.sin(a)-r.x)/r.w*100);l.y=clamp((f.y+ox*Math.sin(a)+oy*Math.cos(a)-r.y)/r.h*100);draw();
}
function turnLayer(l,p){
 const angle=q=>Math.atan2(q.y-drag.frame.y,q.x-drag.frame.x)*180/Math.PI;let v=turned(drag.from.rotate+angle(p)-angle(drag.start));
 const right=Math.round(v/45)*45;if(Math.abs(v-right)<=3)v=turned(right);l.rotate=Math.round(v);draw();
}
stage.addEventListener('pointermove',e=>{
 const l=drag&&state.layers.find(x=>x.id===drag.id);if(!l)return;const p=position(e);
 if(!drag.moved){if(Math.hypot(p.x-drag.start.x,p.y-drag.start.y)<.5)return;snapshot();drag.moved=true;}
 ({move:moveLayer,size:resizeLayer,turn:turnLayer})[drag.kind](l,p);
 for(const k of placeFields)$('layer-'+k).value=l[k];
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(type,()=>{if(!drag)return;const {moved,empty}=drag;drag=null;for(const line of stage.querySelectorAll('.snap-line'))line.remove();if(!moved&&empty)selected=null;if(moved||empty)render();});
// 모양을 목록에서 끌어다 표지 위에 바로 놓을 수도 있습니다.
$('cover-stage').addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('text/x-cover-shape')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
$('cover-stage').addEventListener('drop',e=>{const id=e.dataTransfer.getData('text/x-cover-shape');if(!Object.hasOwn(SHAPES,id)||!g)return;e.preventDefault();const p=position(e),face=faceAt(p);addShape(id,face&&{x:p.x,y:p.y,face});});
new ResizeObserver(()=>{if(g&&!drag)draw();}).observe($('cover-stage'));

/* 디자인 고르기 창과 고른 디자인 꾸미기 */
let designGroup='all';
function designCard(design){
 const target=activeTarget(),all=target==='all',mode=all?state.mode:target;
 const view=coverGeometry({...state,mode,bleed:0,spineMode:'manual',manualSpine:Math.max(10,g?.spine||0)}),area=all?{x:0,y:0,w:view.viewWidth,h:view.totalHeight}:view.areas[target],colors={...state,...designColors(design),spineColor:design.colors[1],faceColors:{},faceBackgrounds:{front:'white',back:'white'}};
 const b=button('',{design:design.key}),name=document.createElement('span'),node=svg('svg',{viewBox:[area.x,area.y,area.w,area.h].join(' '),'aria-hidden':'true'});
 const [title,subtitle,org]=design.say,looks=Object.fromEntries(['title','subtitle','org','spine','spine-org'].map(id=>[id,{writing:'rotated',lineHeight:1.25,...designLook(design,id)}]));
 for(const face of (all?MODES[mode].faces:[target]))if(view.areas[face]?.w>0){
  drawArt(clipTo(node,view.areas[face]),designArt(design,face,view,colors),view.areas[face]);
 }
 const texts=designTexts(design,{title,subtitle,org,spine:title,'spine-org':org},looks,view,designFaceState(design,colors,'front'),measureText);
 for(const [id,t] of Object.entries(texts)){const face=id.startsWith('spine')?'spine':'front';if(all||face===target)drawText(node,{...looks[id],...t,id:'sample',face},view.rects[face]);}
 if(target==='back'){const d=backLayout(design),v={...view,rects:{...view.rects,front:view.back,spine:null}},l=designLook(d,'title'),t=designTexts(d,{title:'책 소개'},{title:l},v,designFaceState(design,colors,'back'),measureText).title;drawText(node,{...l,...t,id:'sample',face:'back'},view.back);}
 name.textContent=design.name;b.setAttribute('aria-pressed',String(targetFaces().every(f=>designOf(state[f+'Template'])===design)));b.append(node,name);b.onclick=()=>{applyDesign(design);$('design-dialog').close();};return b;
}
function showDesigns(){
 for(const b of $('design-groups').children)b.setAttribute('aria-pressed',String(b.dataset.group===designGroup));
 const q=$('design-search').value.trim().toLocaleLowerCase(),list=DESIGNS.filter(d=>(designGroup==='all'||(designGroup==='new'&&d.whiteCollection)||d.group===designGroup||d.also?.includes(designGroup))&&(!q||[d.name,DESIGN_GROUPS[d.group],...d.say].join(' ').toLocaleLowerCase().includes(q)));
 $('design-count').textContent=list.length+'종';
 $('design-list').classList.toggle('spread-gallery',activeTarget()==='all');
 $('design-list').replaceChildren(...list.map(designCard));if(!list.length){const el=document.createElement('p');el.textContent='검색 결과가 없습니다. 다른 검색어를 입력해 주세요.';$('design-list').append(el);}$('design-list').scrollTop=0;
}
function openDesigns(){if(activeTarget()==='spine'){$('design-editor').scrollIntoView({behavior:'smooth',block:'nearest'});$('design-palettes').firstChild.focus({preventScroll:true});return;}if(!g){msg('책 크기를 먼저 확인해 주세요.',true);return;}$('design-dialog-target').textContent=activeTarget()==='all'?'전체 세트 적용':faces[activeTarget()]+'만 적용';$('design-search').value='';$('design-dialog').showModal();showDesigns();
 const missing=['sans','serif'].flatMap(font=>[false,true].filter(bold=>!loadedFont(font,bold)).map(bold=>loadCoverFont(font,bold)));
 if(missing.length)Promise.allSettled(missing).then(results=>{if($('design-dialog').open&&results.some(r=>r.status==='fulfilled')){const sc=$('design-list').scrollTop;showDesigns();$('design-list').scrollTop=sc;}});
}
function applyDesign(design){
 const targets=targetFaces(),all=activeTarget()==='all',own=state.layers.some(l=>l.own&&(targets.includes(l.face)||l.face==='all'));
 change(()=>{
  const colors=designColors(design);
  if(all)Object.assign(state,colors);
  for(const face of targets){state[face+'Template']=designId(design);state.faceColors[face]={...colors};if(face==='spine')state.spineColor=colors.designMain;else if(!['white','transparent'].includes(state.faceBackgrounds[face]))state.faceBackgrounds[face]='white';}
  state.layers=state.layers.filter(l=>!(l.own&&(targets.includes(l.face)||l.face==='all'))&&!(targets.includes('front')&&l.id===photoId&&l.spot)&&!(targets.includes('front')&&l.id==='subtitle'&&isSample(l)));
  for(const l of state.layers)if(targets.includes(l.face)&&l.type==='text'&&designTextFaces[l.id]===l.face){l.flow=source(l);l.text=l.flow;Object.assign(l,lookFor(design,l.id));l.spot=[l.x,l.y,l.size,l.color];}
 });
 msg(`"${design.name}" · ${all?'전체 세트':faces[targets[0]]} 디자인 적용 완료.${own?' 기존 직접 올린 표지를 치웠습니다. 실행 취소로 복원할 수 있습니다.':''}`);
 if(matchMedia('(max-width:1100px)').matches)$('design-editor').scrollIntoView({behavior:'smooth'});
}
function setWord(field,text){
 const id=wordMap()[field],face=designTextFaces[id],design=designOf(state[face+'Template'])||targetDesign(),find=key=>state.layers.find(l=>l.id===key);
 const value=id==='title'&&!text.trim()?SAMPLE_TEXTS[0]:text;if(!id||!design)return;
 if(face==='spine')state.linkSpineText=false;
 const add=(key,value)=>{if(state.layers.length>=MAX_LAYERS)return;const color=inkOn('#ffffff'),look=lookFor(design,key);state.layers.push({id:key,type:'text',face:designTextFaces[key],text:value,flow:value,size:12,color,x:50,y:50,writing:find('spine')?.writing||'rotated',lineHeight:1.25,...look,spot:[50,50,12,color]});};
 if(!value.trim()){const partner=find(id)&&flat(source(find(id)));state.layers=state.layers.filter(l=>l.id!==id&&!(state.linkSpineText&&id==='org'&&l.id==='spine-org'&&source(l)===partner));}
 else if(find(id))setText(find(id),value);
 else add(id,value);
 if(state.linkSpineText&&face==='front'&&['title','org'].includes(id)&&value.trim()){
  const partner=id==='title'?'spine':'spine-org';if(!find(partner)&&(id==='title'||g?.spine>=5))add(partner,flat(value));
 }
}
function syncDesign(){
 const target=activeTarget(),face=target==='all'?'front':target,spine=target==='spine',design=targetDesign()||(spine?spineBase():null),bare=spine&&!designOf(state.spineTemplate);
 $('pick-title').textContent=$('design-quick').textContent=spine?'책등 색 고르기':'디자인 고르기';$('design-open').hidden=$('design-now').hidden=spine;
 $('design-clear').hidden=bare;$('design-clear').textContent=spine?'책등 색 빼기':'디자인 빼기';
 $('design-editor').hidden=!design;$('design-open').textContent=design?'다른 디자인 고르기':`완성 디자인 ${DESIGNS.length}종 보기`;if(!design)return;
 $('design-background-wrap').hidden=spine;
 const modes=[...new Set(targetFaces().filter(f=>f!=='spine'&&designOf(state[f+'Template'])).map(f=>backgroundMode(state,f)))];
 const background=modes.length===1?modes[0]:'mixed';
 $('design-background').value=background;
 $('design-background-note').textContent=background==='transparent'?'PDF에는 바탕색 없이 디자인 요소만 저장됩니다.':'';
 $('design-name').textContent=design.name;$('design-words').hidden=bare;
 $('word-title-label').textContent=face==='back'?'책 소개 제목':face==='spine'?'책등 제목':'제목';
 $('word-subtitle-label').textContent=face==='back'?'책 소개·설명':'부제목';
 $('word-org-label').textContent=face==='back'?'발행처·기관':face==='spine'?'책등 기관명':'학교·회사 이름';
 $('word-subtitle-wrap').hidden=face==='spine';$('link-spine-wrap').hidden=state.mode!=='spread';
 Object.entries(wordFields).forEach(([field,element],i)=>{const id=wordMap()[field],l=state.layers.find(x=>x.id===id),v=!l||isSample(l)?'':source(l);$(element).placeholder=face==='back'?['예: 책 소개','책의 내용을 소개해 주세요.','예: 발행처'][i]:'예: '+design.say[i];if(document.activeElement!==$(element)&&$(element).value!==v)$(element).value=v;});
 const colors=faceDesignState(state,face);if(bare)colors.designMain=state.spineColor;
 $('designMain-name').textContent=spine?'책등색':'주색';$('designPaper-name').textContent=spine?'포인트':'바탕';
 for(const k of colorFields){$(k).value=colors[k];$(k+'-label').hidden=spine?k!=='designMain'&&k!==spinePointKey(design):(k==='designPaper'&&background!=='original')||!usesColor(design,{designPaper:'paper',designMain:'main',designPoint:'point'}[k]);}
 for(const b of $('design-palettes').children)b.setAttribute('aria-pressed',String(PALETTES[b.dataset.index].slice(1).every((c,i)=>c===colors[colorFields[i]])));
 $('design-photo').hidden=!designOf(state.frontTemplate)?.slot||!['all','front'].includes(target);
}
/** 디자인 없이 색만 고른 책등이 따를 디자인. 앞표지와 같은 색 구성을 씁니다. */
const spineBase=()=>designOf(state.frontTemplate)||DESIGNS.find(d=>d.colors.length>2);
/** 디자인이 없던 책등에 색상과 포인트를 입힙니다. 글자는 자리를 지키고 색만 바탕에 맞춥니다. */
function startSpine(){
 state.faceColors.spine={...state.faceColors.spine,designMain:state.spineColor};state.spineTemplate=designId(spineBase());
 for(const l of state.layers)if(l.type==='text'&&l.face==='spine'&&l.color===inkOn(state.spineColor)){l.flow=l.text;l.spot=[-1,-1,-1,l.color];}
}
function recolor(next){
 if(activeTarget()==='spine'&&!designOf(state.spineTemplate))startSpine();
 if(activeTarget()==='all')Object.assign(state,next);
 for(const face of targetFaces()){state.faceColors[face]={...faceDesignState(state,face),...next};state.faceColors[face]=Object.fromEntries(colorFields.map(k=>[k,state.faceColors[face][k]]));if(face==='spine'&&designOf(state.spineTemplate))state.spineColor=state.faceColors[face].designMain;}
}
function buildDesigns(){
 $('design-groups').replaceChildren(...Object.entries({all:`전체 ${DESIGNS.length}`,new:'새 디자인 48종',...DESIGN_GROUPS}).map(([k,name])=>{const b=button(name,{group:k});b.onclick=()=>{designGroup=k;showDesigns();};return b;}));
 $('design-search').addEventListener('input',()=>{if($('design-search').value.trim())designGroup='all';showDesigns();});
 $('design-palettes').replaceChildren(...PALETTES.map(([name,...colors],i)=>{const b=button('',{index:i});b.append(...[colors[1],colors[2],colors[0]].map(c=>{const dot=document.createElement('i');dot.style.background=c;return dot;}),name);b.onclick=()=>change(()=>recolor(Object.fromEntries(colorFields.map((k,j)=>[k,colors[j]]))));return b;}));
 for(const id of ['design-open','design-quick'])$(id).onclick=openDesigns;$('design-close').onclick=()=>$('design-dialog').close();
 $('design-dialog').addEventListener('click',e=>{if(e.target===$('design-dialog'))$('design-dialog').close();});
 $('design-background').onchange=()=>{const mode=$('design-background').value;if(!['white','transparent','original'].includes(mode))return;change(()=>{for(const face of targetFaces())if(face!=='spine'&&designOf(state[face+'Template']))state.faceBackgrounds[face]=mode;});};
 for(const k of colorFields){$(k).addEventListener('input',()=>{if(sliding!==k){snapshot();sliding=k;}recolor({[k]:$(k).value});place();render();});$(k).addEventListener('change',()=>{sliding='';});}
 for(const [id,field] of Object.entries(wordFields)){$(field).addEventListener('input',()=>{if(sliding!==field){snapshot();sliding=field;}setWord(id,$(field).value);place();render();});$(field).addEventListener('blur',()=>{sliding='';syncDesign();});}
 $('design-clear').onclick=()=>{change(()=>{for(const f of targetFaces()){state[f+'Template']='plain';state[f+'Color']='#ffffff';delete state.faceColors[f];delete state.faceBackgrounds[f];}if(targetFaces().includes('spine'))state.faceColors.spine={};});msg('선택한 면의 디자인을 뺐습니다. 글자는 그대로 있습니다.');};
 $('design-photo-file').onchange=async()=>{
  const file=$('design-photo-file').files[0],design=designOf(state.frontTemplate);$('design-photo-file').value='';if(!file||!design?.slot||!g?.front)return;
  try{
   msg('사진을 읽는 중입니다…');const slot=designSlot(design,g),image=await cropCoverImage(await readCoverImage(file,file.name),slot.h/slot.w),id=crypto.randomUUID();images.set(id,image);
   if(!state.layers.some(l=>l.id===photoId)&&full())return;
   change(()=>{const ratio=image.pixels.h/image.pixels.w;state.layers=[{id:photoId,type:'image',face:'front',image:id,name:image.name,ratio,...slotPlacement(slot,g.front,ratio)},...state.layers.filter(l=>l.id!==photoId)];selected=photoId;});msg('사진 칸에 맞춰 넣었습니다.');
  }catch(e){msg(e.message,true);}
 };
}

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
 for(const [id,item] of Object.entries(raw.images||{}).slice(0,MAX_LAYERS)){if(!loaded.layers.some(l=>l.image===id))continue;const blob=new Blob([fromBase64(String(item?.data||''))]);read.set(id,item?.page?(await readOwnCover(blob,String(item.name||'표지.pdf'),Math.max(1,Math.floor(Number(item.page))||1))).assets[0]:await readCoverImage(blob,item?.name));}
 loaded.layers=loaded.layers.filter(l=>l.type!=='image'||read.has(l.image)||images.has(l.image));
 for(const [id,image] of read)images.set(id,image);
 change(()=>{state=loaded;selected=state.layers.at(-1)?.id;});msg('편집 파일을 불러왔습니다.');
}catch(e){msg(e.message,true);}};

async function templateSource(key){
 const t=assets.get(key);if(!t)return null;
 if(!t.bytes){const r=await fetch(t.url).catch(()=>null);if(!r?.ok)throw Error('바탕 디자인을 불러오지 못했습니다. 다른 디자인을 골라 주세요.');t.bytes=new Uint8Array(await r.arrayBuffer());t.type=t.bytes[0]===0x89?'png':'jpg';}
 return t;
}
async function buildPDF(target='all'){
 const stop=inspect(target).stops[0];if(stop){previewFace=target==='all'?'all':target;selected=stop[0];render();throw Error(stop[1]);}
 fontErrors.clear();
 const used=state.layers.filter(l=>l.type==='text'&&faceAvailable(l.face)&&(target==='all'||target===l.face)&&l.text.trim());
 await Promise.all(used.map(l=>loadCoverFont(l.font,l.bold)));
 const missing=inspect(target).stops[0];if(missing){previewFace=target==='all'?'all':target;selected=missing[0];render();throw Error(missing[1]);}
 const templates=new Map();for(const k of templateKeys())templates.set(state[k],await templateSource(state[k]));
 const bytes=await createCoverPDF(copy(state),{template:key=>templates.get(key),image:id=>images.get(id),font:loadedFont},undefined,target);
 return new File([bytes],coverFileName(state,spec?.title||'',target),{type:'application/pdf',lastModified:Date.now()});
}
async function run(done,target='all'){
 if(busy||!g)return;busy=true;render();msg('인쇄용 PDF를 만드는 중입니다…');
 try{await done(await buildPDF(target));}catch(e){console.warn(e);msg(/[가-힣]/.test(e.message)?e.message:'PDF를 만들지 못했습니다. 다시 시도하거나 매장에 문의해 주세요.',true);}
 finally{busy=false;render();}
}
$('download-pdf').onclick=()=>run(file=>{save(file,file.name);msg(`${file.name} 파일을 만들었습니다.`);},exportFace);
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
 place();render();
}
window.addEventListener('message',e=>{
 if(!embedded||e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='cover-spec')return;
 const next=e.data.spec;if(!next||!Object.hasOwn(MODES,next.mode)||!Array.isArray(next.sections))return;
 const same=spec&&JSON.stringify({...spec,title:''})===JSON.stringify({...next,title:''});spec=next;if(!same)applySpec();
});

rebuildPapers();buildShapes();buildDesigns();rebuildGallery();render();
if(embedded)window.parent.postMessage({type:'studio-ready',kind:'cover'},location.origin);
void loadStudioSettings().then(async settings=>{
 if(!settings)return;
 papers=mergePapers(settings.papers);rebuildPapers();
 const results=await Promise.all(settings.templates.map(async t=>{try{const image=new Image();image.src=t.url;await image.decode();assets.set(t.id,t);return t;}catch{return null;}}));
 catalog=results.filter(Boolean);
 if(!touched){Object.assign(state,settings.cover);const p=papers.find(x=>x.key===state.paper);if(p)state.caliper=p.caliper;if(spec)applySpec();}
 rebuildGallery();place();render();if(results.some(t=>!t))msg('매장에서 등록한 일부 디자인을 불러오지 못했습니다. 다른 기능은 그대로 쓸 수 있습니다.');
});

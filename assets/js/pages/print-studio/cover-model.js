import {SHAPES} from './cover-shapes.js?v=20261230-editorial';
import {designOf} from './cover-designs.js?v=20261230-manage';
export const PAPER_SIZES={A5:[148,210],B5:[182,257],A4:[210,297],B4:[257,364],A3:[297,420]};
// 바탕 그림. plain은 바탕색만 칠합니다. 완성 디자인은 design-…, 매장에서 등록한 디자인은 custom-…입니다.
export const TEMPLATES=['plain'];
export const MAX_LAYERS=150;
export const FONTS={sans:'"Cover Sans","Noto Sans KR","Malgun Gothic",sans-serif',serif:'"Cover Serif","Noto Serif KR","Batang",serif'};
// 표지 구성. 와이어는 앞·뒤를 따로 인쇄하므로 '앞뒤 따로'는 PDF 두 쪽이 됩니다.
export const MODES={
  spread:{name:'무선제본',faces:['front','back','spine']},
  fold:{name:'중철제본',faces:['front','back']},
  front:{name:'와이어제본 앞표지',faces:['front']},
  back:{name:'와이어제본 뒷표지',faces:['back']},
  both:{name:'와이어제본 앞뒤표지',faces:['front','back']},
};
export const isSheetMode=mode=>mode==='spread'||mode==='fold';
// 한 장 두께 기본값(mm). 관리자 설정에 같은 이름의 용지가 있으면 그 값을 씁니다.
export const DEFAULT_PAPERS=[
  {key:'mimoon80',name:'미색모조 80g',caliper:.1},{key:'baek80',name:'백색모조 80g',caliper:.1},
  {key:'mimoon100',name:'미색모조 100g',caliper:.12},{key:'baek100',name:'백색모조 100g',caliper:.12},
  {key:'snow120',name:'스노우지 120g',caliper:.11},{key:'snow150',name:'스노우지 150g',caliper:.14},
];
export const INTERLEAF_CALIPER=.11;
export const SAMPLE_TEXTS=['제목을 입력하세요','부제목을 입력하세요'];
export const BOTH_GAP=12;
export const roundMm=n=>Math.round(n*100)/100;
const num=(v,min,max,label)=>{const n=Number(v);if(v===''||v==null||!Number.isFinite(n)||n<min||n>max)throw Error(label+' 값을 확인해 주세요.');return n;};
export function mergePapers(registered=[]){
  const plain=s=>String(s).replace(/\s/g,''),rest=[...registered];
  const base=DEFAULT_PAPERS.map(p=>{const i=rest.findIndex(r=>plain(r.name)===plain(p.name));return i<0?p:{...p,caliper:rest.splice(i,1)[0].caliper};});
  return [...base,...rest.map(p=>({key:'custom:'+p.name,name:p.name,caliper:p.caliper}))];
}
export function coverGeometry(s){
  const w=num(s.width,30,482,'가로'),h=num(s.height,30,482,'세로'),b=num(s.bleed,0,10,'도련'),m=num(s.margin,0,30,'안전 여백');
  if(m*2>=Math.min(w,h))throw Error('안전 여백이 표지보다 넓습니다.');
  const pages=num(s.pages,0,3000,'내지 페이지 수'),sides=Number(s.sides)===1?1:2;
  if(!Number.isInteger(pages))throw Error('페이지 수는 정수로 입력해 주세요.');
  const sheets=Math.ceil(pages/sides),caliper=num(s.caliper,.03,1,'용지 한 장 두께'),adjust=num(s.adjust,0,10,'제본 보정');
  const spine=s.mode==='spread'?roundMm(s.spineMode==='manual'?num(s.manualSpine,0,200,'책등'):sheets*caliper+adjust):0;
  if(spine>200)throw Error('책등이 200mm를 초과합니다. 매장에 문의해 주세요.');
  const joined=isSheetMode(s.mode),both=s.mode==='both',trimWidth=joined?2*w+spine:w,totalWidth=roundMm(trimWidth+2*b),totalHeight=roundMm(h+2*b);
  const back=s.mode==='front'?null:{x:both?totalWidth+BOTH_GAP+b:b,y:b,w,h},front=s.mode==='back'?null:{x:b+(joined?w+spine:0),y:b,w,h};
  const spineRect=s.mode==='spread'?{x:b+w,y:b,w:spine,h}:null,all=joined?{x:b,y:b,w:trimWidth,h}:null;
  // areas: 도련까지 포함해 각 면의 그림이 실제로 채우는 영역
  const area=(r,left,right)=>r&&{x:r.x-(left?b:0),y:0,w:roundMm(r.w+(left?b:0)+(right?b:0)),h:totalHeight};
  const areas={front:area(front,!joined,true),back:area(back,true,!joined),spine:area(spineRect,false,false),all:area(all,true,true)};
  const pageList=both?[{x:0,faces:['front']},{x:totalWidth+BOTH_GAP,faces:['back']}]:[{x:0,faces:MODES[s.mode]?.faces||[]}];
  return {w,h,b,m,sheets,spine,trimWidth,totalWidth,totalHeight,viewWidth:both?roundMm(2*totalWidth+BOTH_GAP):totalWidth,front,back,spineRect,all,areas,
    rects:{front,back,spine:spineRect,all},pages:pageList.map(p=>({...p,w:totalWidth,h:totalHeight}))};
}
/** 여러 내지 구간과 간지를 더한 책등 두께 */
export function spineFromSections(sections,papers,interleaf=0){
  return roundMm(sections.reduce((sum,s)=>sum+Math.ceil(s.pages/s.sides)*(papers.find(p=>p.key===s.paper)?.caliper||.1),0)+interleaf*INTERLEAF_CALIPER);
}
export function defaultCover(){
  return {version:1,size:'A4',width:210,height:297,mode:'spread',pages:200,sides:2,paper:'mimoon80',caliper:.1,adjust:0,spineMode:'auto',manualSpine:10,bleed:3,margin:10,frontTemplate:'plain',backTemplate:'plain',spineTemplate:'plain',faceColors:{},faceBackgrounds:{},linkSpineText:true,frontColor:'#ffffff',backColor:'#ffffff',spineColor:'#ffffff',designPaper:'#ffffff',designMain:'#1f3354',designPoint:'#d9a441',ordered:true,layers:[ // 뒤에 있는 항목일수록 위에 그립니다.
    {id:'spine',type:'text',face:'spine',writing:'vertical',text:SAMPLE_TEXTS[0],font:'sans',size:10,color:'#1f2933',align:'center',bold:false,x:50,y:50,lineHeight:1.25},
    {id:'subtitle',type:'text',face:'front',text:SAMPLE_TEXTS[1],font:'sans',size:14,color:'#475569',align:'center',bold:false,x:50,y:42,lineHeight:1.25},
    {id:'title',type:'text',face:'front',text:SAMPLE_TEXTS[0],font:'sans',size:28,color:'#1f2933',align:'center',bold:true,x:50,y:30,lineHeight:1.25}
  ]};
}
const hex=(v,fallback)=>/^#[0-9a-f]{6}$/i.test(v)?v:fallback;
function normalizeLayer(l,id){
  const x=num(l.x,0,100,'가로 위치'),y=num(l.y,0,100,'세로 위치');
  if(l.type==='image')return {id,type:'image',face:['front','back','spine','all'].includes(l.face)?l.face:'front',image:String(l.image||''),name:String(l.name||'사진').slice(0,120),width:num(l.width,.1,2000,'사진 크기'),ratio:num(l.ratio,.001,1000,'사진 비율'),x,y,...(l.own===true?{own:true}:{}),...(Array.isArray(l.spot)&&l.spot.length===3&&l.spot.every(Number.isFinite)?{spot:[...l.spot]}:{})};
  if(l.type==='shape'){
    if(!Object.hasOwn(SHAPES,l.shape))return null;
    const turn=num(l.rotate??0,-360,360,'돌린 각도');
    return {id,type:'shape',shape:l.shape,face:['front','back','spine'].includes(l.face)?l.face:'front',color:hex(l.color,SHAPES[l.shape].color),color2:hex(l.color2,''),width:num(l.width,.5,1200,'모양 가로'),height:num(l.height,.5,1200,'모양 세로'),rotate:turn>180?turn-360:turn<=-180?turn+360:turn,flip:!!l.flip,weight:num(l.weight??1,.2,5,'선 굵기'),x,y};
  }
  // spot: 디자인이 놓은 자리·크기·색. 손으로 옮기지 않았는지 알아보는 데 씁니다. flow: 자동으로 줄을 바꾸기 전의 문구
  const spot=Array.isArray(l.spot)&&l.spot.length===4&&l.spot.slice(0,3).every(Number.isFinite)?{spot:[...l.spot.slice(0,3),hex(l.spot[3],'')],flow:String(l.flow??l.text??'').slice(0,1200)}:{};
  return {id,type:'text',face:['front','back','spine'].includes(l.face)?l.face:'front',text:String(l.text||'').slice(0,1200),font:Object.hasOwn(FONTS,l.font)?l.font:'sans',size:num(l.size,4,120,'글자 크기'),color:hex(l.color,'#222222'),align:['left','center','right'].includes(l.align)?l.align:'center',bold:!!l.bold,x,y,lineHeight:num(l.lineHeight??1.25,.8,3,'줄 간격'),tracking:num(l.tracking??0,-20,30,'자간'),writing:l.writing==='vertical'?'vertical':'rotated',...spot};
}
export function normalizeCover(raw,availableTemplates=TEMPLATES){
  if(!raw||raw.version!==1||!Array.isArray(raw.layers)||raw.layers.length>MAX_LAYERS)throw Error('지원하지 않는 편집 파일입니다.');
  const d=defaultCover(),s={};for(const key of Object.keys(d))s[key]=raw[key]??d[key];
  s.mode=Object.hasOwn(MODES,s.mode)?s.mode:'spread';s.size=Object.hasOwn(PAPER_SIZES,raw.size)?raw.size:'CUSTOM';s.spineMode=raw.spineMode==='manual'?'manual':'auto';s.paper=raw.paper==null?'':String(raw.paper).slice(0,100);
  if(s.size!=='CUSTOM') [s.width,s.height]=PAPER_SIZES[s.size];
  for(const key of ['frontTemplate','backTemplate']){if(String(s[key]).startsWith('custom-')&&!availableTemplates.includes(s[key]))throw Error('편집 파일의 등록 디자인을 사용할 수 없습니다. 관리자에게 문의해 주세요.');s[key]=availableTemplates.includes(s[key])||designOf(s[key])?s[key]:'plain';}
  s.spineTemplate=designOf(s.spineTemplate)?s.spineTemplate:'plain';
  s.linkSpineText=s.linkSpineText!==false;
  s.faceColors=Object.fromEntries(['front','back','spine'].filter(face=>raw.faceColors?.[face]&&typeof raw.faceColors[face]==='object').map(face=>[face,Object.fromEntries(['designPaper','designMain','designPoint'].filter(key=>/^#[0-9a-f]{6}$/i.test(raw.faceColors[face][key])).map(key=>[key,raw.faceColors[face][key]]))]));
  s.faceBackgrounds=Object.fromEntries(['front','back'].filter(face=>['white','transparent','original'].includes(raw.faceBackgrounds?.[face])).map(face=>[face,raw.faceBackgrounds[face]]));
  for(const key of ['frontColor','backColor','spineColor','designPaper','designMain','designPoint'])s[key]=hex(s[key],d[key]);
  const ids=new Set();
  s.layers=raw.layers.map((l,i)=>{let id=String(l.id||'layer-'+i);if(ids.has(id))id='layer-'+i+'-'+ids.size;ids.add(id);return normalizeLayer(l,id);}).filter(Boolean);
  // 순서를 바꿀 수 없던 예전 편집 파일은 그때처럼 전체 사진, 면 사진, 글자 순으로 둡니다.
  if(!raw.ordered){const rank=l=>l.type==='text'?2:l.face==='all'?0:1;s.layers.sort((a,b)=>rank(a)-rank(b));}
  s.ordered=true;
  coverGeometry(s);return s;
}
/** 사진이 면 전체(도련 포함)를 빈틈없이 덮는 폭과 위치 */
export function fillPlacement(g,face,ratio){
  const r=g.rects[face],a=g.areas[face],width=roundMm(Math.max(a.w,a.h/ratio)+.02);
  return {width,x:(a.x+a.w/2-r.x)/r.w*100,y:(a.y+a.h/2-r.y)/r.h*100};
}
/**
 * 직접 만든 표지 파일을 어느 면에 놓을지 정합니다.
 * @param files 읽은 쪽들의 {ratio} (여러 쪽이면 첫 쪽이 앞표지, 마지막 쪽이 뒷표지)
 * @param choice auto | front | back | all
 */
export function ownFaces(g,files,choice='auto'){
  const last=files.length-1;
  if(choice!=='auto')return [{file:choice==='back'?last:0,face:choice}];
  const off=face=>Math.abs(Math.log(files[0].ratio/(g.rects[face].h/g.rects[face].w)));
  if(g.all&&off('all')<off('front'))return [{file:0,face:'all'}];
  if(!g.front)return [{file:last,face:'back'}];
  return [{file:0,face:'front'},...(g.back&&last?[{file:last,face:'back'}]:[])];
}
/** 파일 크기가 표지와 맞으면 원래 크기로, 아니면 표지에 맞춰 놓습니다. mm는 PDF에만 있습니다. */
export function ownPlacement(g,face,{mm,ratio}){
  const r=g.rects[face],fill=fillPlacement(g,face,ratio);
  if(mm){
    const extra=(mm.h-r.h)/2,side=(mm.w-r.w)/2-extra;
    if(extra>-.8&&extra<11&&Math.abs(side)<=(face==='all'?15:1))return {fit:'actual',width:roundMm(mm.w),x:50,y:50};
  }
  // 조금만 잘리면 꽉 채우고, 많이 잘리면 내용이 모두 보이게 넣습니다.
  const loss=Math.max(1-r.w/fill.width,1-r.h/(fill.width*ratio));
  return loss<=.09?{fit:'fill',...fill}:{fit:'contain',width:roundMm(Math.min(r.w,r.h/ratio)),x:50,y:50};
}
/** 면 안에서 맞출 자리까지 옮길 거리(mm). 앞뒤 표지는 안전선, 책등은 위아래만 안전선에 맞춥니다. */
export function alignShift(g,face,box,axis,to){
  const r=g.rects[face],size=axis==='x'?'w':'h',margin=face==='spine'&&axis==='x'?0:g.m;
  const target=to==='start'?r[axis]+margin:to==='end'?r[axis]+r[size]-margin-box[size]:r[axis]+(r[size]-box[size])/2;
  return target-box[axis];
}
export const coversArea=(layer,g)=>{const b=imageBox(layer,g.rects[layer.face]),a=g.areas[layer.face],t=.3;return b.x<=a.x+t&&b.y<=a.y+t&&b.x+b.w>=a.x+a.w-t&&b.y+b.h>=a.y+a.h-t;};
/** 펼친 표지 파일에 들어 있는 책등과 계산한 책등의 차이(mm) */
export const ownSpineGap=(g,mm)=>roundMm(mm.w-(mm.h-g.h)-g.trimWidth);
export const imageBox=(layer,r)=>{const h=layer.width*layer.ratio;return {x:r.x+r.w*layer.x/100-layer.width/2,y:r.y+r.h*layer.y/100-h/2,w:layer.width,h};};
export const imageDpi=(layer,pixels)=>Math.round(pixels.w/(layer.width/25.4));
/** 개별 출력은 현재 펼침의 재단 영역을 그대로 사용하고 사방 도련을 포함합니다.
 * 개별 배경은 사방 도련까지 확장하고 인접 면의 요소는 출력하지 않습니다. */
export function coverExportPages(g,target='all'){
  if(target==='all')return g.pages;
  const r=g.rects[target];
  if(!r||r.w<=0||target==='all')throw Error('출력할 표지 면이 없습니다.');
  const spec=g.pages.find(p=>p.faces.includes(target));
  return [{...spec,faces:[target],x:r.x-g.b,w:roundMm(r.w+2*g.b),h:g.totalHeight,target}];
}
export function coverFileName(s,title='',target='all'){
  const clean=String(title).replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,40);
  return ['표지',clean,s.size==='CUSTOM'?s.width+'x'+s.height:s.size,(target==='all'?MODES[s.mode].name.replace(/ /g,'-'):{front:'앞표지',back:'뒷표지',spine:'책등'}[target])].filter(Boolean).join('_')+'.pdf';
}

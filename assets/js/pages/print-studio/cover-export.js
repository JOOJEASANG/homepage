// 표지를 인쇄용 PDF로 만듭니다. 글자는 윤곽선, 사진은 원본 화소 그대로 넣습니다.
import {coverGeometry,imageBox} from './cover-model.js?v=4';
import {textRuns} from './cover-text.js';
import {PT,getEngine,embedPdfPage} from './pdf-embed.js';
const K=.5522847498;
const n=v=>Math.round(v*10000)/10000;
/** SVG path의 절대 좌표 명령을 M/L/C/Z로 풉니다. 기본 디자인에서 쓰는 명령만 받습니다. */
export function parsePath(d){
 const out=[];let x=0,y=0,sx=0,sy=0,qx=0,qy=0,last='';
 for(const [,cmd,args] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)){
  const v=(args.match(/-?(?:\d+\.?\d*|\.\d+)/g)||[]).map(Number),size={M:2,L:2,H:1,V:1,Q:4,T:2,C:6,Z:0}[cmd];
  if(size===undefined||(size&&(!v.length||v.length%size)))throw Error('지원하지 않는 디자인 도형입니다.');
  for(let i=0;i<Math.max(1,v.length/(size||1));i++){
   const a=v.slice(i*size,(i+1)*size);
   const quad=(cx,cy,ex,ey)=>{out.push(['C',x+2/3*(cx-x),y+2/3*(cy-y),ex+2/3*(cx-ex),ey+2/3*(cy-ey),ex,ey]);qx=cx;qy=cy;x=ex;y=ey;};
   if(cmd==='M'&&!i){[x,y]=a;[sx,sy]=a;out.push(['M',x,y]);}
   else if(cmd==='M'||cmd==='L'){[x,y]=a;out.push(['L',x,y]);}
   else if(cmd==='H'){x=a[0];out.push(['L',x,y]);}
   else if(cmd==='V'){y=a[0];out.push(['L',x,y]);}
   else if(cmd==='Q')quad(...a);
   else if(cmd==='T'){const smooth=last==='Q'||last==='T';quad(smooth?2*x-qx:x,smooth?2*y-qy:y,...a);}
   else if(cmd==='C'){out.push(['C',...a]);[x,y]=a.slice(4);}
   else{out.push(['Z']);x=sx;y=sy;}
   last=cmd;
  }
 }
 return out;
}
const rectPath=(x,y,w,h)=>[['M',x,y],['L',x+w,y],['L',x+w,y+h],['L',x,y+h],['Z']];
function roundRect(x,y,w,h,r){const c=r*(1-K);return [['M',x+r,y],['L',x+w-r,y],['C',x+w-c,y,x+w,y+c,x+w,y+r],['L',x+w,y+h-r],['C',x+w,y+h-c,x+w-c,y+h,x+w-r,y+h],['L',x+r,y+h],['C',x+c,y+h,x,y+h-c,x,y+h-r],['L',x,y+r],['C',x,y+c,x+c,y,x+r,y],['Z']];}
const circle=(x,y,r)=>roundRect(x-r,y-r,2*r,2*r,r);
/** 기본 디자인 SVG 요소 → 도형 목록 */
export function templateShapes(root){
 return Array.from(root.children).map(el=>{
  const a=k=>Number(el.getAttribute(k)||0),tag=el.localName;
  let path;
  if(tag==='rect')path=a('rx')?roundRect(a('x'),a('y'),a('width'),a('height'),a('rx')):rectPath(a('x'),a('y'),a('width'),a('height'));
  else if(tag==='circle')path=circle(a('cx'),a('cy'),a('r'));
  else if(tag==='path')path=parsePath(el.getAttribute('d'));
  else throw Error('지원하지 않는 디자인 도형입니다.');
  const fill=el.getAttribute('fill'),stroke=el.getAttribute('stroke');
  return {path,fill:fill==='none'?null:fill||(stroke?null:'#000000'),stroke:stroke&&stroke!=='none'?stroke:null,width:a('stroke-width')||1};
 });
}
function glyphRun(font,run,size){
 const glyphs=Array.from(run.text).map(ch=>font.charToGlyph(ch)),scale=size/font.unitsPerEm,total=glyphs.reduce((sum,g)=>sum+(g.advanceWidth||0)*scale,0);
 let x=run.x-({left:0,center:total/2,right:total})[run.anchor];const out=[];
 for(const glyph of glyphs){
  let px=0,py=0;
  for(const c of glyph.getPath(x,run.y,size).commands){
   if(c.type==='Q')out.push(['C',px+2/3*(c.x1-px),py+2/3*(c.y1-py),c.x+2/3*(c.x1-c.x),c.y+2/3*(c.y1-c.y),c.x,c.y]);
   else if(c.type==='C')out.push(['C',c.x1,c.y1,c.x2,c.y2,c.x,c.y]);
   else if(c.type==='Z')out.push(['Z']);
   else out.push([c.type,c.x,c.y]);
   if(c.type!=='Z'){px=c.x;py=c.y;}
  }
  x+=(glyph.advanceWidth||0)*scale;
 }
 return out;
}
/**
 * @param state 표지 편집 상태
 * @param resources {template(key,face)→{shapes}|{bytes,type,width,height}, image(id)→{bytes,type,page?}, font(font,bold)→opentype Font}
 */
export async function createCoverPDF(state,resources,providedEngine){
 const lib=providedEngine||await getEngine(),g=coverGeometry(state),out=await lib.PDFDocument.create(),embeds=new Map();
 out.setTitle('표지');out.setProducer('greenoffice cover');
 const embed=async source=>{
  if(!embeds.has(source))embeds.set(source,source.type==='png'?await out.embedPng(source.bytes):await out.embedJpg(source.bytes));
  return embeds.get(source);
 };
 const pdfs=new Map();
 const embedPdf=async source=>{
  if(!embeds.has(source)){
   if(!pdfs.has(source.bytes))pdfs.set(source.bytes,await lib.PDFDocument.load(source.bytes,{updateMetadata:false}));
   embeds.set(source,await embedPdfPage(out,lib,pdfs.get(source.bytes).getPage(source.page-1)));
  }
  return embeds.get(source);
 };
 for(const spec of g.pages){
  const page=out.addPage([spec.w*PT,spec.h*PT]),op=(...ops)=>page.pushOperators(...ops),names=new Map();
  // 이후 좌표는 모두 화면과 같은 mm(위→아래)입니다.
  op(lib.pushGraphicsState(),lib.concatTransformationMatrix(PT,0,0,-PT,-spec.x*PT,spec.h*PT));
  const trace=path=>op(...path.map(([c,...v])=>c==='M'?lib.moveTo(...v.map(n)):c==='L'?lib.lineTo(...v.map(n)):c==='C'?lib.appendBezierCurve(...v.map(n)):lib.closePath()));
  const color=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const fill=(path,hex)=>{if(!path.length)return;op(lib.setFillingRgbColor(...color(hex)));trace(path);op(lib.fill());};
  const clipped=async(area,draw)=>{op(lib.pushGraphicsState());trace(rectPath(area.x,area.y,area.w,area.h));op(lib.clip(),lib.endPath());await draw();op(lib.popGraphicsState());};
  const picture=async(source,box)=>{
   if(source.type==='pdf'){
    const {embedded:form,rotation}=await embedPdf(source);if(!form)return;if(!names.has(form))names.set(form,page.node.newXObject('Cover',form.ref));
    const u=1/form.width,v=1/form.height,{x,y,w,h}=box; // 원본 PDF의 회전 정보대로 세웁니다.
    const m={0:[w*u,0,0,-h*v,x,y+h],90:[0,h*u,w*v,0,x,y],180:[-w*u,0,0,h*v,x+w,y],270:[0,-h*u,-w*v,0,x+w,y+h]}[rotation];
    op(lib.pushGraphicsState(),lib.concatTransformationMatrix(...m.map(k=>Math.round(k*1e6)/1e6)),lib.drawObject(names.get(form)),lib.popGraphicsState());return;
   }
   const image=await embed(source);if(!names.has(image))names.set(image,page.node.newXObject('Cover',image.ref));
   op(lib.pushGraphicsState(),lib.concatTransformationMatrix(n(box.w),0,0,-n(box.h),n(box.x),n(box.y+box.h)),lib.drawObject(names.get(image)),lib.popGraphicsState());
  };
  for(const face of spec.faces){
   const area=g.areas[face];if(!area||area.w<=0)continue;
   if(face==='spine'){fill(rectPath(area.x,area.y,area.w,area.h),state.spineColor);continue;}
   const t=resources.template(state[face+'Template'],face),r=g.rects[face];
   await clipped(area,async()=>{
    if(t.shapes){
     op(lib.concatTransformationMatrix(r.w/210,0,0,r.h/297,r.x,r.y));
     for(const s of t.shapes){if(s.fill)fill(s.path,s.fill);if(s.stroke){op(lib.setStrokingRgbColor(...color(s.stroke)),lib.setLineWidth(s.width));trace(s.path);op(lib.stroke());}}
    }else{const scale=Math.max(area.w/t.width,area.h/t.height),w=t.width*scale,h=t.height*scale;await picture(t,{x:area.x+(area.w-w)/2,y:area.y+(area.h-h)/2,w,h});}
   });
  }
  const layers=orderedLayers(state).filter(l=>spec.faces.includes(l.face)||(l.face==='all'&&g.all));
  for(const l of layers){
   const r=g.rects[l.face];if(!r||r.w<=0)continue;
   if(l.type==='image'){const source=await resources.image(l.image);await clipped(g.areas[l.face],()=>picture(source,imageBox(l,r)));continue;}
   if(!l.text.trim())continue;
   const t=textRuns(l,r),font=resources.font(l.font,l.bold);
   if(t.rotate)op(lib.pushGraphicsState(),lib.concatTransformationMatrix(0,1,-1,0,n(t.x+t.y),n(t.y-t.x)));
   for(const run of t.runs)fill(glyphRun(font,run,t.size),l.color);
   if(t.rotate)op(lib.popGraphicsState());
  }
  op(lib.popGraphicsState());
  const b=g.b*PT;page.setBleedBox(0,0,spec.w*PT,spec.h*PT);page.setTrimBox(b,b,spec.w*PT-2*b,spec.h*PT-2*b);
 }
 return out.save();
}
/** 그리는 순서: 전체 사진 → 면 사진 → 글자 */
export function orderedLayers(state){
 const rank=l=>l.type==='image'?(l.face==='all'?0:1):2;
 return state.layers.map((l,i)=>[l,i]).sort((a,b)=>rank(a[0])-rank(b[0])||a[1]-b[1]).map(([l])=>l);
}

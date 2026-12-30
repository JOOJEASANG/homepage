// 표지를 인쇄용 PDF로 만듭니다. 글자는 윤곽선, 사진은 원본 화소 그대로 넣습니다.
import {coverGeometry,coverExportPages,imageBox} from './cover-model.js?v=12';
import {designOf,designArt} from './cover-designs.js?v=20261230-manage';
import {textRuns} from './cover-text.js';
import {shapePaths} from './cover-shapes.js?v=20261230-editorial';
import {PT,getEngine,embedPdfPage} from './pdf-embed.js';
const n=v=>Math.round(v*10000)/10000;
const rectPath=(x,y,w,h)=>[['M',x,y],['L',x+w,y],['L',x+w,y+h],['L',x,y+h],['Z']];
function glyphRun(font,run,size,tracking=0){
 const glyphs=Array.from(run.text).map(ch=>font.charToGlyph(ch)),scale=size/font.unitsPerEm,gap=size*tracking/100,total=glyphs.reduce((sum,g)=>sum+(g.advanceWidth||0)*scale,0)+Math.max(0,glyphs.length-1)*gap;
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
  x+=(glyph.advanceWidth||0)*scale+gap;
 }
 return out;
}
/**
 * @param state 표지 편집 상태
 * @param resources {template(key)→{bytes,type,width,height}|null(바탕색만), image(id)→{bytes,type,page?}, font(font,bold)→opentype Font}
 */
export async function createCoverPDF(state,resources,providedEngine,target='all'){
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
 const stateNames=new Map();
 for(const spec of coverExportPages(g,target)){
  const areas=spec.target?{...g.areas,[spec.target]:{x:spec.x,y:0,w:spec.w,h:spec.h}}:g.areas,artGeometry={...g,areas};
  const page=out.addPage([spec.w*PT,spec.h*PT]),op=(...ops)=>page.pushOperators(...ops),names=new Map();
  // 이후 좌표는 모두 화면과 같은 mm(위→아래)입니다.
  op(lib.pushGraphicsState(),lib.concatTransformationMatrix(PT,0,0,-PT,-spec.x*PT,spec.h*PT));
  const trace=path=>op(...path.map(([c,...v])=>c==='M'?lib.moveTo(...v.map(n)):c==='L'?lib.lineTo(...v.map(n)):c==='C'?lib.appendBezierCurve(...v.map(n)):lib.closePath()));
  const color=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const fill=(path,hex)=>{if(!path.length)return;op(lib.setFillingRgbColor(...color(hex)));trace(path);op(lib.fill());};
  const clipped=async(area,draw)=>{op(lib.pushGraphicsState());trace(rectPath(area.x,area.y,area.w,area.h));op(lib.clip(),lib.endPath());await draw();op(lib.popGraphicsState());};
  // 비치는 색과 번지는 빛. 같은 설정은 한 번만 만듭니다.
  const withState=(key,dict,draw)=>{if(!names.has(key)){if(!stateNames.has(key))stateNames.set(key,out.context.register(out.context.obj(dict())));names.set(key,page.node.newExtGState('Cover',stateNames.get(key)));}op(lib.pushGraphicsState(),lib.setGraphicsState(names.get(key)));draw();op(lib.popGraphicsState());};
  const art=(items,area)=>{
   op(lib.setLineJoin(lib.LineJoinStyle.Round));
   for(const {path,color:hex,width,alpha=1,glow} of items){
    if(glow){
     const x=n(glow.x),y=n(glow.y),box=[area.x,area.y,area.x+area.w,area.y+area.h].map(n);
     withState(['glow',x,y,n(glow.r),alpha].join(),()=>{
      const shading={ShadingType:3,ColorSpace:'DeviceGray',Coords:[x,y,0,x,y,n(glow.r)],Function:{FunctionType:2,Domain:[0,1],C0:[alpha],C1:[0],N:1}};
      const mask=out.context.register(out.context.flateStream('/S0 sh',{Type:'XObject',Subtype:'Form',FormType:1,BBox:box,Group:{S:'Transparency',CS:'DeviceGray'},Resources:{Shading:{S0:shading}}}));
      return {Type:'ExtGState',SMask:{Type:'Mask',S:'Luminosity',G:mask}};
     },()=>fill(rectPath(area.x,area.y,area.w,area.h),hex));
    }else if(width){const draw=()=>{op(lib.setStrokingRgbColor(...color(hex)),lib.setLineWidth(n(width)),lib.setLineCap(lib.LineCapStyle.Round));trace(path);op(lib.stroke());};if(alpha<1)withState('stroke'+alpha,()=>({Type:'ExtGState',CA:alpha}),draw);else draw();}
    else if(alpha<1)withState('alpha'+alpha,()=>({Type:'ExtGState',ca:alpha}),()=>fill(path,hex));
    else fill(path,hex);
   }
  };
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
   const area=areas[face];if(!area||area.w<=0)continue;
   const design=designOf(state[face+'Template']);if(design){await clipped(area,()=>art(designArt(design,face,artGeometry,state),area));continue;}
   const t=face==='spine'?null:resources.template(state[face+'Template']),paper=state[face+'Color'];
   if(!t){if(paper!=='#ffffff')fill(rectPath(area.x,area.y,area.w,area.h),paper);continue;}
   await clipped(area,async()=>{const scale=Math.max(area.w/t.width,area.h/t.height),w=t.width*scale,h=t.height*scale;await picture(t,{x:area.x+(area.w-w)/2,y:area.y+(area.h-h)/2,w,h});});
  }
  const layers=state.layers.filter(l=>(spec.target?l.face===spec.target:spec.faces.includes(l.face))||(l.face==='all'&&g.all));
  for(const l of layers){
   const r=g.rects[l.face];if(!r||r.w<=0)continue;
   if(l.type==='image'){const source=await resources.image(l.image);await clipped(areas[l.face],()=>picture(source,imageBox(l,r)));continue;}
   if(l.type==='shape'){
    await clipped(areas[l.face],()=>{
     op(lib.setLineCap(lib.LineCapStyle.Round),lib.setLineJoin(lib.LineJoinStyle.Round));
     for(const p of shapePaths(l,r)){if(!p.width){fill(p.path,p.color);continue;}op(lib.setStrokingRgbColor(...color(p.color)),lib.setLineWidth(n(p.width)));trace(p.path);op(lib.stroke());}
    });
    continue;
   }
   if(!l.text.trim())continue;
   const t=textRuns(l,r),font=resources.font(l.font,l.bold);
   await clipped(areas[l.face],()=>{
   if(t.rotate)op(lib.pushGraphicsState(),lib.concatTransformationMatrix(0,1,-1,0,n(t.x+t.y),n(t.y-t.x)));
   for(const run of t.runs)fill(glyphRun(font,run,t.size,t.vertical?0:l.tracking||0),l.color);
   if(t.rotate)op(lib.popGraphicsState());
   });
  }
  op(lib.popGraphicsState());
  const b=g.b*PT;page.setBleedBox(0,0,spec.w*PT,spec.h*PT);page.setTrimBox(b,b,spec.w*PT-2*b,spec.h*PT-2*b);
 }
 return out.save();
}

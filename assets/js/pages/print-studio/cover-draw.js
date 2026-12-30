// 표지를 화면(SVG)에 그리는 도구. 표지 만들기와 관리자 화면이 같은 그림을 씁니다.
import {FONTS,roundMm} from './cover-model.js?v=12';
import {designArt,designTexts,designLook,designColors,designFaceState,backLayout,guessWidth} from './cover-designs.js?v=20261230-manage';
import {textRuns} from './cover-text.js';
import {loadedFont} from './cover-fonts.js';
import {pathData} from './cover-shapes.js?v=20261230-editorial';
const NS='http://www.w3.org/2000/svg';
export function svg(tag,attrs={},content){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(content!=null)n.textContent=content;return n;}
export function measureText(text,size,{font,bold,tracking=0}){const f=loadedFont(font,bold),n=Array.from(text).length;return (f?Array.from(text).reduce((sum,ch)=>sum+(f.charToGlyph(ch).advanceWidth||0),0)*size/f.unitsPerEm:guessWidth(text,size))+Math.max(0,n-1)*size*tracking/100;}
/** 디자인 그림을 그립니다. 인쇄 파일과 같은 도형입니다. */
let glowCount=0;
export function drawArt(root,items,area,attrs={}){
 for(const {path,color,width,alpha=1,glow} of items){
  if(glow){
   const id='glow-'+ ++glowCount,fade=svg('radialGradient',{id,gradientUnits:'userSpaceOnUse',cx:glow.x,cy:glow.y,r:glow.r});
   fade.append(svg('stop',{offset:0,'stop-color':color,'stop-opacity':alpha}),svg('stop',{offset:1,'stop-color':color,'stop-opacity':0}));
   root.append(fade,svg('rect',{x:area.x,y:area.y,width:area.w,height:area.h,fill:`url(#${id})`,...attrs}));
  }else root.append(svg('path',width?{d:pathData(path),fill:'none',stroke:color,'stroke-width':roundMm(width),'stroke-opacity':alpha,'stroke-linejoin':'round','stroke-linecap':'round',...attrs}:{d:pathData(path),fill:color,'fill-opacity':alpha,...attrs}));
 }
}
/** 면(도련 포함) 밖으로 나간 부분은 잘라 보여 줍니다. */
export function clipTo(root,area){const n=svg('svg',{x:area.x,y:area.y,width:area.w,height:area.h,viewBox:[area.x,area.y,area.w,area.h].join(' ')});root.append(n);return n;}
export function drawText(root,l,r){
 if(!r||r.w<=0||!l.text)return;
 const t=textRuns(l,r),node=svg('text',{'font-family':FONTS[l.font],'font-size':t.size,'font-weight':l.bold?'700':'400','letter-spacing':t.vertical?'0':t.size*(l.tracking||0)/100,fill:l.color,'text-anchor':({left:'start',center:'middle',right:'end'})[t.vertical?'center':l.align],class:'art-text','data-layer':l.id});
 if(t.rotate)node.setAttribute('transform',`rotate(90 ${t.x} ${t.y})`);
 for(const run of t.runs)node.append(svg('tspan',{x:run.x,y:run.y},run.text.replace(/ /g,'\u00a0')||'\u00a0'));
 root.append(node);
}
/**
 * 완성 디자인 미리보기 그림.
 * @param view 미리볼 표지의 크기(coverGeometry 결과)
 * @param target 보여 줄 면: all|front|back
 */
export function designPreview(design,view,target,state){
 const all=target==='all',area=all?{x:0,y:0,w:view.viewWidth,h:view.totalHeight}:view.areas[target],colors={...state,...designColors(design),spineColor:design.colors[1],faceColors:{},faceBackgrounds:{front:'white',back:'white'}};
 const node=svg('svg',{viewBox:[area.x,area.y,area.w,area.h].join(' '),'aria-hidden':'true'});
 const [title,subtitle,org]=design.say,looks=Object.fromEntries(['title','subtitle','org','spine','spine-org'].map(id=>[id,{writing:'rotated',lineHeight:1.25,...designLook(design,id)}]));
 for(const face of (all?['back','front','spine']:[target]))if(view.areas[face]?.w>0)drawArt(clipTo(node,view.areas[face]),designArt(design,face,view,colors),view.areas[face]);
 const texts=designTexts(design,{title,subtitle,org,spine:title,'spine-org':org},looks,view,designFaceState(design,colors,'front'),measureText);
 for(const [id,t] of Object.entries(texts)){const face=id.startsWith('spine')?'spine':'front';if(all||face===target)drawText(node,{...looks[id],...t,id:'sample',face},view.rects[face]);}
 if(target==='back'){const d=backLayout(design),v={...view,rects:{...view.rects,front:view.back,spine:null}},l=designLook(d,'title'),t=designTexts(d,{title:'책 소개'},{title:l},v,designFaceState(design,colors,'back'),measureText).title;drawText(node,{...l,...t,id:'sample',face:'back'},view.back);}
 return node;
}

// 완성 디자인을 표지 크기에 맞춰 그림과 글자 자리로 바꿉니다. 화면(SVG)과 PDF가 같은 결과를 씁니다. 좌표는 mm입니다.
import {GROUPS,PALETTES,DESIGNS} from './cover-design-list.js?v=20261230-white';
export {GROUPS,PALETTES,DESIGNS};
const A4=1.414,PT=25.4/72,CIRCLE=.5522847498,CENTER={sans:.3555,serif:.3};
const PREFIX='design-',byKey=new Map(DESIGNS.map(d=>[d.key,d]));
/** 바탕 디자인 값(design-…)에 해당하는 디자인. 없으면 null */
export const designOf=id=>String(id).startsWith(PREFIX)&&byKey.get(String(id).slice(PREFIX.length))||null;
/** 분류 단추(all·new·분류 이름)에 드는 디자인인지 */
export const inDesignGroup=(d,group)=>group==='all'||group==='new'&&!!d.whiteCollection||d.group===group||!!d.also?.includes(group);
/** 이름·용도·예시 문구에 찾는 말이 있는지. query는 소문자입니다. */
export const matchesDesign=(d,query)=>!query||[d.name,GROUPS[d.group],...d.say].join(' ').toLocaleLowerCase().includes(query);
export const designId=design=>PREFIX+design.key;
export const designColors=design=>({designPaper:design.colors[0],designMain:design.colors[1],designPoint:design.colors[2]||'#1f2933'});
/** 책등 포인트에 쓰는 색. 두 가지 색으로 된 디자인은 바탕색을 씁니다. */
export const spinePointKey=design=>design.colors.length>2?'designPoint':'designPaper';
export const faceDesignState=(state,face)=>({...state,...state.faceColors?.[face]});
// 원래 저장된 프로젝트는 기존 색상을 유지하고 새 디자인은 흰 종이 위의 그래픽으로 바꿉니다.
export const backgroundMode=(state,face)=>state.faceBackgrounds?.[face]||'original';
export function designFaceState(design,state,face){
 const colors=faceDesignState(state,face);
 if(face==='spine'||backgroundMode(state,face)==='original')return colors;
 const role=design.bg[face==='front'?0:1];
 if(role==='main')return {...colors,designPaper:colors.designMain,designMain:'#ffffff'};
 return {...colors,designPaper:'#ffffff'};
}
const pick=(state,key)=>{
 if(!Array.isArray(key))return state[{paper:'designPaper',main:'designMain',point:'designPoint'}[key]];
 const [a,b,t]=key,x=pick(state,a),y=pick(state,b);
 return '#'+[1,3,5].map(i=>Math.round(parseInt(x.slice(i,i+2),16)*(1-t)+parseInt(y.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('');
};
// 기존 뒷면 디자인은 유지, 단색 뒷면에는 앞면의 조형 언어와 어울리는 작은 장식을 추가합니다.
export function backShapes(d){
 if(d.back?.length)return d.back;
 const base=d.bg[1],accent=base==='main'?'paper':'main',point=d.colors.length>2?'point':accent;
 if(['shape','seminar','subject'].includes(d.group))return [['c',.13,.88,.19,accent,.16],['c',.13,.88,.105,point,.8],['r',.1,.95,.24,.008,accent]];
 if(['line','report','business'].includes(d.group))return [['r',.1,.78,.8,.003,accent,.65],['r',.1,.8,.18,.008,point],['r',0,.97,1,.03,accent,.25]];
 if(['picture','archive','texture','literary'].includes(d.group))return [['p',[[0,.86],[.27,.81],[.54,.88],[.79,.83],[1,.86],[1,1],[0,1]],accent,.17],['p',[[0,.94],[.31,.9],[.62,.95],[1,.89],[1,1],[0,1]],accent,.35],['r',.1,.76,.13,.006,point]];
 return [['r',0,.91,1,.09,accent,.15],['r',.1,.84,.19,.008,point]];
}
const colorAt=s=>({r:s[5],l:s[2],p:s[2],b:s[2],s:s[2],c:s[4],g:s[4]})[s[0]];
/** 이 디자인이 쓰는 색인지. 쓰지 않는 색은 고르는 칸도 보여 주지 않습니다. */
export const usesColor=(design,key)=>[...design.bg,design.text.on,design.text.orgOn,...[...design.front,...backShapes(design)].flatMap(shape=>{const c=colorAt(shape);return Array.isArray(c)?c.slice(0,2):[c];})].includes(key);
const luminance=hex=>[.2126,.7152,.0722].reduce((sum,k,i)=>{const v=parseInt(hex.slice(1+i*2,3+i*2),16)/255;return sum+k*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);},0);
/** 바탕색 위에서 잘 보이는 글자색 */
export const inkOn=hex=>(1.05/(luminance(hex)+.05))>((luminance(hex)+.05)/(luminance('#1f2933')+.05))?'#ffffff':'#1f2933';

/** 그림이 차지하는 자리(0~1). 마주 보는 두 끝에 모두 닿거나 글자를 감싸는 그림은 따로 떼지 않습니다(null). */
function motifOf(design,shapes){
 let x0=1,y0=1,x1=0,y1=0;const add=(x,y,p=0)=>{x0=Math.min(x0,x-p);x1=Math.max(x1,x+p);y0=Math.min(y0,y-p/A4);y1=Math.max(y1,y+p/A4);};
 for(const [kind,...a] of shapes){
  if(kind==='g')return null;
  if(kind==='r'){add(a[0],a[1]);add(a[0]+a[2],a[1]+a[3]);}else if(kind==='c')add(a[0],a[1],a[2]);else for(const [x,y] of a[0])add(x,y,kind==='l'?a[2]/2:0);
 }
 const t=design.text.y,near=.003;if(x0<near&&x1>1-near||y0<near&&y1>1-near||y0<t&&y1>t)return null;
 return {x0:Math.max(0,x0),y0:Math.max(0,y0),x1:Math.min(1,x1),y1:Math.min(1,y1)};
}
/**
 * 0~1 좌표를 표지 위의 자리로 옮기는 함수들.
 * A4와 비율이 다른 표지에서도 그림이 찌그러지지 않게, 표지를 가로지르지 않는 그림은 비율을 지켜 놓습니다. 가장자리에 닿는 그림은 도련 끝까지 이어집니다.
 */
function placer(design,shapes,r,area){
 if(design.collection==='signature')return {unit:area.w,X:v=>area.x+v*area.w,Y:v=>area.y+v*area.h};
 const edge=(v,at,low,high)=>v<=0?Math.min(low,at):v>=1?Math.max(high,at):at,near=(x,y)=>({X:v=>edge(v,x(v),area.x,area.x+area.w),Y:v=>edge(v,y(v),area.y,area.y+area.h)});
 const unit=Math.min(r.w,r.h/A4),same=Math.abs(r.h/r.w/A4-1)<.03,m=!same&&motifOf(design,shapes);
 if(m){
  const free=(size,lead,rest)=>size*lead/(lead+rest||1),w=(m.x1-m.x0)*unit,h=(m.y1-m.y0)*unit*A4,even=Math.abs(m.x0+m.x1-1)<.03;
  const left=!even&&design.text.align!=='center'&&Math.abs(m.x0-design.text.x)<.02?design.text.x*r.w:free(r.w-w,m.x0,1-m.x1),top=free(r.h-h,m.y0,1-m.y1);
  return {unit,...near(x=>r.x+left+(x-m.x0)*unit,y=>r.y+top+(y-m.y0)*unit*A4)};
 }
 return {unit,...near(x=>r.x+x*r.w,y=>r.y+y*r.h)};
}
const line=(points,close)=>[...points.map(([x,y],i)=>[i?'L':'M',x,y]),...(close?[['Z']]:[])];
const circle=(x,y,r)=>{const k=CIRCLE*r;return [['M',x,y-r],['C',x+k,y-r,x+r,y-k,x+r,y],['C',x+r,y+k,x+k,y+r,x,y+r],['C',x-k,y+r,x-r,y+k,x-r,y],['C',x-r,y-k,x-k,y-r,x,y-r],['Z']];};
/**
 * 한 면(front|back)의 그림. 아래에서 위로 그리는 차례입니다.
 * @returns {{path,color,width?,alpha?}|{glow:{x,y,r},color,alpha}}[]
 */
export function designArt(design,face,g,state){
 const mode=backgroundMode(state,face);
 state=designFaceState(design,state,face);
 const r=g.rects[face],area=g.areas[face];
 if(face==='spine'){
  if(!r||r.w<=0)return [];
  const box=(x,y,w,h)=>line([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],true);
  // 책등은 좁아서 어떤 디자인이든 색상과 아래쪽 포인트 띠 하나만 넣습니다. 띠는 글자 자리와 겹치지 않습니다.
  const h=Math.min(r.h*.045,8),bottom=r.y+r.h-h;
  return [{path:box(area.x,area.y,area.w,area.h),color:state.designMain},{path:box(area.x,bottom,area.w,area.y+area.h-bottom),color:state[spinePointKey(design)]}];
 }
 const shapes=face==='back'?backShapes(design):design.front,{unit,X,Y}=placer(design,shapes,r,area),box=(x,y,x2,y2)=>line([[x,y],[x2,y],[x2,y2],[x,y2]],true);
 return [...(mode==='transparent'?[]:[{path:box(area.x,area.y,area.x+area.w,area.y+area.h),color:mode==='white'?'#ffffff':pick(state,design.bg[face==='front'?0:1])}]),...shapes.map(([kind,...a])=>{
  if(kind==='r')return {path:box(X(a[0]),Y(a[1]),X(a[0]+a[2]),Y(a[1]+a[3])),color:pick(state,a[4]),alpha:a[5]??1};
  if(kind==='c')return {path:circle(X(a[0]),Y(a[1]),a[2]*unit),color:pick(state,a[3]),alpha:a[4]??1};
  if(kind==='g')return {glow:{x:X(a[0]),y:Y(a[1]),r:a[2]*(r.w+r.h/A4)/2},color:pick(state,a[3]),alpha:a[4]};
  if(kind==='b'||kind==='s'){
   const path=a[0].map(([cmd,...coords])=>[cmd,...coords.map((v,i)=>i%2?Y(v):X(v))]);
   return kind==='b'?{path,color:pick(state,a[1]),alpha:a[2]??1}:{path,color:pick(state,a[1]),width:a[2]*unit,alpha:a[3]??1};
  }
  const points=a[0].map(([x,y])=>[X(x),Y(y)]);
  return kind==='p'?{path:line(points,true),color:pick(state,a[1]),alpha:a[2]??1}:{path:line(points),color:pick(state,a[1]),width:a[2]*unit,alpha:a[3]??1};
 })];
}
/** 사진을 넣는 칸(mm). 가장자리에 닿는 칸은 도련 끝까지입니다. */
export function designSlot(design,g){
 const s=design.slot,r=g.rects.front;if(!s||!r)return null;
 const {X,Y}=placer(design,design.front,r,g.areas.front),x=X(s[0]),y=Y(s[1]);return {x,y,w:X(s[0]+s[2])-x,h:Y(s[1]+s[3])-y};
}

/* ---- 글자 자리 ---- */
export const guessWidth=(text,size)=>Array.from(text).reduce((sum,ch)=>sum+(/\s/.test(ch)?.26:/[ㄱ-ㆎ가-힣一-龥]/.test(ch)?.88:/[A-Z]/.test(ch)?.68:.55),0)*size;
const wrapRow=(row,room,width)=>row.split(' ').reduce((rows,word)=>{const last=rows.at(-1),next=last==null?word:last+' '+word;if(last!=null&&width(next)>room)rows.push(word);else rows.splice(-1,1,next);return rows;},[]);
const wrap=(text,room,width)=>text.split('\n').flatMap(row=>wrapRow(row,room,width));
const r2=v=>Math.round(v*100)/100,percent=v=>r2(Math.max(0,Math.min(100,v*100)));
const points=(mm,step=1)=>Math.max(4,Math.min(120,Math.floor(mm/PT/step)*step));
/** 디자인에 맞는 글꼴. 제목은 굵게, 부제목은 보통 굵기입니다. */
export function backLayout(design){
 return {...design,text:{x:design.key==='ch-grace'?.23:.13,w:design.key==='ch-grace'?.64:.74,y:.2,v:'top',on:design.bg[1],orgY:.69,size:.045,align:'left',font:'sans'}};
}
export function designLook(design,id){
 const L=design.text,serif=/myeongjo|batang/.test(L.font||'')?'serif':'sans',align=L.align||'left';
 return {title:{font:serif,bold:(L.weight??700)>=700,align,lineHeight:L.titleLine||1.22,tracking:L.titleGap||0},subtitle:{font:serif,bold:(L.subWeight??400)>=700,align,lineHeight:L.subLine||1.4,tracking:L.subGap||0},org:{font:'sans',bold:(L.orgWeight??700)>=700,align,lineHeight:1.3,tracking:L.orgGap||0},spine:{font:'sans',bold:true,align:'left',tracking:0},'spine-org':{font:'sans',bold:false,align:'right',tracking:0}}[id];
}
/**
 * 제목·부제목·기관 이름과 책등 글자의 자리, 크기, 줄바꿈을 정합니다.
 * @param words {title,subtitle,org,spine,'spine-org'} 넣을 문구. 없는 것은 건너뜁니다.
 * @param looks 같은 이름의 {font,bold,align,lineHeight,writing}
 * @param measure (문구,크기mm,look)→폭mm. 글꼴을 아직 못 읽었으면 어림잡습니다.
 * @returns 이름별 {text,x,y,size,color}. x·y·size는 편집 화면의 글자 항목과 같은 단위입니다.
 */
export function designTexts(design,words,looks,g,state,measure=guessWidth){
 const out={},L=design.text,r=g.rects.front,s=g.rects.spine;
 if(r){
  const safe=Math.min(g.m,r.w/5,r.h/5),x=Math.max(L.x*r.w,safe),w=Math.min((L.x+L.w)*r.w,r.w-safe)-x;
  const put=(id,rows,size,top,back)=>{const k=looks[id],lead={left:0,center:w/2,right:w}[k.align];out[id]={text:rows.join('\n'),x:percent((x+lead)/r.w),y:percent((top+size*(k.lineHeight/2+CENTER[k.font]))/r.h),size:r2(size/PT),color:inkOn(pick(state,back))};};
  const {title,subtitle:sub,org}=words;let below=0;
  if(title||sub){
   const rowsOf=(id,size)=>words[id]?wrap(words[id],w,t=>measure(t,size,looks[id])):[],longest=size=>title?Math.max(...title.split(/\s+/).map(word=>measure(word,size,looks.title))):0;
   const at=L.y*r.h,start=Math.max(safe,(L.start||0)*r.h),end=Math.min(r.h-safe,(L.end||1)*r.h);
   const room=L.end?Math.max(5,{top:end-Math.max(at,start),middle:2*Math.min(at-start,end-at),bottom:at-start}[L.v]):{top:r.h-safe-at-(org?r.w*.06:0),middle:r.h*.5,bottom:at-safe}[L.v],least=L.end?4*PT:Math.max(Math.min(r.w,r.h)*.03,4*PT);
   const plan=size=>{const small=Math.max(size*(L.subScale||.42),L.end?2.6:3.2),rows=rowsOf('title',size),subs=rowsOf('subtitle',small),gap=title&&sub?size*(L.titleSubGap||.40):0;return {small,rows,subs,gap,high:rows.length*size*(looks.title?.lineHeight||1.22)+gap+subs.length*small*(looks.subtitle?.lineHeight||1.4)};};
   let size=Math.min(r.w,r.h)*(L.size||.078);
   while(size>least&&(longest(size)>w||plan(size).rows.length>Math.max(3,(title||'').split('\n').length)||plan(size).high>room))size*=.94;
   size=points(size)*PT;const p=plan(size),small=points(p.small,.5)*PT,top=Math.max(start,Math.min({top:at,middle:at-p.high/2,bottom:at-p.high}[L.v],Math.max(start,(L.end?end:r.h-safe)-p.high)));
   if(title)put('title',p.rows,size,top,L.on);
   if(sub)put('subtitle',p.subs,small,top+p.rows.length*size*looks.title.lineHeight+p.gap,L.on);
   below=top+p.high+size*.5;
  }
  if(org){
   let size=Math.max(Math.min(r.w,r.h)*(L.orgSize||.027),L.end?2.6:3.2);const longest=v=>Math.max(...org.split('\n').map(t=>measure(t,v,looks.org)));while(size>2.4&&longest(size)>w)size*=.94;size=points(size,.5)*PT;
   const h=size*1.3*org.split('\n').length,top=Math.max(safe,Math.min(Math.max((L.orgY||.92)*r.h-h,below),r.h-safe-h));
   put('org',org.split('\n'),size,top,L.orgOn||L.on);
  }
 }
 if(s&&s.w>0){
  const insetMargin=Math.max(g.m,Math.min(s.h*.045,8)+2),long=Math.max(1,s.h-2*insetMargin),both=words.spine&&words['spine-org'],most=Math.max(4*PT,Math.min((s.w-2.1)/1.2,s.w*.55,9.8));
  for(const [id,share,scale] of [['spine',both?.62:1,1],['spine-org',both?.32:1,.85]]){
   const text=words[id]?.replace(/\s*\n\s*/g,' '),k=looks[id];if(!text)continue;
   const upright=k.writing==='vertical',count=Array.from(text).length;let size=most*scale;
   while(size>5*PT&&(upright?((count-1)*k.lineHeight+1)*size:measure(text,size,k))>long*share)size*=.94;size=points(size,.5)*PT;
   const inset=upright?size/2:0,y=k.align==='right'?s.h-insetMargin-inset:k.align==='center'?s.h/2:insetMargin+inset;
   out[id]={text,x:percent(upright?.5:.5-size*CENTER[k.font]/s.w),y:percent(y/s.h),size:r2(size/PT),color:inkOn(state.spineColor)};
  }
 }
 return out;
}

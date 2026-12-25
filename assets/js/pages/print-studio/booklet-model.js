import {BOOK_SIZES,matchBookSize} from '../quote-book/pdf-auto-model.js';
// 두 쪽을 나란히 놓을 용지: A5 → A4, B5 → B4, A4 → A3
export const SHEETS={A4:[210,297],B4:[257,364],A3:[297,420]};
const PAIR={A5:'A4',B5:'B4',A4:'A3'};
// Single-signature saddle-stitch. The outer sheet always contains four cover faces.
// Included: source pages 1,2,n-1,n are the cover. Excluded: inner pages are numbered from 1.
export function bookletPlan(pages,direction='left',cover='included'){
 if(!['included','excluded'].includes(cover))throw new RangeError('표지 구성을 확인해 주세요.');
 const min=cover==='included'?4:1;
 if(!Number.isInteger(pages)||pages<min||pages>1000)throw new RangeError('페이지 수를 '+min+'~1000 사이의 정수로 입력해 주세요.');
 if(!['left','right'].includes(direction))throw new RangeError('제본 방향을 확인해 주세요.');
 const inner=cover==='included'?pages-4:pages,blanks=(4-inner%4)%4,total=inner+blanks+4,count=total/4;
 const covers=cover==='included'?[1,2,pages-1,pages]:['cover1','cover2','cover3','cover4'];
 const sequence=[covers[0],covers[1],...Array.from({length:inner},(_,i)=>i+(cover==='included'?3:1)),...Array(blanks).fill(null),covers[2],covers[3]];
 const pair=(a,b)=>(direction==='right'?[b,a]:[a,b]).map(n=>sequence[n-1]);
 const sheets=Array.from({length:count},(_,i)=>({number:i+1,front:pair(total-2*i,1+2*i),back:pair(2+2*i,total-1-2*i)}));
 const coverLabels=Object.fromEntries(covers.map((p,i)=>[p,['앞표지','앞표지 안쪽','뒤표지 안쪽','뒤표지'][i]]));
 return {pages,cover,total,count,innerCount:count-1,blanks,sheets,coverLabels};
}
/** 재단용: 한 면에 같은 쪽을 두 번 놓아, 반으로 자르면 같은 책이 두 부 나옵니다. */
export function cutPlan(pages,sides=2){
 if(!Number.isInteger(pages)||pages<1||pages>1000)throw new RangeError('페이지 수를 1~1000 사이의 정수로 입력해 주세요.');
 const twice=n=>n<=pages?[n,n]:[null,null],count=Math.ceil(pages/sides);
 const sheets=Array.from({length:count},(_,i)=>sides===1?{number:i+1,front:twice(i+1),back:null}:{number:i+1,front:twice(2*i+1),back:twice(2*i+2)});
 return {pages,total:pages,count,innerCount:count,blanks:sides===2?pages%2:0,sheets,coverLabels:{}};
}
/** 원고 크기(mm)들에서 용지와 배율을 정합니다. sheet가 'auto'면 원고의 두 배 용지를 고릅니다. */
export function bookletLayout(sizes,sheet='auto'){
 const counts=new Map();for(const s of sizes){const key=Math.round(s.w)+'x'+Math.round(s.h);counts.set(key,{size:s,count:(counts.get(key)?.count||0)+1});}
 const main=[...counts.values()].sort((a,b)=>b.count-a.count)[0].size,landscape=main.w>main.h+1,match=matchBookSize(main.w,main.h);
 const standard=match.kind==='exact'||match.kind==='bleed'?match.size:null,flip=s=>landscape?{w:s.h,h:s.w}:{w:s.w,h:s.h};
 const page=standard?flip(standard):{w:main.w,h:main.h};
 const name=sheet==='auto'?PAIR[match.size.name]||'A3':sheet;if(!SHEETS[name])throw Error('인쇄 용지를 확인해 주세요.');
 const [short,long]=SHEETS[name],stack=landscape?'v':'h';
 const width=landscape?short:long,height=landscape?long:short;
 const cells=landscape?[{x:0,y:0,w:width,h:height/2},{x:0,y:height/2,w:width,h:height/2}]:[{x:0,y:0,w:width/2,h:height},{x:width/2,y:0,w:width/2,h:height}];
 return {sheet:name,width,height,stack,cells,page,landscape,scale:fit(page,cells[0]),source:standard?.name||`${Math.round(main.w)}×${Math.round(main.h)}mm`,bleed:match.kind==='bleed',
  mixed:sizes.filter(s=>Math.abs(s.w-main.w)>3||Math.abs(s.h-main.h)>3).length};
}
function fit(size,cell){const scale=Math.min(cell.w/size.w,cell.h/size.h);return Math.abs(scale-1)<.02?1:scale;}
/** 한 쪽을 칸 가운데에 놓는 크기와 잘라 낼 영역(mm). 방향이 다른 쪽은 90° 돌립니다. */
export function pagePlacement(size,cell,layout){
 const turn=(size.w>size.h+1)!==layout.landscape&&Math.abs(size.w-size.h)>1,w=turn?size.h:size.w,h=turn?size.w:size.h;
 const match=matchBookSize(w,h),standard=match.kind==='exact'||match.kind==='bleed'?match.size:null;
 const nominal=standard?(w>h?{w:standard.h,h:standard.w}:{w:standard.w,h:standard.h}):{w,h},scale=fit(nominal,cell);
 // 도련이 있는 원고는 도련을 잘라 내고 재단 크기만 남깁니다.
 const cw=Math.min(cell.w,Math.min(w,nominal.w)*scale+(standard?.3:0)),ch=Math.min(cell.h,Math.min(h,nominal.h)*scale+(standard?.3:0));
 return {w:w*scale,h:h*scale,rotate:turn?90:0,scale,clip:{x:cell.x+(cell.w-cw)/2,y:cell.y+(cell.h-ch)/2,w:cw,h:ch}};
}
/** 실제로 인쇄할 면만 남깁니다. 따로 만드는 표지 용지는 뺍니다. */
export const printableSheets=plan=>plan.sheets.filter(s=>![...s.front,...(s.back||[])].every(p=>typeof p==='string'));
export const pairText=layout=>`${layout.source} 원고 → ${layout.sheet} 용지`+(layout.scale===1?' (원래 크기)':` (${Math.round(layout.scale*100)}%로 ${layout.scale<1?'줄임':'키움'})`);
export {BOOK_SIZES};

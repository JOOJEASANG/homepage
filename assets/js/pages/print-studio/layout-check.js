import {matchBookSize,pageRanges} from '../quote-book/pdf-auto-model.js';
import {mmRound} from './layout-model.js';
const near=(a,b,t=.6)=>Math.abs(a.w-b.w)<=t&&Math.abs(a.h-b.h)<=t;
const text=s=>`${Math.round(s.w)} × ${Math.round(s.h)}mm`;
/** 파일 크기에서 자른 뒤 크기를 정합니다. 표준 규격이면 그 규격을, 아니면 도련을 뺀 크기를 씁니다. */
export function autoTrim(size,bleed){
 const match=matchBookSize(size.w,size.h);
 if(match.kind==='exact'||match.kind==='bleed'){const {w,h}=match.size;return size.w>size.h?{w:h,h:w}:{w,h};}
 return {w:mmRound(size.w-2*bleed),h:mmRound(size.h-2*bleed)};
}
export function mainSize(sizes){
 const groups=[];for(const s of sizes){const g=groups.find(x=>near(x.size,s));if(g)g.count++;else groups.push({size:s,count:1});}
 return groups.sort((a,b)=>b.count-a.count)[0]?.size||null;
}
/** 모든 쪽을 한꺼번에 살펴 문제를 묶어 알려 줍니다. @returns {{text:string,page?:number}[]} */
export function checkPages(sizes,{trim,bleed,chosen}={}){
 const out=[],main=mainSize(sizes);if(!main)return out;
 const pages=test=>sizes.map((s,i)=>test(s)?i+1:0).filter(Boolean),all=list=>list.length===sizes.length;
 const add=(list,message)=>{if(list.length)out.push({text:(all(list)?(sizes.length>1?'모든 쪽':'파일'):`${pageRanges(list)}쪽`)+message,page:list[0]});};
 const same=(a,b)=>near({w:Math.min(a.w,a.h),h:Math.max(a.w,a.h)},{w:Math.min(b.w,b.h),h:Math.max(b.w,b.h)},3.5);
 if(chosen&&!same(trim,chosen))out.push({text:`견적에서 고른 크기는 ${chosen.name}인데 파일은 ${text(trim)}입니다. 견적의 크기를 확인해 주세요.`});
 const turned=pages(s=>!near(s,main)&&near({w:s.h,h:s.w},main)),odd=pages(s=>!near(s,main)&&!near({w:s.h,h:s.w},main));
 if(turned.length)out.push({text:`${pageRanges(turned)}쪽은 다른 쪽과 방향(가로·세로)이 다릅니다.`,page:turned[0]});
 if(odd.length)out.push({text:`${pageRanges(odd)}쪽은 다른 쪽과 크기가 다릅니다.`,page:odd[0]});
 const flip=s=>near({w:s.h,h:s.w},main)&&!near(s,main)?{w:s.h,h:s.w}:s,small=s=>flip(s).w<trim.w-.6||flip(s).h<trim.h-.6;
 // 크기가 다른 쪽은 위에서 이미 알렸으므로 다시 적지 않습니다.
 add(pages(s=>small(s)&&near(flip(s),main)),'이 자른 뒤 크기보다 작습니다. 가장자리가 비거나 키워서 인쇄해야 합니다.');
 if(bleed)add(pages(s=>near(flip(s),main)&&!small(s)&&(flip(s).w<trim.w+2*bleed-.6||flip(s).h<trim.h+2*bleed-.6)),`에 도련 ${bleed}mm가 없습니다. 가장자리까지 색이나 사진이 있으면 흰 테두리가 보일 수 있습니다.`);
 return out;
}

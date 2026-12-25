// 화면(SVG)과 PDF가 함께 쓰는 글자 배치 계산. 좌표는 mm, 아래로 갈수록 커집니다.
export const PT_MM=25.4/72;
const CENTER={sans:.3555,serif:.3}; // 글자 상자 가운데에서 기준선까지의 거리(글자 크기 비율)
export function graphemes(line){
 const s=typeof Intl.Segmenter==='function'?new Intl.Segmenter('ko',{granularity:'grapheme'}):null;
 return s?Array.from(s.segment(line),v=>v.segment):Array.from(line);
}
/** 글자 조각 목록: {text,x,y,anchor}. 세로쓰기는 한 글자씩, 나머지는 한 줄씩 나눕니다. */
export function textRuns(layer,rect){
 const size=layer.size*PT_MM,step=size*layer.lineHeight,x=rect.x+rect.w*layer.x/100,y=rect.y+rect.h*layer.y/100,lines=layer.text.split('\n');
 const vertical=layer.face==='spine'&&layer.writing==='vertical';
 if(!vertical)return {size,x,y,rotate:layer.face==='spine'?90:0,vertical,runs:lines.map((text,i)=>({text,x,y:y+i*step,anchor:layer.align}))};
 const runs=lines.map(graphemes).flatMap((chars,column,all)=>{
  const xx=x+((all.length-1)/2-column)*step,height=Math.max(0,chars.length-1)*step,offset=layer.align==='left'?0:layer.align==='right'?-height:-height/2;
  return chars.map((text,i)=>({text,x:xx,y:y+offset+i*step+size*CENTER[layer.font],anchor:'center'}));
 });
 return {size,x,y,rotate:0,vertical,runs};
}
/**
 * 글자가 실제로 보이는 상자(mm). 줄 간격이나 글꼴의 빈 공간은 빼고 잽니다.
 * @param width 화면에서 잰 글자 폭 (눕혀쓰기는 돌리기 전 값)
 */
export function textBox(layer,rect,width){
 const {size,x,y,rotate,vertical,runs}=textRuns(layer,rect),half=size*.46,ys=runs.map(r=>r.y-size*CENTER[layer.font]),top=Math.min(...ys)-half,h=Math.max(...ys)+half-top;
 if(vertical){const xs=runs.map(r=>r.x),left=Math.min(...xs)-half;return {x:left,y:top,w:Math.max(...xs)+half-left,h};}
 const lead=layer.align==='left'?0:layer.align==='right'?width:width/2;
 return rotate?{x:x-(top+h-y),y:y-lead,w:h,h:width}:{x:x-lead,y:top,w:width,h};
}

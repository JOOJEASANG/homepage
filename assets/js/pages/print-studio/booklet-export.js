import {PT,getEngine,centeredPlacement,embedPdfPage} from './pdf-embed.js';
import {pagePlacement,printableSheets} from './booklet-model.js?v=1';
/** 원고 PDF를 두 쪽씩 붙인 인쇄용 PDF로 만듭니다. */
export async function createBookletPDF(bytes,plan,layout,{marks=false,onProgress}={},providedEngine){
 const lib=providedEngine||await getEngine();
 let source;try{source=await lib.PDFDocument.load(bytes,{updateMetadata:false});}catch(e){throw Error(/encrypt/i.test(e.message)?'암호나 편집 제한이 걸린 PDF입니다. 제한을 풀고 다시 올려 주세요.':'이 PDF는 배치할 수 없습니다. 원본을 매장에 보내 주시면 도와드립니다.');}
 const out=await lib.PDFDocument.create(),cache=new Map(),sheets=printableSheets(plan);out.setTitle('소책자 인쇄용');
 const embed=async n=>{if(!cache.has(n))cache.set(n,await embedPdfPage(out,lib,source.getPage(n-1)));return cache.get(n);};
 for(const [index,sheet] of sheets.entries()){
  for(const face of [sheet.front,sheet.back]){
   if(!face)continue;const page=out.addPage([layout.width*PT,layout.height*PT]);
   for(const [i,number] of face.entries()){
    if(typeof number!=='number')continue;
    const item=await embed(number);if(!item.embedded)continue;
    const cell=layout.cells[i],p=pagePlacement(item,cell,layout),pos=centeredPlacement(cell,layout.height,p,p.rotate+item.rotation),c=p.clip;
    page.pushOperators(lib.pushGraphicsState(),lib.rectangle(c.x*PT,(layout.height-c.y-c.h)*PT,c.w*PT,c.h*PT),lib.clip(),lib.endPath());
    page.drawPage(item.embedded,{x:pos.x,y:pos.y,width:pos.width,height:pos.height,rotate:lib.degrees(pos.angle)});
    page.pushOperators(lib.popGraphicsState());
   }
   if(marks){
    const W=layout.width*PT,H=layout.height*PT,line=(a,b)=>page.drawLine({start:a,end:b,thickness:.3,color:lib.rgb(.4,.4,.4)}),len=4*PT;
    if(layout.stack==='h'){line({x:W/2,y:0},{x:W/2,y:len});line({x:W/2,y:H-len},{x:W/2,y:H});}else{line({x:0,y:H/2},{x:len,y:H/2});line({x:W-len,y:H/2},{x:W,y:H/2});}
   }
  }
  onProgress?.(index+1,sheets.length);
  // 쪽이 많아도 화면이 멈추지 않게 잠깐씩 넘겨줍니다.
  if(index%10===9)await new Promise(r=>setTimeout(r));
 }
 return out.save();
}

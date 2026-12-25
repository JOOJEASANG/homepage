// 원본 PDF의 한 쪽을 새 PDF에 그대로 옮기는 공용 기능. 글자와 그림은 원본 품질을 유지합니다.
export const PT=72/25.4;
const PDF_LIB='https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.esm.min.js';
let engine;
export async function getEngine(){
 engine??=import(PDF_LIB).catch(()=>{engine=undefined;throw Error('PDF 저장 모듈을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.');});
 return engine;
}
// SVG coordinates are top-down; PDF coordinates are bottom-up.
export function centeredPlacement(cell,sheetHeight,placement,clockwise){
 const theta=-clockwise*Math.PI/180,turned=((clockwise%360+360)%360)%180!==0;
 const width=(turned?placement.h:placement.w)*PT,height=(turned?placement.w:placement.h)*PT;
 const cx=(cell.x+cell.w/2)*PT,cy=(sheetHeight-cell.y-cell.h/2)*PT;
 return {x:cx-(Math.cos(theta)*width-Math.sin(theta)*height)/2,y:cy-(Math.sin(theta)*width+Math.cos(theta)*height)/2,width,height,angle:-clockwise};
}
/** @returns {{embedded, rotation:number, w:number, h:number}} w·h는 화면에 보이는 방향의 mm */
export async function embedPdfPage(out,lib,original){
 const media=original.getMediaBox(),crop=original.getCropBox();
 const left=Math.max(media.x,crop.x),bottom=Math.max(media.y,crop.y),right=Math.min(media.x+media.width,crop.x+crop.width),top=Math.min(media.y+media.height,crop.y+crop.height);
 if(!(right>left&&top>bottom))throw Error('PDF 페이지 표시 영역이 올바르지 않습니다.');
 const rotation=((original.getRotation().angle%360)+360)%360;
 if(rotation%90)throw Error('지원하지 않는 PDF 페이지 회전입니다.');
 const userUnit=original.node.get(lib.PDFName.of('UserUnit'));
 if(userUnit&&Number(userUnit.asNumber?.())!==1)throw Error('특수 PDF 단위(UserUnit)는 아직 저장을 지원하지 않습니다.');
 const w=(rotation%180?top-bottom:right-left)/PT,h=(rotation%180?right-left:top-bottom)/PT;
 // 내용이 전혀 없는 빈 쪽은 옮길 것이 없습니다.
 const embedded=original.node.Contents()?await out.embedPage(original,{left,bottom,right,top}):null;
 return {embedded,rotation,w,h};
}

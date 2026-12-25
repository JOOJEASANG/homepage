// 고객이 직접 만든 표지 파일(PDF, 사진)을 읽습니다. PDF는 글자와 그림을 원본 품질 그대로 씁니다.
import {openSource,renderSource} from './layout-source.js';
import {readCoverImage} from './cover-image.js';
import {getEngine,embedPdfPage} from './pdf-embed.js';
const MAX_FILE=50*1024*1024;
const isPdf=bytes=>String.fromCharCode(...bytes.subarray(0,1024)).includes('%PDF-');
/** 저장할 때 처음 오류가 나지 않도록 인쇄용으로 옮길 수 있는 PDF인지 먼저 확인합니다. */
async function verify(bytes,numbers){
 const lib=await getEngine();let doc;
 try{doc=await lib.PDFDocument.load(bytes,{updateMetadata:false});}catch(e){throw Error(/encrypt/i.test(e.message)?'암호나 편집 제한이 걸린 PDF입니다. 제한을 풀고 다시 올려 주세요.':'이 PDF는 표지로 쓸 수 없습니다. JPG나 PNG로 저장해서 올려 주세요.');}
 const out=await lib.PDFDocument.create();for(const n of numbers)await embedPdfPage(out,lib,doc.getPage(n-1));
}
/**
 * 첫 쪽과 마지막 쪽을 읽습니다. (앞표지·뒷표지)
 * @returns {Promise<{total:number,assets:{name,type,bytes,page?,mm?,pixels?,ratio,url}[]}>}
 */
export async function readOwnCover(blob,name,only=null){
 if(blob.size>MAX_FILE)throw Error('표지 파일은 50MB까지 올릴 수 있습니다.');
 const bytes=new Uint8Array(await blob.arrayBuffer());
 if(!isPdf(bytes)){
  if(!/\.(jpe?g|png|webp)$/i.test(name))throw Error('PDF, JPG, PNG, WebP 파일만 올릴 수 있습니다. 한글·워드 파일은 PDF로 저장해서 올려 주세요.');
  const image=await readCoverImage(blob,name);return {total:1,assets:[{...image,ratio:image.pixels.h/image.pixels.w}]};
 }
 let source;
 try{
  source=await openSource(new File([bytes],/\.pdf$/i.test(name)?name:name+'.pdf',{type:'application/pdf'}));
  const numbers=only?[Math.min(only,source.pages)]:[...new Set([1,source.pages])],assets=[];await verify(bytes,numbers);
  for(const page of numbers){const p=await renderSource(source,page,72);assets.push({name:String(name).slice(0,120),type:'pdf',bytes,page,mm:{w:p.w,h:p.h},ratio:p.h/p.w,url:p.preview});}
  return {total:source.pages,assets};
 }catch(e){throw Error(e?.name==='PasswordException'?'비밀번호가 걸린 PDF입니다. 비밀번호를 풀고 다시 올려 주세요.':/[가-힣]/.test(e.message)?e.message:'PDF를 읽지 못했습니다. 다른 파일로 시도해 주세요.');}
 finally{void source?.doc.destroy().catch(()=>{});}
}

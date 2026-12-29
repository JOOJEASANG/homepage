// 올린 사진·로고를 읽습니다. 파일은 브라우저 안에서만 처리합니다.
const MAX_FILE=50*1024*1024,MAX_PIXELS=16000000;
/** JPEG 회전 정보(EXIF Orientation). 없으면 1 */
export function jpegOrientation(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.byteLength<4||v.getUint16(0)!==0xffd8)return 1;
 for(let p=2;p+10<v.byteLength;){
  const marker=v.getUint16(p),size=v.getUint16(p+2);
  if(marker===0xffe1&&v.getUint32(p+4)===0x45786966){
   const t=p+10,little=v.getUint16(t)===0x4949;if(t+8>v.byteLength)return 1;
   const dir=t+v.getUint32(t+4,little);if(dir+2>v.byteLength)return 1;
   for(let i=0,c=v.getUint16(dir,little);i<c;i++){const e=dir+2+i*12;if(e+10>v.byteLength)return 1;if(v.getUint16(e,little)===0x112)return v.getUint16(e+8,little)||1;}
   return 1;
  }
  if((marker&0xff00)!==0xff00||marker===0xffda||size<2)return 1;
  p+=2+size;
 }
 return 1;
}
const toBlob=(canvas,type,quality)=>new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('사진을 변환하지 못했습니다.')),type,quality));
function draw(bitmap,limit){
 const scale=Math.min(1,limit),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
 canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);return canvas;
}
export async function readCoverImage(blob,name){
 if(blob.size>MAX_FILE)throw Error('사진은 한 장에 50MB까지 올릴 수 있습니다.');
 let bytes=new Uint8Array(await blob.arrayBuffer()),type=bytes[0]===0x89&&bytes[1]===0x50?'png':bytes[0]===0xff&&bytes[1]===0xd8?'jpg':null;
 const webp=String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 if(!type&&!webp)throw Error('JPG, PNG, WebP 사진만 올릴 수 있습니다.');
 let bitmap;try{bitmap=await createImageBitmap(new Blob([bytes],{type:type==='png'?'image/png':type?'image/jpeg':'image/webp'}));}catch{throw Error('사진 파일을 읽지 못했습니다. 다른 파일로 시도해 주세요.');}
 try{
  let pixels={w:bitmap.width,h:bitmap.height};
  // 회전 정보가 있거나 PDF에 바로 넣을 수 없는 형식, 너무 큰 PNG만 다시 저장합니다.
  if(webp||(type==='jpg'&&jpegOrientation(bytes)!==1)||(type==='png'&&pixels.w*pixels.h>MAX_PIXELS)){
   const canvas=draw(bitmap,Math.sqrt(MAX_PIXELS/(pixels.w*pixels.h)));type=type==='jpg'?'jpg':'png';
   bytes=new Uint8Array(await (await toBlob(canvas,type==='jpg'?'image/jpeg':'image/png',.95)).arrayBuffer());pixels={w:canvas.width,h:canvas.height};
  }
  const preview=await toBlob(draw(bitmap,1600/Math.max(bitmap.width,bitmap.height)),type==='jpg'?'image/jpeg':'image/png',.88);
  return {name:String(name||'사진').slice(0,120),type,bytes,pixels,url:URL.createObjectURL(preview)};
 }finally{bitmap.close();}
}
/** 사진 칸의 세로÷가로 비율에 맞게 가운데를 잘라 냅니다. 화소는 줄이지 않습니다. */
export async function cropCoverImage(image,ratio){
 const bitmap=await createImageBitmap(new Blob([image.bytes],{type:image.type==='png'?'image/png':'image/jpeg'}));
 try{
  const w=Math.max(1,Math.round(Math.min(bitmap.width,bitmap.height/ratio))),h=Math.max(1,Math.round(Math.min(bitmap.height,bitmap.width*ratio))),canvas=document.createElement('canvas');
  if(w>=bitmap.width-1&&h>=bitmap.height-1)return image;
  canvas.width=w;canvas.height=h;canvas.getContext('2d').drawImage(bitmap,(w-bitmap.width)/2,(h-bitmap.height)/2);
  return await readCoverImage(await toBlob(canvas,image.type==='png'?'image/png':'image/jpeg',.95),image.name);
 }finally{bitmap.close();}
}
const CHUNK=0x8000;
export function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=CHUNK)s+=String.fromCharCode(...bytes.subarray(i,i+CHUNK));return btoa(s);}
export const fromBase64=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));

// 표지 글꼴: 화면과 PDF가 같은 글꼴 파일을 씁니다. (Pretendard, 나눔명조 모두 OFL)
const CDN='https://cdn.jsdelivr.net/npm/';
const FILES={
 sans:{family:'Cover Sans',regular:'pretendard@1.3.9/dist/public/static/alternative/Pretendard-Regular.ttf',bold:'pretendard@1.3.9/dist/public/static/alternative/Pretendard-Bold.ttf'},
 serif:{family:'Cover Serif',regular:'@expo-google-fonts/nanum-myeongjo@0.4.1/400Regular/NanumMyeongjo_400Regular.ttf',bold:'@expo-google-fonts/nanum-myeongjo@0.4.1/700Bold/NanumMyeongjo_700Bold.ttf'},
};
const loading=new Map(),loaded=new Map();
let parser;
export const fontKey=(font,bold)=>font+(bold?'-bold':'-regular');
export const loadedFont=(font,bold)=>loaded.get(fontKey(font,bold));
export function loadCoverFont(font,bold){
 const key=fontKey(font,bold);
 if(!loading.has(key))loading.set(key,(async()=>{
  const spec=FILES[font];parser??=import(CDN+'opentype.js@1.3.4/dist/opentype.module.js');
  const [{parse},response]=await Promise.all([parser,fetch(CDN+spec[bold?'bold':'regular'])]);
  if(!response.ok)throw Error('글꼴 응답 오류');
  const buffer=await response.arrayBuffer(),parsed=parse(buffer);
  document.fonts.add(await new FontFace(spec.family,buffer,{weight:bold?'700':'400'}).load());
  loaded.set(key,parsed);return parsed;
 })().catch(e=>{console.warn('표지 글꼴 불러오기 실패',e);loading.delete(key);parser=undefined;throw Error('글꼴을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.');}));
 return loading.get(key);
}
export const missingGlyphs=(parsed,text)=>[...new Set(Array.from(text))].filter(ch=>!/[\s\u200b-\u200d\ufe0f]/.test(ch)&&!parsed.charToGlyphIndex(ch));

import assert from 'node:assert/strict';
import {MODES,SAMPLE_TEXTS,defaultCover,coverGeometry,normalizeCover,mergePapers,spineFromSections,fillPlacement,imageBox,imageDpi,coverFileName,ownFaces,ownPlacement,ownSpineGap,coversArea} from '../assets/js/pages/print-studio/cover-model.js';
import {textRuns} from '../assets/js/pages/print-studio/cover-text.js';
import {parsePath} from '../assets/js/pages/print-studio/cover-export.js';
import {jpegOrientation,toBase64,fromBase64} from '../assets/js/pages/print-studio/cover-image.js';
const s=defaultCover();
assert.equal(coverGeometry(s).sheets,100);
assert.equal(coverGeometry(s).spine,10);
assert.equal(coverGeometry(s).totalWidth,436);
assert.equal(coverGeometry(s).totalHeight,303);
assert.equal(coverGeometry({...s,pages:201}).spine,10.1);
assert.equal(coverGeometry({...s,sides:1}).spine,20);
assert.equal(coverGeometry({...s,spineMode:'manual',manualSpine:4.5}).totalWidth,430.5);
assert.equal(coverGeometry({...s,mode:'front'}).totalWidth,216);
assert.equal(coverGeometry({...s,width:182,height:257}).totalHeight,263);
assert.throws(()=>coverGeometry({...s,pages:1.5}),/정수/);
assert.throws(()=>coverGeometry({...s,pages:''}),/페이지/);
assert.throws(()=>coverGeometry({...s,width:20}),/가로/);
assert.throws(()=>normalizeCover({version:2}),/지원/);
assert.equal(normalizeCover({...s,frontTemplate:'https://example.org'}).frontTemplate,'plain');

const back=coverGeometry({...s,mode:'back'});assert.equal(back.totalWidth,216);assert.equal(back.front,null);assert.equal(back.spineRect,null);assert.deepEqual(back.back,{x:3,y:3,w:210,h:297});
assert.equal(normalizeCover({...s,mode:'back'}).mode,'back');
assert.equal(normalizeCover(s).layers.find(l=>l.face==='spine').writing,'vertical');
assert.equal(normalizeCover({...s,layers:s.layers.map(({writing,...l})=>l)}).layers.find(l=>l.face==='spine').writing,'rotated');

// 중철은 책등 없이 한 장, 와이어 앞뒤 따로는 같은 크기 두 쪽
const fold=coverGeometry({...s,mode:'fold'});assert.equal(fold.totalWidth,426);assert.equal(fold.spineRect,null);assert.equal(fold.front.x,fold.back.x+210);assert.equal(fold.pages.length,1);
const both=coverGeometry({...s,mode:'both'});assert.equal(both.totalWidth,216);assert.deepEqual(both.pages.map(p=>p.faces),[['front'],['back']]);assert.equal(both.areas.back.x,both.pages[1].x);assert.ok(both.viewWidth>432);
// 각 면의 영역이 겹치거나 비지 않고 인쇄 크기를 정확히 채운다
const g=coverGeometry(s);assert.equal(g.areas.back.w,213);assert.equal(g.areas.spine.x,213);assert.equal(g.areas.front.x,223);assert.equal(g.areas.front.x+g.areas.front.w,436);

// 책등: 구간별 단면·양면과 간지를 모두 더한다
const papers=mergePapers([{name:'미색모조80g',caliper:.09},{name:'레자크 200g',caliper:.25}]);
assert.equal(papers.find(p=>p.key==='mimoon80').caliper,.09);assert.equal(papers.at(-1).name,'레자크 200g');
assert.equal(spineFromSections([{pages:101,sides:2,paper:'baek80'},{pages:10,sides:1,paper:'baek100'}],mergePapers(),10),7.4);

// 사진: 꽉 채우면 도련까지 덮는다
for(const mode of Object.keys(MODES))for(const face of ['front','back','all'])for(const ratio of [.2,1,1.414,5]){
 const geo=coverGeometry({...s,mode});if(!geo.areas[face])continue;const p=fillPlacement(geo,face,ratio),box=imageBox({...p,ratio},geo.rects[face]),a=geo.areas[face];
 assert.ok(box.x<=a.x+.001&&box.y<=a.y+.001&&box.x+box.w>=a.x+a.w-.001&&box.y+box.h>=a.y+a.h-.001,mode+face+ratio);
}
assert.equal(imageDpi({width:25.4},{w:300}),300);
const photo={id:'p',type:'image',face:'all',image:'i',name:'a.jpg',width:100,ratio:1,x:50,y:50};
assert.deepEqual(normalizeCover({...s,layers:[photo]}).layers[0],photo);
assert.throws(()=>normalizeCover({...s,layers:[{...photo,width:'x'}]}),/사진 크기/);
assert.equal(normalizeCover({...s,evil:1}).evil,undefined);

// 직접 만든 표지: 면과 크기를 파일 크기로 정한다
const own=(w,h)=>({mm:{w,h},ratio:h/w}),pick=(mode,files,choice)=>ownFaces(coverGeometry({...s,mode}),files,choice).map(p=>p.file+p.face).join();
assert.equal(pick('spread',[own(436,303)]),'0all');assert.equal(pick('spread',[own(216,303)]),'0front');assert.equal(pick('spread',[own(210,297),own(210,297)]),'0front,1back');
assert.equal(pick('fold',[own(420,297),own(420,297)]),'0all');assert.equal(pick('back',[own(210,297),own(210,297)]),'1back');assert.equal(pick('front',[own(210,297),own(210,297)]),'0front');assert.equal(pick('both',[own(210,297)]),'0front');assert.equal(pick('spread',[own(210,297)],'back'),'0back');
for(const [w,h] of [[430,297],[436,303],[440,307],[426,303]]){const p=ownPlacement(g,'all',own(w,h));assert.deepEqual([p.fit,p.width,p.x,p.y],['actual',w,50,50]);}
assert.equal(ownPlacement(g,'front',own(216,303)).fit,'actual');assert.equal(ownPlacement(g,'front',own(148,210)).fit,'fill');assert.equal(ownPlacement(g,'front',{ratio:1}).fit,'contain');assert.equal(ownPlacement(g,'front',{ratio:1}).width,210);
const lay=(face,f)=>({face,ratio:f.ratio,...ownPlacement(g,face,f)});
assert.equal(coversArea(lay('all',own(436,303)),g),true);assert.equal(coversArea(lay('all',own(430,297)),g),false);assert.equal(coversArea(lay('front',own(148,210)),g),true);
assert.equal(ownSpineGap(g,{w:436,h:303}),0);assert.equal(ownSpineGap(g,{w:428,h:297}),-2);
assert.equal(normalizeCover({...s,layers:[{...photo,own:true}]}).layers[0].own,true);
// 면 안에서 맞추기: 보이는 글자 상자를 기준으로 하고, 눕혀 쓴 책등 글자도 책등 한가운데에 온다
{
 const {textBox}=await import('../assets/js/pages/print-studio/cover-text.js'),{alignShift,coverGeometry:geo,defaultCover:base}=await import('../assets/js/pages/print-studio/cover-model.js');
 const g=geo(base()),near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b),box={x:g.front.x+5,y:g.b+5,w:60,h:10};
 near(box.x+alignShift(g,'front',box,'x','start'),g.front.x+g.m);near(box.x+box.w+alignShift(g,'front',box,'x','end'),g.front.x+g.w-g.m);near(box.y+box.h/2+alignShift(g,'front',box,'y','center'),g.b+g.h/2);
 for(const writing of ['vertical','rotated']){
  const l={type:'text',face:'spine',text:'책등 제목',font:'sans',size:10,align:'center',lineHeight:1.25,writing,x:50,y:50},r=g.rects.spine,x0=r.x+r.w/2,b=textBox(l,r,20);
  near(b.y+b.h/2,r.y+r.h/2);const move=alignShift(g,'spine',b,'x','center');near(b.x+b.w/2+move,x0);assert.equal(Math.abs(move)>1,writing==='rotated');
 }
}

// 기본 디자인: 쉰 가지. 인쇄용으로 풀 수 있는 도형이고, 책 크기가 달라도 원은 원이다
const {TEMPLATES}=await import('../assets/js/pages/print-studio/cover-model.js'),{BUILTIN_NAMES}=await import('../assets/js/pages/print-studio/settings-model.js'),{designShapes}=await import('../assets/js/pages/print-studio/cover-designs.js');
assert.deepEqual(TEMPLATES,['plain',...Object.keys(BUILTIN_NAMES)]);assert.equal(TEMPLATES.length,51);assert.equal(TEMPLATES.includes('frame'),false);assert.deepEqual(designShapes('plain','front',210,297),[]);
for(const id of Object.keys(BUILTIN_NAMES))for(const face of ['front','back'])for(const [w,h] of [[210,297],[297,210],[148,210],[30,482],[482,30]]){
 const shapes=designShapes(id,face,w,h);assert.ok(shapes.length,id);
 for(const shape of shapes){assert.match(shape.fill||shape.stroke,/^#[0-9a-f]{6}$/);assert.ok(parsePath(shape.d).every(c=>c.slice(1).every(Number.isFinite)),id);assert.doesNotMatch(shape.d,/e|NaN/);assert.ok(!shape.stroke||shape.width>0);}
}
assert.equal(new Set(Object.keys(BUILTIN_NAMES).map(id=>JSON.stringify(designShapes(id,'front',210,297)))).size,50);assert.equal(new Set(Object.values(BUILTIN_NAMES)).size,50);
for(const [w,h] of [[210,297],[297,210]]){const p=parsePath(designShapes('rings','front',w,h)[0].d).slice(1,5).map(c=>c.slice(-2)),xs=p.map(v=>v[0]),ys=p.map(v=>v[1]);assert.ok(Math.abs((Math.max(...xs)-Math.min(...xs))-(Math.max(...ys)-Math.min(...ys)))<.01);}
assert.equal(normalizeCover({...s,frontTemplate:'frame'}).frontTemplate,'plain');

// 글자 배치
const spine=textRuns({...s.layers[2],text:'가나 다'},g.spineRect);assert.deepEqual(spine.runs.map(r=>r.text),['가','나',' ','다']);assert.equal(spine.rotate,0);assert.ok(spine.runs.every(r=>r.x===218));
assert.equal(textRuns({...s.layers[2],writing:'rotated'},g.spineRect).rotate,90);
assert.equal(textRuns({...s.layers[0],text:'가\n나'},g.front).runs.length,2);
assert.ok(SAMPLE_TEXTS.includes(s.layers[0].text));

assert.deepEqual(parsePath('M0 0H10V5Z').map(c=>c[0]),['M','L','L','Z']);
const curve=parsePath('M0 215Q46 179 113 230T210 220');assert.deepEqual(curve.map(c=>c[0]),['M','C','C']);assert.ok(Math.abs(curve[2][1]-(113+2/3*(180-113)))<1e-9);
assert.throws(()=>parsePath('M0 0A1 1 0 0 0 1 1'),/지원하지/);
const exif=o=>Uint8Array.from([255,216,255,225,0,34,69,120,105,102,0,0,77,77,0,42,0,0,0,8,0,1,1,18,0,3,0,0,0,1,0,o,0,0,0,0,0,0,0,0]);
assert.equal(jpegOrientation(exif(6)),6);assert.equal(jpegOrientation(exif(1)),1);assert.equal(jpegOrientation(Uint8Array.from([255,216,255,219,0,4,0,0,0,0,0,0])),1);assert.equal(jpegOrientation(exif(6).slice(0,20)),1);
const bytes=Uint8Array.from({length:70000},(_,i)=>i%256);assert.deepEqual(fromBase64(toBase64(bytes)),bytes);
assert.equal(coverFileName(s,'상반기/자료집: "1"'),'표지_상반기 자료집 1_A4_무선제본.pdf');
assert.equal(coverFileName({...s,mode:'both',size:'CUSTOM',width:297,height:210}),'표지_297x210_와이어제본-앞뒤표지.pdf');
console.log('cover geometry, spine, image, text, path and import passed');

// 견적 사양 → 표지 사양
const {coverSpecFor,coverSpecKey}=await import('../assets/js/pages/quote-book/cover-spec.js');
const inner=(type,pages,paper='baek80',size='1')=>({paperSize:size,innerPaperType:paper,innerPrintType:type,innerPages:String(pages)});
const item=(o={})=>({orderName:' 자료집 ',bindingType:'perfect',bindingDirection:'portrait-left',interleafSheets:0,innerSections:[inner('bw_duplex',7),inner('color_duplex',3)],...o});
// 컬러·흑백이 섞여도 같은 용지·양면이면 10쪽 = 5장
assert.deepEqual(coverSpecFor(item()).spec,{mode:'spread',size:'A4',landscape:false,sections:[{pages:10,sides:2,paper:'baek80'}],interleaf:0,title:'자료집'});
assert.deepEqual(coverSpecFor(item({innerSections:[inner('bw_simplex',10),inner('bw_duplex',10)],interleafSheets:'4',includeInterleaf:true})).spec.sections,[{pages:6,sides:1,paper:'baek80'},{pages:10,sides:2,paper:'baek80'}]);
assert.equal(coverSpecFor(item({bindingType:'saddle',innerSections:[inner('bw_duplex',8,'baek80','a5')],bindingDirection:'landscape-left'})).spec.size,'A5');
for(const [f,b,m] of [[true,false,'front'],[false,true,'back'],[true,true,'both'],[undefined,undefined,'front']])assert.equal(coverSpecFor(item({bindingType:'wire',wireCoverFront:f,wireCoverBack:b,bindingDirection:'portrait-top'})).spec.mode,m);
assert.match(coverSpecFor(item({bindingType:''})).error,/먼저/);assert.match(coverSpecFor(item({bindingType:'none'})).error,/제본 안함/);assert.match(coverSpecFor(item({bindingDirection:'landscape-top'})).error,/위쪽/);
const key=o=>coverSpecKey(coverSpecFor(item(o)).spec);
assert.notEqual(key(),key({innerSections:[inner('bw_duplex',20)]}));assert.equal(key({orderName:'x'}),key());
assert.equal(key({bindingType:'saddle'}),key({bindingType:'saddle',innerSections:[inner('bw_duplex',20)]}));
console.log('quote to cover spec passed');

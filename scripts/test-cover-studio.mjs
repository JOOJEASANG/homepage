import assert from 'node:assert/strict';
import {MODES,SAMPLE_TEXTS,defaultCover,coverGeometry,coverExportPages,normalizeCover,mergePapers,spineFromSections,fillPlacement,imageBox,imageDpi,coverFileName,ownFaces,ownPlacement,ownSpineGap,coversArea} from '../assets/js/pages/print-studio/cover-model.js';
import {textRuns} from '../assets/js/pages/print-studio/cover-text.js';
import {SHAPES,SHAPE_GROUPS,LEGACY_SHAPE_IDS,newShape,shapePaths,shapeBox,shapeThumbnail,edgePlacement,wrapPlacement,softColor,pathData} from '../assets/js/pages/print-studio/cover-shapes.js';
import {jpegOrientation,toBase64,fromBase64} from '../assets/js/pages/print-studio/cover-image.js';
const s=defaultCover(),byId=id=>s.layers.find(l=>l.id===id);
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

// 모양 모음: 이름이 겹치지 않고, 어떤 크기·각도로 놓아도 좌표가 유한하며, 상자가 놓은 크기와 맞는다
{
 const {TEMPLATES,MAX_LAYERS}=await import('../assets/js/pages/print-studio/cover-model.js'),r=g.rects.front,close=(a,b,d,m)=>assert.ok(Math.abs(a-b)<=d,`${m}: ${a} ≠ ${b}`);
 assert.deepEqual(TEMPLATES,['plain']);assert.deepEqual([s.frontTemplate,s.backTemplate],['plain','plain']);
 const ids=Object.keys(SHAPES);assert.ok(ids.length>=100);assert.equal(Object.values(SHAPE_GROUPS).flat().length,42);assert.deepEqual([...LEGACY_SHAPE_IDS,...Object.values(SHAPE_GROUPS).flat()],ids);assert.ok(Object.values(SHAPE_GROUPS).flat().every(id=>id.startsWith('ed-')));assert.equal(new Set(ids.map(id=>SHAPES[id].name)).size,ids.length);
 assert.equal(new Set(ids.map(id=>JSON.stringify(SHAPES[id].parts))).size,ids.length);
 for(const id of ids){
  assert.match(SHAPES[id].color,/^#[0-9a-f]{6}$/);assert.doesNotMatch(shapeThumbnail(id),/NaN|undefined/);
  const l=newShape('a',id,'front');assert.deepEqual(normalizeCover({...s,layers:[l]}).layers[0],{...l});
  for(const change of [{},{rotate:37,flip:true},{width:5,height:200},{width:300,height:1}])for(const p of shapePaths({...l,...change},r)){assert.match(p.color,/^#[0-9a-f]{6}$/);assert.ok(p.width>=0);assert.doesNotMatch(pathData(p.path),/NaN|e/);assert.equal(p.path[0][0],'M');}
  const b=shapeBox(l,r);close(b.x+b.w/2,r.x+r.w/2,l.width*.2,id);assert.ok(b.w<=l.width*1.2+1&&b.h<=l.height*1.2+1.5,id);
 }
 const sq={...newShape('a','square','front'),width:40,height:20},c={x:r.x+r.w/2,y:r.y+r.h/2},box=l=>{const b=shapeBox(l,r);return [b.x-c.x,b.y-c.y,b.w,b.h];};
 box(sq).forEach((v,i)=>close(v,[-20,-10,40,20][i],1e-9,'square'));box({...sq,rotate:90}).forEach((v,i)=>close(v,[-10,-20,20,40][i],1e-9,'turned'));
 // 뒤집으면 좌우만 바뀌고, 늘여도 선 굵기는 그대로다
 const tri={...newShape('a','righttriangle','front'),width:10,height:10},first=l=>shapePaths(l,r)[0].path[0].slice(1);close(first(tri)[0],c.x-5,1e-9,'flip');close(first({...tri,flip:true})[0],c.x+5,1e-9,'flip');close(first({...tri,flip:true})[1],c.y-5,1e-9,'flip');
 const line=newShape('a','line','front'),thick=l=>shapePaths(l,r)[0].width;close(thick({...line,width:line.width*2}),thick(line),1e-9,'line');close(thick({...line,weight:2}),thick(line)*2,1e-9,'weight');
 // 면 장식은 어떤 크기의 면에서도 도련 끝에 딱 붙고, 뒷표지에서는 좌우가 뒤집힌다
 for(const [w,h] of [[210,297],[148,210],[297,210]])for(const face of ['front','back'])for(const id of ids.filter(id=>SHAPES[id].at)){
  const geo=coverGeometry({...s,size:'CUSTOM',width:w,height:h}),a=geo.areas[face],p=edgePlacement(id,a,face==='back'),{at:[ax,ay],fill=''}=SHAPES[id],x=face==='back'?1-ax:ax,m=[id,face,w].join();
  assert.equal(p.flip,face==='back');assert.ok(p.width<=a.w+1e-9&&p.height<=a.h+1e-9,m);
  if(x===0||fill.includes('w'))close(p.cx-p.width/2,a.x,1e-9,m);if(x===1||fill.includes('w'))close(p.cx+p.width/2,a.x+a.w,1e-9,m);if(ay===1||fill.includes('h'))close(p.cy+p.height/2,a.y+a.h,1e-9,m);if(ay===0||fill.includes('h'))close(p.cy-p.height/2,a.y,1e-9,m);
 }
 // 제목 틀은 글자를 한가운데에 두고 면 안에 들어온다
 for(const id of ids.filter(id=>SHAPES[id].wrap)){const b={x:50,y:80,w:90,h:40},p=wrapPlacement(id,b,g.rects.front,10);close(p.cx,95,1e-9,id);close(p.cy,100,1e-9,id);assert.ok(p.width>b.w&&p.width<=190,id);assert.ok(SHAPES[id].wrap==='title'||p.height>b.h+20,id);}
 // 두 번째 색은 따로 고르지 않으면 기본 색을 옅게 쓴다
 const colors=l=>new Set(shapePaths(l,r).map(p=>p.color)),flower={...newShape('a','flower','front'),color:'#336699'};assert.deepEqual([...colors(flower)],['#336699',softColor('#336699')]);assert.deepEqual([...colors({...flower,color2:'#ff0000'})],['#336699','#ff0000']);
 // 편집 파일: 모르는 모양은 버리고, 잘못된 값은 막고, 각도와 색은 바로잡는다
 const load=l=>normalizeCover({...s,layers:[l]}).layers;assert.deepEqual(load({...sq,shape:'none'}),[]);assert.deepEqual(load({...sq,shape:'constructor'}),[]);assert.throws(()=>load({...sq,width:'x'}),/모양 가로/);
 assert.equal(load({...sq,rotate:270})[0].rotate,-90);assert.equal(load({...sq,color:'red'})[0].color,SHAPES.square.color);assert.equal(load({...sq,color2:'url(x)'})[0].color2,'');assert.equal(load({...sq,face:'all'})[0].face,'front');
 assert.throws(()=>normalizeCover({...s,layers:Array(MAX_LAYERS+1).fill(sq)}),/지원/);
 // 순서: 새 파일은 저장한 그대로, 예전 파일은 전체 사진 → 면 사진 → 글자
 const text=byId('title'),mix=[text,{...photo,id:'f',face:'front'},photo],order=o=>normalizeCover({...s,ordered:o,layers:mix}).layers.map(l=>l.id);assert.deepEqual(order(true),[text.id,'f','p']);assert.deepEqual(order(undefined),['p','f',text.id]);
 assert.equal(normalizeCover({...s,frontTemplate:'corner'}).frontTemplate,'plain');assert.equal(normalizeCover({...s,frontColor:'#123456',backColor:'x'}).frontColor,'#123456');assert.equal(normalizeCover({...s,backColor:'x'}).backColor,'#ffffff');
}

// 완성 디자인: 어떤 책 크기에서도 도련까지 채우고, 글자가 안전선 안에서 겹치지 않는다
{
 const {DESIGNS,GROUPS,PALETTES,designOf,designId,designColors,usesColor,inkOn,designArt,designSlot,designLook,designTexts}=await import('../assets/js/pages/print-studio/cover-designs.js'),{textBox}=await import('../assets/js/pages/print-studio/cover-text.js');
 assert.ok(DESIGNS.length>=98);assert.equal(new Set(DESIGNS.map(d=>d.key)).size,DESIGNS.length);assert.equal(new Set(DESIGNS.map(d=>d.name)).size,DESIGNS.length);
 for(const group of Object.keys(GROUPS))assert.ok(DESIGNS.some(d=>d.group===group),group);for(const [,...c] of PALETTES)for(const v of c)assert.match(v,/^#[0-9a-f]{6}$/);
 const ends=p=>p.flatMap(([,...v])=>v.length?[v.slice(-2)]:[]),ids=['title','subtitle','org','spine','spine-org'];
 const wide=(text,size)=>Array.from(text).length*size*.9; // 실제 글꼴보다 넉넉하게 잡은 폭
 for(const [w,h] of [[210,297],[148,210],[182,257],[297,210],[210,210],[120,297]])for(const mode of ['spread','both'])for(const d of DESIGNS){
  const state={...s,mode,size:'CUSTOM',width:w,height:h,...designColors(d)},geo=coverGeometry(state),m=[d.key,w,h,mode].join();state.spineColor=state.designMain;
  for(const face of ['front','back']){
   const a=geo.areas[face],art=designArt(d,face,geo,state);assert.deepEqual(ends(art[0].path),[[a.x,a.y],[a.x+a.w,a.y],[a.x+a.w,a.y+a.h],[a.x,a.y+a.h]],m);
   for(const item of art){assert.match(item.color,/^#[0-9a-f]{6}$/,m);if(item.glow){assert.ok(item.glow.r>0);continue;}assert.doesNotMatch(pathData(item.path),/NaN|undefined|e/,m);assert.ok(item.alpha==null||item.alpha>0&&item.alpha<=1,m);assert.ok(item.width==null||item.width>0&&item.width<40,m);}
  }
  // 가장자리에 닿는 네모는 도련 끝까지 이어진다
  const edge=designArt(d,'front',geo,state).slice(1)[(d.front.findIndex(([k,x,,rw])=>k==='r'&&x===0&&rw===1))];if(edge){const xs=ends(edge.path).map(p=>p[0]);assert.deepEqual([Math.min(...xs),Math.max(...xs)],[geo.areas.front.x,geo.areas.front.x+geo.areas.front.w],m);}
  const looks=Object.fromEntries(ids.map(id=>[id,{lineHeight:1.25,writing:'rotated',...designLook(d,id)}]));
  for(const [title,subtitle,org] of [d.say,['2027학년도 겨울방학 중학교 수학 집중 특강 교재','개념부터 심화까지 여섯 주 완성','푸른수학학원 교재개발팀']]){
   const texts=designTexts(d,{title,subtitle,org,spine:title,'spine-org':org},looks,geo,state,wide),r=geo.front,boxes={};assert.deepEqual(Object.keys(texts).sort(),(mode==='spread'?ids:ids.slice(0,3)).slice().sort(),m);
   for(const [id,t] of Object.entries(texts)){
    const face=id.startsWith('spine')?'spine':'front',l={...looks[id],...t,type:'text',face};assert.equal(t.text.replace(/\n/g,' '),{title,subtitle,org,spine:title,'spine-org':org}[id],m);assert.deepEqual(normalizeCover({...state,layers:[{...l,id,spot:[t.x,t.y,t.size,t.color],flow:t.text}]}).layers[0].spot,[t.x,t.y,t.size,t.color]);
    boxes[id]=textBox(l,geo.rects[face],Math.max(...t.text.split('\n').map(row=>wide(row,t.size*25.4/72))));
   }
   for(const id of ids.slice(0,3)){const b=boxes[id];assert.ok(b.x>=r.x+geo.m-.1&&b.x+b.w<=r.x+r.w-geo.m+.3&&b.y>=r.y+geo.m-.1&&b.y+b.h<=r.y+r.h-geo.m+.1,m+id+JSON.stringify(b));}
   assert.ok(boxes.title.y+boxes.title.h<=boxes.subtitle.y&&boxes.subtitle.y+boxes.subtitle.h<=boxes.org.y+.01,m+' 글자가 겹칩니다');
   if(mode==='spread'){const sr=geo.rects.spine,a=boxes.spine,b=boxes['spine-org'];assert.ok(a.x>=sr.x&&a.x+a.w<=sr.x+sr.w&&a.y>=sr.y+geo.m-.1&&a.y+a.h<=b.y&&b.y+b.h<=sr.y+sr.h-geo.m+.1,m+' 책등');}
  }
  const slot=designSlot(d,geo);assert.equal(!!slot,!!d.slot);if(slot)assert.ok(slot.w>w*.25&&slot.h>h*.25,m);
 }
 assert.equal(designSlot(designOf('design-bz-photo'),g).w,g.areas.front.w);assert.equal(usesColor(designOf('design-side-band'),'point'),false);assert.equal(usesColor(designOf('design-tb-season'),'point'),true);
 assert.equal(inkOn('#1f3354'),'#ffffff');assert.equal(inkOn('#fff6ea'),'#1f2933');assert.equal(designOf('plain'),null);assert.equal(designOf('design-constructor'),null);
 const kept=normalizeCover({...s,frontTemplate:designId(DESIGNS[0]),backTemplate:'design-none',designMain:'#123456',designPoint:'red'});assert.deepEqual([kept.frontTemplate,kept.backTemplate,kept.designMain,kept.designPoint],['design-'+DESIGNS[0].key,'plain','#123456',s.designPoint]);
 assert.equal(normalizeCover({...s,layers:[{...byId('title'),spot:[1,'x',2,'#ffffff']}]}).layers[0].spot,undefined);
}

// 글자 배치
const spine=textRuns({...byId('spine'),text:'가나 다'},g.spineRect);assert.deepEqual(spine.runs.map(r=>r.text),['가','나',' ','다']);assert.equal(spine.rotate,0);assert.ok(spine.runs.every(r=>r.x===218));
assert.equal(textRuns({...byId('spine'),writing:'rotated'},g.spineRect).rotate,90);
assert.equal(textRuns({...byId('title'),text:'가\n나'},g.front).runs.length,2);
assert.ok(SAMPLE_TEXTS.includes(byId('title').text));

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

// Independent face palettes, legacy project compatibility, standalone PDF geometry.
{
 const {DESIGNS,designId,designColors,designArt,faceDesignState,designFaceState,backgroundMode,spinePointKey}=await import('../assets/js/pages/print-studio/cover-designs.js');
 assert.equal(DESIGNS.length,172);
 const featured=DESIGNS.filter(d=>d.collection==='signature');assert.equal(featured.length,64);
 const legacyFeatured=featured.find(d=>!d.whiteCollection);const artwork=designArt(legacyFeatured,'front',g,{...s,...designColors(legacyFeatured)});assert.ok(artwork.length>20&&artwork.some(r=>r.path?.some(([kind])=>kind==='C')));
 assert.equal(DESIGNS.filter(d=>d.whiteCollection).length,48);
 for(const d of DESIGNS){
  const c={...s,...designColors(d),faceBackgrounds:{front:'white',back:'transparent'}};
  assert.equal(designArt(d,'front',g,c)[0].color,'#ffffff');
  const whiteBack=designArt(d,'back',g,{...c,faceBackgrounds:{back:'white'}});
  assert.deepEqual(designArt(d,'back',g,c),whiteBack.slice(1),d.key);
  for(const face of ['front','back'])assert.equal(designFaceState(d,c,face)[d.bg[face==='front'?0:1]==='main'?'designMain':'designPaper'],'#ffffff');
 }
 assert.deepEqual(normalizeCover({...s,faceBackgrounds:{front:'white',back:'transparent',spine:'original'}}).faceBackgrounds,{front:'white',back:'transparent'});
 assert.deepEqual(normalizeCover({...s,faceBackgrounds:{front:'invalid'}}).faceBackgrounds,{});
 assert.equal(backgroundMode(normalizeCover({...s,faceBackgrounds:undefined}),'front'),'original');
 const [front,back,spine]=DESIGNS;
 const state={...s,frontTemplate:designId(front),backTemplate:designId(back),spineTemplate:designId(spine),faceColors:{front:designColors(front),back:designColors(back),spine:designColors(spine)},linkSpineText:false};
 const next=normalizeCover(state);
 assert.deepEqual(next.faceColors,state.faceColors);assert.equal(next.linkSpineText,false);assert.equal(next.spineTemplate,state.spineTemplate);
 assert.equal(normalizeCover({...state,faceColors:{front:{designMain:'url(x)'}}}).faceColors.front.designMain,undefined);
 assert.equal(normalizeCover({...s,spineTemplate:undefined,faceColors:undefined}).spineTemplate,'plain');
 assert.equal(faceDesignState(next,'back').designMain,designColors(back).designMain);
 for(const d of DESIGNS){
  const c={...s,...designColors(d)};
  assert.ok(designArt(d,'back',g,c).length>1,d.key+' back');
  const items=designArt(d,'spine',g,c);assert.deepEqual(items.map(i=>i.color),[c.designMain,c[spinePointKey(d)]],d.key+' spine');
  // 책등은 색상과 포인트 띠 하나뿐이고, 띠는 글자가 놓이는 안전 여백 안으로 들어오지 않는다
  assert.ok(items[1].path.filter(p=>p.length>1).every(p=>p[2]>=g.spineRect.y+g.spineRect.h-g.m),d.key+' spine point');
  assert.ok(items.every(i=>!pathData(i.path).includes('NaN')));
 }
 for(const mode of Object.keys(MODES))for(const face of ['front','back','spine']){
  const geo=coverGeometry({...s,mode}),r=geo.rects[face];
  if(!r){assert.throws(()=>coverExportPages(geo,face),/출력할/);continue;}
  const [page]=coverExportPages(geo,face);
  assert.equal(page.w,r.w+2*geo.b);assert.equal(page.h,geo.totalHeight);assert.equal(page.x,r.x-geo.b);assert.equal(page.target,face);
 }
 assert.throws(()=>coverExportPages(coverGeometry({...s,pages:0}),'spine'),/출력할/);
 assert.match(coverFileName(s,'','spine'),/책등.pdf$/);
}
console.log('independent cover faces, palettes and partial output geometry passed');

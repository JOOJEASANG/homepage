import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {PDFDocument,rgb,degrees} from 'pdf-lib';
import {connectBackend,createBackend,samplePrices} from './_memory-backend.mjs';
// 운영 사이트의 점검 스위치가 켜져 있어도 이 화면만 따로 확인합니다.
test.beforeEach(({page})=>page.route('**/assets/js/maintenance-check.js*',route=>route.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:'// E2E: live maintenance redirect isolated.'})));
const mm=v=>v*25.4/72;
const open=async page=>{await page.goto('/cover-studio.html',{waitUntil:'domcontentloaded'});await expect(page.locator('#download-pdf')).toBeEnabled();};
const readPDF=async bytes=>(await PDFDocument.load(bytes)).getPages().map(p=>{const s=p.getSize(),t=p.getTrimBox();return [s.width,s.height,t.x,t.width,t.height].map(v=>Math.round(mm(v)*10)/10);});
async function download(page){const [d]=await Promise.all([page.waitForEvent('download',{timeout:20000}),page.locator('#download-pdf').click()]);return {name:d.suggestedFilename(),pages:await readPDF(readFileSync(await d.path()))};}
const CDN='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/',PT=72/25.4;
const servePDF=page=>page.context().route(CDN+'**',route=>{const path=route.request().url().slice(CDN.length);if(!/^(build\/pdf(?:\.worker)?\.min\.mjs|cmaps\/[\w.-]+|standard_fonts\/[\w.-]+)$/.test(path))return route.abort();return route.fulfill({body:readFileSync(resolve('node_modules/pdfjs-dist',path)),contentType:path.endsWith('.mjs')?'application/javascript':'application/octet-stream',headers:{'access-control-allow-origin':'*'}});});
async function ownPDF(name,sizes,edit){const doc=await PDFDocument.create();sizes.forEach(([w,h],i)=>{const p=doc.addPage([w*PT,h*PT]);p.drawRectangle({x:0,y:0,width:w*PT,height:h*PT,color:rgb(.9,.95,1)});p.drawText('OWN'+(i+1),{x:60,y:60,size:40});edit?.(p,i);});return {name,mimeType:'application/pdf',buffer:Buffer.from(await doc.save())};}
const picture=async(page,w=600,h=300)=>({name:'우리 로고.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(([w,h])=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#c33';x.fillRect(0,0,w,h/2);return c.toDataURL('image/png').split(',')[1];},[w,h]),'base64')});

test('spine follows pages and sides, and every cover type becomes a print-size PDF',async({page})=>{
 await open(page);
 await expect(page.locator('#spine-width')).toHaveText('10');
 await expect(page.locator('#cover-dimensions')).toHaveText('436 × 303 mm (도련 포함)');
 await page.locator('#pages').fill('201');await page.locator('#pages').blur();
 await expect(page.locator('#spine-width')).toHaveText('10.1');
 await page.locator('#sides').selectOption('1');
 await expect(page.locator('#spine-width')).toHaveText('20.1');
 await page.locator('#undo').click();
 await expect(page.locator('#spine-width')).toHaveText('10.1');
 await page.locator('#paper').selectOption('mimoon100');
 await expect(page.locator('#spine-width')).toHaveText('12.12');
 await page.locator('#paper').selectOption('mimoon80');
 // 예시 문구가 남아 있으면 인쇄 파일을 만들지 않습니다.
 await page.locator('#attach-pdf').click();
 await expect(page.locator('#studio-status')).toContainText('예시 문구');
 await page.locator('#layer-text').fill('테스트 표지');
 await expect(page.locator('#cover-svg [data-layer="title"]')).toHaveText('테스트 표지');
 await expect(page.locator('#cover-svg [data-layer="spine"] tspan')).toHaveText(['테','스','트','\u00a0','표','지']);
 await page.locator('.layer-row').filter({hasText:'부제목'}).locator('.layer-delete').click();
 expect(await download(page)).toEqual({name:'표지_A4_무선제본.pdf',pages:[[436.1,303,3,430.1,297]]});
 for(const [mode,name,pages] of [['fold','중철제본',[[426,303,3,420,297]]],['front','와이어제본-앞표지',[[216,303,3,210,297]]],['both','와이어제본-앞뒤표지',[[216,303,3,210,297],[216,303,3,210,297]]]]){
  await page.locator('#mode').selectOption(mode);
  await expect(page.locator('#spine-settings')).toBeHidden();
  expect(await download(page)).toEqual({name:`표지_A4_${name}.pdf`,pages});
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});

test('photos can be placed, filled, checked for resolution and kept in the saved project',async({page})=>{
 await open(page);
 await page.locator('#add-image').setInputFiles(await picture(page));
 await expect(page.locator('#image-editor')).toBeVisible();
 await expect(page.locator('#cover-svg image.art-image')).toHaveCount(1);
 await expect(page.locator('#cover-warning')).toContainText('흐리게 인쇄될 수 있습니다');
 await page.locator('#image-face').selectOption('all');
 await expect(page.locator('.layer-select').filter({hasText:'앞뒤 전체'})).toHaveCount(1);
 const cover=await page.locator('#cover-svg image.art-image').evaluate(n=>['x','y','width','height'].map(k=>Number(n.getAttribute(k))));
 expect(cover[0]).toBeLessThanOrEqual(0);expect(cover[1]).toBeLessThanOrEqual(.02);expect(cover[0]+cover[2]).toBeGreaterThanOrEqual(435.98);expect(cover[1]+cover[3]).toBeGreaterThanOrEqual(302.98);
 await page.locator('.layer-select').filter({hasText:'앞표지 · 제목'}).click();await page.locator('#layer-text').fill('사진 표지');
 await page.locator('.layer-select').filter({hasText:'부제목'}).click();await page.locator('#layer-text').fill('漢字');await page.locator('#layer-text').blur();
 await page.locator('#download-pdf').click();
 await expect(page.locator('#studio-status')).toContainText('"漢 字" 글자는');
 await page.locator('#layer-text').fill('부제');
 expect((await download(page)).pages).toEqual([[436,303,3,430,297]]);
 const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save-project').click()]);
 const project=readFileSync(await saved.path());
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#download-pdf')).toBeEnabled();
 await page.locator('#load-project').setInputFiles({name:'cover.json',mimeType:'application/json',buffer:project});
 await expect(page.locator('#cover-svg image.art-image')).toHaveCount(1);
 await expect(page.locator('#cover-svg [data-layer="title"]')).toHaveText('사진 표지');
 await page.locator('#add-image').setInputFiles({name:'a.jpg',mimeType:'image/jpeg',buffer:Buffer.from('not an image')});
 await expect(page.locator('#studio-status')).toContainText('JPG, PNG, WebP');
});

test('dragging moves text and one undo puts it back',async({page})=>{
 await open(page);
 const title=page.locator('#cover-svg [data-layer="title"]');
 // 글꼴을 불러온 뒤 그림이 다시 그려지므로, 바뀌지 않는 바깥 틀로 화면을 옮깁니다.
 await page.locator('#cover-svg').scrollIntoViewIfNeeded();await expect(title).toBeVisible();
 let box;await expect.poll(async()=>(box=await title.boundingBox())?.width>0).toBe(true);
 const x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x,y+20);await page.mouse.move(x,y+40);await page.mouse.up();
 expect(Number(await page.locator('#layer-y').inputValue())).toBeGreaterThan(31);
 await page.locator('#undo').click();
 await expect(page.locator('#layer-y')).toHaveValue('30');
 await expect(page.locator('#undo')).toBeDisabled();
});

test('align buttons and centre magnet place text exactly within each face',async({page})=>{
 await open(page);
 const align=name=>page.locator('#layer-align').getByRole('button',{name,exact:true}),x=page.locator('#layer-x'),y=page.locator('#layer-y');
 const pick=name=>page.locator('.layer-select').filter({hasText:name}).click();
 // 앞표지: 오른쪽·아래에 맞춘 뒤 내용을 고쳐도 오른쪽 안전선을 지키고, 가운데로 되돌아온다
 await pick('앞표지 · 제목');await expect(page.locator('#align-title')).toHaveText('앞표지 안에서 맞추기');await expect(align('가운데')).toHaveAttribute('aria-pressed','true');
 await align('오른쪽').click();await expect(align('오른쪽')).toHaveAttribute('aria-pressed','true');await expect(x).toHaveValue('95.24'); // 210mm 가운데 안전선 200mm 자리
 await page.locator('#layer-text').fill('훨씬 더 긴 제목입니다');await page.locator('#layer-text').blur();await expect(x).toHaveValue('95.24');await expect(align('오른쪽')).toHaveAttribute('aria-pressed','true');
 await align('아래').click();expect(Number(await y.inputValue())).toBeGreaterThan(90);
 // 안전선에 딱 맞춘 글자는 경고하지 않고, 넘어가면 경고한다
 const warning=page.locator('#cover-warning');await expect(warning).not.toContainText('안전선');await page.getByRole('button',{name:'아래쪽 이동',exact:true}).click();await expect(warning).toContainText('앞표지 글자가 안전선');
 await align('가운데').click();await align('중간').click();await expect(x).toHaveValue('50');await expect(align('중간')).toHaveAttribute('aria-pressed','true');
 await page.locator('#undo').click();expect(Number(await y.inputValue())).toBeGreaterThan(90);
 // 여러 글자를 한 번에 가운데로
 await align('왼쪽').click();await page.getByRole('button',{name:'앞표지 글자 모두 가운데로'}).click();await expect(x).toHaveValue('50');
 // 책등: 좌우는 가운데만 되고, 눕혀 써도 책등 한가운데에 있다
 await pick('책등 ·');await expect(page.locator('#align-title')).toHaveText('책등 안에서 맞추기');await expect(align('왼쪽')).toBeDisabled();await expect(align('위')).toBeEnabled();
 await page.locator('#layer-writing').selectOption('rotated');await expect(align('가운데')).toHaveAttribute('aria-pressed','true');expect(Number(await x.inputValue())).toBeLessThan(45);
 await align('위').click();await expect(align('위')).toHaveAttribute('aria-pressed','true');await align('중간').click();await expect(y).toHaveValue('50');
 // 자석: 가운데 가까이 끌면 붙고 안내선이 보이며, 끄면 붙지 않는다
 await pick('부제목');await align('위').click();await page.locator('#cover-svg').scrollIntoViewIfNeeded();
 const drag=async(dx,dy)=>{const b=await page.locator('#cover-svg [data-layer="subtitle"]').boundingBox(),px=b.x+b.width/2,py=b.y+b.height/2;await page.mouse.move(px,py);await page.mouse.down();await page.mouse.move(px+dx/2,py+dy/2);await page.mouse.move(px+dx,py+dy);};
 await drag(4,12);await expect(page.locator('#cover-svg .snap-line[data-axis="x"]')).toHaveCount(1);await expect(x).toHaveValue('50');await page.mouse.up();await expect(page.locator('#cover-svg .snap-line')).toHaveCount(0);await expect(align('가운데')).toHaveAttribute('aria-pressed','true');
 await drag(20,0);await expect(page.locator('#cover-svg .snap-line[data-axis="x"]')).toHaveCount(0);await page.mouse.up();expect(Number(await x.inputValue())).toBeGreaterThan(50.5);
 await align('가운데').click();await page.locator('#snap-center').uncheck();await page.locator('#cover-svg').scrollIntoViewIfNeeded();await drag(4,0);await page.mouse.up();expect(Number(await x.inputValue())).toBeGreaterThan(50);
});

test('spine upright writing, nudge, delete and standalone covers',async({page})=>{
 await open(page);
 await page.locator('.layer-select').filter({hasText:'책등 ·'}).click();
 await expect(page.locator('#layer-writing')).toHaveValue('vertical');
 await page.locator('#layer-text').fill('책등문자');await page.locator('#layer-text').blur();
 const spine=page.locator('#cover-svg [data-layer="spine"]');
 await expect(spine.locator('tspan')).toHaveText(['책','등','문','자']);
 expect(await spine.getAttribute('transform')).toBeNull();
 const y=Number(await page.locator('#layer-y').inputValue());
 await page.getByRole('button',{name:'아래쪽 이동',exact:true}).click();
 expect(Number(await page.locator('#layer-y').inputValue())).toBeGreaterThan(y);
 await page.locator('#layer-writing').selectOption('rotated');
 await expect(spine).toHaveAttribute('transform',/^rotate\(90 /);
 await page.locator('#layer-writing').selectOption('vertical');
 await page.locator('#add-face').selectOption('spine');await page.locator('#add-text').click();
 await expect(page.locator('.layer-row')).toHaveCount(4);
 await page.locator('.layer-row').filter({hasText:'새 문구'}).locator('.layer-delete').click();
 await expect(page.locator('.layer-row')).toHaveCount(3);
 await page.locator('#undo').click();await expect(page.locator('.layer-row')).toHaveCount(4);
 await page.locator('#mode').selectOption('back');
 await expect(page.locator('#cover-dimensions')).toHaveText('216 × 303 mm (도련 포함)');
 await expect(page.locator('#spine-settings')).toBeHidden();
 await expect(page.locator('#cover-svg [data-layer]')).toHaveCount(0);
 await expect(page.locator('#add-face')).toHaveValue('back');
 await page.locator('#add-text').click();await expect(page.locator('.layer-select')).toContainText('뒷표지');
 await page.locator('#remove-text').click();await expect(page.locator('.layer-row')).toHaveCount(0);
 await page.locator('#mode').selectOption('front');
 await expect(page.locator('#cover-svg [data-layer]')).toHaveCount(2);
 await page.locator('#mode').selectOption('spread');
 await expect(page.locator('#cover-dimensions')).toHaveText('436 × 303 mm (도련 포함)');
 await expect(spine).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});

test('standalone cover is handed to the book quote page and survives a reload',async({page})=>{
 await open(page);
 await page.locator('#layer-text').fill('전달 표지');
 await page.locator('.layer-row').filter({hasText:'부제목'}).locator('.layer-delete').click();
 await page.locator('#attach-pdf').click();
 await expect(page).toHaveURL(/\/quote-book\.html#studio-handoff$/,{timeout:20000});await expect(page.locator('[data-studio-add]')).toBeEnabled();
 const files=()=>page.locator('#quote-attachments').evaluate(e=>Array.from(e.files).map(f=>f.name));
 await page.locator('[data-studio-add]').click();await expect.poll(files).toEqual(['표지_A4_무선제본.pdf']);
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('[data-studio-add]')).toBeEnabled();await page.locator('[data-studio-add]').click();await expect.poll(files).toHaveLength(1);
});

test('book quote opens the cover maker with its own size and spine, then attaches the PDF',async({page})=>{
 await connectBackend(page,createBackend({'settings/unitPriceConfig':samplePrices}),{});
 await page.goto('/quote-book.html',{waitUntil:'domcontentloaded'});await expect(page.locator('#loading-overlay')).toBeHidden();
 const status=page.locator('.cover-maker-status'),button=page.locator('.cover-maker-btn'),frame=page.frameLocator('#cover-dialog iframe');
 await button.click();await expect(status).toContainText('제본방식을 먼저');
 await page.locator('.orderName').fill('상반기 자료집');
 await page.locator('.binding-options [data-value="perfect"]').click();
 await page.locator('.paperSize').selectOption('0.9');await page.locator('.innerPages').fill('120');
 await page.locator('#quote-attachments').setInputFiles({name:'내지.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4')});
 await button.click();
 await expect(frame.locator('#spine-width')).toHaveText('6');
 await expect(frame.locator('#cover-dimensions')).toHaveText('376 × 263 mm (도련 포함)');
 // 창은 화면을 꽉 채우고, PC에서는 화면 전체가 아니라 양옆 설정만 스크롤된다
 const view=page.viewportSize();expect(await page.locator('#cover-dialog').boundingBox()).toEqual({x:0,y:0,width:view.width,height:view.height});
 if(view.width>1100){
  const fit=await frame.locator('#cover-app').evaluate(()=>{const box=s=>document.querySelector(s).getBoundingClientRect(),stage=box('#cover-stage'),art=box('#cover-svg');return {page:document.documentElement.scrollHeight-innerHeight,app:document.querySelector('#cover-app').scrollHeight-document.querySelector('#cover-app').clientHeight,inside:art.top>=stage.top&&art.bottom<=stage.bottom&&art.left>=stage.left&&art.right<=stage.right,fill:Math.max(art.width/stage.width,art.height/stage.height)};});
  expect(fit.page).toBe(0);expect(fit.app).toBe(0);expect(fit.inside).toBe(true);expect(fit.fill).toBeGreaterThan(.85);
 }
 await frame.locator('#layer-text').fill('상반기 자료집');
 await frame.locator('.layer-row').filter({hasText:'부제목'}).locator('.layer-delete').click();
 await frame.locator('#attach-pdf').click();
 await expect(page.locator('#cover-dialog')).toBeHidden({timeout:20000});
 const files=()=>page.locator('#quote-attachments').evaluate(async e=>Promise.all(Array.from(e.files).map(async f=>[f.name,f.name.startsWith('표지')?Array.from(new Uint8Array(await f.arrayBuffer())):0])));
 let list=await files();expect(list.map(f=>f[0])).toEqual(['내지.pdf','표지_상반기 자료집_B5_무선제본.pdf']);
 expect(await readPDF(Uint8Array.from(list[1][1]))).toEqual([[376,263,3,370,257]]);
 await expect(status).toContainText('표지 PDF를 첨부했습니다');
 // 쪽수가 바뀌면 책등이 달라지므로 다시 만들라고 알리고, 편집하던 내용은 남겨 둡니다.
 await page.locator('.innerPages').fill('200');await expect(status).toContainText('다시 눌러');
 await button.click();await expect(frame.locator('#spine-width')).toHaveText('10');
 await expect(frame.locator('#cover-svg [data-layer="title"]')).toHaveText('상반기 자료집');
 await frame.locator('#attach-pdf').click();await expect(page.locator('#cover-dialog')).toBeHidden({timeout:20000});
 list=await files();expect(list.map(f=>f[0])).toEqual(['내지.pdf','표지_상반기 자료집_B5_무선제본.pdf']);
 expect((await readPDF(Uint8Array.from(list[1][1])))[0][0]).toBe(380);
 await expect(page.locator('.orderName')).toHaveValue('상반기 자료집');
 await page.locator('.binding-options [data-value="none"]').click();await expect(page.locator('.cover-maker')).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});

test('wire binding passes the chosen faces to the cover maker',async({page})=>{
 await connectBackend(page,createBackend({'settings/unitPriceConfig':samplePrices}),{});
 await page.goto('/quote-book.html',{waitUntil:'domcontentloaded'});await expect(page.locator('#loading-overlay')).toBeHidden();
 await page.locator('.binding-options [data-value="wire"]').click();
 await page.locator('.coverPaperType').selectOption({index:1});
 const frame=page.frameLocator('#cover-dialog iframe'),button=page.locator('.cover-maker-btn'),close=page.locator('.studio-dialog-close');
 for(const [front,back,mode] of [[true,false,'front'],[false,true,'back'],[true,true,'both']]){
  await page.locator('.wireCoverFront').setChecked(front);await page.locator('.wireCoverBack').setChecked(back);
  await button.click();await expect(frame.locator('#mode')).toHaveValue(mode);await close.click();await expect(page.locator('#cover-dialog')).toBeHidden();
 }
});

test('shapes are placed, resized, turned, copied, recoloured, reordered and printed',async({page})=>{
 await open(page);
 const shapes=page.locator('#cover-svg .art-shape'),value=id=>page.locator(id).inputValue().then(Number),order=()=>page.locator('#cover-svg [data-layer]').evaluateAll(n=>n.map(x=>x.dataset.layer));
 const add=async(group,id)=>{await page.locator(`#shape-groups [data-group="${group}"]`).click();await page.locator(`#shape-gallery [data-shape="${id}"]`).click();};
 const pull=async(handle,dx,dy)=>{await page.locator('#cover-svg').scrollIntoViewIfNeeded();const b=await handle.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx/2,y+dy/2);await page.mouse.move(x+dx,y+dy);await page.mouse.up();};
 const corner=page.locator('[data-handle="size"][data-x="1"][data-y="1"]'),undo=page.locator('#undo');
 // 완성된 디자인 대신 모양을 고릅니다. 매장이 등록한 디자인이 없으면 그 칸은 보이지 않습니다.
 await expect(page.locator('#shape-groups button')).toHaveText(['편집 프레임','타이틀 포인트','곡선·리본','모서리·색면','섬세한 선화','패턴·텍스처','책등·마감']);await expect(page.locator('#registered-designs')).toBeHidden();
 // 넣으면 바로 선택되고 글자 아래에 놓입니다.
 await add('섬세한 선화','ed-petalmark');await expect(shapes).toHaveCount(1);expect((await order()).at(-1)).toBe('title');await expect(page.locator('#shape-editor')).toBeVisible();await expect(page.locator('.layer-select[aria-pressed="true"]')).toHaveText('앞표지 · 페탈 콜라주');
 // 모서리로 크기를 바꾸면 비율과 반대쪽 모서리를 지킵니다.
 const w=await value('#shape-width'),h=await value('#shape-height'),opposite=()=>page.locator('[data-handle="size"][data-x="-1"][data-y="-1"] circle').last().boundingBox(),was=await opposite();
 await pull(corner,30,30);const w2=await value('#shape-width');expect(w2).toBeGreaterThan(w*1.2);expect(await value('#shape-height')/w2).toBeCloseTo(h/w,2);const now=await opposite();expect(Math.abs(now.x-was.x)).toBeLessThan(1.5);expect(Math.abs(now.y-was.y)).toBeLessThan(1.5);
 await undo.click();expect(await value('#shape-width')).toBe(w);
 // 돌리기 손잡이, 90° 돌리기, 뒤집기
 await pull(page.locator('[data-handle="turn"]'),60,60);expect(await value('#shape-angle')).toBeGreaterThan(20);await undo.click();await page.locator('#shape-turn').click();expect(await value('#shape-angle')).toBe(90);
 await page.locator('#shape-flip').click();await expect(page.locator('#shape-flip')).toHaveAttribute('aria-pressed','true');
 // 색: 두 번째 색은 기본 색을 따라가고 따로 고를 수도 있습니다.
 const fills=()=>shapes.first().locator('path').evaluateAll(n=>[...new Set(n.map(x=>x.getAttribute('fill')))]);
 await page.locator('#color-swatches [data-color="#24405e"]').click();expect(await fills()).toEqual(['#24405e','#acb6c2']);await page.locator('#shape-color2').fill('#ff8800');expect(await fills()).toEqual(['#24405e','#ff8800']);
 await page.locator('#shape-size').fill('60');expect(await value('#shape-width')).toBe(60);
 // 복사는 모든 값을 물려받고 살짝 비켜 놓입니다. 맨 앞으로 보내면 글자보다 위에 옵니다.
 const x=await value('#layer-x');await page.locator('#copy-layer').click();await expect(shapes).toHaveCount(2);expect(await value('#layer-x')).toBeGreaterThan(x);expect(await value('#shape-width')).toBe(60);expect(await value('#shape-angle')).toBe(90);await expect(page.locator('#shape-color2')).toHaveValue('#ff8800');
 await page.locator('#quick-bar [data-to="front"]').click();expect((await order()).at(-1)).not.toBe('title');await expect(page.locator('#quick-bar [data-to="front"]')).toBeDisabled();await page.locator('#quick-bar [data-to="back"]').click();expect((await order()).at(-1)).toBe('title');
 // 키보드
 const y=await value('#layer-y');await page.locator('#cover-svg').focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');expect(await value('#layer-y')).toBeCloseTo(y+100/297,1);await page.keyboard.press('Control+z');expect(await value('#layer-y')).toBe(y);
 await page.keyboard.press('Control+d');await expect(shapes).toHaveCount(3);await page.keyboard.press('Delete');await expect(shapes).toHaveCount(2);await expect(page.locator('#layer-editor')).toBeHidden();await expect(page.locator('#layer-empty')).toBeVisible();await expect(page.locator('#copy-layer')).toBeDisabled();
 // 글자를 쓰는 중에는 단축키가 동작하지 않습니다.
 await page.locator('.layer-select').filter({hasText:'앞표지 · 제목'}).click();await page.locator('#layer-text').fill('꾸민 표지');await page.keyboard.press('Backspace');await expect(page.locator('#cover-svg [data-layer="title"]')).toHaveText('꾸민 표');
 await page.locator('#layer-text').fill('꾸민 표지');const size=await value('#layer-size');await pull(corner,40,10);expect(await value('#layer-size')).toBeGreaterThan(size);
 // 테두리는 면 크기에 맞고 안쪽 글자를 가리지 않으며, 언덕은 바닥 도련까지 닿습니다.
 await add('편집 프레임','ed-editorial-frame');expect(await value('#shape-width')).toBe(196);await page.locator('#cover-svg').scrollIntoViewIfNeeded();await page.locator('#cover-svg [data-layer="title"]').click();await expect(page.locator('.layer-select[aria-pressed="true"]')).toHaveText('앞표지 · 꾸민 표지');
 // 제목 틀은 제목과 부제목을 감싸는 자리에 놓입니다.
 await add('타이틀 포인트','ed-title-frame');const gap=await page.locator('.art-shape').evaluateAll(n=>{const f=n.at(-1).querySelector('path').getBBox(),b=['title','subtitle'].map(id=>{const t=document.querySelector(`#cover-svg [data-layer="${id}"]`),s=Number(t.getAttribute('font-size')),y=Number(t.querySelector('tspan').getAttribute('y'))-.3555*s,x=t.getBBox();return {top:y-.46*s,bottom:y+.46*s,left:x.x,right:x.x+x.width};});return [Math.min(...b.map(v=>v.top))-f.y,f.y+f.height-Math.max(...b.map(v=>v.bottom)),Math.min(...b.map(v=>v.left))-f.x,f.x+f.width-Math.max(...b.map(v=>v.right))];});
 expect(Math.abs(gap[0]-gap[1])).toBeLessThan(.3);expect(gap[0]).toBeGreaterThan(12);expect(Math.min(gap[2],gap[3])).toBeGreaterThan(5);await page.locator('#remove-text').click();
 await add('곡선·리본','ed-flow-base');expect(await shapes.last().locator('path').last().evaluate(n=>{const b=n.getBBox();return b.y+b.height;})).toBeCloseTo(303,1);
 const warning=page.locator('#cover-warning');await expect(warning).not.toContainText('잘리는 선');
 // 재단선에서 딱 끝나는 모양은 흰 줄이 남을 수 있어 알리고, 자석으로 도련 끝에 붙이면 사라집니다.
 await add('모서리·색면','ed-mosaic-stamp');await page.locator('#shape-size').fill('60');await page.locator('#layer-x').fill('85.7');await page.locator('#layer-x').blur();await expect(warning).toContainText('"모듈 컬러 스탬프" 모양이 잘리는 선');
 await pull(shapes.last(),6*await page.locator('#cover-svg').evaluate(n=>n.getScreenCTM().a),0);await expect(warning).not.toContainText('잘리는 선');await page.locator('#remove-text').click();
 // 앞표지에서 뒷표지로 끌면 뒷표지 항목이 되고, 빈 곳을 누르면 선택이 풀립니다.
 await add('곡선·리본','ed-paper-knot');const papers=await page.locator('.art-paper').evaluateAll(n=>n.map(x=>{const b=x.getBoundingClientRect();return {face:x.dataset.face,x:b.x,w:b.width};})),front=papers.find(p=>p.face==='front'),back=papers.find(p=>p.face==='back');
 await expect(shapes).toHaveCount(5);
 const book=page.locator('.layer-select').filter({hasText:'폴디드 페이퍼 매듭'}),middle=page.locator('#cover-svg .art-shape').last();
 await pull(middle,back.x-front.x,0);await expect(book).toHaveText('뒷표지 · 폴디드 페이퍼 매듭');
 await page.locator('#cover-svg').scrollIntoViewIfNeeded();const paper=await page.locator('.art-paper[data-face="back"]').boundingBox();await page.mouse.click(paper.x+paper.width/2,paper.y+paper.height*.12);await expect(page.locator('.selection')).toHaveCount(0);await expect(page.locator('#add-face')).toHaveValue('back');
 // 책등에는 책등 폭에 맞게 작게 들어갑니다.
 await page.locator('#add-face').selectOption('spine');await add('모서리·색면','ed-print-foot');expect(await value('#shape-width')).toBe(10);const tall=await value('#shape-height');await page.locator('#remove-text').click();await page.locator('#add-face').selectOption('front');await add('모서리·색면','ed-print-foot');expect(await value('#shape-height')).toBe(tall);await page.locator('#remove-text').click();
 await page.locator('#add-face').selectOption('spine');await add('책등·마감','ed-spine-mark');expect(await value('#shape-width')).toBeLessThanOrEqual(7);
 // 저장했다 불러와도 그대로이고, 손잡이는 인쇄 파일에 들어가지 않습니다.
 await page.locator('.layer-row').filter({hasText:'부제목'}).locator('.layer-delete').click();const draw=()=>page.locator('#cover-svg .art-shape').evaluateAll(n=>n.map(x=>[...x.querySelectorAll('path')].map(p=>p.getAttribute('d')).join()));const drawn=await draw();
 const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save-project').click()]),project=readFileSync(await saved.path());
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#download-pdf')).toBeEnabled();await page.locator('#load-project').setInputFiles({name:'cover.json',mimeType:'application/json',buffer:project});await expect(shapes).toHaveCount(6);expect(await draw()).toEqual(drawn);
 expect((await download(page)).pages).toEqual([[436,303,3,430,297]]);
 for(const path of ['/index.html','/quote-book.html']){await page.goto(path,{waitUntil:'domcontentloaded'});expect(await page.locator('body').innerText()).not.toContain('논문');}
});

test('customers can place their own cover file and see the copyright notice',async({page})=>{
 await servePDF(page);await open(page);
 const own=page.locator('#own-cover'),status=page.locator('#studio-status'),warning=page.locator('#cover-warning'),rows=page.locator('.layer-select');
 await expect(page.locator('.copyright-note')).toContainText('그린오피스는 저작권 책임을 지지 않습니다');
 // 펼친 표지 한 장: 원래 크기, 예시 문구 정리, 원본 PDF 그대로
 await own.setInputFiles(await ownPDF('펼친표지.pdf',[[436,303]]));
 await expect(status).toContainText('앞뒤 전체에 올린 표지를 배치했습니다. 원래 크기');
 await expect(rows).toHaveText(['앞뒤 전체 · 내 표지 펼친표지.pdf']);await expect(warning).toHaveText('');
 expect((await download(page)).pages).toEqual([[436,303,3,430,297]]);
 await page.locator('#pages').fill('240');await page.locator('#pages').blur();await expect(warning).toContainText('2.0mm 좁습니다');
 await page.locator('#undo').click();await expect(warning).toHaveText('');
 // 두 쪽 파일은 앞뒤로 나뉘고 이전 표지를 대신합니다. 도련이 없으면 알립니다.
 await own.setInputFiles(await ownPDF('앞뒤.pdf',[[210,297],[210,297]]));
 await expect(rows).toHaveText(['앞표지 · 내 표지 앞뒤.pdf','뒷표지 · 내 표지 앞뒤.pdf']);await expect(warning).toContainText('도련까지 채우지 않습니다');
 // 뒷표지만 바꾸기: 비율이 다른 사진은 전체가 보이게
 await page.locator('#own-face').selectOption('back');await own.setInputFiles(await picture(page,900,900));
 await expect(status).toContainText('전체가 보이게');await expect(rows).toHaveCount(2);
 await expect(rows.filter({hasText:'뒷표지'})).toContainText('우리 로고.png');
 // 저장한 편집 파일로 되살리기
 const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save-project').click()]),project=readFileSync(await saved.path());
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#download-pdf')).toBeEnabled();
 await page.locator('#load-project').setInputFiles({name:'cover.json',mimeType:'application/json',buffer:project});
 await expect(rows).toHaveCount(2);await expect(page.locator('#cover-svg image.art-image')).toHaveCount(2);
 expect((await download(page)).pages).toEqual([[436,303,3,430,297]]);
 // 와이어 앞뒤 따로
 await page.locator('#mode').selectOption('both');await own.setInputFiles(await ownPDF('와이어.pdf',[[303,216],[216,303],[216,303]],(p,i)=>{if(!i)p.setRotation(degrees(90));}));
 await expect(status).toContainText('3쪽 가운데 첫 쪽과 마지막 쪽');await expect(warning).toHaveText('');
 expect((await download(page)).pages).toEqual([[216,303,3,210,297],[216,303,3,210,297]]);
 // 쓸 수 없는 파일
 await own.setInputFiles({name:'표지.hwp',mimeType:'application/octet-stream',buffer:Buffer.from('x')});await expect(status).toContainText('PDF로 저장해서');
 await own.setInputFiles({name:'깨짐.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 x')});await expect(status).toHaveClass(/is-error/);await expect(rows).toHaveCount(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});

test('a ready-made design fills the cover, refits its words and prints as vector art',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await open(page);
 const text=id=>page.locator(`#cover-svg [data-layer="${id}"]`),at=id=>text(id).evaluate(n=>['x','y'].map(k=>Number(n.querySelector('tspan').getAttribute(k))).concat(Number(n.getAttribute('font-size')))),art=page.locator('#cover-svg .art-design');
 await page.locator('#design-quick').click();
 await expect(page.locator('#design-dialog')).toBeVisible();await expect(page.locator('#design-list button')).toHaveCount(172);
 await page.locator('#design-groups button',{hasText:'보고서'}).click();expect(await page.locator('#design-list button').count()).toBeLessThan(40);
 await page.keyboard.press('Escape');await expect(page.locator('#design-dialog')).toBeHidden();await expect(art).toHaveCount(0);
 await page.locator('#design-open').click();await page.locator('#design-groups button').first().click();await page.locator('[data-design="tb-season"]').click();
 await expect(page.locator('#design-dialog')).toBeHidden();await expect(page.locator('#design-name')).toHaveText('계절 특강');await expect(art).toHaveCount(3);
 // 제목 칸에 쓰면 표지와 책등에 함께 들어가고, 길면 줄을 바꾼다
 await page.locator('#word-title').fill('2027 겨울방학 중등 수학 집중 특강 교재');
 await expect.poll(()=>text('title').locator('tspan').count()).toBeGreaterThan(1);
 await expect(text('spine').locator('tspan').first()).toHaveText('2');
 await page.locator('#word-subtitle').fill('6주 완성');await page.locator('#word-org').fill('푸른학원');await expect(text('org')).toHaveText('푸른학원');await expect(text('spine-org').locator('tspan')).toHaveText(['푸','른','학','원']);
 await expect(page.locator('#cover-warning')).toHaveText('');
 // 색 묶음은 그림, 책등, 글자색을 함께 바꾸고 한 번에 되돌린다
 const main=()=>art.first().locator('path').first().getAttribute('fill'),before=await main();
 await page.locator('#design-palettes button',{hasText:'와인'}).click();expect(await main()).toBe('#ffffff');await expect(page.locator('#designMain')).toHaveValue('#7a2e3d');await expect(page.locator('#spineColor')).toHaveValue('#7a2e3d');
 await page.locator('#undo').click();expect(await main()).toBe(before);
 const file=await download(page);expect(file.pages).toEqual([[436,303,3,430,297]]);
 // 손으로 옮긴 글자는 책 크기가 바뀌어도 옮긴 자리를 지키고, 나머지는 새 크기에 맞춘다
 await page.locator('.layer-select').filter({hasText:'6주 완성'}).click();await page.locator('#layer-y').fill('60');await page.locator('#layer-y').blur();
 const large=await at('title');await page.locator('#size').selectOption('A5');const small=await at('title');expect(small[2]).toBeLessThan(large[2]*.8);
 await expect(page.locator('#layer-y')).toHaveValue('60');
 const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save-project').click()]),project=readFileSync(await saved.path());
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#download-pdf')).toBeEnabled();
 await page.locator('#load-project').setInputFiles({name:'cover.json',mimeType:'application/json',buffer:project});
 await expect(art).toHaveCount(3);await expect(page.locator('#word-title')).toHaveValue('2027 겨울방학 중등 수학 집중 특강 교재');await expect.poll(()=>at('title')).toEqual(small);
 // 와이어처럼 책등이 없어도, 디자인을 빼도 그대로 쓸 수 있다
 await page.locator('#mode').selectOption('both');expect((await download(page)).pages).toHaveLength(2);
 // 문구를 쓰다가 바로 삭제를 눌러도 한 번에 지워진다
 await page.locator('#word-title').fill('겨울 특강');await page.locator('.layer-row').filter({hasText:'앞표지 · 푸른학원'}).locator('.layer-delete').click();await expect(text('org')).toHaveCount(0);await expect(page.locator('#word-org')).toHaveValue('');
 await page.locator('#design-clear').click();await expect(art).toHaveCount(0);await expect(page.locator('#design-editor')).toBeHidden();await expect(text('title')).toBeVisible();
 expect(errors).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});

test('a photo design crops the customer photo into its window',async({page})=>{
 await open(page);
 await page.locator('#design-quick').click();await page.locator('[data-design="bz-photo"]').click();
 await page.locator('#design-photo-file').setInputFiles(await picture(page,2000,3000));
 const box=()=>page.locator('#cover-svg image.art-image').evaluate(n=>['x','y','width','height'].map(k=>Number(n.getAttribute(k))));
 await expect(page.locator('#cover-svg image.art-image')).toHaveCount(1);
 let [x,y,w,h]=await box();expect(x).toBeLessThanOrEqual(223.01);expect(x+w).toBeGreaterThanOrEqual(435.99);expect(y).toBeLessThanOrEqual(.01);expect(y+h).toBeGreaterThan(168);expect(y+h).toBeLessThan(171);
 await page.locator('#size').selectOption('B5');[x,y,w,h]=await box();expect(w).toBeGreaterThan(184);expect(w).toBeLessThan(188);
 // 다른 디자인을 고르면 사진 칸의 사진도 함께 빠진다
 await page.locator('#design-quick').click();await page.locator('[data-design="tb-check"]').click();await expect(page.locator('#cover-svg image.art-image')).toHaveCount(0);await expect(page.locator('#design-photo')).toBeHidden();
 await page.locator('#word-title').fill('사진 책');await expect(page.locator('#cover-svg [data-layer="subtitle"]')).toHaveCount(0); // 비워 둔 부제목은 넣지 않는다
 expect((await download(page)).pages).toEqual([[380,263,3,374,257]]);
});

test('each cover face has an independent design, text and palette; PDF export follows selected face',async({page})=>{
 await open(page);
 const art=face=>page.locator(`#cover-svg .art-design[data-face="${face}"]`);
 const face=key=>page.locator(`#cover-face-tabs [data-face="${key}"]`).click();
 await page.locator('#design-open').click();await page.locator('#design-search').fill('갤러리 에디션');
 await expect(page.locator('#design-list button')).toHaveCount(1);await page.locator('[data-design="pr-gallery"]').click();
 await page.locator('#word-title').fill('2027 작품 도록');
 const frontColor=await art('front').locator('path').first().getAttribute('fill');expect(frontColor).toBe('#ffffff');
 await face('back');await expect(art('front')).toHaveCount(0);
 await page.locator('#design-quick').click();await page.locator('#design-search').fill('고요한 아침');await page.locator('[data-design="lt-morning"]').click();
 await page.locator('#word-title').fill('책 소개');await page.locator('#word-subtitle').fill('우리 동네의 소중한 기록입니다.');
 await page.locator('#design-palettes button',{hasText:'세이지'}).click();
 const originalCount=await art('back').locator('path').count();
 await page.locator('#design-background').selectOption('transparent');await expect(art('back').locator('path')).toHaveCount(originalCount-1);
 await expect(page.locator('#design-background-note')).toContainText('바탕색 없이');
 await face('spine');await page.locator('#word-title').fill('독립 책등 제목');
 // 책등은 디자인 목록 없이 색상과 포인트만 바꾼다
 await expect(page.locator('#design-open')).toBeHidden();await page.locator('#design-quick').click();await expect(page.locator('#design-dialog')).toBeHidden();
 await page.locator('#design-palettes button',{hasText:'와인'}).click();
 const spineFill=()=>art('spine').locator('path').evaluateAll(list=>list.map(n=>n.getAttribute('fill')));expect(await spineFill()).toEqual(['#7a2e3d','#c9a27c']);
 await expect(page.locator('#link-spine')).not.toBeChecked();
 await face('all');await expect(art('front').locator('path').first()).toHaveAttribute('fill',frontColor);
 await expect(page.locator('#cover-svg [data-layer="back-title"]')).toHaveText('책 소개');
 const spine=page.locator('#cover-svg [data-layer="spine"]');await expect.poll(async()=> (await spine.textContent()).replace(/\u00a0/g,' ')).toBe('독립 책등 제목');
 await page.locator('#word-title').fill('수정한 작품 도록');await expect.poll(async()=> (await spine.textContent()).replace(/\u00a0/g,' ')).toBe('독립 책등 제목');
 for(const [key,filename,w,trim] of [['front','앞표지',216,210],['back','뒷표지',216,210],['spine','책등',16,10],['all','무선제본',436,430]]){
  await page.locator('#export-face').selectOption(key);
  const file=await download(page);expect(file.name).toContain(filename);expect(file.pages).toEqual([[w,303,3,trim,297]]);
 }
 const [saved]=await Promise.all([page.waitForEvent('download'),page.locator('#save-project').click()]);
 const data=readFileSync(await saved.path()),project=JSON.parse(data);
 expect([project.frontTemplate,project.backTemplate,project.spineTemplate]).toEqual(['design-pr-gallery','design-lt-morning','design-pr-gallery']);
 expect(project.faceColors.front.designMain).not.toEqual(project.faceColors.back.designMain);expect(project.faceBackgrounds).toEqual({front:'white',back:'transparent'});
 await page.reload({waitUntil:'domcontentloaded'});await page.locator('#load-project').setInputFiles({name:'cover.json',mimeType:'application/json',buffer:data});
 await expect(art('spine')).toHaveCount(1);await expect(art('back').locator('path')).toHaveCount(originalCount-1);expect(await spineFill()).toEqual(['#7a2e3d','#c9a27c']);await expect(art('front').locator('path').first()).toHaveAttribute('fill',frontColor);
 await page.locator('#mode').selectOption('fold');await expect(page.locator('#cover-face-tabs [data-face="spine"]')).toBeHidden();
});

test('a plain spine takes a colour and a point without moving its words',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await open(page);await page.locator('#cover-face-tabs [data-face="spine"]').click();
 const art=page.locator('#cover-svg .art-design path'),fills=()=>art.evaluateAll(list=>list.map(n=>n.getAttribute('fill'))),spine=page.locator('#cover-svg [data-layer="spine"]'),place=()=>spine.locator('tspan').first().evaluate(n=>[n.getAttribute('x'),n.getAttribute('y')]);
 await expect(page.locator('#design-words')).toBeHidden();await expect(page.locator('#design-clear')).toBeHidden();await expect(page.locator('#designMain')).toHaveValue('#ffffff');
 await page.locator('.layer-select').filter({hasText:'책등 ·'}).click();await page.locator('#layer-text').fill('책등문자');await page.locator('#layer-text').blur();
 const before=await place();
 await page.locator('#designMain').fill('#1f3354');await page.locator('#designPoint').fill('#e58f7b');
 expect(await fills()).toEqual(['#1f3354','#e58f7b']);expect(await place()).toEqual(before);await expect(spine).toHaveAttribute('fill','#ffffff');
 await page.locator('#export-face').selectOption('spine');expect((await download(page)).pages).toEqual([[16,303,3,10,297]]);
 await page.locator('#design-clear').click();await expect(art).toHaveCount(0);expect(await place()).toEqual(before);await expect(spine).toHaveAttribute('fill','#1f2933');
 // 전체 세트를 고르면 책등에는 그 디자인의 색상과 포인트만 들어간다
 await page.locator('#cover-face-tabs [data-face="all"]').click();await page.locator('#design-quick').click();await page.locator('[data-design="pr-linework"]').click();
 await expect(page.locator('#cover-svg .art-design[data-face="spine"] path')).toHaveCount(2);expect(errors).toEqual([]);
});

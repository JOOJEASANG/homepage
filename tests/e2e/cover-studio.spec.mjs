import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {connectBackend,createBackend,samplePrices} from './_memory-backend.mjs';
// 운영 사이트의 점검 스위치가 켜져 있어도 이 화면만 따로 확인합니다.
test.beforeEach(({page})=>page.route('**/assets/js/maintenance-check.js*',route=>route.fulfill({status:200,contentType:'application/javascript; charset=utf-8',body:'// E2E: live maintenance redirect isolated.'})));
const mm=v=>v*25.4/72;
const open=async page=>{await page.goto('/cover-studio.html',{waitUntil:'domcontentloaded'});await expect(page.locator('#download-pdf')).toBeEnabled();};
const readPDF=async bytes=>(await PDFDocument.load(bytes)).getPages().map(p=>{const s=p.getSize(),t=p.getTrimBox();return [s.width,s.height,t.x,t.width,t.height].map(v=>Math.round(mm(v)*10)/10);});
async function download(page){const [d]=await Promise.all([page.waitForEvent('download',{timeout:20000}),page.locator('#download-pdf').click()]);return {name:d.suggestedFilename(),pages:await readPDF(readFileSync(await d.path()))};}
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

import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {PDFDocument,PDFName,PDFRawStream,decodePDFRawStream,degrees} from 'pdf-lib';
import {bookletPlan} from '../../assets/js/pages/print-studio/booklet-model.js';
import {connectBackend,createBackend,samplePrices} from './_memory-backend.mjs';
const CDN='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/',PT=72/25.4;
const servePDF=page=>page.context().route(CDN+'**',route=>{const path=route.request().url().slice(CDN.length);if(!/^(build\/pdf(?:\.worker)?\.min\.mjs|cmaps\/[\w.-]+|standard_fonts\/[\w.-]+)$/.test(path))return route.abort();return route.fulfill({body:readFileSync(resolve('node_modules/pdfjs-dist',path)),contentType:path.endsWith('.mjs')?'application/javascript':'application/octet-stream',headers:{'access-control-allow-origin':'*'}});});
async function manuscript(count,[w,h],name='원고.pdf',edit){const doc=await PDFDocument.create();for(let i=1;i<=count;i++){const p=doc.addPage([w*PT,h*PT]);p.drawText('PAGE'+i,{x:40,y:80,size:40});edit?.(p,i);}return {name,mimeType:'application/pdf',buffer:Buffer.from(await doc.save())};}
// 만든 PDF의 면마다 어떤 원고 쪽이 왼쪽(위)부터 놓였는지 읽습니다.
async function layoutOf(bytes){
 const doc=await PDFDocument.load(bytes);
 return doc.getPages().map(p=>{
  const forms=p.node.Resources()?.lookup(PDFName.of('XObject')),names={};
  for(const [key,ref] of forms?.entries()||[]){const stream=doc.context.lookup(ref);const text=stream instanceof PDFRawStream?Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1'):'';names[key.asString()]=Number(Buffer.from(text.match(/<([0-9A-F]+)> Tj/)?.[1]||'','hex').toString().replace('PAGE',''));}
  const contents=p.node.Contents(),streams=contents?.asArray?contents.asArray().map(r=>doc.context.lookup(r)):[contents];
  const ops=streams.filter(Boolean).map(s=>Buffer.from(s instanceof PDFRawStream?decodePDFRawStream(s).decode():s.getUnencodedContents()).toString('latin1')).join('\n');
  return {size:[p.getWidth(),p.getHeight()].map(v=>Math.round(v/PT)),pages:[...ops.matchAll(/(\/\S+) Do/g)].map(m=>names[m[1]])};
 });
}
async function made(page){const [d]=await Promise.all([page.waitForEvent('download',{timeout:20000}),page.locator('#booklet-download').click()]);return {name:d.suggestedFilename(),faces:await layoutOf(readFileSync(await d.path()))};}
test('booklet plan preserves covers and pads only inner pages',()=>{
 expect(bookletPlan(16).sheets).toEqual([{number:1,front:[16,1],back:[2,15]},{number:2,front:[14,3],back:[4,13]},{number:3,front:[12,5],back:[6,11]},{number:4,front:[10,7],back:[8,9]}]);
 expect(bookletPlan(10).sheets).toEqual([{number:1,front:[10,1],back:[2,9]},{number:2,front:[null,3],back:[4,null]},{number:3,front:[8,5],back:[6,7]}]);
 expect(bookletPlan(4,'right').sheets[0]).toEqual({number:1,front:[1,4],back:[3,2]});
 expect(bookletPlan(4,'left','excluded').sheets).toEqual([{number:1,front:['cover4','cover1'],back:['cover2','cover3']},{number:2,front:[4,1],back:[2,3]}]);
 for(const cover of ['included','excluded'])for(const n of [4,5,10,16,99,1000,...(cover==='excluded'?[1,2,3]:[])]){
  const p=bookletPlan(n,'left',cover),all=p.sheets.flatMap(s=>[...s.front,...s.back]);
  expect(all.filter(x=>typeof x==='number').sort((a,b)=>a-b)).toEqual(Array.from({length:n},(_,i)=>i+1));
  expect(all.filter(x=>x===null)).toHaveLength(p.blanks);
  expect(all.filter(x=>typeof x==='string')).toHaveLength(cover==='excluded'?4:0);
  expect(p.count).toBe(p.innerCount+1);expect(p.total).toBe(4*p.count);
  expect(p.total).toBe(n+p.blanks+(cover==='excluded'?4:0));
  const right=bookletPlan(n,'right',cover);expect(right.sheets).toEqual(p.sheets.map(s=>({...s,front:[...s.front].reverse(),back:[...s.back].reverse()})));
 }
 for(const n of [0,1,2,3,4.5,1001,NaN])expect(()=>bookletPlan(n)).toThrow();
 expect(()=>bookletPlan(0,'left','excluded')).toThrow();
});
test('booklet starts at four pages and shows cover mode, count and vertically ordered results',async({page})=>{
 await page.goto('/booklet-studio.html',{waitUntil:'domcontentloaded'});
 const input=page.locator('#booklet-pages'),sheets=page.locator('.booklet-sheet');
 await expect(input).toHaveValue('4');await expect(sheets).toHaveCount(1);
 await expect(sheets.first().locator('[data-face=front] .page-number')).toHaveText(['4','1']);
 await expect(sheets.first().locator('[data-face=front] .cover-label')).toHaveText(['뒤표지','앞표지']);
 await expect(page.locator('#booklet-inner-count')).toHaveText('0장');
 await page.locator('#booklet-cover').selectOption('excluded');await expect(sheets).toHaveCount(2);
 await expect(page.locator('#booklet-total')).toHaveText('8쪽');
 await expect(sheets.first().locator('[data-face=back] .cover-label')).toHaveText(['앞표지 안쪽','뒤표지 안쪽']);
 await expect(sheets.nth(1).locator('[data-face=front] .page-number')).toHaveText(['4','1']);
 await input.fill('10');await expect(sheets).toHaveCount(4);
 await expect(page.locator('#booklet-total')).toHaveText('16쪽');
 await expect(page.locator('#booklet-count')).toHaveText('4장');
 await expect(page.locator('#booklet-cover-count')).toHaveText('1장');
 await expect(page.locator('#booklet-inner-count')).toHaveText('3장');
 await expect(page.locator('#booklet-blanks')).toHaveText('2쪽');
 await expect(sheets.nth(1).locator('[data-face=front] .booklet-page')).toHaveText(['빈 페이지','1']);
 await expect(sheets.nth(1).locator('[data-face=back] .booklet-page')).toHaveText(['2','빈 페이지']);
 await page.locator('#booklet-direction').selectOption('right');
 await expect(sheets.nth(1).locator('[data-face=front] .booklet-page')).toHaveText(['1','빈 페이지']);
 const bounds=await sheets.evaluateAll(nodes=>nodes.map(n=>({x:n.getBoundingClientRect().x,y:n.getBoundingClientRect().y,bottom:n.getBoundingClientRect().bottom})));
 expect(bounds.every((b,i)=>i===0||(Math.abs(b.x-bounds[0].x)<1&&b.y>=bounds[i-1].bottom))).toBe(true);
 await input.fill('0');await expect(page.locator('#booklet-error')).toBeVisible();await expect(sheets).toHaveCount(0);
 await input.fill('8');await expect(page.locator('#booklet-error')).toBeHidden();await expect(sheets).toHaveCount(3);
 await page.locator('#booklet-cover').selectOption('included');await expect(sheets).toHaveCount(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});

test('A5, A4 and B5 manuscripts become ready-to-fold sheets at their original size',async({page})=>{
 await servePDF(page);await page.goto('/booklet-studio.html',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#booklet-download')).toBeDisabled();
 const file=page.locator('#booklet-file'),size=page.locator('#booklet-size');
 await file.setInputFiles(await manuscript(6,[148,210]));
 await expect(size).toContainText('A5 원고 → A4 용지 (원래 크기)');await expect(page.locator('#booklet-pages')).toBeHidden();
 await expect(page.locator('.booklet-sheet').first().locator('.page-tag')).toHaveText(['6쪽 · 뒤표지','1쪽 · 앞표지','2쪽 · 앞표지 안쪽','5쪽 · 뒤표지 안쪽']);
 // 미리보기에 원고가 실제로 그려집니다.
 await page.locator('.booklet-page canvas').first().scrollIntoViewIfNeeded();
 await expect.poll(()=>page.locator('.booklet-page canvas').first().evaluate(c=>c.width>10&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===0&&v<100))).toBe(true);
 let result=await made(page);
 expect(result).toEqual({name:'원고_A4_소책자.pdf',faces:[{size:[297,210],pages:[6,1]},{size:[297,210],pages:[2,5]},{size:[297,210],pages:[3]},{size:[297,210],pages:[4]}]});
 await page.locator('input[value="cut"]').check();
 result=await made(page);
 expect(result.name).toBe('원고_A4_2부씩.pdf');expect(result.faces.map(f=>f.pages)).toEqual([[1,1],[2,2],[3,3],[4,4],[5,5],[6,6]]);
 await expect(page.locator('#booklet-print-note')).toContainText('짧은 쪽으로 넘기기');
 await page.locator('input[value="saddle"]').check();
 for(const [mm,text,sheet] of [[[210,297],'A4 원고 → A3 용지',[420,297]],[[182,257],'B5 원고 → B4 용지',[364,257]]]){
  await file.setInputFiles(await manuscript(4,mm));await expect(size).toContainText(text);
  expect((await made(page)).faces).toEqual([{size:sheet,pages:[4,1]},{size:sheet,pages:[2,3]}]);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});
test('unusual manuscripts are explained or placed safely',async({page})=>{
 await servePDF(page);await page.goto('/booklet-studio.html',{waitUntil:'domcontentloaded'});
 const file=page.locator('#booklet-file'),error=page.locator('#booklet-error');
 await file.setInputFiles({name:'원고.hwp',mimeType:'application/octet-stream',buffer:Buffer.from('x')});await expect(page.locator('#booklet-status')).toContainText('PDF 파일만');
 await file.setInputFiles({name:'깨짐.pdf',mimeType:'application/pdf',buffer:Buffer.from('x')});await expect(page.locator('#booklet-status')).toHaveClass(/is-error/);
 await file.setInputFiles(await manuscript(4,[210,148]));await expect(error).toContainText('가로로 긴 원고');await expect(page.locator('#booklet-download')).toBeDisabled();
 await page.locator('input[value="cut"]').check();await expect(error).toBeHidden();
 await expect(page.locator('#booklet-print-note')).toContainText('긴 쪽으로 넘기기');
 expect((await made(page)).faces[0]).toEqual({size:[210,297],pages:[1,1]});
 await page.locator('input[value="saddle"]').check();
 await file.setInputFiles(await manuscript(3,[148,210]));await expect(error).toContainText('4쪽 이상');
 await page.locator('#booklet-cover').selectOption('excluded');await expect(error).toBeHidden();
 expect((await made(page)).faces.map(f=>f.pages)).toEqual([[1],[2,3]]);
 // 도련, 회전 정보, 빈 쪽이 섞인 원고
 const doc=await PDFDocument.create();for(let i=1;i<=4;i++){const p=doc.addPage(i===2?[216*PT,154*PT]:[154*PT,216*PT]);if(i===2)p.setRotation(degrees(90));if(i!==3)p.drawText('PAGE'+i,{x:40,y:80,size:30});}
 await page.locator('#booklet-cover').selectOption('included');
 await file.setInputFiles({name:'도련.pdf',mimeType:'application/pdf',buffer:Buffer.from(await doc.save())});
 await expect(page.locator('#booklet-size')).toContainText('도련은 잘라');
 expect((await made(page)).faces).toEqual([{size:[297,210],pages:[4,1]},{size:[297,210],pages:[2]}]);
});
test('book quote reuses the attached manuscript and attaches the original, not the imposed file',async({page})=>{
 await servePDF(page);await connectBackend(page,createBackend({'settings/unitPriceConfig':samplePrices}),{});
 await page.goto('/quote-book.html',{waitUntil:'domcontentloaded'});await expect(page.locator('#loading-overlay')).toBeHidden();
 const files=()=>page.locator('#quote-attachments').evaluate(e=>Array.from(e.files).map(f=>f.name)),frame=page.frameLocator('#booklet-dialog-frame');
 await expect(page.locator('.saddle-helper')).toBeHidden();await page.locator('.innerPages').fill('8');await page.locator('.binding-options [data-value="saddle"]').click();
 await page.locator('#quote-attachments').setInputFiles(await manuscript(8,[148,210],'자료집.pdf'));
 await page.locator('[data-open-booklet]').click();
 await expect(frame.locator('#booklet-file-name')).toHaveText('자료집.pdf · 8쪽');
 await frame.locator('#booklet-file').setInputFiles(await manuscript(4,[148,210],'새 원고.pdf'));await expect(frame.locator('#booklet-file-name')).toContainText('새 원고.pdf');
 await frame.locator('#booklet-attach').click();await expect(page.locator('#booklet-dialog')).toBeHidden();
 expect(await files()).toEqual(['자료집.pdf','새 원고.pdf']);
});

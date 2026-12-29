import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {PDFDocument} from 'pdf-lib';
import {connectBackend,createBackend,samplePrices} from './_memory-backend.mjs';
const PT=72/25.4,CDN='https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
const servePDF=page=>page.context().route(CDN+'**',route=>{const path=route.request().url().slice(CDN.length);if(!/^(build\/pdf(?:\.worker)?\.min\.mjs|cmaps\/[\w.-]+|standard_fonts\/[\w.-]+)$/.test(path))return route.abort();return route.fulfill({body:readFileSync(resolve('node_modules/pdfjs-dist',path)),contentType:path.endsWith('.mjs')?'application/javascript':'application/octet-stream',headers:{'access-control-allow-origin':'*'}});});
async function pdf(name,sizes){const doc=await PDFDocument.create();sizes.forEach(([w,h],i)=>doc.addPage([w*PT,h*PT]).drawText('PAGE'+(i+1),{x:30,y:60,size:30}));return {name,mimeType:'application/pdf',buffer:Buffer.from(await doc.save())};}
test('review displays one original per face and safety guides without imposition controls',async({page})=>{
 await page.goto('/layout-studio.html',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#margin')).toHaveValue('10');
 await expect(page.locator('#face-front')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#face-panel-front')).toBeVisible();
 await expect(page.locator('#face-panel-back')).toBeHidden();
 const layout=await page.evaluate(()=>{const a=document.querySelector('.review-single-grid .studio-workspace'),b=document.querySelector('.review-options');return {wide:innerWidth>760,preview:a.getBoundingClientRect().toJSON(),options:b.getBoundingClientRect().toJSON(),headings:[...b.querySelectorAll('h2')].map(x=>x.textContent)};});
 expect(layout.headings).toEqual(['1. 파일','2. 크기와 여백','3. 접는 위치']);
 if(layout.wide){expect(layout.preview.right).toBeLessThan(layout.options.left);expect(layout.preview.width).toBeGreaterThan(layout.options.width);}else expect(layout.options.top).toBeGreaterThanOrEqual(layout.preview.bottom);

 await expect(page.locator('#cols,#rows,#sheetPreset,#fit,#layout-export,#layout-order')).toHaveCount(0);
 await page.locator('#trimPreset').selectOption('297,210');
 await page.locator('#fold').selectOption('roll');
 await expect(page.locator('#panel-widths')).toHaveText('1면 100mm / 2면 100mm / 3면 97mm');
 const front=page.locator('#review-front'),back=page.locator('#review-back');
 await expect(front.locator('.safe-guide').first()).toHaveAttribute('width','80');
 await expect(back.locator('.safe-guide').first()).toHaveAttribute('width','77');
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=600;c.height=400;const x=c.getContext('2d');x.fillStyle='green';x.fillRect(0,0,600,400);return c.toDataURL().split(',')[1];});
 await page.locator('#file-front').setInputFiles({name:'front.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 await expect(page.locator('#summary-front')).toContainText('front.png');
 await expect(front.locator('image')).toHaveCount(1);
 await expect(back.locator('image')).toHaveCount(0);
 await expect(page.locator('#layout-report')).toContainText('자른 뒤 크기보다 작습니다');
 await page.locator('#back-file-box summary').click();
 await page.locator('#file-back').setInputFiles({name:'back.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 await expect(back.locator('image')).toHaveCount(1);
 await expect(page.locator('#face-panel-front')).toBeHidden();await expect(page.locator('#face-panel-back')).toBeVisible();
 await expect(page.locator('#layout-report')).toContainText('흐릴 수 있습니다');
 await page.locator('#face-front').click();await expect(page.locator('#face-panel-front')).toBeVisible();await expect(page.locator('#face-panel-back')).toBeHidden();
 await page.locator('#face-back').click();await expect(page.locator('#face-panel-back')).toBeVisible();await expect(page.locator('#face-back')).toHaveAttribute('aria-pressed','true');
 expect(await front.getAttribute('viewBox')).toBe(await back.getAttribute('viewBox'));
 await page.locator('#show-safe').uncheck();await expect(front.locator('.safe-guide')).toHaveCount(0);
 await page.locator('#layout-reset').click();await expect(page.locator('#margin')).toHaveValue('10');
 await page.locator('#clear-back').click();await expect(back.locator('image')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});
test('every page of a PDF can be turned and problem pages are listed with a jump button',async({page})=>{
 await servePDF(page);await page.goto('/layout-studio.html',{waitUntil:'domcontentloaded'});
 const now=page.locator('#page-now'),report=page.locator('#layout-report'),front=page.locator('#summary-front'),back=page.locator('#summary-back');
 await expect(page.locator('#layout-attach')).toBeDisabled();
 await page.locator('#file-front').setInputFiles(await pdf('좋은파일.pdf',Array(5).fill([216,303])));
 await expect(front).toContainText('1/5쪽');await expect(now).toHaveText('1·2쪽 / 5쪽');
 await expect(page.locator('#layout-dimensions')).toHaveText('자른 뒤 210 × 297 mm');
 await expect(report).toHaveText('5쪽을 모두 확인했습니다. 크기와 도련에 문제가 없습니다.');
 await page.locator('#face-back').click();await expect(back).toContainText('2/5쪽');await expect(page.locator('#review-back image')).toHaveCount(1);
 await page.locator('#page-next').click();await expect(now).toHaveText('3·4쪽 / 5쪽');await expect(back).toContainText('4/5쪽');
 await page.locator('#page-next').click();await expect(now).toHaveText('5쪽 / 5쪽');await expect(back).toHaveText('이 장에는 쪽이 없습니다.');await expect(page.locator('#page-next')).toBeDisabled();
 await page.locator('#duplex').uncheck();await expect(now).toHaveText('5쪽 / 5쪽');await expect(front).toContainText('5/5쪽');
 await page.locator('#page-prev').click();await expect(front).toContainText('4/5쪽');
 // 문제가 있는 파일
 await page.locator('#file-front').setInputFiles(await pdf('문제파일.pdf',[[210,297],[210,297],[297,210],[210,297],[148,210]]));
 await expect(report).toContainText('3쪽은 다른 쪽과 방향');await expect(report).toContainText('5쪽은 다른 쪽과 크기');await expect(report).toContainText('1~4쪽에 도련 3mm가 없습니다');
 await report.getByRole('button',{name:'5쪽 보기'}).first().click();await expect(front).toContainText('5/5쪽');await expect(front).toContainText('148 × 210 mm');
 await page.locator('#clear-front').click();await expect(page.locator('#review-front image')).toHaveCount(0);await expect(now).toHaveText('-');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});
test('separate front and back files are compared and broken files are explained',async({page})=>{
 await servePDF(page);await page.goto('/layout-studio.html',{waitUntil:'domcontentloaded'});
 await page.locator('#file-front').setInputFiles({name:'깨짐.pdf',mimeType:'application/pdf',buffer:Buffer.from('x')});await expect(page.locator('#layout-status')).toHaveClass(/is-error/);
 await page.locator('#file-front').setInputFiles(await pdf('앞.pdf',[[297,210]]));await expect(page.locator('#summary-front')).toContainText('1/1쪽');
 await page.locator('#back-file-box summary').click();
 await page.locator('#file-back').setInputFiles(await pdf('뒤.pdf',[[210,297]]));await expect(page.locator('#summary-back')).toContainText('뒤.pdf');
 await expect(page.locator('#layout-report')).toContainText('앞면과 뒷면의 파일 크기가 다릅니다');
 await page.locator('#clear-front').click();await expect(page.locator('#review-front image')).toHaveCount(0);await expect(page.locator('#review-back image')).toHaveCount(1);
});
test('print quote opens the check, compares the chosen size and attaches the checked file once',async({page})=>{
 await servePDF(page);await connectBackend(page,createBackend({'settings/unitPriceConfig':samplePrices}),{});
 await page.goto('/quote-print.html',{waitUntil:'domcontentloaded'});await expect(page.locator('#loading-overlay')).toBeHidden();
 const files=()=>page.locator('#attachments').evaluate(e=>Array.from(e.files).map(f=>f.name)),frame=page.frameLocator('#print-check-dialog iframe'),dialog=page.locator('#print-check-dialog');
 await page.locator('#attachments').setInputFiles(await pdf('전단지.pdf',[[154,216],[154,216]]));
 await page.locator('#open-print-check').click();await expect(dialog).toBeVisible();
 await expect(frame.locator('#summary-front')).toContainText('전단지.pdf');await expect(frame.locator('#layout-report')).toContainText('견적에서 고른 크기는 A4인데 파일은 148 × 210mm');
 await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(page.locator('#open-print-check')).toBeFocused();
 await page.locator('#paperSize').selectOption('A5');await page.locator('#open-print-check').click();await expect(frame.locator('#layout-report')).toHaveClass(/is-ok/);
 await frame.locator('#layout-attach').click();await expect(dialog).toBeHidden();expect(await files()).toEqual(['전단지.pdf']);
 await page.locator('#open-print-check').click();await frame.locator('#file-front').setInputFiles(await pdf('수정본.pdf',[[154,216]]));await expect(frame.locator('#summary-front')).toContainText('수정본.pdf');
 await frame.locator('#layout-attach').click();await expect(dialog).toBeHidden();expect(await files()).toEqual(['전단지.pdf','수정본.pdf']);
 await expect(page.locator('#print-attachments-list')).toContainText('수정본.pdf');
});
test('a file picked while the quote file arrives is kept',async({page})=>{
 await servePDF(page);await page.goto('/quote-print.html',{waitUntil:'domcontentloaded'});
 // 견적 화면 역할을 하는 창에서, 고객이 고른 파일을 읽는 순간에 견적의 파일을 보낸다.
 await page.evaluate(()=>{document.body.innerHTML='<iframe id="check" src="layout-studio.html?embed=1" style="width:100%;height:900px"></iframe>';return new Promise(done=>addEventListener('message',e=>{if(e.data?.type==='studio-ready')done();}));});
 const own=await pdf('고른파일.pdf',[[154,216]]),old=await pdf('견적파일.pdf',[[154,216]]),frame=page.frameLocator('#check');
 await page.evaluate(([a,b])=>{const file=(x)=>new File([Uint8Array.from(atob(x.data),c=>c.charCodeAt(0))],x.name,{type:'application/pdf'}),win=document.getElementById('check').contentWindow,input=win.document.getElementById('file-front'),box=new DataTransfer();
  box.items.add(file(a));input.files=box.files;input.dispatchEvent(new Event('change'));win.postMessage({type:'print-spec',chosen:null,file:file(b)},location.origin);
 },[own,old].map(x=>({name:x.name,data:x.buffer.toString('base64')})));
 await expect(frame.locator('#summary-front')).toContainText('1/1쪽');await page.waitForTimeout(500);await expect(frame.locator('#summary-front')).toContainText('고른파일.pdf');
 await frame.locator('#clear-front').click();await page.evaluate(b=>{document.getElementById('check').contentWindow.postMessage({type:'print-spec',chosen:null,file:new File([Uint8Array.from(atob(b),c=>c.charCodeAt(0))],'견적파일.pdf',{type:'application/pdf'})},location.origin);},old.buffer.toString('base64'));
 await expect(frame.locator('#summary-front')).toContainText('견적파일.pdf');
});

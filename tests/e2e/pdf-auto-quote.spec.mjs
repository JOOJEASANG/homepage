import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PDFDocument, rgb } from 'pdf-lib';
import { connectBackend, createBackend, samplePrices } from './_memory-backend.mjs';

const CDN = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
async function open(page) {
  await page.context().route(CDN + '**', route => {
    const path = route.request().url().slice(CDN.length);
    if (!/^(build\/pdf(?:\.worker)?\.min\.mjs|cmaps\/[\w.-]+|standard_fonts\/[\w.-]+)$/.test(path)) return route.abort();
    return route.fulfill({ body: readFileSync(resolve('node_modules/pdfjs-dist', path)), contentType: path.endsWith('.mjs') ? 'application/javascript' : 'application/octet-stream', headers: { 'access-control-allow-origin': '*' } });
  });
  await connectBackend(page, createBackend({ 'settings/unitPriceConfig': samplePrices }), {});
  await page.goto('/quote-book.html#pdf-auto', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#loading-overlay')).toBeHidden();
  await expect(page.locator('#pdf-auto')).toBeVisible();
}
// 색: k 검정 글자, c 작은 빨간 글자, w 빈 쪽
async function pdf(kinds, size = [595.28, 841.89]) {
  const doc = await PDFDocument.create();
  for (const kind of kinds) {
    const p = doc.addPage(size);
    if (kind !== 'w') p.drawText('Sample text for this page', { x: 60, y: 300, size: 11, color: kind === 'c' ? rgb(.85, .1, .1) : rgb(0, 0, 0) });
  }
  return { name: '교육 자료집.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}
const box = page => page.locator('#pdf-auto');
const choose = (page, file) => page.locator('[data-pdf="file"]').setInputFiles(file);

test('PDF를 읽어 규격·쪽수·컬러를 채우고 파일까지 첨부한다', async ({ page }) => {
  await open(page);
  await choose(page, await pdf([...'ckkckkkwkc'], [419.53, 595.28]));
  await expect(page.locator('[data-pdf="result"]')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('[data-pdf="summary"]')).toContainText(/A5.*10쪽.*3쪽.*7쪽/);
  await expect(box(page)).toContainText('컬러 쪽: 1, 4, 10');
  await page.locator('[data-pdf="cover"]').selectOption('both');
  await expect(page.locator('[data-pdf="summary"]')).toContainText(/8쪽.*1쪽.*7쪽/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(true);
  await page.locator('[data-pdf="apply"]').click();
  const rows = await page.locator('.inner-section').evaluateAll(list => list.map(s => ['.paperSize', '.innerPrintType', '.innerPages'].map(q => s.querySelector(q).value)));
  expect(rows).toEqual([['a5', 'bw_duplex', '7'], ['a5', 'color_duplex', '1']]);
  await expect(page.locator('.orderName')).toHaveValue('교육 자료집');
  await expect(page.locator('#attachments-list')).toContainText('교육 자료집.pdf');
  // 다시 올려도 자동으로 넣은 파일은 하나만 남고 직접 고른 파일은 유지됩니다.
  await page.locator('#quote-attachments').evaluate(input => {
    const t = new DataTransfer(); [...input.files, new File(['x'], '표지.jpg')].forEach(f => t.items.add(f)); input.files = t.files;
  });
  await choose(page, { ...await pdf(['k', 'k']), name: '수정본.pdf' });
  await expect(page.locator('[data-pdf="summary"]')).toContainText(/A4.*2쪽/, { timeout: 20000 });
  await expect(page.locator('[data-pdf="modes"]')).toBeHidden();
  await page.locator('[data-pdf="apply"]').click();
  expect(await page.locator('#quote-attachments').evaluate(i => [...i.files].map(f => f.name))).toEqual(['표지.jpg', '수정본.pdf']);
  await expect(page.locator('.inner-section')).toHaveCount(1);
  await expect(page.locator('.orderName')).toHaveValue('교육 자료집');
});

test('읽을 수 없는 파일은 이유를 알리고 기존 입력을 건드리지 않는다', async ({ page }) => {
  await open(page);
  await choose(page, { name: '원고.hwp', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await expect(page.locator('[data-pdf="status"]')).toContainText('PDF로 저장');
  await choose(page, { name: '깨짐.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await expect(page.locator('[data-pdf="status"]')).toContainText('읽을 수 없습니다', { timeout: 20000 });
  await expect(page.locator('[data-pdf="result"]')).toBeHidden();
  await expect(page.locator('.innerPages')).toHaveValue('50');
  expect(await page.locator('#quote-attachments').evaluate(i => i.files.length)).toBe(0);
});

test('주문 수정 화면에는 자동 견적을 띄우지 않고 가로 원고는 제본 방향을 맞춘다', async ({ page }) => {
  await open(page);
  await choose(page, await pdf(['k', 'c', 'k', 'c'], [841.89, 595.28]));
  await expect(page.locator('[data-pdf="summary"]')).toContainText('A4 가로', { timeout: 20000 });
  await page.locator('[data-pdf="modes"] input[value="color"]').check();
  await page.locator('[data-pdf="apply"]').click();
  await expect(page.locator('.innerPrintType')).toHaveValue('color_duplex');
  await expect(page.locator('.innerPages')).toHaveValue('4');
  await expect(page.locator('.bindingDirection')).toHaveValue('landscape-left');
  await page.goto('/quote-book.html?edit=1', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pdf-auto')).toBeHidden();
});

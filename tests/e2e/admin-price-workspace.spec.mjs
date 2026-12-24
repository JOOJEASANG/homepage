import { test, expect } from '@playwright/test';

// Run the real editors against an in-memory backend; never write live prices.
async function fixture(page, role = 'admin') {
  await page.addInitScript(() => {
    localStorage.setItem('userRole', 'admin');
    window.Sortable = class { constructor() {} option() {} destroy() {} static get() { return null; } };
  });
  await page.route('**/assets/js/maintenance-check.js*', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('**/assets/js/header.js*', route => route.fulfill({ contentType: 'application/javascript', body: 'export function initHeader() {}' }));
  await page.route('**/assets/js/session.js*', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('**/assets/js/pages/admin.js*', route => route.fulfill({ contentType: 'application/javascript', body: `
    import { initAdminWorkspaceNavigation } from './admin/price-workspace.js';
    document.getElementById('main-content').classList.remove('hidden');
    document.getElementById('auth-check-overlay')?.remove();
    initAdminWorkspaceNavigation();
  ` }));
  await page.route('**/assets/js/firebase.js*', route => route.fulfill({ contentType: 'application/javascript', body: `
    export const app = {}, auth = {}, db = {}, storage = {}, browserLocalPersistence = {};
    export const setPersistence = async () => {};
    export const doc = (_, ...parts) => parts.join('/');
    export const getDoc = async path => {
      if (path === 'settings/unitPriceConfig' && window.top.__fixtureRejectPrices) throw new Error('fixture price read failed');
      return {
        exists: () => path.startsWith('users/'),
        data: () => path.startsWith('users/') ? { role: ${JSON.stringify(role)} } : {}
      };
    };
    export const onAuthStateChanged = (_, callback) => {
      queueMicrotask(() => callback({ uid: 'fixture-user' }));
      return () => {};
    };
    export const setDoc = async (path, data, options) => {
      (window.__fixtureWrites ||= []).push({ path, data, options });
    };
    export const ref = () => ({}), uploadBytes = async () => ({}), getDownloadURL = async () => '';
  ` }));
  page.on('dialog', dialog => dialog.accept());
}

async function choose(page, id) {
  if ((page.viewportSize()?.width || 0) < 1280) {
    await page.locator('#mobileMenuOpenBtn').click();
    await page.locator(`.mobile-menu-item[data-click="#${id}"]`).click();
    await expect(page.locator('#mobileMenuSheet')).toHaveAttribute('aria-hidden', 'true');
  } else await page.locator('#' + id).click();
}

test('price menus use the workspace and preserve editable forms and save handlers', async ({ page }) => {
  await fixture(page);
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#book-price-frame')).not.toHaveAttribute('src', /./);
  await expect(page.locator('#print-price-frame')).not.toHaveAttribute('src', /./);
  await choose(page, 'book-price-management-btn');
  await expect(page.locator('#book-price-management-content')).toBeVisible();
  await expect(page.locator('#reception-management-content')).toBeHidden();
  expect(await page.locator('#iframeModal').count()).toBe(0);
  const book = page.frameLocator('#book-price-frame');
  await expect(book.locator('html')).toHaveAttribute('data-admin-embedded', '1');
  await expect(book.locator('.price-input').first()).toBeVisible();
  await expect(book.locator('.price-input').first()).toBeDisabled();
  await expect(book.locator('#saveUnitPriceBtn')).toBeDisabled();
  await book.locator('#priceLockBtn').click();
  await book.locator('.price-input').first().fill('12345');
  const frame = page.frames().find(f => f.url().includes('quote-book-price.html'));
  await frame.evaluate(() => { window.__draftMarker = 'retain-me'; });

  await choose(page, 'price-management-btn');
  await expect(page.locator('#print-price-management-content')).toBeVisible();
  await expect(page.locator('#book-price-management-content')).toBeHidden();
  const print = page.frameLocator('#print-price-frame');
  await expect(print.locator('html')).toHaveAttribute('data-admin-embedded', '1');
  const printInput = print.locator('#snowBaseWrap input[type="number"]').last();
  await expect(printInput).toBeVisible();
  await expect(printInput).toBeDisabled();
  await expect(print.locator('#saveBtn')).toBeDisabled();
  await print.locator('#priceLockBtn').click();
  await printInput.fill('23456');
  await choose(page, 'book-price-management-btn');
  await expect(book.locator('.price-input').first()).toHaveValue('12345');
  expect(await frame.evaluate(() => window.__draftMarker)).toBe('retain-me');
  await book.locator('#saveUnitPriceBtn').click();
  await expect.poll(() => frame.evaluate(() => window.__fixtureWrites?.length || 0)).toBe(1);
  await expect(book.locator('.price-input').first()).toBeDisabled();
  await expect(book.locator('#saveUnitPriceBtn')).toBeDisabled();
  const bookWrite = await frame.evaluate(() => window.__fixtureWrites[0]);
  expect(bookWrite.path).toBe('settings/unitPriceConfig');
  expect(JSON.stringify(bookWrite.data.book)).toContain('12345');

  await choose(page, 'price-management-btn');
  await expect(printInput).toHaveValue('23456');
  await print.locator('#saveBtn').click();
  const printFrame = page.frames().find(f => f.url().includes('quote-print-price.html'));
  await expect.poll(() => printFrame.evaluate(() => window.__fixtureWrites?.length || 0)).toBe(1);
  await expect(printInput).toBeDisabled();
  await expect(print.locator('#saveBtn')).toBeDisabled();
  const printWrite = await printFrame.evaluate(() => window.__fixtureWrites[0]);
  expect(printWrite.path).toBe('settings/unitPriceConfig');
  expect(JSON.stringify(printWrite.data.digital_print)).toContain('23456');
  // Both prices share one document: saving print prices must not send the book prices loaded earlier.
  expect(Object.keys(printWrite.data)).toEqual(['digital_print']);
  expect(await printFrame.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
  expect(await frame.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
  if ((page.viewportSize()?.width || 0) >= 1280) {
    const sidebar = await page.locator('#top-nav-bar').boundingBox();
    const editor = await page.locator('#print-price-frame').boundingBox();
    expect(editor.x).toBeGreaterThanOrEqual(sidebar.x + sidebar.width);
  }
  await page.locator('.nav-item[data-tab="reception-management"]').first().evaluate(button => button.click());
  await expect(page.locator('#reception-management-content')).toBeVisible();
  await expect(page.locator('#print-price-management-content')).toBeHidden();
});

test('embedded book editor keeps its existing administrator permission check', async ({ page }) => {
  await fixture(page, 'member');
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await choose(page, 'book-price-management-btn');
  const book = page.frameLocator('#book-price-frame');
  await expect(book.locator('#page-content')).toContainText('접근이 거부되었습니다');
  await expect(book.locator('#saveUnitPriceBtn')).toHaveCount(0);
});

test('book prices that failed to load cannot be edited or saved over the real prices', async ({ page }) => {
  await fixture(page);
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { window.__fixtureRejectPrices = true; });
  await choose(page, 'book-price-management-btn');
  const book = page.frameLocator('#book-price-frame');
  await expect(book.locator('#priceLockStatus')).toContainText('불러오지 못해');
  await expect(book.locator('#saveUnitPriceBtn')).toBeDisabled();
  await expect(book.locator('.price-input')).toHaveCount(0);

  await page.evaluate(() => { window.__fixtureRejectPrices = false; });
  await book.locator('#priceLockBtn').click();
  await expect(book.locator('.price-input').first()).toBeDisabled();
  await book.locator('#priceLockBtn').click();
  await expect(book.locator('.price-input').first()).toBeEnabled();
  const frame = page.frames().find(f => f.url().includes('quote-book-price.html'));
  expect(await frame.evaluate(() => window.__fixtureWrites?.length || 0)).toBe(0);
});

test('digital-output prices that failed to load are hidden and can be loaded again', async ({ page }) => {
  await fixture(page);
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { window.__fixtureRejectPrices = true; });
  await choose(page, 'price-management-btn');
  const print = page.frameLocator('#print-price-frame');
  await expect(print.locator('#priceLockStatus')).toContainText('불러오지 못해');
  await expect(print.locator('#snowBaseWrap input')).toHaveCount(0);
  await expect(print.locator('#saveBtn')).toBeDisabled();
  await page.evaluate(() => { window.__fixtureRejectPrices = false; });
  await print.locator('#reloadBtn').click();
  await expect(print.locator('#snowBaseWrap input').first()).toBeDisabled();
  await expect(print.locator('#reloadBtn')).toBeHidden();
  await print.locator('[data-price-tab="factor"]').click();
  await expect(print.locator('#mulA3')).toBeVisible();
  await expect(print.locator('#snowBaseWrap')).toBeHidden();
  await print.locator('[data-price-tab="guide"]').click();
  await expect(print.locator('#saveGuideBtn')).toBeVisible();
  await expect(print.locator('#print-price-savebar')).toBeHidden();
});

test('binding price rows keep their range direction and blank prices are pointed out', async ({ page }) => {
  await fixture(page);
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await choose(page, 'book-price-management-btn');
  const book = page.frameLocator('#book-price-frame');
  await expect(book.locator('.price-input').first()).toBeVisible();
  await book.locator('#price-tab-binding').click();
  await book.locator('#priceLockBtn').click();
  const card = book.locator('.price-section-card[data-key="perfect"]');
  const rows = await card.locator('.tier-row').count();
  await card.locator('.add-tier-btn').click();
  const added = card.locator('.tier-row').nth(rows);
  await added.locator('.page-threshold-input').fill('77');
  await added.locator('.page-operator-toggle-btn').click();
  await expect(added.locator('.page-operator-toggle-btn')).toHaveText('이하');
  await added.locator('.price-input').fill('');
  await book.locator('#price-tab-cover').click();
  await book.locator('#saveUnitPriceBtn').click();
  await expect(added.locator('.price-input')).toBeVisible();
  await expect(added.locator('.price-input')).toBeFocused();
  const frame = page.frames().find(f => f.url().includes('quote-book-price.html'));
  expect(await frame.evaluate(() => window.__fixtureWrites?.length || 0)).toBe(0);
  await added.locator('.price-input').fill('4321');
  await book.locator('#saveUnitPriceBtn').click();
  await expect.poll(() => frame.evaluate(() => window.__fixtureWrites?.length || 0)).toBe(1);
  const saved = await frame.evaluate(() => window.__fixtureWrites[0].data.book.binding.perfect);
  expect(saved).toContainEqual({ pageOperator: 'lte', pageThreshold: 77, qtyOperator: 'gte', qtyThreshold: 1, price: 4321 });
});

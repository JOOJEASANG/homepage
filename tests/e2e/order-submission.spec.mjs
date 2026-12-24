import { test, expect } from '@playwright/test';
import { connectBackend, createBackend, samplePrices } from './_memory-backend.mjs';

const pdf = { name: '원고.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') };
const savedGuest = {
  guestLookupKey: 'saved-key', guestName: '앞손님', guestContact: '01099998888',
  guestContactRaw: '010-9999-8888', guestPwLast4: '8888',
};

async function openBook(page, { prices = samplePrices, ...options } = {}) {
  const backend = createBackend({ 'settings/unitPriceConfig': prices });
  await connectBackend(page, backend, options);
  await page.goto('/quote-book.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.quote-item .orderName')).toHaveCount(1);
  await expect(page.locator('#loading-overlay')).toBeHidden();
  return backend;
}

// 화면 배치와 무관하게 값을 넣고 실제 입력 이벤트를 발생시킵니다.
async function setField(page, selector, value) {
  await page.locator(selector).first().evaluate((element, next) => {
    element.value = next;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}
async function fillBook(page, { quantity = '10', pages = '100', binding = 'none' } = {}) {
  await setField(page, '.quote-item .orderName', '회사 소개서');
  await setField(page, '.quote-item .innerPages', pages);
  await setField(page, '.quote-item .bindingType', binding);
  await setField(page, '.quote-item .quantity', quantity);
}
async function openPrint(page, options = {}) {
  const backend = createBackend({ 'settings/unitPriceConfig': samplePrices });
  await connectBackend(page, backend, options);
  await page.goto('/quote-print.html', { waitUntil: 'domcontentloaded' });
  await setField(page, '#orderName', '명함');
  await setField(page, '#quantity', '100');
  await expect(page.locator('#totalPrice')).toContainText(/[1-9][\d,]*원/);
  return backend;
}
const press = (page, selector) => page.locator(selector).first().evaluate(button => button.click());
async function fillGuest(page, name = '홍길동', contact = '010-1234-5678') {
  await expect(page.locator('#signupModal')).toBeVisible();
  await page.locator('#signup-name').fill(name);
  await page.locator('#signup-contact').fill(contact);
  await page.locator('#signup-form button[type="submit"]').click();
}

for (const kind of ['book', 'print']) {
  const button = kind === 'book' ? '#submitQuoteBtn' : '#submitBtn';
  const input = kind === 'book' ? '#quote-attachments' : '#attachments';
  const open = async (page, options) => {
    if (kind === 'print') return openPrint(page, options);
    const backend = await openBook(page, options);
    await fillBook(page);
    return backend;
  };

  test(`${kind}: 첨부파일 전송이 실패해도 주문은 하나이고 남은 파일만 다시 보낸다`, async ({ page }) => {
    const backend = await open(page);
    await page.locator(input).setInputFiles([pdf, { ...pdf, name: '표지.pdf' }]);
    backend.failUploads = 1;
    await press(page, button);
    await fillGuest(page);

    const dialog = page.locator('#upload-retry-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('li')).toHaveCount(1);
    expect(backend.list('quotes')).toHaveLength(1);
    expect(backend.list('quotes')[0].attachments).toHaveLength(1);

    await dialog.getByRole('button', { name: '파일 다시 보내기' }).click();
    await page.waitForURL(/mypage/);
    const orders = backend.list('quotes');
    expect(orders).toHaveLength(1);
    expect(orders[0].attachments.map(file => file.name).sort()).toEqual(['원고.pdf', '표지.pdf']);
    expect(backend.log.filter(([operation]) => operation === 'upload')).toHaveLength(3);
  });

  test(`${kind}: 파일을 나중에 보내도 주문은 그대로 접수된다`, async ({ page }) => {
    const backend = await open(page);
    await page.locator(input).setInputFiles(pdf);
    backend.failUploads = 1;
    await press(page, button);
    await fillGuest(page);
    await page.locator('#upload-retry-dialog').getByRole('button', { name: '나중에 보내기' }).click();
    await page.waitForURL(/mypage/);
    expect(backend.list('quotes')).toHaveLength(1);
  });

  test(`${kind}: 접수 버튼 옆과 주문자 정보 창에서 첨부 상태를 알려 준다`, async ({ page }) => {
    await open(page);
    const wide = await page.evaluate(() => matchMedia('(min-width: 1024px)').matches);
    const status = page.locator('.order-file-status');
    const note = page.locator('#signup-form .order-file-note');
    if (wide) {
      await expect(status).toContainText('첨부한 파일 없음');
      await status.click();
      await expect(page.locator('[data-quote-file-card]')).toBeInViewport();
    } else await expect(status).toBeHidden();
    await press(page, button);
    await expect(note).toContainText('첨부한 파일이 없습니다');
    await page.locator('#closeSignupModalBtn').click();

    await page.locator(input).setInputFiles([pdf, { ...pdf, name: '표지.pdf' }]);
    if (wide) await expect(status).toContainText('파일 2개 첨부됨');
    await press(page, button);
    await expect(note).toHaveText('파일 2개를 함께 보냅니다.');
  });

  test(`${kind}: 저장된 비회원 정보는 확인한 뒤에만 사용한다`, async ({ page }) => {
    const backend = await open(page, { storage: savedGuest });
    await press(page, button);
    const dialog = page.locator('#saved-guest-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('앞*님');
    await expect(dialog).not.toContainText('8888');
    expect(backend.list('quotes')).toHaveLength(0);

    await dialog.getByRole('button', { name: '다른 정보로' }).click();
    await expect(page.locator('#signup-name')).toHaveValue('');
    await fillGuest(page, '새손님', '010-2222-3333');
    await page.waitForURL(/mypage/);
    expect(backend.list('quotes').map(order => [order.guestName, order.guestContact])).toEqual([['새손님', '01022223333']]);
  });

  test(`${kind}: 본인이면 저장된 정보로 바로 접수하고 연속으로 눌러도 하나만 접수한다`, async ({ page }) => {
    const backend = await open(page, { storage: savedGuest });
    await press(page, button);
    await page.locator('#saved-guest-dialog').getByRole('button', { name: '이 정보로 접수' }).click();
    await expect.poll(() => backend.list('quotes').length).toBe(1);
    await expect(page.locator(button)).toBeDisabled();
    await press(page, button);
    await page.waitForURL(/mypage/);
    expect(backend.list('quotes').map(order => order.guestName)).toEqual(['앞손님']);
  });

  test(`${kind}: 수량이 빈칸, 0, 음수, 소수면 접수하지 않는다`, async ({ page }) => {
    const backend = await open(page, { storage: savedGuest });
    const quantity = kind === 'book' ? '.quote-item .quantity' : '#quantity';
    for (const value of ['', '0', '-5', '3.7']) {
      await setField(page, quantity, value);
      await press(page, button);
      await expect(page.getByText('수량은 1 이상의 정수로 입력해 주세요.').filter({ visible: true }).first()).toBeVisible();
      await expect(page.locator('#saved-guest-dialog')).toHaveCount(0);
    }
    expect(backend.list('quotes')).toHaveLength(0);
  });
}

test('책자: 비회원 접수 중 익명 인증이 끝나도 견적 항목이 늘어나지 않는다', async ({ page }) => {
  const backend = await openBook(page);
  await fillBook(page);
  await page.locator('#quote-attachments').setInputFiles(pdf);
  backend.failUploads = 1;
  await press(page, '#submitQuoteBtn');
  await fillGuest(page);
  await expect(page.locator('#upload-retry-dialog')).toBeVisible();
  await expect(page.locator('.quote-item')).toHaveCount(1);
  expect(JSON.parse(backend.list('quotes')[0].formData)).toHaveLength(1);
});

test('책자: 내지 페이지가 비었으면 접수하지 않는다', async ({ page }) => {
  const backend = await openBook(page, { storage: savedGuest });
  await fillBook(page, { pages: '' });
  await press(page, '#submitQuoteBtn');
  await expect(page.getByText('내지 페이지는 1 이상의 정수로 입력해 주세요.').first()).toBeVisible();
  expect(backend.list('quotes')).toHaveLength(0);
});

test('책자: 단가표에 없는 제본은 0원 주문 대신 견적 요청으로 받는다', async ({ page }) => {
  const prices = structuredClone(samplePrices);
  prices.book.binding.perfect = [{ pageOperator: 'lte', pageThreshold: 200, qtyOperator: 'gte', qtyThreshold: 1, price: 2000 }];
  const backend = await openBook(page, { prices, storage: savedGuest });
  await fillBook(page, { pages: '300', binding: 'perfect' });
  await expect(page.locator('#priceBreakdown')).toContainText('별도 문의');
  await press(page, '#submitQuoteBtn');
  await expect(page.locator('#saved-guest-dialog')).toHaveCount(0);
  expect(backend.list('quotes')).toHaveLength(0);

  await press(page, '#quoteOnlyBtn');
  await page.locator('#estimate-intent-check').check();
  await page.locator('#estimate-intent-only').click();
  await page.locator('#saved-guest-dialog').getByRole('button', { name: '이 정보로 견적을 요청' }).click();
  await expect(page.locator('#estimate-completed-layer')).toContainText('관리자 확인 필요');
  const [estimate] = backend.list('quotes');
  expect([estimate.requestType, estimate.estimateStatus, estimate.finalPrice]).toEqual(['estimate', 'requested', 0]);
});

test('인쇄: 큰 사이즈를 입력하는 동안 알림창 대신 견적란에 안내한다', async ({ page }) => {
  const popups = [];
  page.on('dialog', dialog => { popups.push(dialog.message()); return dialog.dismiss(); });
  await openPrint(page);
  await setField(page, '#paperSize', 'CUSTOM');
  await page.locator('#customW').fill('');
  await page.locator('#customW').pressSequentially('600');
  await page.locator('#customH').fill('');
  await page.locator('#customH').pressSequentially('500');
  expect(popups).toEqual([]);
  await expect(page.locator('#totalPrice')).toHaveText('0원');
  await expect(page.locator('#sizeHint')).toBeVisible();
  await expect(page.locator('#sizeHint')).toContainText('최대 사이즈는');
  await page.locator('#customW').fill('210');
  await page.locator('#customH').fill('297');
  await expect(page.locator('#sizeHint')).toBeHidden();
});

test('인쇄: 로그인한 회원 주문에 이 기기의 비회원 정보가 섞이지 않는다', async ({ page }) => {
  const backend = await openPrint(page, { user: { uid: 'member-1', email: 'member@example.com' }, storage: savedGuest });
  backend.docs.set('users/member-1', { name: '회원', contact: '010-5555-6666', role: 'user' });
  await press(page, '#submitBtn');
  await expect.poll(() => backend.list('quotes').length).toBe(1);
  const [order] = backend.list('quotes');
  expect([order.userId, order.isGuest]).toEqual(['member-1', false]);
  expect(order.ordererName).not.toBe('앞손님');
});

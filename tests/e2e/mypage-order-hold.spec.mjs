import { test, expect } from '@playwright/test';
import { connectBackend, createBackend } from './_memory-backend.mjs';

// 실제 마이페이지 화면에서 고객이 주문을 보류하고 다시 풀 수 있는지 확인합니다.
test('고객이 마이페이지에서 주문을 보류하고 해제할 수 있다', async ({ page }) => {
  const backend = createBackend({
    'users/member-1': { name: '홍길동', role: 'user' },
    'quotes/order-1': {
      userId: 'member-1', isGuest: false, productType: 'print', orderName: '회사 소개서', receiptNo: 'P-1',
      status: '접수완료', requestType: 'order', finalPrice: 12000, createdAt: { __ts: Date.now() - 60_000 },
    },
  });
  await connectBackend(page, backend, { user: { uid: 'member-1', email: 'member@example.com', isAnonymous: false } });
  await page.goto('/mypage.html', { waitUntil: 'domcontentloaded' });

  const card = page.locator('.order-card');
  const change = async label => {
    await card.locator('.more-actions-btn').click();
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.locator('#confirmActionBtn').click();
  };

  await change('잠시 보류하기');
  await expect(card.locator('.order-status')).toHaveText('보류');
  expect(backend.docs.get('quotes/order-1')).toMatchObject({
    status: '보류', holdBy: 'customer', holdPreviousStatus: '접수완료', hasUnreadAdminMessage: true,
  });

  await change('보류 해제');
  await expect(card.locator('.order-status')).toHaveText('접수완료');
  expect(backend.docs.get('quotes/order-1')).toMatchObject({ status: '접수완료', holdBy: null });
});

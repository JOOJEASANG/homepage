import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

// Exercise the real admin and guide modules without touching customer or site data.
async function fixture(page, role = 'admin', realSession = true) {
  await page.addInitScript(role => {
    if(role==='admin')localStorage.setItem('userRole','admin');
    else if(role==='user'){localStorage.setItem('userRole','user');sessionStorage.setItem('userRole','user');}
    else {localStorage.removeItem('userRole');sessionStorage.removeItem('userRole');}
    window.Sortable = class { destroy() {} };
  },role);
  const js = body => ({ contentType: 'application/javascript', body });
  await page.route('**/assets/js/maintenance-check.js*', route => route.fulfill(js('')));
  await page.route('**/assets/js/header.js*', route => route.fulfill(js('export function initHeader() {}')));
  if (!realSession) await page.route('**/assets/js/session.js*', route => route.fulfill(js('')));
  await page.route('**/sortable.esm.js', route => route.fulfill(js('export default class Sortable { destroy() {} }')));
  await page.route('https://www.gstatic.com/firebasejs/10.12.2/firebase-*.js', route => route.fulfill(js(`
    export const app = {}, db = {}, storage = {}, browserLocalPersistence = {};
    export const auth = { currentUser: ${role === null ? 'null' : "{ uid: 'fixture-admin', getIdToken: async () => 'fixture-token' }"} };
    export const setPersistence = async () => {};
    export const initializeApp = () => app, getAuth = () => auth;
    export const initializeAuth = () => { window.__fixtureAuthInitializations = (window.__fixtureAuthInitializations || 0) + 1; return auth; };
    export const indexedDBLocalPersistence = {}, browserSessionPersistence = {};
    export const getFirestore = () => db, getStorage = () => storage;
    export const signInAnonymously = async () => {
      if (window.__fixtureSignInDelay == null) return { user: auth.currentUser };
      window.__fixtureAnonymousSignIns = (window.__fixtureAnonymousSignIns || 0) + 1;
      await new Promise(resolve => setTimeout(resolve, window.__fixtureSignInDelay));
      auth.currentUser = { uid: 'fixture-guest', isAnonymous: true, getIdToken: async () => 'fixture-token' };
      (window.__fixtureAuthListeners || []).forEach(callback => queueMicrotask(() => callback(auth.currentUser)));
      return { user: auth.currentUser };
    }, signInWithEmailAndPassword = signInAnonymously;
    export const createUserWithEmailAndPassword = signInAnonymously, updateProfile = signInAnonymously;
    export const sendPasswordResetEmail = signInAnonymously, deleteUser = signInAnonymously;
    export const Timestamp = { now: () => 'fixture-time' };
    export const runTransaction = async (_, callback) => {
      const updates = [];
      const tx = {
        get: getDoc,
        update: (path, data) => updates.push({ path, data, options: { merge: true } }),
        set: (path, data, options) => updates.push({ path, data, options }),
        delete: (path) => updates.push({path, remove:true}),
      };
      const result = await callback(tx);
      for (const update of updates) { if (update.remove) { if(update.path.startsWith('quote_trash/')) delete (window.__fixtureTrash ||= {})[update.path]; } else write(update.path, update.data, update.options); }
      return result;
    };
    export const getApps = () => [app], getApp = () => app;
    export const doc = (_, ...parts) => parts.length ? parts.join('/') : String(_) + '/fixture-msg-' + ((window.__fixtureDocSequence = (window.__fixtureDocSequence || 0) + 1));
    export const collection = doc;
    export const query = (path, ...filters) => path === 'qna' ? { path, filters } : path;
    export const orderBy = () => ({}), limit = orderBy;
    export const where = (field, op, value) => ({ field, op, value });
    export const serverTimestamp = () => window.__fixtureNow || 'fixture-time', deleteField = () => 'fixture-delete';
    function qnaData(data) {
      const result = { ...data };
      for (const key of ['createdAt', 'answeredAt', 'answerReadAt']) if (typeof result[key] === 'number') {
        const value = result[key]; result[key] = { toMillis: () => value, toDate: () => new Date(value) };
      }
      return result;
    }
    const snapshotFor = source => {
      const path = typeof source === 'string' ? source : source.path;
      if (path.startsWith('qna/')) {
        const data = (window.__fixtureQna || []).find(item => item.id === path.slice(4));
        return { exists: () => !!data, data: () => qnaData(data) };
      }
      if (path.startsWith('settings/') || path.startsWith('users/')) {
        const data = path.startsWith('users/') ? { role: ${JSON.stringify(role)} } : path === 'settings/site' ? { maintenance: false } : (window.__fixtureSettings||{})[path] || null;
        return { exists: () => !!data, data: () => data || {} };
      }
      let items = path === 'quote_admin_memos' ? Object.entries(window.__fixturePrivateMemos || {}).map(([id,data])=>({id,...data})) : path === 'quotes' ? (window.__fixtureQuotes || []) : path === 'qna' ? (window.__fixtureQna || []) : path === 'work_guides' ? (window.__fixtureWorkGuides || []) : path.endsWith('/messages') ? ((window.__fixtureChatMessages || {})[path] || []) : [];
      for (const filter of source.filters || []) if (filter.field) items = items.filter(item => item[filter.field] === filter.value);
      const docs = items.map(data => ({ id: data.id, data: () => path === 'qna' ? qnaData(data) : ({ ...data }) }));
      return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn), docChanges: () => docs.map(doc => ({ type: 'added', doc })) };
    };
    export const getDocs = async path => { (window.__fixtureQueries ||= []).push(path); if (window.__fixtureRejectNameQuery && path.filters?.some(filter => filter.field === 'name')) throw Object.assign(new Error('private query denied'), { code: 'permission-denied' }); return snapshotFor(path); };
    export const onSnapshot = (path, options, next) => {
      const callback = typeof options === 'function' ? options : next;
      const listener = () => callback({...snapshotFor(path), metadata:{fromCache:path === 'quotes' && window.__fixtureQuotesFromCache === true}});
      listener.qna = path === 'qna' || path.path === 'qna' || (typeof path === 'string' && path.startsWith('qna/'));
      listener.quotes = path === 'quotes';
      (window.__fixtureSnapshotListeners ||= []).push(listener);
      window.__fixtureEmitQna = () => window.__fixtureSnapshotListeners.filter(listener => listener.qna).forEach(listener => listener());
      window.__fixtureEmitQuotes = () => window.__fixtureSnapshotListeners.filter(listener => listener.quotes).forEach(listener => listener());
      queueMicrotask(listener);
      return () => { window.__fixtureSnapshotListeners = window.__fixtureSnapshotListeners.filter(item => item !== listener); };
    };
    export const getDoc = async path => {
      (window.__fixtureReads ||= []).push(path);
      if (path.startsWith('qna/')) return snapshotFor(path);
      if (path.includes('/messages/')) {
        const parts=path.split('/'), id=parts.pop();
        const data=((window.__fixtureChatMessages || {})[parts.join('/')] || []).find(item=>item.id===id);
        return {exists:()=>!!data,data:()=>data||{}};
      }
      const data = path.startsWith('users/') ? { role: ${JSON.stringify(role)} }
        : path.startsWith('quotes/') ? ((window.__fixtureQuotes || []).find(item => item.id === path.slice(7)) || null)
        : path.startsWith('quote_admin_memos/') ? ((window.__fixturePrivateMemos || {})[path.slice('quote_admin_memos/'.length)] || null)
        : path.startsWith('quote_trash/') ? ((window.__fixtureTrash || {})[path] || null)
        : path === 'settings/site' ? { maintenance: false, maintenanceMessage: '기존 안내문', qnaApiV2: window.__fixtureSecureQna === true }
        : path === 'settings/print' ? { guideHtml: window.__fixtureGuideHtml || '' }
        : path === 'settings/unitPriceConfig' ? (window.__fixtureUnitPriceConfig || null) : (window.__fixtureSettings||{})[path] || null;
      return { exists: () => data !== null, data: () => data || {} };
    };
    export const onAuthStateChanged = (_, callback) => {
      (window.__fixtureAuthListeners ||= []).push(callback);
      queueMicrotask(() => callback(auth.currentUser)); return () => {};
    };
    function write(path, data, options) {
      if (path.startsWith('qna/') && data.answerReadByCustomer === true && window.__fixtureRejectReceipts) throw new Error('fixture receipt permission denied');
      (window.__fixtureWrites ||= []).push({ path, data, options });
      if(path.startsWith('settings/')){const settings=(window.__fixtureSettings||={});settings[path]={...(options?.merge?settings[path]:{}),...data};}
      if (path.startsWith('qna/')) {
        window.__fixtureQna = (window.__fixtureQna || []).map(item => item.id === path.slice(4) ? { ...item, ...data } : item);
        queueMicrotask(() => window.__fixtureEmitQna?.());
      }
      if (path.startsWith('quote_admin_memos/')) { (window.__fixturePrivateMemos ||= {})[path.slice('quote_admin_memos/'.length)] = {...data}; (window.__fixtureSnapshotListeners||[]).forEach(fn=>queueMicrotask(fn)); }
      if (path.startsWith('quote_trash/')) (window.__fixtureTrash ||= {})[path] = {...data};
      if (path.startsWith('quotes/') && path.split('/').length === 2) {
        window.__fixtureQuotes = (window.__fixtureQuotes || []).map(item => item.id === path.slice(7) ? { ...(options?.merge ? item : {}), ...data, id: item.id } : item);
        queueMicrotask(() => window.__fixtureEmitQuotes?.());
      }
    }
    export const setDoc = async (path, data, options) => write(path, data, options);
    export const updateDoc = async (path, data) => write(path, data, { merge: true });
    export const addDoc = async (path, data) => { write(path, data); return { id: 'fixture-created' }; };
    export const deleteDoc = async path => {
      if (!path.includes('/messages/')) return;
      (window.__fixtureChatDeletes ||= []).push('record:'+path);
      const parts=path.split('/'),id=parts.pop(),collection=parts.join('/');
      window.__fixtureChatMessages[collection]=(window.__fixtureChatMessages[collection]||[]).filter(m=>m.id!==id);
      (window.__fixtureSnapshotListeners||[]).forEach(fn=>queueMicrotask(fn));
    }, signOut = async () => {};
    export const writeBatch = () => {const writes=[];return {update(path,data){writes.push({path,data,options:{merge:true}});},set(path,data,options){writes.push({path,data,options});},commit:async()=>{for(const item of writes)write(item.path,item.data,item.options);}};};
    export const ref = (_, fullPath) => ({ fullPath });
    export const uploadBytesResumable = (ref, file) => { (window.__fixtureUploads ||= []).push({ path: ref.fullPath, name: file.name, type: file.type }); return { snapshot: { ref }, on: (_, progress, fail, done) => queueMicrotask(done) }; };
    export const uploadBytes = async (target,file,metadata) => { (window.__fixtureUploads ||= []).push({path:target?.fullPath,name:file?.name,type:metadata?.contentType});return {}; }, getDownloadURL = async target => target?.fullPath?.startsWith('public/print-studio/templates/') ? 'https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/'+encodeURIComponent(target.fullPath)+'?alt=media&token=fixture' : '/favicon.ico';
    export const listAll = async () => ({ items: [] }), deleteObject = async ref => {
      (window.__fixtureStorageDeleteAttempts ||= []).push(ref.fullPath);
      if(window.__fixtureStorageDenied) throw Object.assign(Error('denied'),{code:'storage/unauthorized'});
      (window.__fixtureChatDeletes ||= []).push('storage:'+ref.fullPath);
    };
  `)));
}

async function choose(page, id) {
  if ((page.viewportSize()?.width || 0) < 1280) {
    await page.locator('#mobileMenuOpenBtn').click();
    const selector = id.startsWith('cc-') ? `#m-${id}` : `.mobile-menu-item[data-click="#${id}"]`;
    await page.locator(selector).click();
    await expect(page.locator('#mobileMenuSheet')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.locator('#mobileMenuOverlay')).toBeHidden();
  } else await page.locator('#' + id).click();
}

async function openAdmin(page) {
  await fixture(page);
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#main-content')).toBeVisible();
}

async function writes(page, path) {
  return page.evaluate(path => (window.__fixtureWrites || []).filter(w => w.path === path), path);
}

const inquiryFixture = () => ({
  id: 'inquiry-fixture', name: '테스트 고객', pwHash: createHash('sha256').update('1234').digest('hex'),
  title: '출력 문의', body: '파일을 준비했습니다.', isSecret: true, ownerUid: 'fixture-admin',
  createdAt: 1000, answer: 'PDF로 보내주세요.', status: 'answered', answeredAt: 2000,
  answerReadByCustomer: false, answerReadAt: null,
});

async function prepareInquiry(page, { failReceipt = false, secure = false } = {}) {
  await fixture(page, 'user');
  await page.addInitScript(({ inquiry, failReceipt, secure }) => {
    localStorage.removeItem('userRole'); sessionStorage.removeItem('userRole');
    window.__fixtureQna = [inquiry]; window.__fixtureNow = 3000;
    window.__fixtureRejectReceipts = failReceipt; window.__fixtureSecureQna = secure;
  }, { inquiry: inquiryFixture(), failReceipt, secure });
  await page.goto('/qna.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#qna-conversation-thread-style')).toHaveCount(1);
  await page.locator('[data-qna-section="answers"]').click();
  await page.locator('#searchName').fill('테스트 고객');
  await page.locator('#searchPw').fill('1234');
}

async function chooseInquiryManagement(page) {
  if ((page.viewportSize()?.width || 0) < 1280) {
    await page.locator('#mobileMenuOpenBtn').click();
    await page.locator('#mobileMenuSheet [data-tab="inquiry-management"]').click();
  } else await page.locator('#top-nav-bar [data-tab="inquiry-management"]').click();
  await expect(page.locator('#inquiry-management-content')).toBeVisible();
}

test('homepage guide opens a layer even when the Firebase page module is unavailable', async ({ page }) => {
  await fixture(page, 'user', false);
  await page.route('**/assets/js/pages/index.js*', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  if ((page.viewportSize()?.width || 0) < 1024) await page.locator('#btn-mobile-menu-shell').click();
  await page.locator('#site-header a[href="work-guide.html"]:visible').click();
  await expect(page).toHaveURL(/index\.html$/);
  await expect(page.locator('#wg-layer-overlay')).toBeVisible();
  await expect(page.frameLocator('#wg-layer-overlay iframe').locator('#workGuideModal')).toBeVisible();
  await page.evaluate(() => window.postMessage({ type: 'CLOSE_WORK_GUIDE' }, location.origin));
  await expect(page.locator('#wg-layer-overlay')).toBeVisible();
  await page.frameLocator('#wg-layer-overlay iframe').locator('#guideList').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#wg-layer-overlay')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  // The last guide link can now be inside a collapsed FAQ; use the visible preparation card.
  await page.locator('.home-help-grid a[href="work-guide.html"]:visible').last().click();
  await expect(page.locator('#wg-layer-overlay')).toHaveCount(1);
  await page.getByRole('button', { name: '작업가이드 닫기', exact: true }).click();
  await expect(page.locator('#wg-layer-overlay')).toHaveCount(0);
});

test('direct guide navigation displays its content instead of a blank page', async ({ page }) => {
  await fixture(page, 'user', false);
  await page.goto('/work-guide.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#workGuideModal')).toBeVisible();
  await expect(page.locator('#guideList')).not.toContainText('Loading...');
});

test('admin digital-output navigation keeps the calculator open with a saved customer draft', async ({ page }) => {
  await openAdmin(page);
  await page.evaluate(() => localStorage.setItem('temp_quote_print', JSON.stringify({ timestamp: Date.now(), quantity: '77' })));
  if ((page.viewportSize()?.width || 0) < 1280) {
    await page.locator('#mobileMenuOpenBtn').click();
    await page.locator('#admin-mobile-quote-shortcuts a[href^="quote-print.html"]').click();
  } else await page.locator('#admin-print-quote-shortcut').click();
  await expect(page).toHaveURL(/quote-print\.html\?.*adminPricing=1/);
  await expect(page.locator('#quantity')).toBeEnabled();
  await expect(page.locator('#admin-pricing-mode-banner')).toBeVisible();
  await expect(page.locator('#guideText')).toHaveAttribute('data-guide-state', 'loaded');
  await page.locator('#quantity').fill('123');
  await expect(page.locator('#quantity')).toHaveValue('123');
  expect(await page.evaluate(() => !!localStorage.getItem('temp_quote_print'))).toBe(true);
});

for (const [label, path] of [
  ['book quote', 'quote-book.html'],
  ['digital-output quote', 'quote-print.html'],
]) {
  test(`${label} shows an admin return button in admin context`, async ({ page }) => {
    await fixture(page);
    await page.goto(`/${path}?adminEdit=1&adminPricing=1`, { waitUntil: 'domcontentloaded' });

    const adminReturn = page.locator('[data-admin-return-control="1"]').first();
    await expect(adminReturn).toBeVisible();
    await expect(adminReturn).toContainText('관리자');
    await expect(adminReturn).toHaveAttribute('aria-label', '관리자페이지로 이동');

    await adminReturn.click();
    await expect(page).toHaveURL(/\/admin\.html$/);
    await expect(page.locator('#main-content')).toBeVisible();
  });
}

test('admin subcontract discount changes between 25% and 20% on the digital print quote', async ({ page }) => {
  await fixture(page);
  await page.goto('/quote-print.html?adminEdit=1&adminPricing=1', { waitUntil: 'domcontentloaded' });
  const panel = page.locator('#admin-subcontract-calculator');
  const enabled = page.locator('#admin-subcontract-enabled');
  const percent = page.locator('#admin-subcontract-percent');
  const discountedTotal = page.locator('#admin-subcontract-total');
  const label = page.locator('#admin-subcontract-discount-label');
  await expect(panel).toBeVisible();
  await expect(percent).toHaveValue('25');
  await page.evaluate(() => { document.getElementById('totalPrice').textContent = '100,000원'; });

  await enabled.check();
  await expect(discountedTotal).toHaveText('75,000원');
  await expect(label).toHaveText('하청 할인 (25%)');

  await percent.selectOption('20');
  await expect(discountedTotal).toHaveText('80,000원');
  await expect(label).toHaveText('하청 할인 (20%)');

  await percent.selectOption('25');
  await expect(discountedTotal).toHaveText('75,000원');

  // 선택값이 고객 견적/실제 접수 금액을 변경해서는 안 됩니다.
  await expect(page.locator('#totalPrice')).toHaveText('100,000원');
  await enabled.uncheck();
  await expect(page.locator('#admin-subcontract-result')).toBeHidden();
});

test('real digital-output quote reset restores controls and recalculates the default price', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureUnitPriceConfig = {
      digital_print: {
        output_base: {
          snow_200: [{ threshold: 10, price: 400 }, { threshold: 100, price: 300 }],
          arte_200: [{ threshold: 10, price: 350 }, { threshold: 100, price: 280 }],
        },
        weight_factor: { snow_200: 1, arte_200: 1 },
        size: { minMultiplier: 0.6, multipliers: { A4: 1, A3: 2, A5: 0.6 } },
        oshi: { oneLine: 50, twoLine: 80, threeLine: 0 },
      },
    };
  });
  await page.goto('/quote-print.html?adminEdit=1&adminPricing=1', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#quantity')).toBeEnabled();
  await page.locator('#orderName').fill('초기화 전 견적');
  await page.locator('#quantity').fill('222');
  await page.locator('#printSides').selectOption('2');
  await page.locator('#paperSize').selectOption('CUSTOM');
  await page.locator('#customW').fill('300');
  await page.locator('#customH').fill('400');
  await page.locator('#fullBackgroundEnabled').check();
  await page.evaluate(() => {
    localStorage.setItem('temp_quote_print', JSON.stringify({ orderName: '초기화 전 견적' }));
    localStorage.setItem('pending_member_submit_print', JSON.stringify({ quantity: '222' }));
  });
  await page.locator('#resetFormBtn').click();
  await expect(page.locator('#orderName')).toHaveValue('');
  await expect(page.locator('#quantity')).toHaveValue('100');
  await expect(page.locator('#printSides')).toHaveValue('1');
  await expect(page.locator('#paperSize')).toHaveValue('A4');
  await expect(page.locator('#fullBackgroundEnabled')).not.toBeChecked();
  await expect(page.locator('#customSizeWrap')).toBeHidden();
  await expect(page.locator('#paperWeight')).toHaveValue('200');
  await expect(page.locator('#breakdown')).toContainText('예상 금액');
  await expect(page.locator('#breakdown')).toContainText('30,000원');
  await expect(page.locator('#totalPrice')).toHaveText('30,000원');
  expect(await page.evaluate(() => [
    localStorage.getItem('temp_quote_print'),
    localStorage.getItem('pending_member_submit_print'),
    localStorage.getItem('pendingRequestTypePrint'),
  ])).toEqual([null, null, null]);
});

test('customer reads and replacement answers update receipts in real time', async ({ page }) => {
  await prepareInquiry(page);
  await page.locator('#searchPw').press('Enter');
  await expect(page.locator('#my-qna-list')).toContainText('PDF로 보내주세요.');
  await expect(page.locator('#my-qna-list')).toContainText('답변 확인됨');
  let receiptWrites = await writes(page, 'qna/inquiry-fixture');
  expect(receiptWrites).toHaveLength(1);
  expect(Object.keys(receiptWrites[0].data).sort()).toEqual(['answerReadAt', 'answerReadByCustomer']);
  await page.evaluate(() => {
    window.__fixtureQna[0] = { ...window.__fixtureQna[0], answer: '수정 답변입니다.', answeredAt: 4000, answerReadByCustomer: false, answerReadAt: null };
    window.__fixtureNow = 5000; window.__fixtureEmitQna();
  });
  await expect(page.locator('#my-qna-list')).toContainText('수정 답변입니다.');
  await expect(page.locator('#my-qna-list')).toContainText('답변 확인됨');
  receiptWrites = await writes(page, 'qna/inquiry-fixture');
  expect(receiptWrites).toHaveLength(2);
});

test('failed receipts remain unconfirmed and can be retried without another lookup', async ({ page }) => {
  await prepareInquiry(page, { failReceipt: true });
  await page.locator('#searchBtn').click();
  await expect(page.locator('#qna-receipt-status')).toContainText('저장하지 못했습니다');
  await expect(page.locator('#my-qna-list')).not.toContainText('답변 확인됨');
  expect(await writes(page, 'qna/inquiry-fixture')).toHaveLength(0);
  await page.evaluate(() => { window.__fixtureRejectReceipts = false; });
  await page.locator('#qna-receipt-retry').click();
  await expect(page.locator('#my-qna-list')).toContainText('답변 확인됨');
  await expect(page.locator('#qna-receipt-retry')).toBeHidden();
  expect(await writes(page, 'qna/inquiry-fixture')).toHaveLength(1);
});

test('a denied legacy name query falls back to the authenticated owner without exposing another customer', async ({ page }) => {
  await prepareInquiry(page);
  await page.evaluate(() => {
    window.__fixtureRejectNameQuery = true;
    window.__fixtureQna.push({ ...window.__fixtureQna[0], id: 'other-inquiry', ownerUid: 'another-customer', answer: '다른 고객의 비공개 답변' });
  });
  await page.locator('#searchBtn').click();
  await expect(page.locator('#my-qna-list')).toContainText('답변 확인됨');
  await expect(page.locator('#my-qna-list')).not.toContainText('다른 고객의 비공개 답변');
  expect(await writes(page, 'qna/other-inquiry')).toHaveLength(0);
});

test('answers received while the FAQ is open are confirmed only after returning to the conversation', async ({ page }) => {
  await prepareInquiry(page);
  await page.locator('#searchBtn').click();
  await expect(page.locator('#my-qna-list')).toContainText('답변 확인됨');
  await page.locator('[data-qna-section="faq"]').click();
  await page.evaluate(() => {
    window.__fixtureQna[0] = { ...window.__fixtureQna[0], answer: '새 답변입니다.', answeredAt: 4000, answerReadByCustomer: false, answerReadAt: null };
    window.__fixtureNow = 5000; window.__fixtureEmitQna();
  });
  await expect(page.locator('#my-qna-list')).toContainText('새 답변입니다.');
  expect(await writes(page, 'qna/inquiry-fixture')).toHaveLength(1);
  await page.locator('[data-qna-section="answers"]').click();
  await expect(page.locator('#my-qna-list')).toContainText('답변 확인됨');
  expect(await writes(page, 'qna/inquiry-fixture')).toHaveLength(2);
});

test('secure Q&A has one lookup handler and subscribes only to verified inquiry documents', async ({ page }) => {
  let requests = 0;
  await page.route('https://asia-northeast3-worklist-1e83a.cloudfunctions.net/qnaSecure', route => {
    requests += 1;
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, items: [inquiryFixture()] }) });
  });
  await prepareInquiry(page, { secure: true });
  await page.locator('#searchBtn').click();
  await expect(page.locator('#my-qna-list')).toContainText('답변 확인됨');
  expect(requests).toBe(1);
  expect(await page.evaluate(() => (window.__fixtureQueries || []).filter(query => query.filters?.some(filter => filter.field === 'name')))).toEqual([]);
});

test('a receipt for an old answer cannot mark an unseen replacement answer read', async ({ page }) => {
  await prepareInquiry(page);
  await page.evaluate(async () => {
    const oldAnswer = { ...window.__fixtureQna[0] };
    window.__fixtureQna[0] = { ...oldAnswer, answer: '아직 열지 않은 수정 답변', answeredAt: 4000 };
    const { markQnaAnswerRead } = await import('/assets/js/qna-read-receipts.js');
    await markQnaAnswerRead(oldAnswer);
  });
  expect(await writes(page, 'qna/inquiry-fixture')).toHaveLength(0);
});

test('secure submission uses one authenticated API request and preserves answer-lookup credentials in the form', async ({ page }) => {
  const requests = [];
  await page.route('https://asia-northeast3-worklist-1e83a.cloudfunctions.net/qnaSecure', route => {
    requests.push({ body: route.request().postDataJSON(), authorization: route.request().headers().authorization });
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, id: 'secure-created' }) });
  });
  await prepareInquiry(page, { secure: true });
  await page.locator('[data-qna-section="compose"]').click();
  await page.locator('#qnaName').fill('테스트 고객');
  await page.locator('#qnaPw').fill('1234');
  await page.locator('#qnaTitle').fill('비공개 문의');
  await page.locator('#qnaBody').fill('새 문의입니다.');
  await page.locator('#submitBtn').click();
  await expect(page.locator('#qna-submit-result')).toContainText('접수되었습니다');
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ body: { action: 'submit', isSecret: true }, authorization: 'Bearer fixture-token' });
  expect(await writes(page, 'qna')).toHaveLength(0);
  await expect(page.locator('#searchName')).toHaveValue('테스트 고객');
  await expect(page.locator('#searchPw')).toHaveValue('1234');
});

test('inquiry startup and concurrent operations create one persistent customer session', async ({ page }) => {
  await fixture(page, null);
  await page.addInitScript(() => {
    localStorage.removeItem('userRole'); sessionStorage.removeItem('userRole');
    window.__fixtureSignInDelay = 700;
  });
  await page.goto('/qna.html', { waitUntil: 'domcontentloaded' });
  const uids = await page.evaluate(async () => {
    const { ensureUser } = await import('/assets/js/qna-secure-v2.js');
    return (await Promise.all([ensureUser(), ensureUser()])).map(user => user.uid);
  });
  expect(uids).toEqual(['fixture-guest', 'fixture-guest']);
  expect(await page.evaluate(() => window.__fixtureAnonymousSignIns)).toBe(1);
});

test('admin receives live receipt changes in the list and the open conversation without losing its draft', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(inquiry => { window.__fixtureQna = [inquiry]; window.__fixtureNow = 3000; }, inquiryFixture());
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#main-content')).toBeVisible();
  await chooseInquiryManagement(page);
  await expect(page.locator('#inquiry-list-body')).toContainText('답변 미수신');
  await page.locator('.view-qna-thread-btn').click();
  await page.locator('#inquiry-modal-answer').fill('작성 중인 새 답변');
  await page.evaluate(() => {
    window.__fixtureQna[0] = { ...window.__fixtureQna[0], answerReadByCustomer: true, answerReadAt: 3000 };
    window.__fixtureEmitQna();
  });
  await expect(page.locator('#inquiry-list-body')).toContainText('답변 수신확인');
  await expect(page.locator('#inquiry-modal-question')).toContainText('고객 수신확인');
  await expect(page.locator('#inquiry-modal-answer')).toHaveValue('작성 중인 새 답변');
  await page.locator('#inquiry-reply-form button[type="submit"]').click();
  const saved = (await writes(page, 'qna/inquiry-fixture'))[0];
  expect(saved.data).toMatchObject({ answer: '작성 중인 새 답변', answerReadByCustomer: false, answerReadAt: null });
  await expect(page.locator('#inquiry-list-body')).toContainText('답변 미수신');
  await page.evaluate(() => {
    window.__fixtureQna[0] = { ...window.__fixtureQna[0], answerReadByCustomer: true, answerReadAt: 4000 };
    window.__fixtureEmitQna();
  });
  await expect(page.locator('#inquiry-list-body')).toContainText('답변 수신확인');
  await page.waitForTimeout(1100); // Covers the removed 900 ms reset that used to undo a customer read.
  expect(await writes(page, 'qna/inquiry-fixture')).toHaveLength(1);
  await expect(page.locator('#inquiry-list-body')).toContainText('답변 수신확인');
});

test('customer-center shortcuts and submission confirmation lead straight to the answer lookup', async ({ page }) => {
  await prepareInquiry(page);
  await expect(page.locator('#qna-submitted-lookup')).toBeHidden();
  await page.locator('[data-qna-section="faq"]').click();
  await expect(page.locator('#content-faq')).toBeVisible();
  await expect(page.locator('#tab-faq')).toHaveAttribute('aria-selected', 'true');
  await page.locator('[data-qna-section="compose"]').click();
  await expect(page.locator('#qnaName')).toBeFocused();
  await page.locator('#qnaName').fill('테스트 고객');
  await page.locator('#qnaPw').fill('1234');
  await page.locator('#qnaTitle').fill('후속 문의');
  await page.locator('#qnaBody').fill('출력을 진행해주세요.');
  await page.locator('#submitBtn').click();
  await expect(page.locator('#qna-submit-result')).toContainText('접수되었습니다');
  await expect(page.locator('#searchName')).toHaveValue('테스트 고객');
  await expect(page.locator('#searchPw')).toHaveValue('1234');
  await page.locator('#qna-submitted-lookup').click();
  await expect(page.locator('#my-qna-list')).toContainText('PDF로 보내주세요.');
  const saved = (await writes(page, 'qna'))[0];
  expect(saved.data.ownerUid).toBe('fixture-admin');
  expect(await page.evaluate(() => Object.values(localStorage).some(value => value === '1234'))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
});

test('all former menu dialogs use the workspace and supplier information is last', async ({ page }) => {
  await openAdmin(page);
  await expect(page.locator('#cc-pay-btn')).toHaveCount(1);
  await page.addScriptTag({ type: 'module', url: '/assets/js/admin-quote-navigation.js' });
  expect(await page.locator('#top-nav-bar button').last().getAttribute('id')).toBe('company-info-btn');
  expect(await page.locator('#mobileMenuSheet .mobile-menu-item').last().getAttribute('data-click')).toBe('#company-info-btn');
  for (const [button, panel] of [
    ['image-management-btn', 'imageManagementModal'],
    ['homepage-management-btn', 'homepageManagementModal'],
    ['maintenance-mode-btn', 'maintenanceModal'],
    ['work-guide-management-btn', 'work-guide-management-content'],
  ]) {
    await choose(page, button);
    await expect(page.locator('#' + panel)).toBeVisible();
    await expect(page.locator('#reception-management-content')).toBeHidden();
    expect(await page.locator('#' + panel).evaluate(el => el.closest('#main-content > main') !== null)).toBe(true);
    expect(await page.locator('#' + panel).evaluate(el => getComputedStyle(el).position)).not.toBe('fixed');
    if ((page.viewportSize()?.width || 0) >= 1280) {
      const sidebar = await page.locator('#top-nav-bar').boundingBox();
      const box = await page.locator('#' + panel).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(sidebar.x + sidebar.width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
  }
  await choose(page, 'company-info-btn');
  await expect(page.locator('#companyInfoModal')).toBeVisible();
  await page.locator('#closeCompanyInfoModalBtn').click();
  await expect(page.locator('#companyInfoModal')).toBeHidden();
});

test('maintenance, notice and image saves still work in the workspace', async ({ page }) => {
  await openAdmin(page);
  await choose(page, 'maintenance-mode-btn');
  await expect(page.locator('#maintenanceMessageInput')).toHaveValue('기존 안내문');
  expect(await writes(page, 'settings/site')).toEqual([]);
  expect(await writes(page, 'settings/homepageContent')).toEqual([]);
  await page.locator('#maintenanceMessageInput').fill('변경한 점검 안내문');
  await choose(page, 'homepage-management-btn');
  await page.locator('#notice-title').fill('테스트 공지사항');
  await page.locator('#notice-content-editor').fill('공지 본문');
  await choose(page, 'maintenance-mode-btn');
  await expect(page.locator('#maintenanceMessageInput')).toHaveValue('변경한 점검 안내문');
  await page.locator('#saveMaintenanceBtn').click();
  await expect.poll(async () => (await writes(page, 'settings/site')).length).toBe(1);
  expect((await writes(page, 'settings/site'))[0].data.maintenanceMessage).toBe('변경한 점검 안내문');
  expect((await writes(page, 'settings/homepageContent'))[0].data.maintenanceMode).toBe(false);
  await expect(page.locator('#maintenanceModal')).toBeVisible();
  await choose(page, 'homepage-management-btn');
  await expect(page.locator('#notice-title')).toHaveValue('테스트 공지사항');
  await page.locator('#save-notice-btn').click();
  await expect.poll(async () => (await writes(page, 'notices')).length).toBe(1);
  expect((await writes(page, 'notices'))[0].data.content).toContain('공지 본문');
  await choose(page, 'image-management-btn');
  await page.locator('#image-modal-tabs [data-tab="innerPaper-previews"]').click();
  await expect(page.locator('#innerPaper-previews-tab')).toBeVisible();
  await page.locator('#image-modal-tabs [data-tab="coverPaper-previews"]').click();
  const imageInput = page.locator('#coverPaper-previews-tab .image-upload-input').first();
  await imageInput.setInputFiles({ name: 'preview.png', mimeType: 'image/png', buffer: Buffer.from('fixture-image') });
  await expect.poll(async () => (await writes(page, 'settings/imagePreviews')).length).toBe(1);
  expect(JSON.stringify((await writes(page, 'settings/imagePreviews'))[0].data)).toContain('/favicon.ico');
});

test('admin notification preference persists and the toggle displays its current state', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    if (localStorage.getItem('adminNotifsEnabled') === null)
      localStorage.setItem('adminNotifsEnabled', '0');
  });
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#main-content')).toBeVisible();
  const button = page.locator('#enable-notifs-btn');
  await expect(page.locator('#notif-label')).toHaveText('알림 꺼짐');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => {
    localStorage.setItem('adminNotifsEnabled', '1');
    window.dispatchEvent(new StorageEvent('storage', { key: 'adminNotifsEnabled', newValue: '1' }));
  });
  await expect(page.locator('#notif-label')).toHaveText('알림 켜짐');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#notif-label')).toHaveText('알림 켜짐');
  await button.click();
  await expect(page.locator('#notif-label')).toHaveText('알림 꺼짐');
  expect(await page.evaluate(() => localStorage.getItem('adminNotifsEnabled'))).toBe('0');
});

test('administrator converts a customer-requested estimate to a real order without duplicating it', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureQuotes = [{
      id: 'estimate-to-convert', userId: 'fixture-admin', isGuest: false,
      requestType: 'estimate', estimateStatus: 'requested', status: '접수완료',
      productType: 'print', orderName: '고객 요청 전환 견적', receiptNo: 'Q20261125-100',
      totalPrice: 27500, createdAt: {toDate: () => new Date('2026-11-25T01:00:00Z')},
    }];
  });
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  const body = page.locator('#quote-list-body');
  const button = body.locator('.admin-convert-estimate-btn[data-id="estimate-to-convert"]');
  await expect(button).toBeVisible();
  await expect(body.locator('.estimate-status-select')).toBeVisible();
  page.once('dialog', dialog => dialog.accept('고객이 전화로 주문 확정'));
  await button.click();
  const confirmation = page.locator('#confirmationModal');
  await expect(confirmation).toBeVisible();
  await expect(confirmation.locator('#confirmationMessage')).toContainText('27,500원');
  await confirmation.locator('#confirmActionBtn').click();
  await expect.poll(async () => (await writes(page, 'quotes/estimate-to-convert')).length).toBe(1);
  const update = (await writes(page, 'quotes/estimate-to-convert'))[0].data;
  expect(update.requestType).toBe('order');
  expect(update.status).toBe('접수완료');
  expect(update.estimateStatus).toBe('converted');
  expect(update.estimateStatusBeforeConversion).toBe('requested');
  expect(update.orderConversionSource).toBe('admin_customer_request');
  expect(update.adminConversionReason).toBe('고객이 전화로 주문 확정');
  const messageCount = await page.evaluate(() => (window.__fixtureWrites || [])
    .filter(write => write.path.startsWith('quotes/estimate-to-convert/messages/')).length);
  expect(messageCount).toBe(1);
  expect((await page.evaluate(() => (window.__fixtureWrites || [])
    .filter(write => write.path.startsWith('quotes/estimate-to-convert/messages/'))[0].data.text)))
    .toContain('고객이 전화로 주문 확정');
  await expect(confirmation).toBeHidden();
});

test('guide shares the main admin document and preserves and saves its editor', async ({ page }) => {
  await openAdmin(page);
  await choose(page, 'work-guide-management-btn');
  const guide = page.locator('#work-guide-management-content');
  await expect(guide.locator('#workGuideModal')).toBeVisible();
  await expect(guide.locator('iframe')).toHaveCount(0);
  expect(await page.evaluate(() => window.__fixtureAuthInitializations)).toBe(1);
  await expect(guide.locator('#adminSidebarAction button')).toBeInViewport();
  await guide.locator('#adminSidebarAction button').click();
  await guide.locator('#editTitle').fill('새 작업 가이드');
  await guide.locator('#wg-content-editor').fill('가이드 작성 내용');
  await choose(page, 'image-management-btn');
  await choose(page, 'work-guide-management-btn');
  await expect(guide.locator('#editTitle')).toHaveValue('새 작업 가이드');
  await expect(page).toHaveURL(/admin\.html$/);
  expect(await guide.locator('#contentArea').evaluate(el => getComputedStyle(el).position)).toBe('static');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
  await guide.locator('[onclick="window.saveGuide()"]').click();
  await expect.poll(async () => (await writes(page, 'work_guides')).length).toBe(1);
  const write = (await writes(page, 'work_guides'))[0];
  expect(write.data.title).toBe('새 작업 가이드');
  expect(write.data.content).toContain('가이드 작성 내용');
});

test('the public guide layer still opens and closes normally', async ({ page }) => {
  await fixture(page, 'admin', false);
  await page.goto('/work-guide.html?embed=1', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#workGuideModal')).toBeVisible();
  const close = (page.viewportSize()?.width || 0) < 768 ? '#closeGuideMobile' : '#closeGuideDesktop';
  await page.locator(close).click();
  await expect(page.locator('#workGuideModal')).toBeHidden();
});

test('guide retry and editing survive a sorting CDN failure without leaving admin', async ({ page }) => {
  await openAdmin(page);
  await page.evaluate(() => { window.Sortable = undefined; });
  await page.route('**/sortable.esm.js', route => route.abort());
  let attempts = 0;
  await page.route('**/work-guide.html', route => {
    if (++attempts === 1) return route.fulfill({ status: 503, body: 'Unavailable' });
    return route.continue();
  });
  await choose(page, 'work-guide-management-btn');
  const guide = page.locator('#work-guide-management-content');
  await expect(guide).toContainText('불러오지 못했습니다');
  await guide.getByRole('button', { name: '다시 불러오기' }).click();
  await guide.locator('#adminSidebarAction button').click();
  await guide.locator('#editTitle').fill('외부 정렬 스크립트 없이 작성');
  await guide.locator('#wg-content-editor').fill('정상 저장');
  await guide.locator('[onclick="window.saveGuide()"]').click();
  await expect.poll(async () => (await writes(page, 'work_guides')).length).toBe(1);
  await expect(page).toHaveURL(/admin\.html$/);
});


test('customer center editors stay in the workspace and preserve and save all three forms', async ({ page }) => {
  await openAdmin(page);
  await expect(page.locator('#cc-pay-btn')).toHaveCount(1);
  await choose(page, 'cc-faq-btn');
  const faq = page.frameLocator('#faq-management-frame');
  await expect(faq.locator('#faqForm')).toBeVisible();
  await faq.locator('#question').fill('출력 파일 접수 방법');
  await faq.locator('#answer').fill('PDF 파일을 접수해 주세요.');
  await choose(page, 'cc-ai-btn');
  const ai = page.frameLocator('#ai-management-frame');
  await expect(ai.locator('#aiForm')).toBeVisible();
  await ai.locator('#widgetTitle').fill('변경한 상담 제목');
  await choose(page, 'cc-pay-btn');
  const payment = page.frameLocator('#payment-management-frame');
  await expect(payment.locator('#form')).toBeVisible();
  await payment.locator('#bankName').fill('테스트 은행');
  await payment.locator('#saveBtn').click();
  await expect(payment.locator('#status')).toContainText('저장 완료');
  const childWrites = (frame, path) => frame.locator('body').evaluate((_, path) =>
    (window.__fixtureWrites || []).filter(w => w.path === path), path);
  expect((await childWrites(payment, 'settings/paymentGuide'))[0].data.bankName).toBe('테스트 은행');
  await choose(page, 'cc-ai-btn');
  await expect(ai.locator('#widgetTitle')).toHaveValue('변경한 상담 제목');
  await ai.locator('#saveBtn').click();
  await expect(ai.locator('#status')).toContainText('저장 완료');
  expect((await childWrites(ai, 'settings/aiChat'))[0].data.widgetTitle).toBe('변경한 상담 제목');
  expect((await childWrites(ai, 'settings/aiChatPublic'))[0].data.widgetTitle).toBe('변경한 상담 제목');
  await choose(page, 'cc-faq-btn');
  await expect(faq.locator('#question')).toHaveValue('출력 파일 접수 방법');
  await faq.locator('#saveBtn').click();
  await expect(faq.locator('#status')).toContainText('등록 완료');
  expect((await childWrites(faq, 'faq'))[0].data.question).toBe('출력 파일 접수 방법');
  for (const frame of [faq, ai, payment]) {
    await expect(frame.locator('header a[href="admin.html"]')).toBeHidden();
    if (await frame.locator('header a[href="qna.html"]').count())
      await expect(frame.locator('header a[href="qna.html"]')).toHaveAttribute('target', '_blank');
    expect(await frame.locator('body').evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(3);
  }
  await expect(ai.locator('header a[href="index.html"]')).toHaveAttribute('target', '_blank');
  await expect(page).toHaveURL(/admin\.html$/);
  await expect(page.locator('#main-content')).toBeVisible();
});

for (const [path, form] of [['admin-faq.html', '#faqFormWrap'], ['admin-payment-guide.html', '#form'], ['admin-ai-chat.html', '#aiForm']]) {
  for (const role of ['user', null]) {
    test(`${path} rejects cached admin roles with ${role || 'no authenticated user'}`, async ({ page }) => {
      await fixture(page, role, false);
      await page.goto('/' + path, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('#status')).toContainText('관리자 로그인이 필요합니다');
      await expect(page.locator(form)).toBeHidden();
      expect(await page.evaluate(() => (window.__fixtureWrites || []).length)).toBe(0);
    });
  }
  test(`${path} closes the editor when authentication is lost`, async ({ page }) => {
    await fixture(page, 'admin', false);
    await page.goto('/' + path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator(form)).toBeVisible();
    await page.evaluate(async () => { const { auth } = await import('/assets/js/firebase.js'); auth.currentUser = null; for (const callback of window.__fixtureAuthListeners || []) callback(null); });
    await expect(page.locator(form)).toBeHidden();
  });
}

test('admin alias exposes customer center menus and the guide workspace', async ({ page }) => {
  await fixture(page);
  await page.route('**/admin', route => route.fulfill({ contentType: 'text/html', body: readFileSync(new URL('../../admin.html', import.meta.url), 'utf8') }));
  await page.goto('/admin', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#main-content')).toBeVisible();
  await expect(page.locator('#cc-pay-btn')).toHaveCount(1);
  await choose(page, 'cc-pay-btn');
  await expect(page.frameLocator('#payment-management-frame').locator('#form')).toBeVisible();
  await choose(page, 'work-guide-management-btn');
  await expect(page.locator('#work-guide-management-content #workGuideModal')).toBeVisible();
  await expect(page).toHaveURL(/\/admin$/);
});

test('stored guide formatting survives sanitization while executable markup is removed', async ({ page }) => {
  await fixture(page, 'user', false);
  await page.goto('/work-guide.html?embed=1', { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async () => {
    const { sanitizeRichText } = await import('/assets/js/rich-text-sanitizer.js');
    const clean = sanitizeRichText('<p style="color: red; font-size: 18px; position: fixed" onclick="window.__xss=1"><b>안내</b><img src="/favicon.ico" onerror="window.__xss=1"><a href="javascript:alert(1)">링크</a><script>window.__xss=1</script><iframe srcdoc="bad"></iframe></p>');
    const target = document.createElement('div'); target.innerHTML = clean; document.body.append(target);
    return { clean, text: target.textContent, color: target.querySelector('p').style.color, image: target.querySelector('img')?.getAttribute('src'), executed: !!window.__xss };
  });
  expect(result.text).toBe('안내링크');
  expect(result.color).toBe('red');
  expect(result.image).toBe('/favicon.ico');
  expect(result.clean).not.toMatch(/onerror|onclick|javascript:|<script|<iframe|position:/i);
  expect(result.executed).toBe(false);
});


test('administrator uploads use the same design-file and size policy as customer uploads', async ({ page }) => {
  await openAdmin(page);
  const results = await page.evaluate(async () => {
    const { validateUploadFiles, MAX_FILE_BYTES, MAX_TOTAL_BYTES } = await import('/assets/js/file-upload-policy.js');
    const checks = {
      design: validateUploadFiles([{ name: 'print.AI', size: 100 }, { name: 'image.psd', size: 100 }, { name: 'book.hwpx', size: 100 }]).ok,
      executable: validateUploadFiles([{ name: 'print.exe', size: 100 }]).ok,
      large: validateUploadFiles([{ name: 'print.pdf', size: MAX_FILE_BYTES + 1 }]).ok,
      batch: validateUploadFiles(Array.from({ length: 3 }, () => ({ name: 'print.pdf', size: MAX_TOTAL_BYTES / 3 + 1 }))).ok,
    };
    const input = document.createElement('input'); input.type = 'file'; input.id = 'file-input'; document.body.append(input);
    let handled = 0; input.addEventListener('change', () => handled++);
    const select = (name, type) => { const files = new DataTransfer(); files.items.add(new File(['design'], name, { type })); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
    select('design.ai', 'application/illustrator'); select('design.psd', 'application/vnd.adobe.photoshop'); select('book.hwpx', 'application/vnd.hancom.hwpx');
    const designHandled = handled;
    select('script.exe', 'application/octet-stream');
    return { ...checks, designHandled, invalidHandled: handled - designHandled, cleared: input.files.length === 0 };
  });
  expect(results).toEqual({ design: true, executable: false, large: false, batch: false, designHandled: 3, invalidHandled: 0, cleared: true });
});


test('digital print guide loads once, sanitizes stored images before display, and survives late initialization', async ({ page }) => {
  await fixture(page, 'user', false);
  await page.addInitScript(() => { localStorage.removeItem('userRole'); sessionStorage.removeItem('userRole'); window.__fixtureGuideHtml = '<p>파일 준비 안내</p><img src="/favicon.ico" alt="안내 이미지"><img src="/missing-guide-image.png" onerror="window.__guideXss=1"><script>window.__guideXss=1</script>'; });
  await page.goto('/quote-print.html', { waitUntil: 'domcontentloaded' });
  const guide = page.locator('#guideText');
  await expect(guide).toHaveAttribute('data-guide-state', 'loaded');
  await expect(guide.locator('img[src="/favicon.ico"]')).toHaveCount(1);
  await expect(guide.locator('[onerror], script')).toHaveCount(0);
  await page.waitForTimeout(3500);
  await expect(guide.locator('img[src="/favicon.ico"]')).toHaveCount(1);
  expect(await page.evaluate(() => (window.__fixtureReads || []).filter(path => path === 'settings/print').length)).toBe(1);
  expect(await page.evaluate(() => !!window.__guideXss)).toBe(false);
});


test('administrator design files reach the real quote upload handler', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => { window.__fixtureQuotes = [{ id: 'fixture-order', userId: 'customer', isGuest: false, status: '접수완료', productType: 'print', orderName: '파일 검증 접수', totalPrice: 10000, createdAt: { toDate: () => new Date() } }]; });
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.view-details-btn')).toHaveCount(0);
  await page.locator('#quote-list-body .status-select').click();
  await expect(page.locator('#detailsModal')).toHaveClass(/hidden/);
  await page.locator('#quote-list-body tr[data-quote-id="fixture-order"] td').first().click();
  await expect(page.locator('#detailsModal')).not.toHaveClass(/hidden/);
  const input = page.locator('#file-input');
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  for (const [name, mimeType] of [['design.ai','application/illustrator'], ['design.psd','application/vnd.adobe.photoshop'], ['book.hwpx','application/vnd.hancom.hwpx']]) {
    await input.setInputFiles({ name, mimeType, buffer: Buffer.from('design') });
    await expect(page.locator('#upload-file-name')).toContainText('업로드 완료');
  }
  expect(await page.evaluate(() => (window.__fixtureUploads || []).map(file => file.name))).toEqual(['design.ai','design.psd','book.hwpx']);
  expect(await page.evaluate(() => (window.__fixtureUploads || []).every(file => file.path.startsWith('quotes/fixture-order/admin/')))).toBe(true);
  await input.setInputFiles([]);
  expect(errors).toEqual([]);
});

test('customer design files and cancelled selections use the real quote upload handler', async ({ page }) => {
  await fixture(page, 'user', false);
  await page.addInitScript(() => {
    localStorage.removeItem('userRole'); sessionStorage.removeItem('userRole');
    window.__fixtureQuotes = [{ id: 'fixture-order', userId: 'fixture-admin', isGuest: false, status: '접수완료', productType: 'print', orderName: '고객 파일 검증', totalPrice: 10000, createdAt: { toDate: () => new Date() } }];
  });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/mypage.html', { waitUntil: 'domcontentloaded' });
  await page.locator('.view-details-btn[data-id="fixture-order"]:visible').first().click();
  const input = page.locator('#file-input');
  for (const [name, mimeType] of [['design.ai','application/illustrator'], ['design.psd','application/vnd.adobe.photoshop'], ['book.hwpx','application/vnd.hancom.hwpx']]) {
    await input.setInputFiles({ name, mimeType, buffer: Buffer.from('design') });
    await expect.poll(() => page.evaluate(() => (window.__fixtureUploads || []).at(-1)?.name)).toBe(name);
    await expect(page.locator('#chat-form button[type="submit"]')).toBeEnabled();
  }
  expect(await page.evaluate(() => (window.__fixtureUploads || []).map(file => file.name))).toEqual(['design.ai','design.psd','book.hwpx']);
  expect(await page.evaluate(() => (window.__fixtureUploads || []).every(file => file.path.startsWith('quotes/fixture-order/')))).toBe(true);
  await input.setInputFiles([]);
  expect(errors).toEqual([]);
});


for (const width of [390, 1440]) {
  test(`homepage notice form action buttons stay inside the editor card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openAdmin(page);
    await choose(page, 'homepage-management-btn');
    const card = page.locator('#notice-editor-card');
    const period = page.locator('#notice-publish-period-wrap');
    const actions = page.locator('#notice-form-actions');
    await expect(card).toBeVisible();
    await expect(period).toBeVisible();
    await expect(actions).toBeVisible();
    const layout = await page.evaluate(() => {
      const card = document.getElementById('notice-editor-card').getBoundingClientRect();
      const actions = document.getElementById('notice-form-actions').getBoundingClientRect();
      const period = document.getElementById('notice-publish-period-wrap').getBoundingClientRect();
      const clear = document.getElementById('clear-notice-form-btn').getBoundingClientRect();
      const save = document.getElementById('save-notice-btn').getBoundingClientRect();
      return {
        cardTop: card.top, cardBottom: card.bottom, cardLeft: card.left, cardRight: card.right,
        periodBottom: period.bottom,
        actionsTop: actions.top, actionsBottom: actions.bottom,
        clearLeft: clear.left, clearBottom: clear.bottom,
        saveRight: save.right, saveBottom: save.bottom,
      };
    });
    expect(layout.actionsTop).toBeGreaterThanOrEqual(layout.periodBottom + 6);
    expect(layout.actionsBottom).toBeLessThanOrEqual(layout.cardBottom - 8);
    expect(layout.clearLeft).toBeGreaterThanOrEqual(layout.cardLeft + 8);
    expect(layout.saveRight).toBeLessThanOrEqual(layout.cardRight - 8);
    expect(layout.clearBottom).toBeLessThanOrEqual(layout.cardBottom - 8);
    expect(layout.saveBottom).toBeLessThanOrEqual(layout.cardBottom - 8);
  });
}


test('administrator approves a customer cancellation directly in the reception list and notifies the customer', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureQuotes = [
      { id: 'fixture-cancel', userId: 'guest', isGuest: true, guestName: '취소고객', guestContact: '01012345678',
        cancelRequestState: 'requested', cancelPrevStatus: '접수완료', status: '접수완료',
        productType: 'book', orderName: '취소 신청 책자', finalPrice: 28000, createdAt: { toDate: () => new Date(), seconds: 1 } },
      { id: 'fixture-normal', userId: 'customer', isGuest: false, status: '접수완료',
        productType: 'print', orderName: '정상 접수', finalPrice: 5000, createdAt: { toDate: () => new Date(), seconds: 2 } }
    ];
  });
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#pending-cancel-count')).toHaveText('1');
  await page.locator('#pending-cancel-filter-btn').click();
  await expect(page.locator('#pending-cancel-filter-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#quote-list-body tr[data-quote-id]')).toHaveCount(1);
  await expect(page.locator('#quote-list-body tr[data-quote-id="fixture-cancel"]')).toContainText('취소요청');
  const approvalButton=page.locator('#quote-list-body .approve-cancel-btn');
  await expect(approvalButton).toHaveCSS('color','rgb(255, 255, 255)');
  await expect(approvalButton).toHaveCSS('background-color','rgb(185, 28, 28)');
  await expect(page.locator('#quote-list-body .reject-cancel-btn')).toHaveCSS('color','rgb(51, 65, 85)');
  await approvalButton.click();
  await expect(page.locator('#confirmationModal')).not.toHaveClass(/hidden/);
  await page.locator('#confirmActionBtn').click();
  await expect.poll(() => page.evaluate(() => (window.__fixtureQuotes || []).find(q => q.id === 'fixture-cancel')?.status)).toBe('주문취소');
  await expect(page.locator('#pending-cancel-count')).toHaveText('0');
  const result = await page.evaluate(() => window.__fixtureWrites || []);
  const quote = result.find(w => w.path === 'quotes/fixture-cancel');
  expect(quote.data.cancelRequestState).toBe('approved');
  expect(quote.data.hasUnreadCustomerMessage).toBe(true);
  expect(result.some(w => w.path.startsWith('quotes/fixture-cancel/messages/') && w.data.text.includes('승인'))).toBe(true);
  expect(result.some(w => w.path === 'quotes/fixture-normal')).toBe(false);
});

test('administrator rejects a pending cancellation without deleting the order', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureQuotes = [{ id: 'fixture-cancel-reject', userId: 'customer', isGuest: false,
      cancelRequestState: 'requested', cancelPrevStatus: '접수완료', status: '접수완료',
      productType: 'print', orderName: '취소 재검토 인쇄', finalPrice: 9000,
      createdAt: { toDate: () => new Date(), seconds: 1 } }];
  });
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#quote-list-body .reject-cancel-btn')).toHaveCount(1);
  page.once('dialog', dialog => dialog.accept('고객 요청 내용 확인 필요'));
  await page.locator('.reject-cancel-btn').click();
  await expect(page.locator('#confirmationModal')).not.toHaveClass(/hidden/);
  await page.locator('#confirmActionBtn').click();
  await expect.poll(() => page.evaluate(() => (window.__fixtureQuotes || [])[0]?.cancelRequestState)).toBe('rejected');
  const result = await page.evaluate(() => window.__fixtureWrites || []);
  const quote = result.find(w => w.path === 'quotes/fixture-cancel-reject');
  expect(quote.data.status).toBe('접수완료');
  expect(quote.data.cancelRejectedReason).toBe('고객 요청 내용 확인 필요');
  expect(result.some(w => w.path.startsWith('quotes/fixture-cancel-reject/messages/') && w.data.text.includes('사유: 고객 요청 내용 확인 필요'))).toBe(true);
});

test('administrator directly cancels a telephone request without prior website cancellation request', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureQuotes = [
      { id: 'telephone-order', userId: 'guest', isGuest: true,
        guestName: '전화 고객', guestContact: '01012345678', status: '접수완료',
        productType: 'book', orderName: '전화 취소 책자', finalPrice: 22000,
        createdAt: { seconds: 10, toDate: () => new Date() } },
      { id: 'other-order', userId: 'customer', isGuest: false, status: '접수완료',
        productType: 'print', orderName: '유지할 주문', finalPrice: 13000,
        createdAt: { seconds: 11, toDate: () => new Date() } }
    ];
  });
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  const row = page.locator('#quote-list-body tr[data-quote-id="telephone-order"]');
  await expect(row).toBeVisible();
  await expect(row.locator('.direct-cancel-btn')).toBeVisible();
  await page.locator('#statusFilter').selectOption('접수완료');
  await expect(row.locator('.direct-cancel-btn')).toBeVisible();
  await page.locator('#statusFilter').selectOption('all');
  await expect(row.locator('.direct-cancel-btn')).toBeVisible();
  await expect(row.locator('.approve-cancel-btn')).toHaveCount(0);
  await expect(page.locator('#pending-cancel-count')).toHaveText('0');
  page.once('dialog', async dialog => {
    expect(dialog.message()).toContain('고객 주문조회에 표시');
    expect(dialog.defaultValue()).toBe('');
    await dialog.accept('   ');
  });
  await row.locator('.direct-cancel-btn').click();
  await expect(page.getByText('고객에게 안내할 취소 사유를 입력해 주세요.', { exact: true })).toBeVisible();
  await expect(page.locator('#confirmationModal')).toHaveClass(/hidden/);
  expect((await writes(page, 'quotes/telephone-order')).length).toBe(0);
  page.once('dialog', dialog => dialog.accept('고객 전화로 접수'));
  await row.locator('.direct-cancel-btn').click();
  await expect(page.locator('#confirmationModal')).not.toHaveClass(/hidden/);
  await expect(page.locator('#confirmationMessage')).toContainText('홈페이지 취소요청 없이');
  await expect(page.locator('#confirmationMessage')).toContainText('고객에게 표시될 취소 사유: 고객 전화로 접수');
  await page.locator('#confirmActionBtn').click();
  await expect.poll(() => page.evaluate(() =>
    (window.__fixtureQuotes || []).find(q => q.id === 'telephone-order')?.status
  )).toBe('주문취소');
  const result = await page.evaluate(() => window.__fixtureWrites || []);
  const update = result.find(w => w.path === 'quotes/telephone-order');
  expect(update.data.cancelRequestState).toBe('admin_cancelled');
  expect(update.data.cancelSource).toBe('admin_direct');
  expect(update.data.cancelReason).toBe('고객 전화로 접수');
  expect(update.data.hasUnreadCustomerMessage).toBe(true);
  expect(result.some(w => w.path.startsWith('quotes/telephone-order/messages/') &&
    w.data.text.includes('사유: 고객 전화로 접수'))).toBe(true);
  expect(result.some(w => w.path === 'quotes/other-order')).toBe(false);
  expect(await page.locator('#quote-list-body tr[data-quote-id="telephone-order"] .direct-cancel-btn').count()).toBe(0);
  expect(await page.locator('#quote-list-body tr[data-quote-id="other-order"] .direct-cancel-btn').count()).toBe(1);
});

test('direct cancellation appears only on received orders in the mixed reception list', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureQuotes = [
      { id: 'received', status: '접수완료' },
      { id: 'legacy', status: 'submitted' },
      { id: 'working', status: '작업중' },
      { id: 'held', status: '보류' },
      { id: 'finished', status: '작업완료' },
      { id: 'paid', status: '결제완료' },
      { id: 'canceled', status: '주문취소', cancelRequestState: 'admin_cancelled' },
      { id: 'pending', status: '접수완료', cancelRequestState: 'requested' },
      { id: 'rejected', status: '접수완료', cancelRequestState: 'rejected' },
      { id: 'estimate', status: '접수완료', requestType: 'estimate' },
      { id: 'completed-estimate', status: '접수완료', requestType: 'estimate', estimateStatus: 'completed' }
    ].map((q, i) => ({ userId: 'customer', productType: 'print', orderName: q.id,
      finalPrice: 10000, createdAt: { seconds: i + 1, toDate: () => new Date(2026, 11, i + 1) }, ...q }));
  });
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  const rows = page.locator('#quote-list-body tr[data-quote-id]');
  const buttons = page.locator('#quote-list-body .direct-cancel-btn');
  const filter = page.locator('#statusFilter');
  await expect(filter).toHaveValue('all');
  await expect(rows).toHaveCount(11);
  await expect(buttons).toHaveCount(2);
  for (const id of ['received', 'legacy']) {
    await expect(page.locator(`.direct-cancel-btn[data-id="${id}"]`)).toBeVisible();
  }
  await expect(page.locator('tr[data-quote-id="pending"] .approve-cancel-btn')).toBeVisible();
  await filter.selectOption('접수완료');
  await expect(buttons).toHaveCount(2);
  for (const status of ['작업중', '보류', '작업완료', '결제완료', '주문취소', '취소요청', '취소거절', '견적요청', '견적완료']) {
    await filter.selectOption(status);
    await expect(rows).not.toHaveCount(0);
    await expect(buttons).toHaveCount(0);
  }
  await filter.selectOption('all');
  await expect(buttons).toHaveCount(2);
  expect((await page.evaluate(() => window.__fixtureWrites || [])).some(w => w.path.startsWith('quotes/'))).toBe(false);
});

for (const guest of [false, true]) {
  test(`customer sees the administrator cancellation reason in the list and details (${guest ? 'guest' : 'member'})`, async ({ page }) => {
    await fixture(page, 'user', false);
    await page.addInitScript(guest => {
      localStorage.removeItem('userRole'); sessionStorage.removeItem('userRole');
      if (guest) {
        sessionStorage.setItem('guestLookupKey','fixture-lookup');
        sessionStorage.setItem('guestName','테스트 고객');
      }
      const ownership = guest ? { userId:'guest', isGuest:true, guestUid:'fixture-admin' } : { userId:'fixture-admin', isGuest:false };
      window.__fixtureQuotes = [
        { id:'cancel-reason', status:'주문취소', cancelRequestState:'admin_cancelled', cancelSource:'admin_direct',
          cancelReason:'용지 재고 부족 & <img src=x onerror=window.__cancelXss=true>\n작업이 어렵습니다.' },
        { id:'cancel-legacy', status:'주문취소', cancelSource:'admin_direct' },
        { id:'cancel-live', status:'접수완료', cancelReason:'아직 표시하면 안 되는 사유' },
        { id:'customer-approved', status:'주문취소', cancelRequestState:'approved', cancelReason:'관리자 사유 아님' }
      ].map((q,i)=>({ ...ownership, orderName:q.id, productType:'print', finalPrice:12000,
        createdAt:{seconds:i+1,toDate:()=>new Date()}, ...q }));
    },guest);
    await page.goto(guest ? '/mypage.html?guest=1' : '/mypage.html', {waitUntil:'domcontentloaded'});
    const notices = page.locator('.customer-cancel-notice:visible');
    await expect(notices).toHaveCount(2);
    const reason = page.locator('.customer-cancel-reason:visible').filter({hasText:'용지 재고 부족'});
    await expect(reason).toContainText('<img src=x onerror=window.__cancelXss=true>');
    await expect(reason.locator('img')).toHaveCount(0);
    await expect(page.locator('.customer-cancel-reason:visible').filter({hasText:'등록된 취소 사유가 없습니다.'})).toBeVisible();
    await expect(page.getByText('아직 표시하면 안 되는 사유',{exact:true})).toHaveCount(0);
    await expect(page.getByText('관리자 사유 아님',{exact:true})).toHaveCount(0);
    await page.locator('#statusFilter').selectOption('주문취소');
    await expect(page.locator('.view-details-btn[data-id="cancel-live"]:visible')).toHaveCount(0);
    await page.locator('.view-details-btn[data-id="cancel-reason"]:visible').first().click();
    await expect(page.locator('#modalContent .customer-cancel-reason')).toContainText('작업이 어렵습니다.');
    await expect(page.locator('#modalContent .customer-cancel-reason img')).toHaveCount(0);
    await page.locator('#closeModalBtn').click();
    await page.locator('#statusFilter').selectOption('all');
    await page.locator('.view-details-btn[data-id="cancel-live"]:visible').first().click();
    await expect(page.locator('#modalContent .customer-cancel-notice')).toHaveCount(0);
    await page.evaluate(()=>{
      const q = window.__fixtureQuotes.find(q=>q.id==='cancel-live');
      Object.assign(q,{status:'주문취소',cancelRequestState:'admin_cancelled',cancelSource:'admin_direct',cancelReason:'장비 고장으로 제작 불가'});
      window.__fixtureEmitQuotes();
    });
    await expect(page.locator('#modalContent .customer-cancel-reason')).toHaveText('장비 고장으로 제작 불가');
    expect(await page.evaluate(()=>!!window.__cancelXss)).toBe(false);
  });
}

test('administrator direct cancellation is hidden for paid orders', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureQuotes = [{ id: 'paid-telephone-order', userId: 'customer', isGuest: false,
      status: '결제완료', productType: 'print', orderName: '결제된 주문', finalPrice: 50000,
      createdAt: { seconds: 12, toDate: () => new Date() } }];
  });
  await page.goto('/admin.html', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#quote-list-body tr[data-quote-id="paid-telephone-order"]')).toBeVisible();
  await expect(page.locator('#quote-list-body .direct-cancel-btn')).toHaveCount(0);
  await page.locator('#statusFilter').selectOption('결제완료');
  await expect(page.locator('#quote-list-body tr[data-quote-id="paid-telephone-order"]')).toBeVisible();
  await expect(page.locator('#quote-list-body .direct-cancel-btn')).toHaveCount(0);
  expect((await writes(page, 'quotes/paid-telephone-order')).length).toBe(0);
});

test('admin calendar-year revenue displays January to December and accurate annual totals', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    const now = new Date();
    const d = new Date(now.getFullYear(),now.getMonth(),1);
    const createdAt = {toDate:()=>d};
    window.__fixtureQuotes = [
      {id:'paid',orderName:'완료',createdAt,status:'결제완료',totalPrice:25000},
      {id:'held',orderName:'보류',createdAt,status:'보류',totalPrice:5000},
      {id:'estimate',orderName:'견적',createdAt,status:'접수완료',requestType:'estimate',totalPrice:99999},
      {id:'last-year',orderName:'작년',createdAt:{toDate:()=>new Date(now.getFullYear()-1,11,31)},status:'결제완료',totalPrice:99999},
      {id:'next-year',orderName:'내년',createdAt:{toDate:()=>new Date(now.getFullYear()+1,0,1)},status:'결제완료',totalPrice:99999}
    ];
  });
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  const content=page.locator('#revenue-stats-content');
  const dialog=page.locator('#revenue-dialog');
  const open=page.locator('#revenue-open-btn');
  await expect(open).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(content).toBeHidden();
  await open.click();
  await expect(dialog).toBeVisible();
  await expect(content).toBeVisible();
  await expect(open).toHaveAttribute('aria-expanded','true');
  const months=content.locator('.revenue-month');
  await expect(months).toHaveCount(12);
  await expect(content.locator('#revenue-total')).toHaveText('30,000원');
  await expect(content.locator('#revenue-confirmed')).toHaveText('25,000원');
  await expect(content.locator('#revenue-count')).toHaveText('2건');
  const {year,month}=await page.evaluate(()=>({year:new Date().getFullYear(),month:new Date().getMonth()}));
  await expect(page.locator('#revenue-title')).toHaveText(year+'년 월별 매출 현황');
  await expect(page.locator('#revenue-period')).toHaveText(year+'-01 ~ '+year+'-12');
  await expect(months.first()).toHaveAttribute('data-month',year+'-01');
  await expect(months.last()).toHaveAttribute('data-month',year+'-12');
  await expect(months.nth(month).locator('.revenue-month-amount')).toHaveText('25,000원');
  const emptyMonth=(month+1)%12;
  await expect(months.nth(emptyMonth).locator('.revenue-month-amount')).toHaveText('0원');
  await expect(content.locator('#revenue-stats-body tr')).toHaveCount(12);
  await expect(content.locator('#revenue-stats-body tr').nth(month)).toContainText('25,000원');
  await expect(content.locator('#revenue-stats-total')).toBeVisible();
  await expect(content.locator('#revenue-stats-total')).toContainText(year+'년 합계');
  await expect(content.locator('#revenue-stats-total .revenue-confirmed-cell')).toHaveText('25,000원');
  await expect(content.locator('#revenue-month-detail')).toContainText('25,000원');
  await months.nth(emptyMonth).click();
  await expect(content.locator('#revenue-month-detail')).toContainText('0건');
  await page.locator('#revenue-close-btn').click();
  await expect(dialog).toBeHidden();
  await expect(open).toHaveAttribute('aria-expanded','false');
  await expect(open).toBeFocused();
  await open.click();
  await expect(content).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await open.click();
  await expect(content.locator('#revenue-confirmed')).toHaveText('25,000원');
  await page.locator('#revenue-close-btn').click();
  await expect(page.locator('#quote-list-body')).toBeVisible();
});

test('legacy email report does not expose receipt confirmation controls',async({page})=>{
  await fixture(page);
  await page.addInitScript(()=>{window.__fixtureQuotes=[{id:'email-order',orderName:'이메일 주문',createdAt:{toDate:()=>new Date()},status:'접수완료',emailFileStatus:'sent',totalPrice:10000}];});
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  const row=page.locator('#quote-list-body tr[data-quote-id="email-order"]');
  await expect(row).toBeVisible();
  await expect(row).not.toContainText('이메일 접수 · 미확인');
  await expect(row.locator('.email-file-confirm-btn')).toHaveCount(0);
});

test('homepage binding guide opens item five in the layer and direct navigation', async ({ page }) => {
  await fixture(page, 'user', false);
  await page.addInitScript(() => {
    window.__fixtureWorkGuides = Array.from({ length: 6 }, (_, i) => ({
      id: 'guide-' + (i + 1), order: i + 1,
      title: i === 4 ? '책자·제본 기본 안내' : '작업가이드 ' + (i + 1),
      content: '작업 안내'
    })).reverse();
  });
  await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
  await page.locator('.home-help-grid a[href="work-guide.html?guide=5"]').click();
  const frame = page.frameLocator('#wg-layer-overlay iframe');
  await expect(frame.locator('#viewTitle')).toHaveText('책자·제본 기본 안내');
  await expect(frame.locator('#viewIndex')).toHaveText('5 / 6');
  await page.goto('/work-guide.html?guide=5', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#viewTitle')).toHaveText('책자·제본 기본 안내');
  await expect(page.locator('#viewIndex')).toHaveText('5 / 6');
});

test('admin downloads multiple order attachments in one ZIP', async ({ page }) => {
  await fixture(page);
  await page.route('https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/fixture-*', route => route.fulfill({
    contentType:'application/octet-stream', headers:{'access-control-allow-origin':'*'}, body:'sample file'
  }));
  await page.addInitScript(() => {
    const prefix='https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/fixture-';
    window.__fixtureQuotes=[{id:'zip-order',receiptNo:'Q-ZIP',orderName:'자료집',createdAt:{toDate:()=>new Date()},status:'접수완료',totalPrice:10000,
      attachments:[{name:'표지.pdf',url:prefix+'1?alt=media',size:11},{name:'내지.pdf',url:prefix+'2?alt=media',size:11}]}];
  });
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  await page.locator('#quote-list-body tr[data-quote-id="zip-order"] td').first().click();
  const section=page.locator('#quote-attachments-section');
  await expect(section.locator('.quote-attachment-download')).toHaveCount(2);
  const downloaded=page.waitForEvent('download');
  await section.getByRole('button',{name:'전체 다운로드 (ZIP)'}).click();
  const download=await downloaded;
  expect(download.suggestedFilename()).toBe('Q-ZIP_첨부파일.zip');
  const zip=readFileSync(await download.path());
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  expect(zip.readUInt16LE(zip.length-12)).toBe(2);
  expect(zip.includes(Buffer.from('표지.pdf'))).toBe(true);
  expect(zip.includes(Buffer.from('내지.pdf'))).toBe(true);
});

test('reception list shows whether the customer sent files at order time or in chat', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    const url='https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/fixture-1?alt=media';
    const order=(id,orderName,extra={})=>({id,receiptNo:'Q-'+id,orderName,createdAt:{toDate:()=>new Date()},status:'접수완료',productType:'print',totalPrice:10000,...extra});
    window.__fixtureQuotes=[
      order('both','접수와 대화',{attachments:[{name:'표지.pdf',url,size:11}],productType:'book'}),
      order('chat','대화로만'),
      order('none','파일 안 보냄'),
      order('proof','시안만 있음'),
      order('done','끝난 주문',{status:'결제완료'}),
      order('estimate','견적만',{requestType:'estimate'}),
    ];
    const file=(id,sender)=>({id,sender,type:'file',fileName:id+'.pdf'});
    window.__fixtureChatMessages={
      'quotes/both/messages':[file('b1','customer'),file('b2','admin')],
      'quotes/chat/messages':[file('c1','customer')],
      'quotes/none/messages':[],
      'quotes/proof/messages':[file('p1','admin')],
    };
  });
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  const tag=id=>page.locator(`#quote-list-body tr[data-quote-id="${id}"] [data-file-status]`);
  await expect(tag('both')).toHaveText('파일 2개');
  await expect(tag('both')).toHaveAttribute('title','접수할 때 1개, 대화로 1개');
  await expect(tag('chat')).toHaveText('파일 1개');
  for (const id of ['none','proof']) { await expect(tag(id)).toHaveText('파일 없음'); await expect(tag(id)).toHaveClass('is-no-file'); }
  for (const id of ['done','estimate']) { await expect(tag(id)).toHaveText('파일 없음'); await expect(tag(id)).not.toHaveClass(/is-no-file/); }
  await expect(tag('none')).toBeVisible();
  // 고객이 대화로 파일을 보내면 새로고침하지 않아도 바뀝니다.
  await page.evaluate(()=>{ window.__fixtureChatMessages['quotes/none/messages']=[{id:'late',sender:'customer',type:'file',fileName:'원고.pdf'}]; window.__fixtureSnapshotListeners.forEach(fn=>fn()); });
  await expect(tag('none')).toHaveText('파일 1개');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

async function chatFileFixture(page, role) {
  await fixture(page, role, role==='admin');
  await page.route('https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/**', route=>route.fulfill({
    contentType:'image/png',
    body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO48/orAAVjAr1UswRTAAAAAElFTkSuQmCC','base64')
  }));
  await page.addInitScript(role=>{
    if(role==='user'){localStorage.removeItem('userRole');sessionStorage.removeItem('userRole');}
    window.__fixtureQuotes=[{id:'chat-order',userId:'fixture-admin',isGuest:false,status:'접수완료',productType:'print',orderName:'상담파일',totalPrice:10000,createdAt:{toDate:()=>new Date()}}];
    const make=(id,sender,fileName,isProof=false)=>{
      const filePath='quotes/chat-order/'+(sender==='admin'?'admin/':'')+id+'_'+fileName;
      return {id,sender,type:'file',filePath,fileName,fileURL:'https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/'+encodeURIComponent(filePath)+'?alt=media&token=fixture',isProof,proofStatus:'pending'};
    };
    window.__fixtureChatMessages={'quotes/chat-order/messages':[make('customer-image','customer','고객.png'),make('proof-image','admin','시안.png',true)]};
  },role);
}
test('admin can preview chat images and delete a customer attachment from storage before its record',async({page})=>{
  await chatFileFixture(page,'admin');
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  await page.locator('#quote-list-body tr[data-quote-id="chat-order"] td').first().click();
  const chat=page.locator('#chat-messages');
  await expect(chat.locator('.chat-image-preview')).toHaveCount(2);
  const preview=chat.getByRole('button',{name:'이미지 크게 보기: 고객.png'});
  // Offscreen translated panels can be "visible" to Playwright; actually open the sheet.
  if (await page.evaluate(()=>matchMedia('(max-width: 768px)').matches)) {
    await page.locator('#openSheetBtn').click();
    await expect(page.locator('#modalSide')).toHaveClass(/sheet-open/);
  }
  await preview.click();
  await expect(page.locator('.chat-image-dialog')).toBeVisible();
  await page.getByRole('button',{name:'이미지 닫기'}).click();
  const button=chat.locator('[data-chat-file-delete="customer-image"]');
  await page.evaluate(()=>{window.__fixtureStorageDenied=true;});
  await button.click(); await page.locator('#confirmActionBtn').click();
  await expect(button).toBeEnabled();
  expect(await page.evaluate(()=>window.__fixtureChatDeletes||[])).toEqual([]);
  expect(await page.evaluate(()=>window.__fixtureStorageDeleteAttempts||[])).toEqual(['quotes/chat-order/customer-image_고객.png']);
  await page.evaluate(()=>{window.__fixtureStorageDenied=false;});
  await button.click(); await page.locator('#confirmActionBtn').click();
  await expect(button).toHaveCount(0);
  expect(await page.evaluate(()=>window.__fixtureChatDeletes)).toEqual(['storage:quotes/chat-order/customer-image_고객.png','record:quotes/chat-order/messages/customer-image']);
  await expect(chat.getByRole('button',{name:'이미지 크게 보기: 시안.png'})).toBeVisible();
});
test('customer sees chat pictures and proof image before approval',async({page})=>{
  await chatFileFixture(page,'user');
  await page.goto('/mypage.html',{waitUntil:'domcontentloaded'});
  await page.locator('.view-details-btn[data-id="chat-order"]:visible').first().click();
  const chat=page.locator('#chat-messages');
  await expect(chat.locator('.chat-image-preview')).toHaveCount(2);
  if (await page.evaluate(()=>matchMedia('(max-width: 768px)').matches)) {
    await page.locator('#openSheetBtn').click();
    await expect(page.locator('#modalSide')).toHaveClass(/sheet-open/);
  }
  await chat.locator('.chat-open-proof').click();
  const proof=page.locator('#proof-list');
  await expect(proof.locator('img[alt="시안.png"]')).toBeVisible();
  await expect(proof.locator('.approve-proof-btn')).toBeVisible();
  await proof.getByRole('button',{name:'이미지 크게 보기: 시안.png'}).click();
  await expect(page.locator('.chat-image-dialog')).toBeVisible();
  await page.getByRole('button',{name:'이미지 닫기'}).click();
});

test('admin unsent chat attachment is cleared when switching orders',async({page})=>{
  await fixture(page);
  await page.addInitScript(()=>{
    window.__fixtureQuotes=['first-order','second-order'].map(id=>({id,userId:'customer',status:'접수완료',productType:'print',orderName:id,totalPrice:10000,createdAt:{toDate:()=>new Date()}}));
  });
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  await page.locator('#quote-list-body tr[data-quote-id="first-order"] td').first().click();
  await page.locator('#file-input').setInputFiles({name:'private.pdf',mimeType:'application/pdf',buffer:Buffer.from('private')});
  await expect(page.locator('#upload-file-name')).toContainText('업로드 완료');
  await page.locator('#chat-input').evaluate(el=>{el.value='old draft';});
  await page.locator('#closeModalBtn').click();
  await expect.poll(()=>page.evaluate(()=> (window.__fixtureChatDeletes||[]).some(x=>x.startsWith('storage:quotes/first-order/admin/')))).toBe(true);
  await page.locator('#quote-list-body tr[data-quote-id="second-order"] td').first().click();
  await expect(page.locator('#chat-input')).toHaveValue('');
  await expect(page.locator('#upload-progress-container')).toHaveClass(/hidden/);
});

test('digital output A3 and larger permitted sizes use the same configured A3 price', async ({page})=>{
  await fixture(page);
  await page.addInitScript(()=>{
    window.__fixtureUnitPriceConfig={digital_print:{
      output_base:{snow_200:[{threshold:10,price:300}],arte_200:[{threshold:10,price:300}]},
      weight_factor:{snow_200:1,arte_200:1},
      size:{minMultiplier:.6,multipliers:{A3:2.25,A4:1,A5:.6}},
      oshi:{oneLine:50,twoLine:80,threeLine:0}
    }};
  });
  await page.goto('/quote-print.html?adminEdit=1&adminPricing=1',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#paperWeight')).toHaveValue('200');
  const size=page.locator('#paperSize'), total=page.locator('#totalPrice');
  await page.locator('#quantity').fill('100');
  await size.selectOption('A3');
  await expect(total).toHaveText('67,500원');
  for(const preset of ['IN12x18','IN13x19']){
    await size.selectOption(preset);
    await expect(total).toHaveText('67,500원');
    await expect(size).toHaveValue(preset);
  }
  await size.selectOption('CUSTOM');
  await page.locator('#customW').fill('330');
  await page.locator('#customH').fill('480');
  await expect(total).toHaveText('67,500원');
  await expect(page.locator('#customW')).toHaveValue('330');
  await expect(page.locator('#customH')).toHaveValue('480');
  await size.selectOption('A4');
  await expect(total).toHaveText('30,000원');
  for(const preset of ['A5','B5']){await size.selectOption(preset);await expect(total).toHaveText('30,000원');}
  await size.selectOption('CUSTOM');
  await page.locator('#customW').fill('215');
  await page.locator('#customH').fill('300');
  await expect(total).toHaveText('30,000원');
  await expect(page.locator('#breakdown')).toContainText('→ A4');
  await page.locator('#customW').fill('260');
  await page.locator('#customH').fill('360');
  await expect(total).toHaveText('67,500원');
  await expect(page.locator('#breakdown')).toContainText('→ B4');
});

test('supplier account settings publish only the chosen account',async({page})=>{
  await fixture(page);
  await page.addInitScript(()=>{
    const home=location.pathname==='/index.html';
    window.__fixtureSettings={'settings/companyInfo':home?{bankName:'은행2',accountNum:'333-444',accountHolder:'테스트',accountsManaged:true}:{companyName:'테스트',accountNum:'111-222',accountHolder:'기존',bankName:'은행1'}};
  });
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  await choose(page,'company-info-btn');
  const rows=page.locator('#company-account-list .company-account-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('[data-account-field="accountNum"]')).toHaveValue('111-222');
  await page.locator('#add-company-account').click();
  const next=rows.nth(1);
  await next.locator('[data-account-field="bankName"]').fill('은행2');
  await next.locator('[data-account-field="accountNum"]').fill('333-444');
  await next.locator('[data-account-field="accountHolder"]').fill('테스트');
  await next.getByRole('radio').check();
  await page.locator('#saveCompanyInfoBtn').click();
  await expect(page.locator('#companyInfoModal')).toBeHidden();
  const settings=await page.evaluate(()=>window.__fixtureSettings);
  expect(settings['settings/companyBankAccounts'].accounts).toHaveLength(2);
  expect(settings['settings/companyBankAccounts'].defaultIndex).toBe(1);
  expect(settings['settings/companyInfo'].accountNum).toBe('333-444');
  expect(settings['settings/companyInfo'].accounts).toBeUndefined();
  expect(settings['settings/paymentGuide'].accountNumber).toBe('333-444');
  // An authenticated admin is intentionally redirected away from the public homepage.
  const customer=await page.context().newPage();
  await fixture(customer,'user');
  await customer.addInitScript(()=>{window.__fixtureSettings={'settings/companyInfo':{bankName:'은행2',accountNum:'333-444',accountHolder:'테스트',accountsManaged:true}};});
  await customer.goto('/index.html',{waitUntil:'domcontentloaded'});
  await expect(customer.locator('#home-bank-account-text')).toHaveText('은행2 333-444 (예금주: 테스트)');
  await customer.close();
});

test('studio admin saves measured paper, design visibility and public defaults',async({page})=>{
  await fixture(page);
  const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO48/orAAVjAr1UswRTAAAAAElFTkSuQmCC','base64');
  await page.route('https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/**',route=>route.fulfill({contentType:'image/png',body:pixel}));
  await page.goto('/admin-print-studio.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#studio-save')).toBeEnabled();
  await page.locator('[data-setting="cover.bleed"]').fill('4');
  await page.locator('[data-setting="cover.adjust"]').fill('0.5');
  await page.locator('#add-paper').click();
  const paper=page.locator('#paper-rows .preset-row');
  await paper.getByRole('textbox',{name:'이름'}).fill('실측 모조 80g');
  await paper.getByRole('spinbutton',{name:'한 장 두께(mm)'}).fill('0.092');
  await page.locator('#add-sheet').click();
  const sheet=page.locator('#sheet-rows .preset-row');
  await sheet.getByRole('textbox',{name:'이름'}).fill('매장 규격');
  await sheet.getByRole('spinbutton',{name:'가로(mm)'}).fill('320');
  await sheet.getByRole('spinbutton',{name:'세로(mm)'}).fill('450');
  await page.locator('#add-design').click();
  const design=page.locator('.admin-design-row');
  await design.getByRole('textbox',{name:'디자인 이름'}).fill('테스트 배경');
  await design.locator('input[type=file]').setInputFiles({name:'cover.png',mimeType:'image/png',buffer:pixel});
  await expect(design.locator('.muted')).toContainText('저장 대기');
  await page.locator('#studio-save').click();
  await expect(page.locator('#admin-studio-status')).toContainText('설정이 저장되었습니다.');
  const settings=await page.evaluate(()=>window.__fixtureSettings);
  const pub=settings['settings/printStudio'];
  expect(pub.cover.bleed).toBe(4);expect(pub.papers[0].caliper).toBe(.092);expect(pub.sheets[0].width).toBe(320);
  expect(pub.templates).toHaveLength(1);expect(pub.templates[0].name).toBe('테스트 배경');
  await design.getByRole('checkbox',{name:'고객 목록에 공개'}).uncheck();
  await page.locator('#studio-save').click();
  await expect.poll(()=>page.evaluate(()=>window.__fixtureSettings['settings/printStudio'].templates.length)).toBe(0);
  expect(await page.evaluate(()=>window.__fixtureSettings['settings/printStudioAdmin'].templates.length)).toBe(1);
  await design.getByRole('button',{name:'디자인 삭제'}).click();
  await page.locator('#studio-save').click();
  await expect.poll(()=>page.evaluate(()=>window.__fixtureChatDeletes||[])).toContain('storage:'+pub.templates[0].path);
  await expect.poll(()=>page.evaluate(()=>window.__fixtureSettings['settings/printStudioAdmin'].templates.length)).toBe(0);
});
test('admin hides ready-made cover designs and customers no longer see them',async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await fixture(page);await page.goto('/admin-print-studio.html',{waitUntil:'domcontentloaded'});await expect(page.locator('#studio-save')).toBeEnabled();
  const cards=page.locator('#manage-list button'),card=key=>page.locator(`#manage-list [data-design="${key}"]`),count=page.locator('#manage-count'),total=await cards.count();
  expect(total).toBeGreaterThan(100);await expect(count).toHaveText(`공개 ${total}종 · 숨김 0종`);await expect(card('mint-panel').locator('svg path').first()).toBeAttached();
  await card('mint-panel').click();await expect(card('mint-panel')).toHaveAttribute('aria-pressed','true');await expect(card('mint-panel')).toContainText('숨김');
  // 분류 하나를 통째로 숨기고, 그중 하나만 되살린다
  await page.locator('#manage-groups button',{hasText:'교회·기관'}).click();const church=await cards.count(),back=await cards.first().getAttribute('data-design');
  await page.locator('#manage-hide-all').click();await expect(count).toHaveText(`공개 ${total-church-1}종 · 숨김 ${church+1}종`);await card(back).click();
  await page.locator('#manage-groups button').first().click();await page.locator('#manage-view').selectOption('hidden');await expect(cards).toHaveCount(church);await expect(page.locator('#admin-studio-status')).toContainText('설정 저장');
  await page.locator('#studio-save').click();await expect(page.locator('#admin-studio-status')).toContainText('설정이 저장되었습니다.');
  const settings=await page.evaluate(()=>window.__fixtureSettings),hidden=settings['settings/printStudio'].hiddenDesigns;
  expect(hidden).toHaveLength(church);expect(hidden).toContain('mint-panel');expect(hidden).not.toContain(back);expect(settings['settings/printStudioAdmin'].hiddenDesigns).toEqual(hidden);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
  // 저장한 설정으로 고객 화면을 열면 숨긴 디자인만 목록에서 빠진다
  await page.addInitScript(value=>{window.__fixtureSettings=value;},settings);await page.goto('/cover-studio.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#design-open')).toContainText(`${total-church}종`);await page.locator('#design-open').click();
  await expect(page.locator('#design-list button')).toHaveCount(total-church);await expect(page.locator('#design-list [data-design="mint-panel"]')).toHaveCount(0);await expect(page.locator(`#design-list [data-design="${back}"]`)).toHaveCount(1);
  expect(errors).toEqual([]);
});
test('a design hidden later still opens in a saved cover, and an empty category disappears',async({page})=>{
  await fixture(page,'user');
  const {DESIGNS,inDesignGroup}=await import('../../assets/js/pages/print-studio/cover-designs.js'),hidden=['mint-panel',...DESIGNS.filter(d=>inDesignGroup(d,'literary')).map(d=>d.key)];
  await page.addInitScript(hiddenDesigns=>{window.__fixtureSettings={'settings/printStudio':{hiddenDesigns}};},hidden);
  await page.goto('/cover-studio.html',{waitUntil:'domcontentloaded'});await expect(page.locator('#design-open')).toBeVisible();
  const cover={version:1,mode:'spread',size:'A4',frontTemplate:'design-mint-panel',backTemplate:'design-mint-panel',spineTemplate:'design-mint-panel',layers:[]};
  await page.locator('#load-project').setInputFiles({name:'cover.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(cover))});
  await expect(page.locator('#cover-svg .art-design')).toHaveCount(3);await expect(page.locator('#design-name')).toHaveText('색 바탕에 흰 판');
  await page.locator('#design-open').click();await expect(page.locator('#design-groups [data-group="church"]')).toHaveCount(1);await expect(page.locator('#design-groups [data-group="literary"]')).toHaveCount(0);
});
test('customer studio receives published paper and layout defaults, not hidden templates',async({page})=>{
  await fixture(page,'user');
  const id='01234567-1234-1234-1234-012345678901',path='public/print-studio/templates/'+id+'.png';
  const url='https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/'+encodeURIComponent(path)+'?alt=media&token=fixture';
  await page.route('https://firebasestorage.googleapis.com/v0/b/worklist-1e83a.firebasestorage.app/o/**',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO48/orAAVjAr1UswRTAAAAAElFTkSuQmCC','base64')}));
  await page.addInitScript(({id,path,url})=>{window.__fixtureSettings={'settings/printStudio':{cover:{bleed:4,adjust:.5},layout:{bleed:5,gapX:6},papers:[{name:'실측 용지',caliper:.092}],sheets:[{name:'매장 규격',width:320,height:450}],hiddenBuiltins:['corner'],templates:[{id:'custom-'+id,path,url,name:'등록 디자인',width:1,height:1}]}};},{id,path,url});
  await page.goto('/cover-studio.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#paper option').filter({hasText:'실측 용지'})).toHaveCount(1);
  await expect(page.locator('#bleed')).toHaveValue('4');
  await page.locator('#paper').selectOption('custom:실측 용지');
  await expect(page.locator('#spine-width')).toHaveText('9.7');
  await expect(page.locator('#template-gallery button')).toHaveText(['바탕색만','등록 디자인']);
  await page.locator('summary').filter({hasText:'앞뒤 다르게'}).click();
  await page.locator('#frontTemplate').selectOption('custom-'+id);
  await expect(page.locator('#cover-svg > image')).toHaveCount(1);
  await page.locator('#template-gallery [data-template="plain"]').click();
  await expect(page.locator('#cover-svg > image')).toHaveCount(0);
  await page.goto('/layout-studio.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#bleed')).toHaveValue('5');
  await expect(page.locator('#margin')).toHaveValue('10');
  await page.locator('#trimPreset').selectOption('210,297');
  await expect(page.locator('#layout-dimensions')).toContainText('210 × 297');
});


test('reception preserves confirmed rows during offline cache and exposes missing-date records', async ({page}) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureQuotes = [
      {id:'older',status:'접수완료',productType:'print',orderName:'기존 주문',guestName:'고객',isGuest:true,guestContact:'01012345678',createdAt:{toDate:()=>new Date('2026-11-01')}},
      {id:'newer',status:'접수완료',productType:'print',orderName:'최근 주문',createdAt:{toDate:()=>new Date('2026-12-01')}},
      {id:'missing-date',status:'접수완료',productType:'print',orderName:'날짜 누락'}
    ];
  });
  await page.goto('/admin.html', {waitUntil:'domcontentloaded'});
  const rows=page.locator('#quote-list-body tr[data-quote-id]');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toHaveAttribute('data-quote-id','newer');
  await expect(rows.last()).toContainText('날짜 미확인');
  await page.evaluate(()=>{window.__savedQuotes=window.__fixtureQuotes;window.__fixtureQuotes=[];window.__fixtureQuotesFromCache=true;window.__fixtureEmitQuotes();});
  await expect(rows).toHaveCount(3);
  await expect(page.locator('#quote-sync-status')).toContainText('서버 연결 확인 중');
  await page.evaluate(()=>{window.__fixtureQuotes=window.__savedQuotes;window.__fixtureQuotesFromCache=false;window.__fixtureEmitQuotes();});
  await expect(page.locator('#quote-sync-status')).toHaveText('실시간 연결');
  await page.locator('#searchInput').fill('010-1234-5678');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-quote-id','older');
  await page.locator('#quote-reset-filter').click();
  await expect(rows).toHaveCount(3);
});


test('admin moves a reception into trash and restores it without deleting attachments or messages', async ({page}) => {
  await fixture(page);
  await page.addInitScript(() => {
    window.__fixtureQuotes = [{id:'restore-order',userId:'customer',isGuest:false,status:'작업중',productType:'print',orderName:'복원 테스트 주문',receiptNo:'Q-RESTORE',finalPrice:12000,createdAt:1764500000000,attachments:[{name:'original.pdf',path:'quotes/restore-order/attachments/original.pdf'}]}];
    window.__fixtureChatMessages = {'quotes/restore-order/messages':[{id:'original-message',sender:'customer',text:'원래 상담'}]};
  });
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  const row=page.locator('#quote-list-body tr[data-quote-id="restore-order"]');
  await expect(row).toBeVisible();
  await row.locator('.delete-quote-btn').click();
  await expect(page.locator('#confirmationModal')).toContainText('휴지통');
  await page.locator('#confirmActionBtn').click();
  await expect(row).toHaveCount(0);
  await expect(page.locator('#quote-trash-count')).toHaveText('1');
  await page.locator('#quote-trash-toggle').click();
  await expect(page.locator('#quote-trash-list')).toContainText('Q-RESTORE');
  await page.locator('[data-restore-quote="restore-order"]').click();
  await page.locator('#confirmActionBtn').click();
  await expect(row).toBeVisible();
  await expect(page.locator('#quote-trash-count')).toHaveText('0');
  const result=await page.evaluate(()=>({order:window.__fixtureQuotes[0],messages:window.__fixtureChatMessages['quotes/restore-order/messages'],deletes:window.__fixtureStorageDeleteAttempts||[],archive:window.__fixtureTrash}));
  expect(result.order.status).toBe('작업중');
  expect(result.order.attachments[0].name).toBe('original.pdf');
  expect(result.messages[0].text).toBe('원래 상담');
  expect(result.deletes).toHaveLength(0);
  expect(Object.keys(result.archive)).toHaveLength(0);
});


test('admin memo icon opens a layer, reopens saved text, edits and deletes', async ({page}) => {
  await fixture(page);
  await page.addInitScript(()=>{window.__fixtureQuotes=[{id:'memo-order',userId:'customer',status:'작업중',productType:'print',orderName:'메모 테스트',receiptNo:'Q-MEMO',createdAt:1764500000000,finalPrice:10000}];});
  await page.goto('/admin.html',{waitUntil:'domcontentloaded'});
  const row=page.locator('tr[data-quote-id="memo-order"]');
  const button=row.locator('.quote-list-memo-btn');
  await expect(button).toBeVisible();
  await expect(button).not.toHaveClass(/has-memo/);
  await expect(row.locator('td').nth(2)).toHaveClass(/reception-memo-cell/);
  await expect(row.locator('td').nth(3)).toHaveClass(/reception-customer-cell/);
  await button.click();
  await expect(page.locator('#list-memo-dialog')).toBeVisible();
  await page.locator('#list-memo-input').fill('표지 코팅 확인');
  await page.locator('#list-memo-save').click();
  await expect(page.locator('#list-memo-items')).toContainText('표지 코팅 확인');
  await page.locator('#list-memo-close').click();
  await expect(button).toHaveClass(/has-memo/);
  await button.click();
  await expect(page.locator('#list-memo-items')).toContainText('표지 코팅 확인');
  await page.locator('#list-memo-items [data-memo-action="edit"]').click();
  await expect(page.locator('#list-memo-input')).toHaveValue('표지 코팅 확인');
  await page.locator('#list-memo-input').fill('금요일 납품');
  await page.locator('#list-memo-save').click();
  await expect(page.locator('#list-memo-items')).toContainText('금요일 납품');
  await page.locator('#list-memo-close').click();
  await button.click();
  await expect(page.locator('#list-memo-items')).toContainText('금요일 납품');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#list-memo-items [data-memo-action="delete"]').click();
  await expect(page.locator('#list-memo-items')).toContainText('등록된 메모가 없습니다.');
  await page.locator('#list-memo-close').click();
  await expect(button).not.toHaveClass(/has-memo/);
  const data=await page.evaluate(()=>({memo:window.__fixturePrivateMemos['memo-order'],quote:window.__fixtureQuotes[0]}));
  expect(data.memo.memos).toHaveLength(0);
  expect(data.quote.adminMemos).toBeUndefined();
});

test('order values and document IDs are rendered as plain text in the admin page', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    const markup = '<b data-probe>값</b>';
    const base = { isGuest:true, userId:'guest', guestName:'손님', guestContact:'01012345678', status:'접수완료', productType:'book', totalPrice:1000, finalPrice:1000 };
    const book = { productType:'book', orderName:markup, quantity:markup, bindingType:markup, coverPaperType:markup, coverPrintType:markup, interleafSheets:'1', interleafColor:markup,
      innerSections:[{ paperSize:markup, innerPaperType:markup, innerPrintType:markup, innerPages:markup }] };
    const breakdown = { cover:{ unitPrice:1, amount:1 }, inners:[{ index:markup, pages:markup, unitPricePerPage:1, amount:1 }], binding:{ unitPrice:1, amount:1 } };
    window.__fixtureQuotes = [
      { id:'markup-order', orderName:'값 확인', formData:JSON.stringify([book]), breakdownData:JSON.stringify([breakdown]) },
      { id:'"><b data-probe>', orderName:'문서번호 확인' },
    ].map((q,i) => ({ ...base, ...q, createdAt:{ toDate:() => new Date(2026,0,i+1) } }));
  });
  await page.goto('/admin.html', { waitUntil:'domcontentloaded' });
  await expect(page.locator('#quote-list-body tr[data-quote-id]')).toHaveCount(2);
  await expect(page.locator('#quote-list-body [data-probe]')).toHaveCount(0);
  await page.locator('#quote-list-body tr[data-quote-id="markup-order"] td').first().click();
  await expect(page.locator('#modalContent')).toContainText('제본');
  await expect(page.locator('#modalContent')).toContainText('<b data-probe>');
  await expect(page.locator('#modalContent [data-probe]')).toHaveCount(0);
});

test('a malformed order does not hide other orders in the admin list', async ({ page }) => {
  await fixture(page);
  await page.addInitScript(() => {
    const base = { isGuest:true, userId:'guest', guestName:'손님', guestContact:'01012345678', status:'접수완료', productType:'print', totalPrice:1000, finalPrice:1000 };
    window.__fixtureQuotes = [
      { id:'normal', orderName:'정상 주문' },
      { id:'broken-contact', orderName:'깨진 연락처', guestContactRaw:{ x:1 } },
      { id:'broken-name', orderName:{ toString:1 }, receiptNo:{ toString:1 }, ordererCompany:5, status:{ x:1 } },
      { id:'broken-items', orderName:'깨진 사양', formData:'[null]', breakdownData:'null', finalPrice:{ x:1 } },
    ].map((q,i) => ({ ...base, ...q, createdAt:{ toDate:() => new Date(2026,0,i+1) } }));
  });
  await page.goto('/admin.html', { waitUntil:'domcontentloaded' });
  await expect(page.locator('#quote-list-body tr[data-quote-id]')).toHaveCount(4);
  await expect(page.locator('#quote-list-body tr[data-quote-id="normal"]')).toContainText('정상 주문');
  await page.locator('#quote-list-body tr[data-quote-id="broken-items"] td').first().click();
  await expect(page.locator('#modal-title')).toContainText('깨진 사양');
});

test('customer tax invoice request saves every form field for a finished order', async ({ page }) => {
  await fixture(page, 'user', false);
  await page.addInitScript(() => {
    localStorage.removeItem('userRole'); sessionStorage.removeItem('userRole');
    window.__fixtureQuotes = [{ id:'finished', userId:'fixture-admin', isGuest:false, orderName:'완료 주문', productType:'print', status:'작업완료', finalPrice:12000, createdAt:{ seconds:1, toDate:() => new Date() } }];
  });
  await page.goto('/mypage.html', { waitUntil:'domcontentloaded' });
  await page.locator('.more-actions-btn[data-id="finished"]:visible').first().click();
  await page.locator('.request-tax-invoice-btn[data-id="finished"]:visible').first().click();
  const values = { bizNum:'123-45-67890', companyName:'테스트상사', ceoName:'홍길동', address:'서울', bizCategory:'도소매', bizType:'인쇄물', email:'tax@example.com' };
  for (const [name, value] of Object.entries(values)) await page.locator('#tax-' + name).fill(value);
  await page.locator('#tax-email').press('Enter');
  await expect.poll(() => page.evaluate(() => (window.__fixtureWrites || []).find(w => w.path === 'quotes/finished')?.data)).toEqual({ taxInvoiceInfo:{ ...values, requestedAt:'fixture-time' } });
});

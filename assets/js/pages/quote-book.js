// ============================================================
// quote-book.js — 책자/제본 견적 페이지 전체 로직
//
// 주요 기능:
//   - 표지/내지/후가공 옵션 선택 → 자동 견적 계산
//   - 이미지 미리보기 (Firebase Storage 업로드 이미지)
//   - 파일 첨부 업로드 (Firebase Storage)
//   - 비회원 접수 (이름+연락처 입력 → Firestore 저장)
//   - 관리자 수정 모드 (adminEdit=1 URL 파라미터)
//   - 폼 데이터 임시 저장/복구 (localStorage)
// ============================================================

import { app, auth, db, storage,
         onAuthStateChanged, signOut, signInAnonymously,
         setPersistence, browserLocalPersistence,
         doc, getDoc, onSnapshot, addDoc, setDoc, updateDoc,
         Timestamp, collection, runTransaction, serverTimestamp,
         ref as storageRef, uploadBytes, getDownloadURL,
} from "../firebase.js";
import { initHeader } from "../header.js";
import { uniqueUploadName } from "./shared/chat-upload-session.js";
import { validateUploadFiles } from "../file-upload-policy.js";
import {hasStudioHandoff,studioAttachmentReady,clearStudioHandoff} from "./print-studio/handoff.js";
import { resolveQuoteSaveDestination } from "./shared/quote-save-redirect.js";
import { readWholeNumber, safeUploadName, confirmSavedGuest, sendOrderFiles } from "./shared/order-submission.js";
import { hasAutomaticEstimatePrice, convertSavedEstimateToOrder, showEstimateCompletedLayer, confirmEstimateIntent } from "./shared/estimate-quick-order.js?v=20261125-estimate-guide";
import { getSaddleSectionMetrics } from "./quote-book/saddle-calculator.js";
import { getPerfectInnerPricingMultiplier, getPerfectBindingMetrics } from "./quote-book/perfect-calculator.js";
import { getWireCoverCost, getWireCoverPrintedSides, getWireCoverPrintImpressions, getWireInnerPricingMultiplier, getWireBindingMetrics, isWireBindingAllowed } from "./quote-book/wire-calculator.js?v=20261021-wire-duplex-cover-v2";
import { findPriceTier, findBindingPriceTier, matchBindingPriceTier, floorToHundred, getLargeSizeMultiplier, getInnerSheetsPerCopy, getBookSizeMultiplier, getBookInnerPrintMetrics } from "./quote-book/calculator-utils.js?v=20261030-a5-impressions";
import { countStapleSheetsPerCopy, canStapleSheets, normalizeStapleSelection, STAPLE_MAX_SHEETS_PER_COPY, STAPLE_POSITIONS } from "./quote-book/staple-utils.js?v=20261030-staple-limit";
import { generateBookReceiptNo } from "./quote-book/quote-id.js";
import { normalizeContactDigits, formatPhoneHyphen, formatContact, pickContactFromUserData, sha256Hex } from "./quote-book/contact-utils.js";
import { getPreviewUrl, inferInnerGroup } from "./quote-book/preview-utils.js";
import { openImagePreview, openPreviewLayer, closeImagePreview } from "./quote-book/preview-ui.js";
import { getBookTempStorageKey, writeBookDraft, readBookDraft, hasBookDraft, clearBookDraft, readLastQuoteCache, writeLastQuoteCache, clearLastQuoteCache } from "./quote-book/quote-storage.js";
import { serializeQuoteItems } from "./quote-book/quote-form-data.js?v=20261125-remove-cover-extras";
import { buildQuoteRequestData, buildQuoteUpdatePayload } from "./quote-book/quote-request-data.js";
import { isAdminEditSearch, parseQuoteReloadPayload } from "./quote-book/page-state.js";
import { readGuestSubmitSession, readGuestMenuSession, getGuestMyPageLookupKey, restoreGuestSessionFromReload, persistGuestSessionAfterSubmit } from "./quote-book/guest-session.js";
import { acquireBookSubmitLock, releaseBookSubmitLock } from "./quote-book/submit-lock.js";
import { renderQuoteItemTemplate, renderInnerSectionTemplate } from "./quote-book/quote-item-template.js?v=20261225-owncover";
import { syncNoBindingCoverState } from "./quote-book/no-binding-cover.js?v=20261125-remove-cover-extras";
import { mountPdfAuto } from "./quote-book/pdf-auto.js";
import { mountCoverMaker } from "./quote-book/cover-maker.js";
import "../session.js?v=20261102-wire-cover-paper";

// 페이지 로드 시 공통 헤더 렌더링
document.addEventListener("DOMContentLoaded", () => initHeader("book"));

// 인라인 스크립트에서도 auth 접근 가능하도록 전역 등록
try { window.auth = auth; } catch(e) {}
        
        try { window.signOut = signOut; } catch(e) {}
        try { window.signInAnonymously = signInAnonymously; } catch(e) {}
        try { window.onAuthStateChanged = onAuthStateChanged; } catch(e) {}
        try { window.__currentUser = auth.currentUser || null; } catch(e) {}
        try { window.currentUser = auth.currentUser || null; } catch(e) {}
        try { window.__AUTH_READY = false; } catch(e) {}

        // ✅ keep header/login button in sync across page transitions
        onAuthStateChanged(auth, (u) => {
            try { window.__currentUser = u || null; } catch(e) {}
            try { window.currentUser = u || null; } catch(e) {}
            try { window.__AUTH_READY = true; } catch(e) {}
            try { window.updateAuthLabels && window.updateAuthLabels(); } catch(e) {}
        });

        // (patched) 로그인 유지 설정은 login.html에서 처리합니다. 여기서는 강제하지 않습니다.
        // SAFE_GUEST_INIT: wait for Firebase Auth to restore session first.
        // If still no user, then (and only then) sign in anonymously for guest features.
        const __initialUser = await new Promise((resolve) => {
            const unsub = onAuthStateChanged(auth, (u) => { try { unsub(); } catch(e) {} try { window.__currentUser = u || null; } catch(e) {} resolve(u || null); });
        });
if (!__initialUser) {
            // (patched) 자동 익명 로그인 비활성화: 회원 세션이 사라지는 문제 방지
            // 비회원 기능이 필요하면 비회원 조회/접수 흐름에서 명시적으로 signInAnonymously를 호출하세요.
        }
// 접수번호 생성은 quote-id.js에서 관리합니다.
const generateReceiptNo = generateBookReceiptNo;
// =========================
	    // 공통: 관리자 라우팅 + 강제 로그아웃
	    // =========================
	    async function getUserRole(user) {
	        if (!user || !user.uid) return null;
	        const cached = sessionStorage.getItem('userRole');
	        if (cached) return cached;
	        try {
	            const snap = await getDoc(doc(db, 'users', user.uid));
	            const role = snap.exists() ? (snap.data().role || 'user') : 'user';
	            sessionStorage.setItem('userRole', role);
	            return role;
	        } catch (e) {
	            console.warn('role check failed:', e);
	            return null;
	        }
	    }

	    async function redirectIfAdmin(user) {
	        const role = await getUserRole(user);
	        if (role === 'admin' && !location.pathname.endsWith('admin.html')) {
              const params = new URLSearchParams(location.search);
              const allowAdminEdit = params.get('adminEdit') === '1';
              if (allowAdminEdit) { return false; }

	            location.replace('admin.html');
	            return true;
	        }
	        return false;
	    }

	    window.hardLogout = async function(redirectUrl = 'index.html') {
  // Clear UI/session state
  try { sessionStorage.clear(); } catch (e) {}
  try {
    // Role / user
    localStorage.removeItem('userRole');
    sessionStorage.removeItem('userRole');
    localStorage.removeItem('userName');
    sessionStorage.removeItem('userName');

    // Quote draft / routing
    localStorage.removeItem('quoteToReload');
    localStorage.removeItem('quoteDraft');
    localStorage.removeItem('lastQuoteDraft');
    localStorage.removeItem('postLoginRedirect');

    // Guest lookup keys
    localStorage.removeItem('guestLookupKey');
    localStorage.removeItem('guestLookupKeyLegacy');
    localStorage.removeItem('guestName');
    localStorage.removeItem('guestContact');
    localStorage.removeItem('guestContactRaw');
    localStorage.removeItem('guestContactHyphen');
    localStorage.removeItem('guestPwLast4');
  } catch (e) {}

  // Optional: clear last quote cache keys when present
  try {
    if (typeof __LAST_QUOTE_CACHE_KEY_BOOK !== 'undefined') {
      try { sessionStorage.removeItem(__LAST_QUOTE_CACHE_KEY_BOOK); } catch (e) {}
      try { localStorage.removeItem(__LAST_QUOTE_CACHE_KEY_BOOK); } catch (e) {}
    }
    if (typeof __LAST_QUOTE_CACHE_KEY_PRINT !== 'undefined') {
      try { sessionStorage.removeItem(__LAST_QUOTE_CACHE_KEY_PRINT); } catch (e) {}
      try { localStorage.removeItem(__LAST_QUOTE_CACHE_KEY_PRINT); } catch (e) {}
    }
  } catch (e) {}

  // Optional: unsubscribe snapshot listeners if present (mypage 등)
  try { if (typeof unsubscribeQuotesSnapshot === 'function') unsubscribeQuotesSnapshot(); } catch (e) {}
  try { if (typeof unsubscribeQuotesSnapshot !== 'undefined') unsubscribeQuotesSnapshot = null; } catch (e) {}

  // Admin safety: 관리자에서 로그아웃한 직후 메인에서 1회 익명로그인 억제
  try {
    const p = (location && location.pathname ? location.pathname : '').toLowerCase();
    if (p.endsWith('/admin.html') || p.endsWith('admin.html')) {
      sessionStorage.setItem('suppressAnonOnce', '1');
    }
  } catch (e) {}

  // Firebase sign out (module auth or window.auth)
  try {
    if (typeof auth !== 'undefined' && auth && typeof signOut === 'function') {
      await signOut(auth);
    } else if (window.auth && typeof window.auth.signOut === 'function') {
      await window.auth.signOut();
    }
  } catch (e) {
    console.warn('signOut failed:', e);
  }

  location.replace(redirectUrl || 'index.html');
}

    // ✅ 로그인/새로고침 시 견적 계산값 유지(회원 로그인 후 '견적정보가 계산되지 않았습니다' 방지)
    const __LAST_QUOTE_CACHE_KEY_BOOK = 'lastCalculatedQuote_book_v1';
    let lastCalculatedQuote = readLastQuoteCache(__LAST_QUOTE_CACHE_KEY_BOOK);
    const BLOCKED_INNER_PAPER_KEYS = new Set(['snow200','snow250','arte190']);
let unitPriceConfig = {};
    let imagePreviewsCache = { coverPaper: {}, innerPaper: {}, binding: {} };
    let __lastPreviewRequest = null; // 마지막 미리보기 요청(초기 로딩/실시간 갱신 시 재렌더용)


    let currentUser = null;
    let unsubscribeImagePreviews = null;


        // 게스트(비회원) 접수 저장 시에만 익명 로그인 생성 (페이지 로드 시 자동 실행 금지)
        async function ensureGuestAuth() {
            const existing = auth.currentUser;
            if (existing) return existing;
            try {
                const cred = await signInAnonymously(auth);
                return cred.user;
            } catch (e) {
                console.warn('[quote-book] anonymous sign-in failed:', e);
                throw e;
            }
        }

    // 마이페이지에서 "견적보기/수정"으로 들어오면 수정 모드로 동작
    // DIFF_SUMMARY_BOOK_V6
function makeDiffSummaryBook(oldDoc, newPayload){
  // 간단 알림만 남기기(마이페이지 메시지 과도한 상세 방지)
  return '견적이 수정되었습니다.';
}
// /DIFF_SUMMARY_BOOK_V6

const editState = { enabled: false, quoteId: null, adminEdit: isAdminEditSearch(location.search || '') };
    let pendingRequestType = localStorage.getItem('pendingRequestTypeBook') === 'estimate' ? 'estimate' : 'order';
    // 관리자 수정 모드에서는 버튼 문구를 '관리자 수정'으로 표시
    try { if (editState.adminEdit) { document.getElementById('submitQuoteBtn')?.querySelector('.btn-text') && (document.getElementById('submitQuoteBtn').querySelector('.btn-text').textContent = '관리자 수정'); } } catch(e) {}

    let quoteItemCounter = 0;
    let manualPriceReasons = [];
    let orderSaved = false;
    const TEMP_STORAGE_KEY_PREFIX = 'multiQuoteFormData_';

    const DOMElements = {
        loadingOverlay: document.getElementById('loading-overlay'),
        mainContent: document.getElementById('main-content'),
        form: document.getElementById('quoteForm'),
        priceBreakdownEl: document.getElementById('priceBreakdown'),
        submitQuoteBtn: document.getElementById('submitQuoteBtn'),
        quoteOnlyBtn: document.getElementById('quoteOnlyBtn'),
        resetFormBtn: document.getElementById('resetFormBtn'),
        welcomeMessage: document.getElementById('welcome-message'),
        quoteItemsContainer: document.getElementById('quote-items-container'),
        addQuoteItemBtn: document.getElementById('add-quote-item-btn'),
        confirmationModal: document.getElementById('confirmationModal'),
        confirmationTitle: document.getElementById('confirmationTitle'),
        confirmationMessage: document.getElementById('confirmationMessage'),
        confirmCancelBtn: document.getElementById('confirmCancelBtn'),
        confirmActionBtn: document.getElementById('confirmActionBtn'),
        signupModal: document.getElementById('signupModal'),
        closeSignupModalBtn: document.getElementById('closeSignupModalBtn'),
        signupForm: document.getElementById('signup-form'),
        attachmentsInput: document.getElementById('quote-attachments'),
        attachmentsList: document.getElementById('attachments-list'),
        tabGuestBtn: document.getElementById('tab-guest'),
        tabMemberBtn: document.getElementById('tab-member'),
        guestTab: document.getElementById('guest-tab-content'),
        memberTab: document.getElementById('member-tab-content'),
        memberStatusText: document.getElementById('member-status-text'),
        memberGoLoginBtn: document.getElementById('member-go-login-btn'),
        memberSubmitBtn: document.getElementById('member-submit-btn'),
    };

    function setSubmissionIntent(requestType) {
        pendingRequestType = requestType === 'estimate' ? 'estimate' : 'order';
        try { localStorage.setItem('pendingRequestTypeBook', pendingRequestType); } catch (e) {}
        const modalTitle = DOMElements.signupModal?.querySelector('h2');
        const guestButtonText = DOMElements.signupForm?.querySelector('.btn-text');
        const memberButtonText = DOMElements.memberSubmitBtn?.querySelector('.btn-text');
        if (modalTitle) modalTitle.innerHTML = pendingRequestType === 'estimate'
            ? '<i class="fas fa-file-invoice-dollar text-base mr-2"></i>견적 요청자 정보 입력'
            : '<i class="fas fa-user-circle text-base mr-2"></i>주문자 정보 입력';
        if (guestButtonText) guestButtonText.textContent = pendingRequestType === 'estimate' ? '견적만 확인' : '내용 확인 후 주문 접수';
        if (memberButtonText) memberButtonText.textContent = pendingRequestType === 'estimate' ? '회원으로 견적만 확인' : '회원으로 주문 접수';
    }
    
    function getTempStorageKey() {
        return getBookTempStorageKey(currentUser, TEMP_STORAGE_KEY_PREFIX);
    }
    
    function closeSignupModal() {
        DOMElements.signupModal.classList.add('hidden');
    }

    function showToast(message, type = 'info', duration = 3000) {
        const toastContainer = document.getElementById('toast-container');
        const toast = document.createElement('div');
        // Colors updated for new theme
        const icons = { success: 'fa-check-circle', error: 'fa-circle-exclamation', info: 'fa-info-circle', restore: 'fa-history' };
        const colors = { success: 'bg-green-600', error: 'bg-red-500', info: 'bg-slate-800', restore: 'bg-brand-600' };
        
        toast.className = `flex items-center p-4 rounded-lg text-white shadow-xl transform translate-x-full transition-all duration-300 ${colors[type] || 'bg-slate-800'}`;
        toast.innerHTML = `<i class="fas ${icons[type]} mr-3 text-lg"></i><span class="font-medium text-sm">${sanitizeHTML(message)}</span>`;
        
        if (type === 'restore') {
            const btnContainer = document.createElement('div');
            btnContainer.className = 'ml-4 flex gap-2 pl-4 border-l border-white/20';
            const yesBtn = document.createElement('button');
            yesBtn.className = 'font-bold text-xs bg-white/20 px-2 py-1 rounded hover:bg-white/30 transition';
            yesBtn.textContent = '불러오기';
            yesBtn.onclick = () => { restoreFormData(); toast.remove(); };
            const noBtn = document.createElement('button');
            noBtn.className = 'text-xs px-2 py-1 rounded hover:bg-white/10 transition';
            noBtn.textContent = '닫기';
            noBtn.onclick = () => { localStorage.removeItem(getTempStorageKey()); toast.remove(); };
            btnContainer.append(yesBtn, noBtn);
            toast.appendChild(btnContainer);
        }

        toastContainer.appendChild(toast);
        requestAnimationFrame(() => toast.classList.remove('translate-x-full'));
        
        if (type !== 'restore') {
            setTimeout(() => {
                toast.classList.add('translate-x-full', 'opacity-0');
                setTimeout(() => toast.remove(), 300);
            }, duration);
        }
    }

    function showConfirmation(title, message) {
        return new Promise((resolve) => {
            DOMElements.confirmationTitle.textContent = title;
            DOMElements.confirmationMessage.textContent = message;
            DOMElements.confirmationModal.classList.remove('hidden');
            const cleanupAndHide = (result) => {
                DOMElements.confirmationModal.classList.add('hidden');
                DOMElements.confirmActionBtn.removeEventListener('click', onConfirm);
                DOMElements.confirmCancelBtn.removeEventListener('click', onCancel);
                resolve(result);
            };
            const onConfirm = () => cleanupAndHide(true);
            const onCancel = () => cleanupAndHide(false);
            DOMElements.confirmActionBtn.addEventListener('click', onConfirm);
            DOMElements.confirmCancelBtn.addEventListener('click', onCancel);
        });
    }
    
    
    // 기본(하위호환) 목록 - Firestore settings/imagePreviews._meta.items 가 있으면 자동으로 대체됩니다.
    let baseInnerPapers = [ { value: 'mimoon80', text: '미색모조 80g' }, { value: 'mimoon100', text: '미색모조 100g' }, { value: 'baek80', text: '백색모조 80g' }, { value: 'baek100', text: '백색모조 100g' }, ];
    let premiumInnerPapers = [ { value: 'snow120', text: '스노우지 120g' }, { value: 'snow150', text: '스노우지 150g' }, ];
    let coverPaperOptions = [ { value: 'none', text: '표지없음' }, { value: 'snow200', text: '스노우지 (200g)' }, { value: 'snow250', text: '스노우지 (250g)' }, { value: 'arte190', text: '아르떼 (190g)' } ];



    function applyPaperMetaFromImagePreviews() {
        const metaItems = imagePreviewsCache?._meta?.items || {};
        const cover = Array.isArray(metaItems.coverPaper) ? metaItems.coverPaper : [];
        const inner = Array.isArray(metaItems.innerPaper) ? metaItems.innerPaper : [];

        // meta 라벨 맵(견적서/관리자/리스트 표시 통일)
        const coverMap = {};
        const innerMap = {};
        cover.forEach(it => { if (it && it.key) coverMap[it.key] = it.text || it.label || it.key; });
        inner.forEach(it => { if (it && it.key) innerMap[it.key] = it.text || it.label || it.key; });
        window.__paperMetaMaps = { coverPaper: coverMap, innerPaper: innerMap };

        // cover 옵션 생성
        if (cover.length) {
            const uniq = new Set();
            const list = [];
            cover.forEach(it => {
                if (!it || !it.key) return;
                if (uniq.has(it.key)) return;
                uniq.add(it.key);
                list.push({ value: it.key, text: coverMap[it.key] || it.key });
            });
            coverPaperOptions = list;
        }

        // inner 옵션 생성 (group: general/premium)
        if (inner.length) {
            const g = [];
            const p = [];
            const seen = new Set();
            inner.forEach(it => {
                if (!it || !it.key) return;
                if (seen.has(it.key)) return;
                seen.add(it.key);
                const group = (it.group || inferInnerGroup(it.key));
                const row = { value: it.key, text: innerMap[it.key] || it.key };
                (group === 'premium' ? p : g).push(row);
            });
            // 최소 1개라도 유지
            if (g.length) baseInnerPapers = g;
            if (p.length) premiumInnerPapers = p;
        }
    }

    async function loadUnitPriceConfig() {
        const loadingText = DOMElements.loadingOverlay.querySelector('p');
        if(loadingText) loadingText.textContent = '견적 설정 정보를 불러오는 중입니다...';
        try {
            const docRef = doc(db, "settings", "unitPriceConfig");
            const docSnap = await getDoc(docRef);
            if (docSnap.exists()) {
                unitPriceConfig = docSnap.data();
            } else {
                showToast("단가 정보가 설정되지 않았습니다. 관리자에게 문의하세요.", "error");
                unitPriceConfig = {};
            }
        } catch(e) {
            console.error("Failed to load price config:", e);
            showToast("단가 정보를 불러오는 데 실패했습니다.", "error");
        } 
    }
    
    async function loadImagePreviews() {
        try {
            // 기존 1회 로드(getDoc)에서 실시간 구독(onSnapshot)으로 변경
            if (unsubscribeImagePreviews) { try { unsubscribeImagePreviews(); } catch(_) {} }
            const docRef = doc(db, "settings", "imagePreviews");
            unsubscribeImagePreviews = onSnapshot(docRef, (docSnap) => {
                if (docSnap.exists()) {
                    const data = docSnap.data() || {};
                    // 모든 카테고리를 캐시에 보관 (추후 타입 추가 대비)
                    Object.keys(data).forEach(k => {
                        if (data[k] && typeof data[k] === 'object') imagePreviewsCache[k] = data[k];
                    });

                    // 하위 호환: 기존 paper 필드만 있던 경우 cover/inner 둘 다 paper를 사용
                    const paperFallback = data.paper || {};
                    imagePreviewsCache.coverPaper = data.coverPaper || paperFallback;
                    imagePreviewsCache.innerPaper = data.innerPaper || paperFallback;
                    imagePreviewsCache.binding = data.binding || {};
                    imagePreviewsCache._meta = data._meta || imagePreviewsCache._meta || {};
                    applyPaperMetaFromImagePreviews();
                    try { applyImagePreviewsToUI(); } catch (e) {}
                    // ✅ 미리보기 모달이 열린 상태에서 캐시가 늦게 채워지는 경우(표지 초기 썸네일 0개) 자동 재렌더
                    maybeRefreshOpenPreviewModal();
                }
            }, (e) => {
                console.error('이미지 미리보기 실시간 구독 실패:', e);
            });
        } catch (e) {
            console.error('이미지 미리보기 로딩 실패:', e);
        }
    }



    function openCategoryPreview({ categoryKey, specKey, selectedKey, titlePrefix = '' } = {}) {
        __lastPreviewRequest = { categoryKey, specKey, selectedKey, titlePrefix };
        const category = (imagePreviewsCache && imagePreviewsCache[categoryKey]) ? (imagePreviewsCache[categoryKey] || {}) : {};

        // 카테고리별 노출/정렬 정책
        const EXCLUDE_KEYS_BY_CATEGORY = {
            // ✅ 표지 미리보기: 불필요한 슬롯 숨김
            coverPaper: new Set(['snow150', 'snow120', 'baek80']),
            // ✅ 내지 미리보기/옵션에서 제외(삭제된 용지)
            innerPaper: new Set(['snow200','snow250','arte190']),
        };

        const labelFor = (k) => {
            // 1) 스펙 맵(기존) 우선
            if (specKey) {
                try {
                    const label = getSpecText(specKey, k);
                    if (label) return label;
                } catch (e) {}
            }
            // 2) 관리자에서 추가한 커스텀 라벨(_meta.items) fallback
            try {
                const metaList = imagePreviewsCache?._meta?.items?.[categoryKey];
                if (Array.isArray(metaList)) {
                    const found = metaList.find(x => x && x.key === k);
                    if (found && found.text) return found.text;
                }
            } catch (e) {}
            return k;
        };

const hasImage = (k) => {
            let u = getPreviewUrl(category?.[k]);            return !!u;
        };

        // ✅ 정렬된 키 목록 만들기
        let orderedKeys = [];

        if (categoryKey === 'innerPaper') {
            // "일반 내지"부터 정렬: 고정 4종 → 일반(추가) → 고급
            const FIXED_BASE_KEYS = ['mimoon80','mimoon100','baek80','baek100'];
            const fixedSet = new Set(FIXED_BASE_KEYS);

            const extraGeneralKeys = (baseInnerPapers || [])
                .map(x => x?.value).filter(Boolean)
                .filter(v => !fixedSet.has(v));

            const premiumKeys = (premiumInnerPapers || []).map(x => x?.value).filter(Boolean);

            orderedKeys = [...FIXED_BASE_KEYS, ...extraGeneralKeys, ...premiumKeys];
        } else if (categoryKey === 'coverPaper') {
            // coverPaperOptions 순서 우선 + 제외 키 제거
            const optKeys = (coverPaperOptions || []).map(x => x?.value).filter(Boolean);
            const dbKeys = Object.keys(category || {});
            orderedKeys = [...optKeys, ...dbKeys];
        } else if (categoryKey === 'binding') {
            // UI와 동일한 순서로
            orderedKeys = ['none', 'perfect', 'wire', 'saddle'];
        } else {
            // 기본: 현재 객체 key 순서
            orderedKeys = Object.keys(category || {});
        }

        // 중복 제거 + 존재하는 이미지/키만
        const excludeSet = EXCLUDE_KEYS_BY_CATEGORY?.[categoryKey] || new Set();
        const seen = new Set();
        const keys = orderedKeys.filter(k => {
            if (!k) return false;
            if (seen.has(k)) return false;
            seen.add(k);
            if (excludeSet.has(k)) return false;
            return hasImage(k);
        });

        const items = keys.map(k => {
            const raw = category?.[k];
            let url = getPreviewUrl(raw);            return { key: k, label: labelFor(k), url };
        });

        const selectedUrl = selectedKey ? getPreviewUrl(category[selectedKey]) : '';
        const icon = (titlePrefix === '표지') ? '📘' : (titlePrefix === '내지') ? '📄' : (titlePrefix === '제본') ? '📎' : '🖼️';
        const selectedLabel = selectedKey ? labelFor(selectedKey) : '';
        const title = titlePrefix
            ? `${icon} ${titlePrefix} 미리보기${selectedLabel ? ` · ${selectedLabel}` : ''}`
            : (selectedLabel || '🖼️ 미리보기');

        openPreviewLayer({
            title,
            selectedUrl,
            items,
            emptyText: '등록된 이미지가 없습니다.',
            categoryKey,
            categoryLabel: titlePrefix || null
        });
    }





    



        async function resolveMemberContact(uid){
            if(!uid) return '';
            try{
                const snap = await getDoc(doc(db,'users', uid));
                if(snap.exists()) return pickContactFromUserData(snap.data()) || '';
                return '';
            }catch(e){
                console.warn('resolveMemberContact failed:', e);
                return '';
            }
        }


window.sha256 = sha256Hex;

    
    function maybeRefreshOpenPreviewModal() {
        try {
            const modal = document.getElementById('image-preview-modal');
            if (!modal) return;
            const isOpen = !modal.classList.contains('hidden');
            if (!isOpen) return;
            if (!__lastPreviewRequest || !__lastPreviewRequest.categoryKey) return;

            const cat = imagePreviewsCache?.[__lastPreviewRequest.categoryKey] || {};
            // 카테고리에 실제 이미지가 하나라도 생겼으면 재렌더
            const hasAny = Object.keys(cat).some(k => !!getPreviewUrl(cat[k]));
            if (!hasAny) return;

            const thumbs = document.getElementById('image-preview-thumbs');
            const count = document.getElementById('image-preview-count');
            const currentCount = count?.textContent ? parseInt((count.textContent.match(/\d+/)||['0'])[0],10) : 0;
            const emptyNow = !thumbs || thumbs.children.length === 0 || currentCount === 0;

            // 초기 빈 렌더(0개) 상태면 즉시 재렌더
            if (emptyNow) {
                openCategoryPreview(__lastPreviewRequest);
            }
        } catch (e) {
            // no-op
        }
    }

function applyImagePreviewsToUI(root=document) {
        root.querySelectorAll('.binding-preview-thumb[data-binding-key]').forEach(img => {
            const key = img.getAttribute('data-binding-key');
            const url = getPreviewUrl(imagePreviewsCache.binding?.[key]);
            if (url) {
                img.src = url; img.classList.add('cursor-pointer'); img.title = '클릭하여 크게 보기';
            } else {
                img.src = 'data:image/svg+xml;charset=UTF-8,%3csvg width="120" height="120" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" preserveAspectRatio="none"%3e%3crect width="100%25" height="100%25" fill="%23f1f5f9"/%3e%3ctext x="50%25" y="50%25" fill="%2394a3b8" dy=".3em" font-size="12" text-anchor="middle"%3eNo Image%3c/text%3e%3c/svg%3e';
                img.classList.remove('cursor-pointer');
            }
        });
    }

    function updateInnerPaperOptions(selectElement) {
        const currentInnerValue = selectElement.value;
        selectElement.innerHTML = '';

        // 1) 고정 기본 내지 4종(절대 삭제되지 않음)
        const FIXED_BASE = [
            { value: 'mimoon80',  text: '미색모조 80g' },
            { value: 'mimoon100', text: '미색모조 100g' },
            { value: 'baek80',    text: '백색모조 80g' },
            { value: 'baek100',   text: '백색모조 100g' },
        ];

        const createOptGroup = (label, papers) => {
            const group = document.createElement('optgroup');
            group.label = label;
            (papers || []).forEach(opt => {
                if (!opt || !opt.value) return;
                const option = document.createElement('option');
                option.value = opt.value;
                option.textContent = opt.text || opt.value;
                group.appendChild(option);
            });
            return group;
        };

        // 기본 내지(4종)는 항상 최상단
        selectElement.appendChild(createOptGroup('일반 내지 (기본)', FIXED_BASE));

        // 2) meta/확장으로 들어온 일반 내지(추가) - 기본 4종과 중복 제거
        const fixedSet = new Set(FIXED_BASE.map(p => p.value));
        const extraGeneral = (baseInnerPapers || []).filter(p => p && p.value && !fixedSet.has(p.value));
        if (extraGeneral.length) {
            selectElement.appendChild(createOptGroup('일반 용지 (추가)', extraGeneral));
        }

        // 3) 고급 내지
        if ((premiumInnerPapers || []).length) {
            selectElement.appendChild(createOptGroup('고급 용지', premiumInnerPapers));
        }

        // 값 유지/기본값
        const fallback = 'mimoon80';
        selectElement.value = Array.from(selectElement.options).some(opt => opt.value === currentInnerValue) ? currentInnerValue : fallback;
    }

    function updateCoverPaperOptions(selectElement) {
        const current = selectElement.value;
        selectElement.innerHTML = '';
        (coverPaperOptions || []).forEach(opt => {
            const option = document.createElement('option');
            option.value = opt.value;
            option.textContent = opt.text;
            selectElement.appendChild(option);
        });
        // 기존 값 유지, 없으면 기본값
        const has = Array.from(selectElement.options).some(o => o.value === current);
        selectElement.value = has ? current : (coverPaperOptions?.[0]?.value || 'none');
    }

    function updateBindingOptions(itemEl) {
        let totalInnerPages = 0;
        itemEl.querySelectorAll('.inner-section').forEach(section => { totalInnerPages += parseInt(section.querySelector('.innerPages').value) || 0; });
        const bindingOptions = itemEl.querySelector('.binding-options');
        const saddleOption = bindingOptions.querySelector('[data-value="saddle"]');
        const wireOption = bindingOptions.querySelector('[data-value="wire"]');
        if (saddleOption) saddleOption.classList.toggle('disabled', totalInnerPages > 40);
        if (wireOption) wireOption.classList.toggle('disabled', !isWireBindingAllowed(totalInnerPages));
        const selectedOption = bindingOptions.querySelector('.selected');
        if (selectedOption && selectedOption.classList.contains('disabled')) {
            selectedOption.classList.remove('selected');
            // 선택 불가능한 제본을 자동으로 "제본 안함"으로 오인하지 않도록 해제합니다.
            itemEl.querySelector('.bindingType').value = '';
            showToast('페이지 수 제한으로 선택한 제본을 해제했습니다. 제본방식을 다시 선택해 주세요.', 'info');
        }
    }

    function refreshStapleAvailability(itemEl) {
        const bindingType = itemEl.querySelector('.bindingType')?.value || '';
        const wrapper = itemEl.querySelector('.staple-section');
        const checkbox = itemEl.querySelector('.stapleEnabled');
        const positionField = itemEl.querySelector('.staplePosition');
        const positionSection = itemEl.querySelector('.staple-position-section');
        if (!wrapper || !checkbox || !positionField) return;

        const interleafContainer = itemEl.querySelector('.interleaf-section');
        const interleafSheets = interleafContainer?.classList.contains('hidden')
            ? 0 : (parseInt(itemEl.querySelector('.interleafSheets')?.value, 10) || 0);
        const includeInterleaf = !!itemEl.querySelector('.includeInterleaf')?.checked;
        const sections = Array.from(itemEl.querySelectorAll('.inner-section')).map(section => ({
            pages: section.querySelector('.innerPages')?.value,
            printType: section.querySelector('.innerPrintType')?.value,
        }));
        const physicalSheets = countStapleSheetsPerCopy(sections, interleafSheets, includeInterleaf);
        const allowed = canStapleSheets(physicalSheets);
        const isUnbound = bindingType === 'none';
        const previouslyChecked = checkbox.checked;
        const selected = normalizeStapleSelection({
            bindingType,
            enabled: previouslyChecked,
            position: positionField.value,
            sheets: physicalSheets,
        });

        wrapper.classList.toggle('hidden', !isUnbound);
        checkbox.disabled = !isUnbound || !allowed;
        checkbox.checked = selected.enabled;
        if (!selected.enabled) positionField.value = '';
        positionSection?.classList.toggle('hidden', !selected.enabled);
        itemEl.querySelectorAll('.staple-position-options .option-card').forEach(card => {
            card.classList.toggle('selected', selected.enabled && card.dataset.value === positionField.value);
        });

        const countLabel = itemEl.querySelector('.staple-sheet-count');
        if (countLabel) countLabel.textContent = `1부당 ${physicalSheets.toLocaleString()}장 · ${allowed ? '스테플 가능' : '스테플 불가'}`;
        const warning = itemEl.querySelector('.staple-limit-warning');
        warning?.classList.toggle('hidden', !isUnbound || allowed);
        if (previouslyChecked && !selected.enabled && isUnbound && !allowed) {
            showToast(`1부당 ${physicalSheets}장으로 ${STAPLE_MAX_SHEETS_PER_COPY}장 초과하여 스테플이 자동 해제되었습니다.`, 'info');
        }
    }

    function createNewQuoteItem(data = {}) {
        quoteItemCounter++;
        const newItem = document.createElement('div');
        newItem.className = 'quote-item animate-fade-in';
        newItem.dataset.itemId = quoteItemCounter;
        newItem.innerHTML = renderQuoteItemTemplate({ quoteItemCounter });

        DOMElements.quoteItemsContainer.appendChild(newItem);
        try { applyImagePreviewsToUI(newItem); } catch(e) {}

        // 표지 용지 옵션은 Firestore 메타(추가 항목)까지 반영
        const coverSelect = newItem.querySelector('.coverPaperType');
        if (coverSelect) updateCoverPaperOptions(coverSelect);

        if (data && Object.keys(data).length > 0) {
            newItem.querySelector('.orderName').value = data.orderName || '';
            newItem.querySelector('.coverPaperType').value = data.coverPaperType || 'none';
            newItem.querySelector('.coverPrintType').value = data.coverPrintType || 'none';
            // 새 주문서의 앞/뒤 표지별 단면·양면 설정을 임시저장/견적수정 시 복구합니다.
            // 옛 주문서는 별도 설정이 없으므로 기존 coverPrintType으로 추정합니다.
            if (data.wireCoverFront !== undefined && data.wireCoverBack !== undefined) {
                newItem.dataset.wireCoverSettings = '1';
                newItem.dataset.wireCoverFront = (data.wireCoverFront === true || data.wireCoverFront === '1') ? '1' : '0';
                newItem.dataset.wireCoverBack = (data.wireCoverBack === true || data.wireCoverBack === '1') ? '1' : '0';
                newItem.dataset.wireCoverFrontMode = data.wireCoverFrontMode === 'duplex' ? 'duplex' : 'simplex';
                newItem.dataset.wireCoverBackMode = data.wireCoverBackMode === 'duplex' ? 'duplex' : 'simplex';
            }
            // Only existing orders retain old options; new quotes and restored drafts cannot select them.
            if (editState.enabled) {
                newItem.dataset.legacyCoverDesign = data.coverDesign === true ? '1' : '0';
                newItem.dataset.legacyCoverOshi = data.coverOshi === true ? '1' : '0';
            }
            // 옛 견적서에는 제본안함('none')이 이미 기록되어 있으므로 유지합니다.
            // 새 견적서에는 아무 방식도 기본 선택하지 않습니다.
            const bindingValue = data.bindingType ?? '';
            newItem.querySelector('.bindingType').value = bindingValue;
            newItem.querySelectorAll('.binding-options .option-card').forEach(card => {
                card.classList.toggle('selected', card.dataset.value === bindingValue);
            });
            const bindingDirectionValue = data.bindingDirection || 'portrait-left';
            newItem.querySelector('.bindingDirection').value = bindingDirectionValue;
            newItem.querySelectorAll('.binding-direction-options .option-card').forEach(card => {
                card.classList.toggle('selected', card.dataset.value === bindingDirectionValue);
            });
            newItem.querySelector('.binding-direction-section')?.classList.toggle('hidden', bindingValue === 'none' || !bindingValue);
            newItem.querySelector('.stapleEnabled').checked = bindingValue === 'none' && data.stapleEnabled === true;
            newItem.querySelector('.staplePosition').value = STAPLE_POSITIONS[data.staplePosition] ? data.staplePosition : '';
            newItem.querySelector('.quantity').value = data.quantity || '1';
            newItem.querySelector('.remarks').value = data.remarks || '';
            if (data.interleafSheets > 0) {
                const interleafSection = newItem.querySelector('.interleaf-section');
                interleafSection.classList.remove('hidden');
                interleafSection.querySelector('.interleafColor').value = data.interleafColor || 'sky';
                interleafSection.querySelector('.interleafSheets').value = data.interleafSheets || '0';
                interleafSection.querySelector('.includeInterleaf').checked = data.includeInterleaf || false;
            }
            const innerContainer = newItem.querySelector('.inner-sections-container');
            innerContainer.innerHTML = ''; 
            if (data.innerSections && data.innerSections.length > 0) {
                data.innerSections.forEach(isData => addInnerSection(innerContainer, isData));
            } else {
                addInnerSection(innerContainer); 
            }
        } else {
            addInnerSection(newItem.querySelector('.inner-sections-container'));
        }
        setupItemEventListeners(newItem);
        syncNoBindingCoverState(newItem);
    }
    
    function addInnerSection(container, data = {}) {
        const sectionCount = container.children.length;
        const newSection = document.createElement('div');
        newSection.className = 'inner-section bg-slate-50 p-4 rounded-lg border border-slate-200 relative animate-fade-in';
        newSection.innerHTML = renderInnerSectionTemplate({ sectionCount });
        const paperSelect = newSection.querySelector('.innerPaperType');
        updateInnerPaperOptions(paperSelect);
        // 새 내지 구간은 같은 책자의 기존 규격(A5 등)을 즉시 물려받습니다.
        // 저장된 A5 값을 복원할 때도 옵션이 사전에 존재하므로 A4로 바뀌지 않습니다.
        const inheritedSize = data.paperSize
            || container.closest('.quote-item')?.querySelector('.inner-section .paperSize')?.value
            || '1';
        newSection.querySelector('.paperSize').value = inheritedSize;
        if (data.innerPaperType) paperSelect.value = data.innerPaperType;
        if (data.innerPrintType) newSection.querySelector('.innerPrintType').value = data.innerPrintType;
        if (data.innerPages) newSection.querySelector('.innerPages').value = data.innerPages;
        // 이미 접수된 주문의 흑백 고급용지는 금액이 몰래 바뀌지 않게 용지나 인쇄를 다시 고를 때까지 둡니다.
        if (editState.enabled && isColorOnlyPaper(paperSelect.value) && data.innerPrintType?.startsWith('bw_')) newSection.dataset.legacyPrint = '1';
        container.appendChild(newSection);
        syncColorOnlyPrint(newSection);
    }

    // 고급 용지는 컬러 인쇄만 받습니다. 흑백이 골라져 있으면 같은 면수의 컬러로 바꿉니다.
    function isColorOnlyPaper(value) {
        return premiumInnerPapers.some(paper => paper?.value === value);
    }
    function syncColorOnlyPrint(section) {
        const print = section.querySelector('.innerPrintType');
        const colorOnly = isColorOnlyPaper(section.querySelector('.innerPaperType').value);
        const keepLegacy = section.dataset.legacyPrint === '1';
        for (const option of print.options) {
            if (option.value.startsWith('bw_')) option.disabled = option.hidden = colorOnly && !(keepLegacy && option.selected);
        }
        section.querySelector('.color-only-note').hidden = !colorOnly;
        if (colorOnly && !keepLegacy && print.value.startsWith('bw_')) print.value = print.value.replace('bw_', 'color_');
    }

    // PDF 자동 견적 결과로 내지 구간을 바꿉니다. 이미 고른 용지·부수·제본은 유지합니다.
    function applyPdfPlan(itemEl, plan) {
        const container = itemEl.querySelector('.inner-sections-container');
        const innerPaperType = container.querySelector('.innerPaperType')?.value;
        container.innerHTML = '';
        // 고급 용지는 컬러만 되므로 흑백·컬러로 나누지 않고 한 구간으로 합쳐 단가 구간도 함께 적용합니다.
        const forcedColor = isColorOnlyPaper(innerPaperType) && plan.sections.some(section => section.innerPrintType.startsWith('bw_'));
        const sections = forcedColor ? [{
            ...plan.sections[0],
            innerPrintType: plan.sections[0].innerPrintType.replace('bw_', 'color_'),
            innerPages: String(plan.sections.reduce((sum, section) => sum + Number(section.innerPages), 0)),
        }] : plan.sections;
        sections.forEach(section => addInnerSection(container, { ...section, innerPaperType }));
        const nameInput = itemEl.querySelector('.orderName');
        if (!nameInput.value.trim()) nameInput.value = plan.name;
        const direction = itemEl.querySelector('.bindingDirection');
        if (direction.value.startsWith('landscape') !== plan.landscape) {
            direction.value = plan.landscape ? 'landscape-left' : 'portrait-left';
            itemEl.querySelectorAll('.binding-direction-options .option-card').forEach(card => {
                card.classList.toggle('selected', card.dataset.value === direction.value);
            });
        }
        calculateAndSave();
        return { forcedColor };
    }

    function setupItemEventListeners(itemEl) {
        itemEl.querySelector('.remove-quote-item-btn').addEventListener('click', () => { itemEl.remove(); calculateAndSave(); });
        itemEl.querySelector('.add-inner-section-btn').addEventListener('click', (e) => { const container = e.target.closest('.quote-item').querySelector('.inner-sections-container'); addInnerSection(container); calculateAndSave(); });
        itemEl.querySelector('.add-interleaf-btn').addEventListener('click', (e) => {
            const interleafSection = e.target.closest('.quote-item').querySelector('.interleaf-section');
            interleafSection.classList.toggle('hidden');
            if (interleafSection.classList.contains('hidden')) { interleafSection.querySelector('.interleafSheets').value = 0; }
            calculateAndSave();
        });
        const bindingOptionsContainer = itemEl.querySelector('.binding-options');
        bindingOptionsContainer.addEventListener('click', (e) => {
            const selectedCard = e.target.closest('.option-card');
            if (!selectedCard) return;
            bindingOptionsContainer.querySelectorAll('.option-card').forEach(card => card.classList.remove('selected'));
            selectedCard.classList.add('selected');
            itemEl.querySelector('.bindingType').value = selectedCard.dataset.value;
            syncNoBindingCoverState(itemEl);
            itemEl.querySelector('.binding-direction-section')?.classList.toggle('hidden', selectedCard.dataset.value === 'none');
            if (selectedCard.dataset.value !== 'none') {
                itemEl.querySelector('.stapleEnabled').checked = false;
                itemEl.querySelector('.staplePosition').value = '';
            }
            refreshStapleAvailability(itemEl);
            calculateAndSave();
        });
        const bindingDirectionOptions = itemEl.querySelector('.binding-direction-options');
        bindingDirectionOptions?.addEventListener('click', (e) => {
            const selectedCard = e.target.closest('.option-card');
            if (!selectedCard) return;
            bindingDirectionOptions.querySelectorAll('.option-card').forEach(card => card.classList.remove('selected'));
            selectedCard.classList.add('selected');
            itemEl.querySelector('.bindingDirection').value = selectedCard.dataset.value;
            calculateAndSave();
        });
        itemEl.querySelector('.stapleEnabled')?.addEventListener('change', () => {
            if (!itemEl.querySelector('.stapleEnabled').checked) {
                itemEl.querySelector('.staplePosition').value = '';
            }
            refreshStapleAvailability(itemEl);
            calculateAndSave();
        });
        itemEl.querySelector('.staple-position-options')?.addEventListener('click', (event) => {
            const selectedCard = event.target.closest('.option-card');
            if (!selectedCard || !itemEl.querySelector('.stapleEnabled').checked) return;
            itemEl.querySelector('.staplePosition').value = selectedCard.dataset.value;
            refreshStapleAvailability(itemEl);
            calculateAndSave();
        });
    }

    // ── 폼 데이터 임시 저장 ──────────────────────────────────
    // 페이지 이탈 전 입력값을 localStorage 에 저장, 돌아올 때 복구합니다.
    function saveFormData() {
        const tempStorageKey = getTempStorageKey();
        if (!tempStorageKey) return;
        const allItemsData = serializeQuoteItems(document.querySelectorAll('.quote-item'), 'draft');
        writeBookDraft(tempStorageKey, allItemsData);
    }

    async function restoreFormData(){
        const tempStorageKey = getTempStorageKey();
        if (!tempStorageKey) return;
        const savedData = readBookDraft(tempStorageKey);
        if (savedData.length === 0) return;
        DOMElements.quoteItemsContainer.innerHTML = '';
        quoteItemCounter = 0;
        savedData.forEach(itemData => createNewQuoteItem(itemData));
        applyImagePreviewsToUI();
        showToast('작성 중이던 내용을 불러왔습니다.', 'success');
        calculateQuote();
        // (자동 접수는 initializePage()의 autoSubmitBook 처리에서 단 1회만 수행합니다.)

    }
    
    function checkForTempData() {
        const tempStorageKey = getTempStorageKey();
        if (hasBookDraft(tempStorageKey)) {
            showToast('이전에 작성하던 견적이 있습니다.', 'restore');
        }
    }
    
    function calculateAndSave() { calculateQuote(); saveFormData(); }

    // ── 자동 견적 계산 ────────────────────────────────────────
    // 선택된 옵션(부수, 페이지수, 표지/내지 종이, 제본 방식 등)을 기반으로
    // 단가 데이터를 조회해 최종 견적금액을 계산하고 화면에 표시합니다.
    function calculateQuote() {
        const priceConfig = unitPriceConfig?.book ? unitPriceConfig.book : unitPriceConfig;
        if (!priceConfig || !priceConfig.cover) {
            DOMElements.priceBreakdownEl.innerHTML = `<li class="text-center py-4 text-slate-400">단가 정보가 없어 계산할 수 없습니다.</li>`;
            lastCalculatedQuote = {};
            return;
        }

        document.querySelectorAll('.inner-section').forEach(syncColorOnlyPrint);

        let grandTotalPrice = 0;
        let finalBreakdownHtml = '';
        const allItemsForSubmission = [];
        const breakdownForLastQuote = [];
        manualPriceReasons = [];

        document.querySelectorAll('.quote-item').forEach((itemEl, index) => {
            updateBindingOptions(itemEl);
            syncNoBindingCoverState(itemEl);
            refreshStapleAvailability(itemEl);

            const orderName = itemEl.querySelector('.orderName').value;
            const quantity = parseInt(itemEl.querySelector('.quantity').value) || 0;
            if (quantity === 0) return;

            // 규격별 배율은 기본적으로 내지 인쇄비에만 적용합니다.
            // 단, A4 이상(A4/B4/A3)은 표지와 제본에도 같은 규격 배율을 적용합니다.
            // 간지와 오시는 규격과 관계없이 기본 단가를 사용합니다.
            const primarySizeSelect = itemEl.querySelector('.inner-section .paperSize');
            const rawItemSizeMultiplier = primarySizeSelect ? getBookSizeMultiplier(primarySizeSelect.value) : 1;
            const itemSizeMultiplier = Number.isFinite(rawItemSizeMultiplier) && rawItemSizeMultiplier > 0
                ? rawItemSizeMultiplier
                : 1;
            const selectedBindingType = itemEl.querySelector('.bindingType').value;
            const bindingDirection = itemEl.querySelector('.bindingDirection')?.value || 'portrait-left';
            itemEl.querySelector('.binding-direction-section')?.classList.toggle('hidden', selectedBindingType === 'none' || !selectedBindingType);
            const bindingDirectionLabels = { 'landscape-top':'가로상철', 'landscape-left':'가로좌철', 'portrait-left':'세로좌철', 'portrait-top':'세로상철' };
            const largeSizeMultiplier = getLargeSizeMultiplier(itemSizeMultiplier);
            // A5는 제본 방식에 관계없이 내지 인쇄비 70%를 적용합니다. 제본비/표지비는 별개입니다.

            let itemTotalPrice = 0;
            let itemBreakdownHtml = '';

            const interleafSection = itemEl.querySelector('.interleaf-section');
            const interleafSheets = interleafSection.classList.contains('hidden') ? 0 : (parseInt(itemEl.querySelector('.interleafSheets').value) || 0);
            const interleafColor = interleafSection.querySelector('.interleafColor').value;
            const includeInterleafInTotal = itemEl.querySelector('.includeInterleaf').checked;
            
            let remainingInterleafToDeduct = includeInterleafInTotal ? interleafSheets : 0;

            const coverPaperType = itemEl.querySelector('.coverPaperType').value;
            const coverPrintType = itemEl.querySelector('.coverPrintType').value;
            const isWireCover = selectedBindingType === 'wire';
            // 체크박스 input 이벤트는 hidden select의 change 이벤트보다 먼저 발생합니다.
            // 와이어 표지는 실제로 체크한 앞면/뒷면 수를 직접 세어 계산합니다.
            const wireFront = itemEl.querySelector('.wireCoverFront');
            const wireBack = itemEl.querySelector('.wireCoverBack');
            const wirePrintedSides = getWireCoverPrintedSides({
                frontChecked: wireFront?.checked,
                backChecked: wireBack?.checked,
                coverPrintType,
            });
            const wireFrontMode = itemEl.querySelector('.wireCoverFrontMode')?.value || itemEl.dataset.wireCoverFrontMode || 'simplex';
            const wireBackMode = itemEl.querySelector('.wireCoverBackMode')?.value || itemEl.dataset.wireCoverBackMode || 'simplex';
            const wirePrintImpressions = getWireCoverPrintImpressions({
                frontChecked: wireFront?.checked,
                backChecked: wireBack?.checked,
                frontMode: wireFrontMode,
                backMode: wireBackMode,
                coverPrintType,
            });
            const effectiveCoverPrintType = isWireCover
                ? (wirePrintImpressions >= 2 ? 'color_duplex' : wirePrintImpressions === 1 ? 'color_simplex' : 'none')
                : coverPrintType;
            let coverUnitPrice = 0;
            let totalCoverCost = 0;

            if (coverPaperType !== 'none' && effectiveCoverPrintType !== 'none') {
                // 와이어 표지는 단면 단가표의 한 면 금액을 선택 면 수만큼 합산합니다.
                // 일반 제본은 기존 단면/양면 단가표를 그대로 사용합니다.
                const coverKey = `${coverPaperType}_${isWireCover ? 'color_simplex' : effectiveCoverPrintType}`;
                const coverTiers = priceConfig.cover[coverKey]
                    || (isWireCover ? priceConfig.cover[`${coverPaperType}_color_duplex`] : null)
                    || [];
                const rawCoverUnitPrice = findPriceTier(coverTiers, quantity) * largeSizeMultiplier;
                coverUnitPrice = isWireCover
                    ? getWireCoverCost(rawCoverUnitPrice, wirePrintImpressions)
                    : rawCoverUnitPrice;
                totalCoverCost = floorToHundred(coverUnitPrice * quantity); // 100원 단위 절삭

                if (totalCoverCost > 0) {
                    const coverSidesLabel = isWireCover
                        ? [
                            wireFront?.checked ? `앞면 ${wireFrontMode === 'duplex' ? '양면' : '단면'} 출력` : '',
                            wireBack?.checked ? `뒷면 ${wireBackMode === 'duplex' ? '양면' : '단면'} 출력` : ''
                          ].filter(Boolean).join(' + ') || `${wirePrintImpressions}면 출력`
                        : getSpecText('coverPrintType', effectiveCoverPrintType);
                    const coverSpecText = `${getSpecText('coverPaperType', coverPaperType)} / ${coverSidesLabel}`;
                    itemBreakdownHtml += `<li><div class="flex justify-between"><span class="text-slate-700">- 표지 (${coverSpecText})</span><span class="text-slate-500 text-xs">${Math.round(coverUnitPrice).toLocaleString()}원/부</span></div><div class="flex justify-end font-medium text-slate-800">${totalCoverCost.toLocaleString()}원</div></li>`;
                }
            }

            let totalInnerCost = 0;
            const innerSectionDetailsForSubmission = [];
            let totalInnerPagesSpecified = 0;
            let simplexSheetsPerCopy = 0;
            let duplexSheetsPerCopy = 0;
            let saddleSheetsPerCopyTotal = 0;
            let saddleTotalSheets = 0;
            let saddleHasRoundedSection = false;

            itemEl.querySelectorAll('.inner-section').forEach((section, innerIndex) => {
                const paperTypeValue = section.querySelector('.innerPaperType').value;
                const printTypeValue = section.querySelector('.innerPrintType').value;
                const sectionSizeValue = section.querySelector('.paperSize').value;
                const normalSizeMultiplier = getBookSizeMultiplier(sectionSizeValue);
                const isColorPrint = printTypeValue === 'color_simplex' || printTypeValue === 'color_duplex';
                // B5 컬러 내지는 A4와 동일한 100% 단가로 계산합니다. (B5 흑백은 기존 90% 유지)
                // 중철은 saddle-calculator 모듈에서 실제 상위 규격 출력 장수/배율을 별도로 계산합니다.
                const sizeMultiplier = selectedBindingType === 'perfect'
          ? getPerfectInnerPricingMultiplier({ sectionSizeValue, normalSizeMultiplier, isColorPrint })
          : (selectedBindingType === 'wire'
              ? getWireInnerPricingMultiplier({ sectionSizeValue, normalSizeMultiplier, isColorPrint })
              : (sectionSizeValue === '0.9' && isColorPrint ? 1 : normalSizeMultiplier));
                const pages = parseInt(section.querySelector('.innerPages').value) || 0;

                totalInnerPagesSpecified += pages;

                let billablePages = pages;
                let deductedMsg = '';

                if (includeInterleafInTotal && remainingInterleafToDeduct > 0) {
                    const deduct = Math.min(pages, remainingInterleafToDeduct);
                    billablePages = pages - deduct;
                    remainingInterleafToDeduct -= deduct;
                    if (deduct > 0) deductedMsg = ` (간지 ${deduct}p 제외)`;
                }

                // 용지/인쇄면이 다른 내지 구간은 각각 올림해야 남는 단면을 합쳐 세지 않습니다.
                const sectionSheetsPerCopy = getInnerSheetsPerCopy(billablePages, printTypeValue);
                if (printTypeValue === 'bw_duplex' || printTypeValue === 'color_duplex') {
                    duplexSheetsPerCopy += sectionSheetsPerCopy;
                } else {
                    simplexSheetsPerCopy += sectionSheetsPerCopy;
                }

                const isBasePaper = baseInnerPapers.some(p => p.value === paperTypeValue);
                const basePriceKey = isBasePaper ? 'base_general' : 'base_premium';
                const a4Tiers = priceConfig.inner[basePriceKey]?.[printTypeValue] || [];
                
                const saddleMetrics = selectedBindingType === 'saddle'
                    ? getSaddleSectionMetrics({
                        pages: billablePages,
                        quantity,
                        sectionSizeValue,
                        fallbackMultiplier: sizeMultiplier,
                    })
                    : null;
                const printMetrics = getBookInnerPrintMetrics({
                    pages: billablePages,
                    printType: printTypeValue,
                    bindingType: selectedBindingType,
                    quantity,
                });
                // 관리자 단가표는 페이지(인쇄면)당입니다. 중철은 종이 1장에 양면 2회 출력되므로
                // 4p/장 자체를 과금 수량으로 사용하면 50% 누락됩니다.
                const priceLookupQuantity = printMetrics.totalImpressions;
                const pricingMultiplier = saddleMetrics ? saddleMetrics.outputMultiplier : sizeMultiplier;
                const baseUnitPrice = findPriceTier(a4Tiers, priceLookupQuantity);
                const upcharge = priceConfig.inner.upcharges?.[paperTypeValue] || 0;
                const finalInnerUnitPrice = (baseUnitPrice + upcharge) * pricingMultiplier;
                const sectionUnits = printMetrics.totalImpressions;
                
                const sectionCostRaw = finalInnerUnitPrice * sectionUnits;
                const sectionCost = floorToHundred(sectionCostRaw); // 100원 단위 절삭
                totalInnerCost += sectionCost;

                if (saddleMetrics) {
                    saddleSheetsPerCopyTotal += saddleMetrics.sheetsPerCopy;
                    saddleTotalSheets += saddleMetrics.totalSheets;
                    if (billablePages > 0 && !saddleMetrics.validPageMultiple) saddleHasRoundedSection = true;
                }

                innerSectionDetailsForSubmission.push({
                    index: innerIndex + 1,
                    specs: `${getSpecText('innerPaperType', paperTypeValue)} / ${getSpecText('innerPrintType', printTypeValue)} / ${pages}p${deductedMsg}${saddleMetrics ? ` / 출력 ${saddleMetrics.outputSize}` : ''}`,
                    unitPricePerPage: finalInnerUnitPrice, // 이전 저장/표시 코드와 호환
                    unitPricePerImpression: finalInnerUnitPrice,
                    pricingUnit: 'impression',
                    pages: billablePages,
                    sheetsPerCopy: printMetrics.sheetsPerCopy,
                    totalSheets: printMetrics.totalSheets,
                    impressionsPerCopy: printMetrics.impressionsPerCopy,
                    totalImpressions: printMetrics.totalImpressions,
                    outputSize: saddleMetrics ? saddleMetrics.outputSize : sectionSizeValue,
                    amount: sectionCost
                });

                if (sectionCost > 0) {
                    const finishedSizeText = sectionSizeValue === 'a5' ? 'A5' : (sectionSizeValue === '0.9' ? 'B5' : (sectionSizeValue === '1' ? 'A4' : (sectionSizeValue === '1.8' ? 'B4' : 'A3')));
                    const outputText = saddleMetrics ? `, 출력 ${saddleMetrics.outputSize}` : '';
                    const innerSpecText = `${finishedSizeText} · ${getSpecText('innerPaperType', paperTypeValue)} · ${getSpecText('innerPrintType', printTypeValue)}`;
                    if (billablePages > 0) {
                        itemBreakdownHtml += `<li class="py-2 border-b border-slate-200">
                            <div class="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                                <span class="font-semibold text-slate-800">- 내지 #${innerIndex + 1}</span>
                                <span class="font-bold text-slate-900 whitespace-nowrap tabular-nums">${sectionCost.toLocaleString()}원</span>
                            </div>
                            <div class="mt-1 text-xs text-slate-700 leading-relaxed break-words">${innerSpecText}</div>
                            <dl class="mt-2 space-y-1 text-xs leading-relaxed">
                                <div class="flex flex-wrap justify-between gap-x-2"><dt class="text-slate-600">페이지 수</dt><dd class="text-slate-800 text-right">${pages.toLocaleString()}p${deductedMsg}${outputText}</dd></div>
                                <div class="flex flex-wrap justify-between gap-x-2"><dt class="text-slate-600">1부당 출력량</dt><dd class="text-slate-800 text-right">${printMetrics.sheetsPerCopy.toLocaleString()}장 / ${printMetrics.impressionsPerCopy.toLocaleString()}인쇄면</dd></div>
                                <div class="flex flex-wrap justify-between gap-x-2"><dt class="text-slate-600">인쇄면당 단가</dt><dd class="font-medium text-slate-800 tabular-nums">${Math.round(finalInnerUnitPrice).toLocaleString()}원</dd></div>
                            </dl>
                        </li>`;
                    }
                }
            });

            let totalInterleafCost = 0;
            let interleafUnitPrice = 0;

            if (interleafSheets > 0) {
                const interleafTiers = priceConfig.interleaf[interleafColor] || [];
                const totalInterleafSheets = interleafSheets * quantity;
                interleafUnitPrice = findPriceTier(interleafTiers, totalInterleafSheets);
                totalInterleafCost = floorToHundred(interleafUnitPrice * totalInterleafSheets); // 100원 단위 절삭

                if (totalInterleafCost > 0) {
                    const interleafSpecText = `${getSpecText('interleafColor', interleafColor)} / ${interleafSheets}p`;
                    const includeMsg = includeInterleafInTotal ? ' (포함)' : ' (추가)';
                    itemBreakdownHtml += `<li><div class="flex justify-between"><span class="text-slate-700">- 간지 (${interleafSpecText})${includeMsg}</span><span class="text-slate-500 text-xs">${Math.round(interleafUnitPrice).toLocaleString()}원/장</span></div><div class="flex justify-end font-medium text-slate-800">${totalInterleafCost.toLocaleString()}원</div></li>`;
                }
            }

            const bindingType = selectedBindingType;
            let bindingCost = 0;
            let bindingUnitPrice = 0;

            if (bindingType && bindingType !== 'none') {
                const bindingMetrics = bindingType === 'perfect'
                    ? getPerfectBindingMetrics({
                        totalInnerPagesSpecified,
                        interleafSheets,
                        includeInterleafInTotal,
                        itemSizeMultiplier,
                    })
                    : (bindingType === 'wire'
                        ? getWireBindingMetrics({
                            totalInnerPagesSpecified,
                            interleafSheets,
                            includeInterleafInTotal,
                            itemSizeMultiplier,
                        })
                        : null);
                const actualTotalPages = bindingMetrics
                    ? bindingMetrics.actualTotalPages
                    : (includeInterleafInTotal
                        ? totalInnerPagesSpecified
                        : (totalInnerPagesSpecified + interleafSheets));
                const bindingSizeMultiplier = bindingMetrics
                    ? bindingMetrics.sizeMultiplier
                    : largeSizeMultiplier;

                const bindingTiers = priceConfig.binding[bindingType] || [];
                bindingUnitPrice = findBindingPriceTier(bindingTiers, quantity, actualTotalPages) * bindingSizeMultiplier;
                bindingCost = floorToHundred(bindingUnitPrice * quantity); // 100원 단위 절삭

                if (!matchBindingPriceTier(bindingTiers, quantity, actualTotalPages) && totalInnerPagesSpecified > 0) {
                    const bindingLabel = getSpecText('bindingType', bindingType);
                    manualPriceReasons.push(`${bindingLabel} ${actualTotalPages.toLocaleString()}페이지 · ${quantity.toLocaleString()}부`);
                    itemBreakdownHtml += `<li><div class="flex justify-between"><span class="text-slate-700">- 제본 (${bindingLabel})</span><span class="font-bold text-amber-700">별도 문의</span></div></li>`;
                }

                if (bindingCost > 0) {
                    itemBreakdownHtml += `<li><div class="flex justify-between"><span class="text-slate-700">- 제본 (${getSpecText('bindingType', bindingType)} / ${bindingDirectionLabels[bindingDirection] || '세로좌철'})</span><span class="text-slate-500 text-xs">${Math.round(bindingUnitPrice).toLocaleString()}원/부</span></div><div class="flex justify-end font-medium text-slate-800">${bindingCost.toLocaleString()}원</div></li>`;
                }
            }

            const coverDesign = editState.enabled && itemEl.dataset.legacyCoverDesign === '1';
            const coverOshi = editState.enabled && itemEl.dataset.legacyCoverOshi === '1';
            let etcDesignCost = 0;
            let etcOshiCost = 0;

            if (coverDesign) {
                etcDesignCost = floorToHundred(priceConfig.etc?.coverDesign || 0); // 100원 단위 절삭
                if (etcDesignCost > 0) {
                    itemBreakdownHtml += `<li><div class="flex justify-between"><span class="text-slate-700">- 디자인</span><div class="font-medium text-slate-800">${etcDesignCost.toLocaleString()}원</div></div></li>`;
                }
            }
            if (coverOshi) {
                etcOshiCost = floorToHundred((priceConfig.etc?.coverOshi || 0) * quantity); // 100원 단위 절삭
                if (etcOshiCost > 0) {
                    itemBreakdownHtml += `<li><div class="flex justify-between"><span class="text-slate-700">- 오시</span><div class="font-medium text-slate-800">${etcOshiCost.toLocaleString()}원</div></div></li>`;
                }
            }

            // 중철은 완성 페이지 4p/장으로 배치하므로 단면·양면 인쇄 장수와 별도로 표시합니다.
            const isSaddleBinding = selectedBindingType === 'saddle';
            const innerSheetsPerCopy = isSaddleBinding
                ? saddleSheetsPerCopyTotal
                : simplexSheetsPerCopy + duplexSheetsPerCopy;
            const totalInnerSheets = isSaddleBinding ? saddleTotalSheets : innerSheetsPerCopy * quantity;
            if (totalInnerPagesSpecified > 0) {
                const sheetDetails = isSaddleBinding
                    ? `중철 출력 (4p/장, 양면 2인쇄면/장) · 권당 ${innerSheetsPerCopy.toLocaleString()}장 × ${quantity.toLocaleString()}부${saddleHasRoundedSection ? ' · 구간별 4p 미만 올림' : ''}`
                    : `단면 ${simplexSheetsPerCopy.toLocaleString()}장/부 × ${quantity.toLocaleString()}부 = ${(simplexSheetsPerCopy * quantity).toLocaleString()}장<br>양면 ${duplexSheetsPerCopy.toLocaleString()}장/부 × ${quantity.toLocaleString()}부 = ${(duplexSheetsPerCopy * quantity).toLocaleString()}장`;
                const interleafNote = interleafSheets > 0 ? '<br>간지 장수 별도' : '';
                itemBreakdownHtml += `<li class="mt-2 pt-2 border-t border-slate-100"><div class="flex justify-between items-center"><span class="text-slate-600 font-medium">내지 인쇄 총 장수</span><span class="font-bold text-brand-600">${totalInnerSheets.toLocaleString()}장</span></div><div class="text-right text-xs text-slate-500 mt-0.5 leading-relaxed">${sheetDetails}${interleafNote}</div></li>`;
            }

            if (bindingType === 'none' && itemEl.querySelector('.stapleEnabled')?.checked) {
                const position = itemEl.querySelector('.staplePosition')?.value || '';
                if (STAPLE_POSITIONS[position]) {
                    itemBreakdownHtml += `<li><div class="flex justify-between"><span class="text-slate-700">- 스테플 작업 (${STAPLE_POSITIONS[position]})</span><span class="text-slate-500 text-xs">별도 작업 요청</span></div></li>`;
                }
            }
  itemTotalPrice = totalCoverCost + totalInnerCost + totalInterleafCost + bindingCost + etcDesignCost + etcOshiCost;

            breakdownForLastQuote.push({
                orderName: orderName || `견적항목 ${index + 1}`,
                quantity,
                cover: (coverPaperType !== 'none' && effectiveCoverPrintType !== 'none') ? {
                    unitPrice: (typeof coverUnitPrice === 'number' ? coverUnitPrice : 0),
                    amount: totalCoverCost,
                    paperType: coverPaperType,
                    printType: effectiveCoverPrintType,
                    ...(isWireCover ? {
                        front: wireFront?.checked ?? false,
                        back: wireBack?.checked ?? false,
                        frontMode: wireFrontMode,
                        backMode: wireBackMode,
                        printedImpressions: wirePrintImpressions,
                    } : {}),
                } : null,
                inners: innerSectionDetailsForSubmission,
                interleaf: (interleafSheets > 0) ? { sheets: interleafSheets, color: interleafColor, unitPrice: (typeof interleafUnitPrice === 'number' ? interleafUnitPrice : 0), amount: totalInterleafCost } : null,
                binding: (bindingType && bindingType !== 'none') ? { type: bindingType, direction: bindingDirection, directionLabel: bindingDirectionLabels[bindingDirection] || '세로좌철', unitPrice: (typeof bindingUnitPrice === 'number' ? bindingUnitPrice : 0), amount: bindingCost } : null,
                staple: bindingType === 'none' && itemEl.querySelector('.stapleEnabled')?.checked
                    ? { enabled: true, position: itemEl.querySelector('.staplePosition')?.value || '', positionLabel: STAPLE_POSITIONS[itemEl.querySelector('.staplePosition')?.value] || '', amount: 0 }
                    : null,
                etc: { coverDesign: etcDesignCost, coverOshi: etcOshiCost },
                itemTotal: itemTotalPrice
            });

            grandTotalPrice += itemTotalPrice;

            const severalItems = document.querySelectorAll('.quote-item').length > 1;
            finalBreakdownHtml += `
                <div class="${severalItems ? 'pb-3 border-b border-slate-200' : ''}">
                    <div class="flex justify-between gap-3 mb-1 font-bold text-slate-800">
                        <span class="truncate">${sanitizeHTML(orderName) || (severalItems ? `${index + 1}번째 책` : '책')}</span>
                        <span class="shrink-0">${quantity.toLocaleString()}부</span>
                    </div>
                    ${itemBreakdownHtml ? `<ul class="space-y-1">${itemBreakdownHtml}</ul>` : ''}
                    ${severalItems ? `<div class="mt-2 flex justify-between font-bold text-slate-900"><span>소계</span><span>${Math.round(itemTotalPrice).toLocaleString()}원</span></div>` : ''}
                </div>
            `;

            allItemsForSubmission.push({
                title: orderName || `견적항목 ${index + 1}`,
                specs: innerSectionDetailsForSubmission.map(s => s.specs).join('\n'),
                unitPrice: itemTotalPrice / quantity,
                quantity: quantity
            });
        });

        const totalQuantityAll = Array.from(document.querySelectorAll('.quote-item .quantity')).reduce((a,el)=>a+(Number(el.value)||0),0) || 0;
        // ✅ 항목합계 합산 후 100원 단위 절삭만 적용 (단가 역산 없음 → 오차 없음)
        const grandTotalPriceCut = cut10(grandTotalPrice);
        const grandTotalSupplyPrice = cut10(grandTotalPriceCut / 1.1);
        const grandTotalVat = grandTotalPriceCut - grandTotalSupplyPrice;
        const needsManualPrice = manualPriceReasons.length > 0;
        DOMElements.priceBreakdownEl.dataset.quoteTotal = needsManualPrice ? '' : String(grandTotalPriceCut);

        // 합계를 먼저 크게 보여 주고, 자세한 계산은 필요할 때 펼쳐 봅니다.
        const summaryEl = DOMElements.priceBreakdownEl;
        const detailsOpen = Boolean(summaryEl.querySelector('.price-details')?.open);
        const detailsHtml = `<details class="price-details"${detailsOpen ? ' open' : ''}><summary>계산 내역 보기</summary><div class="price-details__body">${finalBreakdownHtml}</div></details>`;
        if (!finalBreakdownHtml) {
            summaryEl.innerHTML = '<p class="order-note">사양을 고르면 예상 금액이 나옵니다.</p>';
        } else if (needsManualPrice) {
            // 일부 금액만 더한 합계를 최종 금액처럼 보여 주지 않습니다.
            summaryEl.innerHTML = `<div class="price-total is-manual"><span>예상 금액</span><strong>별도 문의</strong>
                <small>자동으로 계산할 수 없는 사양입니다. "견적만 확인"으로 보내 주시면 담당자가 금액을 알려 드립니다.</small></div>${detailsHtml}`;
        } else {
            const unitPrice = totalQuantityAll > 0 ? Math.round(grandTotalPriceCut / totalQuantityAll / 10) * 10 : 0;
            summaryEl.innerHTML = `<div class="price-total"><span>예상 금액</span><strong>${grandTotalPriceCut.toLocaleString()}원</strong>
                <small>부가세 포함${totalQuantityAll > 1 ? ` · 한 부에 약 ${unitPrice.toLocaleString()}원` : ''}</small></div>
                ${detailsHtml.replace('</div></details>', `<div class="pt-2 border-t border-slate-200">
                    <div class="flex justify-between"><span>공급가액</span><span>${grandTotalSupplyPrice.toLocaleString()}원</span></div>
                    <div class="flex justify-between"><span>부가세</span><span>${grandTotalVat.toLocaleString()}원</span></div>
                </div></div></details>`)}`;
        }

        const firstItemName = document.querySelector('.quote-item .orderName')?.value || '복수 견적';
        const allRemarks = Array.from(document.querySelectorAll('.quote-item .remarks')).map((el, i) => { const orderName = el.closest('.quote-item').querySelector('.orderName').value || `항목 ${i + 1}`; return el.value ? `[${orderName}]: ${el.value}` : ''; }).filter(Boolean).join('\n\n');
        
        lastCalculatedQuote = { orderName: firstItemName, items: JSON.stringify(allItemsForSubmission), supplyPrice: needsManualPrice ? 0 : grandTotalSupplyPrice, vat: needsManualPrice ? 0 : grandTotalVat, finalPrice: needsManualPrice ? 0 : grandTotalPriceCut, quantity: allItemsForSubmission.reduce((sum, item) => sum + item.quantity, 0), remarks: allRemarks, breakdown: breakdownForLastQuote };
        // ✅ 계산 완료 시 캐시 저장(로그인/리로드 대비)
        writeLastQuoteCache(lastCalculatedQuote, __LAST_QUOTE_CACHE_KEY_BOOK);
    }

    function resetFormAndStorage() {
        quoteItemCounter = 0; DOMElements.quoteItemsContainer.innerHTML = ''; createNewQuoteItem();
        if (DOMElements.attachmentsInput) DOMElements.attachmentsInput.value = '';
        renderAttachmentsList();
        const tempStorageKey = getTempStorageKey(); clearBookDraft(tempStorageKey);
        clearLastQuoteCache(__LAST_QUOTE_CACHE_KEY_BOOK);
        calculateQuote(); window.scrollTo(0, 0); showToast('모든 내용이 초기화되었습니다.', 'success');
    }



    function renderAttachmentsList() {
        const listEl = DOMElements.attachmentsList;
        const input = DOMElements.attachmentsInput;
        if (!listEl || !input) return;
        const files = Array.from(input.files || []);
        if (files.length === 0) { listEl.innerHTML = ''; return; }
        listEl.innerHTML = files.map(f => `<li><i class="fas fa-file text-brand-500 mr-1"></i>${sanitizeHTML(f.name)} <span class="text-slate-400">(${Math.round(f.size/1024).toLocaleString()}KB)</span></li>`).join('');
    }

    let __QUOTE_SUBMIT_LOCK = false;

    // 수량·페이지에 빈칸, 0, 음수, 소수점이 있으면 어디를 고칠지 알려 줍니다.
    function findInvalidCount() {
        for (const item of document.querySelectorAll('.quote-item')) {
            const quantityInput = item.querySelector('.quantity');
            if (readWholeNumber(quantityInput?.value) === null) {
                return { input: quantityInput, message: '수량은 1 이상의 정수로 입력해 주세요.' };
            }
            const pageInputs = Array.from(item.querySelectorAll('.inner-section .innerPages'));
            const badPages = pageInputs.find(input => readWholeNumber(input.value) === null);
            if (badPages) return { input: badPages, message: '내지 페이지는 1 이상의 정수로 입력해 주세요.' };
            const interleafSection = item.querySelector('.interleaf-section');
            const interleafInput = item.querySelector('.interleafSheets');
            if (interleafInput && interleafSection && !interleafSection.classList.contains('hidden')
                && interleafInput.value.trim() !== '' && readWholeNumber(interleafInput.value, { min: 0 }) === null) {
                return { input: interleafInput, message: '간지 장수는 0 이상의 정수로 입력해 주세요.' };
            }
        }
        return null;
    }

    function blockInvalidCounts() {
        const invalid = findInvalidCount();
        if (!invalid) return false;
        invalid.input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        invalid.input?.focus({ preventScroll: true });
        showToast(invalid.message, 'error');
        return true;
    }

    // 단가표에 없는 제본은 0원으로 주문되지 않게 막고, 새 견적 요청만 받습니다.
    function blockUnpricedOrder(requestType) {
        if (!manualPriceReasons.length || (requestType === 'estimate' && !editState.enabled)) return false;
        DOMElements.priceBreakdownEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        let message = '자동으로 금액을 계산할 수 없는 사양입니다. "견적만 확인"으로 보내 주시면 담당자가 금액을 알려 드립니다.';
        if (editState.adminEdit) message = `제본 단가표에 맞는 구간이 없습니다. 책자 단가관리에서 먼저 추가해 주세요. (${manualPriceReasons[0]})`;
        else if (editState.enabled) message = '자동으로 금액을 계산할 수 없는 사양이라 여기서는 수정할 수 없습니다. 주문 조회에서 담당자에게 문의해 주세요.';
        showToast(message, 'error', 6000);
        return true;
    }

    // ── 견적 접수 버튼 핸들러 ────────────────────────────────
    // 제출 버튼 클릭 → 관리자 수정 / 기존 세션 / 신규 비회원 접수 분기 처리
    function openGuestForm() {
        DOMElements.signupForm?.reset();
        DOMElements.signupModal.classList.remove('hidden');
        document.getElementById('signup-name')?.focus();
    }

    async function handleQuoteSubmit(requestType = 'order') {
        if (__QUOTE_SUBMIT_LOCK || orderSaved) return;
        setSubmissionIntent(requestType);
        __QUOTE_SUBMIT_LOCK = true;
        try {
        let isValid = true;
        document.querySelectorAll('.quote-item .orderName').forEach(input => { if (!input.value.trim()) { isValid = false; input.focus(); } });
        if (!isValid) { showToast('각 견적 항목의 품명을 모두 입력해주세요.', 'error'); return; }
        if (blockInvalidCounts()) return;
        const missingBinding = Array.from(document.querySelectorAll('.quote-item')).find(item => !item.querySelector('.bindingType')?.value);
        if (missingBinding) {
            missingBinding.querySelector('.binding-options')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            showToast('제본방식을 선택해 주세요. 제본하지 않으려면 "제본 안함"을 선택해 주세요.', 'error');
            return;
        }
        // 내지 수량과 양면 여부를 마지막으로 검증해 50장 초과 스테플이 저장되지 않게 합니다.
        document.querySelectorAll('.quote-item').forEach(refreshStapleAvailability);
        const missingStaplePosition = Array.from(document.querySelectorAll('.quote-item')).find(item =>
            item.querySelector('.stapleEnabled')?.checked && !item.querySelector('.staplePosition')?.value);
        if (missingStaplePosition) {
            missingStaplePosition.querySelector('.staple-position-options')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            showToast('스테플 위치(세로좌상 또는 가로좌상)를 선택해 주세요.', 'error');
            return;
        }

        const validation = validateUploadFiles(DOMElements.attachmentsInput?.files);
        if (!validation.ok) { showToast(validation.message,'error'); return; }
        calculateQuote();
        if (blockUnpricedOrder(requestType)) return;

        // ✅ 관리자 수정 모드(edit=1&adminEdit=1): 접수정보 입력 모달 없이 바로 '수정' 저장
        // - 기존 문서의 고객 정보(회원/비회원)를 그대로 사용하여 새 접수가 생성되지 않게 함
        if (editState.enabled && editState.quoteId && __isAdminEditMode()) {
            try {
                const targetRef = doc(db, "quotes", editState.quoteId);
                const snap = await getDoc(targetRef);
                if (snap.exists()) {
                    const ex = snap.data() || {};
                    if (ex.isGuest === true || ex.userId === 'guest' || ex.userId === 'GUEST') {
                        await submitQuoteRequest(null,
                            ex.guestName || ex.ordererName || '',
                            ex.guestContact || ex.ordererContact || '',
                            ex.ordererCompany || '',
                            { isGuest: true, guestLookupKey: ex.guestLookupKey || null, guestContactRaw: ex.guestContactRaw || null, guestPwLast4: ex.guestPwLast4 || '' }
                        );
                    } else {
                        await submitQuoteRequest(auth.currentUser,
                            ex.ordererName || '',
                            ex.ordererContact || '',
                            ex.ordererCompany || '',
                            { isGuest: false }
                        );
                    }
                    return;
                }
            } catch(e) {
                // fallthrough to modal (should not normally happen)
            }
        }


        // ✅ 수정 모드(회원)라면: 접수정보 입력 모달 없이 바로 '수정 저장' (기존 고객 정보 유지)
        try {
            if (editState.enabled && editState.quoteId && currentUser && !currentUser.isAnonymous && !__isAdminEditMode()) {
                const targetRef = doc(db, "quotes", editState.quoteId);
                const snap = await getDoc(targetRef);
                if (snap.exists()) {
                    const ex = snap.data() || {};
                    await submitQuoteRequest(auth.currentUser,
                        (ex.ordererName || ''),
                        (ex.ordererContact || ''),
                        (ex.ordererCompany || ''),
                        { isGuest: false }
                    );
                    return;
                }
            }
        } catch (e) {
            // fallthrough
        }

        // ✅ 비회원(익명 로그인) 상태라면: 정보가 이미 저장돼 있으면 모달 없이 바로 접수/수정
        try {
            const guestSession = readGuestSubmitSession();
            // 비회원(익명) 로그인 상태이고, 필수 정보가 있으면 바로 진행
            if ((!currentUser || currentUser.isAnonymous) && guestSession.lookupKey && guestSession.name && guestSession.contact) {
                // 새 접수는 본인 정보가 맞는지 확인합니다. 기존 견적 수정은 이미 정해진 주문자를 그대로 씁니다.
                if (!editState.enabled) {
                    const choice = await confirmSavedGuest({ name: guestSession.name, contact: guestSession.contact, requestType });
                    if (!choice) return;
                    if (choice === 'other') { openGuestForm(); return; }
                }
                await ensureGuestAuth();
                await submitQuoteRequest(null, guestSession.name, guestSession.contact, '', {
                    isGuest: true,
                    guestLookupKey: guestSession.lookupKey,
                    guestContactRaw: guestSession.contactForSubmission,
                });
                return;
            }
        } catch(e) {}



        // ✅ 회원(로그인) 상태 + 신규 접수(수정모드 아님)라면: 접수정보 입력 모달 없이 바로 접수
        // - 회원 접수 버튼을 한번 더 누르지 않도록 UX 개선
        try {
            if (!editState.enabled && currentUser && !currentUser.isAnonymous && !__isAdminEditMode()) {
                const ordererName = currentUser.name || '사용자';
                let ordererContact = pickContactFromUserData(currentUser) || currentUser.contact || '';
                if (!ordererContact) { ordererContact = await resolveMemberContact(currentUser.uid); }
                if (!ordererContact) ordererContact = '연락처 없음';
                const __rid = (localStorage.getItem('autoSubmitBookRequestId') || null);
                    await submitQuoteRequest(currentUser, ordererName, ordererContact, '', { isGuest: false, forceDocId: __rid });
                    try { if (__rid) { localStorage.removeItem('autoSubmitBookRequestId'); } } catch(e) {}
                return;
            }
        } catch(e) {}


DOMElements.signupModal.classList.remove('hidden');
        try {
            if (currentUser && !currentUser.isAnonymous) {
                setModalTab('member');
                if (DOMElements.memberStatusText) {
                    DOMElements.memberStatusText.textContent = `${(__isAdminEditMode() ? '관리자님' : (__displayNameForHeader(currentUser) + '님'))}으로 접수합니다.`;
                    DOMElements.memberGoLoginBtn.classList.add('hidden');
                    DOMElements.memberSubmitBtn.classList.remove('hidden');
                }
            } else {
                setModalTab('guest');
                if (DOMElements.memberStatusText) {
                     DOMElements.memberStatusText.textContent = '회원 접수는 로그인 후 이용 가능합니다.';
                     DOMElements.memberGoLoginBtn.classList.remove('hidden');
                     DOMElements.memberSubmitBtn.classList.add('hidden');
                }
            }
        } catch(e) {}
    
        } finally {
            __QUOTE_SUBMIT_LOCK = false;
        }
}

    // ── Firestore 견적 문서 저장 ─────────────────────────────
    // 실제 Firestore 에 접수 데이터를 저장하고 완료 처리합니다.
    // 신규: addDoc / 수정: updateDoc / 관리자 수정: updateDoc + diff 메시지
    async function submitQuoteRequest(user, ordererName, ordererContact, ordererCompany = '', opts = {}) {
        if (!studioAttachmentReady('book',document.getElementById('quote-attachments'))) { showToast('인쇄 스튜디오 PDF를 첨부하거나 임시 파일을 취소한 뒤 접수해 주세요.','error'); return; }
        const isGuest = !!opts.isGuest && (!user || opts.forceGuest === true);
        let guestLookupKey = opts.guestLookupKey || null;
        const normalizedContact = (ordererContact || '').toString().replace(/[^0-9]/g, '');

        // ✅ 비회원 '수정' 모드에서는, 기존 문서의 비회원 식별값을 그대로 사용하면 되므로
        //    다시 이름/연락처를 입력하지 않아도 저장 가능하도록 fallback 처리
        if (isGuest && editState.enabled && editState.quoteId && (!guestLookupKey || !ordererName || !normalizedContact)) {
            try {
                const targetRef = doc(db, "quotes", editState.quoteId);
                const snap = await getDoc(targetRef);
                if (snap.exists()) {
                    const ex = snap.data() || {};
                    guestLookupKey = guestLookupKey || ex.guestLookupKey || null;

                    // 기존 값이 있으면 우선 사용
                    if (!ordererName) ordererName = ex.guestName || ex.ordererName || '';
                    if (!ordererContact) ordererContact = ex.guestContact || ex.ordererContact || '';
                }
            } catch (e) {}
        }

        if (!isGuest && (!user || !user.uid)) { showToast('사용자 정보가 없어 접수할 수 없습니다.', 'error'); return false; }
        if (isGuest && (!guestLookupKey || !ordererName || !String(ordererContact || '').replace(/[^0-9]/g, ''))) { showToast('비회원 정보가 올바르지 않습니다.', 'error'); return false; }
        // ✅ 혹시 로그인/복원 타이밍으로 계산값이 비어있으면 한 번 더 계산 시도
        if (Object.keys(lastCalculatedQuote).length === 0 || lastCalculatedQuote.finalPrice === undefined) {
            try { calculateQuote(); } catch(e) {}
        }

        if (Object.keys(lastCalculatedQuote).length === 0 || lastCalculatedQuote.finalPrice === undefined) { 
            showToast('견적 정보가 계산되지 않았습니다. 다시 시도해주세요.', 'error'); 
            return false; 
        }
        if (blockInvalidCounts() || blockUnpricedOrder(opts.requestType || pendingRequestType)) return false;

        // Firestore requires guestUid to equal the authenticated request UID.
        // Resolve anonymous auth before constructing the quote payload.
        let guestAuthUser = null;
        if (isGuest) {
            try {
                guestAuthUser = await ensureGuestAuth();
                if (!guestAuthUser?.uid) throw new Error('Missing guest UID');
            } catch (error) {
                console.warn('[quote-book] guest authentication failed:', error);
                showToast('비회원 접수를 위한 인증에 실패했습니다. 다시 시도해 주세요.', 'error');
                return false;
            }
        }

        const allItemsData = serializeQuoteItems(document.querySelectorAll('.quote-item'), 'submission');
        
        const quoteRequestData = buildQuoteRequestData({
            calculatedQuote: lastCalculatedQuote,
            userId: user ? user.uid : null,
            isGuest,
            ordererName,
            ordererContact,
            normalizedContact,
            ordererCompany,
            guestLookupKey,
            guestContactRaw: opts.guestContactRaw || null,
            guestContactHyphen: formatPhoneHyphen(normalizedContact) || null,
            guestUid: isGuest ? guestAuthUser.uid : null,
            createdAt: Timestamp.now(),
            breakdownHtml: DOMElements.priceBreakdownEl.innerHTML,
            allItemsData,
            requestType: opts.requestType || pendingRequestType,
            automaticallyPriced: hasAutomaticEstimatePrice(lastCalculatedQuote.finalPrice),
        });

        try {
            const submitBtn = DOMElements.submitQuoteBtn;
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i>처리 중...';
            
            

// ✅ Idempotent create (prevents duplicate submissions when auto-submit triggers twice)
const __forceDocId = (opts && opts.forceDocId) ? String(opts.forceDocId) : null;
async function __createNewQuoteDoc(data){
    if(__forceDocId){
        // ✅ Idempotent write without requiring read permission.
        // Calling setDoc twice with the same docId will NOT create duplicates.
        const ref = doc(db, "quotes", __forceDocId);
        await setDoc(ref, data, { merge: true });
        return { id: ref.id, existed: false };
    }
    const newRef = await addDoc(collection(db, "quotes"), data);
    return { id: newRef.id, existed: false };
}
let savedDocId = null;
            let existingAttachments = [];

            // 수정 모드: 기존 문서 업데이트 / 일반 모드: 새 문서 생성
            if (editState.enabled && editState.quoteId) {
                savedDocId = editState.quoteId;
                const targetRef = doc(db, "quotes", savedDocId);
                const snap = await getDoc(targetRef);
                if (snap.exists()) {
                    const existing = snap.data() || {};
                    existingAttachments = existing.attachments || [];

                    // 고객 수정 잠금: Firestore Rules와 동일하게 "접수완료"일 때만 고객 수정 허용 (관리자 예외)
                    if (!__isAdminEditMode() && (existing.status !== '접수완료')) {
                        showToast(`현재 상태(${existing.status || '-'})에서는 수정이 불가합니다. (접수완료 상태에서만 수정 가능)`, 'error');
                        throw new Error('CUSTOMER_EDIT_LOCKED');
                    }

                    // 진행중 상태/소유권/읽음 상태 보존 규칙은 순수 helper에서 생성합니다.
                    const payload = buildQuoteUpdatePayload({
                        quoteRequestData,
                        existing,
                        isAdminEditMode: __isAdminEditMode(),
                        adminEditFlag: editState.adminEdit,
                        updatedAt: Timestamp.now(),
                        lastEditedAt: Timestamp.now(),
                    });
payload.receiptNo = existing.receiptNo || payload.receiptNo || await generateReceiptNo();
const diffText = editState.adminEdit ? '관리자가 견적을 수정했습니다.' : '견적이 수정되었습니다.';
                    await updateDoc(targetRef, payload);
                    try {
                        await addDoc(collection(db, `quotes/${savedDocId}/messages`), {
                            sender: editState.adminEdit ? 'admin' : 'customer',
                            timestamp: serverTimestamp(),
                            text: diffText,
                            type: 'system'
                        });
                    } catch(e) { console.warn('diff message failed', e); }
} else {
                    // 문서가 없으면 새로 생성
                    // 접수번호가 없으면 생성

                    if (!quoteRequestData.receiptNo) quoteRequestData.receiptNo = await generateReceiptNo();

                    const created = await __createNewQuoteDoc(quoteRequestData);
                    savedDocId = created.id;
                    if(created.existed){ console.warn('Duplicate auto-submit prevented (existing doc)', savedDocId); }
                    editState.enabled = false;
                    editState.quoteId = null;
                }
            } else {
                // 접수번호가 없으면 생성

                if (!quoteRequestData.receiptNo) quoteRequestData.receiptNo = await generateReceiptNo();

                const created = await __createNewQuoteDoc(quoteRequestData);
                    savedDocId = created.id;
                    if(created.existed){ console.warn('Duplicate auto-submit prevented (existing doc)', savedDocId); }
            }

            // 여기부터는 주문이 이미 저장된 상태입니다. 다시 접수하지 않고 남은 일만 처리합니다.
            orderSaved = true;
            const fileResult = await sendOrderFiles({
                files: DOMElements.attachmentsInput?.files || [],
                existing: existingAttachments,
                uploadOne: async (file) => {
                    const path = `quotes/${savedDocId}/attachments/${uniqueUploadName(safeUploadName(file.name))}`;
                    const r = storageRef(storage, path);
                    await uploadBytes(r, file);
                    const url = await getDownloadURL(r);
                    return { name: file.name, url, path, size: file.size, type: file.type || '' };
                },
                saveAttachments: (attachments) => updateDoc(doc(db, "quotes", savedDocId), { attachments }),
            });
            if (fileResult.uploaded && fileResult.complete && hasStudioHandoff('book')) {
                try { await clearStudioHandoff('book'); } catch (error) { console.warn('임시 파일 정리 실패', error); }
            }

            const tempStorageKey = getTempStorageKey();
            if (tempStorageKey) localStorage.removeItem(tempStorageKey);
            
            if(isGuest && guestLookupKey) {
                const pwLast4 = (normalizedContact || '').slice(-4);
                const contactRaw = (opts.guestContactRaw || '').toString().trim();
                let legacyKey = null;
                try { if (contactRaw) legacyKey = await sha256Hex(`${ordererName}|${contactRaw}|${pwLast4}`); } catch(e) {}

                persistGuestSessionAfterSubmit({
                    guestLookupKey,
                    legacyKey,
                    ordererName,
                    normalizedContact,
                    contactRaw,
                    pwLast4,
                });
            }

            if (DOMElements.attachmentsInput) DOMElements.attachmentsInput.value = '';
            if (DOMElements.attachmentsList) DOMElements.attachmentsList.innerHTML = '';
            const wasEstimateRequest = quoteRequestData.requestType === 'estimate';
            try { localStorage.removeItem('pendingRequestTypeBook'); } catch (e) {}
            const returnToAdmin = editState.enabled && !!editState.quoteId && editState.adminEdit;
            const destination = resolveQuoteSaveDestination({
                adminEdit: editState.adminEdit,
                editingExisting: editState.enabled && !!editState.quoteId,
                isGuest
            });
            // 이미 계산된 금액을 가진 신규 견적은 관리자 승인 없이 즉시 주문 전환할 수 있습니다.
            // 주문으로의 전환은 새 문서를 만들지 않고 기존 견적 ID를 트랜잭션으로 변경합니다.
            if (wasEstimateRequest && !editState.enabled && !returnToAdmin && savedDocId) {
                const quoteIdForConversion = savedDocId;
                const shownPrice = Number(quoteRequestData.finalPrice);
                const ready = quoteRequestData.estimateStatus === 'completed';
                showEstimateCompletedLayer({
                    total: shownPrice,
                    ready,
                    mypageUrl: destination,
                    onConvert: () => convertSavedEstimateToOrder({
                        db, doc, runTransaction, serverTimestamp,
                        quoteId: quoteIdForConversion,
                        shownPrice,
                    }),
                });
                return true;
            }
            const doneMessage = returnToAdmin ? '관리자 견적 수정이 저장되었습니다.' : (editState.enabled ? '견적이 수정되었습니다.' : '주문이 접수되었습니다.');
            showToast(fileResult.complete ? doneMessage : `${doneMessage} 남은 파일은 주문 조회에서 보내 주세요.`, 'success');
            setTimeout(() => {
                 window.location.href = destination;
            }, 1500);
            return true;

        } catch (error) {
            console.error("Failed to save quote request: ", error);
            if (orderSaved) {
                // 주문은 저장됐고 화면 정리만 실패했습니다. 다시 접수하게 하지 않고 주문 조회로 보냅니다.
                showToast('접수되었습니다. 주문 조회로 이동합니다.', 'success');
                setTimeout(() => { window.location.href = 'mypage.html'; }, 1500);
                return true;
            }
            if (error.code === 'permission-denied') {
                // ✅ 자동접수 플로우에서 중복 트리거/동시 호출이 발생하면
                //    1회는 정상 접수되고, 나머지는 권한/경합 오류로 실패할 수 있습니다.
                //    이 경우 사용자에게 '권한 없음' 토스트를 띄우지 않습니다.
                try {
                    const rid = (opts && opts.forceDocId) ? String(opts.forceDocId) : null;
                    const inflight = sessionStorage.getItem('autoSubmitBookInFlight');
                    const done = sessionStorage.getItem('autoSubmitBookDone');
                    const consumed = sessionStorage.getItem('__AUTO_SUBMIT_BOOK_CONSUMED');
                    if (rid && (done === rid || inflight === rid || consumed === '1')) {
                        return; // 조용히 종료
                    }
                } catch(e) {}
                showToast('접수 권한이 없습니다.', 'error');
            } else {
                showToast('접수 중 오류가 발생했습니다. 다시 시도해주세요.', 'error');
            }
            return false;
        } finally {
            // 견적 완료 레이어가 표시되더라도 기본 주문접수 버튼이 회전 아이콘으로 남지 않게 합니다.
            // 저장이 끝난 주문은 화면이 넘어갈 때까지 다시 누를 수 없습니다.
            DOMElements.submitQuoteBtn.disabled = orderSaved;
            DOMElements.submitQuoteBtn.innerHTML = editState.enabled
                ? (editState.adminEdit ? '<i class="fas fa-pen-to-square mr-2"></i>관리자 수정 저장' : '<i class="fas fa-pen-to-square mr-2"></i>견적 수정')
                : '주문 접수 및 작업 요청';
        }
    }

    
        // --- User menu ---
        const userMenuBtn = document.getElementById('user-menu-btn');
        const userMenuModal = document.getElementById('userMenuModal');
        const closeUserMenuBtn = document.getElementById('closeUserMenuBtn');
        const userMenuStatus = document.getElementById('userMenuStatus');
        const userMenuGoMyPageBtn = document.getElementById('userMenuGoMyPageBtn');
        const userMenuGoLoginBtn = document.getElementById('userMenuGoLoginBtn');
        const userMenuLogoutBtn = document.getElementById('userMenuLogoutBtn');
        const userMenuGuestLookupBtn = document.getElementById('guest-lookup-open');

        function renderUserMenu() {
            if (!userMenuStatus) return;

            if (currentUser && !currentUser.isAnonymous) {
                userMenuStatus.textContent = `${(__isAdminEditMode() ? '관리자님' : (__displayNameForHeader(currentUser) + '님'))}으로 이용 중입니다.`;
                userMenuGoMyPageBtn?.classList.remove('hidden');
                userMenuLogoutBtn?.classList.remove('hidden');
                userMenuGoLoginBtn?.classList.add('hidden');
                userMenuGuestLookupBtn?.classList.add('hidden');
                return;
            }
            const { guestName, hasGuestSession } = readGuestMenuSession();

            if (hasGuestSession) {
                userMenuStatus.innerHTML = guestName
                    ? `<span class="font-bold text-slate-800">${sanitizeHTML(guestName)}</span>님 (비회원)<br><span class="text-xs text-slate-400">주문 조회 중입니다.</span>`
                    : '<span class="font-bold text-slate-800">비회원</span>으로 이용 중입니다.<br><span class="text-xs text-slate-400">주문 조회/접수 세션이 유지되고 있어요.</span>';

                userMenuGoMyPageBtn?.classList.remove('hidden');
                userMenuLogoutBtn?.classList.remove('hidden');
                userMenuGoLoginBtn?.classList.add('hidden');
                userMenuGuestLookupBtn?.classList.add('hidden');
                return;
            }

            userMenuStatus.innerHTML = '<span class="font-bold text-slate-800">방문자</span>님 환영합니다.<br><span class="text-xs text-slate-400">로그인 후 더 많은 기능을 이용해보세요.</span>';

            userMenuGoMyPageBtn?.classList.add('hidden');
            userMenuLogoutBtn?.classList.add('hidden');
            userMenuGoLoginBtn?.classList.remove('hidden');
            userMenuGuestLookupBtn?.classList.remove('hidden');
        }

        function openUserMenu() {
            renderUserMenu();
            userMenuModal?.classList.remove('hidden');
            userMenuModal?.classList.add('flex');
        }
        function closeUserMenu() {
            userMenuModal?.classList.add('hidden');
            userMenuModal?.classList.remove('flex');
        }
        
        function setModalTab(which) {
            if (which === 'member') {
                DOMElements.guestTab?.classList.add('hidden');
                DOMElements.memberTab?.classList.remove('hidden');
                DOMElements.tabMemberBtn?.classList.add('bg-brand-600','text-white', 'shadow-md');
                DOMElements.tabMemberBtn?.classList.remove('text-slate-500', 'hover:text-slate-700');
                DOMElements.tabGuestBtn?.classList.remove('bg-white','text-brand-700', 'shadow-sm');
                DOMElements.tabGuestBtn?.classList.add('text-slate-500', 'hover:text-slate-700');
            } else {
                DOMElements.memberTab?.classList.add('hidden');
                DOMElements.guestTab?.classList.remove('hidden');
                DOMElements.tabGuestBtn?.classList.add('bg-white','text-brand-700', 'shadow-sm');
                DOMElements.tabGuestBtn?.classList.remove('text-slate-500', 'hover:text-slate-700');
                DOMElements.tabMemberBtn?.classList.remove('bg-brand-600','text-white', 'shadow-md');
                DOMElements.tabMemberBtn?.classList.add('text-slate-500', 'hover:text-slate-700');
            }
        }

        userMenuBtn?.addEventListener('click', openUserMenu);
        closeUserMenuBtn?.addEventListener('click', closeUserMenu);
        userMenuModal?.addEventListener('click', (e) => { if (e.target === userMenuModal) closeUserMenu(); });

        userMenuGoMyPageBtn?.addEventListener('click', () => { const _k = getGuestMyPageLookupKey(); location.href = _k ? 'mypage.html?guest=1' : 'mypage.html'; });
        userMenuGoLoginBtn?.addEventListener('click', () => {
            // 상단 메뉴에서 로그인할 경우 autoSubmitBook 플래그가 설정되지 않으면
            // "입력 후 로그인했는데 접수 안됨" 증상이 발생할 수 있음.
            // 작성중인 초안이 있으면 로그인 후 자동접수를 트리거한다.
            try {
                try { saveFormData(); } catch(e) {}

                const anonKey = 'multiQuoteFormData_anonymous';
                const hasDraft = !!localStorage.getItem(anonKey)
                    || !!sessionStorage.getItem(__LAST_QUOTE_CACHE_KEY_BOOK)
                    || !!localStorage.getItem(__LAST_QUOTE_CACHE_KEY_BOOK);

                localStorage.setItem('postLoginRedirect', 'quote-book.html');
                if (hasDraft && !hasStudioHandoff('book')) {
                    if(!hasStudioHandoff('book'))localStorage.setItem('autoSubmitBook', 'true');else localStorage.removeItem('autoSubmitBook');
                    
                    try { sessionStorage.removeItem('__AUTO_SUBMIT_BOOK_CONSUMED'); } catch(e) {}
                    try { sessionStorage.removeItem('__AUTO_SUBMIT_BOOK_LOCK'); } catch(e) {}
// auto-submit idempotency token
                    if (!localStorage.getItem('autoSubmitBookRequestId')) {
                        const rid = `BOOKAUTO_${Date.now()}_${Math.floor(Math.random()*900000)+100000}`;
                        localStorage.setItem('autoSubmitBookRequestId', rid);
                    }
                }
            } catch(e) {}
            location.href = 'index.html';
        });
	    userMenuLogoutBtn?.addEventListener('click', async () => {
	        await window.hardLogout('index.html');
	    });

    // ── 이벤트 바인딩 ─────────────────────────────────────────
    // 옵션 선택 변경, 버튼 클릭, 파일 선택 등 모든 인터랙션 이벤트를 등록합니다.
    function setupEventListeners() {
        const closeBtn = document.getElementById('close-image-preview-btn');
        const modal = document.getElementById('image-preview-modal');
        if (closeBtn && modal) {
            closeBtn.addEventListener('click', closeImagePreview);
            modal.addEventListener('click', (e) => { if (e.target === modal) closeImagePreview(); });
        }
        DOMElements.form.addEventListener('input', event => {
            const section = event.target.closest?.('.inner-section');
            if (section && event.target.matches('.innerPaperType, .innerPrintType')) delete section.dataset.legacyPrint;
        });
        DOMElements.form.addEventListener('input', calculateAndSave);
        if (DOMElements.attachmentsInput) {
            DOMElements.attachmentsInput.addEventListener('change', renderAttachmentsList);
        }
        if (!editState.enabled && !new URLSearchParams(location.search).has('edit')) {
            mountPdfAuto({
                root: document.getElementById('pdf-auto'),
                attachments: DOMElements.attachmentsInput,
                getItems: () => Array.from(document.querySelectorAll('.quote-item')),
                apply: applyPdfPlan,
            });
        }
        mountCoverMaker({ form: DOMElements.form, attachments: DOMElements.attachmentsInput, readItem: item => serializeQuoteItems([item])[0] });
        DOMElements.addQuoteItemBtn.addEventListener('click', () => createNewQuoteItem());
        DOMElements.submitQuoteBtn.addEventListener('click', () => handleQuoteSubmit('order'));
        DOMElements.quoteOnlyBtn?.addEventListener('click', async () => {
            if (__QUOTE_SUBMIT_LOCK) return;
            const choice = editState.enabled ? 'estimate' : await confirmEstimateIntent();
            if (choice) await handleQuoteSubmit(choice);
        });
        DOMElements.resetFormBtn.addEventListener('click', async () => {
            const confirmed = await showConfirmation('새로 작성', '정말 모든 내용을 지우고 새로 작성하시겠습니까?');
            if (confirmed) { resetFormAndStorage(); }
        });
        DOMElements.quoteItemsContainer.addEventListener('click', (e) => {
            const genericPreviewBtn = e.target.closest('[data-preview-category]');
            if (genericPreviewBtn) {
                const categoryKey = genericPreviewBtn.getAttribute('data-preview-category');
                const specKey = genericPreviewBtn.getAttribute('data-preview-speckey') || '';
                const selectedSelector = genericPreviewBtn.getAttribute('data-preview-selected') || '';
                let selectedKey = '';
                if (selectedSelector) {
                    selectedKey = genericPreviewBtn.closest('.quote-item, .inner-section, body')?.querySelector(selectedSelector)?.value || '';
                }
                const titlePrefix = genericPreviewBtn.getAttribute('data-preview-title') || '';
                openCategoryPreview({ categoryKey, specKey: specKey || null, selectedKey: selectedKey || null, titlePrefix });
                return;
            }
            if (e.target.closest('.remove-inner-section-btn')) { e.target.closest('.inner-section').remove(); calculateAndSave(); }
            const coverBtn = e.target.closest('.cover-paper-preview-btn');
            if (coverBtn) {
                const item = coverBtn.closest('.quote-item');
                const v = item?.querySelector('.coverPaperType')?.value;
                openCategoryPreview({ categoryKey: 'coverPaper', specKey: 'coverPaperType', selectedKey: v, titlePrefix: '표지' });
                return;
            }
            const innerBtn = e.target.closest('.inner-paper-preview-btn');
            if (innerBtn) {
                const section = innerBtn.closest('.inner-section');
                const v = section?.querySelector('.innerPaperType')?.value;
                openCategoryPreview({ categoryKey: 'innerPaper', specKey: 'innerPaperType', selectedKey: v, titlePrefix: '내지' });
                return;
            }
            const bindingImg = e.target.closest('.binding-preview-thumb');
            if (bindingImg) {
                const key = bindingImg.getAttribute('data-binding-key');
                openCategoryPreview({ categoryKey: 'binding', specKey: 'bindingType', selectedKey: key, titlePrefix: '제본' });
                return;
            }
        });
        DOMElements.closeSignupModalBtn.addEventListener('click', () => { DOMElements.signupModal.classList.add('hidden'); });
        
        DOMElements.signupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const form = e.target;
            const button = form.querySelector('button[type="submit"]');
            if (!button || button.disabled) return;
            const buttonText = button.querySelector('.btn-text');
            const spinner = button.querySelector('.fa-spinner');
            const name = (form.querySelector('#signup-name')?.value || '').trim();
            const contactRaw = (form.querySelector('#signup-contact')?.value || '').trim();
            const contact = contactRaw.replace(/[^0-9]/g, '');
            if (!name || (contact.length !== 10 && contact.length !== 11)) {
                showToast('이름과 올바른 연락처(10~11자리)를 입력해 주세요.', 'error');
                return;
            }
            // 입력 미완료 시에는 로딩 표시를 켜지 않습니다.
            const setBusy = on => {
                button.disabled = on;
                button.setAttribute('aria-busy', on ? 'true' : 'false');
                buttonText?.classList.toggle('hidden', on);
                spinner?.classList.toggle('hidden', !on);
                if (spinner) spinner.style.display = on ? 'inline-block' : 'none';
            };
            setBusy(true);
            try {
                const pwLast4 = contact.slice(-4);
                const guestLookupKey = await sha256Hex(`${name}|${contact}|${pwLast4}`);
                const success = await submitQuoteRequest(null, name, contact, '', {
                    isGuest: true, guestLookupKey, guestContactRaw: contactRaw
                });
                // 저장 실패 시 입력창을 유지하여 고객이 재시도할 수 있게 합니다.
                if (success) DOMElements.signupModal.classList.add('hidden');
            } catch (error) {
                console.error('Guest quote submit failed:', error);
                showToast('접수 중 오류가 발생했습니다. 다시 시도해 주세요.', 'error');
            } finally {
                setBusy(false);
            }
        });

        document.getElementById('signup-contact')?.addEventListener('input', (e) => {
            e.target.value = formatContact(e.target.value);
            try {
                const digits = (e.target.value || '').replace(/[^0-9]/g, '');
                // 비회원 비밀번호는 '연락처 끝 4자리' 정책.
                // 입력 중간(예: 010-1234) 단계에서 '1234'가 비번으로 보이면 혼동되므로,
                // 전화번호가 충분히 완성된 길이(10~11자리)일 때만 자동 입력한다.
                const isCompletePhone = (digits.length === 10 || digits.length === 11);
                const last4 = isCompletePhone ? digits.slice(-4) : '';
                const pwEl = document.getElementById('signup-password');
                if (pwEl) pwEl.value = last4;
            } catch(err) {}
        });
        
        DOMElements.tabGuestBtn?.addEventListener('click', () => setModalTab('guest'));
        DOMElements.tabMemberBtn?.addEventListener('click', () => setModalTab('member'));
        
        DOMElements.memberGoLoginBtn?.addEventListener('click', () => {
            saveFormData();
            localStorage.setItem('postLoginRedirect', 'quote-book.html');
            if(!hasStudioHandoff('book'))localStorage.setItem('autoSubmitBook', 'true');else localStorage.removeItem('autoSubmitBook');
            
                    try { sessionStorage.removeItem('__AUTO_SUBMIT_BOOK_CONSUMED'); } catch(e) {}
                    try { sessionStorage.removeItem('__AUTO_SUBMIT_BOOK_LOCK'); } catch(e) {}
// ✅ auto-submit idempotency token (prevents duplicate submissions across reloads)
            try {
                if (!localStorage.getItem('autoSubmitBookRequestId')) {
                    const rid = `BOOKAUTO_${Date.now()}_${Math.floor(Math.random()*900000)+100000}`;
                    localStorage.setItem('autoSubmitBookRequestId', rid);
                }
            } catch(e) {}
            location.href = 'index.html';
        });

        DOMElements.memberSubmitBtn?.addEventListener('click', async (e) => {
            if (!currentUser) return;
            const btn = e.currentTarget;
            const spinner = btn.querySelector('.fa-spinner');
            btn.disabled = true;
            spinner?.classList.remove('hidden');
            try {
                const ordererName = currentUser.name || '사용자';
                let ordererContact = pickContactFromUserData(currentUser) || currentUser.contact || '';
                if (!ordererContact) { ordererContact = await resolveMemberContact(currentUser.uid); }
                if (!ordererContact) ordererContact = '연락처 없음';
                const __rid = (localStorage.getItem('autoSubmitBookRequestId') || null);
                    await submitQuoteRequest(currentUser, ordererName, ordererContact, '', { isGuest: false, forceDocId: __rid });
                    try { if (__rid) { localStorage.removeItem('autoSubmitBookRequestId'); } } catch(e) {}
                closeSignupModal();
            } catch (err) {
                console.error(err);
                showToast('회원 접수 중 오류가 발생했습니다.', 'error');
            } finally {
                btn.disabled = false;
                spinner?.classList.add('hidden');
            }
        });
    }

    // 중복 접수 잠금은 submit-lock.js에서 관리합니다.

    // ── 페이지 초기화 ─────────────────────────────────────────
    // Firebase Auth 상태 확인 → 편집 모드 설정 → 단가 데이터 로드 → 이벤트 바인딩
    async function applySignedInUser(user) {
        currentUser = user;
        if (!user || user.isAnonymous) {
            sessionStorage.removeItem('userName');
            document.getElementById('guest-lookup-open')?.classList.remove('hidden');
            DOMElements.tabGuestBtn?.classList.remove('hidden');
            return;
        }
        const userDocSnap = await getDoc(doc(db, "users", user.uid));
        if (!userDocSnap.exists()) return;
        currentUser = { uid: user.uid, ...userDocSnap.data() };
        const name = (currentUser.name || currentUser.displayName || "").trim();
        if (name) sessionStorage.setItem('userName', name);
        // 회원 로그인 상태에서는 비회원 조회와 비회원 탭을 숨깁니다.
        document.getElementById('guest-lookup-open')?.classList.add('hidden');
        DOMElements.tabGuestBtn?.classList.add('hidden');
        DOMElements.guestTab?.classList.add('hidden');
        try { setModalTab('member'); } catch (_) {}
    }

    // 접수 후 뒤로 가기로 돌아오면 새 견적으로 다시 시작합니다.
    window.addEventListener('pageshow', (event) => { if (event.persisted && orderSaved) window.location.reload(); });

    let pageStarted = false;
    async function initializePage(user) {
        if (pageStarted) {
            // 접수 중 익명 인증이 완료되거나 다른 탭에서 로그인한 경우입니다.
            // 입력 중인 견적과 버튼 연결은 그대로 두고 사용자 정보만 바꿉니다.
            await applySignedInUser(user);
            window.updateAuthLabels?.();
            return;
        }
        pageStarted = true;
        currentUser = user;
        // 로그인 전환 직후 initializePage가 중복 호출되는 경우가 있어
        // autoSubmitBook은 페이지 1회 로드당 1번만 소비하도록 가드한다.
        const __shouldAutoSubmitBook = (
            localStorage.getItem('autoSubmitBook') === 'true'
            && !hasStudioHandoff('book')
            && sessionStorage.getItem('__AUTO_SUBMIT_BOOK_CONSUMED') !== '1'
        );
        if (__shouldAutoSubmitBook) {
            try { sessionStorage.setItem('__AUTO_SUBMIT_BOOK_CONSUMED', '1'); } catch(e) {}
            localStorage.removeItem('autoSubmitBook');
        }
        try {
            await applySignedInUser(user);

            await loadUnitPriceConfig();
            await loadImagePreviews();
            setupEventListeners();
            applyImagePreviewsToUI();

            // ✅ 회원 로그인 전환 후 자동 접수: 단가표/이미지 로드 완료 뒤에 복원+계산 후 접수
            if (__shouldAutoSubmitBook) {

                const anonKey = 'multiQuoteFormData_anonymous';
                const userKey = getTempStorageKey();

                // 익명(로그인 전) 임시저장 → 회원키로 이관
                if (localStorage.getItem(anonKey) && !localStorage.getItem(userKey)) {
                    localStorage.setItem(userKey, localStorage.getItem(anonKey));
                    localStorage.removeItem(anonKey);
                }

                // 폼 복원 + 재계산(restoreFormData() 내부에서 calculateQuote() 호출)
                await restoreFormData();

                // 계산 캐시도 즉시 저장(혹시 모를 리로드 대비)
                writeLastQuoteCache(lastCalculatedQuote, __LAST_QUOTE_CACHE_KEY_BOOK);

                showToast('로그인이 확인되어 자동 접수합니다.', 'info');

                if (!currentUser) { showToast('사용자 정보가 없어 자동 접수할 수 없습니다.', 'error'); return; }

                const ordererName = currentUser.name || '사용자';
                let ordererContact = pickContactFromUserData(currentUser) || currentUser.contact || '';
                if (!ordererContact) { ordererContact = await resolveMemberContact(currentUser.uid); }
                if (!ordererContact) ordererContact = '연락처 없음';

                closeSignupModal();

                // 중복 접수 방지 락
                if (!acquireBookSubmitLock()) {
                    return;
                }
                try {
                    const __rid = (localStorage.getItem('autoSubmitBookRequestId') || null);
                    await submitQuoteRequest(currentUser, ordererName, ordererContact, '', { isGuest: false, forceDocId: __rid });
                    try { if (__rid) { localStorage.removeItem('autoSubmitBookRequestId'); } } catch(e) {}
                } finally {
                    releaseBookSubmitLock();
                }
            }

            
            const quoteToReload = localStorage.getItem('quoteToReload');
            if (quoteToReload) {
                localStorage.removeItem('quoteToReload');
                try {
                    const reloadState = parseQuoteReloadPayload(quoteToReload);
                    const items = reloadState.items || [];

                    if (reloadState.editEnabled && reloadState.quoteId) {
                        editState.enabled = true;
                        editState.quoteId = reloadState.quoteId;
                        document.getElementById('pdf-auto').hidden = true;
                        if (DOMElements.quoteOnlyBtn) DOMElements.quoteOnlyBtn.hidden = true;
                        if (DOMElements.submitQuoteBtn) {
                            DOMElements.submitQuoteBtn.innerHTML = editState.adminEdit ? '<i class="fas fa-pen-to-square mr-2"></i>관리자 수정 저장' : '<i class="fas fa-pen-to-square mr-2"></i>견적 수정';
                        }
                        try {
                            if (reloadState.guestRestore) restoreGuestSessionFromReload(reloadState.guestRestore);
                        } catch(err) {}
                    }

                    DOMElements.quoteItemsContainer.innerHTML = '';
                    quoteItemCounter = 0;
                    (items || []).forEach(itemData => createNewQuoteItem(itemData));
                    applyImagePreviewsToUI();
                    showToast(editState.enabled ? '수정할 견적 내역을 불러왔습니다.' : '견적 내역을 불러왔습니다.', 'success');
                } catch (e) {
                    createNewQuoteItem();
                }
            } else {
                createNewQuoteItem();
                checkForTempData();
                applyImagePreviewsToUI();
            }
            calculateQuote();
            DOMElements.loadingOverlay.classList.add('hidden');
            DOMElements.mainContent.classList.remove('hidden');
            try { clearTimeout(initTimeout); } catch(e) {}
        } catch (error) {
            console.error("Initialization failed:", error);
            showToast('페이지 초기화 실패 (새로고침 해주세요)', 'error', 5000);
            DOMElements.loadingOverlay.classList.add('hidden');
            DOMElements.mainContent.classList.remove('hidden');
            try { clearTimeout(initTimeout); } catch(e) {}
        }
        
        // Trigger global header update
        if (window.updateAuthLabels) window.updateAuthLabels();
    }

    const initTimeout = setTimeout(() => {
        if (!DOMElements.loadingOverlay.classList.contains('hidden')) {
            DOMElements.loadingOverlay.classList.add('hidden');
            DOMElements.mainContent.classList.remove('hidden');
            try { clearTimeout(initTimeout); } catch(e) {}
        }
    }, 4500);

	    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            initializePage(null);
            return;
        }
        if (user.isAnonymous) {
            initializePage(null);
            return;
        }
	        // 관리자 계정은 즉시 관리자 페이지로
	        if (await redirectIfAdmin(user)) return;
	        initializePage(user);
    });
    

        // ===== Mobile Navigation =====
        const mobileNavBtn = document.getElementById('mobile-nav-btn');
        const mobileNavModal = document.getElementById('mobileNavModal');
        const closeMobileNavBtn = document.getElementById('closeMobileNavBtn');

        function openMobileNav() {
            if (!mobileNavModal) return;
            mobileNavModal.classList.remove('hidden');
            mobileNavModal.classList.add('flex');
            document.body.style.overflow = 'hidden';
        }
        function closeMobileNav() {
            if (!mobileNavModal) return;
            mobileNavModal.classList.add('hidden');
            mobileNavModal.classList.remove('flex');
            document.body.style.overflow = '';
        }
        mobileNavBtn?.addEventListener('click', openMobileNav);
        closeMobileNavBtn?.addEventListener('click', closeMobileNav);
        mobileNavModal?.addEventListener('click', closeMobileNav);



        // Info edit shortcut (회원 전용)
        const userMenuEditInfoBtn = document.getElementById('userMenuEditInfoBtn');
        userMenuEditInfoBtn?.addEventListener('click', () => {
            window.location.href = 'mypage.html#profile-edit';
        });

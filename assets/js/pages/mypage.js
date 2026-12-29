// ============================================================
// mypage.js — 마이페이지 (비회원 주문 조회/내역 관리) 전체 로직
//
// 주요 기능:
//   - 비회원 세션 확인 (guestLookupKey SHA-256 해시 매칭)
//   - 접수 목록 실시간 조회 및 렌더링
//   - 견적 상세 보기 / 취소 요청
//   - 관리자 메시지 실시간 수신 + 알림음
//   - 파일 업로드/다운로드 (Firebase Storage)
// ============================================================

import { app, auth, db, storage,
         signOut, onAuthStateChanged, signInAnonymously,
         setPersistence, browserSessionPersistence, browserLocalPersistence,
         collection, onSnapshot, query, where, doc, getDoc, updateDoc,
         addDoc, serverTimestamp, orderBy, deleteDoc,
         Timestamp, getDocs, limit, ref, uploadBytesResumable,
         getDownloadURL, deleteObject, runTransaction,
} from "../firebase.js";
import { initHeader } from "../header.js";
import { accountText } from "./shared/company-accounts.js";
import { requestGuestAccess } from "../guest-access-v2.js";
import "../overlays.js";
import "../session.js";
import { validateUploadFiles } from "../file-upload-policy.js";
import { canHold, canResume, changeOrderHold } from "./shared/order-hold.js";
import { renderChatAttachment, renderChatImage, isChatImage, safeChatFileUrl, bindChatImageViewer, syncChatImageViewer, deleteChatAttachment } from "./shared/chat-attachments.js?v=20261126-audit";
import { createChatUploadSession, uniqueUploadName } from "./shared/chat-upload-session.js";
import { escapeHtml, safeFileUrl, normalizeQuote } from "./shared/quote-safety.js";
bindChatImageViewer();

// 페이지 로드 시 공통 헤더 렌더링
// NOTE: mypage.js는 top-level await(아래) 및 session.js(모듈 그래프에 top-level await)를
//       import하는 "비동기 모듈"이라, 본문이 DOMContentLoaded가 이미 발생한 뒤에 평가됩니다.
//       따라서 DOMContentLoaded 리스너만으로는 initHeader가 실행되지 않아 #site-header가
//       빈 채로 남습니다(공통 헤더 누락). readyState를 확인해 이미 로드된 경우 즉시 렌더링합니다.
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => initHeader(""), { once: true });
} else {
  initHeader("");
}

// 인라인 스크립트에서도 auth 접근 가능하도록 전역 등록
try { window.auth = auth; } catch(e) {}
        
        try { window.signOut = signOut; } catch(e) {}
        try { window.signInAnonymously = signInAnonymously; } catch(e) {}
        try { window.onAuthStateChanged = onAuthStateChanged; } catch(e) {}
        try { window.__currentUser = auth.currentUser || null; } catch(e) {}
        try { window.currentUser = auth.currentUser || null; } catch(e) {}

        // SAFE_GUEST_INIT
        const __initialUser = await new Promise((resolve) => {
            const unsub = onAuthStateChanged(auth, (u) => { unsub(); resolve(u || null); });
        });
        if (!__initialUser) {
            await signInAnonymously(auth).catch(() => { /* ignore */ });
        }

        // =========================
        // 공통: 권한(관리자) 라우팅 + 강제 로그아웃
        // =========================
        // ── 관리자 역할 확인 ──────────────────────────────────────
        // 이메일 로그인 회원이 마이페이지 진입 시 관리자인지 확인 (관리자면 admin.html 로 이동)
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
            if (role === 'admin') {
                if (!location.pathname.endsWith('admin.html')) {
                    location.replace('admin.html');
                    return true;
                }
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

        // ==========================================
        // 다운로드 관련 유틸리티 (CORS/Blob/Firebase)
        // ==========================================
        // ── 파일 강제 다운로드 ────────────────────────────────────
        // Firebase Storage URL 을 fetch 로 가져와 Blob 링크로 강제 저장
        async function forceDownload(url, filename = 'download') {
            if (!url) return;
            if (url.startsWith('http://')) url = url.replace('http://', 'https://');
            const encodedFilename = encodeURIComponent(filename);

            if (url.includes('firebasestorage.googleapis.com')) {
                try {
                    const downloadUrl = new URL(url);
                    downloadUrl.searchParams.set('response-content-disposition', `attachment; filename*=UTF-8''${encodedFilename}`);
                    const a = document.createElement('a');
                    a.href = downloadUrl.toString();
                    a.download = filename; 
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    return; 
                } catch (e) { console.warn('URL 변환 실패, 일반 다운로드 시도:', e); }
            }
            try {
                const response = await fetch(url, { mode: 'cors' });
                const blob = await response.blob();
                const blobUrl = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                window.URL.revokeObjectURL(blobUrl);
            } catch (e) { window.open(url, '_blank'); }
        }

        // 클릭 이벤트 리스너 (다운로드)
        document.addEventListener('click', async (e) => {
            const anchor = e.target.closest('a[data-force-download="1"]');
            if (!anchor) return;
            e.preventDefault(); e.stopPropagation();
            let url = anchor.href;
            let filename = anchor.getAttribute('download') || anchor.getAttribute('data-name') || 'download';
            filename = filename.replace(/^\d+_+/, '');
            if (url.startsWith('http://')) url = url.replace('http://', 'https://');
            
            try {
                const response = await fetch(url, { mode: 'cors' });
                if (!response.ok) throw new Error('Network response was not ok');
                const blob = await response.blob();
                const blobUrl = window.URL.createObjectURL(blob);
                const tempLink = document.createElement('a');
                tempLink.href = blobUrl;
                tempLink.download = filename;
                document.body.appendChild(tempLink);
                tempLink.click();
                document.body.removeChild(tempLink);
                window.URL.revokeObjectURL(blobUrl);
            } catch (err) {
                console.warn('Blob 다운로드 실패, 대체 방식 시도:', err);
                if (url.includes('firebasestorage.googleapis.com')) {
                    const urlObj = new URL(url);
                    urlObj.searchParams.set('response-content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
                    url = urlObj.toString();
                }
                window.open(url, '_blank');
            }
        }, { capture: true });

        // 전역 변수
        let currentUser = null;

        let unsubscribeQuotesSnapshot = null;
        let unsubscribeQuotes = null;
        let unsubscribeMessages = null;
        let myQuotesCache = [];
        let currentQuoteId = null;
        let companyInfoCache = null;
        let uploadedFile = null;
        let chatSending = false;
        const chatUpload = createChatUploadSession(path=>deleteObject(ref(storage,path)), error=>console.warn('Unsent chat file cleanup failed',error)); 


        // ── 알림음 재생 시스템 ─────────────────────────────────────
        // 관리자 메시지 도착 시 소리를 재생합니다.
        // 쿨다운으로 연속 재생 방지, 첫 클릭 시 unlockSoundsOnce() 로 잠금 해제
        const __soundCooldown = new Map();
        function safePlay(audioEl, key, cooldownMs = 1800){
            try{
                if(!audioEl) return;
                const k = key || audioEl.id || 'sound';
                const now = Date.now();
                const last = __soundCooldown.get(k) || 0;
                if (now - last < cooldownMs) return;
                __soundCooldown.set(k, now);
                try { audioEl.currentTime = 0; } catch(e) {}
                audioEl.play().catch(()=>{});
            }catch(e){ console.warn('safePlay error:', e); }
        }
        let __soundsUnlockedMypage = false;
        async function unlockSoundsOnce(){
            if (__soundsUnlockedMypage) return;
            try{
                const ids = ['message-sound','file-sound','edit-sound','edit-sound-print'];
                let anyUnlocked = false;
                for (const id of ids){
                    const a = document.getElementById(id);
                    if (!a) continue;
                    try{
                        a.muted = true;
                        const p = a.play();
                        if (p && p.then) await p.catch(()=>{});
                        a.pause();
                        try { a.currentTime = 0; } catch(e) {}
                        a.muted = false;
                        anyUnlocked = true;
                    }catch(e){
                        // ignored (browser autoplay policy)
                    }
                }
                if (anyUnlocked) __soundsUnlockedMypage = true;
            }catch(e){}
        }

        async function getLatestAdminMessageType(quoteId){
            try{
                const qMsg = query(collection(db, `quotes/${quoteId}/messages`), orderBy("timestamp", "desc"), limit(1));
                const snap = await getDocs(qMsg);
                if (snap.empty) return 'text';
                const msg = (snap.docs[0].data() || {});
                // 관리자 메시지만 타입 판별(고객 메시지면 일반 텍스트 취급)
                if (msg.sender !== 'admin') return 'text';
                return msg.type || 'text';
            } catch(e) {
                console.warn('getLatestAdminMessageType error:', e);
                return 'text';
            }
        }

        document.addEventListener('click', () => { unlockSoundsOnce(); }, { once: true, capture: true });

        function isDetailModalOpen(){
            const m = document.getElementById('detailsModal');
            return !!(m && !m.classList.contains('hidden'));
        }

        function applyQuotesSnapshot(snapshot){
            myQuotesCache = snapshot.docs.map(d => {
                const data = normalizeQuote(d.data());
                const total = (data.finalPrice ?? data.totalPrice ?? data.total ?? data.totalRounded ?? 0);
                const supply = (data.supplyPrice ?? data.supply ?? (Number(total) ? (Number(total)/1.1) : 0) ?? 0);
                const vat = (data.vatPrice ?? data.vat ?? (Number(total) - Number(supply)) ?? 0);
                return {
                    id: d.id,
                    ...data,
                    finalPrice: Number(total) || 0,
                    supplyPrice: Number(supply) || 0,
                    vat: Number(vat) || 0
                };
            });
            myQuotesCache.sort((a, b) => {
                const ta = a.createdAt?.seconds || (a.createdAt?.toDate ? +a.createdAt.toDate() : 0) || 0;
                const tb = b.createdAt?.seconds || (b.createdAt?.toDate ? +b.createdAt.toDate() : 0) || 0;
                return tb - ta;
            });
            renderQuoteList();
            if (isDetailModalOpen()) {
                const openQuote = myQuotesCache.find(q => q.id === currentQuoteId);
                if (openQuote) updateDetailCancellationNotice(openQuote);
            }
            updateOverallNotificationStatus();
        }

        // ── 접수 목록 실시간 구독 ─────────────────────────────────
        // 비회원 모드: guestContact + guestPwLast4 조건으로 Firestore 쿼리
        // 관리자 메시지가 오면 소리를 재생하고 목록을 갱신합니다.
        function startQuotesRealtimeListener({ mode, uid, guestLookupKey, guestContact, guestPwLast4 }){
            try{ if (unsubscribeQuotesSnapshot) unsubscribeQuotesSnapshot(); }catch(e){}
            let q = null;
            if (mode === 'member' && uid) {
                q = query(collection(db, "quotes"), where("userId", "==", uid));
            } else if (mode === 'guest' && auth.currentUser?.uid) {
                // Firestore 규칙에서 허용하는 guestUid 기반으로 구독합니다.
                q = query(collection(db, "quotes"),
                    where("isGuest", "==", true),
                    where("userId", "==", "guest"),
                    where("guestUid", "==", auth.currentUser.uid));
            } else {
                return;
            }

            let isInitial = true;
            let prev = [];

            unsubscribeQuotesSnapshot = onSnapshot(q, async (snap) => {
                try{
                    const nowDocs = snap.docs.map(d => ({ id: d.id, ...(d.data()||{}) }));
                    if (!isInitial){
                        const flipped = nowDocs.find(n => {
                            const o = prev.find(p => p.id === n.id);
                            return n.hasUnreadCustomerMessage && (!o || !o.hasUnreadCustomerMessage);
                        });
                        if (flipped){
                            const shouldNotify = (!isDetailModalOpen()) || (currentQuoteId !== flipped.id);
                            if (shouldNotify){
                                try{
                                    const t = await getLatestAdminMessageType(flipped.id);
                                    if (t === 'file') {
                                        safePlay(document.getElementById('file-sound'), 'file', 1200);
                                    } else if (t === 'system') {
                                        // 견적 수정(system) 알림: 디지털인쇄는 별도 사운드(있으면), 그 외는 기본 edit 사운드
                                        const isDigitalPrint = (flipped?.productType === 'print') || (flipped?.type === 'digital_print');
                                        const snd = isDigitalPrint ? (document.getElementById('edit-sound-print') || document.getElementById('edit-sound')) : document.getElementById('edit-sound');
                                        safePlay(snd, isDigitalPrint ? 'edit-print' : 'edit', 1200);
                                    } else {
                                        safePlay(document.getElementById('message-sound'), 'message', 1200);
                                    }
                                }catch(e){
                                    safePlay(document.getElementById('message-sound'), 'message', 1200);
                                }
                            }
                        }
                    }
                    prev = nowDocs;
                    applyQuotesSnapshot(snap);
                    isInitial = false;
                }catch(e){
                    console.warn('quotes realtime listener error:', e);
                }
            }, (err) => {
                console.warn('quotes realtime onSnapshot error:', err);
            });
        }
 

        const DOMElements = {
            loadingOverlay: document.getElementById('loading-overlay'),
            mainContent: document.getElementById('main-content'),
            welcomeMessage: document.getElementById('welcome-message'),
            guestEmptyBanner: document.getElementById('guest-empty-banner'),
            searchInput: document.getElementById('searchInput'),
            statusFilter: document.getElementById('statusFilter'),
            quoteCardsWrap: document.getElementById('quote-cards-wrap'),
            notificationIndicator: document.getElementById('notification-indicator'),
            paymentInfoFooter: document.getElementById('payment-info-footer'),
            accountDetails: document.getElementById('account-details'),
            detailsModal: document.getElementById('detailsModal'),
            modalTitle: document.getElementById('modal-title'),
            modalContent: document.getElementById('modalContent'),
            closeModalBtn: document.getElementById('closeModalBtn'),
            modalTabs: document.getElementById('modal-tabs'),
            chatTab: document.getElementById('chat-tab'),
            chatMessages: document.getElementById('chat-messages'),
            chatForm: document.getElementById('chat-form'),
            chatInput: document.getElementById('chat-input'),
            attachFileBtn: document.getElementById('attach-file-btn'),
            fileInput: document.getElementById('file-input'),
            uploadProgressContainer: document.getElementById('upload-progress-container'),
            uploadFileName: document.getElementById('upload-file-name'),
            uploadProgressBar: document.getElementById('upload-progress-bar'),
            proofTab: document.getElementById('proof-tab'),
            proofList: document.getElementById('proof-list'),
            filesTab: document.getElementById('files-tab'),
            fileList: document.getElementById('file-list'),
            quoteModal: document.getElementById('quoteModal'),
            printableTitle: document.getElementById('printable-title'),
            closeQuoteModalBtn: document.getElementById('closeQuoteModalBtn'),
            quoteBreakdownContent: document.getElementById('quote-breakdown-content'),
            printQuoteBtn: document.getElementById('printQuoteBtn'),
            taxInvoiceModal: document.getElementById('taxInvoiceModal'),
            taxInvoiceForm: document.getElementById('tax-invoice-form'),
            closeTaxInvoiceModalBtn: document.getElementById('closeTaxInvoiceModalBtn'),
            toastContainer: document.getElementById('toast-container'),
            confirmationModal: document.getElementById('confirmationModal'),
            confirmationTitle: document.getElementById('confirmationTitle'),
            confirmationMessage: document.getElementById('confirmationMessage'),
            confirmCancelBtn: document.getElementById('confirmCancelBtn'),
            confirmActionBtn: document.getElementById('confirmActionBtn'),
            imagePreviewModal: document.getElementById('imagePreviewModal'),
            previewImage: document.getElementById('previewImage'),
            closePreviewModalBtn: document.getElementById('closePreviewModalBtn'),
            previewModalTitle: document.getElementById('preview-modal-title'),
        };

        // 문서(견적서/거래명세서) 세부내역 표시 토글 상태
        let currentDocQuote = null;
        let currentDocType = null;
        const DOC_DETAILS_KEY = 'docShowDetails';
        function getDocShowDetails(){
            try{ const v = localStorage.getItem(DOC_DETAILS_KEY); return v === null ? true : v === 'true'; } catch(e){ return true; }
        }
        function setDocShowDetails(v){
            try{ localStorage.setItem(DOC_DETAILS_KEY, String(!!v)); } catch(e){}
        }
        function renderDocIfOpen(){
            try{
                const modal = DOMElements.quoteModal;
                const toggleEl = document.getElementById('docDetailsToggle');
                if (!modal || modal.classList.contains('hidden')) return;
                if (!currentDocQuote || !currentDocType) return;
                const showDetails = toggleEl ? !!toggleEl.checked : true;
                if(typeof generatePrintableQuote === 'function') {
                    DOMElements.quoteBreakdownContent.innerHTML = generatePrintableQuote(currentDocQuote, companyInfoCache, currentDocType, showDetails);
                }
            } catch(e){ console.warn('renderDocIfOpen failed', e); }
        }


        const sanitizeHTML = escapeHtml;

        // ── 토스트 알림 표시 ──────────────────────────────────────
        // 화면 우상단에 일시적으로 메시지를 표시합니다.
        function showToast(message, type = 'info') {
            const toast = document.createElement('div');
            const icons = { success: 'fa-check-circle', error: 'fa-circle-exclamation', info: 'fa-info-circle' };
            const colors = { success: 'bg-green-600', error: 'bg-red-500', info: 'bg-slate-800' };
            
            toast.className = `flex items-center p-4 rounded-lg text-white shadow-xl transform translate-x-full transition-all duration-300 ${colors[type] || 'bg-slate-800'}`;
            toast.innerHTML = `<i class="fas ${icons[type]} mr-3 text-lg"></i><span class="font-medium text-sm">${sanitizeHTML(message)}</span>`;
            try { window.__speakToast && window.__speakToast(message); } catch(e) {}
            
            DOMElements.toastContainer.appendChild(toast);
            requestAnimationFrame(() => toast.classList.remove('translate-x-full'));
            setTimeout(() => {
                toast.classList.add('translate-x-full', 'opacity-0');
                setTimeout(() => toast.remove(), 300);
            }, 3000);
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

        async function loadCompanyInfo() {
             try {
                const docSnap = await getDoc(doc(db, "settings", "companyInfo"));
                if (docSnap.exists()) {
                    companyInfoCache = docSnap.data();
                    const account=accountText(companyInfoCache);
                    DOMElements.accountDetails.textContent=account;
                    DOMElements.paymentInfoFooter.classList.toggle('hidden',!account);
                }
            } catch (e) { console.error("Error fetching company info:", e); }
        }

        function listenToMyQuotes() {
            if (!currentUser) return;

            const runGuestLookup = async () => {
                const uid = auth.currentUser?.uid;
                if (!uid) throw new Error('비회원 인증 계정을 확인할 수 없습니다.');
                // 연락처/조회키만으로 컬렉션을 검색하면 Firestore 권한이 거부됩니다.
                // 주문조회 시 서버에서 인증한 문서에 현재 uid가 부여됩니다.
                const q = query(collection(db, "quotes"),
                    where("isGuest", "==", true),
                    where("userId", "==", "guest"),
                    where("guestUid", "==", uid));
                let snapshot = await getDocs(q);
                if (snapshot.empty) {
                    // 접수 당시 익명 Firebase 세션이 브라우저에서 사라진 경우,
                    // 저장된 고객 조회 정보를 서버에서 재확인한 뒤 접근 권한을 복구합니다.
                    const guestName = (sessionStorage.getItem('guestName') || localStorage.getItem('guestName') || '').trim();
                    const contactRaw = (sessionStorage.getItem('guestContactRaw')
                        || localStorage.getItem('guestContactRaw')
                        || sessionStorage.getItem('guestContact')
                        || localStorage.getItem('guestContact') || '').trim();
                    const password = (sessionStorage.getItem('guestPwLast4')
                        || localStorage.getItem('guestPwLast4')
                        || contactRaw.replace(/\D/g, '').slice(-4) || '').trim();
                    const retryId = 'guestAccessRetry:' + uid + ':' + (currentUser.guestLookupKey || '');
                    if (guestName && contactRaw && password && sessionStorage.getItem(retryId) !== '1') {
                        sessionStorage.setItem(retryId, '1');
                        try {
                            const verified = await requestGuestAccess({ name: guestName, contactRaw, password });
                            if (verified.lookupKey) {
                                currentUser.guestLookupKey = verified.lookupKey;
                                sessionStorage.setItem('guestLookupKey', verified.lookupKey);
                                localStorage.setItem('guestLookupKey', verified.lookupKey);
                            }
                            snapshot = await getDocs(q);
                        } catch (err) {
                            throw new Error(err?.message || '접수 내역 재인증에 실패했습니다. 주문조회를 다시 진행해 주세요.');
                        }
                    }
                }
                return { snapshot, usedKey: currentUser.guestLookupKey || null };
            };

            const p = (async () => {
                if (currentUser.isGuest) return await runGuestLookup();
                const q = query(collection(db, "quotes"), where("userId", "==", currentUser.uid));
                const snapshot = await getDocs(q);
                return { snapshot, usedKey: null };
            })();

            p.then(({ snapshot, usedKey }) => {
                if (snapshot.empty) {
                    DOMElements.quoteCardsWrap.innerHTML = '';
                    DOMElements.guestEmptyBanner.classList.remove('hidden');
                    return;
                }

                if (currentUser.isGuest && usedKey) {
                    try { sessionStorage.setItem('guestLookupKey', usedKey); } catch(e) {}
                    currentUser.guestLookupKey = usedKey;
                }

                applyQuotesSnapshot(snapshot);

                // ✅ Realtime: 상세/상담창이 닫혀있을 때만 새 메시지 소리
                try{
                    if (currentUser && currentUser.isGuest){
                        if (usedKey) startQuotesRealtimeListener({ mode: 'guest', guestLookupKey: usedKey, guestContact: sessionStorage.getItem('guestContact') || localStorage.getItem('guestContact') || '', guestPwLast4: sessionStorage.getItem('guestPwLast4') || localStorage.getItem('guestPwLast4') || '' });
                    } else if (currentUser){
                        startQuotesRealtimeListener({ mode: 'member', uid: currentUser.uid });
                    }
                }catch(e){ console.warn('startQuotesRealtimeListener failed:', e); }
            }).catch((error) => {
                console.error("Error fetching quotes: ", error);
                DOMElements.quoteCardsWrap.innerHTML = '<p class="order-empty">주문을 불러오지 못했습니다. 잠시 후 새로고침하거나 041-571-4370으로 전화해 주세요.</p>';
            });
        }

        // Only show reasons recorded for an administrator's direct cancellation.
        function renderAdminCancellationNotice(quote) {
            if (quote?.status !== '주문취소' ||
                (quote.cancelRequestState !== 'admin_cancelled' && quote.cancelSource !== 'admin_direct')) return '';
            const reason = typeof quote.cancelReason === 'string' ? quote.cancelReason.trim() : '';
            return `<div class="customer-cancel-notice">
                <p><strong>취소 사유</strong></p>
                <p class="customer-cancel-reason">${sanitizeHTML(reason || '등록된 취소 사유가 없습니다. 자세한 내용은 관리자에게 문의해 주세요.')}</p>
            </div>`;
        }

        function updateDetailCancellationNotice(quote) {
            DOMElements.modalContent.querySelector('.customer-cancel-notice')?.remove();
            DOMElements.modalContent.insertAdjacentHTML('afterbegin', renderAdminCancellationNotice(quote));
        }

        function getCustomerDisplayStatus(quote) {
            if (quote?.status === '주문취소') return '주문취소';
            if (quote?.status === '보류') return '보류';
            if (quote?.requestType === 'estimate') {
                return quote.estimateStatus === 'completed' ? '견적완료' : '견적요청';
            }
            return quote?.status || '접수대기';
        }

        const STATUS_TONES = {
            '접수대기': 'gray', '접수완료': 'gray', '접수확인': 'gray',
            '작업중': 'blue', '제작중': 'blue', '진행중': 'blue',
            '작업완료': 'green', '결제완료': 'green', '완료': 'green',
            '견적요청': 'gray', '견적완료': 'green',
            '보류': 'amber', '취소요청': 'amber', '취소거절': 'amber',
            '취소확정': 'red', '주문취소': 'red',
        };
        const ORDER_STEPS = ['접수완료', '작업중', '작업완료', '결제완료'];

        function getCustomerStatusLabel(quote) {
            if (quote.cancelRequestState === 'approved' || quote.cancelApprovedAt) return '취소확정';
            if (quote.cancelRequestState === 'requested') return '취소요청';
            if (quote.status === '보류') return '보류';
            if (quote.cancelRequestState === 'rejected') return '취소거절';
            return getCustomerDisplayStatus(quote);
        }

        function renderStatusChip(quote) {
            const label = getCustomerStatusLabel(quote);
            return `<span class="order-status is-${STATUS_TONES[label] || 'gray'}">${sanitizeHTML(label)}</span>`;
        }

        // 제작이 진행되는 주문만 어디까지 왔는지 단계로 보여 줍니다.
        function renderOrderSteps(quote) {
            const current = ORDER_STEPS.indexOf(quote.status);
            if (quote.requestType === 'estimate' || current < 0) return '';
            return `<ol class="order-steps" aria-label="진행 단계">${ORDER_STEPS.map((step, i) =>
                `<li class="${i <= current ? 'is-done' : ''}"${i === current ? ' aria-current="step"' : ''}>${step}</li>`).join('')}</ol>`;
        }

        function productLabel(quote) {
            return quote.productType === 'book' ? '책자/제본' : '디지털출력';
        }

        function formatPrice(value) {
            return Number(value) ? `${Number(value).toLocaleString()}원` : '금액 확인 중';
        }

        // 자주 쓰지 않는 기능은 '더보기' 안에 모읍니다.
        function renderMoreActions(q) {
            const id = sanitizeHTML(q.id);
            const canEdit = !q.status || q.status === '접수완료';
            let items = `<button type="button" class="view-quote-btn menu-btn" data-id="${id}">견적서 보기</button>`;
            if (canEdit) items += `<button type="button" class="reload-quote-btn menu-btn" data-id="${id}">내용 수정</button>`;
            if (q.status === '작업완료' || q.status === '결제완료') {
                items += `<button type="button" class="view-statement-btn menu-btn" data-id="${id}">거래명세서 보기</button>`;
                items += q.taxInvoiceInfo
                    ? '<button type="button" class="menu-btn" disabled>세금계산서 신청 완료</button>'
                    : `<button type="button" class="request-tax-invoice-btn menu-btn" data-id="${id}">세금계산서 신청</button>`;
            }
            if (canHold(q, 'customer') || canResume(q, 'customer')) {
                const resume = q.status === '보류';
                items += `<button type="button" class="customer-order-hold-btn menu-btn" data-id="${id}" data-action="${resume ? 'resume' : 'hold'}">${resume ? '보류 해제' : '잠시 보류하기'}</button>`;
            }
            if (q.status === '접수완료' && q.cancelRequestState !== 'requested' && !(q.requestType === 'estimate' && q.estimateStatus !== 'completed')) {
                items += `<button type="button" class="request-cancel-btn menu-btn is-danger" data-id="${id}">주문취소</button>`;
            }
            return `<div class="more-actions-wrap relative">
                <button type="button" class="more-actions-btn btn btn-secondary" data-id="${id}" aria-haspopup="true">더보기</button>
                <div class="more-actions-menu hidden" data-id="${id}">${items}</div>
            </div>`;
        }

        function renderOrderNote(q) {
            if (q.requestType === 'estimate') return '<p class="order-card__note">견적만 요청한 건입니다. 아직 주문 전이라 제작하지 않습니다.</p>';
            if (q.status === '보류' && !canResume(q, 'customer')) return '<p class="order-card__note">관리자가 잠시 보류한 주문입니다. 다시 진행하시려면 문의해 주세요.</p>';
            if (q.cancelRequestState === 'requested') return '<p class="order-card__note">취소를 요청했습니다. 담당자가 확인하고 있습니다.</p>';
            return '';
        }

        // ── 접수 목록 렌더링 ──────────────────────────────────────
        // 필터(상태)와 검색어를 적용해 주문 카드를 만듭니다. PC와 휴대폰이 같은 카드를 씁니다.
        function renderQuoteList() {
            const wrap = DOMElements.quoteCardsWrap;
            if (!wrap) return;
            // 화면 밖으로 옮겨 둔 '더보기' 메뉴가 다시 그린 뒤에도 남지 않게 정리합니다.
            document.querySelectorAll('body > .more-actions-menu').forEach(menu => menu.remove());

            const searchTerm = DOMElements.searchInput.value.trim().toLowerCase();
            const statusFilter = DOMElements.statusFilter.value;
            const filteredQuotes = myQuotesCache.filter(q => {
                const receiptNo = (q.receiptNo || '').toString().toLowerCase();
                const orderName = (q.orderName || '').toString().toLowerCase();
                const matchesSearch = searchTerm === '' || orderName.includes(searchTerm) || receiptNo.includes(searchTerm);
                return matchesSearch && (statusFilter === 'all' || getCustomerDisplayStatus(q) === statusFilter);
            });
            // 몇 건 안 될 때는 검색 칸이 오히려 번거롭습니다.
            document.getElementById('order-filter')?.classList.toggle('hidden', myQuotesCache.length === 0);

            if (filteredQuotes.length === 0) {
                wrap.innerHTML = myQuotesCache.length ? '<p class="order-empty">조건에 맞는 주문이 없습니다.</p>' : '';
                return;
            }

            wrap.innerHTML = filteredQuotes.map(q => {
                const id = sanitizeHTML(q.id);
                const createdAt = q.createdAt ? q.createdAt.toDate().toLocaleDateString('ko-KR') : '-';
                const canOrder = q.requestType === 'estimate' && q.estimateStatus === 'completed' && (!q.status || q.status === '접수완료');
                return `<article class="order-card">
                    <div class="order-card__head">
                        <div class="min-w-0">
                            <p class="order-card__meta">${renderStatusChip(q)}<span>${productLabel(q)}</span><span>${createdAt} 접수</span></p>
                            <h2>${sanitizeHTML(q.orderName || '품명 없음')}</h2>
                        </div>
                        <strong class="order-card__price">${formatPrice(q.finalPrice)}</strong>
                    </div>
                    ${renderAdminCancellationNotice(q)}
                    ${renderOrderSteps(q)}
                    ${renderOrderNote(q)}
                    <div class="order-card__actions">
                        ${canOrder ? `<button type="button" class="convert-estimate-btn btn btn-primary" data-id="${id}">바로 주문 접수</button>` : ''}
                        <button type="button" class="view-details-btn btn ${canOrder ? 'btn-secondary' : 'btn-primary'}" data-id="${id}">상세 보기·상담${q.hasUnreadCustomerMessage ? '<span class="order-new">새 메시지</span>' : ''}</button>
                        ${renderMoreActions(q)}
                    </div>
                </article>`;
            }).join('');
        }

        // ── 견적 상세 모달 열기 ──────────────────────────────────
        // 선택한 견적의 전체 정보와 채팅창을 팝업으로 표시합니다.
        function showDetailsModal(quote) {
            if (currentQuoteId !== quote.id) {
                if(chatSending) { showToast('메시지 전송이 끝난 후 이동해 주세요.','info'); return; }
                resetUploadUI(); DOMElements.chatInput.value=''; syncChatImageViewer([]);
            }
            currentQuoteId = quote.id;
            DOMElements.modalTitle.textContent = quote.orderName || '주문 상세';
            
            if (typeof window.generateDetailedSpecsHtml === 'function') {
                DOMElements.modalContent.innerHTML = window.generateDetailedSpecsHtml(quote);
            } else {
                DOMElements.modalContent.innerHTML = '<p class="p-4 text-slate-500">상세 정보를 불러오는 스크립트가 로드되지 않았습니다.</p>';
            }

            try {
                const atts = Array.isArray(quote.attachments) ? quote.attachments : [];
                if (atts.length > 0) {
                    const block = document.createElement('section');
                    block.className = 'detail-section';
                    block.innerHTML = `
                        <h3>보내주신 파일 ${atts.length}개</h3>
                        <ul class="detail-files">
                            ${atts.map((a, i) => {
                                const name = sanitizeHTML(a?.name || `첨부파일_${i+1}`);
                                const url = sanitizeHTML(safeFileUrl(a?.url));
                                if (!url) return '';
                                return `<li><span>${name}</span><a href="${url}" data-force-download="1" download="${name}">저장</a></li>`;
                            }).join('')}
                        </ul>
                    `;
                    DOMElements.modalContent.appendChild(block);
                }
            } catch (e) { console.warn('attachments render failed', e); }
            
            if (quote.requestType === 'estimate') {
                const notice = document.createElement('p');
                notice.className = 'order-card__note';
                notice.textContent = '견적만 요청한 건입니다. 아직 주문 전이라 제작하지 않습니다. 제작하시려면 목록에서 "바로 주문 접수"를 눌러 주세요.';
                DOMElements.modalContent.prepend(notice);
            }
            updateDetailCancellationNotice(quote);
            DOMElements.detailsModal.classList.remove('hidden');
            listenToMessages(quote.id);
            if (quote.hasUnreadCustomerMessage) updateDoc(doc(db, "quotes", quote.id), { hasUnreadCustomerMessage: false });
        }
        
        function closeDetailsModal() {
            if(chatSending) { showToast('메시지 전송이 끝난 후 닫아 주세요.','info'); return; }
            try {
                DOMElements.detailsModal.classList.add('hidden');
                if (typeof unsubscribeMessages === 'function' && unsubscribeMessages) unsubscribeMessages();
                currentQuoteId = null;
                if (typeof resetUploadUI === 'function') resetUploadUI();
                DOMElements.chatInput.value=''; syncChatImageViewer([]);
            } catch (e) {
                console.warn('closeDetailsModal failed:', e);
            }
        }

        
        function getCancelBlockedMessage(status){
            const s = (status || '').toString();
            if (s.includes('진행') || s.includes('작업중') || s.includes('제작')) return '작업진행중입니다.';
            if (s.includes('작업완료')) return '작업완료상태입니다.';
            if (s.includes('결제완료')) return '결제가 완료되었습니다.';
            return '현재 상태에서는 주문취소가 불가합니다.';
        }
const customerHoldBusy = new Set();
async function changeCustomerHold(quote, action) {
    if (!quote?.id || customerHoldBusy.has(quote.id)) return;
    customerHoldBusy.add(quote.id);
    try {
        const resume = action === 'resume';
        if (!(resume ? canResume(quote,'customer') : canHold(quote,'customer'))) {
            showToast('현재 상태에서는 보류 설정을 변경할 수 없습니다.', 'info'); return;
        }
        if (!await showConfirmation(resume ? '보류 해제' : '주문 보류',
            resume ? '보류를 해제하고 이전 접수 상태로 돌아갑니다. 계속하시겠습니까?' : '제작 시작 전 접수를 보류합니다. 관리자에게도 보류 상태가 표시됩니다. 계속하시겠습니까?')) return;
        await changeOrderHold({db,doc,runTransaction,serverTimestamp,quoteId:quote.id,actor:'customer',action});
        showToast(resume ? '보류가 해제되었습니다.' : '보류 처리되었습니다.', 'success');
    } catch(error) {
        console.warn('customer hold failed',error);
        showToast('보류 상태 변경에 실패했습니다. 접수 상태를 확인해 주세요.', 'error');
    } finally { customerHoldBusy.delete(quote.id); }
}
// ── 주문 취소 요청 ──────────────────────────────────────────
// 고객이 취소 요청 시 Firestore status 를 '취소요청' 으로 업데이트합니다.
async function requestCancelOrder(quote) {
            try {
                if (!quote || !quote.id) return;

                // ✅ 운영 정책: 고객 취소는 '접수완료'에서만 허용
                // 리스트가 오래된 상태일 수 있으므로, 최신 상태를 한번 더 확인합니다.
                const latestSnap = await getDoc(doc(db, 'quotes', quote.id));
                const latest = latestSnap.exists() ? latestSnap.data() : null;
                const latestStatus = latest?.status ?? quote.status;
                if (latestStatus !== '접수완료') {
                    showToast(getCancelBlockedMessage(latestStatus), 'info');
                    return;
                }
const cancelState = quote.cancelRequestState || (quote.status === '취소요청' ? 'requested' : null);
                if (cancelState === 'requested') { showToast('이미 취소요청이 접수되었습니다.', 'info'); return; }
                if (quote.status === '주문취소') { showToast('이미 취소 처리된 주문입니다.', 'info'); return; }

                const ok = await showConfirmation(
                    '주문 취소',
                    '접수완료 상태에서만 주문취소가 가능합니다. 지금 취소요청을 접수할까요?'
                );
                if (!ok) return;

                // ✅ 효율/안정성: 고객은 "상태(status)"를 바꾸지 않고, 취소요청 메타만 기록합니다.
                // (보안규칙/운영정책 충돌 방지 + 레거시 데이터와 호환)
                await updateDoc(doc(db, "quotes", quote.id), {
                    cancelPrevStatus: quote.status || '접수대기',
                    cancelRequestedAt: serverTimestamp(),
                    cancelRequestedBy: currentUser?.isGuest ? 'guest' : 'member',
                    cancelRequestState: 'requested'
                });

                showToast('취소요청이 접수되었습니다.', 'success');
            } catch (err) {
                console.error(err);
                try{
                    const latestSnap2 = await getDoc(doc(db, 'quotes', quote.id));
                    const latest2 = latestSnap2.exists() ? latestSnap2.data() : null;
                    const st2 = latest2?.status ?? quote.status;
                    if (st2 && st2 !== '접수완료') {
                        showToast(getCancelBlockedMessage(st2), 'info');
                    } else {
                        showToast(`취소요청 처리 중 오류가 발생했습니다. (${err?.code || 'unknown'})`, 'error');
                    }
                }catch(_){
                    showToast(`취소요청 처리 중 오류가 발생했습니다. (${err?.code || 'unknown'})`, 'error');
                }
            }
        }

        async function convertEstimateToOrder(quote) {
            try {
                if (!quote?.id) return;
                const quoteRef = doc(db, 'quotes', quote.id);
                const latestSnap = await getDoc(quoteRef);
                if (!latestSnap.exists()) { showToast('견적을 찾을 수 없습니다.', 'error'); return; }
                const latest = latestSnap.data() || {};
                if (latest.requestType !== 'estimate') { showToast('이미 주문으로 전환된 견적입니다.', 'info'); return; }
                if (latest.estimateStatus !== 'completed') { showToast('관리자 견적 확인이 완료된 후 주문으로 전환할 수 있습니다.', 'info'); return; }
                if (latest.status !== '접수완료') { showToast('현재 상태에서는 주문으로 전환할 수 없습니다.', 'info'); return; }

                const ok = await showConfirmation('주문으로 전환', '확인한 견적 내용으로 주문을 접수할까요?');
                if (!ok) return;

                await updateDoc(quoteRef, {
                    requestType: 'order',
                    estimateStatus: 'converted',
                    convertedToOrderAt: serverTimestamp(),
                    hasUnreadAdminMessage: true,
                    updatedAt: serverTimestamp(),
                });
                try {
                    await addDoc(collection(db, `quotes/${quote.id}/messages`), {
                        sender: 'customer',
                        timestamp: serverTimestamp(),
                        text: '고객이 견적을 확인하고 주문으로 전환했습니다.',
                        type: 'system',
                    });
                } catch (messageError) { console.warn('estimate conversion message failed', messageError); }
                showToast('주문으로 전환되어 접수되었습니다.', 'success');
            } catch (error) {
                console.error(error);
                showToast('주문 전환 중 오류가 발생했습니다.', 'error');
            }
        }

         function renderFileList(messages) {
            const fileMessages = messages.filter(msg => msg.type === 'file' && !msg.isProof);
            // 파일 개수 배지 업데이트
            const badge = document.getElementById('files-count-badge');
            if (badge) badge.textContent = fileMessages.length > 0 ? `파일 ${fileMessages.length}` : '파일';
            if (fileMessages.length === 0) { DOMElements.fileList.innerHTML = '<p class="order-empty">주고받은 파일이 없습니다.</p>'; return; }
            DOMElements.fileList.innerHTML = '';
            fileMessages.forEach(msg => {
                const fileItem = document.createElement('div');
                fileItem.className = 'flex items-center justify-between p-3 bg-white border border-slate-100 rounded-lg hover:bg-slate-50 transition-colors group';
                fileItem.innerHTML = `
					<a href="${sanitizeHTML(safeChatFileUrl(msg.fileURL)) || '#'}" data-force-download="1" download="${sanitizeHTML(msg.fileName)}" class="text-sm font-medium text-slate-700 hover:text-brand-600 truncate flex-grow flex items-center">
                        <div class="w-8 h-8 rounded bg-brand-50 text-brand-600 flex items-center justify-center mr-3 text-lg"><i class="fas fa-file"></i></div>
                        ${sanitizeHTML(msg.fileName)}
                    </a>
                    <div class="flex items-center ml-2">
                        <span class="text-xs text-slate-400 mr-2">${msg.sender==='customer'?'나':'관리자'}</span>
                        ${msg.sender === 'customer' ? `<button data-msg-id="${sanitizeHTML(msg.id)}" data-file-path="" class="delete-file-btn text-slate-300 hover:text-red-500 transition-colors p-1"><i class="fas fa-trash-alt"></i></button>` : ''}
                    </div>
                `;
                DOMElements.fileList.appendChild(fileItem);
            });
        }
        
        function renderProofList(messages) {
            const proofMessages = messages.filter(msg => msg.type === 'file' && msg.isProof);
            if (proofMessages.length === 0) { DOMElements.proofList.innerHTML = '<p class="order-empty">확인할 시안이 없습니다.</p>'; return; }
            DOMElements.proofList.innerHTML = '';
             proofMessages.forEach(msg => {
                const proofItem = document.createElement('div');
                proofItem.className = 'p-4 bg-white border border-slate-200 rounded-xl shadow-sm mb-3';
                let statusBadge = '';
                if (msg.proofStatus === 'approved') statusBadge = `<span class="text-xs font-bold text-green-600 bg-green-100 px-2 py-1 rounded-full">승인됨</span>`;
                else if (msg.proofStatus === 'rejected') statusBadge = `<span class="text-xs font-bold text-red-600 bg-red-100 px-2 py-1 rounded-full">수정 요청</span>`;
                else statusBadge = `<span class="text-xs font-bold text-amber-600 bg-amber-100 px-2 py-1 rounded-full">확인 필요</span>`;
                
                const isImage = isChatImage(msg);
                proofItem.innerHTML = `
                    <div class="flex justify-between items-start mb-3">
                        <div class="flex items-center gap-3 overflow-hidden">
                            <div class="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-500 text-xl flex-shrink-0">
                                <i class="fas ${isImage?'fa-image':'fa-file-pdf'}"></i>
                            </div>
                            <div class="flex flex-col overflow-hidden">
							<a href="${sanitizeHTML(safeChatFileUrl(msg.fileURL)) || '#'}" data-force-download="1" download="${sanitizeHTML(msg.fileName)}" class="text-sm font-bold text-slate-800 hover:text-brand-600 truncate transition-colors">${sanitizeHTML(msg.fileName)}</a>
                                <span class="text-xs text-slate-400">${msg.timestamp?.toDate().toLocaleString()}</span>
                            </div>
                        </div>
                        <div class="flex-shrink-0 ml-2">${statusBadge}</div>
                    </div>
                    ${renderChatImage(msg)}
                    <div class="flex flex-wrap gap-2 justify-end border-t border-slate-100 pt-3">
                        ${msg.proofStatus !== 'approved' && msg.proofStatus !== 'rejected' ? `<button class="btn btn-primary approve-proof-btn" data-msg-id="${sanitizeHTML(msg.id)}">이대로 승인</button><button class="btn btn-secondary reject-proof-btn" data-msg-id="${sanitizeHTML(msg.id)}">수정 요청</button>` : ''}
                    </div>
                    ${msg.rejectionReason ? `<p class="text-xs text-red-600 mt-3 p-3 bg-red-50 rounded-lg border border-red-100"><strong><i class="fas fa-comment-alt "></i>수정 요청:</strong> ${sanitizeHTML(msg.rejectionReason)}</p>` : ''}
                `;
                DOMElements.proofList.appendChild(proofItem);
            });
        }

        // ── 1:1 채팅 메시지 실시간 구독 ─────────────────────────
        // 선택한 견적의 messages 서브컬렉션을 실시간으로 감시합니다.
        function listenToMessages(quoteId) {
            if (unsubscribeMessages) unsubscribeMessages();
            const q = query(collection(db, `quotes/${quoteId}/messages`), orderBy("timestamp"));
            unsubscribeMessages = onSnapshot(q, (snapshot) => {
                DOMElements.chatMessages.innerHTML = '';
                const allMessages = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
                syncChatImageViewer(allMessages);
                
                let lastDate = '';
                
                allMessages.forEach(msg => {
                    
                    const msgDate = msg.timestamp ? msg.timestamp.toDate().toLocaleDateString() : '';
                    if (msgDate && msgDate !== lastDate) {
                        const dateDiv = document.createElement('div');
                        dateDiv.className = 'text-center my-4';
                        dateDiv.innerHTML = `<span class="text-slate-500 text-xs">${msgDate}</span>`;
                        DOMElements.chatMessages.appendChild(dateDiv);
                        lastDate = msgDate;
                    }

                    const msgContainer = document.createElement('div');
                    const isCustomer = msg.sender === 'customer';
                    msgContainer.className = `flex flex-col ${isCustomer ? 'items-end' : 'items-start'} mb-3`;
                    
                    let messageContent = '';
                    if (msg.type === 'file') {
                        messageContent = renderChatAttachment(msg);
                        if (msg.isProof) messageContent += '<button type="button" class="chat-open-proof">시안 확인하고 승인하기</button>';
                    } else if (msg.text) {
                        messageContent = sanitizeHTML(msg.text);
                    }
                    if(!messageContent) return; 
                    
                    const timeStr = msg.timestamp ? msg.timestamp.toDate().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';
                    
                    msgContainer.innerHTML = `
                        <div class="flex items-end gap-1 ${isCustomer ? 'flex-row-reverse' : 'flex-row'}">
                            <div class="chat-bubble ${isCustomer ? 'chat-bubble-customer' : 'chat-bubble-admin'} ${msg.type === 'file' ? 'chat-bubble-file' : ''}">${messageContent}</div>
                            <span class="text-xs text-slate-500 min-w-[35px] whitespace-nowrap ${isCustomer ? 'text-right' : 'text-left'}">${timeStr}</span>
                        </div>
                    `;
                    DOMElements.chatMessages.appendChild(msgContainer);
                });
                renderFileList(allMessages);
                renderProofList(allMessages);
                DOMElements.chatMessages.scrollTop = DOMElements.chatMessages.scrollHeight;
            });
        }
        
        function resetUploadUI() {
            chatUpload.discard();
            uploadedFile = null;
            DOMElements.fileInput.value = '';
            DOMElements.uploadProgressContainer.classList.add('hidden');
            DOMElements.uploadFileName.textContent = '';
            DOMElements.uploadProgressBar.style.width = '0%';
            DOMElements.chatForm.querySelector('button[type="submit"]').disabled = false;
        }

        function handleFileSelection(event) {
            const file=event.target.files[0], quoteId=currentQuoteId;
            if (!file || !quoteId || chatSending) return;
            const validation=validateUploadFiles([file]);
            if(!validation.ok){resetUploadUI();showToast(validation.message,'error');return;}
            resetUploadUI();
            const path=`quotes/${quoteId}/${uniqueUploadName(file.name)}`;
            const token=chatUpload.begin(quoteId,path);
            DOMElements.uploadFileName.textContent=file.name;
            DOMElements.uploadProgressContainer.classList.remove('hidden');
            DOMElements.uploadProgressBar.style.width='0%';
            const btn=DOMElements.chatForm.querySelector('button[type="submit"]');
            btn.disabled=true;
            try {
                const task=uploadBytesResumable(ref(storage,path),file);
                task.on('state_changed',snap=>{if(chatUpload.isCurrent(token)) DOMElements.uploadProgressBar.style.width=(snap.bytesTransferred/snap.totalBytes*100)+'%';},
                  async error=>{if(chatUpload.isCurrent(token)){void chatUpload.failed(token);resetUploadUI();showToast('파일 업로드에 실패했습니다.','error');}},
                  async ()=>{
                    try {
                        if (!await chatUpload.complete(token)) return;
                        const url=await getDownloadURL(task.snapshot.ref);
                        if(!chatUpload.isCurrent(token))return;
                        uploadedFile={name:file.name,url,path,quoteId};
                        showToast('업로드 완료. 전송 버튼을 눌러주세요.','success');btn.disabled=false;
                    } catch(error){if(chatUpload.isCurrent(token)){void chatUpload.failed(token,true);resetUploadUI();showToast('파일 주소를 확인하지 못했습니다.','error');}}
                  });
            } catch(error){if(chatUpload.isCurrent(token)){void chatUpload.failed(token);resetUploadUI();showToast('파일 업로드에 실패했습니다.','error');}}
        }
        async function handleChatSubmit(event) {
            event.preventDefault();
            const quoteId=currentQuoteId, file=uploadedFile, text=DOMElements.chatInput.value.trim();
            const submitBtn=DOMElements.chatForm.querySelector('button[type="submit"]');
            if(!quoteId||chatSending||submitBtn.disabled||(!text&&!file)||(file&&file.quoteId!==quoteId))return;
            chatSending=true;submitBtn.disabled=true;
            try {
                const data={sender:'customer',timestamp:serverTimestamp(),text:text||''};
                if(file)Object.assign(data,{type:'file',fileName:file.name,fileURL:file.url,filePath:file.path});
                await addDoc(collection(db,`quotes/${quoteId}/messages`),data);
                chatUpload.sent();resetUploadUI();DOMElements.chatInput.value='';
                try{await updateDoc(doc(db,"quotes",quoteId),{hasUnreadAdminMessage:true});}
                catch(error){console.warn('Message delivered but unread flag failed',error);showToast('메시지는 전송됐지만 알림 갱신에 실패했습니다.','info');}
            } catch(error){console.error('Message send failed',error);showToast('메시지 전송에 실패했습니다.','error');}
            finally{chatSending=false;submitBtn.disabled=false;}
        }

        function updateOverallNotificationStatus() {
            const hasAnyUnread = myQuotesCache.some(q => q.hasUnreadCustomerMessage);
            DOMElements.notificationIndicator.classList.toggle('hidden', !hasAnyUnread);
        }
        
        async function deleteFile(msgId, filePath) {
            const quoteId=currentQuoteId;
            if(!quoteId || !msgId) return;
            const confirmed = await showConfirmation('파일 삭제', '이 파일을 정말로 삭제하시겠습니까?');
            if (!confirmed) return;
            try {
                const messageRef=doc(db,'quotes',quoteId,'messages',msgId);
                const snapshot=await getDoc(messageRef);
                if(!snapshot.exists() || snapshot.data().sender!=='customer') return;
                await deleteChatAttachment({quoteId,msg:snapshot.data(),deleteStorage:path=>deleteObject(ref(storage,path)),deleteRecord:()=>deleteDoc(messageRef)});
                showToast('파일이 성공적으로 삭제되었습니다.', 'success');
            } catch (error) { showToast('파일 삭제 중 오류가 발생했습니다.', 'error'); }
        }

        function setupEventListeners() {
            // 4. 검색 및 필터
            if (DOMElements.searchInput) DOMElements.searchInput.addEventListener('input', renderQuoteList);
            if (DOMElements.statusFilter) DOMElements.statusFilter.addEventListener('change', renderQuoteList);

            // 6. 리스트 클릭 이벤트 처리 (테이블 뷰 & 모바일 카드 뷰 공통 로직)
            const handleQuoteAction = (e) => {
                const quoteId = e.target.closest('.more-actions-menu')?.dataset.id
                    || e.target.closest('.more-actions-btn')?.dataset.id
                    || e.target.closest('[data-id]')?.dataset.id;
                if (!quoteId) return;
                const quote = myQuotesCache.find(q => q.id === quoteId);
                if (!quote) return;


// 더보기(드롭다운) 토글
if (e.target.closest('.more-actions-btn')) {
  const btn = e.target.closest('.more-actions-btn');
  const wrap = btn.closest('.more-actions-wrap');
  const menu = wrap?.querySelector('.more-actions-menu');
  if (!menu) return;

  // 다른 메뉴 닫기(포탈 포함)
  document.querySelectorAll('.more-actions-menu').forEach(m => {
    if (m !== menu) closeMoreMenu(m);
  });

  // 토글
  if (menu.classList.contains('hidden')) openMoreMenu(btn, menu);
  else closeMoreMenu(menu);

  return;
}

// 메뉴 내부 버튼 클릭 시(액션 수행 후) 메뉴 닫기 처리를 위해 플래그
const clickedInsideMoreMenu = !!e.target.closest('.more-actions-menu');

                // 상세 보기
                if (e.target.closest('.view-details-btn')) showDetailsModal(quote);
                
                // 견적서 보기
                if (e.target.closest('.view-quote-btn')) { 
                    DOMElements.printableTitle.textContent = '견적서 보기'; 
                    currentDocQuote = quote; currentDocType = '견적서';
                    const t = document.getElementById('docDetailsToggle');
                    if (t) t.checked = getDocShowDetails();
                    renderDocIfOpen();
                    DOMElements.quoteModal.classList.remove('hidden'); 
                    renderDocIfOpen();
                }
                
                // 거래명세서 보기
                if (e.target.closest('.view-statement-btn')) { 
                    DOMElements.printableTitle.textContent = '거래명세서 보기'; 
                    currentDocQuote = quote; currentDocType = '거래명세서';
                    const t = document.getElementById('docDetailsToggle');
                    if (t) t.checked = getDocShowDetails();
                    renderDocIfOpen();
                    DOMElements.quoteModal.classList.remove('hidden'); 
                    renderDocIfOpen();
                }
                
                // 견적 수정/재신청
                const reloadBtnEl = e.target.closest('.reload-quote-btn');
                if (reloadBtnEl) {
                    if (reloadBtnEl.dataset.locked === '1') { showToast(reloadBtnEl.title || '현재 상태에서는 수정할 수 없습니다.', 'error'); return; }
                    try {
                        if (quote.productType === 'book') {
                            localStorage.setItem('quoteToReload', JSON.stringify({
                                mode: 'edit',
                                quoteId: quote.id,
                                productType: 'book',
                                formData: quote.formData,
                                isGuest: (quote.isGuest === true || !!quote.guestLookupKey),
                                guestName: quote.guestName || null,
                                guestContact: quote.guestContact || null,
                                guestContactRaw: quote.guestContactRaw || null,
                                guestLookupKey: quote.guestLookupKey || null
                            }));
                            window.location.href = 'quote-book.html?edit=1';
                        } else {
                            localStorage.setItem('quoteToReload', JSON.stringify({
                                mode: 'edit',
                                quoteId: quote.id,
                                productType: 'print',
                                orderName: (quote.orderName || quote.title || ''),
                                spec: (quote.spec || null),
                                productSubType: quote.productSubType || '',
                                title: quote.title || quote.orderName || '',
                                size: quote.size || '',
                                quantity: quote.quantity || '',
                                options: quote.options || null,
                                isGuest: (quote.isGuest === true || !!quote.guestLookupKey),
                                guestName: quote.guestName || null,
                                guestContact: quote.guestContact || null,
                                guestContactRaw: quote.guestContactRaw || null,
                                guestLookupKey: quote.guestLookupKey || null
                            }));
                            window.location.href = `quote-print.html?edit=1&id=${encodeURIComponent(quote.id)}`;
                        }
                    } catch (err) {
                        console.warn('reload-quote-btn fallback', err);
                        localStorage.setItem('quoteToReload', quote.formData || quote.items || '');
                        window.location.href = quote.productType === 'book' ? 'quote-book.html' : 'quote-print.html';
                    }
                }
                
                // 주문 취소 요청
                if (e.target.closest('.request-cancel-btn')) { requestCancelOrder(quote); }
                const holdButton = e.target.closest('.customer-order-hold-btn');
                if (holdButton) changeCustomerHold(quote, holdButton.dataset.action);
                if (e.target.closest('.convert-estimate-btn')) { convertEstimateToOrder(quote); }
                
                // 세금계산서 신청
                if (e.target.closest('.request-tax-invoice-btn')) { DOMElements.taxInvoiceModal.classList.remove('hidden'); DOMElements.taxInvoiceForm.dataset.id = quoteId; }

                // 더보기 메뉴에서 실행한 경우 메뉴 닫기
                if (clickedInsideMoreMenu) {
                    document.querySelectorAll('.more-actions-menu').forEach(m => closeMoreMenu(m));
                }
            };

            DOMElements.quoteCardsWrap?.addEventListener('click', handleQuoteAction);

            

            // ✅ 포탈(Body로 이동된) 더보기 메뉴 안 버튼 클릭도 처리
            document.addEventListener('click', (ev) => {
                if (!ev.target.closest('.more-actions-menu')) return;
                handleQuoteAction(ev);
            }, true);
// 더보기 메뉴: 바깥 클릭 시 닫기
            document.addEventListener('click', (ev) => {
                if (!ev.target.closest('.more-actions-wrap')) {
                    document.querySelectorAll('.more-actions-menu').forEach(m => closeMoreMenu(m));
                }
            });

// ===== 더보기 메뉴(드롭다운) 포탈(Body로 띄우기) 처리 =====
let __activeMoreMenu = null;

function openMoreMenu(btn, menu) {
  // 원래 자리 기억
  if (!menu.__origin) {
    menu.__origin = { parent: menu.parentNode, next: menu.nextSibling };
  }

  // 일단 보이게 해서 크기 계산
  menu.classList.remove('hidden');

  // body로 옮겨서 fixed로 띄우기(부모 overflow 영향 제거)
  document.body.appendChild(menu);
  menu.style.position = 'fixed';
  menu.style.zIndex = '99999';

  const btnRect = btn.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();

  // 기본은 버튼 아래로
  let top = btnRect.bottom + 8;

  // 아래가 화면 밖이면 위로 펼치기
  if (top + menuRect.height > window.innerHeight - 8) {
    top = Math.max(8, btnRect.top - 8 - menuRect.height);
  }

  // 오른쪽 정렬 느낌 유지(버튼 우측 기준)
  let left = btnRect.right - menuRect.width;
  left = Math.min(left, window.innerWidth - 8 - menuRect.width);
  left = Math.max(8, left);

  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;

  __activeMoreMenu = menu;
}

function closeMoreMenu(menu) {
  if (!menu) return;

  menu.classList.add('hidden');
  menu.style.position = '';
  menu.style.zIndex = '';
  menu.style.top = '';
  menu.style.left = '';

  // 원래 자리로 복귀(리렌더/DOM변경으로 insertBefore가 실패할 수 있어 안전하게 복구)
  const origin = menu.__origin;
  if (origin?.parent) {
    try {
      if (origin.next && origin.next.parentNode === origin.parent) origin.parent.insertBefore(menu, origin.next);
      else origin.parent.appendChild(menu);
    } catch (_) {
      try { origin.parent.appendChild(menu); } catch (__) {}
    }
  }
if (__activeMoreMenu === menu) __activeMoreMenu = null;
}

            // 7. 모달 및 기타 UI 이벤트
            DOMElements.closeModalBtn.addEventListener('click', closeDetailsModal);
            DOMElements.closeQuoteModalBtn.addEventListener('click', () => { DOMElements.quoteModal.classList.add('hidden'); currentDocQuote = null; currentDocType = null; });
            DOMElements.closeTaxInvoiceModalBtn.addEventListener('click', () => DOMElements.taxInvoiceModal.classList.add('hidden'));
            
            // 인쇄 버튼
            DOMElements.printQuoteBtn.addEventListener('click', () => { 
                const w = window.open('', '_blank');
                const printCSS = `
                  <style>
                    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700;900&display=swap');
                    * { box-sizing: border-box; margin: 0; padding: 0; }
                    body { margin: 0; padding: 0; background: #fff; }
                    @page {
                      size: A4 portrait;
                      margin: 12mm 10mm 12mm 10mm;
                    }
                    @media print {
                      html, body { width: 210mm; height: 297mm; overflow: hidden; }
                      #printable-quote { width: 100%; max-width: 100%; }
                      #printable-quote > div { max-width: 100% !important; padding: 0 !important; }
                    }
                  </style>
                `;
                w.document.write('<!DOCTYPE html><html><head><meta charset="utf-8">' + printCSS + '</head><body>');
                w.document.write(DOMElements.quoteBreakdownContent.innerHTML);
                w.document.write('</body></html>');
                w.document.close();
                w.onload = () => { w.focus(); w.print(); };
            });

            // 문서 세부내역 표시 토글
            const docDetailsToggle = document.getElementById('docDetailsToggle');
            if (docDetailsToggle) {
                docDetailsToggle.checked = getDocShowDetails();
                docDetailsToggle.addEventListener('change', () => {
                    setDocShowDetails(docDetailsToggle.checked);
                    renderDocIfOpen();
                });
            }


            // 채팅 전송
            DOMElements.chatForm.addEventListener('submit', handleChatSubmit);
            
            // 파일 첨부
            DOMElements.attachFileBtn.addEventListener('click', () => DOMElements.fileInput.click());
            DOMElements.fileInput.addEventListener('change', handleFileSelection);

            // 탭 전환 (이전 호환성 유지, 실제로는 panel 토글로 대체)
            if (DOMElements.modalTabs) {
                DOMElements.modalTabs.addEventListener('click', (e) => {
                    const targetTab = e.target.closest('.tab-btn');
                    if(!targetTab) return;
                    DOMElements.modalTabs.querySelector('.tab-btn.active')?.classList.remove('active');
                    targetTab.classList.add('active');
                    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
                    const tabEl = document.getElementById(targetTab.dataset.tab + '-tab');
                    if (tabEl) tabEl.classList.add('active');
                });
            }

            // 파일 패널 토글
            document.getElementById('toggle-files-panel-btn')?.addEventListener('click', () => {
                const panel = document.getElementById('files-panel');
                const proofPanel = document.getElementById('proof-panel');
                if (panel) {
                    if (proofPanel && !panel.classList.contains('hidden')) { /* already open */ }
                    if (proofPanel) proofPanel.classList.add('hidden');
                    panel.classList.toggle('hidden');
                }
            });

            // 시안 패널 토글
            document.getElementById('toggle-proof-panel-btn')?.addEventListener('click', () => {
                const panel = document.getElementById('proof-panel');
                const filesPanel = document.getElementById('files-panel');
                if (panel) {
                    if (filesPanel) filesPanel.classList.add('hidden');
                    panel.classList.toggle('hidden');
                }
            });

            DOMElements.chatMessages.addEventListener('click', e => {
                if (!e.target.closest('.chat-open-proof')) return;
                document.getElementById('files-panel')?.classList.add('hidden');
                document.getElementById('proof-panel')?.classList.remove('hidden');
            });
            // 시안 확인 리스트 (승인/거절/미리보기)
            DOMElements.proofList.addEventListener('click', async e => {
                const approveBtn = e.target.closest('.approve-proof-btn');
                const rejectBtn = e.target.closest('.reject-proof-btn');
                const previewBtn = e.target.closest('.preview-image-btn');
                
                if (approveBtn && await showConfirmation('시안 승인', '인쇄를 진행하시겠습니까?')) { 
                    await updateDoc(doc(db, `quotes/${currentQuoteId}/messages`, approveBtn.dataset.msgId), { proofStatus: 'approved' }); 
                    showToast('승인되었습니다.', 'success'); 
                }
                if (rejectBtn) { 
                    const reason = prompt('수정 요청 사유'); 
                    if(reason) { 
                        await updateDoc(doc(db, `quotes/${currentQuoteId}/messages`, rejectBtn.dataset.msgId), { proofStatus: 'rejected', rejectionReason: reason }); 
                        showToast('요청되었습니다.', 'success'); 
                    } 
                }
                if (previewBtn) { 
                    DOMElements.previewImage.src = previewBtn.dataset.url; 
                    DOMElements.imagePreviewModal.classList.remove('hidden'); 
                }
            });

            // 이미지 미리보기 닫기
            DOMElements.closePreviewModalBtn.addEventListener('click', () => DOMElements.imagePreviewModal.classList.add('hidden'));

            // 파일 삭제
            DOMElements.fileList.addEventListener('click', (e) => { 
                const btn = e.target.closest('.delete-file-btn'); 
                if (btn) deleteFile(btn.dataset.msgId, btn.dataset.filePath); 
            });

            // 세금계산서 폼 제출
            DOMElements.taxInvoiceForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                try {
                    await updateDoc(doc(db, "quotes", e.target.dataset.id), { 
                        taxInvoiceInfo: { 
                            bizNum: document.getElementById('tax-bizNum').value, 
                            companyName: document.getElementById('tax-companyName').value, 
                            ceoName: document.getElementById('tax-ceoName').value, 
                            address: document.getElementById('tax-address').value, 
                            email: document.getElementById('tax-email').value, 
                            bizCategory: document.getElementById('tax-bizCategory').value,
                            bizType: document.getElementById('tax-bizType').value,
                            requestedAt: Timestamp.now() 
                        } 
                    });
                    showToast('제출되었습니다.', 'success'); 
                    DOMElements.taxInvoiceModal.classList.add('hidden');
                } catch (err) { showToast('오류 발생', 'error'); }
            });

        }

       
        // ---------------------------------------------------------
        // 비회원 조회로 생성/조회한 견적을 회원 계정으로 자동 '가져오기(Claim)'
        // - local/sessionStorage 에 guestLookupKey + guestPwLast4 가 남아있으면
        //   해당 비회원 견적을 회원 uid로 소유권 전환(isGuest=false, userId=uid)
        // ---------------------------------------------------------
        async function tryClaimGuestQuotesForMember(memberUid) {
            try {
                const guestKey = (sessionStorage.getItem('guestLookupKey') || localStorage.getItem('guestLookupKey') || '').trim();
                const pwLast4  = (sessionStorage.getItem('guestPwLast4')  || localStorage.getItem('guestPwLast4')  || '').trim();
                if (!guestKey || !pwLast4) return;

                // 중복 실행 방지
                const flagKey = `guestClaimed_${guestKey}_${memberUid}`;
                if (sessionStorage.getItem(flagKey) === '1') return;

                // 비회원 견적 찾기: 3-field equality 쿼리 (Firestore 정적 분석 통과)
                const q = query(
                    collection(db, "quotes"),
                    where("isGuest", "==", true),
                    where("userId", "==", "guest"),
                    where("guestLookupKey", "==", guestKey)
                );
                const snap = await getDocs(q);
                if (snap.empty) {
                    sessionStorage.setItem(flagKey, '1');
                    return;
                }

                let claimedCount = 0;
                for (const d of snap.docs) {
                    const data = d.data() || {};
                    // 이미 회원 소유로 바뀌었으면 스킵
                    if (data.isGuest === false && data.userId === memberUid) continue;

                    // 규칙에서 요구하는 불변 필드들을 그대로 유지한 채 소유권만 전환
                    const payload = { ...data };
                    payload.isGuest = false;
                    payload.userId = memberUid;
                    payload.claimedAt = serverTimestamp();
                    payload.claimedFrom = "guest";
                    await updateDoc(doc(db, "quotes", d.id), payload);
                    claimedCount++;
                }

                sessionStorage.setItem(flagKey, '1');

                if (claimedCount > 0) {
                    try { showToast(`비회원 견적 ${claimedCount}건을 회원 계정으로 가져왔습니다.`, 'success'); } catch(e) {}
                }
            } catch (e) {
                console.warn('tryClaimGuestQuotesForMember failed:', e);
            }
        }


        // ── 페이지 초기화 ─────────────────────────────────────────
        // Firebase Auth 상태 확인 → 비회원/회원 분기 → 데이터 로드
        async function initializePage(user) {
            try {
                if (!user.isGuest) {
                    const userDocRef = doc(db, "users", user.uid);
                    const userDocSnap = await getDoc(userDocRef);
                    if (userDocSnap.exists()) {
                        currentUser = { uid: user.uid, email: user.email || '', ...userDocSnap.data() };
                        const _digits = getUserContactValue(currentUser);
                        if (_digits) currentUser.contact = _digits;
                    } else {
                        const safeEmail = user.email || '';
                        const safeName = safeEmail ? safeEmail.split('@')[0] : '방문자';
                        currentUser = { uid: user.uid, email: safeEmail, name: safeName };
                    }
                } else {
                    currentUser = user; 
                    if (!currentUser.guestLookupKey) { currentUser.guestLookupKey = sessionStorage.getItem('guestLookupKey'); }
                    if (!currentUser.guestLookupKeyLegacy) { currentUser.guestLookupKeyLegacy = sessionStorage.getItem('guestLookupKeyLegacy'); }
                    
                    if (!currentUser.guestLookupKey && !currentUser.guestLookupKeyLegacy) {
                        alert('비회원 인증 정보가 만료되었습니다. 다시 조회해 주세요.');
                        location.href = 'index.html';
                        return;
                    }
                }

                if (!currentUser.isGuest) { await tryClaimGuestQuotesForMember(currentUser.uid); }
                
                await loadCompanyInfo(); 
                
                const displayName = currentUser.name || '고객';
                if(DOMElements.welcomeMessage) DOMElements.welcomeMessage.textContent = `${displayName}님의 주문`;
                
                DOMElements.loadingOverlay.classList.add('hidden');
                DOMElements.mainContent.classList.remove('hidden');

                listenToMyQuotes();
                setupEventListeners();

            } catch (error) {
                console.error("초기화 실패:", error);
                alert("정보를 불러오는 중 오류가 발생했습니다.");
                DOMElements.loadingOverlay.classList.add('hidden');
                DOMElements.mainContent.classList.remove('hidden');
            }
        }
        
	    onAuthStateChanged(auth, (user) => { try { window.__currentFirebaseUser = user; } catch(e) {}
            try { window.__currentUser = user || null; } catch(e) {}
            try { window.currentUser = user || null; } catch(e) {}

	        if (user && !user.isAnonymous) {
	            redirectIfAdmin(user);
	        }
            const params = new URLSearchParams(location.search);
            const guestFlag = params.get('guest') === '1';

            // ✅ sessionStorage ↔ localStorage 동기화 (탭 전환, 리로드 대응)
            // guestLookupKey + Legacy 모두 동기화
            const _ssKey  = sessionStorage.getItem('guestLookupKey');
            const _lsKey  = localStorage.getItem('guestLookupKey');
            const _ssLKey = sessionStorage.getItem('guestLookupKeyLegacy');
            const _lsLKey = localStorage.getItem('guestLookupKeyLegacy');

            if (!_ssKey && _lsKey) {
                sessionStorage.setItem('guestLookupKey', _lsKey);
                sessionStorage.setItem('guestName', localStorage.getItem('guestName') || '');
                sessionStorage.setItem('guestContact', localStorage.getItem('guestContact') || '');
                sessionStorage.setItem('guestPwLast4', localStorage.getItem('guestPwLast4') || '');
                sessionStorage.setItem('guestContactRaw', localStorage.getItem('guestContactRaw') || '');
            }
            if (!_ssLKey && _lsLKey) {
                sessionStorage.setItem('guestLookupKeyLegacy', _lsLKey);
            }

            // ✅ 어떤 스토리지에서든 유효한 키(비어있지 않은 문자열)를 찾아 사용
            const k  = (sessionStorage.getItem('guestLookupKey')  || _lsKey  || '').trim();
            const kl = (sessionStorage.getItem('guestLookupKeyLegacy') || _lsLKey || '').trim();
            const hasGuestSession = !!(k || kl);

            // ✅ 유효 키를 sessionStorage에 확실히 반영
            if (k && !sessionStorage.getItem('guestLookupKey')) {
                try { sessionStorage.setItem('guestLookupKey', k); } catch(e) {}
            }

            if (hasGuestSession && (guestFlag || (user && user.isAnonymous) || !user)) {
                (async () => {
                    let u = user;
                    if (!u) {
                        try {
                            try{ await setPersistence(auth, browserLocalPersistence); }catch(e1){
                            try{ await setPersistence(auth, browserSessionPersistence); }catch(e2){ console.warn('[mypage] setPersistence failed:', e1, e2); }
                        }
                            const cred = await signInAnonymously(auth);
                            u = cred.user;
                        } catch (e) {
                            console.warn('Anonymous sign-in failed:', e);
                            // ✅ 중요: Firestore Rules가 signedIn()을 요구하므로 익명로그인이 실패하면 비회원 조회가 불가능합니다.
                            try {
                                showToast('주문을 불러올 수 없습니다. 잠시 후 다시 시도해 주세요.', 'error');
                            } catch(_) {}
                        }

                    }
                    if (!u) {
                        // 익명 로그인 실패 -> Firestore Rules(signedIn) 때문에 비회원 조회가 불가능합니다.
                        try {
                            DOMElements.loadingOverlay.classList.add('hidden');
                            DOMElements.mainContent.classList.remove('hidden');
                            DOMElements.quoteCardsWrap.innerHTML = '<p class="order-empty">지금은 주문을 불러올 수 없습니다. 잠시 후 다시 시도하거나 041-571-4370으로 전화해 주세요.</p>';
                        } catch(_) {}
                        return;
                    }
                    initializePage({
                        uid: (u && u.uid) ? u.uid : ('guest_' + Date.now()),
                        isGuest: true,
                        isAnonymous: true,
                        name: sessionStorage.getItem('guestName') || '비회원',
                        guestLookupKey: k,
                        guestLookupKeyLegacy: kl,
                        guestContact: (sessionStorage.getItem('guestContact') || '').replace(/[^0-9]/g, ''),
                        guestPwLast4: (sessionStorage.getItem('guestPwLast4') || '').trim()

                    });
                })();
                return;
            }

            if (user) {
                // 익명 로그인인데 비회원 세션(guestLookupKey)이 없으면 → 조회 페이지로 안내
                if (user.isAnonymous) {
                    // ✅ 익명 유저 + 비회원 세션 없음 → 주문조회 페이지로 안내
                    // postLoginRedirect 저장: 관리자 이메일 로그인 후 mypage로 복귀하도록
                    try { localStorage.setItem('postLoginRedirect', 'mypage.html'); } catch(e) {}
                    location.href = 'index.html';
                    return;
                }
                initializePage(user);
            } else {
                // ✅ 비로그인 상태 → 주문조회 페이지로 안내
                // postLoginRedirect 저장: 이메일 로그인 후 mypage로 복귀하도록
                try { localStorage.setItem('postLoginRedirect', 'mypage.html'); } catch(e) {}
                location.href = 'index.html';
            }
        });

	    window.showDetailsModal = showDetailsModal;
	    window.closeDetailsModal = closeDetailsModal;


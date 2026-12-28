// ============================================================
// admin.js — 관리자 페이지 전체 로직
//
// 주요 기능:
//   - Firebase Auth 로그인 상태 확인 (role=admin 만 진입 허용)
//   - 접수 목록 실시간 조회 (Firestore onSnapshot)
//   - 견적 상세 열람 / 상태 변경 / 수정 / 삭제
//   - 고객 1:1 채팅 메시지 실시간 수신·발송
//   - 파일 업로드 / 다운로드 처리
//   - 알림음 + 브라우저 데스크탑 알림 + 탭 제목 깜빡임
//   - 공지사항 CRUD / 홈페이지 콘텐츠 관리
// ============================================================

import { app, auth, db, storage, onAuthStateChanged, signOut,
         setPersistence, browserLocalPersistence, getMaintenanceModeState, saveMaintenanceMode,
         collection, onSnapshot, query, orderBy,
         doc, updateDoc, addDoc, serverTimestamp, deleteDoc,
         getDoc, setDoc, getDocs, writeBatch, deleteField,
         limit, where, ref, uploadBytesResumable, getDownloadURL, deleteObject, runTransaction,
} from "../firebase.js";
import { initHeader } from "../header.js";
import { loadAccountList, prepareAccountSave } from "./shared/company-accounts.js";
import "../session.js";
import { validateUploadFiles } from "../file-upload-policy.js";
import { activateAdminWorkspace, initAdminWorkspaceNavigation } from "./admin/price-workspace.js";
import { isPendingCancellation, canAdminDirectCancel, cancellationResolution } from "./admin/cancellation.js";
import { canAdminConvertEstimate, adminEstimatePrice, normalizeCustomerOrderRequestNote, convertEstimateToOrderByAdmin } from "./admin/estimate-conversion.js";
import { ADMIN_NOTIFICATION_KEY, readAdminNotificationPreference, notificationToggleText } from "./admin/notification-preference.js";
import { canHold, canResume, changeOrderHold } from "./shared/order-hold.js";
import { downloadAttachmentZip } from "./admin/attachment-zip.js";
import { renderChatAttachment, safeChatFileUrl, bindChatImageViewer, syncChatImageViewer, deleteChatAttachment, quoteAttachmentStoragePath } from "./shared/chat-attachments.js?v=20261126-audit";
import { createChatUploadSession, uniqueUploadName } from "./shared/chat-upload-session.js";
import { plainText, escapeHtml, safeFileUrl, normalizeQuote, parseQuoteItems } from "./shared/quote-safety.js";
bindChatImageViewer();
import { STAPLE_POSITIONS } from "./quote-book/staple-utils.js";
import { quoteMemos, memoVersion, mutateQuoteMemo } from "./admin/quote-memos.js?v=1";
import { fileStatus, needsFile, createChatFileCounts } from "./admin/file-status.js?v=1";
import { isTrashedQuote, changeQuoteTrash } from "./admin/quote-trash.js?v=1";
import { monthlyRevenue, renderMonthlyRevenue } from "./admin/monthly-revenue.js?v=20261125-calendar-year";

// 페이지 로드 시 헤더 렌더링 (관리자 페이지는 활성 메뉴 없음)
document.addEventListener("DOMContentLoaded", () => initHeader(""));

// ── 운영 로그 제어 ────────────────────────────────────────────
// DEBUG = false 이면 콘솔 출력 없음 (운영 시 로그 노출 방지)
    const DEBUG = false;
    // Ensure logger exists (global + local alias)
    const logger = (window.logger) ? window.logger : {
        log: (...args) => { if (DEBUG) console.log("[admin]", ...args); },
        warn: (...args) => { if (DEBUG) console.warn("[admin]", ...args); },
        error: (...args) => { if (DEBUG) console.error("[admin]", ...args); }
    };
    // 전역 오류(예상치 못한 런타임 오류) 방어: 사용자에게는 간단히 안내하고, 콘솔은 DEBUG일 때만 출력
    window.addEventListener('error', (event) => {
        logger.error('[GlobalError]', event?.message, event?.error);
        try { if (typeof showToast === 'function') showToast('일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', 'error'); } catch (_) {}
    });

    window.addEventListener('unhandledrejection', (event) => {
        logger.error('[UnhandledRejection]', event?.reason);
        try { if (typeof showToast === 'function') showToast('일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.', 'error'); } catch (_) {}
    });
        
        
        
        

        // Firebase 설정
        // =========================
        // [공통 브릿지] common.js가 접근할 수 있도록 Firebase Auth를 window로 노출
        // =========================
        try {
            window.auth = auth;
            window.onAuthStateChanged = onAuthStateChanged;
            window.signOut = signOut;
            if (typeof signInAnonymously !== 'undefined') window.signInAnonymously = signInAnonymously;
            window.__AUTH_READY = false;
            window.__currentUser = auth.currentUser || null;
            window.__currentFirebaseUser = auth.currentUser || null;
            onAuthStateChanged(auth, (u) => {
                window.__currentUser = u || null;
                window.__currentFirebaseUser = u || null;
                window.__AUTH_READY = true;
            });
      } catch (e) {
            logger.warn('[bridge] window expose failed:', e);
        }
await setPersistence(auth, browserLocalPersistence);
// 변수 초기화
        let quotesCache = [];
        let privateMemoCache = new Map(), memoUnsubscribe = null, listMemoQuoteId = null, listMemoEdit = null;
        const memoViews = new Map(), memoBusy = new Set();
        let trashedQuotesCache = [];
        const trashBusyIds = new Set();
        let quotesUnsubscribe = null, quotesLoaded = false, quotesSyncError = false, quotesServerReady = false, quoteGeneration = 0;
        function quoteDate(value) {
            try { if (value == null || value === '') return null; const d = typeof value.toDate === 'function' ? value.toDate() : new Date(typeof value.seconds === 'number' ? value.seconds * 1000 : value); return Number.isFinite(d.getTime()) ? d : null; } catch (_) { return null; }
        }
        function updateQuoteSyncLabel() {
            const label = document.getElementById('quote-sync-status');
            if (label) {
                label.textContent = quotesSyncError ? '연결이 끊겼습니다. 마지막 목록을 보여 드립니다.' : !quotesLoaded ? '불러오는 중' : !quotesServerReady ? '서버 연결 확인 중' : '실시간 연결';
                label.dataset.state = quotesSyncError ? 'error' : quotesLoaded && quotesServerReady ? 'live' : 'wait';
            }
            const reconnect = document.getElementById('quote-reconnect');
            if (reconnect) reconnect.hidden = !(quotesSyncError || (quotesLoaded && !quotesServerReady));
        }
        let currentPage = 1;
        let itemsPerPage = 20;
        let inquiriesCache = [];
        let usersCache = {};
	        // [추천기능] 새 접수 알림/NEW 배지용 상태값
	        // - 최초 onSnapshot 로드에서는 알림을 울리지 않기 위해 플래그 사용
	        // - NEW 배지는 해당 문서 id를 Set으로 관리
	        let isInitialQuotesSnapshot = true;
	        let isInitialInquiriesSnapshot = true;
	        const newQuoteIds = new Set();
        const handlingCancellationIds = new Set();
        const convertingEstimateIds = new Set();

        // =========================
        // [추천기능] 새 접수 알림/NEW 배지 유틸
        // =========================

        // 🔔 브라우저 알림 권한(최초 1회) 확보
        async function ensureNotificationPermission() {
            try {
                if (!("Notification" in window)) return false;
                if (Notification.permission === "granted") return true;

                // 사용자가 '차단'한 경우
                if (Notification.permission === "denied") return false;

                const permission = await Notification.requestPermission();
                return permission === "granted";
            } catch (e) {
                logger.warn("ensureNotificationPermission error:", e);
                return false;
            }
        }

        // 🟩 NEW 배지 해제(상세 열람 시)
        function markNewSeen(quoteId) {
            try {
                if (!quoteId) return;
                if (newQuoteIds.has(quoteId)) {
                    newQuoteIds.delete(quoteId);
                    // 리스트만 갱신(필터/정렬 반영)
                    renderQuotes();
                }
            } catch (e) { logger.warn("markNewSeen error:", e); }
        }

        // ✨ 탭 제목 깜빡임
        let __titleBlinkTimer = null;
        let __titleBlinkBaseTitle = document.title || "관리자";
        function startTitleBlink(message) {
            try {
                stopTitleBlink();
                __titleBlinkBaseTitle = document.title || __titleBlinkBaseTitle;
                const a = (message && String(message).trim()) ? String(message).trim() : "새 접수!";
                let toggle = false;
                let ticks = 0;

                __titleBlinkTimer = setInterval(() => {
                    toggle = !toggle;
                    document.title = toggle ? a : __titleBlinkBaseTitle;
                    ticks += 1;
                    // 약 12초 후 자동 종료(0.6s * 20)
                    if (ticks >= 20) stopTitleBlink();
                }, 600);
            } catch (e) { logger.warn("startTitleBlink error:", e); }
        }
        function stopTitleBlink() {
            if (__titleBlinkTimer) {
                clearInterval(__titleBlinkTimer);
                __titleBlinkTimer = null;
            }
            document.title = __titleBlinkBaseTitle || document.title;
        }
        window.addEventListener("focus", stopTitleBlink);
        
        // ── 알림음 재생 시스템 ─────────────────────────────────────
        // 브라우저 자동재생 차단(Autoplay Policy) 대응:
        //   - 첫 클릭 발생 시 unlockSoundsOnce() 로 오디오 잠금 해제
        //   - 쿨다운(cooldown) 으로 같은 소리가 연속 재생되는 것 방지
        //   - window.__notifsEnabled 로 소리 ON/OFF 전역 제어
        // Saved value must control the real global state (not an unused local variable).
        let initialEnabled = true;
        try { initialEnabled = readAdminNotificationPreference(window.localStorage); } catch (_) {}
        window.__notifsEnabled = initialEnabled;
        let __soundsUnlocked = false;
        const __soundCooldown = new Map(); // key -> lastTime(ms)
        function safePlay(audioEl, key, cooldownMs = 1800){
            try{
                if(window.__notifsEnabled === false) return;
                if(!audioEl) return;
                const k = key || audioEl.id || 'sound';
                const now = Date.now();
                const last = __soundCooldown.get(k) || 0;
                if (now - last < cooldownMs) return;
                __soundCooldown.set(k, now);
                try { audioEl.currentTime = 0; } catch(e) {}
                audioEl.play().catch(e => logger.log("Sound error:", e));
            }catch(e){ logger.log("safePlay error:", e); }
        }
        
        async function getLatestCustomerMessageType(quoteId){
            try{
                const qMsg = query(collection(db, `quotes/${quoteId}/messages`), orderBy("timestamp", "desc"), limit(1));
                const snap = await getDocs(qMsg);
                if (snap.empty) return 'text';
                const msg = (snap.docs[0].data() || {});
                // 고객이 보낸 메시지만 타입 판별(관리자 메시지면 일반 텍스트 취급)
                if (msg.sender === 'admin') return 'text';
                return msg.type || 'text';
            } catch(e) {
                logger.warn("getLatestCustomerMessageType error:", e);
                return 'text';
            }
        }

        async function unlockSoundsOnce(){
            if (__soundsUnlocked) return; // 이미 언락된 경우 재시도 불필요
            let anyUnlocked = false;
            try{
                const ids = ['notification-sound','message-sound','file-sound','inquiry-sound','edit-sound'];
                for (const id of ids){
                    const a = document.getElementById(id);
                    if (!a) continue;
                    try{
                        a.muted = true;
                        const p = a.play();
                        if (p && p.then) await p;
                        a.pause();
                        try { a.currentTime = 0; } catch(e) {}
                        anyUnlocked = true;
                    }catch(e){
                        // Sound remains locked until a real user gesture succeeds.
                    }finally{
                        a.muted = false;
                    }
                }
                if (anyUnlocked) {
                    __soundsUnlocked = true;
                    try { updateNotifStatus(); } catch(e) {}
                }
            }catch(e){ logger.warn("unlockSoundsOnce error:", e); }
        }

        // 🔓 첫 사용자 클릭으로 오디오 재생 권한(autoplay unlock) 확보
        document.addEventListener('click', () => { unlockSoundsOnce(); }, { once: true, capture: true });

        
        // ── 알림 토글 버튼 UI 동기화 ────────────────────────────
        // window에 등록해 admin.html 인라인 스크립트에서도 호출 가능
        function __updateNotifUIButton(){
            const on = (window.__notifsEnabled !== false);
            const text = notificationToggleText(on);
            const label = document.getElementById('notif-label');
            const button = document.getElementById('enable-notifs-btn');
            const icon  = document.getElementById('notif-icon');
            if(label) label.textContent = text.state;
            if(button) {
                button.setAttribute('aria-pressed', String(on));
                button.setAttribute('aria-label', text.action);
                button.title = text.action;
            }
            if(icon) icon.className = on ? 'fas fa-bell' : 'fas fa-bell-slash';
        }
        // admin.html 인라인 스크립트에서 접근할 수 있도록 전역 등록
        window.__updateNotifToggleUI = __updateNotifUIButton;
        function __setNotifsEnabled(v){
            window.__notifsEnabled = !!v;
            try{ localStorage.setItem(ADMIN_NOTIFICATION_KEY, window.__notifsEnabled ? '1' : '0'); }catch(e){}
            if (!window.__notifsEnabled) stopTitleBlink();
            __updateNotifUIButton();
            try{ updateNotifStatus(); }catch(e){}
        }
        // Keep other administrator tabs in sync with the same browser preference.
        window.addEventListener('storage', event => {
            if (event.key !== ADMIN_NOTIFICATION_KEY && event.key !== null) return;
            let current = window.__notifsEnabled !== false;
            try { current = readAdminNotificationPreference(window.localStorage, current); } catch (_) {}
            window.__notifsEnabled = current;
            if (!current) stopTitleBlink();
            __updateNotifUIButton();
            updateNotifStatus();
        });
        __updateNotifUIButton();

        // 글로벌 토글(버튼 인라인/이벤트 둘 다 사용)
        window.__toggleAdminNotifs = async function(){
            const on = (window.__notifsEnabled !== false);
            if(on){
                __setNotifsEnabled(false);
                try{ if(typeof showToast==='function') showToast('알림이 꺼졌습니다.', 'info'); }catch(e){}
                return;
            }
            // 켜는 경우: 권한 + 사운드 언락
            try{ await ensureNotificationPermission(); }catch(e){}
            try{ await unlockSoundsOnce(); }catch(e){}
            __setNotifsEnabled(true);
            try{ if(typeof showToast==='function') showToast('알림이 켜졌습니다.', 'success'); }catch(e){}
        };
        // ── 알림 상태 텍스트 갱신 ────────────────────────────────
        // 하단 고정 토글 버튼 위의 작은 상태 텍스트를 최신 상태로 업데이트
function updateNotifStatus(){
            const el = document.getElementById('notif-status');
            if(!el) return;
            const perm = (window.Notification && Notification.permission) ? Notification.permission : 'unsupported';
            const on = (window.__notifsEnabled !== false);
            // 알림이 제대로 울리지 않을 때만 이유를 알려 줍니다.
            el.textContent = !on ? '' : perm === 'denied' ? '브라우저가 알림을 막고 있어 소리로만 알려 드립니다.'
                : !__soundsUnlocked ? '화면을 한 번 누르면 알림 소리가 켜집니다.' : '';
            // 토글 UI도 동기화
            try { __updateNotifUIButton(); } catch(e) {}
        }


        // ── 새 접수 알림 트리거 ───────────────────────────────────
        // 새 견적이 들어오면 ① 소리 재생 ② 브라우저 알림 ③ 탭 제목 깜빡임을 동시에 실행
        async function fireNewIntakeAlert(count, firstQuote) {
            try {
                const n = Number(count) || 0;
                if (n <= 0 || window.__notifsEnabled === false) return;

                // 1) 소리
                const audioEl = document.getElementById('notification-sound');
                safePlay(audioEl, 'intake', 1500);

                // 2) 제목 깜빡임
                const titleMsg = n === 1 ? "새 접수 1건!" : `새 접수 ${n}건!`;
                startTitleBlink(titleMsg);

                // 3) 데스크탑 알림
                // Permission prompts are restricted to a user click on the toggle.
                const granted = window.Notification?.permission === 'granted';
                if (!granted) return;

                const orderName = firstQuote?.orderName || firstQuote?.ordererName || firstQuote?.guestName || "새 접수";
                const bodyParts = [];
                bodyParts.push(n === 1 ? "새 접수가 등록되었습니다." : `새 접수 ${n}건이 등록되었습니다.`);
                if (orderName) bodyParts.push(`(${orderName})`);

                const notif = new Notification("관리자 알림", {
                    body: bodyParts.join(" "),
                    silent: true
                });

                notif.onclick = () => {
                    try {
                        window.focus();
                        stopTitleBlink();
                    } catch (e) {}
                };
            } catch (e) {
                logger.warn("fireNewIntakeAlert error:", e);
            }
        }

        let currentQuoteId = null;
        let unsubscribeMessages = null;
        let unsubscribeFiles = null;
        let imagePreviewsCache = {};
        let completedFileInfo = null;
        let chatSending = false;
        const chatUpload = createChatUploadSession(path => deleteObject(ref(storage,path)), error => console.warn("Unsent chat file cleanup failed",error));
        let companyInfoCache = {};

        // DOM 요소 캐싱
        const DOMElements = {
            quoteListBody: document.getElementById('quote-list-body'),
            inquiryListBody: document.getElementById('inquiry-list-body'),
            
            // Auth
            authCheckOverlay: document.getElementById('auth-check-overlay'),
            authLoading: document.getElementById('auth-loading'),
            authDenied: document.getElementById('auth-denied'),
            mainContent: document.getElementById('main-content'),

            // Modals
            detailsModal: document.getElementById('detailsModal'),
            modalTitle: document.getElementById('modal-title'),
            modalContent: document.getElementById('modalContent'),
            
            companyInfoModal: document.getElementById('companyInfoModal'),
            imageManagementModal: document.getElementById('imageManagementModal'),
            homepageManagementModal: document.getElementById('homepageManagementModal'),
            cannedResponseManagementModal: document.getElementById('cannedResponseManagementModal'),
            inquiryDetailsModal: document.getElementById('inquiry-details-modal'),
            
            // Chat
            chatMessages: document.getElementById('chat-messages'),
        };

        // --- 공통 유틸리티 ---
        const sanitizeHTML = escapeHtml;

        function formatBytes(bytes) {
            try {
                const b = Number(bytes || 0);
                if (!Number.isFinite(b) || b <= 0) return '0B';
                const units = ['B','KB','MB','GB'];
                let v = b;
                let u = 0;
                while (v >= 1024 && u < units.length - 1) { v /= 1024; u += 1; }
                const dp = (u === 0) ? 0 : (u === 1 ? 0 : 1);
                return `${v.toFixed(dp)}${units[u]}`;
            } catch (e) {
                return '';
            }
        }

     
// 파일 다운로드 함수
// Admin order attachment ZIP: download each file once, keep individual links available.
document.addEventListener('click', async event => {
    const button = event.target.closest('[data-download-attachment-zip]');
    if (!button || button.disabled) return;
    const section = button.closest('#quote-attachments-section');
    if (!section) return;
    const status = section.querySelector('[data-attachment-zip-status]');
    const files = [...section.querySelectorAll('a.quote-attachment-download')].map(link => ({
        name: link.getAttribute('download'), url: link.href, size: Number(link.dataset.attachmentSize) || 0
    }));
    button.disabled = true;
    try {
        await downloadAttachmentZip(files, button.dataset.receipt, message => { status.textContent = message; });
        status.textContent = 'ZIP 다운로드를 시작했습니다.';
    } catch (error) {
        status.textContent = error.message || '전체 다운로드에 실패했습니다. 개별 다운로드를 이용해 주세요.';
    } finally {
        button.disabled = false;
    }
});

async function forceDownload(url, filename = 'download') {
    // [수정 1] URL이 없는 경우 방어 코드
    if (!url) return;

    // [수정 2] http로 시작하는 URL을 강제로 https로 변환 (보안 오류 해결 핵심)
    if (url.startsWith('http://')) {
        url = url.replace('http://', 'https://');
    }

    // 1. 파일명 인코딩 (한글 깨짐 방지)
    const encodedFilename = encodeURIComponent(filename);

    // 2. 파이어베이스 URL인지 확인
    if (url.includes('firebasestorage.googleapis.com')) {
        try {
            // URL 객체 생성
            const downloadUrl = new URL(url);
            
            // "response-content-disposition" 파라미터 추가
            downloadUrl.searchParams.set(
                'response-content-disposition', 
                `attachment; filename*=UTF-8''${encodedFilename}`
            );

            // 수정된 URL로 다운로드 시도
            const a = document.createElement('a');
            a.href = downloadUrl.toString();
            a.download = filename; 
            document.body.appendChild(a); // Firefox 등 호환성 위해 추가
            a.click();
            document.body.removeChild(a);
            return; 

        } catch (e) {
            logger.warn('URL 변환 실패, 일반 다운로드 시도:', e);
        }
    }

    // 3. 파이어베이스 주소가 아니거나 실패했을 때의 비상 대책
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
    } catch (e) {
        // 최후의 수단: 새 창으로 열기 (HTTPS 강제 변환된 URL 사용)
        window.open(url, '_blank');
    }
}

// [공통 수정] 클릭 이벤트 리스너 (무조건 다운로드 + HTTPS 강제 변환)
// ── 파일 다운로드 처리 ─────────────────────────────────────────
// Firebase Storage URL 에서 파일을 강제 다운로드 (PDF도 미리보기 아닌 저장)
// HTTP → HTTPS 자동 변환 + 한글 파일명 인코딩 처리

// 다운로드 실행 함수
function triggerNativeDownload(url, filename) {
    // [보안 패치] http 주소가 들어오면 무조건 https로 변환
    if (url.startsWith('http://')) {
        url = url.replace('http://', 'https://');
    }

    // [다운로드 강제] Firebase Storage URL인 경우, 강제 다운로드 파라미터 추가
    // 이 설정이 있으면 브라우저는 PDF라도 미리보기를 하지 않고 무조건 파일을 저장합니다.
    if (url.includes('firebasestorage.googleapis.com')) {
        try {
            const urlObj = new URL(url);
            // 한글 파일명 깨짐 방지 인코딩 + attachment 옵션 설정
            urlObj.searchParams.set(
                'response-content-disposition', 
                `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`
            );
            url = urlObj.toString();
        } catch (e) {
            logger.warn('URL 변환 중 오류(기본 URL 사용):', e);
        }
    }

    // 가상 링크를 생성하여 클릭 (CORS 오류를 피하는 가장 확실한 방법)
    const a = document.createElement('a');
    a.href = url;
    a.download = filename; // 일반적인 경우를 위한 대비
    a.target = '_self';    // 새 탭이 아닌 현재 프레임에서 다운로드 시도
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

// 2. 클릭 이벤트 리스너
// [최종 수정] 왼쪽 클릭 시 강제 다운로드 (window.open 방식)
document.addEventListener('click', async (e) => {
    // 1. 다운로드 버튼인지 확인
    const anchor = e.target.closest('a[data-force-download="1"]');
    if (!anchor) return;

    // 2. 그냥 열리는 것 방지
    e.preventDefault();
    e.stopPropagation();

    let url = anchor.href;
    
    // [파일명 정리]
    let filename = anchor.getAttribute('download') || anchor.getAttribute('data-name') || 'download';
    filename = filename.replace(/^\d+_+/, '');

    // [https 변환]
    if (url.startsWith('http://')) {
        url = url.replace('http://', 'https://');
    }

    // 모바일 Safari/Chrome은 비동기 fetch 이후의 새 창을 팝업으로 차단할 수 있습니다.
    // 사용자 터치 이벤트 안에서 다운로드 주소를 즉시 열어 브라우저의 저장 기능으로 연결합니다.
    const isMobileDownload = window.matchMedia('(max-width: 767px)').matches
        || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobileDownload) {
        try {
            if (url.includes('firebasestorage.googleapis.com')) {
                const urlObj = new URL(url);
                urlObj.searchParams.set('response-content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
                url = urlObj.toString();
            }

            const mobileLink = document.createElement('a');
            mobileLink.href = url;
            mobileLink.download = filename;
            mobileLink.target = '_blank';
            mobileLink.rel = 'noopener';
            document.body.appendChild(mobileLink);
            mobileLink.click();
            mobileLink.remove();
            showToast('파일 다운로드를 시작합니다.', 'success');
        } catch (err) {
            logger.warn('모바일 다운로드 실행 실패:', err);
            window.location.assign(url);
        }
        return;
    }

    try {
        // 3. [핵심] 브라우저가 파일을 직접 가져오게 시킴 (fetch)
        // 이렇게 하면 브라우저는 파일 내용을 메모리에 담습니다.
        const response = await fetch(url, { mode: 'cors' });
        
        if (!response.ok) throw new Error('Network response was not ok');

        // 4. 파일 내용을 'Blob(덩어리)'으로 변환
        const blob = await response.blob();
        
        // 5. 메모리에 있는 파일에 가짜 주소를 붙임 (이 주소는 현재 페이지와 동일한 출처로 인식됨)
        const blobUrl = window.URL.createObjectURL(blob);

        // 6. 가짜 링크를 만들어서 강제로 클릭
        const tempLink = document.createElement('a');
        tempLink.href = blobUrl;
        tempLink.download = filename; // 이제 브라우저는 이 속성을 무시하지 않고 무조건 따릅니다.
        document.body.appendChild(tempLink);
        
        tempLink.click(); // '저장' 실행!

        // 7. 뒷정리
        document.body.removeChild(tempLink);
        window.URL.revokeObjectURL(blobUrl);

    } catch (err) {
        // 만약 위 방식(CORS 등)으로 실패하면, 최후의 수단으로 새 창 열기 시도
        logger.warn('Blob 다운로드 실패, 대체 방식 시도:', err);
        
        // Firebase URL에 강제 다운로드 파라미터 붙이기
        if (url.includes('firebasestorage.googleapis.com')) {
            const urlObj = new URL(url);
            urlObj.searchParams.set('response-content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
            url = urlObj.toString();
        }
        window.open(url, '_blank');
    }
}, { capture: true });

        // Storage 다운로드 URL(https://firebasestorage.googleapis.com/v0/b/.../o/...)에서 object 경로를 추출
        // - attachments에 path가 없는 경우에도 Storage 삭제/다운로드 강제에 활용
        function extractStoragePathFromUrl(url) {
            try {
                if (!url) return '';
                const u = new URL(url);
                // /v0/b/<bucket>/o/<encodedPath>
                const m = u.pathname.match(/\/o\/(.+)$/);
                if (!m || !m[1]) return '';
                return decodeURIComponent(m[1]);
            } catch (e) {
                return '';
            }
        }
        
       // 접수 첨부파일 삭제: quotes/{quoteId}.attachments 배열에서 제거 + (가능하면) Storage 파일 삭제
        async function deleteQuoteAttachment(quoteId, match) {
            try {
                const refQuote = doc(db, 'quotes', quoteId);
                const snap = await getDoc(refQuote);
                if (!snap.exists()) return;
                const data = snap.data() || {};
                const atts = Array.isArray(data.attachments) ? data.attachments : [];
                const next = atts.filter(a => {
                    const p = (a?.path || '');
                    const u = (a?.url || '');
                    if (match?.path) return p !== match.path;
                    if (match?.url) return u !== match.url;
                    return true;
                });
                if (next.length === atts.length) {
                    showToast('삭제할 첨부파일을 찾지 못했습니다.', 'info');
                    return;
                }
                const matches = atts.filter(item => match?.path ? item?.path === match.path : item?.url === match?.url);
                const target = matches[0];
                const path = quoteAttachmentStoragePath(quoteId,target);
                if (!path) throw Error('첨부파일 경로 확인 실패');
                try { await deleteObject(ref(storage,path)); }
                catch (error) { if(error?.code !== 'storage/object-not-found') throw error; }
                // Read the newest list in a transaction so concurrently added files survive.
                await runTransaction(db,async tx => {
                    const fresh = await tx.get(refQuote);
                    if (!fresh.exists()) return;
                    const list = Array.isArray(fresh.data().attachments) ? fresh.data().attachments : [];
                    tx.update(refQuote,{attachments:list.filter(item => quoteAttachmentStoragePath(quoteId,item) !== path)});
                });
                showToast('첨부파일이 삭제되었습니다.', 'success');
                return true;
            } catch (e) {
                logger.error(e);
                showToast('첨부파일 삭제에 실패했습니다. 다시 시도해 주세요.', 'error');
                return false;
            }
        }

        function formatPhoneNumber(phone) {
            if (!phone) return '';
            const numbers = plainText(phone).replace(/[^0-9]/g, '');
            if (numbers.length === 11) return numbers.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3');
            if (numbers.length === 10) return numbers.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
            return plainText(phone);
        }

        function normalizePhoneLink(phone) {
            const raw = plainText(phone).trim();
            const digits = raw.replace(/\D/g, '');
            if (digits.length < 7) return '';
            return `${raw.startsWith('+') ? '+' : ''}${digits}`;
        }

        // 비회원 비밀번호가 '휴대폰 뒤 4자리'인 경우, 목록(실시간 접수)에서는 마지막 4자리를 가립니다.
        // (상세보기에서는 기본 마스킹 + '번호보기' 토글로 전체 표시 가능)
        function showToast(message, type = 'info') {
            const container = document.getElementById('toast-container');
            const toast = document.createElement('div');
            const icons = { success: 'fa-check-circle', error: 'fa-exclamation-circle', info: 'fa-info-circle' };
            toast.className = 'admin-toast';
            toast.dataset.type = type;
            toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
            toast.innerHTML = `<i class="fas ${icons[type] || icons.info}" aria-hidden="true"></i><span>${escapeHtml(message)}</span>`;
            try { window.__speakToast && window.__speakToast(message); } catch(e) {}
            
            container.appendChild(toast);
            setTimeout(() => toast.remove(), type === 'error' ? 6000 : 3500);
        }

        function showConfirmation(title, message) {
            return new Promise((resolve) => {
                const modal = document.getElementById('confirmationModal');
                const titleEl = document.getElementById('confirmationTitle');
                const msgEl = document.getElementById('confirmationMessage');
                const okBtn = document.getElementById('confirmActionBtn');
                const cancelBtn = document.getElementById('confirmCancelBtn');

                titleEl.textContent = title;
                msgEl.textContent = message;
                modal.classList.remove('hidden');

                const cleanup = () => {
                    modal.classList.add('hidden');
                    okBtn.onclick = null;
                    cancelBtn.onclick = null;
                }
                okBtn.onclick = () => { cleanup(); resolve(true); };
                cancelBtn.onclick = () => { cleanup(); resolve(false); };
            });
        }

        // --- 사양 텍스트 변환 (업데이트됨) ---
const printOptionMaps = {
    leaflet: {
        leaflet_paperPrint: "용지/사이즈/인쇄",
        leaflet_coating: "코팅",
        leaflet_finishing: "후가공",
    },
    flyer_poster: {
        flyer_sheet: "용지/사이즈/인쇄",
        flyer_coating: "코팅",
        flyer_finishing: "후가공",
    },
    invitation: {
        invitation_card: "카드 종류",
        invitation_finishing: "후가공",
        invitation_envelope: "봉투",
    }
};

        function getSpecText(key, value) {
            // Firestore settings/imagePreviews._meta.items 의 라벨이 있으면 우선 사용
            try {
                const items = imagePreviewsCache?._meta?.items || {};
                if (key === 'coverPaperType') {
                    const arr = Array.isArray(items.coverPaper) ? items.coverPaper : [];
                    const hit = arr.find(x => x && x.key === value);
                    if (hit) return hit.text || hit.label || hit.key;
                }
                if (key === 'innerPaperType') {
                    const arr = Array.isArray(items.innerPaper) ? items.innerPaper : [];
                    const hit = arr.find(x => x && x.key === value);
                    if (hit) return hit.text || hit.label || hit.key;
                }
            } catch (_) {}

            const paperMap = {
                'mimoon80': '미색모조 80g (일반)', 'mimoon100': '미색모조 100g (일반)',
                'baek80': '백색모조 80g (일반)', 'baek100': '백색모조 100g (일반)',
                'snow120': '스노우지 120g (고급)', 'snow150': '스노우지 150g (고급)',
                'snow200': '스노우지 200g', 'snow250': '스노우지 250g', 'arte190': '아르떼 190g',
                'none': '없음'
            };
            const printMap = {
                'none': '인쇄 안함', 'bw_simplex': '흑백 단면', 'bw_duplex': '흑백 양면',
                'color_simplex': '컬러 단면', 'color_duplex': '컬러 양면'
            };
            const bindingMap = {
                'perfect': '무선 제본 (책자)', 'wire': '와이어 제본 (스프링)',
                'saddle': '중철 제본 (스테이플러)', 'none': '제본 안함 (낱장)'
            };
            const sizeMap = { '1': 'A4', '0.9': 'B5', '1.8': 'B4', '2': 'A3', 'a5': 'A5' };
            const colorMap = { 'sky': '하늘색', 'green': '연두색', 'pink': '분홍색', 'yellow': '노란색' };

if ((printOptionMaps.leaflet && printOptionMaps.leaflet[key]) || 
    (printOptionMaps.flyer_poster && printOptionMaps.flyer_poster[key]) || 
    (printOptionMaps.invitation && printOptionMaps.invitation[key])) {
        return plainText(value).replace(/_/g, ' ') || '-';
}

            if (key === 'paper' || key.includes('Paper')) return paperMap[value] || value;
            if (key === 'print' || key.includes('Print')) return printMap[value] || value;
            if (key === 'binding' || key === 'bindingType') return bindingMap[value] || value;
            if (key === 'size' || key === 'paperSize') return sizeMap[value] || value;
            if (key === 'color' || key === 'interleafColor') return colorMap[value] || value;
            
            return plainText(value).replace(/_/g, ' ') || '-';
        }
// Account rows are private; the current selection is mirrored to public settings atomically.
    function appendCompanyAccountRow(account={}, selected=false) {
        const list=document.getElementById('company-account-list');
        const row=document.createElement('div');
        row.className='company-account-row';
        row.innerHTML='<div class="company-account-head"><label class="admin-check"><input type="radio" name="defaultCompanyAccount"> 기본 계좌로 사용</label><button type="button" data-remove-account class="link-danger" aria-label="계좌 삭제">삭제</button></div><div class="company-account-fields"><input data-account-field="bankName" aria-label="은행명" placeholder="은행" maxlength="50" class="form-input"><input data-account-field="accountNum" aria-label="계좌번호" placeholder="계좌번호" maxlength="80" class="form-input"><input data-account-field="accountHolder" aria-label="예금주" placeholder="예금주" maxlength="80" class="form-input"></div>';
        for(const key of ['bankName','accountNum','accountHolder'])row.querySelector('[data-account-field="'+key+'"]').value=account[key]||'';
        list.append(row);
        row.querySelector('input[type="radio"]').checked=selected||!list.querySelector('input[type="radio"]:checked');
        row.querySelector('[data-remove-account]').onclick=()=>{
            row.remove();
            if(!list.querySelector('input[type="radio"]:checked')){const first=list.querySelector('input[type="radio"]');if(first)first.checked=true;}
        };
    }
    function renderCompanyAccounts(data) {
        document.getElementById('company-account-list').replaceChildren();
        data.accounts.forEach((a,i)=>appendCompanyAccountRow(a,i===data.defaultIndex));
    }
    function collectCompanyAccounts() {
        const rows=[...document.querySelectorAll('#company-account-list .company-account-row')];
        return prepareAccountSave(rows.map(row=>Object.fromEntries([...row.querySelectorAll('[data-account-field]')].map(input=>[input.dataset.accountField,input.value]))), rows.findIndex(row=>row.querySelector('input[type="radio"]').checked));
    }
    document.getElementById('add-company-account')?.addEventListener('click',()=>appendCompanyAccountRow());
    // 회사 정보 불러오기 및 모달 열기
    async function openCompanyInfoModal() {
        try {
            const docRef = doc(db, "settings", "companyInfo");
            const [docSnap,privateSnap,paymentSnap] = await Promise.all([getDoc(docRef),getDoc(doc(db,"settings","companyBankAccounts")),getDoc(doc(db,"settings","paymentGuide"))]);
            companyInfoCache=docSnap.exists()?docSnap.data():{};
            renderCompanyAccounts(loadAccountList(privateSnap.exists()?privateSnap.data():null,companyInfoCache,paymentSnap.exists()?paymentSnap.data():{}));

            // 데이터가 있으면 캐시에 저장하고 폼에 입력
            if (docSnap.exists()) {
                companyInfoCache = docSnap.data();
                const form = document.getElementById('company-info-form');
                
                // 데이터 채우기 (ID 기반 매핑)
                const fields = ['bizNum', 'companyName', 'ceoName', 'address', 'bizCategory', 'bizType', 'tel', 'fax'];
                fields.forEach(key => {
                    const input = document.getElementById(key);
                    if (input) {
                        input.value = companyInfoCache[key] || '';
                    }
                });
                
                // 직인 이미지 미리보기
                const sealImg = document.getElementById('companySealPreview');
                if (companyInfoCache.sealUrl && sealImg) {
                    sealImg.src = companyInfoCache.sealUrl;
                }
            } else {
                showToast("저장된 회사 정보가 없습니다. 새로 입력해주세요.", "info");
            }
            // 모달 보이기
            DOMElements.companyInfoModal.classList.remove('hidden');
        } catch (error) {
            logger.error("회사 정보 로딩 에러:", error);
            console.error(error);
        showToast("공급자 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.", "error");
        }
    }

    // [수정] 회사 정보 저장 로직
    async function handleCompanyInfoSave(event) {
        // submit 이벤트(폼) / click 이벤트(버튼) 모두 대응
        if (event && typeof event.preventDefault === 'function') event.preventDefault();

        // event.target이 버튼일 수 있으니, 항상 form을 안정적으로 잡는다.
        const form = (event?.target && event.target.closest)
            ? (event.target.closest('form') || document.getElementById('company-info-form'))
            : document.getElementById('company-info-form');
        const sealFile = document.getElementById('companySealFile').files[0];
        
        let accountSave;
        try { accountSave=collectCompanyAccounts(); } catch(error) { showToast(error.message,'error'); return; }
        // 폼 데이터 수집
        const updatedInfo = {
            bizNum: document.getElementById('bizNum').value,
            companyName: document.getElementById('companyName').value,
            ceoName: document.getElementById('ceoName').value,
            address: document.getElementById('address').value,
            bizCategory: document.getElementById('bizCategory').value,
            bizType: document.getElementById('bizType').value,
            ...accountSave.publicData,
            tel: document.getElementById('tel').value,
            fax: document.getElementById('fax').value,
        };

        const saveBtn =
            document.getElementById('saveCompanyInfoBtn') ||
            (form ? form.querySelector('button[type="submit"]') : null) ||
            (event && event.submitter) ||
            null;

        // saveBtn이 없는 경우(마크업 변경/누락 등)에도 저장 로직은 진행되게 한다.
        const originalBtnText = (saveBtn && typeof saveBtn.textContent === 'string') ? saveBtn.textContent : null;
        if (saveBtn) {
            try {
                saveBtn.textContent = "저장 중...";
                saveBtn.disabled = true;
            } catch (_) {}
        }
        
        try {
            // 직인 파일 업로드 처리
            if (sealFile) {
                const storageRef = ref(storage, `settings/company_seal_${Date.now()}`);
                const uploadTask = await uploadBytesResumable(storageRef, sealFile);
                updatedInfo.sealUrl = await getDownloadURL(uploadTask.ref);
            } else if (companyInfoCache?.sealUrl) {
    updatedInfo.sealUrl = companyInfoCache.sealUrl;
}

            const batch=writeBatch(db);
            batch.set(doc(db,"settings","companyBankAccounts"),accountSave.privateData);
            batch.set(doc(db,"settings","companyInfo"),updatedInfo,{merge:true});
            batch.set(doc(db,"settings","paymentGuide"),accountSave.paymentData,{merge:true});
            await batch.commit();
            companyInfoCache = updatedInfo; // 캐시 업데이트
            showToast("회사 정보가 저장되었습니다.", "success");
            DOMElements.companyInfoModal.classList.add('hidden');
        } catch (error) {
            logger.error(error);
            showToast("저장 중 오류 발생", "error");
        } finally {
            if (saveBtn) {
                try {
                    if (originalBtnText !== null) saveBtn.textContent = originalBtnText;
                    saveBtn.disabled = false;
                } catch (_) {}
            }
        }
    }

    // 빠른 답변 목록 실시간 리스너
    let cannedResponsesCache = [];
    function listenToCannedResponses() {
        const q = query(collection(db, "cannedResponses"), orderBy("createdAt", "desc"));
        onSnapshot(q, async (snapshot) => {
            cannedResponsesCache = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            renderCannedResponses();
        });
    }

    // 빠른 답변 렌더링
    function renderCannedResponses() {
        const popoverList = document.getElementById('canned-response-list');
        const manageList = document.getElementById('response-list-container');
        
        if (popoverList) popoverList.innerHTML = '';
        if (manageList) manageList.innerHTML = '';

        if (popoverList && !cannedResponsesCache.length) popoverList.innerHTML = '<li class="admin-note">등록된 빠른 답변이 없습니다. "관리"에서 추가해 주세요.</li>';
        if (manageList && !cannedResponsesCache.length) manageList.innerHTML = '<p class="admin-note">자주 쓰는 답변을 아래에 등록해 두면 상담창에서 바로 불러올 수 있습니다.</p>';
        cannedResponsesCache.forEach(res => {
            const text = `<strong>${sanitizeHTML(res.title)}</strong><span>${sanitizeHTML(res.text)}</span>`;
            if (popoverList) {
                const li = document.createElement('li');
                li.innerHTML = `<button type="button">${text}</button>`;
                li.firstElementChild.onclick = () => {
                    const chatInput = document.getElementById('chat-input');
                    chatInput.value = res.text;
                    toggleCannedResponses(false);
                    chatInput.focus();
                };
                popoverList.appendChild(li);
            }
            if (manageList) {
                const div = document.createElement('div');
                div.className = 'canned-response-row';
                div.innerHTML = `<div>${text}</div><button type="button" class="delete-response-btn link-danger" data-id="${sanitizeHTML(res.id)}">삭제</button>`;
                manageList.appendChild(div);
            }
        });
    }
    function toggleCannedResponses(open) {
        const popover = document.getElementById('canned-response-popover');
        if (!popover) return;
        const next = open ?? popover.classList.contains('hidden');
        popover.classList.toggle('hidden', !next);
        document.getElementById('canned-response-btn')?.setAttribute('aria-expanded', String(next));
    }
    document.getElementById('canned-response-btn')?.addEventListener('click', () => toggleCannedResponses());
    document.getElementById('manage-canned-responses-btn')?.addEventListener('click', () => {
        toggleCannedResponses(false);
        document.getElementById('cannedResponseManagementModal').classList.remove('hidden');
    });
    document.addEventListener('click', event => {
        if (!event.target.closest?.('#canned-response-popover, #canned-response-btn')) toggleCannedResponses(false);
    });

        // --- 메인 로직: 견적 리스트 ---
        
        // ---------------------------------------------------------
        // UI 갱신용: 견적 리스트 재렌더(과거 코드 호환)
        // - 실데이터는 listenToQuotes()의 onSnapshot이 갱신함
        // - 일부 액션(첨부 삭제 등) 후 즉시 화면을 다시 그리기 위해 제공
        // ---------------------------------------------------------
        async function loadQuotes() {
            try {
                // Firestore onSnapshot 반영 타이밍을 약간 기다린 뒤 렌더링
                await new Promise((r) => setTimeout(r, 50));
            } catch (e) {}
            try { renderQuotes(); } catch (e) {}
            try { updateDashboard(); } catch (e) {}
            try { updateRevenueStats(); } catch (e) {}
        }

// ── Firestore 실시간 견적 목록 구독 ────────────────────────────
// 관리자 페이지 진입 시 호출. 새 접수/변경이 생기면 자동으로 화면을 갱신합니다.
async function listenToQuotes() {
            if (quotesUnsubscribe) return;
            const generation = ++quoteGeneration;
            const q = query(collection(db, "quotes"));
            quotesSyncError = false;
            updateQuoteSyncLabel();
            getDocs(collection(db, "users")).then(userDocs => {
                if (generation !== quoteGeneration) return;
                userDocs.forEach(doc => { usersCache[doc.id] = doc.data(); });
                if (quotesLoaded) renderQuotes();
            }).catch(e => logger.warn('Customer profile lookup failed', e));
            const onError = error => {
                if (generation !== quoteGeneration) return;
                quotesUnsubscribe = null;
                quotesSyncError = true;
                quotesServerReady = false;
                updateQuoteSyncLabel();
                renderQuotes();
                logger.error('Reception subscription failed', error);
            };
            try {
            quotesUnsubscribe = onSnapshot(q, { includeMetadataChanges: true }, async (snapshot) => {
                if (generation !== quoteGeneration) return;
                const fromCache = snapshot.metadata?.fromCache === true;
                if (fromCache && quotesLoaded) {
                    quotesServerReady = false;
                    updateQuoteSyncLabel();
                    return;
                }
                quotesServerReady = !fromCache;
                quotesLoaded = true;
                quotesSyncError = false;
                updateQuoteSyncLabel();
                // Do not ask for browser permission during automatic data loading.
                let hasNewUnread = false;
                let newIntakeCount = 0;
                let firstNewIntake = null;
                // 초기 로드 이후에만 '새 접수' 알림
                if (!isInitialQuotesSnapshot && !fromCache) {
                    const existingIds = new Set([...quotesCache,...trashedQuotesCache].map(q => q.id));
                    snapshot.docs.forEach(doc => {
                        if (existingIds.has(doc.id)) return;
                        const ch = { doc };
                        const data = ch.doc.data() || {};
                        if (isTrashedQuote(data)) return;
                        const status = (data.status === 'submitted' || data.status === '접수대기' || !data.status) ? '접수완료' : data.status;
                        // 접수완료로 들어온 신규 건만 알림
                        if (status === '접수완료') {
                            newIntakeCount += 1;
                            const qobj = { ...normalizeQuote(data), id: ch.doc.id };
                            if (!firstNewIntake) firstNewIntake = qobj;
                            newQuoteIds.add(ch.doc.id);
                        }
                    });
                }

                const trashedDocs = snapshot.docs.filter(d => isTrashedQuote(d.data()));
                const newQuotesCache = snapshot.docs.filter(d => !isTrashedQuote(d.data())).map(d => {
                    const data = normalizeQuote(d.data());
                    const total = (data.finalPrice ?? data.totalPrice ?? data.total ?? data.totalRounded ?? 0);
                    const supply = (data.supplyPrice ?? data.supply ?? (total ? Math.round(Number(total)/1.1) : 0));
                    const vat = (data.vat ?? data.vatPrice ?? (Number(total) - Number(supply)));
                    return {
                        ...data,
                        id: d.id,
                        finalPrice: Number(total) || 0,
                        supplyPrice: Number(supply) || 0,
                        vat: Number(vat) || 0
                    };
                });

                // 새 고객 메시지(텍스트/파일) 알림 후보(초기 로드 제외 + 상태변화 순간만)
                const unreadChangedIds = [];
                if (quotesCache.length > 0 && !fromCache && !isInitialQuotesSnapshot) {
                    newQuotesCache.forEach((newQuote) => {
                        const oldQuote = quotesCache.find(old => old.id === newQuote.id);
                        if (newQuote.hasUnreadAdminMessage && (!oldQuote || !oldQuote.hasUnreadAdminMessage)) {
                            unreadChangedIds.push(newQuote.id);
                        }
                    });
                }

                // 정책: 관리자 상세/상담창이 "열려있지 않을 때만" 새 고객 메시지 소리 알림
                const detailOpen = DOMElements.detailsModal && !DOMElements.detailsModal.classList.contains('hidden');
                if (!detailOpen && unreadChangedIds.length > 0) {
                    hasNewUnread = true;
                    window.__unreadChangedIds = unreadChangedIds; // 사운드 타입(파일/텍스트) 판별에 사용
                } else {
                    window.__unreadChangedIds = [];
                }

                trashedQuotesCache = trashedDocs.map(d => ({...d.data(),id:d.id}));
                quotesCache = newQuotesCache;
                renderQuoteTrash();
                const activeIds = new Set(quotesCache.map(q => q.id));
                for (const id of newQuoteIds) if (!activeIds.has(id)) newQuoteIds.delete(id);
                if (!fromCache) isInitialQuotesSnapshot = false;
                renderQuotes();
                updateDashboard();
                updateRevenueStats();

                // 새 접수 알림(소리 + 데스크탑 + 제목깜빡임)
                if (newIntakeCount > 0) {
                    fireNewIntakeAlert(newIntakeCount, firstNewIntake);
                }

                // 고객 메시지 알림(텍스트 vs 파일) - 상세/상담창이 닫혀있을 때만
                if (hasNewUnread) {
                    let useFileSound = false;
                    window.__hasUnreadEdit = false;
                    try{
                        const ids = Array.isArray(window.__unreadChangedIds) ? window.__unreadChangedIds : [];
                        // 너무 많은 경우 비용 방지: 최대 3건만 타입 확인
                        const checkIds = ids.slice(0, 3);
                        for (const qid of checkIds) {
                            const t = await getLatestCustomerMessageType(qid);
                            if (t === 'file') { useFileSound = true; break; }
                            if (t === 'system') { window.__hasUnreadEdit = true; }
                        }
                    }catch(e){ logger.warn("message/file sound decide error:", e); }
                    if (useFileSound) {
                        safePlay(document.getElementById('file-sound'), 'file', 1200);
                    } else if (window.__hasUnreadEdit) {
                        safePlay(document.getElementById('edit-sound'), 'edit', 1200);
                    } else {
                        safePlay(document.getElementById('message-sound'), 'message', 1200);
                    }
                }

            }, onError);
            } catch (error) { onError(error); }
        }

        // ── 접수 목록과 상세창이 함께 쓰는 표시 도우미 ──────────────
        const normalizeStatus = (s) => (s === 'submitted' || s === '접수대기' || !s) ? '접수완료' : s;
        const getCustomerName = (q) => q?.guestName || q?.ordererName || q?.userName || plainText(usersCache[q.userId]?.name) || '알수없음';
        const getCustomerContactRaw = (q) => q?.guestContactRaw || q?.guestContact || q?.ordererContact || q?.userContact || plainText(usersCache[q.userId]?.contact) || plainText(usersCache[q.userId]?.phone) || '';
        const isEstimateRequest = (q) => q?.requestType === 'estimate';
        const orderFiles = (q) => (Array.isArray(q?.attachments) ? q.attachments : []).filter(file => safeFileUrl(file?.url));
        const chatFileCounts = createChatFileCounts({
            listen: (id, next, fail) => onSnapshot(query(collection(db, `quotes/${id}/messages`), where("type", "==", "file")), snap => {
                // 연결 전의 빈 결과를 "없음"으로 오해하지 않습니다.
                if (snap.metadata?.fromCache && snap.empty) return;
                next(snap.docs.filter(d => d.data().sender === 'customer').length);
            }, error => { logger.warn('Chat file count failed', id, error); fail(error); }),
            onChange: id => {
                const q = quotesCache.find(item => item.id === id);
                const tag = document.querySelector(`#quote-list-body tr[data-quote-id="${CSS.escape(id)}"] [data-file-status]`);
                if (q && tag) tag.outerHTML = fileStatusHtml(q);
            },
        });
        function fileStatusHtml(q) {
            const { text, className, title } = fileStatus(orderFiles(q).length, chatFileCounts.get(q.id), needsFile({ ...q, status: normalizeStatus(q.status) }));
            return `<span data-file-status class="${className}" title="${title}"><i class="fas fa-paperclip" aria-hidden="true"></i> ${text}</span>`;
        }
        const getEstimateDisplayStatus = (q) => q?.status === '보류' ? '보류' : q?.estimateStatus === 'completed' ? '견적완료' : '견적요청';
        const isReceivedToday = (q) => { const start = new Date(); start.setHours(0,0,0,0); return (quoteDate(q.createdAt)?.getTime() ?? -Infinity) >= start.getTime(); };

        // 오늘·어제는 시각까지, 그 전은 날짜만 보여 줍니다.
        function receiptDateLabel(value) {
            const date = quoteDate(value);
            if (!date) return '날짜 미확인';
            const start = new Date(); start.setHours(0,0,0,0);
            const time = date.toLocaleTimeString('ko-KR', { hour:'2-digit', minute:'2-digit', hour12:false });
            if (date >= start) return '오늘 ' + time;
            if (date >= start.getTime() - 86400000) return '어제 ' + time;
            if (date.getFullYear() === start.getFullYear()) return date.toLocaleDateString('ko-KR', { month:'long', day:'numeric' });
            return date.toLocaleDateString('ko-KR');
        }

        function statusControlHtml(q) {
            const id = sanitizeHTML(q.id);
            const option = (value, label, selected) => `<option value="${value}" ${selected ? 'selected' : ''}>${label}</option>`;
            if (isPendingCancellation(q)) return `<span class="status-chip" data-status="취소요청">취소요청</span><small class="status-note">이전: ${sanitizeHTML(q.cancelPrevStatus || '-')}</small>`;
            if (q.status === '주문취소') return '<span class="status-chip" data-status="주문취소">주문취소</span>';
            if (q.status === '보류') return `
                <select aria-label="보류 상태 변경" class="status-select" data-status="보류" data-id="${id}">${option('보류', '보류', true)}${option('보류해제', '보류 해제')}</select>
                <small class="status-note">${q.holdBy === 'customer' ? '고객이 보류' : '관리자가 보류'}</small>`;
            if (q.cancelRequestState === 'rejected' || q.status === '취소거절') return '<span class="status-chip" data-status="취소거절">취소거절</span>';
            if (isEstimateRequest(q)) {
                const done = q.estimateStatus === 'completed';
                return `<select aria-label="견적 상태 변경" class="estimate-status-select" data-status="${done ? '견적완료' : '견적요청'}" data-id="${id}">
                    ${option('requested', '견적요청', !done)}${option('completed', '견적완료', done)}${canHold(q, 'admin') ? option('보류', '보류') : ''}</select>`;
            }
            const status = plainText(q.status);
            const known = ['접수완료', '작업중', '작업완료', '결제완료'].includes(status);
            return `<select aria-label="주문 상태 변경" class="status-select" data-status="${sanitizeHTML(status)}" data-id="${id}">
                ${known ? '' : option(sanitizeHTML(status), sanitizeHTML(status), true)}${option('접수완료', '접수완료', q.status === '접수완료')}${option('작업중', '작업중', q.status === '작업중')}${canHold(q, 'admin') ? option('보류', '보류') : ''}${option('작업완료', '작업완료', q.status === '작업완료')}${option('결제완료', '결제완료', q.status === '결제완료')}</select>`;
        }

        // 지금 이 주문에서 해야 할 일(주문 전환, 취소 처리)만 글자 버튼으로 보여 줍니다.
        function decisionButtonsHtml(q) {
            const id = sanitizeHTML(q.id), name = sanitizeHTML(getCustomerName(q));
            const busy = handlingCancellationIds.has(q.id) ? 'disabled' : '';
            if (isPendingCancellation(q)) return `
                <button type="button" class="approve-cancel-btn" data-id="${id}" aria-label="${name} 주문 취소 처리" ${busy}>${busy ? '처리 중…' : '취소 승인'}</button>
                <button type="button" class="reject-cancel-btn" data-id="${id}" aria-label="${name} 취소 요청 거절" ${busy}>거절</button>`;
            if (isEstimateRequest(q)) return canAdminConvertEstimate(q) ? `
                <button type="button" class="admin-convert-estimate-btn" data-id="${id}" title="고객 요청 확인 후 견적을 주문 접수로 전환" aria-label="${sanitizeHTML(q.orderName || '견적')} 고객 요청으로 주문 접수 전환" ${convertingEstimateIds.has(q.id) ? 'disabled' : ''}>${convertingEstimateIds.has(q.id) ? '전환 중…' : '주문 접수'}</button>` : '';
            const canCancel = q.status === '접수완료' && q.cancelRequestState !== 'rejected' && canAdminDirectCancel(q);
            return canCancel ? `<button type="button" class="direct-cancel-btn" data-id="${id}" title="사유를 적어 직접 주문취소" aria-label="${name} 관리자 직접 주문취소" ${busy}>주문취소</button>` : '';
        }

        function renderQuotes() {
            const tbody = document.getElementById('quote-list-body');
            const paginationContainer = document.getElementById('pagination-controls');
            if (!tbody || !paginationContainer) return;
            renderDetailControls();
            if (!quotesLoaded) {
                if (quotesSyncError) tbody.innerHTML = '<tr><td colspan="7" class="table-empty is-error">접수내역을 불러오지 못했습니다. "다시 연결"을 눌러 주세요.</td></tr>';
                return;
            }
            paginationContainer.replaceChildren();

            const searchTerm = document.getElementById('searchInput').value.trim().toLowerCase();
            const statusFilter = document.getElementById('statusFilter').value;
            document.querySelectorAll('[data-quick-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.quickFilter === statusFilter)));
            const resetButton = document.getElementById('quote-reset-filter');
            if (resetButton) resetButton.hidden = searchTerm === '' && statusFilter === 'all';

            const getCustomerContact = (q) => formatPhoneNumber(getCustomerContactRaw(q));
            const getDisplayPrice = (q) => {
                const v = q?.finalPrice ?? q?.totalPrice ?? 0;
                return Number.isFinite(Number(v)) ? Number(v) : 0;
            };

            const matchesFilters = (q) => {
                const name = getCustomerName(q);
                const contact = getCustomerContact(q);
                const title = q.orderName || q.title || '';
                const receiptNo = (q.receiptNo || "").toString();
                const rawPhone = String(getCustomerContactRaw(q));
                const searchHaystack = `${receiptNo} ${title} ${name} ${contact} ${rawPhone}`.toLowerCase();
                const phoneMatch = /^[\d\s()+.-]+$/.test(searchTerm) && searchTerm.replace(/\D/g, '').length >= 4 && rawPhone.replace(/\D/g, '').includes(searchTerm.replace(/\D/g, ''));
                return (searchTerm === '' || searchHaystack.includes(searchTerm) || phoneMatch) &&
                       (statusFilter === 'all'
                        || (statusFilter === 'today' && isReceivedToday(q))
                        || (statusFilter === 'unread' && !!q.hasUnreadAdminMessage)
                        || (statusFilter === '견적요청' && isEstimateRequest(q) && getEstimateDisplayStatus(q) === '견적요청')
                        || (statusFilter === '견적완료' && isEstimateRequest(q) && getEstimateDisplayStatus(q) === '견적완료')
                        || (q.status === statusFilter && !(statusFilter === '접수완료' && isEstimateRequest(q)))
                        || (statusFilter === '취소요청' && isPendingCancellation(q))
                        || (statusFilter === '취소거절' && (q.status === '취소거절' || q.cancelRequestState === 'rejected'))
                       );
            };

            const filteredQuotes = quotesCache
                .map(q => ({ ...q, status: normalizeStatus(q.status) }))
                .filter(q => {
                    try { return matchesFilters(q); } catch (error) {
                        // 접수 1건의 데이터 문제로 전체 목록이 멈추지 않도록 해당 건은 전체 보기에만 남깁니다.
                        logger.error('Reception filter failed', q.id, error);
                        return searchTerm === '' && statusFilter === 'all';
                    }
                })
                .sort((a, b) => {
                    const ta = quoteDate(a.createdAt)?.getTime() ?? -Infinity;
                    const tb = quoteDate(b.createdAt)?.getTime() ?? -Infinity;
                    return (ta === tb ? 0 : tb > ta ? 1 : -1) || String(a.id).localeCompare(String(b.id));
                });

            const count = document.getElementById('quote-result-count');
            if (count) count.textContent = filteredQuotes.length === quotesCache.length
                ? `전체 ${quotesCache.length.toLocaleString()}건`
                : `${filteredQuotes.length.toLocaleString()}건 찾음 (전체 ${quotesCache.length.toLocaleString()}건)`;
            if (filteredQuotes.length === 0) {
                currentPage = 1;
                tbody.innerHTML = `<tr><td colspan="7" class="table-empty">${quotesCache.length ? '조건에 맞는 접수내역이 없습니다.' : '아직 접수된 주문이 없습니다.'}</td></tr>`;
                return;
            }

            const totalPages = Math.ceil(filteredQuotes.length / itemsPerPage);
            // 필터를 바꿔 페이지 수가 줄면 1페이지로 돌아갑니다.
            if (currentPage > totalPages) currentPage = 1;
            const startIndex = (currentPage - 1) * itemsPerPage;
            const paginatedItems = filteredQuotes.slice(startIndex, startIndex + itemsPerPage);

            chatFileCounts.watch(paginatedItems.map(q => q.id));
            const renderRow = (q) => {
                const tr = document.createElement('tr');
                tr.className = `quote-row-clickable ${isPendingCancellation(q) ? 'is-cancel-request' : (q.hasUnreadAdminMessage ? 'is-unread' : '')}`;
                tr.dataset.quoteId = q.id;
                tr.tabIndex = 0;
                tr.setAttribute('aria-label', `${q.orderName || '접수 항목'} 상세보기`);

                const name = getCustomerName(q);
                const contact = getCustomerContact(q);
                const phoneLink = normalizePhoneLink(getCustomerContactRaw(q));
                const memos = quoteMemos(q, privateMemoCache.get(q.id));
                const hasMemo = memos.length > 0;
                const id = sanitizeHTML(q.id);
                const fullDate = quoteDate(q.createdAt)?.toLocaleString('ko-KR') || '';

                tr.innerHTML = `
                    <td class="reception-date-cell"><span class="row-date" title="${sanitizeHTML(fullDate)}">${receiptDateLabel(q.createdAt)}</span><span class="row-receipt">${sanitizeHTML(q.receiptNo || '-')}</span></td>
                    <td class="reception-order-cell">
                        <span class="row-title" title="${sanitizeHTML(q.orderName)}">${sanitizeHTML(q.orderName || '제목 없음')}</span>
                        <span class="row-tags">
                            <span>${q.productType === 'book' ? '책자/제본' : '디지털출력'}</span>
                            ${fileStatusHtml(q)}
                            ${isEstimateRequest(q) ? '<span class="is-estimate">견적만</span>' : ''}
                            ${q.hasUnreadAdminMessage ? '<span class="is-message">새 메시지</span>' : ''}
                            ${newQuoteIds.has(q.id) ? '<span class="is-new">새 접수</span>' : ''}
                        </span>
                    </td>
                    <td class="reception-memo-cell"><button type="button" class="quote-list-memo-btn ${hasMemo ? 'has-memo' : ''}" data-id="${id}" aria-label="${hasMemo ? '등록된 메모 ' + memos.length + '개 확인' : '관리자 메모 작성'}" title="${hasMemo ? '메모 ' + memos.length + '개 확인' : '메모 작성'}"><i class="fas fa-sticky-note" aria-hidden="true"></i></button></td>
                    <td class="reception-customer-cell">
                        <div class="customer-info-row">
                            <span class="customer-name">${sanitizeHTML(name)}</span>
                            ${contact ? `
                                <span class="customer-contact-group">
                                    <span class="customer-contact">${sanitizeHTML(contact)}</span>
                                    ${phoneLink ? `
                                        <span class="mobile-contact-actions" aria-label="${sanitizeHTML(name)} 연락처 바로가기">
                                            <a class="mobile-contact-action mobile-contact-action-call" href="tel:${sanitizeHTML(phoneLink)}" data-contact-action="call" aria-label="${sanitizeHTML(name)}에게 전화 걸기" title="전화 걸기">통화</a>
                                            <a class="mobile-contact-action mobile-contact-action-message" href="sms:${sanitizeHTML(phoneLink)}" data-contact-action="message" aria-label="${sanitizeHTML(name)}에게 문자 보내기" title="문자 보내기">문자</a>
                                        </span>
                                    ` : ''}
                                </span>
                            ` : ''}
                        </div>
                    </td>
                    <td class="reception-price-cell">${getDisplayPrice(q) ? getDisplayPrice(q).toLocaleString() + '원' : isEstimateRequest(q) ? '금액 미정' : '0원'}</td>
                    <td class="reception-status-cell">${statusControlHtml(q)}</td>
                    <td class="reception-actions-cell">
                        <div class="row-actions">
                            ${decisionButtonsHtml(q)}
                            <button type="button" class="admin-edit-quote-btn icon-button" data-id="${id}" title="주문 내용 수정"><i class="fas fa-pen" aria-hidden="true"></i></button>
                            ${isPendingCancellation(q) ? '' : `<button type="button" class="delete-quote-btn icon-button" data-id="${id}" title="휴지통으로 이동"><i class="fas fa-trash" aria-hidden="true"></i></button>`}
                        </div>
                    </td>
                `;
                return tr;
            };
            const rows = paginatedItems.map(q => {
                try { return renderRow(q); } catch (error) {
                    logger.error('Reception row render failed', q.id, error);
                    const tr = document.createElement('tr');
                    const td = document.createElement('td'); td.colSpan = 7; td.className = 'table-empty is-error';
                    td.textContent = '표시 오류 · 접수번호: ' + (q.receiptNo || q.id); tr.appendChild(td); return tr;
                }
            });
            tbody.replaceChildren(...rows);

            if (totalPages > 1) {
                const addPageButton = (label, page, { current = false, disabled = false, name = '' } = {}) => {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.textContent = label;
                    button.disabled = disabled;
                    if (name) button.setAttribute('aria-label', name);
                    if (current) button.setAttribute('aria-current', 'page');
                    button.onclick = () => {
                        currentPage = page;
                        renderQuotes();
                        document.querySelector('.list-toolbar')?.scrollIntoView({ block: 'nearest' });
                    };
                    paginationContainer.appendChild(button);
                };
                addPageButton('이전', currentPage - 1, { disabled: currentPage === 1 });
                const startPage = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
                for (let i = startPage; i <= Math.min(totalPages, startPage + 4); i++) addPageButton(String(i), i, { current: i === currentPage, name: `${i}페이지` });
                addPageButton('다음', currentPage + 1, { disabled: currentPage === totalPages });
            }
        }

        // Calendar-year chart; updates on the existing real-time quote snapshot.
        function updateRevenueStats() {
            const now = new Date();
            const months = monthlyRevenue(quotesCache, now);
            renderMonthlyRevenue(document.getElementById('revenue-stats-content'), months, now);
            const title = document.getElementById('revenue-title');
            if (title) title.textContent = now.getFullYear() + '년 월별 매출 현황';
            const period = document.getElementById('revenue-period');
            if (period) period.textContent = months[0].key + ' ~ ' + months.at(-1).key;
        }
// ── 대시보드 통계 갱신 ─────────────────────────────────────────
// 전체/대기/진행중/완료 접수 건수를 계산해 상단 카운터에 표시
function updateDashboard() {
            const orders = quotesCache.map(q => ({ ...q, status: normalizeStatus(q.status) }));
            const countOf = test => orders.filter(q => { try { return test(q); } catch (_) { return false; } }).length;
            const unansweredInquiries = inquiriesCache.filter(i => !(i.status === 'answered' || i.status === '답변완료')).length;
            // 숫자는 그 카드를 눌렀을 때 목록에 나오는 건수와 같습니다.
            const show = (id, value) => {
                const element = document.getElementById(id);
                if (!element) return;
                element.textContent = value.toLocaleString();
                element.closest('.stat-card')?.classList.toggle('is-empty', value === 0);
            };
            show('stat-today-new', countOf(isReceivedToday));
            show('stat-received', countOf(q => q.status === '접수완료' && !isEstimateRequest(q)));
            show('stat-in-progress', countOf(q => q.status === '작업중'));
            show('stat-awaiting-payment', countOf(q => q.status === '작업완료'));
            show('stat-unread-chats', countOf(q => !!q.hasUnreadAdminMessage));
            show('pending-cancel-count', countOf(isPendingCancellation));

            const indicator = document.getElementById('notification-indicator');
            if (indicator) {
                indicator.textContent = String(unansweredInquiries);
                indicator.classList.toggle('hidden', unansweredInquiries === 0);
                indicator.setAttribute('aria-label', `답변할 문의 ${unansweredInquiries}건`);
            }
        }

        const changingHoldIds = new Set();
        async function updateStatus(quoteId, newStatus) {
            if (newStatus === '보류' || newStatus === '보류해제') {
                if (changingHoldIds.has(quoteId)) return;
                changingHoldIds.add(quoteId);
                try {
                    const action = newStatus === '보류' ? 'hold' : 'resume';
                    const current = quotesCache.find(q => q.id === quoteId);
                    if (!(action === 'hold' ? canHold(current,'admin') : canResume(current,'admin'))) {
                        showToast('현재 상태에서는 변경할 수 없습니다.', 'info'); return;
                    }
                    if (!await showConfirmation(action === 'hold' ? '주문 보류' : '보류 해제',
                        action === 'hold' ? '해당 접수를 보류하고 작업을 중단합니다. 고객에게도 보류 상태가 표시됩니다. 계속하시겠습니까?' :
                        '보류를 해제하고 보류 전 상태로 복귀합니다. 계속하시겠습니까?')) return;
                    await changeOrderHold({db,doc,runTransaction,serverTimestamp,quoteId,actor:'admin',action});
                    showToast(action === 'hold' ? '보류 처리되었습니다.' : '보류가 해제되었습니다.', 'success');
                } catch(error) {
                    logger.error('order hold failed',error);
                    showToast('보류 상태 변경에 실패했습니다. 최신 상태를 확인해 주세요.', 'error');
                } finally {
                    changingHoldIds.delete(quoteId);
                    renderQuotes();
                }
                return;
            }
            try {
                await runTransaction(db, async tx => {
                    const ref = doc(db, 'quotes', quoteId);
                    const latest = await tx.get(ref);
                    if (!latest.exists() || latest.data().status === '보류' || isPendingCancellation(latest.data()) || latest.data().status === '주문취소') throw new Error('ORDER_STATE_CHANGED');
                    tx.update(ref, {status:newStatus});
                });
                showToast("상태가 변경되었습니다.", "success");
            } catch (error) { showToast("상태 변경 중 오류 발생", "error"); renderQuotes(); }
        }

        async function updateEstimateStatus(quoteId, newStatus) {
            try {
                if (!['requested', 'completed'].includes(newStatus)) return;
                const completed = newStatus === 'completed';
                await runTransaction(db, async tx => {
                    const quoteRef = doc(db, 'quotes', quoteId);
                    const snapshot = await tx.get(quoteRef);
                    if (!snapshot.exists() || !canAdminConvertEstimate(snapshot.data())) {
                        throw new Error('ESTIMATE_NOT_CONVERTIBLE');
                    }
                    tx.update(quoteRef, {
                        estimateStatus: completed ? 'completed' : 'requested',
                        estimateCompletedAt: completed ? serverTimestamp() : null,
                        hasUnreadCustomerMessage: true,
                        updatedAt: serverTimestamp(),
                    });
                });
                try {
                    await addDoc(collection(db, `quotes/${quoteId}/messages`), {
                        sender: 'admin',
                        timestamp: serverTimestamp(),
                        text: completed ? '견적 확인이 완료되었습니다. 견적서를 확인한 뒤 주문으로 전환할 수 있습니다.' : '견적 내용을 확인하고 있습니다.',
                        type: 'system',
                    });
                } catch (messageError) { logger.warn('estimate status message failed', messageError); }
                showToast(completed ? '견적완료로 변경되었습니다.' : '견적요청 상태로 변경되었습니다.', 'success');
            } catch (error) { showToast('견적 상태 변경 중 오류가 발생했습니다.', 'error'); }
        }

        // Customer-requested production of an estimate. Use the saved quote itself:
        // no duplicate order, changed receipt number or lost attachments/messages.
        async function convertCustomerRequestedEstimate(quoteId) {
            if (!quoteId || convertingEstimateIds.has(quoteId)) return;
            convertingEstimateIds.add(quoteId);
            renderQuotes();
            try {
                const snapshot = await getDoc(doc(db, 'quotes', quoteId));
                if (!snapshot.exists() || !canAdminConvertEstimate(snapshot.data())) {
                    showToast('이 견적은 이미 주문으로 전환되었거나 전환할 수 없는 상태입니다.', 'info');
                    return;
                }
                const original = snapshot.data();
                const price = adminEstimatePrice(original);
                if (price === null) {
                    showToast('견적금액을 확인할 수 없습니다. 금액을 수정한 후 전환해 주세요.', 'error');
                    return;
                }
                const noteInput = window.prompt(
                    '고객의 작업 진행 요청 내용을 입력하세요.\n(예: 전화로 제작 요청, 채팅으로 주문 승인)\n이 내용은 고객 상담 기록에도 표시됩니다.',
                    '전화로 작업 진행 요청'
                );
                if (noteInput === null) return;
                const note = normalizeCustomerOrderRequestNote(noteInput);
                if (!note) {
                    showToast('고객의 요청 내용을 입력해야 주문으로 전환할 수 있습니다.', 'info');
                    return;
                }
                const amount = price > 0 ? `${price.toLocaleString('ko-KR')}원` : '미확정(0원)';
                const agreed = await showConfirmation('관리자 주문 접수 전환',
                    `고객 요청이 확인된 견적을 주문으로 전환합니다.\n현재 견적금액: ${amount}\n접수번호와 파일·상담기록은 유지되며 상태는 접수완료가 됩니다. ${price === 0 ? '금액이 미확정이므로 작업 전 금액을 반드시 확인하세요. ' : ''}계속하시겠습니까?`);
                if (!agreed) return;
                await convertEstimateToOrderByAdmin({
                    db, doc, collection, runTransaction, serverTimestamp,
                    quoteId, expectedPrice: price, customerRequestNote: note,
                    actorUid: auth.currentUser?.uid,
                });
                showToast('고객 요청에 따라 주문 접수로 전환했습니다. 기존 견적번호를 유지합니다.', 'success');
            } catch (error) {
                logger.error('convertCustomerRequestedEstimate failed', error);
                const stale = ['ESTIMATE_NOT_CONVERTIBLE', 'ESTIMATE_PRICE_CHANGED'].includes(error?.message);
                showToast(stale
                    ? '견적 상태나 금액이 변경되었습니다. 목록을 새로 확인한 뒤 다시 진행해 주세요.'
                    : '주문 전환에 실패했습니다. 관리자 권한과 연결 상태를 확인해 주세요.',
                    stale ? 'info' : 'error');
            } finally {
                convertingEstimateIds.delete(quoteId);
                renderQuotes();
            }
        }

        // A customer only requests cancellation. The administrator makes
        // the final decision from the list without deleting the quote/files.
        async function resolveCancelRequest(quoteId, decision) {
            if (!quoteId || handlingCancellationIds.has(quoteId)) return;
            const quoteRef = doc(db, 'quotes', quoteId);
            let reason = '';
            try {
                const latest = await getDoc(quoteRef);
                if (!latest.exists() || (decision === 'direct'
                    ? !canAdminDirectCancel(latest.data())
                    : !isPendingCancellation(latest.data()))) {
                    showToast('이미 취소되었거나 처리할 수 없는 주문입니다.', 'info');
                    return;
                }

                if (decision === 'reject' || decision === 'direct') {
                    const answer = window.prompt(
                        decision === 'direct'
                            ? '직접 취소 사유를 입력해 주세요. (필수·고객 주문조회에 표시됩니다. 취소 버튼을 누르면 처리되지 않습니다)'
                            : '취소거절 사유를 입력하세요. (선택, 취소 버튼을 누르면 처리되지 않습니다)',
                        ''
                    );
                    if (answer === null) return;
                    reason = answer.trim().slice(0, 500);
                    if (decision === 'direct' && !reason) {
                        showToast('고객에게 안내할 취소 사유를 입력해 주세요.', 'error');
                        return;
                    }
                }
                const title = decision === 'approve' ? '주문취소 처리' : decision === 'direct' ? '관리자 직접 취소' : '취소요청 거절';
                const status = String(latest.data()?.status || '접수완료');
                const isInProduction = /작업중|제작|작업완료|결제완료/.test(status);
                const message = decision === 'approve'
                    ? '고객의 취소요청을 승인하여 주문 상태를 주문취소로 변경합니다. 접수내역과 첨부파일은 삭제하지 않습니다. 진행하시겠습니까?'
                    : decision === 'direct'
                        ? `고객의 홈페이지 취소요청 없이 관리자가 직접 주문을 취소합니다. 현재 상태: ${status}. 고객에게 표시될 취소 사유: ${reason}. ${isInProduction ? '이미 제작·결제가 진행되었을 수 있으니 환불 및 제작 중단 여부를 별도로 확인하세요. ' : ''}접수내역과 파일은 보존되며 자동 환불은 실행되지 않습니다. 계속할까요?`
                        : '취소요청을 거절하고 고객에게 결과를 안내합니다. 진행하시겠습니까?';
                if (!await showConfirmation(title, message)) return;

                handlingCancellationIds.add(quoteId);
                renderQuotes();
                await runTransaction(db, async (tx) => {
                    // Re-check within the transaction: two admins cannot process
                    // one request twice, even if both had a stale list.
                    const current = await tx.get(quoteRef);
                    if (!current.exists()) throw new Error('CANCEL_ALREADY_HANDLED');
                    const resolution = cancellationResolution(current.data(), decision, reason);
                    const timestamp = serverTimestamp();
                    const update = {
                        status: resolution.status,
                        cancelRequestState: resolution.cancelRequestState,
                        cancelHandledAt: timestamp,
                        cancelResolvedBy: 'admin',
                        hasUnreadCustomerMessage: true,
                        lastMessage: resolution.message,
                        lastMessageAt: timestamp,
                        updatedAt: timestamp
                    };
                    if (decision === 'approve') update.cancelApprovedAt = timestamp;
                    else if (decision === 'direct') {
                        update.cancelDirectAt = timestamp;
                        update.cancelSource = 'admin_direct';
                        update.cancelReason = resolution.cancelReason;
                        update.cancelPrevStatus = current.data().status || '접수완료';
                    } else {
                        update.cancelRejectedAt = timestamp;
                        update.cancelRejectedReason = resolution.cancelRejectedReason;
                    }
                    const messageRef = doc(collection(db, 'quotes', quoteId, 'messages'));
                    tx.update(quoteRef, update);
                    tx.set(messageRef, {
                        sender: 'admin',
                        type: 'system',
                        text: resolution.message,
                        timestamp,
                        readByCustomer: false
                    });
                });
                showToast(decision === 'direct'
                    ? '관리자 직접 취소가 완료되었습니다. 고객 마이페이지에 처리 결과가 표시됩니다.'
                    : decision === 'approve'
                        ? '주문 취소를 확정하고 고객에게 알렸습니다.'
                        : '취소요청을 거절하고 고객에게 알렸습니다.', 'success');
            } catch (error) {
                logger.error('resolveCancelRequest failed', error);
                const stale = error?.message === 'CANCEL_ALREADY_HANDLED';
                showToast(stale ? '다른 관리자에 의해 이미 처리된 요청입니다. 목록을 확인해 주세요.' : `취소 처리 중 오류가 발생했습니다. (${error?.code || 'unknown'})`, stale ? 'info' : 'error');
            } finally {
                handlingCancellationIds.delete(quoteId);
                renderQuotes();
            }
        }

        function renderQuoteTrash() {
            const count = document.getElementById('quote-trash-count');
            const list = document.getElementById('quote-trash-list');
            if (count) count.textContent = String(trashedQuotesCache.length);
            if (!list) return;
            if (!trashedQuotesCache.length) {
                const empty = document.createElement('p');
                empty.className = 'admin-note';
                empty.textContent = '휴지통에 보관된 접수내역이 없습니다.';
                list.replaceChildren(empty);
                return;
            }
            const rows = [...trashedQuotesCache].sort((a,b) => (quoteDate(b.trashDeletedAt)?.getTime() || 0) - (quoteDate(a.trashDeletedAt)?.getTime() || 0)).map(q => {
                const row = document.createElement('div');
                row.className = 'trash-row';
                const description = document.createElement('div');
                const title = document.createElement('div'); title.className = 'trash-row__title';
                title.textContent = (q.trashReceiptNo || q.id) + ' · ' + (q.trashOrderName || '제목 없음');
                const meta = document.createElement('div'); meta.className = 'trash-row__meta';
                meta.textContent = [q.trashCustomerName, q.trashOriginalStatus, '삭제: ' + (quoteDate(q.trashDeletedAt)?.toLocaleString('ko-KR') || '날짜 미확인')].filter(Boolean).join(' · ');
                description.append(title,meta);
                const restore = document.createElement('button');
                restore.type = 'button'; restore.className = 'btn btn-secondary btn-sm';
                restore.dataset.restoreQuote = q.id; restore.disabled = trashBusyIds.has(q.id);
                restore.textContent = restore.disabled ? '처리 중…' : '복원';
                row.append(description,restore);
                return row;
            });
            list.replaceChildren(...rows);
        }

        async function handleQuoteTrash(quoteId, action) {
            if (trashBusyIds.has(quoteId)) return;
            trashBusyIds.add(quoteId);
            try {
                const moving = action === 'trash';
                if (!await showConfirmation(moving ? '접수내역 휴지통 이동' : '접수내역 복원', moving
                    ? '접수내역을 휴지통으로 이동하시겠습니까? 첨부파일과 채팅은 보존되며 관리자가 복원할 수 있습니다.'
                    : '원래 접수번호, 주문 상태, 첨부파일 및 채팅 내역을 복원하시겠습니까?')) return;
                await changeQuoteTrash({db,doc,runTransaction,serverTimestamp,quoteId,actorUid:auth.currentUser?.uid,action});
                if (moving) {
                    newQuoteIds.delete(quoteId);
                    if (currentQuoteId === quoteId) document.getElementById('closeModalBtn')?.click();
                }
                showToast(moving ? '휴지통으로 이동했습니다.' : '접수내역을 복원했습니다.', 'success');
            } catch (error) {
                logger.error('Quote trash action failed', error);
                showToast(action === 'trash' ? '휴지통 이동 실패. 기존 접수내역을 확인해 주세요.' : '복원 실패. 휴지통을 다시 확인해 주세요.', 'error');
            } finally {
                trashBusyIds.delete(quoteId);
                renderQuoteTrash();
            }
        }
        async function deleteQuote(quoteId) { return handleQuoteTrash(quoteId,'trash'); }

        // ── 상세창 내용 ────────────────────────────────────────────
        const won = (value) => Math.round(Number(value) || 0).toLocaleString() + '원';
        const detailRow = (label, valueHtml, className = '') => `<div class="${className}"><dt>${label}</dt><dd>${valueHtml}</dd></div>`;
        const costTable = (rows, totalLabel, total) => rows.length ? `
            <details class="detail-cost"><summary>금액 계산 내역</summary>
                <table><tbody>${rows.map(([label, formula, value]) => `<tr><th scope="row">${label}</th><td>${formula || ''}</td><td>${value}</td></tr>`).join('')}</tbody>
                <tfoot><tr><th scope="row" colspan="2">${totalLabel}</th><td>${total}</td></tr></tfoot></table>
            </details>` : '';

        function detailCustomerHtml(quote) {
            const s = sanitizeHTML;
            const user = usersCache[quote.userId] || {};
            const rawPhone = quote.guestContact || quote.ordererContact || plainText(user.contact) || plainText(user.phone) || '';
            const full = formatPhoneNumber(rawPhone);
            const phoneLink = normalizePhoneLink(getCustomerContactRaw(quote));
            const tax = quote.taxInvoiceInfo ? '신청함 (아래 참고)' : '신청 안 함';
            return `
                <section class="detail-section">
                    <h3>고객</h3>
                    <dl class="detail-list">
                        ${detailRow('이름', s(quote.guestName || quote.ordererName || user.name || quote.userName || '-'))}
                        ${detailRow('연락처', (s(full) || '-') + (phoneLink ? `<span class="detail-contact"><a href="tel:${s(phoneLink)}">전화</a><a href="sms:${s(phoneLink)}">문자</a></span>` : ''))}
                        ${quote.ordererCompany ? detailRow('소속', s(quote.ordererCompany)) : ''}
                        ${detailRow('세금계산서', tax)}
                        ${quote.orderConversionSource === 'admin_customer_request' ? detailRow('주문 전환', '관리자가 견적을 주문으로 전환 · ' + s(quote.adminConversionReason || '고객 요청 확인'), 'is-wide') : ''}
                    </dl>
                </section>`;
        }

        function detailFilesHtml(quote) {
            const s = sanitizeHTML;
            const files = orderFiles(quote);
            if (!files.length) return '';
            return `
                <section id="quote-attachments-section" class="detail-section">
                    <div class="detail-section__head"><h3>주문 파일 ${files.length}개</h3>
                        ${files.length > 1 ? `<button type="button" data-download-attachment-zip data-receipt="${s(quote.receiptNo || '접수')}" class="btn btn-secondary btn-sm">전체 다운로드 (ZIP)</button>` : ''}</div>
                    ${files.map((file, i) => {
                        const name = s(file?.name || `첨부파일_${i + 1}`);
                        const url = s(safeFileUrl(file.url));
                        return `
                        <div class="quote-attachment-item">
                            <div class="quote-attachment-info"><strong>${name}</strong><small>${formatBytes(file?.size || 0)}</small></div>
                            <div class="quote-attachment-actions">
                                <a href="${url}" data-force-download="1" data-attachment-size="${Number(file?.size) || 0}" download="${name}" target="_blank" rel="noopener" class="quote-attachment-download">다운로드</a>
                                <button type="button" class="quote-attachment-delete delete-attachment-btn" data-path="${s(file?.path || '')}" data-url="${url}">삭제</button>
                            </div>
                        </div>`;
                    }).join('')}
                    <p data-attachment-zip-status role="status" class="admin-note"></p>
                </section>`;
        }

        function bookItemHtml(item, breakdown) {
            const s = sanitizeHTML;
            const rows = [];
            const hasCover = item.coverPaperType && item.coverPaperType !== 'none';
            if (item.bindingType) {
                const direction = { 'landscape-top':'가로상철', 'landscape-left':'가로좌철', 'portrait-left':'세로좌철', 'portrait-top':'세로상철' }[item.bindingDirection] || '세로좌철';
                rows.push(['제본', s(getSpecText('binding', item.bindingType)) + (item.bindingType === 'none' ? '' : ` · ${direction}`)]);
            }
            if (item.stapleEnabled) rows.push(['스테플', `<b>요청함 · ${s(STAPLE_POSITIONS[item.staplePosition] || '위치 확인 필요')}</b>`]);
            if (hasCover) {
                const side = (on, mode) => on ? (mode === 'duplex' ? '양면' : '단면') : '인쇄 안함';
                const hasWireSides = item.bindingType === 'wire' && item.wireCoverFront !== undefined;
                const print = hasWireSides
                    ? `앞표지 ${side(item.wireCoverFront, item.wireCoverFrontMode)} · 뒷표지 ${side(item.wireCoverBack, item.wireCoverBackMode)}`
                    : s(getSpecText('print', item.coverPrintType));
                const extras = [item.coverCoating && '코팅', item.coverOshi && '오시', item.coverDesign && '표지 디자인'].filter(Boolean);
                rows.push(['표지', [s(getSpecText('paper', item.coverPaperType)), print, ...extras].join(' · ')]);
            } else if (item.bindingType && item.bindingType !== 'none') rows.push(['표지', '표지 없음']);
            const inners = Array.isArray(item.innerSections) ? item.innerSections : [];
            inners.forEach((inner, i) => rows.push([inners.length > 1 ? `내지 ${i + 1}` : '내지',
                `${s(getSpecText('size', inner?.paperSize))} · ${s(getSpecText('paper', inner?.innerPaperType))} · ${s(getSpecText('print', inner?.innerPrintType))} · <b>${s(inner?.innerPages)}쪽</b>`]));
            if (item.interleafSheets > 0) rows.push(['간지', `${s(getSpecText('color', item.interleafColor))} ${s(item.interleafSheets)}장${item.includeInterleaf ? ' (내지 쪽수에 포함)' : ''}`]);

            const cost = [];
            if (breakdown.cover) cost.push(['표지', `${won(breakdown.cover.unitPrice)} × ${s(item.quantity)}부`, won(breakdown.cover.amount)]);
            if (Array.isArray(breakdown.inners)) breakdown.inners.forEach(inner => cost.push([`내지 ${s(inner?.index)}`, `${won(inner?.unitPricePerPage)} × ${s(inner?.pages)}쪽 × ${s(item.quantity)}부`, won(inner?.amount)]));
            if (breakdown.interleaf) cost.push(['간지', `${won(breakdown.interleaf.unitPrice)} × ${(Number(breakdown.interleaf.sheets) * Number(item.quantity) || 0).toLocaleString()}장`, won(breakdown.interleaf.amount)]);
            if (breakdown.binding) cost.push(['제본', `${won(breakdown.binding.unitPrice)} × ${s(item.quantity)}부`, won(breakdown.binding.amount)]);
            if (breakdown.etc?.coverDesign) cost.push(['표지 디자인', '', won(breakdown.etc.coverDesign)]);
            if (breakdown.etc?.coverOshi) cost.push(['오시', '', won(breakdown.etc.coverOshi)]);
            const total = Number(item.itemTotal || breakdown.itemTotal || item.unitPrice * item.quantity) || 0;
            return { rows, cost: costTable(cost, '소계', won(total)) };
        }

        function printItemHtml(quote, item, breakdown) {
            const s = sanitizeHTML;
            const spec = item.specsText || item.spec || null;
            const pricing = item.pricing && typeof item.pricing === 'object' ? item.pricing : null;
            const rows = spec && typeof spec === 'object'
                ? Object.entries(spec).filter(([, value]) => plainText(value).trim() !== '').map(([key, value]) => [s(key.replace(/_/g, ' ')), s(plainText(value).replace(/_/g, ' '))])
                : [];
            const isPrintItem = quote.productType === 'print' || item.productType === 'print' || item.category === 'digital_print' || item.type === 'digital_print';
            const saved = breakdown.digital_print && typeof breakdown.digital_print === 'object' ? breakdown.digital_print : breakdown;
            const cost = Object.keys(saved).length ? saved : pricing ? {
                ...pricing, unitPrice: item.unitPrice,
                mul: spec?.['사이즈계수'] || spec?.sizeMultiplier || null, sides: spec?.['인쇄면'] || spec?.sides || null,
            } : null;
            if (!isPrintItem || !cost) return { rows, cost: '' };

            const lines = [];
            const money = (label, value, note = '') => { if (Number(value)) lines.push([label, note, won(value)]); };
            const quantity = Number(item.quantity);
            const total = Number(item.itemTotal || cost.totalRounded || cost.total || cost.totalPrice) || 0;
            if (cost.unitPrice != null) lines.push(['기준 단가', 'A4 · 1면 · 200g', won(cost.unitPrice)]);
            if (cost.mul != null) lines.push(['크기 계수', '', Number.isFinite(Number(cost.mul)) ? Number(cost.mul).toFixed(3) : s(cost.mul)]);
            lines.push(['인쇄면', '', cost.sides === 2 || String(cost.sides).includes('양면') ? '양면' : '단면']);
            if (Number.isFinite(quantity)) lines.push(['수량', '', quantity.toLocaleString() + '매']);
            money('출력비', cost.basePrint);
            money('오시', cost.oshiCost, cost.oshiLines ? s(cost.oshiLines) + '줄' : '');
            money('절삭 전 합계', cost.totalRaw);
            money('10원 단위 절삭', cost.roundingDiff);
            money('공급가액', pricing?.supply);
            money('부가세', pricing?.vat);
            if (quantity > 0 && total > 0) lines.push(['한 장 평균', '부가세·후가공 포함', (total / quantity).toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + '원']);
            return { rows, cost: costTable(lines, '소계', won(total)) };
        }

        function detailItemsHtml(quote) {
            const s = sanitizeHTML;
            const items = parseQuoteItems(quote.formData || quote.items);
            const breakdowns = parseQuoteItems(quote.breakdownData);
            return items.map((item, index) => {
                const isBook = quote.productType === 'book' || item.productType === 'book';
                const breakdown = breakdowns[index] || {};
                const { rows, cost } = isBook ? bookItemHtml(item, breakdown) : printItemHtml(quote, item, breakdown);
                const quantity = Number(item.quantity);
                const title = s(item.orderName || item.title || quote.orderName);
                return `
                <section class="detail-section">
                    <div class="detail-section__head"><h3>${items.length > 1 ? `${index + 1}. ${title}` : '사양'}</h3>
                        ${Number.isFinite(quantity) && quantity > 0 ? `<strong class="detail-quantity">${quantity.toLocaleString()}${isBook ? '부' : '매'}</strong>` : ''}</div>
                    ${rows.length ? `<dl class="detail-list is-spec">${rows.map(([label, value]) => detailRow(label, value)).join('')}</dl>` : '<p class="admin-note">표시할 사양 정보가 없습니다.</p>'}
                    ${item.remarks ? `<div class="detail-remarks"><strong>고객 요청사항</strong><p>${s(item.remarks)}</p></div>` : ''}
                    ${cost}
                </section>`;
            }).join('');
        }

        function detailTaxHtml(quote) {
            const t = quote.taxInvoiceInfo;
            if (!t || typeof t !== 'object') return '';
            const s = value => sanitizeHTML(plainText(value) || '-');
            return `
                <section class="detail-section">
                    <h3>세금계산서 신청</h3>
                    <dl class="detail-list">
                        ${detailRow('상호', s(t.companyName))}${detailRow('대표자', s(t.ceoName))}
                        ${detailRow('사업자번호', s(t.bizNum))}${detailRow('이메일', s(t.email))}
                        ${detailRow('업태', s(t.bizCategory))}${detailRow('종목', s(t.bizType))}
                        ${detailRow('주소', s(t.address), 'is-wide')}
                        ${detailRow('신청일시', sanitizeHTML(quoteDate(t.requestedAt)?.toLocaleString('ko-KR') || '-'), 'is-wide')}
                    </dl>
                </section>`;
        }

        function generateDetailedSpecsHtml(quote) {
            // 한 부분의 데이터가 잘못되어도 나머지는 보이게 합니다.
            const part = (name, render) => {
                try { return render(quote); } catch (error) { logger.warn(`Order detail section failed: ${name}`, error); return ''; }
            };
            return part('customer', detailCustomerHtml) + part('files', detailFilesHtml) + part('items', detailItemsHtml) + `
                <section class="detail-section detail-total">
                    <h3>최종 금액</h3><strong>${won(quote.finalPrice)}</strong>
                    <p>공급가액 ${won(quote.supplyPrice)} · 부가세 ${won(quote.vat)}</p>
                </section>` + part('tax', detailTaxHtml);
        }

        // 상세창 위쪽의 상태·수정 버튼. 목록이 바뀌면 함께 새로 그립니다.
        function renderDetailControls() {
            const controls = document.getElementById('detail-controls');
            if (!controls) return;
            const quote = currentQuoteId && quotesCache.find(q => q.id === currentQuoteId);
            if (!quote) { controls.replaceChildren(); return; }
            const q = { ...quote, status: normalizeStatus(quote.status) };
            controls.innerHTML = `
                <div class="detail-status">${statusControlHtml(q)}</div>
                ${decisionButtonsHtml(q)}
                <button type="button" class="admin-edit-quote-btn btn btn-secondary" data-id="${sanitizeHTML(q.id)}">주문 수정</button>`;
        }

        // --- 상세 모달 ---
        function showDetailsModal(quoteId) {
            const quote = quotesCache.find(q => q.id === quoteId);
            if(!quote) return;
            if (currentQuoteId !== quoteId) {
                if (chatSending) { showToast("메시지 전송이 끝난 후 이동해 주세요.", "info"); return; }
                resetAdminChatUpload();
                document.getElementById("chat-input").value = "";
                syncChatImageViewer([]);
            }
            currentQuoteId = quoteId;
            markNewSeen(quoteId);

            DOMElements.modalTitle.textContent = quote.orderName || '제목 없음';
            document.getElementById('detail-meta').textContent = [
                quote.receiptNo, quoteDate(quote.createdAt)?.toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) || '날짜 미확인',
                quote.productType === 'book' ? '책자/제본' : '디지털출력', isEstimateRequest(quote) && '견적만 요청',
            ].filter(Boolean).join(' · ');
            renderDetailControls();
            DOMElements.modalContent.innerHTML = generateDetailedSpecsHtml(quote);

            // 접수 첨부파일 삭제(스토리지 + Firestore attachments 필드 동기화)
            try {
                DOMElements.modalContent.querySelectorAll('.delete-attachment-btn').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const path = btn.getAttribute('data-path') || '';
                        const url = btn.getAttribute('data-url') || '';
                        const ok = await showConfirmation('첨부파일 삭제', '해당 첨부파일을 삭제할까요?\n(스토리지 파일도 함께 삭제됩니다)');
                        if (!ok) return;
                        btn.disabled = true;
                        const old = btn.textContent;
                        btn.textContent = '삭제중...';
                        const deleted = await deleteQuoteAttachment(quoteId, { path, url });
                        btn.textContent = old;
                        btn.disabled = false;
                        if (deleted) {
                            await loadQuotes();
                            if (currentQuoteId === quoteId && !DOMElements.detailsModal.classList.contains("hidden")) showDetailsModal(quoteId);
                        }
                    });
                });
            } catch (e) { logger.warn('attach delete bind failed', e); }

            DOMElements.detailsModal.classList.remove('hidden');
            
            listenToMessages(quoteId);
            loadMemo(quoteId);
            loadFiles(quoteId); // 파일 탭 로드

            if (quote.hasUnreadAdminMessage) {
                updateDoc(doc(db, "quotes", quoteId), { hasUnreadAdminMessage: false });
            }
        }

        // --- 채팅 ---
        function chatTimeLabel(value) {
            const date = quoteDate(value);
            if (!date) return '';
            const time = date.toLocaleTimeString('ko-KR', { hour:'2-digit', minute:'2-digit' });
            return date.toDateString() === new Date().toDateString() ? time : date.toLocaleDateString('ko-KR', { month:'numeric', day:'numeric' }) + ' ' + time;
        }
        function listenToMessages(quoteId) {
            if (unsubscribeMessages) unsubscribeMessages();
            const q = query(collection(db, `quotes/${quoteId}/messages`), orderBy("timestamp"));
            
            unsubscribeMessages = onSnapshot(q, (snap) => {
                const container = DOMElements.chatMessages;
                container.innerHTML = '';
                
                syncChatImageViewer(snap.docs.map(d => ({...d.data(), id:d.id})));
                snap.forEach(doc => {
                    const msg = {...doc.data(), id:doc.id};
                    const isAdmin = msg.sender === 'admin';
                    const div = document.createElement('div');
                    div.className = `chat-line ${isAdmin ? 'is-mine' : ''}`;
                    
                    let content = '';
                    if(msg.type === 'file') {
                        content = renderChatAttachment(msg) + `<button type="button" class="chat-file-delete" data-chat-file-delete="${sanitizeHTML(doc.id)}" aria-label="첨부파일 삭제"><i class="fas fa-trash-alt" aria-hidden="true"></i> 삭제</button>`;
                    } else {
                        content = sanitizeHTML(msg.text);
                    }
                    
                    div.innerHTML = `<div class="chat-bubble ${isAdmin ? 'chat-bubble-admin' : 'chat-bubble-customer'} ${msg.type === 'file' ? 'chat-bubble-file' : ''}">${content}</div>
                                     <time class="chat-time">${chatTimeLabel(msg.timestamp)}</time>`;
                    container.appendChild(div);
                });
                if (snap.empty) container.innerHTML = '<p class="chat-empty">아직 주고받은 메시지가 없습니다.</p>';
                container.scrollTop = container.scrollHeight;
            });
        }

        function resetAdminChatUpload() {
            chatUpload.discard();
            completedFileInfo = null;
            document.getElementById('file-input').value = '';
            document.getElementById('upload-progress-container').classList.add('hidden');
            document.getElementById('is-proof-checkbox').checked = false;
            document.querySelector('#chat-form button[type="submit"]').disabled = false;
        }
        async function sendMessage(text, fileData = null, isProof = false) {
            const quoteId = currentQuoteId;
            if (!quoteId || (fileData && fileData.quoteId !== quoteId)) return;
            const data = {sender:'admin', timestamp:serverTimestamp(), text:text||'', type:fileData?'file':'text'};
            if (fileData) {
                Object.assign(data,{fileName:fileData.name,fileURL:fileData.url,filePath:fileData.path});
                if (isProof) Object.assign(data,{isProof:true,proofStatus:'pending'});
            }
            await addDoc(collection(db,`quotes/${quoteId}/messages`),data);
            chatUpload.sent();
            resetAdminChatUpload();
            document.getElementById('chat-input').value='';
            try { await updateDoc(doc(db,"quotes",quoteId),{hasUnreadCustomerMessage:true}); }
            catch(error) { logger.warn('Message delivered but unread flag failed',error); showToast('메시지는 전송됐지만 알림 갱신에 실패했습니다.','info'); }
        }
        document.getElementById('attach-file-btn')?.addEventListener('click', () => {
            if (!chatSending) document.getElementById('file-input').click();
        });
        document.getElementById('file-input')?.addEventListener('change', async e => {
            const file=e.target.files[0], quoteId=currentQuoteId;
            if (!file || !quoteId || chatSending) return;
            const validation=validateUploadFiles([file]);
            if (!validation.ok) { resetAdminChatUpload(); showToast(validation.message,'error'); return; }
            resetAdminChatUpload();
            const path=`quotes/${quoteId}/admin/${uniqueUploadName(file.name)}`;
            const token=chatUpload.begin(quoteId,path);
            const container=document.getElementById('upload-progress-container');
            const nameEl=document.getElementById('upload-file-name');
            const bar=document.getElementById('upload-progress-bar');
            const btn=document.querySelector('#chat-form button[type="submit"]');
            container.classList.remove('hidden');nameEl.textContent=file.name;bar.style.width='0%';btn.disabled=true;
            try {
                const task=uploadBytesResumable(ref(storage,path),file);
                task.on('state_changed', snap=>{ if(chatUpload.isCurrent(token)) bar.style.width=(snap.bytesTransferred/snap.totalBytes*100)+'%'; },
                    async error=>{ if(chatUpload.isCurrent(token)){ void chatUpload.failed(token);resetAdminChatUpload();showToast('업로드 실패','error'); } },
                    async ()=>{
                        try {
                            if (!await chatUpload.complete(token)) return;
                            const url=await getDownloadURL(task.snapshot.ref);
                            if (!chatUpload.isCurrent(token)) return;
                            completedFileInfo={name:file.name,url,path,quoteId};
                            nameEl.textContent='업로드 완료 (전송 버튼을 눌러주세요)';btn.disabled=false;
                        } catch(error) {
                            if(chatUpload.isCurrent(token)){ void chatUpload.failed(token,true);resetAdminChatUpload();showToast('파일 주소를 확인하지 못했습니다.','error'); }
                        }
                    });
            } catch(error) { if(chatUpload.isCurrent(token)){ await chatUpload.failed(token);resetAdminChatUpload();showToast('업로드 실패','error'); } }
        });
        document.getElementById('chat-form')?.addEventListener('submit', async e=>{
            e.preventDefault();
            const btn=e.target.querySelector('button[type="submit"]');
            if(chatSending || btn.disabled || !currentQuoteId) return;
            const text=document.getElementById('chat-input').value.trim();
            if(!text&&!completedFileInfo)return;
            chatSending=true;btn.disabled=true;
            try { await sendMessage(text,completedFileInfo,document.getElementById('is-proof-checkbox').checked); }
            catch(error){ logger.warn('Chat send failed',error);showToast('메시지 전송에 실패했습니다. 다시 시도해 주세요.','error'); }
            finally {chatSending=false;btn.disabled=false;}
        });

        // --- 기타 기능 (메모, 파일목록) ---
        function renderMemoView(list, quoteId, memos) {
            if (!list) return;
            memoViews.set(list,{quoteId,expected:memoVersion(memos),memos});
            list.replaceChildren();
            if (!memos.length) {
                const empty=document.createElement('p'); empty.className='admin-note'; empty.textContent='등록된 메모가 없습니다.'; list.append(empty);
            }
            memos.forEach((memo,index)=>{
                const row=document.createElement('div'); row.className='admin-note-row';
                const body=document.createElement('div'); body.className='admin-note-content';
                const value=document.createElement('div'); value.textContent=memo.text; value.style.whiteSpace='pre-wrap';
                const date=document.createElement('small'); date.textContent=quoteDate(memo.createdAt)?.toLocaleString('ko-KR') || '';
                body.append(value,date);
                const controls=document.createElement('div'); controls.className='admin-note-controls';
                for (const [action,label] of [['edit','수정'],['delete','삭제']]) {
                    const button=document.createElement('button'); button.type='button'; button.className='btn btn-secondary'; button.textContent=label; button.dataset.memoAction=action; button.dataset.index=String(index); button.disabled=memoBusy.has(quoteId); controls.append(button);
                }
                row.append(body,controls); list.append(row);
            });
        }
        let memoOpenedFor = null;
        function setMemoPanel(open) {
            document.getElementById('memo-body').classList.toggle('hidden', !open);
            document.getElementById('toggle-memo-btn').setAttribute('aria-expanded', String(open));
            const chevron=document.getElementById('memo-chevron');
            chevron.classList.toggle('fa-chevron-down', !open);
            chevron.classList.toggle('fa-chevron-up', open);
        }
        function renderMemoViews(quoteId, memos) {
            if (currentQuoteId===quoteId) {
                renderMemoView(document.getElementById('memo-list'),quoteId,memos);
                const count=document.getElementById('memo-count');
                count.textContent=String(memos.length); count.classList.toggle('hidden',!memos.length);
                // 메모가 있는 주문은 열자마자 보이게 펼칩니다.
                if (memos.length && memoOpenedFor!==quoteId) setMemoPanel(true);
                memoOpenedFor=quoteId;
            }
            if (listMemoQuoteId===quoteId) renderMemoView(document.getElementById('list-memo-items'),quoteId,memos);
        }
        async function loadMemo(quoteId) {
            try {
                const [snap,notes]=await Promise.all([getDoc(doc(db,'quotes',quoteId)),getDoc(doc(db,'quote_admin_memos',quoteId))]);
                if (!snap.exists() || isTrashedQuote(snap.data())) throw Error('QUOTE_UNAVAILABLE');
                const memos=quoteMemos(snap.data(),notes.exists()?notes.data():null);
                renderMemoViews(quoteId,memos);
            } catch(error) { logger.error('Memo load failed',error); showToast('관리자 메모를 불러오지 못했습니다.','error'); }
        }
        function listenToPrivateMemos() {
            if (memoUnsubscribe) return;
            memoUnsubscribe=onSnapshot(collection(db,'quote_admin_memos'),{includeMetadataChanges:true},snap=>{
                if (snap.metadata?.fromCache && privateMemoCache.size) return;
                privateMemoCache=new Map(snap.docs.map(d=>[d.id,d.data()]));
                renderQuotes();
            },error=>{memoUnsubscribe=null;logger.error('Private memo subscription failed',error);});
        }
        function resetListMemoEditor() {
            listMemoEdit=null;
            document.getElementById('list-memo-input').value='';
            document.getElementById('list-memo-label').textContent='새 메모';
            document.getElementById('list-memo-save').textContent='저장';
            document.getElementById('list-memo-cancel-edit').classList.add('hidden');
        }
        async function openListMemo(quoteId) {
            const quote=quotesCache.find(q=>q.id===quoteId);
            if (!quote) return;
            const dialog=document.getElementById('list-memo-dialog');
            listMemoQuoteId=quoteId;
            document.getElementById('list-memo-title').textContent='관리자 메모 · '+(quote.orderName || quote.receiptNo || quoteId);
            resetListMemoEditor();
            document.getElementById('list-memo-items').textContent='메모 불러오는 중…';
            memoViews.delete(document.getElementById('list-memo-items'));
            if (!dialog.open) dialog.showModal();
            await loadMemo(quoteId);
        }
        async function saveAdminMemo(quoteId,action,text,index,expected) {
            if (!quoteId || memoBusy.has(quoteId)) return false;
            memoBusy.add(quoteId);
            try {
                const memos=await mutateQuoteMemo({db,doc,runTransaction,deleteField,serverTimestamp,quoteId,action,text,index,expected});
                const quote=quotesCache.find(q=>q.id===quoteId);
                if (quote) delete quote.adminMemos;
                privateMemoCache.set(quoteId,{memos});
                renderQuotes();
                renderMemoViews(quoteId,memos);
                showToast('관리자 메모가 '+(action==='delete'?'삭제':action==='edit'?'수정':'저장')+'되었습니다.','success');
                return true;
            } catch(error) {
                logger.error('Memo save failed',error);
                showToast(error.message==='MEMO_CHANGED'?'메모가 변경되었습니다. 다시 확인해 주세요.':error.message==='MEMO_LIMIT'?'메모는 접수건당 최대 100개까지 저장할 수 있습니다.':'메모 처리에 실패했습니다. 내용을 확인해 주세요.','error');
                await loadMemo(quoteId);
                return false;
            } finally {
                memoBusy.delete(quoteId);
                for (const [list,view] of memoViews) if (view.quoteId===quoteId) renderMemoView(list,quoteId,view.memos);
            }
        }
        function bindMemoEditor(listId,formId,inputId,getQuoteId) {
            const list=document.getElementById(listId), form=document.getElementById(formId), input=document.getElementById(inputId);
            list?.addEventListener('click', async event=>{
                const button=event.target.closest('[data-memo-action]');
                const view=memoViews.get(list), quoteId=getQuoteId();
                if (!button || !view || view.quoteId!==quoteId) return;
                const index=Number(button.dataset.index), action=button.dataset.memoAction;
                if (!view.memos[index]) return;
                let value='';
                if (action==='delete') { if (!window.confirm('이 메모를 삭제하시겠습니까?')) return; }
                else if (listId==='list-memo-items') {
                    listMemoEdit={quoteId,index,expected:view.expected};
                    input.value=view.memos[index].text;
                    document.getElementById('list-memo-label').textContent='메모 수정';
                    document.getElementById('list-memo-save').textContent='수정 저장';
                    document.getElementById('list-memo-cancel-edit').classList.remove('hidden');
                    input.focus();
                    return;
                } else { value=window.prompt('메모 내용을 수정하세요:',view.memos[index].text); if (value===null || !value.trim()) return; }
                const saved=await saveAdminMemo(quoteId,action,value,index,view.expected);
                if (saved && listId==='list-memo-items' && listMemoQuoteId===quoteId && listMemoEdit) resetListMemoEditor();
            });
            form?.addEventListener('submit',async event=>{
                event.preventDefault();
                const quoteId=getQuoteId(), text=input.value.trim();
                if (!text || !quoteId || text.length>2000 || memoBusy.has(quoteId)) return;
                const edit=listId==='list-memo-items' && listMemoEdit?.quoteId===quoteId ? listMemoEdit : null;
                const saved=await saveAdminMemo(quoteId,edit?'edit':'add',text,edit?.index,edit?.expected);
                if (saved && getQuoteId()===quoteId && input.value.trim()===text) {
                    if (listId==='list-memo-items') resetListMemoEditor();
                    else input.value='';
                }
            });
        }

// ── 첨부파일 목록 불러오기 ─────────────────────────────────────
// 특정 견적의 채팅 메시지에서 파일 타입을 찾아 파일 탭에 표시
function loadFiles(quoteId) {
            if (unsubscribeFiles) unsubscribeFiles(); // 기존 리스너 해제

            const list = document.getElementById('file-list');
            list.innerHTML = ''; // 초기화

            // 메시지 중 type이 'file'인 것만 실시간 조회
            const q = query(collection(db, `quotes/${quoteId}/messages`), where("type", "==", "file"), orderBy("timestamp", "desc"));
            
            unsubscribeFiles = onSnapshot(q, (snap) => {
                list.innerHTML = '';
                const badge = document.getElementById('files-count-badge');
                if (badge) badge.textContent = snap.empty ? '파일' : `파일 ${snap.size}`;
                document.getElementById('file-list-empty')?.classList.toggle('hidden', !snap.empty);
                snap.forEach(doc => {
                    const file = doc.data();
                    const div = document.createElement('div');
                    div.className = 'file-row';
                    div.innerHTML = `
                        <div>
                            <a href="${sanitizeHTML(safeChatFileUrl(file.fileURL)) || '#'}" data-force-download="1" download="${sanitizeHTML(file.fileName)}" title="${sanitizeHTML(file.fileName)}">${sanitizeHTML(file.fileName)}</a>
                            <small>${file.sender === 'admin' ? '관리자' : '고객'} · ${quoteDate(file.timestamp)?.toLocaleString('ko-KR') || ''}</small>
                        </div>
                        <button type="button" class="delete-file-only-btn icon-button" title="파일 삭제" aria-label="첨부파일 삭제" data-chat-file-delete="${sanitizeHTML(doc.id)}"><i class="fas fa-trash" aria-hidden="true"></i></button>`;
                    list.appendChild(div);
                });
            });
        }

        // One handler for both the conversation and the file list; pin order ID before confirmation.
        const deletingChatFiles = new Set();
        document.addEventListener('click', async event => {
            const button = event.target.closest?.('[data-chat-file-delete]');
            if (!button || !currentQuoteId) return;
            const quoteId = currentQuoteId, msgId = button.dataset.chatFileDelete;
            const key = quoteId + '/' + msgId;
            if (!msgId || deletingChatFiles.has(key)) return;
            deletingChatFiles.add(key); button.disabled = true;
            try {
                if (!await showConfirmation('상담 파일 삭제','파일과 해당 메시지(시안 승인 기록 포함)가 관리자·고객 화면 및 Firebase에서 삭제됩니다. 삭제하시겠습니까?')) return;
                const messageRef = doc(db, 'quotes', quoteId, 'messages', msgId);
                const snapshot = await getDoc(messageRef);
                if (!snapshot.exists()) { showToast('이미 삭제된 파일입니다.', 'info'); return; }
                await deleteChatAttachment({
                    quoteId, msg: snapshot.data(),
                    deleteStorage: path => deleteObject(ref(storage,path)),
                    deleteRecord: () => deleteDoc(messageRef)
                });
                showToast('상담 파일이 삭제되었습니다.', 'success');
            } catch(error) {
                logger.warn('Chat file deletion failed',error);
                showToast('파일 삭제를 완료하지 못했습니다. 다시 시도해 주세요.', 'error');
            } finally { deletingChatFiles.delete(key); button.disabled = false; }
        });

        // --- 문의 관리 ---
        function listenToInquiries() {
            const q = query(collection(db, "qna"), orderBy("createdAt", "desc"));
            onSnapshot(q, (snap) => {
                let hasNewInquiry = false;
                if (!isInitialInquiriesSnapshot) {
                    snap.docChanges().forEach((ch) => {
                        if (ch.type === 'added') hasNewInquiry = true;
                    });
                }
                inquiriesCache = snap.docs.map(d => ({id:d.id, ...d.data()}));
                renderInquiries();

                // 1:1 문의가 새로 접수되면 inquiry.mp3 알림
                if (hasNewInquiry) {
                    safePlay(document.getElementById('inquiry-sound'), 'inquiry', 1200);
                }
                isInitialInquiriesSnapshot = false;
            });
        }

        function renderInquiries() {
            const tbody = document.getElementById('inquiry-list-body');
            tbody.innerHTML = '';
            if(inquiriesCache.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" class="table-empty">아직 들어온 문의가 없습니다.</td></tr>';
                return;
            }
            inquiriesCache.forEach(qna => {
                const tr = document.createElement('tr');
                const isAnswered = (qna.status === 'answered' || qna.status === '답변완료');
                tr.className = isAnswered ? '' : 'is-unread';
                tr.innerHTML = `
                    <td class="inquiry-date">${quoteDate(qna.createdAt)?.toLocaleDateString('ko-KR') || '-'}</td>
                    <td class="inquiry-name">${sanitizeHTML(qna.name)}</td>
                    <td class="inquiry-title"><span>${sanitizeHTML(qna.title)}</span></td>
                    <td class="inquiry-status"><span class="status-chip" data-status="${isAnswered ? '답변완료' : '답변대기'}">${isAnswered ? '답변완료' : '답변대기'}</span></td>
                    <td class="inquiry-actions"><div class="row-actions">
                        <button type="button" class="view-inquiry-btn btn btn-secondary btn-sm" data-id="${sanitizeHTML(qna.id)}">${isAnswered ? '수정' : '답변'}</button>
                        <button type="button" class="delete-inquiry-btn icon-button" data-id="${sanitizeHTML(qna.id)}" title="문의 삭제" aria-label="문의 삭제"><i class="fas fa-trash" aria-hidden="true"></i></button>
                    </div></td>`;
                tbody.appendChild(tr);
            });
            updateDashboard();
        }

    // ========================================================
    // [수정] 홈페이지 공지사항 관리
    // ========================================================

    // 2. 공지사항 실시간 리스너
    function listenToNotices() {
        const q = query(collection(db, "notices"), orderBy("createdAt", "desc"));
        onSnapshot(q, (snapshot) => {
            const notices = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            renderNoticeListAdmin(notices);
        });
    }

    // 3. 공지사항 렌더링 함수
    function renderNoticeListAdmin(notices) {
        const list = document.getElementById('notice-list-admin');
        list.innerHTML = '';
        
        if (!notices || notices.length === 0) {
            list.innerHTML = '<p class="admin-note">등록된 공지사항이 없습니다.</p>';
            return;
        }

        notices.forEach(n => {
            const div = document.createElement('div');
            div.className = 'notice-row';
            div.innerHTML = `
                <div>
                    <strong>${n.isImportant ? '<span class="notice-tag is-important">중요</span>' : ''}${n.isPopup ? '<span class="notice-tag">팝업</span>' : ''}${sanitizeHTML(n.title)}</strong>
                    <small>${quoteDate(n.createdAt)?.toLocaleDateString('ko-KR') || '-'}</small>
                </div>
                <div class="row-actions">
                    <button type="button" class="btn btn-secondary btn-sm edit-notice-btn" data-id="${n.id}">수정</button>
                    <button type="button" class="icon-button delete-notice-btn" data-id="${n.id}" title="공지 삭제" aria-label="공지 삭제"><i class="fas fa-trash" aria-hidden="true"></i></button>
                </div>`;
            list.appendChild(div);
        });
    }

    // 5. 공지사항 저장 이벤트 핸들러
    function sanitizeNoticeHtml(html) {
    try {
        const allowedTags = new Set(['B','STRONG','I','EM','U','BR','P','DIV','SPAN','UL','OL','LI','A','HR','BLOCKQUOTE']);
        const allowedAttrs = {
            'A': new Set(['href','target','rel']),
            'SPAN': new Set(['style']),
            'P': new Set(['style']),
            'DIV': new Set(['style']),
            'LI': new Set(['style']),
            'UL': new Set(['style']),
            'OL': new Set(['style']),
            'BLOCKQUOTE': new Set(['style'])
        };
        const allowedStyleProps = new Set(['font-size','text-align','font-weight','font-style','text-decoration']);

        const docx = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
        const root = docx.body.firstElementChild;

        const walk = (node) => {
            const children = Array.from(node.childNodes);
            for (const child of children) {
                if (child.nodeType === Node.ELEMENT_NODE) {
                    const tag = child.tagName.toUpperCase();

                    // remove disallowed tags but keep their text
                    if (!allowedTags.has(tag)) {
                        const frag = docx.createDocumentFragment();
                        while (child.firstChild) frag.appendChild(child.firstChild);
                        child.replaceWith(frag);
                        continue;
                    }

                    // strip attributes
                    const attrsAllowed = allowedAttrs[tag] || new Set();
                    for (const attr of Array.from(child.attributes)) {
                        const name = attr.name.toLowerCase();
                        if (!attrsAllowed.has(attr.name) && !attrsAllowed.has(name)) {
                            child.removeAttribute(attr.name);
                            continue;
                        }

                        // href safety
                        if (tag === 'A' && name === 'href') {
                            const href = (child.getAttribute('href') || '').trim();
                            if (!href || href.startsWith('javascript:') || href.startsWith('data:')) {
                                child.removeAttribute('href');
                            } else {
                                child.setAttribute('target', '_blank');
                                child.setAttribute('rel', 'noopener noreferrer');
                            }
                        }

                        // style whitelist
                        if (name === 'style') {
                            const styles = (child.getAttribute('style') || '')
                                .split(';')
                                .map(s => s.trim())
                                .filter(Boolean);
                            const safe = [];
                            for (const s of styles) {
                                const [kRaw, vRaw] = s.split(':');
                                if (!kRaw || !vRaw) continue;
                                const k = kRaw.trim().toLowerCase();
                                const v = vRaw.trim();
                                if (!allowedStyleProps.has(k)) continue;
                                // basic value filter
                                if (/expression\(|url\(|javascript:/i.test(v)) continue;
                                safe.push(`${k}: ${v}`);
                            }
                            if (safe.length) child.setAttribute('style', safe.join('; '));
                            else child.removeAttribute('style');
                        }
                    }

                    walk(child);
                } else if (child.nodeType === Node.COMMENT_NODE) {
                    child.remove();
                }
            }
        };
        walk(root);

        return root.innerHTML || '';
    } catch (e) {
        logger.warn('sanitizeNoticeHtml failed', e);
        return '';
    }
}

function getNoticeEditorPayload() {
    const editor = document.getElementById('notice-content-editor');
    const hidden = document.getElementById('notice-content'); // legacy
    const htmlRaw = (editor?.innerHTML || '').trim();
    const textRaw = (editor?.innerText || '').trim();
    if (hidden) hidden.value = textRaw;
    return {
        contentHtml: sanitizeNoticeHtml(htmlRaw),
        contentText: textRaw
    };
}

async function handleNoticeSave(e) {
    e.preventDefault();
    const id = document.getElementById('notice-id').value;

    const { contentHtml, contentText } = getNoticeEditorPayload();

    const payload = {
        title: document.getElementById('notice-title').value,
        content: contentText,          // backward compatible (old index)
        contentHtml: contentHtml,      // rich content (new index)
        isImportant: document.getElementById('notice-isImportant').checked,
        isPopup: document.getElementById('notice-isPopup')?.checked || false,
        createdAt: serverTimestamp()
    };

    const btn = document.getElementById('save-notice-btn');
    btn.disabled = true;

    try {
        let savedId = id;

        if (id) {
            delete payload.createdAt; // 수정 시 날짜 유지
            await updateDoc(doc(db, "notices", id), payload);
            showToast('공지사항이 수정되었습니다.', 'success');
        } else {
            const newRef = await addDoc(collection(db, "notices"), payload);
            savedId = newRef.id;
            showToast('새 공지사항이 등록되었습니다.', 'success');
        }

        // ✅ 팝업 공지는 1개만 유지 (관리 효율 + 중복 팝업 방지)
        if (payload.isPopup) {
            const qPop = query(collection(db, "notices"), where("isPopup", "==", true));
            const snap = await getDocs(qPop);
            const batch = writeBatch(db);
            snap.forEach(d => {
                if (d.id !== savedId) batch.update(d.ref, { isPopup: false });
            });
            await batch.commit();
        }

        document.getElementById('notice-form').reset();
        document.getElementById('notice-id').value = '';
        const editor = document.getElementById('notice-content-editor');
        if (editor) editor.innerHTML = '';
    } catch (err) {
        logger.error(err);
        showToast('저장 중 오류 발생', 'error');
    } finally {
        btn.disabled = false;
    }
}

        // 문의 답변 처리
        document.getElementById('inquiry-list-body')?.addEventListener('click', async (e) => {
            const viewBtn = e.target.closest('.view-inquiry-btn');
            const delBtn = e.target.closest('.delete-inquiry-btn');
            
            if(viewBtn) {
                const qna = inquiriesCache.find(i => i.id === viewBtn.dataset.id);
                document.getElementById('inquiry-modal-id').value = qna.id;
                document.getElementById('inquiry-modal-user').textContent = qna.name;
                document.getElementById('inquiry-modal-date').textContent = qna.createdAt?.toDate().toLocaleString();
                document.getElementById('inquiry-modal-title').textContent = qna.title;
                document.getElementById('inquiry-modal-question').textContent = qna.body || '';
                document.getElementById('inquiry-modal-answer').value = qna.answer || '';
                DOMElements.inquiryDetailsModal.classList.remove('hidden');
            }
            
            if(delBtn) {
                if(await showConfirmation('삭제', '문의 내역을 삭제하시겠습니까?')) {
                    await deleteDoc(doc(db, "qna", delBtn.dataset.id));
                    showToast('삭제되었습니다.', 'success');
                }
            }
        });

        document.getElementById('inquiry-reply-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = document.getElementById('inquiry-modal-id').value;
            const answer = document.getElementById('inquiry-modal-answer').value.trim();
            const button = e.target.querySelector('button[type="submit"]');
            if (!id || !answer) return showToast('답변 내용을 입력해주세요.', 'error');
            if (button?.disabled) return;
            if (button) button.disabled = true;
            try {
                // Save the answer and reset its receipt atomically; no delayed reset may follow a customer read.
                await updateDoc(doc(db, "qna", id), {
                    answer, status: 'answered', answeredAt: serverTimestamp(),
                    answerReadByCustomer: false, answerReadAt: null,
                });
                DOMElements.inquiryDetailsModal.classList.add('hidden');
                showToast('답변이 등록되었습니다.', 'success');
            } catch (error) {
                logger.error('Inquiry answer save failed', error);
                showToast('답변을 저장하지 못했습니다. 다시 시도해주세요.', 'error');
            } finally {
                if (button) button.disabled = false;
            }
        });

        // FAQ 등록
        document.getElementById('btn-save-as-faq')?.addEventListener('click', async () => {
            const q = document.getElementById('inquiry-modal-title').textContent;
            const a = document.getElementById('inquiry-modal-answer').value;
            if(!a) { showToast('답변을 먼저 입력해주세요.', 'error'); return; }
            
            if(await showConfirmation('FAQ 등록', '이 문의를 자주 묻는 질문(FAQ)에 등록하시겠습니까?')) {
                await addDoc(collection(db, "faq"), { question: q, answer: a, createdAt: serverTimestamp() });
                showToast('FAQ에 등록되었습니다.', 'success');
            }
        });

        // 이미지 관리 (간소화)
        async function loadImagePreviews() {
            try {
                const snap = await getDoc(doc(db, "settings", "imagePreviews"));
                const base = snap.exists() ? (snap.data() || {}) : {};
                const meta = base._meta || {};

                // 레거시 호환: 과거에 settings/imagePreviews.paper 에 저장된 경우가 있어,
                // 새 구조(coverPaper/innerPaper)가 없거나 일부만 있을 때 병합해서 보여주고,
                // 가능하면 새 구조로 자동 마이그레이션합니다.
                const legacyPaper = (base.paper && typeof base.paper === 'object') ? base.paper : null;

                const coverPaper = (base.coverPaper && typeof base.coverPaper === 'object') ? base.coverPaper : {};
                const innerPaper = (base.innerPaper && typeof base.innerPaper === 'object') ? base.innerPaper : {};

                const mergedCover = legacyPaper ? ({ ...legacyPaper, ...coverPaper }) : coverPaper;
                const mergedInner = legacyPaper ? ({ ...legacyPaper, ...innerPaper }) : innerPaper;

                imagePreviewsCache = {
                    coverPaper: mergedCover || {},
                    innerPaper: mergedInner || {},
                    binding: (base.binding && typeof base.binding === 'object') ? base.binding : {},
                    _meta: meta
                };

                // 자동 마이그레이션(베스트 에포트)
                if (legacyPaper && (!base.coverPaper || !base.innerPaper)) {
                    try {
                        await setDoc(doc(db, "settings", "imagePreviews"), {
                            coverPaper: mergedCover || {},
                            innerPaper: mergedInner || {}
                        }, { merge: true });
                    } catch (_) {}
                }

                renderImagePreviews('coverPaper');
                renderImagePreviews('innerPaper');
                renderImagePreviews('binding');
            } catch(e) { logger.error(e); }
        }

        // 이미지 미리보기 값 정규화 (string URL 또는 {url, path} 객체 모두 지원)
        function getPreviewUrl(val) {
            if (!val) return '';
            if (typeof val === 'string') return val;
            if (typeof val === 'object' && val.url) return val.url;
            return '';
        }
        function getPreviewPath(val) {
            if (!val) return '';
            if (typeof val === 'object' && val.path) return val.path;
            return '';
        }

        // [디자인 수정] 이미지 관리 - 세련된 카드 스타일로 변경
        function renderImagePreviews(type) {
            const container = document.getElementById(type + '-previews-tab');
            if(!container) return;

            // 표시할 항목 정의
            const keys = type === 'coverPaper'
                ? [
                    { key: 'snow200', text: '스노우지 200g' },
                    { key: 'snow250', text: '스노우지 250g' },
                    { key: 'arte190', text: '아르떼 190g' }
                ]
                : type === 'innerPaper'
                ? [
                    { key: 'mimoon80', text: '미색모조 80g' }, { key: 'mimoon100', text: '미색모조 100g' },
                    { key: 'baek80', text: '백색모조 80g' }, { key: 'baek100', text: '백색모조 100g' },
                    { key: 'snow120', text: '스노우지 120g' }, { key: 'snow150', text: '스노우지 150g' },
                    
                ]
                : [
                    { key: 'perfect', text: '무선 제본' }, { key: 'wire', text: '와이어 제본' },
                    { key: 'saddle', text: '중철 제본' }, { key: 'none', text: '제본 안함' }
                ];
            


            // 추가 항목(커스텀) - 추후 용지/제본 종류가 늘어나는 것 대비
            const extra = (imagePreviewsCache?._meta?.items?.[type] && Array.isArray(imagePreviewsCache._meta.items[type]))
                ? imagePreviewsCache._meta.items[type]
                : [];
            const customKeySet = new Set(extra.map(x => x?.key).filter(Boolean));
            const exists = new Set(keys.map(x => x.key));
            extra.forEach(it => {
                if (it && it.key && !exists.has(it.key)) {
                    keys.push({ key: it.key, text: it.text || it.key });
                    exists.add(it.key);
                }
            });

            const hints = {
                coverPaper: '견적 페이지의 표지 용지 "미리보기"에 나오는 사진입니다.',
                innerPaper: '견적 페이지의 내지 용지 "미리보기"에 나오는 사진입니다.',
                binding: '견적 페이지에서 제본 방법을 고를 때 나오는 사진입니다.',
            };
            const s = value => sanitizeHTML(plainText(value));
            const html = `
                <div class="image-toolbar">
                    <p class="admin-note">${hints[type] || ''} 사진이 없는 항목은 고객 화면에 미리보기가 나오지 않습니다.</p>
                    <div class="row-actions">
                        ${type === 'innerPaper' ? `<button type="button" class="cleanup-legacy-inner-btn btn btn-secondary btn-sm" data-type="${type}" title="더 쓰지 않는 내지(스노우 200·250g, 아르떼 190g)의 사진과 단가를 지웁니다">안 쓰는 용지 정리</button>` : ''}
                        <button type="button" class="add-image-item-btn btn btn-secondary btn-sm" data-type="${type}">항목 추가</button>
                    </div>
                </div>
                <div class="image-grid">${keys.map(item => {
                    const url = getPreviewUrl(imagePreviewsCache[type]?.[item.key]);
                    const data = `data-type="${type}" data-key="${s(item.key)}"`;
                    return `
                    <div class="image-preview-card group ${url ? 'has-image' : ''}">
                        <div class="image-preview-card__photo"><img ${url ? `src="${s(url)}"` : ''} alt="" id="preview-${type}-${s(item.key)}"><span>사진 없음</span></div>
                        <strong>${s(item.text)}</strong>
                        <div class="row-actions">
                            <button type="button" class="image-upload-btn btn btn-secondary btn-sm">${url ? '사진 변경' : '사진 등록'}</button>
                            ${url ? `<button type="button" class="delete-image-btn link-danger" ${data}>사진 삭제</button>` : ''}
                            ${customKeySet.has(item.key) ? `<button type="button" class="delete-item-btn link-danger" ${data}>항목 삭제</button>` : ''}
                        </div>
                        <input type="file" class="hidden image-upload-input" ${data} accept="image/png,image/jpeg,image/jpg,image/webp" aria-label="${s(item.text)} 사진 파일" onclick="event.stopPropagation()">
                    </div>`;
                }).join('')}</div>`;
            container.innerHTML = html;
        }

        // 이미지 카드 클릭 시 파일 선택창 열기 (안전하게 해당 카드의 input을 찾도록 수정)
        document.getElementById('imageManagementModal')?.addEventListener('click', async (e) => {
            // 이미지관리에서 항목 삭제 시 단가관리(settings/unitPriceConfig)에도 자동 반영
            // - coverPaper: book.cover.<paper>_<printType> 삭제
            // - innerPaper: book.inner.upcharges.<paper> 삭제
            async function deleteUnitPriceForPaper(type, key) {
                try {
                    const refDoc = doc(db, 'settings', 'unitPriceConfig');
                    const snap = await getDoc(refDoc);
                    if (!snap.exists()) return;

                    const data = snap.data() || {};
                    const book = data.book || {};

                    const updates = {};

                    if (type === 'innerPaper') {
                        // 내지 추가금 삭제
                        updates[`book.inner.upcharges.${key}`] = deleteField();
                    }

                    if (type === 'coverPaper') {
                        // 표지 단가 삭제 (존재하는 키를 탐색해서 안전하게 제거)
                        const cover = book.cover || {};
                        Object.keys(cover).forEach(k => {
                            if (k === `${key}_color_simplex` || k === `${key}_color_duplex` || k.startsWith(`${key}_`)) {
                                updates[`book.cover.${k}`] = deleteField();
                            }
                        });
                    }

                    // 업데이트할 게 없으면 종료
                    if (Object.keys(updates).length === 0) return;

                    await updateDoc(refDoc, updates);
                } catch (err) {
                    // 단가 삭제 실패는 치명적이지 않으므로 경고만
                    logger.warn('단가관리 자동 삭제 실패:', err);
                }
            }

            
            // ✅ 레거시 내지 용지(삭제된 옵션) 정리: Firestore settings/imagePreviews + Storage 파일 + 단가관리(가능하면)
            const cleanupLegacyBtn = e.target.closest?.('.cleanup-legacy-inner-btn');
            if (cleanupLegacyBtn) {
                e.preventDefault();
                e.stopPropagation();

                const legacyKeys = ['snow200', 'snow250', 'arte190'];
                const ok = await showConfirmation(
                    '안 쓰는 용지 정리',
                    `더 쓰지 않는 내지(스노우지 200g·250g, 아르떼 190g)의 사진과 추가 단가를 지울까요?`
                );
                if (!ok) return;

                try {
                    const beforeVals = {};
                    legacyKeys.forEach(k => { beforeVals[k] = imagePreviewsCache?.innerPaper?.[k]; });

                    // 1) Firestore: 해당 키 필드 제거
                    const delPayload = { innerPaper: {}, paper: {} };
                    legacyKeys.forEach(k => {
                        delPayload.innerPaper[k] = deleteField();
                        delPayload.paper[k] = deleteField();
                    });
                    await setDoc(doc(db, 'settings', 'imagePreviews'), delPayload, { merge: true });

                    // 3) Storage: 가능한 경우 파일 삭제
                    const exts = ['png', 'jpg', 'jpeg', 'webp'];
                    const tryDeleteByUrl = async (url) => {
                        try {
                            if (!url || typeof url !== 'string') return;
                            // firebase download url -> object path 추출
                            const m = url.match(/\/o\/([^\?]+)\?/);
                            if (!m) return;
                            const fullPath = decodeURIComponent(m[1]);
                            await deleteObject(ref(storage, fullPath));
                        } catch (_) {}
                    };

                    for (const key of legacyKeys) {
                        const val = beforeVals[key];
                        const path = getPreviewPath(val);
                        const url = getPreviewUrl(val);

                        if (path) {
                            try { await deleteObject(ref(storage, path)); } catch (_) {}
                        } else if (url) {
                            await tryDeleteByUrl(url);
                        } else {
                            // 레거시(확장자 모름) 추정 삭제
                            for (const ext of exts) {
                                try {
                                    await deleteObject(ref(storage, `image_previews/innerPaper/${key}.${ext}`));
                                } catch (_) {}
                            }
                        }

                        // 4) 단가관리(가능하면)
                        try { await deleteUnitPriceForPaper('innerPaper', key); } catch (_) {}
                    }

                    // 2) 캐시 반영
                    legacyKeys.forEach(k => {
                        try { if (imagePreviewsCache?.innerPaper) delete imagePreviewsCache.innerPaper[k]; } catch (_) {}
                    });

                    renderImagePreviews('innerPaper');
                    showToast('안 쓰는 용지를 정리했습니다.', 'success');
                } catch (err) {
                    logger.error(err);
                    showToast('용지를 정리하지 못했습니다.', 'error');
                }
                return;
            }

// 이미지 삭제 (URL 제거 + 스토리지 파일 best-effort 삭제)
            const delImgBtn = e.target.closest?.('.delete-image-btn');
            if (delImgBtn) {
                // 카드 전체 클릭(onclick)로 파일 선택창이 열리는 것을 방지
                e.preventDefault();
                e.stopPropagation();
                const type = delImgBtn.dataset.type;
                const key = delImgBtn.dataset.key;
                const ok = await showConfirmation('이미지 삭제', `"${key}" 이미지 등록을 삭제할까요?\n(항목은 유지되며, 필요하면 다시 업로드할 수 있습니다.)`);
                if (!ok) return;
                try {
                    // Firestore: URL 제거
                    {
                    const delPayload = { [type]: { [key]: deleteField() } };
                    if (type === 'coverPaper' || type === 'innerPaper') delPayload.paper = { [key]: deleteField() };
                    await setDoc(doc(db, 'settings', 'imagePreviews'), delPayload, { merge: true });
                }
                    // 캐시 반영
                    const _beforeVal = imagePreviewsCache?.[type]?.[key];
                    if (imagePreviewsCache?.[type]) delete imagePreviewsCache[type][key];

                    // Storage: 가능하면 파일도 삭제
                    // 1) 새 구조({url, path})면 path로 정확히 삭제
                    // 2) 레거시(string URL)면 확장자 추정 삭제
                    // 3) 기본 placeholder(none.webp)는 삭제하지 않음
                    const _val = _beforeVal;
                    const _path = getPreviewPath(_val);
                    const _urlForPlaceholderCheck = getPreviewUrl(_val);

                    // ✅ 스토리지 삭제 시도는 "정확한 경로(path)"가 있거나,
                    // 다운로드 URL이 Firebase Storage URL일 때만(best-effort) 수행합니다.
                    // (값이 없는데 확장자 추정 삭제를 하면 404가 연속 발생할 수 있음)
                    const isPlaceholder = (_urlForPlaceholderCheck && _urlForPlaceholderCheck.includes('placehold.co'));
                    const isFirebaseUrl = (_urlForPlaceholderCheck && _urlForPlaceholderCheck.includes('firebasestorage.googleapis.com'));

                    // ✅ 'none'(표지없음) 키는 스토리지에 실제 파일이 없을 수 있으므로,
                    // path가 없으면 스토리지 삭제 요청을 보내지 않습니다(404 방지).
                    const skipStorageDelete = (key === 'none' && !_path);

                    if (!isPlaceholder && !skipStorageDelete) {
                        if (_path) {
                            try { await deleteObject(ref(storage, _path)); } catch (_) {}
                        } else if (isFirebaseUrl) {
                            // URL에서 객체 경로 추출 후 삭제 시도
                            try {
                                const mm = _urlForPlaceholderCheck.match(/\/o\/([^\?]+)\?/);
                                if (mm) {
                                    const fullPath = decodeURIComponent(mm[1]);
                                    await deleteObject(ref(storage, fullPath));
                                }
                            } catch (_) {}
                        } else {
                            // 경로/스토리지 URL이 없으면 스토리지 삭제를 스킵 (URL만 제거)
                        }
                    }

                    renderImagePreviews(type);
                    showToast('이미지가 삭제되었습니다.', 'success');
                } catch (err) {
                    logger.error(err);
                    showToast('이미지 삭제에 실패했습니다.', 'error');
                }
                return;
            }

            // 항목 삭제 (커스텀 항목만) : 메타에서 제거 + URL 제거 + 스토리지 best-effort 삭제
            const delItemBtn = e.target.closest?.('.delete-item-btn');
            if (delItemBtn) {
                // 카드 전체 클릭(onclick)로 파일 선택창이 열리는 것을 방지
                e.preventDefault();
                e.stopPropagation();
                const type = delItemBtn.dataset.type;
                const key = delItemBtn.dataset.key;
                const ok = await showConfirmation('항목 삭제', `"${key}" 항목을 삭제할까요?\n(등록된 이미지도 함께 삭제됩니다.)`);
                if (!ok) return;
                try {
                    // 메타에서 제거
                    const arr = Array.isArray(imagePreviewsCache?._meta?.items?.[type]) ? [...imagePreviewsCache._meta.items[type]] : [];
                    const next = arr.filter(x => x && x.key !== key);
                    if (!imagePreviewsCache._meta) imagePreviewsCache._meta = {};
                    if (!imagePreviewsCache._meta.items) imagePreviewsCache._meta.items = {};
                    imagePreviewsCache._meta.items[type] = next;

                    // Firestore: 메타 업데이트 + URL 제거
                    {
                    const delItemPayload = { _meta: imagePreviewsCache._meta, [type]: { [key]: deleteField() } };
                    if (type === 'coverPaper' || type === 'innerPaper') delItemPayload.paper = { [key]: deleteField() };
                    await setDoc(doc(db, 'settings', 'imagePreviews'), delItemPayload, { merge: true });
                }
                    const _beforeVal = imagePreviewsCache?.[type]?.[key];
                    if (imagePreviewsCache?.[type]) delete imagePreviewsCache[type][key];

                    // 단가관리에서도 해당 용지 키 삭제(자동 반영)
                    await deleteUnitPriceForPaper(type, key);

                    // Storage: best-effort
                    const exts = ['png', 'jpg', 'jpeg', 'webp'];
                    for (const ext of exts) {
                        try {
                            const p = `image_previews/${type}/${key}.${ext}`;
                            await deleteObject(ref(storage, p));
                        } catch (_) {}
                    }

                    renderImagePreviews(type);
                    showToast('항목이 삭제되었습니다.', 'success');
                } catch (err) {
                    logger.error(err);
                    showToast('항목 삭제에 실패했습니다.', 'error');
                }
                return;
            }

            // 항목 추가 (추가 용지/제본 종류 대응)
            const addBtn = e.target.closest?.('.add-image-item-btn');
            if (addBtn) {
                const type = addBtn.dataset.type;
                const key = (prompt('항목 코드를 영문·숫자로 입력하세요. (고객에게는 보이지 않습니다)\n예) snow300', '') || '').trim();
                if (!key) return;
                const textLabel = (prompt('고객에게 보일 이름을 입력하세요.\n예) 스노우지 300g', '') || '').trim();
                if (!textLabel) return;

                // 내지 용지는 단가관리/견적서 연동을 위해 그룹을 저장(일반/고급)
                let group = null;
                if (type === 'innerPaper') {
                    const g = (prompt('내지 용지 그룹을 입력하세요.\n- general (일반)\n- premium (고급)\n\n비우면 general로 저장합니다.', 'general') || 'general').trim().toLowerCase();
                    group = (g === 'premium') ? 'premium' : 'general';
                }

                if (!imagePreviewsCache._meta) imagePreviewsCache._meta = {};
                if (!imagePreviewsCache._meta.items) imagePreviewsCache._meta.items = {};
                const arr = Array.isArray(imagePreviewsCache._meta.items[type]) ? [...imagePreviewsCache._meta.items[type]] : [];

                if (arr.some(x => x && x.key === key)) {
                    showToast('이미 있는 항목 코드입니다.', 'error');
                    return;
                }

                const payload = group ? { key, text: textLabel, group } : { key, text: textLabel };
                arr.push(payload);
                imagePreviewsCache._meta.items[type] = arr;

                try {
                    // ⚠️ 중요: _meta 전체를 setDoc(merge)로 덮어쓰면,
                    // 로컬 캐시에 없는 다른 타입의 _meta.items 가 사라질 수 있습니다.
                    // 따라서 해당 타입의 배열만 필드 경로로 부분 업데이트합니다.
                    const refDoc = doc(db, 'settings', 'imagePreviews');
                    try {
                        await updateDoc(refDoc, { [`_meta.items.${type}`]: arr });
                    } catch (e2) {
                        // 문서가 없거나 update 실패 시: 해당 필드만 merge로 생성
                        await setDoc(refDoc, { _meta: { items: { [type]: arr } } }, { merge: true });
                    }

                    renderImagePreviews(type);
                    showToast('항목이 추가되었습니다. 이제 해당 카드에서 이미지를 업로드하세요.', 'success');
                } catch (err) {
                    logger.error(err);
                    showToast('항목 추가에 실패했습니다.', 'error');
                }
                return;
            }

            // 카드 아무 곳(이미지/텍스트)을 클릭하면 파일 선택창 열기
            // (삭제/항목삭제 버튼 클릭 시는 상단에서 return 처리됨)
            const card = e.target.closest?.('.image-preview-card');
            if (!card) return;
            const input = card.querySelector?.('.image-upload-input');
            if (input) input.click();
        });

        document.getElementById('imageManagementModal')?.addEventListener('change', async (e) => {
            if(e.target.classList.contains('image-upload-input')) {
                const file = e.target.files[0];
                if(!file) return;
                const { type, key } = e.target.dataset;
                const card = e.target.closest?.('.group');
                const visualBtn = card?.querySelector?.('.image-upload-btn');
                if (visualBtn) {
                    visualBtn.disabled = true;
                    visualBtn.textContent = '올리는 중…';
                }

                // 업로드 완료까지 기다렸다가 URL을 Firestore에 저장해야 새로고침 후에도 유지됩니다.
                const waitUpload = (uploadTask) => new Promise((resolve, reject) => {
                    uploadTask.on('state_changed', null, reject, () => resolve(uploadTask.snapshot));
                });

                try {
                    // 파일 확장자(표시용) - 저장은 png로 통일해도 되고, 안정성을 위해 원본 확장자 기반으로 저장합니다.
                    const extFromName = (file.name || '').split('.').pop()?.toLowerCase();
                    const ext = (extFromName === 'png' || extFromName === 'jpg' || extFromName === 'jpeg' || extFromName === 'webp')
                        ? extFromName
                        : (file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg');

                    // 경로를 고정해 “수정/재업로드” 시 덮어쓰기 되도록 합니다.
                    const storagePath = `image_previews/${type}/${key}.${ext}`;

                    // 확장자가 바뀌어도 동일 경로로 저장하도록 강제하면 가장 깔끔하지만,
                    // 현재는 “업로드된 실제 경로(storagePath)”를 Firestore에 저장하므로 별도 사전 삭제는 하지 않습니다.
                    // (사전 삭제를 하면 존재하지 않는 파일에 대한 404 요청 로그가 많이 발생할 수 있습니다.)

                    const storageRef = ref(storage, storagePath);

                    const uploadTask = uploadBytesResumable(storageRef, file);
                    await waitUpload(uploadTask);
                    const url = await getDownloadURL(storageRef);

                    // Firestore에는 해당 필드만 업데이트(부분 업데이트)합니다.
                    // (문서가 아직 없으면 updateDoc이 실패할 수 있어 setDoc(merge)로 폴백)
                    // Firestore에는 해당 필드만 업데이트(부분 업데이트)합니다.
                    // (문서가 아직 없으면 updateDoc이 실패할 수 있어 setDoc(merge)로 폴백)
                    const updatePayload = { [`${type}.${key}`]: { url, path: storagePath } };
                    // 레거시 호환: cover/inner 는 paper에도 같이 저장 (binding은 paper에 저장하지 않음: 키 충돌 방지)
                    if (type === 'coverPaper' || type === 'innerPaper') updatePayload[`paper.${key}`] = url;

                    try {
                        await updateDoc(doc(db, 'settings', 'imagePreviews'), updatePayload);
                    } catch (e2) {
                        const setPayload = { [type]: { [key]: { url, path: storagePath } } };
                        if (type === 'coverPaper' || type === 'innerPaper') setPayload.paper = { [key]: url };
                        await setDoc(doc(db, 'settings', 'imagePreviews'), setPayload, { merge: true });
                    }


                    // 캐시/화면 동기화
                    if (!imagePreviewsCache[type]) imagePreviewsCache[type] = {};
                    imagePreviewsCache[type][key] = { url, path: storagePath };
                    if (type === 'coverPaper' || type === 'innerPaper') {
                        if (!imagePreviewsCache.paper) imagePreviewsCache.paper = {};
                        imagePreviewsCache.paper[key] = url;
                    }
                    renderImagePreviews(type);
                    showToast('이미지가 등록되었습니다.', 'success');
                } catch(err) {
                    logger.error(err);
                    if (visualBtn) {
                        visualBtn.textContent = '다시 시도';
                        visualBtn.disabled = false;
                    }
                    showToast('사진을 올리지 못했습니다. 잠시 후 다시 시도해 주세요.', 'error');
                } finally {
                    // 같은 파일을 다시 선택할 수 있도록 value 초기화
                    e.target.value = '';
                }
            }
        });

        
    function setupNoticeEditor() {
        const editor = document.getElementById('notice-content-editor');
        if (!editor) return;

        // toolbar actions (execCommand is deprecated but works broadly)
        const toolbar = editor.closest('.notice-editor')?.querySelectorAll('.editor-btn') || [];
        toolbar.forEach(btn => {
            btn.addEventListener('click', () => {
                editor.focus();
                const cmd = btn.dataset.cmd;
                const align = btn.dataset.align;
                const list = btn.dataset.list;

                try {
                    if (cmd) document.execCommand(cmd, false, null);
                    else if (align) {
                        if (align === 'left') document.execCommand('justifyLeft', false, null);
                        if (align === 'center') document.execCommand('justifyCenter', false, null);
                        if (align === 'right') document.execCommand('justifyRight', false, null);
                    } else if (list) {
                        if (list === 'ul') document.execCommand('insertUnorderedList', false, null);
                        if (list === 'ol') document.execCommand('insertOrderedList', false, null);
                    }
                } catch(e) {
                    logger.warn('editor command failed', e);
                }
            });
        });

        const sizeSel = document.getElementById('notice-font-size');
        sizeSel?.addEventListener('change', () => {
            const px = parseInt(sizeSel.value || '14', 10);
            if (!px) return;
            editor.focus();
            applyInlineStyleToSelection({ 'font-size': px + 'px' });
        });

        document.getElementById('notice-editor-clear')?.addEventListener('click', () => {
            editor.innerHTML = (editor.innerText || '').replace(/\n/g, '<br>');
            editor.focus();
        });

        // keep legacy textarea synced (for safety)
        editor.addEventListener('input', () => {
            const hidden = document.getElementById('notice-content');
            if (hidden) hidden.value = (editor.innerText || '').trim();
        });
    }

    function applyInlineStyleToSelection(styleObj) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (!range) return;

        const span = document.createElement('span');
        Object.entries(styleObj || {}).forEach(([k, v]) => span.style.setProperty(k, v));
        try {
            // If selection collapsed, insert span with ZWSP so user can type with style
            if (range.collapsed) {
                span.appendChild(document.createTextNode('\u200B'));
                range.insertNode(span);
                // move caret inside
                const newRange = document.createRange();
                newRange.setStart(span.firstChild, 1);
                newRange.collapse(true);
                sel.removeAllRanges();
                sel.addRange(newRange);
            } else {
                span.appendChild(range.extractContents());
                range.insertNode(span);
                sel.removeAllRanges();
                const newRange = document.createRange();
                newRange.selectNodeContents(span);
                newRange.collapse(false);
                sel.addRange(newRange);
            }
        } catch(e) {
            logger.warn('applyInlineStyleToSelection failed', e);
        }
    }


// ── 이벤트 바인딩 및 초기화 ────────────────────────────────────
// 공지사항과 홈페이지 설정 탭의 이벤트를 연결

// 1. 공지사항
    document.getElementById('notice-form')?.addEventListener('submit', handleNoticeSave);
    setupNoticeEditor();
    document.getElementById('clear-notice-form-btn')?.addEventListener('click', () => {
        document.getElementById('notice-form').reset();
        document.getElementById('notice-id').value = '';
        const editor = document.getElementById('notice-content-editor');
        if (editor) editor.innerHTML = '';
    });
    
    // 공지사항 목록 클릭 이벤트 (수정/삭제)
    document.getElementById('notice-list-admin')?.addEventListener('click', async (e) => {
        const editBtn = e.target.closest('.edit-notice-btn');
        const deleteBtn = e.target.closest('.delete-notice-btn');
        
        if(deleteBtn) {
            if(await showConfirmation('삭제', '정말 이 공지사항을 삭제하시겠습니까?')) {
                await deleteDoc(doc(db, "notices", deleteBtn.dataset.id));
                showToast('삭제되었습니다.', 'success');
            }
        }
        if(editBtn) {
            const docSnap = await getDoc(doc(db, "notices", editBtn.dataset.id));
            if(docSnap.exists()) {
                const data = docSnap.data();
                document.getElementById('notice-id').value = docSnap.id;
                document.getElementById('notice-title').value = data.title;
                document.getElementById('notice-content').value = data.content || '';
                const editor = document.getElementById('notice-content-editor');
                if (editor) {
                    if (data.contentHtml) editor.innerHTML = data.contentHtml;
                    else editor.innerHTML = sanitizeHTML(data.content || '').replace(/\n/g, '<br>');
                }
                document.getElementById('notice-isImportant').checked = !!data.isImportant;
                document.getElementById('notice-isPopup').checked = !!data.isPopup;
                // 입력창으로 스크롤 이동
                document.getElementById('notice-form').scrollIntoView({ behavior: 'smooth' });
            }
        }
    });

	        let adminEventsBound = false;
        function setupEventListeners() {
            if (adminEventsBound) return;
            adminEventsBound = true;
	            // 로그아웃: 세션/토큰 확실히 정리 후 메인으로
	            document.getElementById('logout-btn').onclick = async () => {
                    // ✅ 로그아웃: 역할/리다이렉트 키까지 확실히 정리 (admin<->index 루프 방지)
                    try { sessionStorage.clear(); } catch(e) {}
                    try { sessionStorage.setItem('justLoggedOut', '1'); } catch(e) {}
                    try {
                        localStorage.removeItem('userRole');
                        localStorage.removeItem('quoteToReload');
                        localStorage.removeItem('quoteDraft');
                        localStorage.removeItem('lastQuoteDraft');
                        localStorage.removeItem('postLoginRedirect');
                    } catch(e) {}
                    try { await signOut(auth); } catch(e) {}
                    location.replace('index.html');
                };
            // ✅ 공급자(회사) 정보 저장
            document.getElementById('company-info-form')?.addEventListener('submit', handleCompanyInfoSave);

            // ✅ 공급자(회사) 정보 저장 버튼(기본 submit 방지용)
            document.getElementById('saveCompanyInfoBtn')?.addEventListener('click', () => {
                const form = document.getElementById('company-info-form');
                if (!form) return;
                handleCompanyInfoSave({ preventDefault: () => {}, target: form });
            });

            // ✅ 빠른답변(템플릿) 추가
            document.getElementById('add-response-form')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const titleEl = document.getElementById('new-response-title');
                const textEl  = document.getElementById('new-response-text');
                const title = (titleEl?.value || '').trim();
                const text  = (textEl?.value || '').trim();
                if (!title || !text) {
                    showToast('제목과 내용을 입력해 주세요.', 'warning');
                    return;
                }
                try {
                    await addDoc(collection(db, 'cannedResponses'), {
                        title,
                        text,
                        createdAt: serverTimestamp(),
                    });
                    if (titleEl) titleEl.value = '';
                    if (textEl) textEl.value = '';
                    showToast('빠른 답변이 추가되었습니다.', 'success');
                } catch (err) {
                    console.error('add canned response failed', err);
                    showToast('빠른 답변 추가 중 오류가 발생했습니다.', 'error');
                }
            });

            // ✅ 빠른답변(템플릿) 삭제
            document.getElementById('response-list-container')?.addEventListener('click', async (e) => {
                const btn = e.target.closest('.delete-response-btn');
                if (!btn) return;
                const id = btn.dataset.id;
                if (!id) return;
                const ok = confirm('이 빠른 답변을 삭제할까요?');
                if (!ok) return;
                try {
                    await deleteDoc(doc(db, 'cannedResponses', id));
                    showToast('삭제되었습니다.', 'success');
                } catch (err) {
                    console.error('delete canned response failed', err);
                    showToast('삭제 중 오류가 발생했습니다.', 'error');
                }
            });

            
            // 탭 전환 로직들 (통합 네비게이션용으로 수정됨)
            const handleTab = (navId, contentClass) => {
                const nav = document.getElementById(navId);
                if (!nav) return;
                nav.addEventListener('click', (e) => {
                    const btn = e.target.closest('.nav-item') || e.target.closest('.tab-btn');
                    if(!btn) return;
                    
                    // 네비게이션 아이템인 경우 (상단 메뉴)
                    if(btn.classList.contains('nav-item')) {
                        activateAdminWorkspace(btn.dataset.tab);
                    } 
                    // 일반 탭 버튼인 경우 (모달 등)
                    else {
                        const container = btn.closest('nav');
                        container.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                        btn.classList.add('active');
                        
                        // 컨텐츠 전환
                        let targetId = btn.dataset.tab;
                         // 탭 ID 매칭 로직 (content, tab, panel 접미사 처리)
                        if (!document.getElementById(targetId)) {
                            if (document.getElementById(targetId + '-content')) targetId += '-content';
                            else if (document.getElementById(targetId + '-tab')) targetId += '-tab';
                            else if (document.getElementById(targetId + '-panel')) targetId += '-panel';
                        }
                        
                        const targetContent = document.getElementById(targetId);
                        if(targetContent) {
                            // 형제 컨텐츠들 숨기기
                            const parent = targetContent.parentElement;
                            for(let child of parent.children) {
                                if(child.classList.contains('tab-content') || child.classList.contains('homepage-sub-tab-content')) {
                                    child.classList.remove('active');
                                }
                            }
                            targetContent.classList.add('active');
                        }
                    }
                });
            };


            // Native modal: traps focus, supports Escape and keeps the order list intact.
            const revenueOpen = document.getElementById('revenue-open-btn');
            const revenueDialog = document.getElementById('revenue-dialog');
            const revenueClose = document.getElementById('revenue-close-btn');
            if (revenueOpen && revenueDialog && revenueClose) {
                revenueOpen.addEventListener('click', () => {
                    if (revenueDialog.open) return;
                    updateRevenueStats();
                    revenueDialog.showModal();
                    revenueOpen.setAttribute('aria-expanded','true');
                    document.body.classList.add('revenue-modal-open');
                });
                revenueClose.addEventListener('click', () => revenueDialog.close());
                revenueDialog.addEventListener('click', event => {
                    if (event.target === revenueDialog) revenueDialog.close();
                });
                revenueDialog.addEventListener('close', () => {
                    document.body.classList.remove('revenue-modal-open');
                    revenueOpen.setAttribute('aria-expanded','false');
                    revenueOpen.focus();
                });
            }

            initAdminWorkspaceNavigation();
            
            handleTab('modal-tabs', 'tab-content');
            handleTab('homepage-sub-tab-nav', 'homepage-sub-tab-content');
            handleTab('image-modal-tabs', 'tab-content');

            // 관리자 휴지통
            document.getElementById('quote-trash-toggle')?.addEventListener('click', event => {
                const panel = document.getElementById('quote-trash-panel');
                if (!panel) return;
                const opening = panel.classList.contains('hidden');
                panel.classList.toggle('hidden', !opening);
                event.currentTarget.setAttribute('aria-expanded', String(opening));
                renderQuoteTrash();
            });
            document.getElementById('quote-trash-list')?.addEventListener('click', event => {
                const button = event.target.closest('[data-restore-quote]');
                if (button) handleQuoteTrash(button.dataset.restoreQuote, 'restore');
            });
            // 검색/필터
            document.getElementById('quote-page-size')?.addEventListener('change', event => { itemsPerPage = Number(event.target.value) || 20; currentPage = 1; renderQuotes(); });
            document.getElementById('quote-reset-filter')?.addEventListener('click', () => { document.getElementById('searchInput').value = ''; document.getElementById('statusFilter').value = 'all'; currentPage = 1; renderQuotes(); });
            document.getElementById('quote-reconnect')?.addEventListener('click', () => { quoteGeneration++; if (typeof quotesUnsubscribe === 'function') quotesUnsubscribe(); quotesUnsubscribe = null; quotesServerReady = false; isInitialQuotesSnapshot = true; listenToQuotes(); });
            document.getElementById('searchInput')?.addEventListener('input', () => {
                currentPage = 1;
                renderQuotes();
            });
            document.getElementById('statusFilter')?.addEventListener('change', () => {
                currentPage = 1;
                renderQuotes();
            });
            // 위쪽 숫자 카드: 누르면 그 주문만, 다시 누르면 전체를 보여 줍니다.
            document.querySelectorAll('[data-quick-filter]').forEach(button => button.addEventListener('click', () => {
                const filter = document.getElementById('statusFilter');
                filter.value = filter.value === button.dataset.quickFilter ? 'all' : button.dataset.quickFilter;
                document.getElementById('searchInput').value = '';
                currentPage = 1;
                renderQuotes();
            }));

            // 모달 닫기 버튼들
            document.getElementById('closeModalBtn').onclick = () => {
                if (chatSending) { showToast('메시지 전송이 끝난 후 닫아 주세요.','info'); return; }
                DOMElements.detailsModal.classList.add('hidden');
                if (unsubscribeMessages) unsubscribeMessages(); unsubscribeMessages = null;
                if (unsubscribeFiles) unsubscribeFiles(); unsubscribeFiles = null;
                currentQuoteId = null; resetAdminChatUpload(); syncChatImageViewer([]);
                memoOpenedFor = null; setMemoPanel(false); toggleCannedResponses(false); renderDetailControls();
                document.getElementById('chat-input').value = '';
            };
            document.getElementById('closeCompanyInfoModalBtn').onclick = () => DOMElements.companyInfoModal.classList.add('hidden');
            document.getElementById('closeCannedResponseModalBtn').onclick = () => DOMElements.cannedResponseManagementModal.classList.add('hidden');
            document.getElementById('close-inquiry-modal-btn').onclick = () => DOMElements.inquiryDetailsModal.classList.add('hidden');

            // 파일 패널 토글
            document.getElementById('toggle-files-panel-btn')?.addEventListener('click', event => {
                const panel = document.getElementById('files-panel');
                const hidden = panel.classList.toggle('hidden');
                event.currentTarget.setAttribute('aria-expanded', String(!hidden));
            });

            bindMemoEditor('memo-list','memo-form','memo-input',()=>currentQuoteId);
            bindMemoEditor('list-memo-items','list-memo-form','list-memo-input',()=>listMemoQuoteId);
            document.getElementById('list-memo-cancel-edit')?.addEventListener('click',resetListMemoEditor);
            document.getElementById('list-memo-close')?.addEventListener('click',()=>document.getElementById('list-memo-dialog').close());
            document.getElementById('list-memo-dialog')?.addEventListener('close',()=>{listMemoQuoteId=null;listMemoEdit=null;memoViews.delete(document.getElementById('list-memo-items'));});
            // 메모 패널 토글
            document.getElementById('toggle-memo-btn')?.addEventListener('click', event => setMemoPanel(event.currentTarget.getAttribute('aria-expanded') !== 'true'));

            // 리스트 이벤트 위임
            const detailControls = document.getElementById('detail-controls');
            const onStatusChange = (e) => {
                if (e.target.classList.contains('status-select')) {
                    updateStatus(e.target.dataset.id, e.target.value);
                }
                if (e.target.classList.contains('estimate-status-select')) {
                    if (e.target.value === '보류') updateStatus(e.target.dataset.id, '보류');
                    else updateEstimateStatus(e.target.dataset.id, e.target.value);
                }
            };
            DOMElements.quoteListBody.addEventListener('change', onStatusChange);
            detailControls.addEventListener('change', onStatusChange);

            async function startAdminEdit(quoteId){
                try {
                    const qRef = doc(db, "quotes", quoteId);
                    const snap = await getDoc(qRef);
                    if (!snap.exists()) { showToast('견적을 찾을 수 없습니다.', 'error'); return; }
                    const q = { id: quoteId, ...snap.data() };
                    const isBook = (q.productType === 'book');

                    const payload = isBook ? {
                        mode: 'admin_edit',
                        quoteId: q.id,
                        productType: 'book',
                        formData: q.formData || null,
                        breakdownData: q.breakdownData || null,
                        breakdownHtml: q.breakdownHtml || null,
                        isGuest: (q.isGuest === true || !!q.guestLookupKey),
                        guestName: q.guestName || null,
                        guestContact: q.guestContact || null,
                        guestContactRaw: q.guestContactRaw || null,
                        guestLookupKey: q.guestLookupKey || null
                    } : {
                        mode: 'admin_edit',
                        quoteId: q.id,
                        productType: 'print',
                        orderName: q.orderName || q.title || '',
                        spec: q.spec || null,
                        isGuest: (q.isGuest === true || !!q.guestLookupKey),
                        guestName: q.guestName || null,
                        guestContact: q.guestContact || null,
                        guestContactRaw: q.guestContactRaw || null,
                        guestLookupKey: q.guestLookupKey || null
                    };

                    try { localStorage.setItem('quoteToReload', JSON.stringify(payload)); } catch(e){}
                    window.location.href = isBook ? 'quote-book.html?edit=1&adminEdit=1' : `quote-print.html?edit=1&adminEdit=1&id=${encodeURIComponent(q.id)}`;
                } catch (e) {
                    logger.error('startAdminEdit failed', e);
                    showToast('견적 수정 화면으로 이동하지 못했습니다.', 'error');
                }
            }

            const onOrderAction = (e) => {
                const contactAction = e.target.closest('.mobile-contact-action');
                const memoBtn = e.target.closest('.quote-list-memo-btn');
                if (memoBtn) { openListMemo(memoBtn.dataset.id); return; }
                const editBtn = e.target.closest('.admin-edit-quote-btn');
                const convertEstimateBtn = e.target.closest('.admin-convert-estimate-btn');
                const approveCancelBtn = e.target.closest('.approve-cancel-btn');
                const rejectCancelBtn = e.target.closest('.reject-cancel-btn');
                const directCancelBtn = e.target.closest('.direct-cancel-btn');
                const deleteBtn = e.target.closest('.delete-quote-btn');
                
                // 전화/문자 링크의 기본 동작은 유지하고 목록 행 상세보기만 차단합니다.
                if (contactAction) { e.stopPropagation(); return; }
                if (convertEstimateBtn) { convertCustomerRequestedEstimate(convertEstimateBtn.dataset.id); return; }
                if (approveCancelBtn) { resolveCancelRequest(approveCancelBtn.dataset.id, 'approve'); return; }
                if (rejectCancelBtn) { resolveCancelRequest(rejectCancelBtn.dataset.id, 'reject'); return; }
                if (directCancelBtn) { resolveCancelRequest(directCancelBtn.dataset.id, 'direct'); return; }
                if (editBtn) { startAdminEdit(editBtn.dataset.id); return; }
                if (deleteBtn) { deleteQuote(deleteBtn.dataset.id); return; }
                if (e.target.closest('button, a, select, input, textarea, label')) return;

                const row = e.target.closest('tr[data-quote-id]');
                if (row) showDetailsModal(row.dataset.quoteId);
            };
            DOMElements.quoteListBody.addEventListener('click', onOrderAction);
            detailControls.addEventListener('click', onOrderAction);

            DOMElements.quoteListBody.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                if (e.target.closest('button, a, select, input, textarea, label')) return;
                const row = e.target.closest('tr[data-quote-id]');
                if (!row) return;
                e.preventDefault();
                showDetailsModal(row.dataset.quoteId);
            });

            // Supplier details remain a dialog; other menu items use the workspace.
            document.getElementById('company-info-btn').onclick = openCompanyInfoModal;
            document.getElementById('maintenance-mode-btn')?.addEventListener('click', openMaintenanceModal);

            // Maintenance settings use the same save handler in the workspace.
            const maintenanceToggle = document.getElementById('maintenanceToggle');
            const maintenanceMessageInput = document.getElementById('maintenanceMessageInput');
            const cancelMaintenanceBtn = document.getElementById('cancelMaintenanceBtn');
            const saveMaintenanceBtn = document.getElementById('saveMaintenanceBtn');
            const pcStatusPill = document.getElementById('maintenance-status-pill');
            const mobileStatusPill = document.getElementById('m-maintenance-status-pill');

            function updateMaintenancePill(isOn) {
                [pcStatusPill, mobileStatusPill].forEach((pill) => {
                    if (!pill) return;
                    pill.textContent = isOn ? 'ON' : 'OFF';
                    pill.classList.toggle('is-on', !!isOn);
                });
            }

            let maintenanceLoaded = false;
            let maintenanceLoading = false;
            async function openMaintenanceModal() {
                activateAdminWorkspace('maintenance-mode');
                if (maintenanceLoaded || maintenanceLoading) return;
                maintenanceLoading = true;
                maintenanceToggle.disabled = true;
                maintenanceMessageInput.disabled = true;
                saveMaintenanceBtn.disabled = true;
                try {
                    const snap = await getDoc(doc(db, 'settings', 'site'));
                    const data = snap.exists() ? (snap.data() || {}) : {};
                    maintenanceToggle.checked = await getMaintenanceModeState();
                    maintenanceMessageInput.value = data.maintenanceMessage || '';
                    maintenanceLoaded = true;
                } catch (e) {
                    showToast('공사중 설정을 불러오지 못했습니다. 다시 시도해 주세요.', 'error');
                } finally {
                    maintenanceLoading = false;
                    maintenanceToggle.disabled = false;
                    maintenanceMessageInput.disabled = false;
                    saveMaintenanceBtn.disabled = !maintenanceLoaded;
                }
            }

            function closeMaintenanceModal() {
                maintenanceLoaded = false;
                activateAdminWorkspace('reception-management');
            }

            cancelMaintenanceBtn?.addEventListener('click', closeMaintenanceModal);

            saveMaintenanceBtn?.addEventListener('click', async () => {
                const isOn = !!maintenanceToggle.checked;
                const message = (maintenanceMessageInput.value || '').trim().slice(0, 300);
                saveMaintenanceBtn.disabled = true;
                const original = saveMaintenanceBtn.textContent;
                saveMaintenanceBtn.textContent = '저장 중...';
                try {
                    await saveMaintenanceMode(isOn, message);
                    updateMaintenancePill(isOn);
                    showToast(isOn ? '공사중 모드를 활성화했습니다.' : '공사중 모드를 해제했습니다.', 'success');
                } catch (e) {
                    console.error(e);
                    showToast('저장 중 오류가 발생했습니다.', 'error');
                } finally {
                    saveMaintenanceBtn.disabled = false;
                    saveMaintenanceBtn.textContent = original;
                }
            });

            (async () => {
                try {
                    updateMaintenancePill(await getMaintenanceModeState());
                } catch (e) { updateMaintenancePill(false); }
            })();
        }

        onAuthStateChanged(auth, async (user) => { try { window.__currentFirebaseUser = user; } catch(e) {}
    // 1. 관리자가 아니거나 로그인 안 된 경우 처리 함수
    const handleDenied = () => {
        document.getElementById('auth-loading').classList.add('hidden');
        document.getElementById('auth-denied').classList.remove('hidden');
    };

    if (user) {
        try {
            const userDoc = await getDoc(doc(db, "users", user.uid));
            
            // role이 admin인지 확인
            if (userDoc.exists() && userDoc.data().role === 'admin') {
                
                    try { localStorage.setItem('userRole','admin'); } catch(e) {}
                    try { sessionStorage.setItem('userRole','admin'); } catch(e) {}
                    try { if (window.__setAuthState) window.__setAuthState(user, 'admin'); } catch(e) {}
document.getElementById('auth-check-overlay').classList.add('hidden');
                document.getElementById('main-content').classList.remove('hidden');
                try { window.__ROLE_READY = true; } catch(e) {}
                
                setupEventListeners();
                listenToQuotes();
                listenToPrivateMemos();
                listenToInquiries();
                listenToNotices();
                listenToCannedResponses();
                loadImagePreviews();
            } else {
                // 로그인 했으나 관리자가 아님
                handleDenied();
            
                 try { localStorage.removeItem('userRole'); } catch(e) {}
                 try { sessionStorage.removeItem('userRole'); } catch(e) {}
}
        } catch(e) { 
            logger.error("Auth check failed:", e);
            // 에러 발생 시(권한 부족 등)에도 '접근 권한 없음' 화면을 띄워줌
            handleDenied();
            alert("관리자 정보를 불러오는데 실패했습니다.\n콘솔(F12)을 확인해주세요.");
        }
    } else {
        // ✅ 로그아웃 직후에는 postLoginRedirect를 다시 심지 않음 (루프 방지)
        try {
            const justOut = sessionStorage.getItem('justLoggedOut');
            if (justOut) {
                sessionStorage.removeItem('justLoggedOut');
                try { localStorage.removeItem('userRole'); } catch(e) {}
                try { sessionStorage.removeItem('userRole'); } catch(e) {}
                window.location.replace('index.html');
                return;
            }
        } catch(e) {}

        localStorage.setItem('postLoginRedirect', 'admin.html');
        window.location.href = 'index.html';
    }
});

// ============================================================
// header.js — 공통 헤더 렌더링 및 주문조회 모달 처리
// 모든 페이지에서 initHeader(activeKey) 를 호출해 사용합니다.
//
// 포함 기능:
//   ① 접수/주문조회 모달 (이름+연락처+비밀번호 → mypage.html 이동)
//   ② 가이드안내 레이어 (work-guide.html iframe)
//   ③ 모바일 드로어 메뉴
//
// 관리자 접속은 공개 헤더에 노출하지 않고 /admin 또는 login.html?tab=admin 으로만 처리합니다.
// ============================================================

import {
  auth, onAuthStateChanged, signInAnonymously,
  setPersistence, browserSessionPersistence,
} from "./firebase.js";
import { getSessionState, hardLogout } from "./session.js";
import "./work-guide-layer.js";

// ── 상단 메뉴 목록 ───────────────────────────────────────────
const MENU = [
  { key: "book",  label: "책자/제본",  href: "quote-book.html"  },
  { key: "print", label: "디지털출력", href: "quote-print.html" },
  { key: "guide", label: "작업가이드", href: "work-guide.html"  },
  { key: "cs",    label: "고객센터",   href: "qna.html"         },
];

// ── SHA-256 해시 생성 ─────────────────────────────────────────
// 비회원 조회키(이름|연락처|비밀번호)를 SHA-256 으로 해시해 저장·비교합니다.
// HTTPS 환경에서는 브라우저 내장 WebCrypto 사용, HTTP(개발환경)에서는 순수 JS fallback 사용
async function sha256Hex(str) {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  } catch(e) {
    function rightRotate(v, a) { return (v >>> a) | (v << (32 - a)); }
    var maxWord = Math.pow(2, 32), mathPow = Math.pow;
    var result = "", words = [];
    var asciiBitLength = str.length * 8;
    var hash = [], k = [], primeCounter = 0;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (var i = candidate * candidate; i < 313; i += candidate) isComposite[i] = true;
        hash[primeCounter]  = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++]   = (mathPow(candidate, 1/3) * maxWord) | 0;
      }
    }
    str = unescape(encodeURIComponent(str));
    str += "\x80";
    while (str.length % 64 - 56) str += "\x00";
    for (var i = 0; i < str.length; i++) {
      var j = str.charCodeAt(i);
      if (j >> 8) return "";
      words[i >> 2] |= j << ((3 - i) % 4 * 8);
    }
    words[words.length] = ((asciiBitLength / maxWord) | 0);
    words[words.length] = (asciiBitLength | 0);
    for (var j = 0; j < words.length;) {
      var w = words.slice(j, j += 16);
      var oldHash = hash;
      hash = hash.slice(0, 8);
      for (var i = 0; i < 64; i++) {
        var w15 = w[i-15], w2 = w[i-2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7] + (rightRotate(e,6)^rightRotate(e,11)^rightRotate(e,25)) + ((e&hash[5])^((~e)&hash[6])) + k[i] + (w[i] = (i<16) ? w[i] : (w[i-16]+(rightRotate(w15,7)^rightRotate(w15,18)^(w15>>>3))+w[i-7]+(rightRotate(w2,17)^rightRotate(w2,19)^(w2>>>10)))|0);
        var temp2 = (rightRotate(a,2)^rightRotate(a,13)^rightRotate(a,22)) + ((a&hash[1])^(a&hash[2])^(hash[1]&hash[2]));
        hash = [(temp1+temp2)|0].concat(hash);
        hash[4] = (hash[4]+temp1)|0;
        hash.length = 8;
      }
      for (var i = 0; i < 8; i++) hash[i] = (hash[i]+oldHash[i])|0;
    }
    for (var i = 0; i < 8; i++) {
      for (var j = 3; j+1; j--) {
        var b = (hash[i] >> (j*8)) & 255;
        result += ((b < 16) ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }
}

// ── 주문조회 모달 HTML 생성 ──────────────────────────────────
function getModalsHtml() {
  const field = (id, label, attrs, hint = "") => `
    <div>
      <label for="${id}" class="block text-sm font-bold text-slate-700 mb-1.5">${label}</label>
      <input id="${id}" class="form-input w-full" ${attrs}>${hint}
    </div>`;
  return `
  <div id="hdr-lookup-modal" class="fixed inset-0 z-[9998] hidden items-center justify-center p-4" style="background:rgba(28,39,51,.55)">
    <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-full overflow-y-auto">
      <div class="px-6 pt-5 flex justify-between items-center">
        <h2 class="text-xl font-extrabold text-slate-800">주문조회</h2>
        <button id="hdr-lookup-close" type="button" class="w-11 h-11 -mr-3 text-slate-500 hover:text-slate-800" aria-label="닫기"><i class="fas fa-times text-lg" aria-hidden="true"></i></button>
      </div>
      <div class="px-6 pb-6 pt-1">
        <div id="hdr-lookup-form">
          <p class="text-slate-600 mb-5">주문할 때 입력한 이름과 연락처를 적어 주세요.</p>
          <div class="space-y-4">
            ${field("hdr-lookup-name", "이름", 'type="text" autocomplete="name" placeholder="홍길동"')}
            ${field("hdr-lookup-contact", "연락처", 'type="tel" inputmode="tel" autocomplete="tel" placeholder="010-1234-5678"')}
            ${field("hdr-lookup-pw", "비밀번호", 'type="password" inputmode="numeric" autocomplete="off" placeholder="연락처 끝 4자리"',
              '<p class="mt-1.5 text-sm text-slate-500">연락처를 입력하면 자동으로 채워집니다.</p>')}
            <p id="hdr-lookup-error" class="text-sm font-bold text-red-700 bg-red-50 rounded-lg px-4 py-3 hidden" role="alert"></p>
            <button id="hdr-lookup-submit" type="button" class="btn btn-primary w-full text-white">
              <span class="btn-text">조회하기</span>
              <i class="fas fa-spinner fa-spin ml-2 hidden" aria-hidden="true"></i>
            </button>
          </div>
        </div>
        <div id="hdr-lookup-loggedin" class="hidden">
          <p class="text-slate-600 mb-5" id="hdr-lookup-username"></p>
          <div class="grid gap-3">
            <a href="mypage.html?guest=1" class="btn btn-primary w-full text-white">내 주문 보기</a>
            <button id="hdr-lookup-logout" type="button" class="btn w-full bg-white border border-slate-300 text-slate-700">로그아웃</button>
          </div>
        </div>
      </div>
    </div>
  </div>
  `;
}

// ── 헤더 HTML 렌더링 ─────────────────────────────────────────
export function renderHeader(activeKey = "") {
  const mount = document.getElementById("site-header");
  if (!mount) return;

  const { isMember, isGuest } = getSessionState();
  const authed = isMember || isGuest;

  const link = (m, cls, extra = "") => {
    const current = activeKey === m.key ? ' aria-current="page"' : "";
    return m.key === "guide"
      ? `<button type="button" data-action="work-guide" class="${cls}"${current}>${m.label}${extra}</button>`
      : `<a href="${m.href}" class="${cls}"${current}>${m.label}${extra}</a>`;
  };
  const chevron = '<i class="fas fa-chevron-right" aria-hidden="true"></i>';

  mount.innerHTML = `
  <header class="fixed w-full top-0 z-50 bg-white h-16" id="main-header">
    <nav class="w-full max-w-[1180px] mx-auto px-4 sm:px-8 h-full flex items-center justify-between" aria-label="주요 메뉴">
      <a class="flex items-center gap-2 mr-2 lg:mr-6 shrink-0" href="index.html" aria-label="그린오피스 홈">
        <div class="w-8 h-8 bg-brand-600 rounded flex items-center justify-center text-white">
          <i class="fas fa-print"></i>
        </div>
        <span class="text-xl font-extrabold text-slate-800 tracking-tight leading-none">그린오피스</span>
      </a>

      <div class="hidden lg:flex items-center h-full flex-grow">
        ${MENU.map(m => link(m, "site-nav-link")).join("")}
      </div>

      <div class="flex items-center gap-1">
        <a href="tel:041-571-4370" class="site-phone"><i class="fas fa-phone" aria-hidden="true"></i>041-571-4370</a>
        <button id="btn-order-lookup" data-order-lookup-control="1" type="button">${authed ? "내 주문" : "주문조회"}</button>
        <button id="btn-mobile-menu" type="button" class="site-menu-button" aria-label="메뉴 열기" aria-expanded="false" aria-controls="mobile-menu">
          <i class="fa-solid fa-bars" aria-hidden="true"></i>
        </button>
      </div>
    </nav>

    <div id="mobile-menu" class="lg:hidden hidden absolute top-16 left-0 w-full bg-white">
      ${MENU.map(m => link(m, "site-mobile-link", chevron)).join("")}
      <a href="tel:041-571-4370" class="site-mobile-link site-mobile-phone">전화 문의 041-571-4370<i class="fas fa-phone" aria-hidden="true"></i></a>
      <a href="https://qr.kakao.com/talk/I6PQWRarVACQaXGm412FzlFmyJo-" target="_blank" rel="noopener noreferrer" class="site-mobile-link">카카오톡 친구 추가<i class="fas fa-comment" aria-hidden="true"></i></a>
    </div>
  </header>
  ${getModalsHtml()}
  `;

  _bindEvents();
}

function _bindEvents() {
  const mobileBtn  = document.getElementById("btn-mobile-menu");
  const mobileMenu = document.getElementById("mobile-menu");
  mobileBtn?.addEventListener("click", () => {
    const open = !mobileMenu?.classList.toggle("hidden");
    mobileBtn.setAttribute("aria-expanded", String(open));
    mobileBtn.setAttribute("aria-label", open ? "메뉴 닫기" : "메뉴 열기");
  });

  const lookupModal    = document.getElementById("hdr-lookup-modal");
  const lookupForm     = document.getElementById("hdr-lookup-form");
  const lookupLoggedin = document.getElementById("hdr-lookup-loggedin");

  document.getElementById("btn-order-lookup")?.addEventListener("click", () => {
    const st = getSessionState();
    const isAuthed = st.isMember || st.isGuest;
    lookupForm?.classList.toggle("hidden", isAuthed);
    if (lookupLoggedin) {
      lookupLoggedin.classList.toggle("hidden", !isAuthed);
      const nameEl = document.getElementById("hdr-lookup-username");
      if (nameEl) nameEl.textContent = st.displayName ? `${st.displayName}님으로 조회하고 있습니다.` : "조회하고 있는 주문이 있습니다.";
    }
    _clearLookupError();
    lookupModal?.classList.remove("hidden");
    lookupModal?.classList.add("flex");
    if (!isAuthed) document.getElementById("hdr-lookup-name")?.focus();
  });

  document.getElementById("hdr-lookup-close")?.addEventListener("click", () => {
    lookupModal?.classList.add("hidden"); lookupModal?.classList.remove("flex");
  });
  lookupModal?.addEventListener("click", e => {
    if (e.target === lookupModal) { lookupModal.classList.add("hidden"); lookupModal.classList.remove("flex"); }
  });

  document.getElementById("hdr-lookup-contact")?.addEventListener("input", e => {
    const v = e.target.value.replace(/[^0-9]/g, "");
    e.target.value = v.replace(/^(\d{2,3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
    const pw = document.getElementById("hdr-lookup-pw");
    if (!pw) return;
    pw.value = v.length >= 10 ? v.slice(-4) : "";
  });

  document.getElementById("hdr-lookup-submit")?.addEventListener("click", async () => {
    const btn        = document.getElementById("hdr-lookup-submit");
    const name       = (document.getElementById("hdr-lookup-name")?.value    || "").trim();
    const contactRaw = (document.getElementById("hdr-lookup-contact")?.value || "").trim();
    const contact    = contactRaw.replace(/[^0-9]/g, "");
    let pw           = (document.getElementById("hdr-lookup-pw")?.value       || "").replace(/\D/g, "").trim();
    if (!pw || pw.length < 4) pw = contact.slice(-4);
    pw = pw.slice(-4);

    if (!name || contact.length < 10 || pw.length < 4) {
      if (!name) { _showLookupError("이름을 입력해주세요."); return; }
      if (contact.length < 10) { _showLookupError("연락처를 정확히 입력해주세요."); return; }
      _showLookupError("비밀번호(끝 4자리)를 입력해주세요.");
      return;
    }

    _setBtnLoading(btn, true);
    _clearLookupError();

    try {
      const key       = await sha256Hex(`${name}|${contact}|${pw}`);
      const legacyKey = await sha256Hex(`${name}|${contactRaw}|${pw}`);

      try {
        if (!auth.currentUser) {
          await setPersistence(auth, browserSessionPersistence);
          await signInAnonymously(auth);
        }
      } catch(e) {}

      const pw4 = pw.slice(-4);
      const sets = {
        guestLookupKey: key,
        guestLookupKeyLegacy: legacyKey,
        guestName: name,
        guestContact: contact,
        guestContactRaw: contactRaw,
        guestPwLast4: pw4,
      };
      Object.entries(sets).forEach(([k, v]) => {
        try { sessionStorage.setItem(k, v); } catch(e) {}
        try { localStorage.setItem(k, v); } catch(e) {}
      });

      location.href = "mypage.html?guest=1";
    } catch(err) {
      _showLookupError("조회 중 오류가 발생했습니다. 다시 시도해주세요.");
      _setBtnLoading(btn, false);
    }
  });

  lookupForm?.addEventListener("keydown", e => {
    if (e.key === "Enter" && e.target.matches("input")) document.getElementById("hdr-lookup-submit")?.click();
  });
  lookupModal?.addEventListener("keydown", e => {
    if (e.key === "Escape") document.getElementById("hdr-lookup-close")?.click();
  });

  document.getElementById("hdr-lookup-logout")?.addEventListener("click", async () => {
    lookupModal?.classList.add("hidden"); lookupModal?.classList.remove("flex");
    await hardLogout("index.html");
  });
}

function _showLookupError(msg) {
  const el = document.getElementById("hdr-lookup-error");
  if (el) { el.textContent = msg; el.classList.remove("hidden"); }
}
function _clearLookupError() {
  const el = document.getElementById("hdr-lookup-error");
  if (el) { el.textContent = ""; el.classList.add("hidden"); }
}

function _setBtnLoading(btn, loading) {
  if (!btn) return;
  const txt  = btn.querySelector(".btn-text");
  const spin = btn.querySelector(".fa-spinner");
  btn.disabled = loading;
  if (txt)  txt.style.opacity = loading ? "0.5" : "1";
  if (spin) spin.classList.toggle("hidden", !loading);
}

export function initHeader(activeKey = "") {
  renderHeader(activeKey);
  try {
    onAuthStateChanged(auth, () => renderHeader(activeKey));
  } catch(e) {}
}

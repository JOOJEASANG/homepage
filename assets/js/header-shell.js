// Dependency-free fallback header.
// Firebase/session modules may fail or be delayed; navigation must remain visible regardless.
(function () {
  'use strict';

  const MENU = [
    ['quote-book.html', '책자/제본'],
    ['quote-print.html', '디지털출력'],
    ['work-guide.html', '작업가이드'],
    ['qna.html', '고객센터'],
  ];

  function ensureCriticalStyle() {
    if (document.getElementById('header-shell-critical-style')) return;
    const style = document.createElement('style');
    style.id = 'header-shell-critical-style';
    style.textContent = `
      #site-header {
        display: block !important;
        visibility: visible !important;
        opacity: 1 !important;
      }
      #site-header #main-header {
        display: block !important;
        visibility: visible !important;
        opacity: 1 !important;
        position: fixed !important;
        top: 0 !important;
        left: 0 !important;
        right: 0 !important;
        width: 100% !important;
        z-index: 150 !important;
        transform: none !important;
      }
      @media (min-width: 1024px) {
        #site-header #main-header nav > .hidden.lg\\:flex {
          display: flex !important;
          visibility: visible !important;
          opacity: 1 !important;
        }
        #site-header #main-header nav > .hidden.lg\\:flex > a,
        #site-header #main-header nav > .hidden.lg\\:flex > button {
          visibility: visible !important;
          opacity: 1 !important;
        }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function currentFile() {
    try { return (location.pathname || '').split('/').pop() || 'index.html'; }
    catch (_) { return 'index.html'; }
  }

  function normalizeVisibility() {
    const mount = document.getElementById('site-header');
    const header = mount?.querySelector('#main-header');
    if (mount) {
      mount.hidden = false;
      mount.removeAttribute('aria-hidden');
    }
    if (header) {
      header.hidden = false;
      header.removeAttribute('aria-hidden');
      header.style.removeProperty('display');
      header.style.removeProperty('visibility');
      header.style.removeProperty('opacity');
      header.style.removeProperty('transform');
    }
  }

  function render() {
    ensureCriticalStyle();
    const mount = document.getElementById('site-header');
    if (!mount) return;

    if (mount.querySelector('#main-header')) {
      normalizeVisibility();
      return;
    }

    const current = currentFile();
    const mark = href => href === current ? ' aria-current="page"' : '';
    const links = MENU.map(([href, label]) =>
      `<a href="${href}" class="site-nav-link"${mark(href)}>${label}</a>`
    ).join('');

    const mobileLinks = MENU.map(([href, label]) =>
      `<a href="${href}" class="site-mobile-link"${mark(href)}>${label}<i class="fas fa-chevron-right" aria-hidden="true"></i></a>`
    ).join('');

    mount.innerHTML = `
      <header class="fixed w-full top-0 z-[150] bg-white h-16" id="main-header" data-header-shell="fallback">
        <nav class="w-full max-w-[1180px] mx-auto px-4 sm:px-8 h-full flex items-center justify-between" aria-label="주요 메뉴">
          <a class="flex items-center gap-2 mr-2 lg:mr-6 shrink-0" href="index.html" aria-label="그린오피스 홈">
            <div class="w-8 h-8 bg-brand-600 rounded flex items-center justify-center text-white"><i class="fas fa-print"></i></div>
            <span class="text-xl font-extrabold text-slate-800 tracking-tight leading-none">그린오피스</span>
          </a>
          <div class="hidden lg:flex items-center h-full flex-grow">${links}</div>
          <div class="flex items-center gap-1">
            <a href="tel:041-571-4370" class="site-phone"><i class="fas fa-phone" aria-hidden="true"></i>041-571-4370</a>
            <a href="login.html" data-order-lookup-control="1">주문조회</a>
            <button id="btn-mobile-menu-shell" type="button" class="site-menu-button" aria-label="메뉴 열기" aria-expanded="false">
              <i class="fa-solid fa-bars" aria-hidden="true"></i>
            </button>
          </div>
        </nav>
        <div id="mobile-menu-shell" class="lg:hidden hidden absolute top-16 left-0 w-full bg-white">
          ${mobileLinks}
          <a href="tel:041-571-4370" class="site-mobile-link site-mobile-phone">전화 문의 041-571-4370<i class="fas fa-phone" aria-hidden="true"></i></a>
          <a href="https://qr.kakao.com/talk/I6PQWRarVACQaXGm412FzlFmyJo-" target="_blank" rel="noopener noreferrer" class="site-mobile-link">카카오톡 친구 추가<i class="fas fa-comment" aria-hidden="true"></i></a>
        </div>
      </header>`;

    const button = document.getElementById('btn-mobile-menu-shell');
    const menu = document.getElementById('mobile-menu-shell');
    button?.addEventListener('click', () => {
      menu?.classList.toggle('hidden');
      button.setAttribute('aria-expanded', menu && !menu.classList.contains('hidden') ? 'true' : 'false');
    });
    normalizeVisibility();
  }

  function watchMount() {
    const mount = document.getElementById('site-header');
    if (!mount || mount.__headerShellObserver) return;
    const observer = new MutationObserver(() => {
      if (!mount.querySelector('#main-header')) queueMicrotask(render);
      else queueMicrotask(normalizeVisibility);
    });
    observer.observe(mount, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'] });
    mount.__headerShellObserver = observer;
  }

  function loadPageRecoveryModules() {
    if (!document.querySelector('script[data-work-guide-layer]')) {
      const guide = document.createElement('script');
      guide.type = 'module';
      guide.src = 'assets/js/work-guide-layer.js';
      guide.dataset.workGuideLayer = '1';
      document.head.appendChild(guide);
    }
    if (currentFile() !== 'quote-print.html') return;
    if (document.querySelector('script[data-print-guide-recovery]')) return;
    const script = document.createElement('script');
    script.type = 'module';
    script.src = 'assets/js/print-guide-recovery.js';
    script.dataset.printGuideRecovery = '1';
    document.head.appendChild(script);
  }

  function boot() {
    render();
    watchMount();
    normalizeVisibility();
    loadPageRecoveryModules();
  }

  if (document.getElementById('site-header')) boot();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  window.addEventListener('pageshow', boot);
  window.addEventListener('load', normalizeVisibility);
  setTimeout(normalizeVisibility, 500);
  setTimeout(normalizeVisibility, 1500);
  setTimeout(normalizeVisibility, 3500);

  // Expose only for deterministic browser tests and safe manual recovery.
  window.__renderHeaderShell = render;
})();

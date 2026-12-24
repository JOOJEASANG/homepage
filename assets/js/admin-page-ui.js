// ============================================================
// admin-page-ui.js — 관리자 화면의 메뉴·상담창·연락처 버튼 동작
//
// 주문 데이터는 다루지 않습니다(그 일은 pages/admin.js 가 합니다).
// 화면이 뜨자마자 눌러도 동작하도록 일반 스크립트(defer)로 불러옵니다.
// ============================================================
(function () {
  'use strict';
  const byId = id => document.getElementById(id);

  // ── 휴대폰·태블릿 메뉴 ─────────────────────────────────────
  function initMenu() {
    const sheet = byId('mobileMenuSheet');
    const overlay = byId('mobileMenuOverlay');
    const openButton = byId('mobileMenuOpenBtn');
    if (!sheet || !overlay || !openButton) return;

    function setOpen(open) {
      sheet.classList.toggle('show', open);
      overlay.classList.toggle('show', open);
      sheet.setAttribute('aria-hidden', String(!open));
      document.body.style.overflow = open ? 'hidden' : '';
      if (!open) return;
      // 지금 보고 있는 화면을 메뉴에서 표시합니다.
      const current = document.querySelector('.nav-item.active[data-tab]');
      sheet.querySelectorAll('button.mobile-menu-item').forEach(item => {
        const target = item.dataset.click ? document.querySelector(item.dataset.click) : null;
        const active = !!current && (item.dataset.tab === current.dataset.tab || target === current);
        item.classList.toggle('active', active);
      });
    }

    openButton.addEventListener('click', () => setOpen(true));
    byId('mobileMenuCloseBtn')?.addEventListener('click', () => setOpen(false));
    overlay.addEventListener('click', () => setOpen(false));
    sheet.addEventListener('click', event => {
      const item = event.target.closest('.mobile-menu-item');
      if (!item) return;
      setOpen(false);
      if (item.id === 'mobileMenuLogoutBtn') byId('logout-btn')?.click();
      else if (item.dataset.tab) document.querySelector(`#top-nav-bar .nav-item[data-tab="${item.dataset.tab}"]`)?.click();
      else if (item.dataset.click) document.querySelector(item.dataset.click)?.click();
      if (item.tagName === 'BUTTON') window.scrollTo(0, 0);
    });
    return { isOpen: () => sheet.classList.contains('show'), close: () => setOpen(false) };
  }

  // ── 휴대폰 상담창(아래에서 올라오는 창) ─────────────────────
  function initChatSheet() {
    const side = byId('modalSide');
    const overlay = byId('sheetOverlay');
    if (!side || !overlay) return;

    function setOpen(open) {
      if (open && !window.matchMedia('(max-width: 768px)').matches) return;
      overlay.classList.toggle('hidden', !open);
      side.classList.toggle('sheet-open', open);
      const messages = byId('chat-messages');
      if (open && messages) setTimeout(() => { messages.scrollTop = messages.scrollHeight; }, 0);
    }

    byId('openSheetBtn')?.addEventListener('click', () => setOpen(true));
    byId('closeSheetBtn')?.addEventListener('click', () => setOpen(false));
    byId('closeModalBtn')?.addEventListener('click', () => setOpen(false));
    overlay.addEventListener('click', () => setOpen(false));
    return { isOpen: () => side.classList.contains('sheet-open'), close: () => setOpen(false) };
  }

  // ── 접수 목록의 통화·문자 버튼 ──────────────────────────────
  // 목록 모양이 달라 전화번호만 글자로 들어온 줄에도 버튼을 만들어 줍니다.
  function initContactActions() {
    const list = byId('quote-list-body');
    if (!list) return;
    const phonePattern = /(?:\+82[-.\s]?(?:0)?\d{1,2}|0\d{1,2})[-.\s]?\d{3,4}[-.\s]?\d{4}/;

    function phoneFromText(value) {
      const match = String(value || '').match(phonePattern);
      if (!match) return '';
      const digits = match[0].replace(/\D/g, '');
      if (digits.length < 9 || digits.length > 13) return '';
      return match[0].startsWith('+82') ? '+82' + digits.slice(2).replace(/^0/, '') : digits;
    }

    function makeLink(kind, label, href) {
      const link = document.createElement('a');
      link.className = `mobile-contact-action mobile-contact-action-${kind}`;
      link.dataset.contactAction = kind;
      link.title = label;
      link.href = href;
      link.setAttribute('aria-label', '고객에게 ' + (kind === 'call' ? '전화 걸기' : '문자 보내기'));
      link.textContent = label;
      return link;
    }

    function restore() {
      for (const row of list.querySelectorAll('tr[data-quote-id]')) {
        const cell = row.querySelector('.reception-customer-cell') || row.querySelector('.customer-info-row')?.closest('td') || row.cells[3];
        if (!cell || cell.querySelector('.mobile-contact-action')) continue;
        const phoneElement = [...cell.querySelectorAll('*')].find(el => !el.children.length && phoneFromText(el.textContent));
        const number = phoneFromText(phoneElement?.textContent) || phoneFromText(cell.textContent);
        if (!number) continue;
        const wrapper = phoneElement?.parentElement;
        if (!cell.querySelector('.customer-info-row') && wrapper?.parentElement === cell) wrapper.classList.add('customer-info-row');
        let actions = cell.querySelector('.mobile-contact-actions');
        if (!actions) {
          actions = document.createElement('span');
          actions.className = 'mobile-contact-actions';
          if (phoneElement) phoneElement.after(actions);
          else cell.append(actions);
        }
        actions.setAttribute('aria-label', '고객 연락처 바로가기');
        actions.append(makeLink('call', '통화', 'tel:' + number), makeLink('message', '문자', 'sms:' + number));
      }
    }
    new MutationObserver(restore).observe(list, { childList: true, subtree: true });
    restore();
  }

  // ── Esc 키로 맨 위 창 닫기 ──────────────────────────────────
  const menu = initMenu();
  const chatSheet = initChatSheet();
  initContactActions();
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog[open], .chat-image-dialog')) return;
    if (menu?.isOpen()) { menu.close(); return; }
    const layers = [
      ['confirmationModal', 'confirmCancelBtn'],
      ['cannedResponseManagementModal', 'closeCannedResponseModalBtn'],
      ['inquiry-details-modal', 'close-inquiry-modal-btn'],
      ['companyInfoModal', 'closeCompanyInfoModalBtn'],
    ];
    for (const [layer, close] of layers) {
      if (byId(layer) && !byId(layer).classList.contains('hidden')) { byId(close)?.click(); return; }
    }
    if (chatSheet?.isOpen()) { chatSheet.close(); return; }
    if (!byId('detailsModal')?.classList.contains('hidden')) byId('closeModalBtn')?.click();
  });
})();

// Dependency-free presentation enhancements. Never reads or writes customer data.
(function () {
  'use strict';
  const page = document.documentElement.dataset.page;
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function labelControls(root) {
    root.querySelectorAll('label').forEach(label => {
      if (label.htmlFor || label.querySelector('input, select, textarea')) return;
      const control = label.parentElement?.querySelector('input:not([type="hidden"]), select, textarea');
      if (!control || control.hasAttribute('aria-label') || control.id && root.querySelector(`label[for="${control.id}"]`)) return;
      const copy = label.cloneNode(true);
      copy.querySelectorAll('button').forEach(el => el.remove());
      const text = copy.textContent.trim();
      if (text) control.setAttribute('aria-label', text);
    });
    root.querySelectorAll('button[title]:not([aria-label])').forEach(button => {
      if (!button.textContent.trim()) button.setAttribute('aria-label', button.title);
    });
  }

  function enhanceAdminTables() {
    for (const id of ['quote-list-body', 'inquiry-list-body']) {
      const body = document.getElementById(id);
      if (!body) continue;
      const table = body.closest('table');
      table.classList.add('responsive-orders');
      const labels = Array.from(table.querySelectorAll('thead th'), cell => cell.textContent.trim());
      const apply = () => {
        for (const row of body.rows) {
          Array.from(row.cells).forEach((cell, i) => {
            if (!cell.colSpan || cell.colSpan === 1) cell.dataset.label = labels[i] || '';
          });
          row.querySelectorAll('button[title]').forEach(button => button.setAttribute('aria-label', button.title));
          row.querySelectorAll('.status-select').forEach(select => select.setAttribute('aria-label', '주문 상태 변경'));
        }
      };
      apply();
      new MutationObserver(apply).observe(body, { childList: true, subtree: true });
    }
  }

  function enhanceOrder() {
    const form = document.getElementById('quoteForm');
    if (!form) return;
    const book = page === 'quote-book';
    const source = document.getElementById(book ? 'priceBreakdown' : 'breakdown');
    const priceSource = book ? source : document.getElementById('totalPrice');
    const submit = document.getElementById(book ? 'submitQuoteBtn' : 'submitBtn');
    if (!source || !submit) return;
    const stages = book
      ? [['basics','기본 정보'],['binding','제본방식'],['cover','표지'],['inner','내지·규격'],['remarks','요청사항']]
      : [['basics','품명·수량'],['paper','규격·용지'],['finishing','후가공']];
    const nav = document.createElement('nav');
    nav.className = 'order-step-nav';
    nav.setAttribute('aria-label', '주문 사양 입력 단계');
    stages.forEach(([key,label], i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${String(i + 1).padStart(2, '0')} ${label}`;
      button.dataset.stageTarget = key;
      button.addEventListener('click', () => {
        const target = form.querySelector(`[data-order-stage="${key}"]`);
        if (target) {
          target.scrollIntoView({ behavior: reducedMotion() ? 'instant' : 'smooth', block: 'start' });
          markStep(key);
        }
      });
      nav.append(button);
    });
    const fileButton = document.createElement('button');
    fileButton.type = 'button';
    fileButton.textContent = `${book ? '06' : '04'} 파일·접수`;
    fileButton.dataset.stageTarget = 'files';
    const fileInput = document.getElementById(book ? 'quote-attachments' : 'attachments');
    const fileCard = fileInput?.closest('[data-quote-file-card]');
    if (!book && fileInput) {
      const list = document.getElementById('print-attachments-list');
      function renderPrintFiles() {
        if (!list) return;
        list.replaceChildren(...Array.from(fileInput.files || [], file => {
          const item = document.createElement('li');
          const icon = document.createElement('i');
          icon.className = 'fas fa-file text-brand-500 mr-1';
          icon.setAttribute('aria-hidden', 'true');
          const size = document.createElement('span');
          size.className = 'text-slate-400';
          size.textContent = ' (' + Math.round(file.size / 1024).toLocaleString() + 'KB)';
          item.append(icon, document.createTextNode(file.name), size);
          return item;
        }));
      }
      fileInput.addEventListener('change', renderPrintFiles);
      form.addEventListener('reset', () => queueMicrotask(renderPrintFiles));
      form.addEventListener('gprint:print-quote-reset', renderPrintFiles);
      renderPrintFiles();
    }
    fileCard?.setAttribute('data-order-stage', 'files');
    fileButton.addEventListener('click', () => {
      fileCard?.scrollIntoView({ behavior: reducedMotion() ? 'instant' : 'smooth', block: 'start' });
      markStep('files');
    });
    nav.append(fileButton);
    form.before(nav);
    function markStep(key) {
      nav.querySelectorAll('button').forEach(button => {
        if (button.dataset.stageTarget === key) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
    }
    markStep('basics');
    const bar = document.createElement('div');
    bar.className = 'mobile-order-bar';
    const quoteOnly = document.getElementById('quoteOnlyBtn');
    bar.innerHTML = '<button type="button" class="mobile-price" aria-haspopup="dialog"><small>예상금액 · 부가세 포함</small><strong>계산 대기</strong><span class="price-details">상세 ⌃</span></button><div class="mobile-order-actions"><button type="button" class="mobile-quote-only" aria-label="견적만 요청" aria-describedby="estimate-request-guide">견적만 확인</button><button type="button" class="mobile-order-submit">주문 접수</button></div>';
    form.after(bar);
    const mobileSubmit = bar.querySelector('.mobile-order-submit');
    const mobileQuoteOnly = bar.querySelector('.mobile-quote-only');
    mobileSubmit.addEventListener('click', () => { if (!submit.disabled) submit.click(); });
    mobileQuoteOnly.addEventListener('click', () => { if (quoteOnly && !quoteOnly.disabled) quoteOnly.click(); });
    const sheet = document.createElement('dialog');
    sheet.className = 'order-summary-sheet';
    sheet.setAttribute('aria-label', '예상 견적 상세');
    sheet.innerHTML = '<div class="summary-sheet-header"><h2>예상 견적 상세</h2><button type="button" aria-label="견적 상세 닫기">×</button></div><div class="summary-sheet-content"></div><p class="summary-sheet-note">접수 후 파일과 사양 확인을 거쳐 최종 금액을 안내합니다.</p>';
    document.body.append(sheet);
    const sheetContent = sheet.querySelector('.summary-sheet-content');
    function copyBreakdown() {
      const copy = source.cloneNode(true);
      copy.removeAttribute('id');
      copy.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      copy.querySelectorAll('details').forEach(el => { el.open = true; });
      sheetContent.replaceChildren(copy);
    }
    bar.querySelector('.mobile-price').addEventListener('click', () => { copyBreakdown(); sheet.showModal(); });
    sheet.querySelector('button').addEventListener('click', () => sheet.close());
    sheet.addEventListener('click', event => {
      if (event.target !== sheet) return;
      const rect = sheet.getBoundingClientRect();
      if (event.clientY < rect.top || event.clientY > rect.bottom || event.clientX < rect.left || event.clientX > rect.right) sheet.close();
    });
    // 파일을 빠뜨린 채 접수하지 않도록 접수 버튼 위와 주문자 정보 창에 첨부 상태를 보여 줍니다.
    const fileStatus = document.createElement('button');
    fileStatus.type = 'button';
    fileStatus.className = 'order-file-status';
    fileStatus.addEventListener('click', () => fileButton.click());
    submit.before(fileStatus);
    const dialogStatus = document.createElement('p');
    dialogStatus.className = 'order-file-note';
    document.querySelector('#signup-form button[type="submit"]')?.before(dialogStatus);
    function updateFileStatus() {
      const count = fileInput?.files?.length || 0;
      const editing = /수정/.test(submit.textContent);
      fileStatus.hidden = editing || !fileInput;
      dialogStatus.hidden = fileStatus.hidden;
      fileStatus.classList.toggle('has-files', count > 0);
      fileStatus.replaceChildren(
        Object.assign(document.createElement('span'), { textContent: count ? `파일 ${count}개 첨부됨` : '첨부한 파일 없음' }),
        Object.assign(document.createElement('strong'), { textContent: count ? '확인' : '파일 첨부' })
      );
      dialogStatus.textContent = count
        ? `파일 ${count}개를 함께 보냅니다.`
        : '첨부한 파일이 없습니다. 파일은 접수한 뒤 주문조회의 상담에서도 보낼 수 있어요.';
    }
    fileInput?.addEventListener('change', updateFileStatus);
    const fileList = document.getElementById(book ? 'attachments-list' : 'print-attachments-list');
    if (fileList) new MutationObserver(updateFileStatus).observe(fileList, { childList: true });
    function updateBar() {
      const amount = book ? priceSource?.dataset.quoteTotal : priceSource?.textContent;
      const number = Number(String(amount || '').replace(/[^0-9.]/g, ''));
      bar.querySelector('strong').textContent = /주문 불가/.test(amount || '') ? '사양 확인 필요' : number > 0 ? `${number.toLocaleString('ko-KR')}원` : '계산 대기';
      bar.hidden = submit.hidden || getComputedStyle(submit).display === 'none' || Boolean(document.getElementById('admin-pricing-mode-banner'));
      form.classList.toggle('mobile-summary-active', !bar.hidden);
      mobileSubmit.disabled = submit.disabled;
      mobileQuoteOnly.hidden = !quoteOnly || quoteOnly.hidden || getComputedStyle(quoteOnly).display === 'none';
      mobileQuoteOnly.disabled = Boolean(quoteOnly?.disabled || submit.disabled);
      updateFileStatus();
      mobileSubmit.textContent = submit.disabled ? '처리 중…' : /수정/.test(submit.textContent) ? '견적 수정' : '주문 접수';
      if (sheet.open) copyBreakdown();
    }
    updateBar();
    new MutationObserver(updateBar).observe(priceSource, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-quote-total'] });
    new MutationObserver(updateBar).observe(submit, { attributes: true, attributeFilter: ['disabled', 'style', 'class', 'hidden'], childList: true, subtree: true });
    if (quoteOnly) new MutationObserver(updateBar).observe(quoteOnly, { attributes: true, attributeFilter: ['disabled', 'style', 'class', 'hidden'] });
    if (!book) new MutationObserver(() => { if (sheet.open) copyBreakdown(); }).observe(source, { childList: true, subtree: true });
    const observed = new WeakSet();
    const observer = new IntersectionObserver(entries => {
      const active = entries.filter(entry => entry.isIntersecting).sort((a,b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (active) markStep(active.target.dataset.orderStage);
    }, { rootMargin: '-110px 0px -55% 0px', threshold: 0 });
    function enhanceFields() {
      labelControls(form);
      form.querySelectorAll('[data-order-stage]').forEach(stage => {
        if (!observed.has(stage)) { observed.add(stage); observer.observe(stage); }
      });
    }
    enhanceFields();
    const items = document.getElementById('quote-items-container');
    if (items) new MutationObserver(enhanceFields).observe(items, { childList: true, subtree: true });
  }

  function init() {
    labelControls(document);
    if (page === 'admin') enhanceAdminTables();
    if (page === 'quote-book' || page === 'quote-print') enhanceOrder();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

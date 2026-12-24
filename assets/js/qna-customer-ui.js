// 고객센터는 세 칸 중 하나만 보여 줍니다: 문의하기, 답변 확인, 자주 묻는 질문.
const PANELS = { compose: 'qna-compose', answers: 'qna-answers', faq: 'content-faq' };
const FIRST_FIELD = { compose: 'qnaName', answers: 'searchName', faq: 'faqSearch' };

function selectTab(tab) {
  const current = PANELS[tab] ? tab : 'compose';
  for (const [name, panelId] of Object.entries(PANELS)) {
    document.getElementById(`tab-${name}`)?.setAttribute('aria-selected', String(name === current));
    document.getElementById(panelId)?.classList.toggle('hidden', name !== current);
  }
  document.dispatchEvent(new CustomEvent('qna:section-changed'));
}

function goToSection(section, focus = true) {
  selectTab(section);
  if (focus) document.getElementById(FIRST_FIELD[section])?.focus({ preventScroll: true });
}

export function showQnaSubmission({ name, password, isSecret }) {
  const message = document.getElementById('qna-submit-result');
  if (message) {
    message.hidden = false;
    message.textContent = isSecret
      ? '문의가 접수되었습니다. 답변은 "답변 확인"에서 볼 수 있습니다.'
      : '문의가 접수되었습니다. 답변은 "답변 확인"의 공개 문의에서 볼 수 있습니다.';
  }
  if (isSecret) {
    document.getElementById('searchName').dataset.keepValue = '1';
    document.getElementById('searchPw').dataset.keepValue = '1';
    document.getElementById('searchName').value = name;
    document.getElementById('searchPw').value = password;
    // Credentials stay only in the current form, never browser storage or a URL.
    document.getElementById('qna-submitted-lookup')?.removeAttribute('hidden');
  }
}

function boot() {
  const credentialFields = ['qnaName', 'qnaPw', 'searchName', 'searchPw']
    .map(id => document.getElementById(id)).filter(Boolean);
  for (const field of credentialFields) field.value = '';
  // Password managers sometimes mistake these inquiry fields for the admin login form.
  // Clear only values tagged by the browser as autofill; preserve anything the customer typed.
  const clearBrowserAutofill = () => {
    for (const field of credentialFields) {
      if (field.dataset.keepValue === '1') continue;
      try { if (field.matches(':-webkit-autofill')) field.value = ''; } catch (_) {}
    }
  };
  [50, 250, 800].forEach(delay => setTimeout(clearBrowserAutofill, delay));
  document.querySelectorAll('[data-qna-section]').forEach(button => button.addEventListener('click', () => {
    const section = button.dataset.qnaSection;
    history.replaceState(history.state, '', `#${section}`);
    goToSection(section);
  }));
  document.getElementById('qna-lookup-form')?.addEventListener('submit', event => event.preventDefault());
  document.getElementById('qna-submitted-lookup')?.addEventListener('click', () => {
    goToSection('answers', false);
    document.getElementById('searchBtn')?.click();
  });
  const fromHash = () => {
    const section = location.hash.slice(1);
    if (['answers', 'compose', 'faq'].includes(section)) goToSection(section, false);
  };
  window.addEventListener('hashchange', fromHash);
  fromHash();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
else boot();

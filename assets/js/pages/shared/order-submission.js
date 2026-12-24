// 책자·디지털 인쇄 접수 화면이 함께 쓰는 접수 보조 기능
// - 수량/페이지 입력 확인
// - 이 기기에 남은 비회원 정보로 접수하기 전 본인 확인
// - 접수 후 첨부파일 전송과 재시도 (주문은 한 번만 만들고 파일만 다시 보냄)

/** 1 이상의 정수만 숫자로 돌려주고, 나머지는 null을 돌려줍니다. */
export function readWholeNumber(value, { min = 1 } = {}) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number(text);
  return Number.isSafeInteger(number) && number >= min ? number : null;
}

/** 파일명에서 저장소가 싫어하는 글자만 바꿉니다. 한글·영문·숫자·공백·점·하이픈은 유지합니다. */
export function safeUploadName(name) {
  return String(name ?? '').replace(/[^a-zA-Z0-9._가-힣\s-]/g, '_');
}

export function maskCustomerName(name) {
  const chars = Array.from(String(name ?? '').trim());
  if (chars.length <= 1) return chars.join('');
  if (chars.length === 2) return `${chars[0]}*`;
  return `${chars[0]}${'*'.repeat(chars.length - 2)}${chars[chars.length - 1]}`;
}

export function maskCustomerContact(contact) {
  const digits = String(contact ?? '').replace(/[^0-9]/g, '');
  if (digits.length < 8) return '';
  return `${digits.slice(0, 3)}-****-**${digits.slice(-2)}`;
}

function openChoiceDialog({ id, title, build, buttons, initialFocus }) {
  document.getElementById(id)?.remove();
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.id = id;
    dialog.className = 'gp-dialog';
    dialog.setAttribute('aria-labelledby', `${id}-title`);

    const heading = document.createElement('h2');
    heading.id = `${id}-title`;
    heading.className = 'gp-dialog__title';
    heading.textContent = title;
    const body = document.createElement('div');
    body.className = 'gp-dialog__body';
    build(body);
    const actions = document.createElement('div');
    actions.className = 'gp-dialog__actions';

    let choice = null;
    buttons.forEach(({ value, label, primary }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `${id}-${value}`;
      button.className = `btn ${primary ? 'btn-primary' : 'btn-secondary'}`;
      button.textContent = label;
      button.addEventListener('click', () => { choice = value; dialog.close(); });
      actions.appendChild(button);
    });
    dialog.append(heading, body, actions);

    const previous = document.activeElement;
    dialog.addEventListener('close', () => {
      dialog.remove();
      previous?.focus?.();
      resolve(choice);
    }, { once: true });
    document.body.appendChild(dialog);
    dialog.showModal();
    dialog.querySelector(`#${id}-${initialFocus}`)?.focus();
  });
}

function addParagraph(parent, text, className = '') {
  const p = document.createElement('p');
  if (className) p.className = className;
  p.textContent = text;
  parent.appendChild(p);
  return p;
}

/**
 * 함께 쓰는 컴퓨터에서 앞사람 이름으로 접수되지 않도록 먼저 확인합니다.
 * @returns {Promise<'same'|'other'|null>} 이 정보로 접수 / 다른 정보 입력 / 돌아가기
 */
export function confirmSavedGuest({ name, contact, requestType = 'order' }) {
  const action = requestType === 'estimate' ? '견적을 요청' : '접수';
  return openChoiceDialog({
    id: 'saved-guest-dialog',
    title: `이 정보로 ${action}할까요?`,
    initialFocus: 'same',
    build(body) {
      addParagraph(body, `${maskCustomerName(name)} · ${maskCustomerContact(contact)}`, 'gp-dialog__highlight');
      addParagraph(body, '이 기기에서 최근에 사용한 비회원 정보입니다. 본인이 아니면 "다른 정보로"를 눌러 주세요.');
    },
    buttons: [
      { value: 'same', label: `이 정보로 ${action}`, primary: true },
      { value: 'other', label: '다른 정보로' },
    ],
  });
}

/** 전송하지 못한 파일만 보여 주고 다시 보낼지 묻습니다. */
export function askUploadRetry({ failedNames = [] } = {}) {
  return openChoiceDialog({
    id: 'upload-retry-dialog',
    title: '접수는 완료됐고, 파일만 남았습니다',
    initialFocus: 'retry',
    build(body) {
      addParagraph(body, '아래 파일을 보내지 못했습니다. 다시 보내도 주문이 중복되지 않습니다.');
      const list = document.createElement('ul');
      list.className = 'gp-dialog__files';
      failedNames.forEach(name => {
        const item = document.createElement('li');
        item.textContent = name;
        list.appendChild(item);
      });
      body.appendChild(list);
      addParagraph(body, '계속 실패하면 주문 조회의 "담당자와 대화"에서 파일을 보내 주세요.');
    },
    buttons: [
      { value: 'retry', label: '파일 다시 보내기', primary: true },
      { value: 'later', label: '나중에 보내기' },
    ],
  });
}

/**
 * 이미 만들어진 주문에 첨부파일을 붙입니다.
 * 실패하면 성공한 파일은 그대로 두고 남은 파일만 다시 보냅니다.
 */
export async function sendOrderFiles({
  files = [], existing = [], uploadOne, saveAttachments, askRetry = askUploadRetry,
}) {
  const queue = Array.from(files);
  if (!queue.length) return { complete: true, uploaded: 0 };
  const done = new Map();
  for (;;) {
    const waiting = queue.filter(file => !done.has(file));
    const results = await Promise.allSettled(waiting.map(async file => { done.set(file, await uploadOne(file)); }));
    results.forEach(result => { if (result.status === 'rejected') console.warn('첨부파일 전송 실패', result.reason); });

    let saved = true;
    if (done.size) {
      const uploads = queue.filter(file => done.has(file)).map(file => done.get(file));
      try {
        await saveAttachments([...existing, ...uploads]);
      } catch (error) {
        console.warn('첨부파일 목록 저장 실패', error);
        saved = false;
      }
    }
    const missing = saved ? queue.filter(file => !done.has(file)) : queue;
    if (!missing.length) return { complete: true, uploaded: done.size };
    if (await askRetry({ failedNames: missing.map(file => file.name) }) !== 'retry') {
      return { complete: false, uploaded: saved ? done.size : 0 };
    }
  }
}

/**
 * Automatically priced estimate requests may be ordered immediately.
 * No quote is duplicated: conversion updates the saved quote atomically.
 * Existing nonpriced/manual estimates keep the administrative review path.
 */
export function hasAutomaticEstimatePrice(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0;
}

export function savedEstimatePrice(quote) {
  return Number(quote?.finalPrice ?? quote?.totalPrice ?? 0);
}

export async function convertSavedEstimateToOrder({
  db, doc, runTransaction, serverTimestamp, quoteId, shownPrice,
}) {
  if (!quoteId || !hasAutomaticEstimatePrice(shownPrice)) {
    throw new Error('주문으로 전환할 수 있는 견적금액이 없습니다.');
  }
  return runTransaction(db, async transaction => {
    const ref = doc(db, 'quotes', quoteId);
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('저장된 견적을 찾을 수 없습니다.');
    const saved = snapshot.data() || {};
    if (saved.requestType === 'order') return { converted: false, alreadyOrdered: true };
    if (saved.requestType !== 'estimate' || saved.estimateStatus !== 'completed'
        || saved.status !== '접수완료') {
      throw new Error('주문 전환이 가능한 견적 상태가 아닙니다.');
    }
    if (!hasAutomaticEstimatePrice(savedEstimatePrice(saved))
        || savedEstimatePrice(saved) !== Number(shownPrice)) {
      throw new Error('견적금액이 변경되었습니다. 주문조회에서 최신 금액을 확인해 주세요.');
    }
    transaction.update(ref, {
      requestType: 'order',
      estimateStatus: 'converted',
      convertedToOrderAt: serverTimestamp(),
      hasUnreadAdminMessage: true,
      updatedAt: serverTimestamp(),
    });
    return { converted: true, alreadyOrdered: false };
  });
}


/** Explicitly distinguish price inquiry from an actual production order. */
export function confirmEstimateIntent() {
  const existing = document.getElementById('estimate-intent-dialog');
  if (existing) return Promise.resolve(null);
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.id = 'estimate-intent-dialog';
    dialog.className = 'gp-dialog';
    dialog.setAttribute('aria-labelledby','estimate-intent-title');
    dialog.setAttribute('aria-describedby','estimate-intent-description');
    dialog.innerHTML = `
      <h2 id="estimate-intent-title" class="gp-dialog__title">견적만 요청하시겠습니까?</h2>
      <p id="estimate-intent-description" class="gp-dialog__warning">견적 요청만으로는 작업이 진행되지 않습니다.</p>
      <p class="gp-dialog__body">금액만 확인하는 요청이라 파일을 첨부해도 제작하지 않으며, 30일이 지나면 자동으로 삭제됩니다. 실제로 제작하려면 ‘주문 접수 및 작업 요청’을 눌러 주세요.</p>
      <label class="gp-dialog__check"><input id="estimate-intent-check" type="checkbox">견적만 요청하면 실제 제작이 진행되지 않는다는 점을 확인했습니다.</label>
      <div class="gp-dialog__actions">
        <button id="estimate-intent-order" type="button" class="btn-primary">주문 접수 및 작업 요청</button>
        <button id="estimate-intent-only" type="button" disabled>견적만 요청하기</button>
        <button id="estimate-intent-cancel" type="button" class="is-plain">돌아가기</button>
      </div>`;
    const previous = document.activeElement;
    let choice = null;
    const check = dialog.querySelector('#estimate-intent-check');
    const only = dialog.querySelector('#estimate-intent-only');
    check.addEventListener('change', () => { only.disabled = !check.checked; });
    const finish = value => { choice = value; dialog.close(); };
    only.addEventListener('click', () => { if (check.checked) finish('estimate'); });
    dialog.querySelector('#estimate-intent-order').addEventListener('click', () => finish('order'));
    dialog.querySelector('#estimate-intent-cancel').addEventListener('click', () => finish(null));
    dialog.addEventListener('close', () => { dialog.remove(); previous?.focus?.(); resolve(choice); }, {once:true});
    document.body.appendChild(dialog);
    dialog.showModal();
    check.focus();
  });
}

/**
 * Confirmation layer appears only after a successful Firestore save.
 * Text comes from DOM textContent, never injected into HTML.
 */
export function showEstimateCompletedLayer({
  total, ready, mypageUrl, onConvert,
} = {}) {
  if (typeof document === 'undefined') return null;
  document.getElementById('estimate-completed-layer')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'estimate-completed-layer';
  overlay.className = 'gp-dialog-layer';
  overlay.setAttribute('role', 'presentation');
  overlay.innerHTML = `
    <section role="dialog" aria-modal="true" aria-labelledby="estimate-completed-title"
      aria-describedby="estimate-completed-description" class="gp-dialog">
      <h2 id="estimate-completed-title" class="gp-dialog__title">견적 요청 완료</h2>
      <p id="estimate-completed-description" class="gp-dialog__body"></p>
      <div class="gp-dialog__amount">견적금액 · 부가세 포함<strong id="estimate-completed-price"></strong></div>
      <p id="estimate-completed-warning" class="gp-dialog__warning">아직 주문은 접수되지 않았습니다.<br>실제 제작은 진행되지 않습니다.</p>
      <p id="estimate-completed-message" role="status" aria-live="polite" class="gp-dialog__body"></p>
      <p id="estimate-completed-error" role="alert" class="gp-dialog__error hidden"></p>
      <div class="gp-dialog__actions">
        <button type="button" id="estimate-completed-order" class="btn-primary">주문 접수 및 작업 요청</button>
        <button type="button" id="estimate-completed-mypage">견적만 저장하고 나가기 (제작 안 함)</button>
      </div>
    </section>`;
  const desc = overlay.querySelector('#estimate-completed-description');
  const amount = overlay.querySelector('#estimate-completed-price');
  const message = overlay.querySelector('#estimate-completed-message');
  const error = overlay.querySelector('#estimate-completed-error');
  const order = overlay.querySelector('#estimate-completed-order');
  const mypage = overlay.querySelector('#estimate-completed-mypage');
  desc.textContent = ready
    ? '금액이 바로 계산되어 지금 주문하실 수 있습니다.'
    : '담당자가 금액을 확인한 뒤 알려 드립니다.';
  amount.textContent = ready ? Number(total).toLocaleString('ko-KR') + '원' : '관리자 확인 필요';
  message.textContent = ready
    ? '아래 버튼을 누르면 이 견적 그대로 주문이 접수됩니다.'
    : '금액이 확정되면 주문조회에서 주문을 접수해 주세요. 견적이 확정되어도 자동으로 제작되지는 않습니다.';
  if (!ready || typeof onConvert !== 'function') order.classList.add('hidden');
  mypage.addEventListener('click', () => { window.location.href = mypageUrl || 'mypage.html'; });
  let busy = false;
  order.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    order.disabled = true;
    order.textContent = '주문 접수 중...';
    error.classList.add('hidden');
    try {
      await onConvert();
      overlay.querySelector('#estimate-completed-title').textContent = '주문 접수 완료';
      overlay.querySelector('#estimate-completed-warning').classList.add('hidden');
      desc.textContent = '견적을 확인하고 주문 접수를 완료했습니다.';
      message.textContent = '주문조회에서 진행 상황을 확인할 수 있습니다.';
      order.classList.add('hidden');
      mypage.textContent = '내 주문 보기';
      amount.textContent = Number(total).toLocaleString('ko-KR') + '원';
    } catch (e) {
      error.textContent = String(e?.message || '주문 전환에 실패했습니다. 주문조회에서 다시 시도해 주세요.');
      error.classList.remove('hidden');
      order.disabled = false;
      order.textContent = '주문 접수 다시 시도';
    } finally {
      busy = false;
    }
  });
  // Prevent clicking outside or pressing Escape from silently losing the saved estimate information.
  document.body.appendChild(overlay);
  order.classList.contains('hidden') ? mypage.focus() : order.focus();
  return overlay;
}

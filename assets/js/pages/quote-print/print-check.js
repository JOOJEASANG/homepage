// 디지털출력 견적에서 파일을 미리 확인하고, 확인한 파일을 그대로 첨부합니다.
import { attachFile, sameFile } from '../quote-book/attach-file.js';
const attachments = document.getElementById('attachments'), button = document.getElementById('open-print-check'), size = document.getElementById('paperSize');
const INCH = { IN12x18: [457, 305], IN13x19: [482, 330] };
let dialog, frame, ready = false, overflow = '';

function chosenSize() {
    if (size.value === 'CUSTOM') return { name: '직접 입력한 크기', w: Number(document.getElementById('customW').value), h: Number(document.getElementById('customH').value) };
    const text = size.selectedOptions[0].textContent, found = text.match(/(\d+)×(\d+)\)/), [w, h] = INCH[size.value] || (found ? found.slice(1).map(Number) : [0, 0]);
    return { name: INCH[size.value] ? text.split(' (')[0] : size.value, w, h };
}
const send = () => ready && frame.contentWindow.postMessage({ type: 'print-spec', chosen: chosenSize(), file: [...attachments.files].find(f => /\.(pdf|jpe?g|png|webp)$/i.test(f.name)) }, location.origin);
const close = () => dialog.close();

function build() {
    dialog = document.createElement('dialog');
    dialog.id = 'print-check-dialog'; dialog.className = 'studio-dialog'; dialog.setAttribute('aria-labelledby', 'print-check-title');
    dialog.innerHTML = '<div class="studio-dialog-header"><h2 id="print-check-title">인쇄 전 확인</h2><button type="button" class="studio-dialog-close">닫기</button></div><iframe title="인쇄 파일 확인 화면" src="layout-studio.html?embed=1"></iframe>';
    frame = dialog.querySelector('iframe');
    frame.addEventListener('load', () => frame.contentDocument?.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); close(); } }));
    dialog.querySelector('.studio-dialog-close').addEventListener('click', close);
    dialog.addEventListener('close', () => { document.body.style.overflow = overflow; button.focus({ preventScroll: true }); });
    document.body.append(dialog);
}
button?.addEventListener('click', () => {
    if (!dialog) build(); else send();
    overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
    dialog.showModal();
});
window.addEventListener('message', event => {
    if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow || event.data?.kind !== 'print') return;
    if (event.data.type === 'studio-ready') { ready = true; send(); }
    if (event.data.type === 'studio-files' && Array.isArray(event.data.files)) {
        try { event.data.files.filter(f => f instanceof File && ![...attachments.files].some(x => sameFile(x, f))).forEach(f => attachFile(attachments, f)); close(); } catch (error) { console.warn('확인한 파일 첨부 실패', error); }
    }
});

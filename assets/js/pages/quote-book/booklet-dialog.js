// 소책자 배치를 견적 위에 띄웁니다. 견적에 넣은 PDF가 있으면 그 원고로 바로 시작합니다.
import { attachFile } from './attach-file.js';
const open = document.getElementById('open-booklet-dialog'), dialog = document.getElementById('booklet-dialog'),
    frame = document.getElementById('booklet-dialog-frame'), close = document.getElementById('close-booklet-dialog'),
    attachments = document.getElementById('quote-attachments');
let previousOverflow = '', ready = false, trigger = open;
function sendFile() {
    const file = [...attachments.files].find(f => /\.pdf$/i.test(f.name) && !f.name.startsWith('표지_'));
    if (ready && file) frame.contentWindow.postMessage({ type: 'booklet-file', file }, location.origin);
}
function show(button) {
    if (dialog.open) return;
    trigger = button;
    if (!frame.getAttribute('src')) frame.src = 'booklet-studio.html?embed=1'; else sendFile();
    previousOverflow = document.body.style.overflow;
    dialog.showModal(); document.body.style.overflow = 'hidden';
}
document.addEventListener('click', e => { const button = e.target.closest?.('[data-open-booklet]'); if (button) show(button); });
open.addEventListener('click', () => show(open));
close.addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => { document.body.style.overflow = previousOverflow; trigger.focus({ preventScroll: true }); });
dialog.addEventListener('click', e => { if (e.target !== dialog) return; const r = dialog.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close(); });
frame.addEventListener('load', () => { try { frame.contentDocument.addEventListener('keydown', e => { if (e.key === 'Escape' && dialog.open) { e.preventDefault(); dialog.close(); } }); } catch { /* 같은 사이트 화면이 아니면 무시합니다. */ } });
window.addEventListener('message', e => {
    if (e.origin !== location.origin || e.source !== frame.contentWindow || e.data?.kind !== 'booklet') return;
    if (e.data.type === 'studio-ready') { ready = true; sendFile(); }
    if (e.data.type === 'studio-file' && e.data.file instanceof File) {
        try { attachFile(attachments, e.data.file); dialog.close(); document.querySelector('[data-quote-file-card]')?.scrollIntoView({ block: 'center' }); } catch (error) { console.warn('원본 첨부 실패', error); }
    }
});

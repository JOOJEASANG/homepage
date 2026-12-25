// 견적 화면을 떠나지 않고 표지를 만들어 바로 첨부합니다. 이미 고른 사양과 파일은 그대로 남습니다.
import { coverSpecFor, coverSpecKey } from './cover-spec.js';

const same = (a, b) => a && b && a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

export function mountCoverMaker({ form, attachments, readItem }) {
    if (!form || !attachments) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'cover-dialog';
    dialog.className = 'studio-dialog';
    dialog.setAttribute('aria-labelledby', 'cover-dialog-title');
    dialog.innerHTML = '<div class="studio-dialog-header"><h2 id="cover-dialog-title">표지 만들기</h2><button type="button" class="studio-dialog-close">닫기</button></div>';
    document.body.append(dialog);
    const books = new WeakMap(); // 책마다 편집 중이던 표지를 따로 보관합니다.
    let current = null, overflow = '';
    const say = (item, text, error = false) => { const p = item.querySelector('.cover-maker-status'); p.textContent = text; p.classList.toggle('is-error', error); };
    const close = () => dialog.close();
    const send = book => book.frame.contentWindow?.postMessage({ type: 'cover-spec', spec: book.spec }, location.origin);

    function open(item, button) {
        const { spec, error } = coverSpecFor(readItem(item));
        if (error) return say(item, error, true);
        let book = books.get(item);
        if (!book) {
            const frame = document.createElement('iframe');
            frame.title = '표지 편집 화면';
            frame.src = 'cover-studio.html?embed=1';
            frame.addEventListener('load', () => frame.contentDocument?.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); close(); } }));
            books.set(item, book = { item, frame, ready: false, file: null });
            dialog.append(frame);
        }
        Object.assign(book, { spec, button });
        current = book;
        dialog.querySelectorAll('iframe').forEach(frame => { frame.hidden = frame !== book.frame; });
        if (book.ready) send(book);
        overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        dialog.showModal();
    }

    function attach(book, file) {
        // 같은 책의 표지를 다시 만들면 이전 표지만 바꿉니다.
        const transfer = new DataTransfer();
        [...attachments.files].filter(f => !same(f, book.file)).forEach(f => transfer.items.add(f));
        transfer.items.add(file);
        attachments.files = transfer.files;
        attachments.dispatchEvent(new Event('change', { bubbles: true }));
        if (![...attachments.files].some(f => same(f, file))) throw Error('첨부 실패');
        book.file = file;
        book.key = coverSpecKey(book.spec);
    }

    function showState(book) {
        const { item, file } = book;
        if (!file || !item.isConnected) return;
        if (![...attachments.files].some(f => same(f, file))) { book.file = null; return say(item, '표지 파일을 첨부에서 뺐습니다. 다시 넣으려면 표지 만들기를 눌러 주세요.'); }
        const { spec } = coverSpecFor(readItem(item));
        if (!spec || coverSpecKey(spec) !== book.key) return say(item, '표지를 만든 뒤 제본이나 내지 사양이 바뀌었습니다. 표지 만들기를 다시 눌러 새로 첨부해 주세요.', true);
        const paper = item.querySelector('.coverPaperType').value;
        say(item, `표지 PDF를 첨부했습니다.${!paper || paper === 'none' ? ' 표지 용지도 골라 주세요.' : ''}`);
    }

    window.addEventListener('message', event => {
        if (event.origin !== location.origin) return;
        const book = current && current.frame.contentWindow === event.source ? current : null;
        if (!book || event.data?.kind !== 'cover') return;
        if (event.data.type === 'studio-ready') { book.ready = true; send(book); }
        if (event.data.type === 'studio-file' && event.data.file instanceof File) {
            try { attach(book, event.data.file); close(); showState(book); } catch (error) { console.warn('표지 첨부 실패', error); close(); say(book.item, '표지를 첨부하지 못했습니다. 표지 만들기에서 PDF를 내려받아 직접 첨부해 주세요.', true); }
        }
    });
    form.addEventListener('click', event => { const button = event.target.closest('.cover-maker-btn'); if (button) open(button.closest('.quote-item'), button); });
    const refresh = () => queueMicrotask(() => form.querySelectorAll('.quote-item').forEach(item => { const book = books.get(item); if (book) showState(book); }));
    for (const type of ['input', 'change', 'click']) form.addEventListener(type, refresh);
    dialog.querySelector('.studio-dialog-close').addEventListener('click', close);
    dialog.addEventListener('close', () => { document.body.style.overflow = overflow; current?.button?.focus({ preventScroll: true }); });
}

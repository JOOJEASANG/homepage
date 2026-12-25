// PDF를 고객 브라우저 안에서만 읽어 견적 칸을 채웁니다. 파일은 주문을 접수할 때만 전송됩니다.
import { openSource } from '../print-studio/layout-source.js';
import { hasColor, innerSectionsFor, pageRanges, summarizePdf } from './pdf-auto-model.js';

const MAX_PAGES = 1000, PT_TO_MM = 25.4 / 72;

async function readPage(doc, number, canvas) {
    const page = await doc.getPage(number);
    const base = page.getViewport({ scale: 1 });
    const result = { w: base.width * PT_TO_MM, h: base.height * PT_TO_MM, color: false };
    try {
        const viewport = page.getViewport({ scale: 600 / Math.max(base.width, base.height) });
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const context = canvas.getContext('2d', { willReadFrequently: true });
        await page.render({ canvasContext: context, viewport }).promise;
        result.color = hasColor(context.getImageData(0, 0, canvas.width, canvas.height).data);
    } catch (error) {
        console.warn('PDF 쪽 확인 실패', number, error);
        result.color = result.unread = true;
    }
    page.cleanup();
    return result;
}

function openError(error) {
    if (error?.name === 'PasswordException') return '비밀번호가 걸린 PDF입니다. 비밀번호를 풀고 다시 올려 주세요.';
    if (error?.name === 'InvalidPDFException') return 'PDF 파일을 읽을 수 없습니다. 파일이 손상되지 않았는지 확인해 주세요.';
    return /[가-힣]/.test(error?.message || '') ? error.message : 'PDF를 읽지 못했습니다. 아래에서 사양을 직접 입력해 주세요.';
}

/**
 * @param {{root: HTMLElement|null, attachments: HTMLInputElement|null, getItems: () => HTMLElement[],
 *   apply: (item: HTMLElement, plan: object) => void}} options
 */
export function mountPdfAuto({ root, attachments, getItems, apply }) {
    if (!root || !attachments) return;
    const $ = name => root.querySelector(`[data-pdf="${name}"]`);
    const input = $('file'), status = $('status'), bar = $('progress'), result = $('result');
    let run = 0, file = null, pages = [], attachedFile = null;
    const chosen = name => root.querySelector(`input[name="${name}"]:checked`).value;
    const say = (text, error = false) => { status.textContent = text; status.classList.toggle('is-error', error); };
    const busy = on => { bar.hidden = $('cancel').hidden = !on; root.toggleAttribute('aria-busy', on); };

    function draw() {
        const s = summarizePdf(pages, $('cover').value);
        $('summary').replaceChildren(...[
            ['규격', `${s.size.name}${s.landscape ? ' 가로' : ''}${s.bleed ? ' (도련 포함)' : ''}`],
            ['내지', `${s.inner.toLocaleString()}쪽`],
            ['컬러', `${s.color.toLocaleString()}쪽`],
            ['흑백', `${s.mono.toLocaleString()}쪽`],
        ].map(([name, value]) => {
            const box = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
            dt.textContent = name; dd.textContent = value; box.append(dt, dd); return box;
        }));
        $('colors').textContent = s.color && s.mono ? `컬러 쪽: ${pageRanges(s.colorPages)}` : '';
        $('warnings').replaceChildren(...s.warnings.map(text => { const li = document.createElement('li'); li.textContent = text; return li; }));
        $('modes').hidden = !s.color;
        $('apply').disabled = !s.inner;
        const items = getItems();
        $('target-box').hidden = items.length < 2;
        const target = $('target'), before = target.value;
        target.replaceChildren(...items.map((_, i) => new Option(`${i + 1}번째 책`, String(i))));
        if (items[before]) target.value = before;
        return s;
    }

    async function analyze(next) {
        const id = ++run;
        result.hidden = true;
        if (!/\.pdf$/i.test(next.name)) return say('PDF 파일만 읽을 수 있습니다. 한글·워드 파일은 PDF로 저장해서 올려 주세요.', true);
        busy(true); bar.removeAttribute('value'); say('PDF를 여는 중입니다…');
        let source;
        try {
            source = await openSource(next);
            if (id !== run) return;
            if (source.pages > MAX_PAGES) throw Error(`${MAX_PAGES.toLocaleString()}쪽까지 읽을 수 있습니다. 사양을 직접 입력해 주세요.`);
            bar.max = source.pages;
            const canvas = document.createElement('canvas'), found = [];
            for (let n = 1; n <= source.pages; n++) {
                found.push(await readPage(source.doc, n, canvas));
                if (id !== run) return;
                bar.value = n; say(`${source.pages}쪽 중 ${n}쪽 확인했습니다.`);
            }
            file = next; pages = found;
            $('cover').value = 'none';
            root.querySelector('input[name="pdfMode"][value="mixed"]').checked = true;
            draw();
            result.hidden = false;
            say(`${next.name} 확인을 마쳤습니다. 내용이 맞는지 봐 주세요.`);
        } catch (error) {
            if (id === run) say(openError(error), true);
        } finally {
            void source?.doc?.destroy().catch(() => {});
            if (id === run) busy(false);
        }
    }

    function attach() {
        // 자동 견적으로 넣었던 이전 파일만 바꾸고 직접 고른 파일은 그대로 둡니다.
        const same = (a, b) => a && b && a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
        const transfer = new DataTransfer();
        [...attachments.files].filter(f => !same(f, attachedFile) && !same(f, file)).forEach(f => transfer.items.add(f));
        transfer.items.add(file);
        attachments.files = transfer.files;
        attachments.dispatchEvent(new Event('change', { bubbles: true }));
        attachedFile = file;
        return [...attachments.files].some(f => same(f, file));
    }

    input.addEventListener('change', () => { const next = input.files[0]; input.value = ''; if (next) void analyze(next); });
    const drop = $('drop');
    for (const type of ['dragenter', 'dragover']) drop.addEventListener(type, e => { e.preventDefault(); drop.classList.add('is-over'); });
    for (const type of ['dragleave', 'drop']) drop.addEventListener(type, () => drop.classList.remove('is-over'));
    drop.addEventListener('drop', e => { e.preventDefault(); const next = e.dataTransfer.files[0]; if (next) void analyze(next); });
    $('cancel').addEventListener('click', () => { run++; busy(false); say('확인을 멈췄습니다.'); });
    $('cover').addEventListener('change', draw);
    $('target').addEventListener('focus', draw);
    $('apply').addEventListener('click', () => {
        const summary = draw(), items = getItems(), item = items[Number($('target').value)] || items[0];
        if (!item || !summary.inner) return;
        const applied = apply(item, {
            name: file.name.replace(/\.pdf$/i, ''),
            landscape: summary.landscape,
            sections: innerSectionsFor(summary, { mode: summary.color ? chosen('pdfMode') : 'bw', sides: chosen('pdfSides') }),
        });
        let attached = false;
        try { attached = attach(); } catch (error) { console.warn('PDF 자동 첨부 실패', error); }
        const done = attached ? '견적에 넣고 파일도 첨부했습니다. 부수, 표지, 제본방식을 골라 주세요.'
            : '견적에 넣었습니다. 파일은 아래 "인쇄 파일 첨부"에서 직접 골라 주세요.';
        // 고급 용지 때문에 흑백 쪽까지 컬러가 됐으면 결과를 남겨 두어 용지를 바꾼 뒤 다시 넣을 수 있게 합니다.
        say(applied?.forcedColor ? `고급 용지는 컬러로만 인쇄해 모든 쪽을 컬러로 넣었습니다. 흑백으로 하려면 내지 용지를 일반 용지로 바꾸고 다시 넣어 주세요. ${done}` : done, !attached);
        result.hidden = !applied?.forcedColor;
        item.querySelector('.quantity')?.focus({ preventScroll: true });
        item.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
    document.getElementById('resetFormBtn')?.addEventListener('click', () => { if (!attachments.files.length) { run++; busy(false); result.hidden = true; say(''); } });
    root.hidden = false;
}

// PDF 자동 견적: 화면과 무관한 판정 규칙입니다.
export const BOOK_SIZES = [
    { value: 'a5', name: 'A5', w: 148, h: 210 },
    { value: '0.9', name: 'B5', w: 182, h: 257 },
    { value: '1', name: 'A4', w: 210, h: 297 },
    { value: '1.8', name: 'B4', w: 257, h: 364 },
    { value: '2', name: 'A3', w: 297, h: 420 },
];

/** 재단 규격 또는 사방 2~5mm 도련이 붙은 크기를 찾고, 없으면 원고가 들어가는 가장 작은 규격을 고릅니다. */
export function matchBookSize(width, height) {
    const w = Math.min(width, height), h = Math.max(width, height);
    const exact = BOOK_SIZES.find(s => Math.abs(w - s.w) <= 3 && Math.abs(h - s.h) <= 3);
    if (exact) return { size: exact, kind: 'exact' };
    const bleed = BOOK_SIZES.find(s => [w - s.w, h - s.h].every(gap => gap > 3 && gap <= 10.5) && Math.abs((w - s.w) - (h - s.h)) <= 1.5);
    if (bleed) return { size: bleed, kind: 'bleed' };
    const larger = BOOK_SIZES.find(s => w <= s.w + 3 && h <= s.h + 3);
    return { size: larger || BOOK_SIZES.at(-1), kind: larger ? 'near' : 'large' };
}

/** 색이 있는 픽셀을 셉니다. 글자 가장자리 번짐은 무시하고 작은 색 글씨는 잡도록 정한 값입니다. */
export function hasColor(rgba, minPixels = 10, chroma = 32) {
    let count = 0;
    for (let i = 0; i < rgba.length; i += 4) {
        const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
        if (Math.max(r, g, b) - Math.min(r, g, b) > chroma && ++count >= minPixels) return true;
    }
    return false;
}

/** [1,2,3,7] → "1~3, 7" */
export function pageRanges(numbers, limit = 8) {
    const ranges = [];
    for (const n of numbers) {
        const last = ranges.at(-1);
        if (last && last[1] === n - 1) last[1] = n; else ranges.push([n, n]);
    }
    const text = ranges.slice(0, limit).map(([a, b]) => a === b ? `${a}` : `${a}~${b}`).join(', ');
    return ranges.length > limit ? `${text} 외` : text;
}

/** pages: [{ w, h, color, unread }] (mm). 표지로 쓰는 쪽은 내지에서 뺍니다. */
export function summarizePdf(pages, cover = 'none') {
    const numbered = pages.map((page, i) => ({ ...page, number: i + 1, match: matchBookSize(page.w, page.h) }));
    const last = numbered.length;
    const inner = numbered.filter(p => !(cover !== 'none' && p.number === 1) && !(cover === 'both' && last > 1 && p.number === last));
    const base = inner.length ? inner : numbered;
    const counts = new Map();
    for (const p of base) counts.set(p.match.size, (counts.get(p.match.size) || 0) + 1);
    const size = [...counts].sort((a, b) => b[1] - a[1])[0][0];
    const color = inner.filter(p => p.color), landscape = base.filter(p => p.w > p.h + 1);
    const warnings = [];
    const other = base.filter(p => p.match.size !== size);
    if (other.length) warnings.push(`크기가 다른 쪽이 섞여 있습니다. ${size.name}로 견적을 냅니다. (${pageRanges(other.map(p => p.number))}쪽)`);
    const same = base.filter(p => p.match.size === size), kind = same[0].match.kind;
    if (kind === 'near') warnings.push(`원고가 ${Math.round(same[0].w)}×${Math.round(same[0].h)}mm라 딱 맞는 규격이 없습니다. ${size.name}에 맞춰 인쇄하면 여백이 생길 수 있습니다.`);
    if (kind === 'large') warnings.push('원고가 A3보다 큽니다. A3로 줄여 인쇄해도 되는지 확인해 주세요.');
    if (landscape.length && landscape.length !== base.length) {
        const minor = landscape.length * 2 > base.length ? base.filter(p => p.w <= p.h + 1) : landscape;
        warnings.push(`가로 쪽과 세로 쪽이 섞여 있습니다. (${pageRanges(minor.map(p => p.number))}쪽)`);
    }
    const unread = inner.filter(p => p.unread);
    if (unread.length) warnings.push(`읽지 못한 쪽은 컬러로 계산했습니다. (${pageRanges(unread.map(p => p.number))}쪽)`);
    if (inner.length % 4 && inner.length <= 40) warnings.push(`중철 제본은 내지가 4의 배수여야 합니다. 중철로 만들면 빈 쪽 ${4 - inner.length % 4}쪽이 생깁니다.`);
    return { total: last, inner: inner.length, size, bleed: kind === 'bleed', landscape: landscape.length * 2 > base.length,
        color: color.length, mono: inner.length - color.length, colorPages: color.map(p => p.number), warnings };
}

/** 고른 방식대로 견적서의 내지 구간을 만듭니다. */
export function innerSectionsFor(summary, { mode = 'mixed', sides = 'duplex' } = {}) {
    const row = (kind, pages) => ({ paperSize: summary.size.value, innerPrintType: `${kind}_${sides}`, innerPages: String(pages) });
    if (mode !== 'mixed') return summary.inner ? [row(mode, summary.inner)] : [];
    return [summary.mono && row('bw', summary.mono), summary.color && row('color', summary.color)].filter(Boolean);
}

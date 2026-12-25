// 책자 견적 사양 → 표지 만들기 사양. 화면과 무관한 규칙입니다.
import { BOOK_SIZES } from './pdf-auto-model.js';

/** @returns {{spec: object}|{error: string}} */
export function coverSpecFor(item) {
    const binding = item.bindingType, direction = item.bindingDirection || 'portrait-left';
    if (!binding) return { error: '제본방식을 먼저 골라 주세요. 제본에 맞춰 표지 모양이 달라집니다.' };
    if (binding === 'none') return { error: '제본 안함은 표지가 없습니다. 표지가 필요하면 제본방식을 골라 주세요.' };
    if (binding !== 'wire' && direction.endsWith('-top')) return { error: '위쪽을 묶는 책의 표지는 아직 만들 수 없습니다. 요청사항에 적어 주시면 매장에서 도와드립니다.' };
    const front = !!item.wireCoverFront, back = !!item.wireCoverBack;
    const mode = binding === 'perfect' ? 'spread' : binding === 'saddle' ? 'fold' : front && back ? 'both' : back ? 'back' : 'front';
    const size = BOOK_SIZES.find(s => s.value === String(item.innerSections[0]?.paperSize)) || BOOK_SIZES.find(s => s.value === '1');
    // 용지와 단면·양면이 같은 구간은 한 묶음으로 세어야 장수가 정확합니다. (컬러·흑백이 섞인 책)
    const groups = new Map();
    for (const section of item.innerSections) {
        const pages = Math.max(0, Math.floor(Number(section.innerPages) || 0));
        if (!pages) continue;
        const sides = String(section.innerPrintType).endsWith('_simplex') ? 1 : 2, key = `${sides}/${section.innerPaperType}`;
        const group = groups.get(key) || { pages: 0, sides, paper: section.innerPaperType };
        group.pages += pages; groups.set(key, group);
    }
    const sections = [...groups.values()], interleaf = Math.max(0, Math.floor(Number(item.interleafSheets) || 0));
    // 간지를 전체 쪽수에 포함하면 그만큼 내지가 줄어듭니다.
    let deduct = item.includeInterleaf ? interleaf : 0;
    for (const section of sections) { const cut = Math.min(deduct, section.pages); section.pages -= cut; deduct -= cut; }
    return { spec: { mode, size: size.name, landscape: direction.startsWith('landscape'), sections: sections.filter(s => s.pages), interleaf, title: String(item.orderName || '').trim() } };
}

/** 표지를 만든 뒤 크기나 책등이 달라질 사양 변경이 있었는지 비교하는 값 */
export function coverSpecKey(spec) {
    const { mode, size, landscape, sections, interleaf } = spec;
    return JSON.stringify(mode === 'spread' ? { mode, size, landscape, sections, interleaf } : { mode, size, landscape });
}

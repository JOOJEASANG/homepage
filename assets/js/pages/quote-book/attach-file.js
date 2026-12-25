// 도구에서 만든 파일을 견적 첨부 칸에 넣습니다. previous가 있으면 그 파일만 바꿉니다.
export const sameFile = (a, b) => !!a && !!b && a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

export function attachFile(input, file, previous = null) {
    const transfer = new DataTransfer();
    [...input.files].filter(f => !sameFile(f, previous) && !sameFile(f, file)).forEach(f => transfer.items.add(f));
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (![...input.files].some(f => sameFile(f, file))) throw Error('첨부하지 못했습니다.');
}

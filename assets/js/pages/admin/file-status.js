// 접수 목록의 "파일 있음/없음" 표시.
// 고객 파일은 접수 때 붙인 파일(quote.attachments)과 상담 대화로 보낸 파일 두 곳에 있어 둘을 함께 셉니다.
const LIVE_STATUSES = ['접수완료', '작업중', '보류'];

/**
 * @param {number} order 접수 때 붙인 파일 수
 * @param {number|null|undefined} chat 대화로 받은 파일 수 (undefined: 확인 중, null: 확인 실패)
 * @param {boolean} needed 파일이 있어야 작업할 수 있는 접수인지
 */
export function fileStatus(order, chat, needed = true) {
  const total = order + (chat || 0);
  if (total) return { text: `파일 ${total}개`, className: 'is-file', title: [order && `접수할 때 ${order}개`, chat && `대화로 ${chat}개`].filter(Boolean).join(', ') };
  if (chat === undefined) return { text: '파일 확인 중', className: '', title: '' };
  if (chat === null) return { text: '파일 확인 필요', className: '', title: '대화로 받은 파일을 확인하지 못했습니다. 상세창에서 확인해 주세요.' };
  return { text: '파일 없음', className: needed ? 'is-no-file' : '', title: '고객이 보낸 파일이 없습니다.' };
}

/** 진행 중인 주문만 "파일 없음"을 눈에 띄게 합니다. 견적만 요청한 건과 끝난 주문은 흐리게 둡니다. */
export const needsFile = quote => quote?.requestType !== 'estimate' && LIVE_STATUSES.includes(quote?.status);

/**
 * 화면에 보이는 접수의 대화 파일 수를 실시간으로 지켜봅니다.
 * @param {{listen:(id:string,next:(count:number)=>void,fail:(error:unknown)=>void)=>()=>void, onChange:(id:string)=>void, max?:number}} options
 */
export function createChatFileCounts({ listen, onChange, max = 150 }) {
  const watched = new Map();
  const set = (id, entry, count) => { if (watched.get(id) !== entry || entry.count === count) return; entry.count = count; onChange(id); };
  return {
    get: id => watched.get(id)?.count,
    /** 새로 보이는 접수만 추가로 지켜보고, 너무 많아지면 오래전에 본 것부터 멈춥니다. */
    watch(ids) {
      for (const id of ids) {
        const known = watched.get(id);
        if (known && known.count !== null) { watched.delete(id); watched.set(id, known); continue; }
        known?.stop();
        const entry = { count: undefined, stop: () => {} };
        watched.delete(id); watched.set(id, entry);
        try { entry.stop = listen(id, count => set(id, entry, count), () => set(id, entry, null)) || entry.stop; }
        catch { entry.count = null; }
      }
      for (const [id, entry] of watched) {
        if (watched.size <= Math.max(max, ids.length)) break;
        entry.stop(); watched.delete(id);
      }
    },
  };
}

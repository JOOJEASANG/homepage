// The original document stays at its original ID in an admin-only archive.
// A minimal placeholder reserves the ID and keeps existing file-retention jobs
// from treating the attachments as orphaned. Messages and files are untouched.
export function isTrashedQuote(data) {
  return data?.isTrashed === true && data?.status === '관리자휴지통';
}
export async function changeQuoteTrash({db,doc,runTransaction,serverTimestamp,quoteId,actorUid,action}) {
  if (!quoteId || !actorUid || !['trash','restore'].includes(action)) throw new Error('INVALID_TRASH_ACTION');
  return runTransaction(db, async tx => {
    const activeRef = doc(db,'quotes',quoteId);
    const archiveRef = doc(db,'quote_trash',quoteId);
    const active = await tx.get(activeRef);
    const archive = await tx.get(archiveRef);
    if (!active.exists()) throw new Error('QUOTE_NOT_FOUND');
    const data = active.data();
    if (action === 'trash') {
      if (isTrashedQuote(data) || archive.exists()) throw new Error('QUOTE_ALREADY_TRASHED');
      tx.set(archiveRef,data);
      tx.set(activeRef,{
        isTrashed:true,status:'관리자휴지통',
        trashDeletedAt:serverTimestamp(),trashDeletedBy:actorUid,
        trashReceiptNo:String(data.receiptNo || quoteId),
        trashOrderName:String(data.orderName || data.title || '제목 없음'),
        trashCustomerName:String(data.guestName || data.ordererName || data.userName || ''),
        trashOriginalStatus:String(data.status || '접수완료'),
      });
    } else {
      if (!isTrashedQuote(data) || !archive.exists()) throw new Error('QUOTE_NOT_RESTORABLE');
      const original = archive.data();
      if (isTrashedQuote(original)) throw new Error('INVALID_ARCHIVE');
      tx.set(activeRef,original);
      tx.delete(archiveRef);
    }
    return true;
  });
}

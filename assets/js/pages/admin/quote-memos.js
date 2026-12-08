// Admin notes are stored separately because Firestore document reads expose all fields.
export function quoteMemos(quote, privateRecord) {
  const legacy = Array.isArray(quote?.adminMemos) ? quote.adminMemos : [];
  const stored = Array.isArray(privateRecord?.memos) ? privateRecord.memos : [];
  return [...legacy,...stored].filter(m=>m && typeof m.text === 'string');
}
function stamp(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  if (value == null) return 0;
  return new Date(value).getTime() || 0;
}
export const memoVersion = memos => JSON.stringify(memos.map(m=>[m.text,stamp(m.createdAt)]));
export async function mutateQuoteMemo({db,doc,runTransaction,deleteField,serverTimestamp,quoteId,action,text,index,expected}) {
  if (!quoteId || !['add','edit','delete'].includes(action)) throw Error('INVALID_MEMO_ACTION');
  const clean = String(text ?? '').trim();
  if (action !== 'delete' && (!clean || clean.length>2000)) throw Error('INVALID_MEMO_TEXT');
  return runTransaction(db,async tx=>{
    const quoteRef=doc(db,'quotes',quoteId), notesRef=doc(db,'quote_admin_memos',quoteId);
    const quote=await tx.get(quoteRef), notes=await tx.get(notesRef);
    if (!quote.exists() || quote.data().isTrashed === true) throw Error('QUOTE_UNAVAILABLE');
    const data=quote.data(), memos=quoteMemos(data,notes.exists()?notes.data():null);
    if (action==='add') {
      if (memos.length>=100) throw Error('MEMO_LIMIT');
      memos.push({text:clean,createdAt:new Date()});
    } else {
      if (memoVersion(memos)!==expected || !Number.isInteger(index) || index<0 || index>=memos.length) throw Error('MEMO_CHANGED');
      if (action==='delete') memos.splice(index,1);
      else memos[index]={...memos[index],text:clean};
    }
    tx.set(notesRef,{memos,updatedAt:serverTimestamp()});
    // Move old inline notes to the private document in the same transaction.
    if (Object.prototype.hasOwnProperty.call(data,'adminMemos')) tx.update(quoteRef,{adminMemos:deleteField()});
    return memos;
  });
}

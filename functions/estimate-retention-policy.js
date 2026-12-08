const DAY_MS = 86400000;
const RETENTION_DAYS = 30;
function isExpiredEstimate(q, now = Date.now()) {
  if (!q || q.requestType !== 'estimate') return false;
  // Fail closed for inconsistent or historic order markers.
  if (q.estimateStatus === 'converted' || q.convertedToOrderAt || q.orderConversionSource || q.paidAt || q.paymentStatus) return false;
  if (!['접수완료', '접수대기', 'submitted', '보류'].includes(q.status)) return false;
  if (!['requested', 'completed'].includes(q.estimateStatus)) return false;
  if (q.cancelRequestState && q.cancelRequestState !== 'rejected') return false;
  // Only trusted Firestore timestamps; malformed dates require manual review.
  const ts = q.createdAt;
  if (!ts || typeof ts.toMillis !== 'function') return false;
  const ms = ts.toMillis();
  return Number.isFinite(ms) && ms <= now - RETENTION_DAYS * DAY_MS;
}
async function deleteExpiredEstimate(db, ref, now, serverTimestamp) {
  return db.runTransaction(async tx => {
    const latest = await tx.get(ref);
    if (!latest.exists || !isExpiredEstimate(latest.data(), now)) return false;
    const messages = await tx.get(ref.collection('messages').limit(450));
    // Leave unusually large conversations intact rather than partially deleting.
    if (messages.size >= 450) return false;
    for (const message of messages.docs) tx.delete(message.ref);
    tx.set(db.collection('audit_logs').doc(), { type:'estimate-retention-delete', quoteId:ref.id, retentionDays:RETENTION_DAYS, createdAt:serverTimestamp() });
    tx.set(db.collection('estimate_cleanup_queue').doc(ref.id), { createdAt:serverTimestamp() });
    tx.delete(db.collection('quote_admin_memos').doc(ref.id));
    tx.delete(ref);
    return true;
  });
}
module.exports = { isExpiredEstimate, deleteExpiredEstimate, RETENTION_DAYS };

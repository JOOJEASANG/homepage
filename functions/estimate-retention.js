const { getFirestore, FieldValue, FieldPath } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { isExpiredEstimate, deleteExpiredEstimate } = require('./estimate-retention-policy.js');

exports.cleanupExpiredEstimates = onSchedule({
  region: 'asia-northeast3',
  schedule: 'every day 04:40',
  timeZone: 'Asia/Seoul',
  memory: '256MiB',
  timeoutSeconds: 300,
  maxInstances: 1,
  serviceAccount: 'worklist-1e83a@appspot.gserviceaccount.com',
}, async () => {
  const db = getFirestore();
  const now = Date.now();
  let cursor = null;
  let deleted = 0;
  // Single-field query; paginate by document ID so protected estimates cannot starve older ones.
  do {
    let query = db.collection('quotes').where('requestType', '==', 'estimate').orderBy(FieldPath.documentId()).limit(100);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    if (page.empty) break;
    for (const doc of page.docs) {
      if (isExpiredEstimate(doc.data(), now) && await deleteExpiredEstimate(db, doc.ref, now, () => FieldValue.serverTimestamp())) deleted++;
    }
    cursor = page.docs[page.docs.length - 1];
    if (page.size < 100 || Date.now() - now > 180000) break;
  } while (true);
  // Retry failed file cleanup on future runs. Never touch a live quote's files.
  const pending = await db.collection('estimate_cleanup_queue').limit(100).get();
  for (const job of pending.docs) {
    if (Date.now() - now > 250000) break;
    try {
      const live = await db.collection('quotes').doc(job.id).get();
      if (!live.exists) await getStorage().bucket().deleteFiles({ prefix: 'quotes/' + job.id + '/' });
      await job.ref.delete();
    } catch (error) { console.error('Estimate storage cleanup failed', job.id, error); }
  }
  console.log('Expired estimate documents deleted:', deleted);
});

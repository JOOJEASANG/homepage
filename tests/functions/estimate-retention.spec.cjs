const {test} = require('node:test');
const assert = require('node:assert/strict');
const {isExpiredEstimate, deleteExpiredEstimate} = require('../../functions/estimate-retention-policy.js');
const now = Date.UTC(2026,11,3);
const base = {requestType:'estimate',status:'접수완료',estimateStatus:'completed',createdAt:{toMillis:()=>now-30*86400000}};
test('only expired estimate requests are eligible',()=>{
  assert.equal(isExpiredEstimate(base,now),true);
  for(const patch of [{requestType:'order'},{requestType:undefined},{estimateStatus:'converted'},{convertedToOrderAt:{}},{paymentStatus:'paid'},{status:'작업중'},{status:'결제완료'},{cancelRequestState:'requested'},{createdAt:null},{createdAt:{toMillis:()=>now-30*86400000+1}}]) assert.equal(isExpiredEstimate({...base,...patch},now),false);
  assert.equal(isExpiredEstimate({...base,estimateStatus:'requested'},now),true);
});
test('transaction rechecks conversion and deletes eligible estimate atomically',async()=>{
  const writes=[]; let data={...base,requestType:'order'};
  const ref={id:'e1',collection:()=>({limit:()=> 'messages'})};
  const tx={get:async r=>r===ref?{exists:true,data:()=>data}:{size:1,docs:[{ref:'message'}]},delete:r=>writes.push(['delete',r]),set:(r,d)=>writes.push(['set',r,d])};
  const db={runTransaction:fn=>fn(tx),collection:n=>({doc:()=>n})};
  assert.equal(await deleteExpiredEstimate(db,ref,now,()=>0),false);
  assert.equal(writes.length,0);
  data=base;
  assert.equal(await deleteExpiredEstimate(db,ref,now,()=>0),true);
  assert.deepEqual(writes.map(w=>w.slice(0,2)),[['delete','message'],['set','audit_logs'],['set','estimate_cleanup_queue'],['delete','quote_admin_memos'],['delete',ref]]);
});

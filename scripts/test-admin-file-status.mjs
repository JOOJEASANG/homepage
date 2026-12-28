import assert from 'node:assert/strict';
import { fileStatus, needsFile, createChatFileCounts } from '../assets/js/pages/admin/file-status.js';

assert.equal(fileStatus(2, 0).text, '파일 2개');
assert.equal(fileStatus(1, 2).text, '파일 3개');
assert.equal(fileStatus(1, 2).title, '접수할 때 1개, 대화로 2개');
assert.equal(fileStatus(0, 1).className, 'is-file');
assert.equal(fileStatus(2, null).text, '파일 2개');
assert.equal(fileStatus(2, undefined).text, '파일 2개');
// 대화 파일을 확인하기 전이나 확인하지 못했을 때는 "없음"이라고 하지 않습니다.
assert.equal(fileStatus(0, undefined).text, '파일 확인 중');
assert.equal(fileStatus(0, null).text, '파일 확인 필요');
assert.deepEqual([fileStatus(0, 0).text, fileStatus(0, 0).className], ['파일 없음', 'is-no-file']);
assert.deepEqual([fileStatus(0, 0, false).text, fileStatus(0, 0, false).className], ['파일 없음', '']);

assert.equal(needsFile({ status: '접수완료' }), true);
assert.equal(needsFile({ status: '결제완료' }), false);
assert.equal(needsFile({ status: '접수완료', requestType: 'estimate' }), false);

const calls = [], stopped = [], changed = [];
const counts = createChatFileCounts({ max: 2, onChange: id => changed.push(id), listen: (id, next, fail) => { calls.push({ id, next, fail }); return () => stopped.push(id); } });
counts.watch(['a', 'b']); counts.watch(['a', 'b']);
assert.deepEqual(calls.map(c => c.id), ['a', 'b'], '같은 접수를 두 번 지켜보지 않음');
assert.equal(counts.get('a'), undefined);
calls[0].next(1); calls[0].next(1);
assert.equal(counts.get('a'), 1); assert.deepEqual(changed, ['a'], '바뀐 때만 알림');
counts.watch(['a']); counts.watch(['c']);
assert.deepEqual(stopped, ['b'], '가장 오래전에 본 접수부터 멈춤');
calls[1].next(5); assert.equal(counts.get('b'), undefined, '멈춘 접수의 늦은 응답은 무시');
calls[2].fail(new Error('denied')); assert.equal(counts.get('c'), null);
counts.watch(['c']); assert.equal(calls.length, 4, '실패한 접수는 다시 시도'); assert.equal(counts.get('c'), undefined);
counts.watch(['x', 'y', 'z']); assert.equal(calls.length, 7);
assert.deepEqual(stopped, ['b', 'c', 'a', 'c'], '한 화면이 한도보다 커도 보이는 접수는 유지');
console.log('admin file status passed');

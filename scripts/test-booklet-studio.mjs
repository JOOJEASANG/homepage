import assert from 'node:assert/strict';
import {bookletPlan,cutPlan,bookletLayout,pagePlacement,printableSheets,pairText} from '../assets/js/pages/print-studio/booklet-model.js';
const size={A5:[148,210],B5:[182,257],A4:[210,297],B4:[257,364],A3:[297,420]},pages=(name,n=8)=>Array.from({length:n},()=>({w:size[name][0],h:size[name][1]}));
// 요청한 세 가지: 원래 크기 그대로 두 배 용지에
for(const [from,to] of [['A5','A4'],['A4','A3'],['B5','B4']]){
 const l=bookletLayout(pages(from));assert.equal(l.sheet,to);assert.equal(l.scale,1);assert.equal(l.width,size[to][1]);assert.equal(l.height,size[to][0]);assert.equal(l.stack,'h');
 const p=pagePlacement(pages(from)[0],l.cells[1],l);assert.equal(p.w,size[from][0]);assert.equal(p.rotate,0);assert.ok(p.clip.x>=l.cells[1].x&&p.clip.x+p.clip.w<=l.width+.001);
}
assert.equal(pairText(bookletLayout(pages('A5'))),'A5 원고 → A4 용지 (원래 크기)');
// 용지를 직접 고르면 칸에 맞춰 줄이거나 키운다
assert.match(pairText(bookletLayout(pages('A4'),'A4')),/71%로 줄임/);assert.match(pairText(bookletLayout(pages('A5'),'A3')),/141%로 키움/);
// 도련이 있는 원고는 재단 크기만 남긴다
const bleed=bookletLayout([{w:154,h:216}]);assert.equal(bleed.sheet,'A4');assert.equal(bleed.scale,1);assert.equal(bleed.bleed,true);
const cut=pagePlacement({w:154,h:216},bleed.cells[0],bleed);assert.equal(cut.w,154);assert.ok(cut.clip.w<=148.5&&cut.clip.w>=148);assert.equal(cut.clip.h,210);
// 가로 원고는 위아래로 놓고, 방향이 다른 쪽은 돌린다
const wide=bookletLayout([{w:210,h:148},{w:210,h:148},{w:148,h:210}]);assert.equal(wide.stack,'v');assert.deepEqual([wide.width,wide.height],[210,297]);assert.equal(wide.mixed,1);assert.equal(pagePlacement({w:148,h:210},wide.cells[0],wide).rotate,90);
assert.equal(bookletLayout(pages('A3')).sheet,'A3');assert.ok(bookletLayout(pages('A3')).scale<1);
// 같은 쪽 2개씩
assert.deepEqual(cutPlan(3).sheets,[{number:1,front:[1,1],back:[2,2]},{number:2,front:[3,3],back:[null,null]}]);assert.equal(cutPlan(3).blanks,1);
assert.deepEqual(cutPlan(2,1).sheets,[{number:1,front:[1,1],back:null},{number:2,front:[2,2],back:null}]);assert.throws(()=>cutPlan(0));
// 표지를 따로 만들면 표지 용지는 인쇄 파일에서 뺀다
assert.equal(printableSheets(bookletPlan(8,'left','excluded')).length,2);assert.equal(printableSheets(bookletPlan(8)).length,2);
console.log('booklet sizes, scaling, bleed, rotation and cut plans passed');

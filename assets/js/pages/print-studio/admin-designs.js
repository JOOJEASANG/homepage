// 관리자: 고객에게 보여 줄 완성 디자인을 고릅니다. 디자인은 지우지 않고 숨기기만 해서 언제든 되살릴 수 있습니다.
import {GROUPS,DESIGNS,inDesignGroup,matchesDesign} from './cover-designs.js?v=20261230-manage';
import {defaultCover,coverGeometry} from './cover-model.js?v=12';
import {designPreview} from './cover-draw.js?v=1';
import {loadCoverFont} from './cover-fonts.js';
const $=id=>document.getElementById(id),keys=new Set(DESIGNS.map(d=>d.key));
const same=(a,b)=>a.size===b.size&&[...a].every(k=>b.has(k));
/** @param onChange 숨김 상태를 바꿀 때마다 부릅니다. */
export function createDesignManager(onChange){
 let hidden=new Set(),stored=new Set(),group='all',listed=[];
 const state=defaultCover(),view=coverGeometry({...state,bleed:0});
 const mark=(card,design)=>{const off=hidden.has(design.key);card.setAttribute('aria-pressed',String(off));card.querySelector('em').textContent=off?'숨김':'공개';};
 function count(){
  const off=DESIGNS.filter(d=>hidden.has(d.key)).length;$('manage-count').textContent=`공개 ${DESIGNS.length-off}종 · 숨김 ${off}종`;
  $('manage-hide-all').disabled=listed.every(d=>hidden.has(d.key));$('manage-show-all').disabled=listed.every(d=>!hidden.has(d.key));
 }
 function card(design){
  const b=document.createElement('button'),name=document.createElement('span'),badge=document.createElement('em');b.type='button';b.dataset.design=design.key;name.textContent=design.name;
  b.append(designPreview(design,view,'all',state),name,badge);mark(b,design);
  // 누른 디자인은 '공개 중'이나 '숨김'만 보던 중에도 자리에 남아, 잘못 누르면 바로 되돌릴 수 있습니다.
  b.onclick=()=>{if(!hidden.delete(design.key))hidden.add(design.key);mark(b,design);count();onChange();};return b;
 }
 function render(){
  const q=$('manage-search').value.trim().toLocaleLowerCase(),mode=$('manage-view').value;
  listed=DESIGNS.filter(d=>inDesignGroup(d,group)&&matchesDesign(d,q)&&(mode==='all'||hidden.has(d.key)===(mode==='hidden')));
  for(const b of $('manage-groups').children)b.setAttribute('aria-pressed',String(b.dataset.group===group));
  $('manage-list').replaceChildren(...listed.map(card));$('manage-list').scrollTop=0;
  if(!listed.length){const p=document.createElement('p');p.textContent='해당하는 디자인이 없습니다.';$('manage-list').append(p);}
  count();
 }
 function setAll(off){for(const d of listed)hidden[off?'add':'delete'](d.key);for(const b of $('manage-list').querySelectorAll('button'))mark(b,{key:b.dataset.design});count();onChange();}
 $('manage-groups').replaceChildren(...Object.entries({all:'전체',new:'새 디자인',...GROUPS}).filter(([k])=>DESIGNS.some(d=>inDesignGroup(d,k))).map(([k,name])=>{const b=document.createElement('button');b.type='button';b.dataset.group=k;b.textContent=name;b.onclick=()=>{group=k;render();};return b;}));
 $('manage-view').onchange=render;$('manage-search').oninput=render;$('manage-search').onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
 $('manage-hide-all').onclick=()=>setAll(true);$('manage-show-all').onclick=()=>setAll(false);
 return {
  fill(list){hidden=new Set(list.filter(k=>keys.has(k)));stored=new Set(hidden);},
  hidden:()=>[...hidden],
  saved(list){stored=new Set(list);},
  changed:()=>!same(hidden,stored),
  /** 화면이 열린 뒤에 그립니다. 글꼴을 다 읽으면 고객 화면과 같은 글자로 다시 그립니다. */
  show(){render();void Promise.allSettled(['sans','serif'].flatMap(font=>[false,true].map(bold=>loadCoverFont(font,bold)))).then(results=>{if(!results.some(r=>r.status==='fulfilled'))return;for(const b of $('manage-list').querySelectorAll('button'))b.querySelector('svg').replaceWith(designPreview(DESIGNS.find(d=>d.key===b.dataset.design),view,'all',state));});}
 };
}

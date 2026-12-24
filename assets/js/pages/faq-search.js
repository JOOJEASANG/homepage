import { db, collection, query, orderBy, getDocs, limit } from '../firebase.js';

function ready(fn){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fn,{once:true});else fn();}
function text(v){return String(v||'').toLowerCase().replace(/\s+/g,' ').trim();}
function esc(str){return String(str||'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));}

let cachedFaqs=[];
let selectedCategory='전체';

function getEls(){return{input:document.getElementById('faqSearch'),clear:document.getElementById('faqSearchClear'),count:document.getElementById('faqSearchCount'),list:document.getElementById('faq-list'),categories:document.getElementById('faq-category-list')}}
function normalizeCategory(value){return String(value||'').trim()||'기타';}

function ensureCategoryArea(){
  const list=document.getElementById('faq-list');
  if(!list||document.getElementById('faq-category-list'))return;
  const wrap=document.createElement('div');
  wrap.className='support-categories';
  wrap.innerHTML='<div id="faq-category-list"></div>';
  list.parentNode.insertBefore(wrap,list);
}

function getCategories(){
  const seen=new Set();
  cachedFaqs.forEach(item=>seen.add(normalizeCategory(item.category)));
  return Array.from(seen);
}

function renderCategories(){
  ensureCategoryArea();
  const {categories}=getEls();
  if(!categories)return;
  const values=['전체',...getCategories()];
  // 분류가 하나뿐이면 고를 것이 없습니다.
  categories.parentNode.classList.toggle('hidden',values.length<3);
  if(!values.includes(selectedCategory))selectedCategory='전체';
  categories.innerHTML=values.map((category,index)=>{
    const active=category===selectedCategory;
    return `<button type="button" data-faq-category-index="${index}" aria-pressed="${active}">${esc(category)}</button>`;
  }).join('');
  categories.querySelectorAll('[data-faq-category-index]').forEach(btn=>btn.addEventListener('click',()=>{
    selectedCategory=values[Number(btn.dataset.faqCategoryIndex)]||'전체';
    renderCategories();renderFaqList();
  }));
}

function bindAccordion(root){
  root.querySelectorAll('[data-faq-toggle]').forEach(btn=>btn.addEventListener('click',()=>{
    const answer=btn.nextElementSibling;const icon=btn.querySelector('.fa-chevron-down');if(!answer)return;
    btn.setAttribute('aria-expanded',String(!answer.style.maxHeight));
    if(!answer.style.maxHeight){answer.style.maxHeight=answer.scrollHeight+'px';icon?.classList.add('rotate-180');}
    else{answer.style.maxHeight=null;icon?.classList.remove('rotate-180');}
  }));
}

function renderFaqList(){
  const {input,clear,count,list}=getEls();if(!input||!list)return;
  const keyword=text(input.value);
  const rows=cachedFaqs.filter(item=>{const category=normalizeCategory(item.category);const categoryMatch=selectedCategory==='전체'||category===selectedCategory;const keywordMatch=!keyword||text((item.category||'')+' '+(item.keywords||'')+' '+(item.question||'')+' '+(item.answer||'')).includes(keyword);return categoryMatch&&keywordMatch;});
  if(clear)clear.classList.toggle('hidden',!keyword);
  if(count){count.textContent=(keyword&&rows.length)?`${rows.length}개를 찾았습니다.`:'';}
  if(!rows.length){list.innerHTML='<p class="order-empty">'+((keyword||selectedCategory!=='전체')?'조건에 맞는 질문이 없습니다.':'등록된 자주 묻는 질문이 없습니다.')+'</p>';return;}
  list.innerHTML=rows.map((data,index)=>`
    <div class="support-item" data-search="${esc((data.category||'')+' '+(data.keywords||''))}">
      <button type="button" data-faq-toggle aria-expanded="false" aria-controls="faq-answer-${index}">
        <span>${esc(data.question)}</span><i class="fas fa-chevron-down" aria-hidden="true"></i>
      </button>
      <div class="faq-answer" id="faq-answer-${index}"><p>${esc(data.answer)}</p></div>
    </div>`).join('');
  bindAccordion(list);
}

async function loadFaqs(retry=true){
  const {list}=getEls();if(!list)return;
  try{let q=query(collection(db,'faq'),orderBy('order','asc'));try{await getDocs(query(collection(db,'faq'),limit(1)));}catch(e){q=query(collection(db,'faq'),orderBy('createdAt','desc'));}const snap=await getDocs(q);cachedFaqs=[];snap.forEach(d=>{const data=d.data()||{};if(data.isActive===false)return;cachedFaqs.push({id:d.id,...data});});renderCategories();renderFaqList();}catch(e){if(retry){setTimeout(()=>loadFaqs(false),1500);return;}console.warn('[faq] public render failed:',e);list.innerHTML='<p class="order-empty">자주 묻는 질문을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>';}
}

ready(function(){ensureCategoryArea();const {input,clear}=getEls();if(input)input.addEventListener('input',renderFaqList);if(clear)clear.addEventListener('click',function(){input.value='';input.focus();renderFaqList();});loadFaqs();});

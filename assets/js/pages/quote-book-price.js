import { app, auth, db, storage, doc, setDoc, getDoc, onAuthStateChanged, setPersistence, browserLocalPersistence } from "../firebase.js";
import { initHeader } from "../header.js";
import "../session.js";
document.addEventListener("DOMContentLoaded", ()=>initHeader("book"));

await setPersistence(auth, browserLocalPersistence);
let unitPriceConfig = {};
let priceUnlocked = false;
let priceSaving = false;
let priceReady = false;
let priceLoading = false;
function syncPriceLock() {
  const locked = !priceUnlocked || priceSaving || !priceReady;
  document.querySelectorAll('[id^="price-panel-"] input, [id^="price-panel-"] select, [id^="price-panel-"] button').forEach(el => { el.disabled = locked; });
  document.querySelectorAll('.tier-rows-container').forEach(el => window.Sortable?.get(el)?.option('disabled', locked));
  const save = document.getElementById('saveUnitPriceBtn');
  const toggle = document.getElementById('priceLockBtn');
  if (save) save.disabled = locked;
  if (save) save.classList.toggle('hidden', !priceUnlocked);
  if (toggle) {
    toggle.disabled = priceSaving || priceLoading;
    toggle.textContent = !priceReady && !priceLoading ? '단가 다시 불러오기' : priceUnlocked ? '수정 취소' : '단가 수정';
    toggle.classList.toggle('primary', priceReady && !priceUnlocked);
  }
  document.getElementById('page-content')?.classList.toggle('price-locked', !priceUnlocked);
  const status = document.getElementById('priceLockStatus');
  if (status) {
    status.textContent = !priceReady ? (priceLoading ? '단가를 불러오는 중입니다.' : '단가를 불러오지 못해 수정할 수 없습니다.') : priceUnlocked ? '수정한 뒤 저장을 눌러야 견적에 반영됩니다.' : '실수로 바뀌지 않도록 잠겨 있습니다.';
    status.dataset.tone = !priceReady && !priceLoading ? 'error' : 'info';
  }
}

        
        onAuthStateChanged(auth, async (user) => { try { window.__currentFirebaseUser = user; } catch(e) {}
            const pageContent = document.getElementById('page-content');
            if (user) {
                try {
                    const userDocRef = doc(db, "users", user.uid);
                    const userDocSnap = await getDoc(userDocRef);

                    if (userDocSnap.exists() && userDocSnap.data().role === 'admin') {
                        initializeAppPage();
                    } else {
                        renderAccessDenied();
                    }
                } catch(e) {
                    renderAccessDenied();
                }
            } else {
                // 로그인 안되어있으면 창 닫기 혹은 로그인 안내
                 renderAccessDenied("로그인이 필요합니다.");
                 // 팝업인 경우 보통 window.close() 하거나 메인으로 보냄
            }
        });

        function renderAccessDenied(msg = "이 페이지는 관리자만 접근할 수 있습니다.") {
            const pageContent = document.getElementById('page-content');
            pageContent.innerHTML = `
                <div class="set-loading"><h1>접근이 거부되었습니다</h1><p>${msg}</p></div>`;
        }

        function sanitizeHTML(str) {
            if (!str) return '';
            const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
            return str.replace(/[&<>"']/g, (m) => map[m]);
        }
        
        function showToast(message, type = 'info') {
            const toastContainer = document.getElementById('toast-container');
            const toast = document.createElement('div');
            toast.className = 'set-toast ' + type;
            toast.textContent = message;
            
            toastContainer.appendChild(toast);
            setTimeout(() => toast.remove(), 3500);
        }

        // Firestore settings/imagePreviews._meta.items 에서 용지 종류가 늘어나면
        // 단가관리/견적서에서 동일하게 반영되도록 meta 라벨을 우선 사용합니다.
        let baseInnerPapers = [
            { value: 'mimoon80', text: '미색모조 80g' }, { value: 'mimoon100', text: '미색모조 100g' },
            { value: 'baek80', text: '백색모조 80g' }, { value: 'baek100', text: '백색모조 100g' },
        ];
        let premiumInnerPapers = [
            { value: 'snow120', text: '스노우지 120g' }, { value: 'snow150', text: '스노우지 150g' },
        ];
        let coverPapers = [
            { v:'snow200', t:'스노우지 (200g)' },
            { v:'snow250', t:'스노우지 (250g)' },
            { v:'arte190', t:'고급지아르떼 (190g)' }
        ];

        const inferInnerGroup = (key) => {
            const premiumKeys = new Set(['snow120','snow150']);
            return premiumKeys.has(key) ? 'premium' : 'general';
        };

        async function loadPaperMeta() {
            try {
                const snap = await getDoc(doc(db, 'settings', 'imagePreviews'));
                const data = snap.exists() ? (snap.data() || {}) : {};
                const items = data?._meta?.items || {};
                const cover = Array.isArray(items.coverPaper) ? items.coverPaper : [];
                const inner = Array.isArray(items.innerPaper) ? items.innerPaper : [];

                if (cover.length) {
                    const uniq = new Set();
                    const list = [];
                    cover.forEach(it => {
                        if (!it || !it.key) return;
                        if (it.key === 'none') return; // 단가 cover는 none 제외
                        if (uniq.has(it.key)) return;
                        uniq.add(it.key);
                        list.push({ v: it.key, t: it.text || it.label || it.key });
                    });
                    if (list.length) coverPapers = list;
                }

                if (inner.length) {
                    const g = [];
                    const p = [];
                    const seen = new Set();
                    inner.forEach(it => {
                        if (!it || !it.key) return;
                        if (seen.has(it.key)) return;
                        seen.add(it.key);
                        const label = it.text || it.label || it.key;
                        const group = (it.group || inferInnerGroup(it.key));
                        const row = { value: it.key, text: label };
                        (group === 'premium' ? p : g).push(row);
                    });
                    if (g.length) baseInnerPapers = g;
                    if (p.length) premiumInnerPapers = p;
                }
            } catch (e) {
                console.warn('용지 메타 로딩 실패(기본값 사용):', e);
            }
        }

        const getDefaultPriceConfig = () => {
             const priceTierTemplate = (isColor = false) => isColor ? 
                [{ threshold: 1, price: 200 }, { threshold: 501, price: 150 }] :
                [{ threshold: 1, price: 50 }, { threshold: 1001, price: 30 }];

            return {
                cover: {
                    "snow200_color_simplex": [{ threshold: 1, price: 1500 }], "snow200_color_duplex": [{ threshold: 1, price: 2000 }],
                    "snow250_color_simplex": [{ threshold: 1, price: 1800 }], "snow250_color_duplex": [{ threshold: 1, price: 2500 }],
                    "arte190_color_simplex": [{ threshold: 1, price: 2000 }], "arte190_color_duplex": [{ threshold: 1, price: 2800 }],
                },
                inner: {
                    base_general: {
                        "bw_simplex": priceTierTemplate(), "bw_duplex": priceTierTemplate(),
                        "color_simplex": priceTierTemplate(true), "color_duplex": priceTierTemplate(true),
                    },
                    base_premium: {
                        "bw_simplex": priceTierTemplate(), "bw_duplex": priceTierTemplate(),
                        "color_simplex": priceTierTemplate(true), "color_duplex": priceTierTemplate(true),
                    },
                    upcharges: {
                        'mimoon100': 10, 'baek80': 0, 'baek100': 10, 'snow150': 10, 
                        'snow200': 20, 'snow250': 30, 'arte190': 30
                    }
                },
                interleaf: {
                    "sky": [{ threshold: 1, price: 80 }], "green": [{ threshold: 1, price: 80 }],
                    "pink": [{ threshold: 1, price: 80 }], "yellow": [{ threshold: 1, price: 80 }],
                },
                binding: {
                    "perfect": [{ pageOperator: 'gte', pageThreshold: 1, qtyOperator: 'gte', qtyThreshold: 1, price: 2000 }],
                    "wire": [{ pageOperator: 'gte', pageThreshold: 1, qtyOperator: 'gte', qtyThreshold: 1, price: 2500 }],
                    "saddle": [{ pageOperator: 'gte', pageThreshold: 1, qtyOperator: 'gte', qtyThreshold: 1, price: 1000 }],
                },
                etc: { coverDesign: 100000, coverOshi: 100 }
            };
        };

        const isObject = (item) => item && typeof item === 'object' && !Array.isArray(item);
        
        function mergeDeep(target, ...sources) {
            if (!sources.length) return target;
            const source = sources.shift();
            if (isObject(target) && isObject(source)) {
                for (const key in source) {
                    if (isObject(source[key])) {
                        if (!target[key]) Object.assign(target, { [key]: {} });
                        mergeDeep(target[key], source[key]);
                    } else {
                        Object.assign(target, { [key]: source[key] });
                    }
                }
            }
            return mergeDeep(target, ...sources);
        }

        const coverSurchargePapers = ['snow250', 'arte190'];
        const coverPrintKeys = ['color_simplex', 'color_duplex'];
        function coverTierPrice(tiers, quantity) {
            return [...(tiers || [])].sort((a,b) => b.threshold-a.threshold).find(t => t.threshold <= quantity)?.price ?? 0;
        }
        function combineCoverTiers(base, extra, subtract = false) {
            const thresholds = [...new Set([1, ...base.map(t=>t.threshold), ...extra.map(t=>t.threshold)])].sort((a,b)=>b-a);
            return thresholds.map(threshold => ({
                threshold,
                price: subtract ? Math.max(0, coverTierPrice(extra, threshold)-coverTierPrice(base, threshold)) :
                    coverTierPrice(base, threshold)+coverTierPrice(extra, threshold)
            }));
        }
        function getCoverPaperSurcharge(config, paper) {
            const saved = config.coverPaperSurcharges?.[paper];
            if (Number.isSafeInteger(saved) && saved >= 0) return saved;
            const key = paper + '_color_simplex';
            const old = config.coverUpcharges?.[key] || combineCoverTiers(config.cover.snow200_color_simplex || [], config.cover[key] || [], true);
            return Math.max(0, coverTierPrice(old, 1));
        }

        async function loadUnitPriceConfig() {
            if (priceLoading) return;
            const defaultConfig = getDefaultPriceConfig();
            priceReady = false;
            priceLoading = true;
            syncPriceLock();
            try {
                // 용지 메타(표지/내지 종류) 먼저 로딩
                await loadPaperMeta();
                const docRef = doc(db, "settings", "unitPriceConfig");
                const docSnap = await getDoc(docRef);

                if (docSnap.exists() && docSnap.data().book) {
                    unitPriceConfig = mergeDeep({}, defaultConfig, docSnap.data().book);
                } else {
                    unitPriceConfig = defaultConfig;
                }
                priceReady = true;
            } catch (e) {
                // 기본값을 보여주면 실제 단가 위에 그대로 저장될 수 있으므로 편집을 막습니다.
                console.error("Error loading unit price config:", e);
                showToast('단가를 불러오지 못했습니다. 단가 다시 불러오기를 눌러 주세요.', 'error');
            } finally {
                priceLoading = false;
            }

            if (priceReady) populatePriceEditor();
            else syncPriceLock();
        }
        
        async function saveUnitPriceConfig() {
            if (!priceUnlocked || priceSaving || !priceReady) return;
            const btn = document.getElementById('saveUnitPriceBtn');
            btn.disabled = true;
            btn.textContent = '저장 중…';

            document.querySelectorAll('#page-content .set-input').forEach(input => input.classList.remove('border-red-500'));
            
            const newConfig = JSON.parse(JSON.stringify(unitPriceConfig));
            let isValid = true;

            const processCardTiers = (card) => {
                const tiers = [];
                const rows = card.querySelectorAll('.tier-row');
                const thresholdSet = new Set();
                
                rows.forEach(row => {
                    if (!isValid) return;
                    const type = card.dataset.type;
                    
                    if (type === 'binding') {
                        const pageOperator = row.querySelector('.page-operator-toggle-btn').dataset.value;
                        const qtyOperator = row.querySelector('.qty-operator-toggle-btn').dataset.value;
                        const qtyInput = row.querySelector('.qty-threshold-input');
                        const pageInput = row.querySelector('.page-threshold-input');
                        const priceInput = row.querySelector('.price-input');
                        const qtyThreshold = parseInt(qtyInput.value, 10);
                        const pageThreshold = parseInt(pageInput.value, 10);
                        const price = parseInt(priceInput.value, 10);

                        const uniqueKey = `${pageOperator}-${pageThreshold}-${qtyOperator}-${qtyThreshold}`;
                        if (thresholdSet.has(uniqueKey)) {
                            isValid = false;
                            pageInput.classList.add('border-red-500');
                            qtyInput.classList.add('border-red-500');
                        } else {
                            thresholdSet.add(uniqueKey);
                        }

                        [qtyInput, pageInput, priceInput].forEach(input => { if (input.value.trim() === '') input.classList.add('border-red-500'); });
                        if (isNaN(qtyThreshold) || isNaN(pageThreshold) || isNaN(price) || qtyThreshold < 1 || pageThreshold < 1 || price < 0) {
                            isValid = false;
                        } else {
                            tiers.push({ pageOperator, pageThreshold, qtyOperator, qtyThreshold, price });
                        }
                    } else {
                        const thresholdInput = row.querySelector('.threshold-input');
                        const priceInput = row.querySelector('.price-input');
                        const threshold = parseInt(thresholdInput.value, 10);
                        const price = parseInt(priceInput.value, 10);

                        if (thresholdSet.has(threshold)) {
                            isValid = false;
                            thresholdInput.classList.add('border-red-500');
                        } else {
                            thresholdSet.add(threshold);
                        }

                        [thresholdInput, priceInput].forEach(input => { if (input.value.trim() === '') input.classList.add('border-red-500'); });
                        if (isNaN(threshold) || isNaN(price) || threshold < 1 || price < 0) {
                            isValid = false;
                        } else {
                            tiers.push({ threshold, price });
                        }
                    }
                });
                return tiers.sort((a, b) => (b.threshold || b.pageThreshold || 0) - (a.threshold || a.pageThreshold || 0));
            };

	            document.querySelectorAll('.price-section-card').forEach(card => {
                if (!isValid) return;
                const key = card.dataset.key;
                const type = card.dataset.type;
                const tiers = processCardTiers(card);

                if (type === 'inner') {
                    const [baseKey, printKey] = [key.split('_').slice(0, 2).join('_'), key.split('_').slice(2).join('_')];
                    if (newConfig.inner[baseKey] && newConfig.inner[baseKey].hasOwnProperty(printKey)) newConfig.inner[baseKey][printKey] = tiers;
	                } else if (newConfig[type]) {
	                    // 신규(자동생성) 항목도 저장되도록: 존재 여부와 무관하게 upsert
	                    newConfig[type][key] = tiers;
                }
            });

            document.querySelectorAll('.inner-upcharge-input').forEach(input => {
                const price = parseInt(input.value, 10);
                if (isNaN(price) || price < 0) {
                    isValid = false;
                    input.classList.add('border-red-500');
                } else {
                    newConfig.inner.upcharges[input.dataset.paper] = price;
                }
            });

            const coverDesignInput = document.getElementById('etc-price-coverDesign');
            const coverOshiInput = document.getElementById('etc-price-coverOshi');
            const coverDesignPrice = parseInt(coverDesignInput.value, 10);
            const coverOshiPrice = parseInt(coverOshiInput.value, 10);
            if (isNaN(coverDesignPrice) || coverDesignPrice < 0) {
                isValid = false;
                coverDesignInput.classList.add('border-red-500');
            }
            if (isNaN(coverOshiPrice) || coverOshiPrice < 0) {
                isValid = false;
                coverOshiInput.classList.add('border-red-500');
            }
            
            newConfig.coverPaperSurcharges = { ...newConfig.coverPaperSurcharges };
            document.querySelectorAll('.cover-upcharge-input').forEach(input => {
                const price = Number(input.value);
                if (input.value.trim() === '' || !Number.isSafeInteger(price) || price < 0) {
                    isValid = false;
                    input.classList.add('border-red-500');
                } else {
                    newConfig.coverPaperSurcharges[input.dataset.paper] = price;
                }
            });
            if (!isValid) { 
                showToast('빈칸이거나 겹치는 구간이 있습니다. 빨간 칸을 확인해 주세요.', 'error');
                const wrongInput = document.querySelector('.set-input.border-red-500');
                const wrongPanel = wrongInput?.closest('[id^="price-panel-"]');
                if (wrongPanel) { document.getElementById(wrongPanel.id.replace('panel', 'tab'))?.click(); wrongInput.focus(); }
                btn.disabled = false;
                btn.textContent = '저장';
                return; 
            }
            
            newConfig.coverUpcharges = { ...newConfig.coverUpcharges };
            for (const paper of coverSurchargePapers) {
                for (const print of coverPrintKeys) {
                    const key = paper + '_' + print;
                    const extra = [{ threshold: 1, price: newConfig.coverPaperSurcharges[paper] }];
                    newConfig.coverUpcharges[key] = extra;
                    newConfig.cover[key] = combineCoverTiers(newConfig.cover['snow200_'+print] || [], extra);
                }
            }
            newConfig.etc.coverDesign = coverDesignPrice;
            newConfig.etc.coverOshi = coverOshiPrice;
            
            priceSaving = true;
            syncPriceLock();
            try {
                await setDoc(doc(db, "settings", "unitPriceConfig"), { book: newConfig }, { merge: true });
                unitPriceConfig = newConfig;
                priceUnlocked = false;
                showToast('저장했습니다. 새 견적부터 적용됩니다.', 'success');
            } catch (e) {
                console.error("Error saving unit price config: ", e);
                showToast('저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'error');
            } finally {
                priceSaving = false;
                syncPriceLock();
                btn.textContent = '저장';
            }
        }

        // 구간 한 줄: 저장 로직이 읽는 클래스(.threshold-input, .price-input 등)는 그대로 둔다
        const handleHTML = '<span class="drag-handle" title="끌어서 순서 바꾸기"><i class="fas fa-grip-vertical"></i></span>';
        const removeHTML = '<button type="button" class="tier-remove remove-tier-btn" aria-label="이 구간 삭제"><i class="fas fa-times"></i></button>';
        const operatorLabel = (value) => value === 'lte' ? '이하' : '이상';
        const rangeHTML = (kind, label, value, operator) => `<div class="tier-range" data-label="${label}">
                <input type="number" class="set-input set-num ${kind}-threshold-input" value="${value}" min="1" aria-label="${label}">
                <button type="button" class="operator-toggle-btn ${kind}-operator-toggle-btn" data-value="${operator}" title="눌러서 이상·이하 바꾸기">${operatorLabel(operator)}</button>
            </div>`;
        const priceHTML = (price) => `<div class="tier-price" data-label="단가"><input type="number" class="set-input set-num price-input" value="${price}" min="0" aria-label="단가(원)"></div>`;
        const tierInnerHTML = (type, tier) => type === 'binding'
            ? handleHTML + rangeHTML('page', '페이지', tier.pageThreshold || 1, tier.pageOperator || 'gte') + rangeHTML('qty', '수량', tier.qtyThreshold || 1, tier.qtyOperator || 'gte') + priceHTML(tier.price) + removeHTML
            : handleHTML + `<div><input type="number" class="set-input set-num threshold-input" value="${tier.threshold || 1}" min="1" aria-label="구간 시작"></div>` + priceHTML(tier.price) + removeHTML;

        function createPriceCardHTML(title, key, tiers, type) {
            const validTiers = Array.isArray(tiers) && tiers.length > 0 ? tiers : [{ threshold: 1, price: 0 }];
            const sortedTiers = validTiers.sort((a, b) => (b.threshold || b.pageThreshold || 0) - (a.threshold || a.pageThreshold || 0));
            const heads = type === 'binding' ? ['페이지', '수량(부)', '단가(원)']
                : [type === 'cover' ? '수량(부) 이상' : type === 'interleaf' ? '총 매수 이상' : '페이지 이상', '단가(원)'];
            return `<div class="price-section-card ${type === 'binding' ? 'tier-binding' : ''}" data-key="${key}" data-type="${type}">
                        <h3>${title}</h3>
                        <div class="tier-head"><span></span>${heads.map(head => `<span>${head}</span>`).join('')}<span></span></div>
                        <div class="tier-rows-container">${sortedTiers.map(tier => `<div class="tier-row">${tierInnerHTML(type, tier)}</div>`).join('')}</div>
                        <button type="button" class="set-btn small add-tier-btn"><i class="fas fa-plus"></i>구간 추가</button>
                    </div>`;
        }

        function populatePriceEditor() {
            const coverSectionsEl = document.getElementById('cover-price-sections');
            const innerContentEl = document.getElementById('inner-price-content');
            const interleafSectionsEl = document.getElementById('interleaf-price-sections');
            const bindingSectionsEl = document.getElementById('binding-price-sections');
            const etcSectionsEl = document.getElementById('etc-price-sections');
            
            [coverSectionsEl, innerContentEl, interleafSectionsEl, bindingSectionsEl, etcSectionsEl].forEach(el => el.innerHTML = '');

            const surchargeHTML = (label, inputClass, paper, value) => `<label class="set-pair"><span>${label}</span>
                                    <span class="set-unit"><input type="number" class="set-input set-num ${inputClass}" data-paper="${paper}" value="${value}" min="0" step="1"><em>원</em></span></label>`;
            const surchargeCardHTML = (title, rows) => `<div class="set-box"><h3>${title}</h3><div class="set-grid set-grid-2">${rows}</div></div>`;
            const createUpchargeHTML = (papers, upchargeData, title) => surchargeCardHTML(title, papers
                .filter(paper => paper.value !== 'mimoon80' && paper.value !== 'snow120') // 80g 미색모조, 120g 스노우는 기준 용지
                .map(paper => surchargeHTML(sanitizeHTML(paper.text), 'inner-upcharge-input', sanitizeHTML(paper.value), upchargeData[paper.value] || 0)).join(''));

	            const coverPrints = [{v:'color_simplex',t:'컬러 단면'},{v:'color_duplex',t:'컬러 양면'}];
            if (!unitPriceConfig.cover) unitPriceConfig.cover = {};
            coverPrints.forEach(i => {
                const key = 'snow200_' + i.v;
                if (!Array.isArray(unitPriceConfig.cover[key])) unitPriceConfig.cover[key] = [{threshold:1,price:0}];
                coverSectionsEl.innerHTML += createPriceCardHTML('스노우지 200g · ' + i.t, key, unitPriceConfig.cover[key], 'cover');
            });
            document.getElementById('cover-surcharge-section').innerHTML = surchargeCardHTML('다른 용지를 고르면 더하는 금액 (표지 1장당)',
                coverSurchargePapers.map(paper => surchargeHTML(paper === 'snow250' ? '스노우지 250g' : '고급지 아르떼 190g', 'cover-upcharge-input', paper, getCoverPaperSurcharge(unitPriceConfig, paper))).join(''))
                + (coverSurchargePapers.every(paper => Number.isSafeInteger(unitPriceConfig.coverPaperSurcharges?.[paper])) ? '' : '<p class="set-desc">아직 저장한 추가 금액이 없어, 예전 구간별 단가의 단면 1부 기준 차액을 보여 줍니다.</p>');

            let innerHTML = '';
            const printTypes = { "bw_simplex": "흑백 단면", "bw_duplex": "흑백 양면", "color_simplex": "컬러 단면", "color_duplex": "컬러 양면" };
            const innerGroupHTML = (title, group, papers, surchargeTitle) => `<h2 class="set-section">${title}</h2>
                <div class="set-grid set-grid-2">${Object.entries(printTypes).map(([printKey, printTitle]) =>
                    createPriceCardHTML(printTitle, `${group}_${printKey}`, unitPriceConfig.inner[group][printKey], 'inner')).join('')}</div>
                <div class="set-surcharge">${createUpchargeHTML(papers, unitPriceConfig.inner.upcharges, surchargeTitle)}</div>`;
            innerHTML += innerGroupHTML('일반 용지 (미색모조 80g 기준)', 'base_general', baseInnerPapers, '다른 일반 용지를 고르면 더하는 금액 (1면당)');
            innerHTML += innerGroupHTML('고급 용지 (스노우지 120g 기준)', 'base_premium', premiumInnerPapers, '다른 고급 용지를 고르면 더하는 금액 (1면당)');
            innerContentEl.innerHTML = innerHTML;

            Object.entries({ "sky": "하늘색", "green": "연두색", "pink": "분홍색", "yellow": "노란색" }).forEach(([key, title]) => {
                interleafSectionsEl.innerHTML += createPriceCardHTML(title, key, unitPriceConfig.interleaf[key], 'interleaf');
            });

            Object.entries({ "perfect": "무선 제본", "wire": "와이어 제본", "saddle": "중철 제본" }).forEach(([key, title]) => {
                bindingSectionsEl.innerHTML += createPriceCardHTML(title, key, unitPriceConfig.binding[key], 'binding');
            });
            
            const etcHTML = (id, title, desc, value) => `<div class="set-box"><label for="${id}"><h3>${title}</h3></label>
                    <span class="set-unit"><input type="number" id="${id}" class="set-input set-num" value="${value}" min="0"><em>원</em></span>
                    <p class="set-desc">${desc}</p></div>`;
            etcSectionsEl.innerHTML = etcHTML('etc-price-coverDesign', '표지 디자인', '주문 1건당 한 번 더합니다.', unitPriceConfig.etc.coverDesign || 0)
                + etcHTML('etc-price-coverOshi', '표지 오시', '1부당 더합니다.', unitPriceConfig.etc.coverOshi || 0);

            document.querySelectorAll('.tier-rows-container').forEach(el => {
                window.Sortable?.get(el)?.destroy();
                new Sortable(el, { animation: 150, handle: '.drag-handle', ghostClass: 'sortable-ghost', disabled: !priceUnlocked || priceSaving });
            });
            syncPriceLock();
        }
        
        function setupEventListeners() {
            const pageContent = document.getElementById('page-content');
            if (pageContent.dataset.bound === '1') return; // 다시 로그인해도 한 번만 연결
            pageContent.dataset.bound = '1';
            pageContent.addEventListener('click', e => {
                const tabButton = e.target.closest('.tab-btn');
                if (tabButton) {
                    pageContent.querySelectorAll('.tab-btn').forEach(tab => tab.classList.remove('active'));
                    tabButton.classList.add('active');
                    const panelId = tabButton.id.replace('tab', 'panel');
                    pageContent.querySelectorAll('[id^="price-panel-"]').forEach(p => p.classList.add('hidden'));
                    document.getElementById(panelId)?.classList.remove('hidden');
                }

                if (e.target.closest('#priceLockBtn')) {
                    if (priceSaving || priceLoading) return;
                    if (!priceReady) { loadUnitPriceConfig(); return; }
                    if (priceUnlocked) {
                        if (!confirm('저장하지 않은 변경사항을 취소하고 잠글까요?')) return;
                        priceUnlocked = false;
                        populatePriceEditor();
                    } else { priceUnlocked = true; syncPriceLock(); }
                    return;
                }
                if ((!priceUnlocked || priceSaving) && e.target.closest('.operator-toggle-btn, .add-tier-btn, .remove-tier-btn, #saveUnitPriceBtn')) return;
                const toggleBtn = e.target.closest('.operator-toggle-btn');
                if (toggleBtn) {
                    const currentValue = toggleBtn.dataset.value;
                    const newValue = currentValue === 'gte' ? 'lte' : 'gte';
                    toggleBtn.dataset.value = newValue;
                    toggleBtn.textContent = operatorLabel(newValue);
                }
                
                if (e.target.closest('.add-tier-btn')) {
                    const card = e.target.closest('.price-section-card');
                    const container = card.querySelector('.tier-rows-container');
                    const newRow = document.createElement('div');
                    newRow.className = 'tier-row';
                    newRow.innerHTML = tierInnerHTML(card.dataset.type, { price: 0 });
                    container.appendChild(newRow);
                    newRow.querySelector('input').select();
                }
                
                if (e.target.closest('.remove-tier-btn')) {
                    e.target.closest('.tier-row').remove();
                }

                if(e.target.closest('#saveUnitPriceBtn')) {
                    saveUnitPriceConfig();
                }

                if(e.target.closest('#close-btn')) {
                    window.close();
                }
            });
        }
        async function initializeAppPage() {
            const tabs = [['cover', '표지'], ['inner', '내지'], ['interleaf', '간지'], ['binding', '제본'], ['etc', '기타']];
            const guide = (text) => `<p class="set-guide">${text}</p>`;
            document.getElementById('page-content').innerHTML = `
                <header class="set-head">
                    <div><h1>책자/제본 단가</h1><p>책자·제본 자동 견적에 쓰는 단가입니다.</p></div>
                    <div class="set-links"><a href="admin.html" class="set-btn">관리자 화면으로</a></div>
                </header>
                <main class="set-main">
                    <div class="set-tabs" aria-label="단가 종류">${tabs.map(([id, name], index) => `<button type="button" id="price-tab-${id}" class="tab-btn ${index ? '' : 'active'}">${name}</button>`).join('')}</div>
                    <div id="price-panel-cover">
                        ${guide('주문 수량(부)에 따라 <b>표지 1부 단가</b>를 정합니다.')}
                        <div id="cover-price-sections" class="set-grid set-grid-2"></div>
                        <div id="cover-surcharge-section" class="set-surcharge"></div>
                    </div>
                    <div id="price-panel-inner" class="hidden">
                        ${guide('<b>A4 한 면(1쪽)을 인쇄하는 단가</b>입니다. 양면은 앞뒤를 각각 1면으로, 중철은 용지 1장 양면을 2면으로 셉니다.<br>다른 크기는 A4 단가에 A5 70%, B5 흑백 90%·컬러 100%, B4 180%, A3 200%를 곱하고, 표지와 제본비는 따로 더합니다.')}
                        <div id="inner-price-content"></div>
                    </div>
                    <div id="price-panel-interleaf" class="hidden">
                        ${guide('총 간지 매수(간지 수 × 부수)에 따라 <b>1장 단가</b>를 정합니다.')}
                        <div id="interleaf-price-sections" class="set-grid set-grid-2"></div>
                    </div>
                    <div id="price-panel-binding" class="hidden">
                        ${guide('페이지 수와 주문 수량에 따라 <b>1부 제본 단가</b>를 정합니다. ‘이상’을 누르면 ‘이하’로 바뀝니다.')}
                        <div id="binding-price-sections" class="set-grid set-grid-2"></div>
                    </div>
                    <div id="price-panel-etc" class="hidden">
                        ${guide('고객이 고르면 더해지는 옵션입니다.')}
                        <div id="etc-price-sections" class="set-grid set-grid-2"></div>
                    </div>
                    <div class="set-savebar">
                        <p id="priceLockStatus" class="set-status" role="status"></p>
                        <button type="button" id="priceLockBtn" disabled class="set-btn">단가 수정</button>
                        <button type="button" id="saveUnitPriceBtn" disabled class="set-btn primary hidden">저장</button>
                    </div>
                </main>`;

            try {
                priceUnlocked = false;
                await loadUnitPriceConfig();
                setupEventListeners();
            } catch (error) {
                console.error("Initialization failed:", error);
                showToast("페이지 초기화에 실패했습니다. 데이터베이스 연결을 확인해주세요.", "error");
            }
        }

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modulePath = path.join(root, 'assets/js/pages/quote-book/calculator-utils.js');
const utils = await import(pathToFileURL(modulePath).href);

assert.equal(utils.positiveNumber(0.9, 1), 0.9, '정상 양수는 그대로 유지');
assert.equal(utils.positiveNumber(0, 1), 1, '0은 fallback 사용');
assert.equal(utils.positiveNumber(Number.NaN, 1), 1, 'NaN은 fallback 사용');

// 일반 단가표: 높은 threshold부터 기존 정책대로 선택
const priceTiers = [
  { threshold: 1, price: 100 },
  { threshold: 50, price: 80 },
  { threshold: 100, price: 70 },
];
assert.equal(utils.findPriceTier(priceTiers, 120), 70, '100 이상 단가 선택');
assert.equal(utils.findPriceTier(priceTiers, 75), 80, '50 이상 단가 선택');
assert.equal(utils.findPriceTier(priceTiers, 10), 100, '1 이상 단가 선택');
assert.equal(utils.findPriceTier([], 100), 0, '빈 단가표는 0');
assert.deepEqual(
  priceTiers,
  [
    { threshold: 1, price: 100 },
    { threshold: 50, price: 80 },
    { threshold: 100, price: 70 },
  ],
  '단가 조회 과정에서 관리자 단가표 원본 순서를 변경하지 않아야 함'
);

// 제본 단가표: pageThreshold 오름차순 + 동일 페이지 구간에서 qtyThreshold 내림차순
const bindingTiers = [
  { pageThreshold: 40, pageOperator: 'lte', qtyThreshold: 1, qtyOperator: 'gte', price: 500 },
  { pageThreshold: 40, pageOperator: 'lte', qtyThreshold: 100, qtyOperator: 'gte', price: 300 },
  { pageThreshold: 100, pageOperator: 'lte', qtyThreshold: 1, qtyOperator: 'gte', price: 700 },
];
assert.equal(utils.findBindingPriceTier(bindingTiers, 150, 30), 300, '40p 이하 100부 이상 구간');
assert.equal(utils.findBindingPriceTier(bindingTiers, 10, 30), 500, '40p 이하 기본 수량 구간');
assert.equal(utils.findBindingPriceTier(bindingTiers, 10, 80), 700, '100p 이하 구간');
assert.equal(utils.findBindingPriceTier([], 10, 80), 0, '빈 제본 단가표는 0');

// "이상" 구간이 겹치면 가장 가까운 기준을, "이하" 구간이 겹치면 가장 작은 기준을 씁니다.
const overlappingTiers = [
  { pageThreshold: 1, pageOperator: 'gte', qtyThreshold: 1, qtyOperator: 'gte', price: 2000 },
  { pageThreshold: 100, pageOperator: 'gte', qtyThreshold: 1, qtyOperator: 'gte', price: 3000 },
  { pageThreshold: 200, pageOperator: 'gte', qtyThreshold: 1, qtyOperator: 'gte', price: 4000 },
];
assert.equal(utils.findBindingPriceTier(overlappingTiers, 10, 50), 2000, '1p 이상 구간');
assert.equal(utils.findBindingPriceTier(overlappingTiers, 10, 100), 3000, '100p부터 100p 이상 구간');
assert.equal(utils.findBindingPriceTier([...overlappingTiers].reverse(), 10, 250), 4000, '저장 순서와 무관하게 200p 이상 구간');
const quantityLimitTiers = [
  { pageThreshold: 1, pageOperator: 'gte', qtyThreshold: 100, qtyOperator: 'lte', price: 1500 },
  { pageThreshold: 1, pageOperator: 'gte', qtyThreshold: 10, qtyOperator: 'lte', price: 3000 },
];
assert.equal(utils.findBindingPriceTier(quantityLimitTiers, 5, 50), 3000, '5부는 10부 이하 구간');
assert.equal(utils.findBindingPriceTier(quantityLimitTiers, 50, 50), 1500, '50부는 100부 이하 구간');
assert.equal(utils.matchBindingPriceTier(quantityLimitTiers, 500, 50), null, '맞는 구간이 없으면 0원이 아니라 없음으로 구분');
assert.equal(utils.matchBindingPriceTier(overlappingTiers, 10, 50).price, 2000, '맞는 구간을 그대로 돌려줌');
assert.equal(utils.findPriceTier([{ threshold: 100, price: 70 }, { threshold: 10, price: 90 }], 3), 90, '최소 구간보다 적으면 가장 작은 구간 단가');

assert.equal(
  utils.getBindingPageCount({ totalInnerPagesSpecified: 80, interleafSheets: 4, includeInterleafInTotal: true }),
  80,
  '간지 포함이면 제본 페이지에 중복 합산하지 않음'
);
assert.equal(
  utils.getBindingPageCount({ totalInnerPagesSpecified: 80, interleafSheets: 4, includeInterleafInTotal: false }),
  84,
  '추가 간지는 제본 페이지에 합산'
);

assert.equal(utils.getInnerSheetsPerCopy(7, 'bw_simplex'), 7, '단면 7p는 7장');
assert.equal(utils.getInnerSheetsPerCopy(7, 'color_duplex'), 4, '양면 7p는 4장');
assert.equal(utils.getInnerSheetsPerCopy(8, 'bw_duplex'), 4, '양면 8p는 4장');
assert.equal(utils.getInnerSheetsPerCopy(0, 'bw_duplex'), 0, '0p는 0장');
assert.equal(
  utils.getInnerSheetsPerCopy(3, 'bw_duplex') + utils.getInnerSheetsPerCopy(3, 'color_duplex'),
  4,
  '서로 다른 내지 구간의 남는 면을 합쳐 한 장으로 계산하지 않음'
);

// A5 16페이지 컬러양면: 중철 4장(양면 8인쇄면), 일반/와이어/무선 8장(16인쇄면).
assert.equal(utils.getBookSizeMultiplier('a5'), 0.70, 'A5 문자열을 직접 70%로 해석');
assert.equal(utils.getBookSizeMultiplier('A5'), 0.70, 'A5 대소문자 무관');
assert.equal(utils.getBookSizeMultiplier('0.9'), 0.9, 'B5 기존 배율');
assert.equal(utils.getBookSizeMultiplier('1'), 1, 'A4 기존 배율');
assert.equal(utils.getBookSizeMultiplier('2'), 2, 'A3 기존 배율');

for (const mode of ['none', 'wire', 'perfect']) {
  assert.deepEqual(
    utils.getBookInnerPrintMetrics({ pages: 16, printType: 'color_duplex', bindingType: mode, quantity: 1 }),
    { pages: 16, sheetsPerCopy: 8, totalSheets: 8, impressionsPerCopy: 16, totalImpressions: 16, pricingUnit: 'impression' },
    mode + ' A5 16p 실제 8장/인쇄면 16을 사용'
  );
}
assert.deepEqual(
  utils.getBookInnerPrintMetrics({ pages: 16, printType: 'color_duplex', bindingType: 'saddle', quantity: 1 }),
  { pages: 16, sheetsPerCopy: 4, totalSheets: 4, impressionsPerCopy: 8, totalImpressions: 8, pricingUnit: 'impression' },
  'A5 중철은 실제 A4 4장 × 양면 2인쇄면'
);
assert.equal(utils.getBookInnerPrintMetrics({ pages: 16, printType: 'color_duplex', bindingType: 'saddle', quantity: 10 }).totalImpressions, 80);
assert.equal(utils.getBookInnerPrintMetrics({ pages: 16, printType: 'color_duplex', bindingType: 'wire', quantity: 10 }).totalImpressions, 160);
assert.equal(utils.getBookInnerPrintMetrics({ pages: 15, printType: 'color_duplex', bindingType: 'wire', quantity: 1 }).sheetsPerCopy, 8);
assert.equal(utils.getBookInnerPrintMetrics({ pages: 7, printType: 'color_duplex', bindingType: 'saddle', quantity: 1 }).totalImpressions, 4, '중철 빈 페이지 포함 인쇄면');
assert.equal(utils.getBookInnerPrintMetrics({ pages: 7, printType: 'color_duplex', bindingType: 'none', quantity: 1 }).totalImpressions, 7, '일반 양면 빈 인쇄면은 청구하지 않음');

// 금액 절삭과 대형 규격 배율은 기존 계산과 동일해야 함
assert.equal(utils.floorToHundred(1234), 1200, '1234원은 1200원으로 절삭');
assert.equal(utils.floorToHundred(100), 100, '100원은 유지');
assert.equal(utils.floorToHundred(99), 0, '100원 미만은 0원으로 절삭');
assert.equal(utils.getLargeSizeMultiplier(0.70), 1, 'A5 표지/제본 배율은 1');
assert.equal(utils.getLargeSizeMultiplier(0.9), 1, 'B5 계열 표지/제본 배율은 1');
assert.equal(utils.getLargeSizeMultiplier(1), 1, 'A4 배율은 1');
assert.equal(utils.getLargeSizeMultiplier(1.8), 1.8, 'B4 배율은 1.8');
assert.equal(utils.getLargeSizeMultiplier(2), 2, 'A3 배율은 2');
assert.equal(utils.getLargeSizeMultiplier(Number.NaN), 1, '잘못된 배율은 1');

const quoteBookPath = path.join(root, 'assets/js/pages/quote-book.js');
const quoteBookSource = fs.readFileSync(quoteBookPath, 'utf8');

assert.match(
  quoteBookSource,
  /import \{ findPriceTier, findBindingPriceTier, matchBindingPriceTier, floorToHundred, getLargeSizeMultiplier, getInnerSheetsPerCopy, getBookSizeMultiplier, getBookInnerPrintMetrics \} from "\.\/quote-book\/calculator-utils\.js\?v=20261030-a5-impressions";/,
  'quote-book.js가 공통 계산 유틸을 import해야 함'
);
assert.doesNotMatch(quoteBookSource, /function findPriceTier\(/, 'findPriceTier 로컬 구현은 제거되어야 함');
assert.doesNotMatch(quoteBookSource, /function findBindingPriceTier\(/, 'findBindingPriceTier 로컬 구현은 제거되어야 함');
assert.match(
  quoteBookSource,
  /const largeSizeMultiplier = getLargeSizeMultiplier\(itemSizeMultiplier\);/,
  '표지/제본 규격 배율은 공통 유틸을 사용해야 함'
);

for (const expected of [
  'totalCoverCost = floorToHundred(coverUnitPrice * quantity);',
  'const sectionCost = floorToHundred(sectionCostRaw);',
  'totalInterleafCost = floorToHundred(interleafUnitPrice * totalInterleafSheets);',
  'bindingCost = floorToHundred(bindingUnitPrice * quantity);',
  'etcDesignCost = floorToHundred(priceConfig.etc?.coverDesign || 0);',
  'etcOshiCost = floorToHundred((priceConfig.etc?.coverOshi || 0) * quantity);',
]) {
  assert.ok(quoteBookSource.includes(expected), `100원 절삭 공통화 누락: ${expected}`);
}

assert.match(
  quoteBookSource,
  /const bindingTiers = priceConfig\.binding\[bindingType\] \|\| \[\];/,
  '관리자 제본 단가표 경로는 그대로 유지되어야 함'
);
assert.match(quoteBookSource, /getSaddleSectionMetrics/, '중철 모듈 연결 유지');
assert.match(quoteBookSource, /getPerfectBindingMetrics/, '무선 모듈 연결 유지');
assert.match(quoteBookSource, /getWireBindingMetrics/, '와이어 모듈 연결 유지');

const perfectSource = fs.readFileSync(path.join(root, 'assets/js/pages/quote-book/perfect-calculator.js'), 'utf8');
const wireSource = fs.readFileSync(path.join(root, 'assets/js/pages/quote-book/wire-calculator.js'), 'utf8');
for (const [name, source] of [['perfect', perfectSource], ['wire', wireSource]]) {
  assert.match(source, /from '\.\/calculator-utils\.js';/, `${name} 계산기가 공통 유틸을 import해야 함`);
  assert.doesNotMatch(source, /function positiveNumber\(/, `${name} 계산기에 positiveNumber 중복 구현이 없어야 함`);
}

const quoteTemplate = fs.readFileSync(path.join(root, 'assets/js/pages/quote-book/quote-item-template.js'), 'utf8');
const a5Compat = fs.readFileSync(path.join(root, 'assets/js/book-a5-size.js'), 'utf8');
assert.match(quoteTemplate, /<option value="a5"/, 'A5 should be available before JavaScript async initialization');
assert.match(quoteBookSource, /newSection\.querySelector\('\.paperSize'\)\.value = inheritedSize;/,
  'A5 should remain selected when an inner section is added or restored');
assert.match(quoteBookSource, /getBookSizeMultiplier\(sectionSizeValue\)/,
  'A5 pricing should not depend on a global parseFloat monkey patch');
assert.doesNotMatch(a5Compat, /window\.parseFloat\s*=/,
  'A5 helper must not change global numeric parsing');
assert.match(quoteBookSource, /const priceLookupQuantity = printMetrics\.totalImpressions;/);
assert.match(quoteBookSource, /const sectionUnits = printMetrics\.totalImpressions;/);

const syntaxPath = path.join(os.tmpdir(), `quote-book-utils-syntax-${process.pid}.mjs`);
try {
  fs.writeFileSync(syntaxPath, quoteBookSource, 'utf8');
  execFileSync(process.execPath, ['--check', syntaxPath], { stdio: 'pipe' });
} finally {
  try { fs.unlinkSync(syntaxPath); } catch (_) {}
}

console.log('book calculator common utils and quote-book integration tests passed');

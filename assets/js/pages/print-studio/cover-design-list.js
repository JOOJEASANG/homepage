import {COLLECTION_GROUPS,WHITE_COLLECTION} from './cover-design-collection.js?v=1';
// 완성 디자인 목록: 용도, 색, 그림, 문구 자리. 그림은 모두 도형이라 어떤 크기로 인쇄해도 또렷합니다.
export const GROUPS = {
  textbook: '학원교재', subject: '과목별', report: '보고서', seminar: '세미나·행사', business: '제안·회사', archive: '자료집·문집',
  color: '색면', shape: '도형', line: '선', picture: '그림 한 점', texture: '질감', premium: '시그니처 · 프리미엄', literary: '문학·예술', church: '교회·기관', education: '학교·교육', ...COLLECTION_GROUPS
};
export const PALETTES = [
  ['민트', '#ffffff', '#3db199', '#111827'], ['네이비', '#f7f5f0', '#1f3354', '#d9a441'], ['테라코타', '#faf4ec', '#c4623f', '#2f3e46'],
  ['숲', '#f4f3ec', '#2f5d50', '#d8b26e'], ['먹', '#f5f4f1', '#22252b', '#c8452f'], ['하늘', '#f6f9fb', '#4c86b8', '#f0b35a'],
  ['와인', '#f8f3ef', '#7a2e3d', '#c9a27c'], ['라벤더', '#f7f5fa', '#6f63a6', '#e58f7b'], ['샴페인', '#f5efe4', '#73614d', '#bc985d'], ['세이지', '#f6f5ee', '#526f62', '#a9bc95'], ['인디고', '#f4f6fa', '#243d75', '#9bb4d8'], ['로즈', '#fcf5f2', '#944b59', '#d6a099']
];

const span = (n, fn) => Array.from({length: n}, (_, i) => fn(i, n > 1 ? i / (n - 1) : 0));
const wave = (y, high, turns, shift = 0) => span(193, (i, t) => [t, y + Math.sin((t * turns + shift) * Math.PI * 2) * high]);
const under = points => [...points, [1, 1], [0, 1]];
const arc = (cx, cy, r, from, to, k = 1.414) => span(97, (i, t) => { const a = (from + (to - from) * t) * Math.PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r / k]; });

/* 그림: 위치와 크기는 면의 가로·세로 비율(0~1), 원의 반지름과 선 굵기는 면의 가로 비율입니다.
   ['r',x,y,w,h,색,진하기] 사각형 · ['c',x,y,반지름,색,진하기] 원 · ['g',…] 번지는 원 · ['p',점들,색,진하기] 면 · ['l',점들,색,굵기] 선
   문구 자리 text: x·w 문구 칸, y 기준 높이, v 기준이 위·가운데·아래 중 어디인지, on 문구 아래에 깔린 색 */
/* 천의 올: 가늘고 옅은 가로세로 줄 */
const WEAVE = [...span(140, i => ['r', 0, (i + .4) / 140, 1, .0021, 'paper', i % 5 ? .1 : .2]), ...span(100, i => ['r', (i + .4) / 100, 0, .003, 1, 'paper', i % 4 ? .1 : .18])];
const BASIC = [
  {
    key: 'mint-panel', name: '색 바탕에 흰 판', group: 'color', say: ['지역문화 연차보고서', '2027년', '지역문화재단'], colors: ['#ffffff', '#3db199'], bg: ['main', 'main'],
    front: [['r', .1, .075, .8, .85, 'paper']], text: {x: .19, w: .62, y: .2, v: 'top', on: 'paper', orgY: .86}},
  {
    key: 'two-part', name: '위아래로 나눈 색', group: 'color', say: ['중장기 발전계획', '2027~2031', '기획조정실'], colors: ['#f7f5f0', '#1f3354'], bg: ['paper', 'main'],
    front: [['r', 0, 0, 1, .62, 'main']], text: {x: .1, w: .8, y: .54, v: 'bottom', on: 'main', orgOn: 'paper'}},
  {
    key: 'side-band', name: '왼쪽 세로 띠', group: 'color', say: ['운영 지침서', '2027년 개정판', '운영지원과'], colors: ['#faf4ec', '#c4623f'], bg: ['paper', 'main'],
    front: [['r', 0, 0, .2, 1, 'main']], text: {x: .29, w: .62, y: .13, v: 'top', on: 'paper'}},
  {
    key: 'base-block', name: '아래 색 받침', group: 'color', say: ['사업 결과보고서', '2027년 하반기', '복지정책과'], colors: ['#f4f3ec', '#2f5d50'], bg: ['paper', 'paper'],
    front: [['r', 0, .72, 1, .28, 'main']], back: [['r', 0, .72, 1, .28, 'main']], text: {x: .1, w: .8, y: .14, v: 'top', on: 'paper', orgOn: 'main'}},
  {
    key: 'solid', name: '단색에 짧은 선', group: 'color', say: ['투자 제안서', '2027', '한빛산업'], colors: ['#f5f4f1', '#22252b', '#c8452f'], bg: ['main', 'main'],
    front: [['r', .1, .1, .14, .006, 'point']], text: {x: .1, w: .8, y: .15, v: 'top', on: 'main'}},
  {
    key: 'diagonal', name: '사선 분할', group: 'color', say: ['경영전략 보고서', '2027년', '한빛산업'], colors: ['#f6f9fb', '#4c86b8'], bg: ['paper', 'main'],
    front: [['p', [[0, 1], [0, .74], [1, .48], [1, 1]], 'main']], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', orgOn: 'main'}},
  {
    key: 'big-circle', name: '큰 원 하나', group: 'shape', say: ['국제 심포지엄', '자료집', '지역연구원'], colors: ['#f7f5f0', '#1f3354'], bg: ['paper', 'paper'],
    front: [['c', .72, .74, .52, 'main']], text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .47}},
  {
    key: 'half-sun', name: '떠오르는 반원', group: 'shape', say: ['새해 비전 선포식', '2027', '한빛산업'], colors: ['#faf4ec', '#c4623f', '#2f3e46'], bg: ['paper', 'paper'],
    front: [['p', arc(.5, .8, .36, 180, 360), 'main'], ['r', 0, .8, 1, .2, 'point']], back: [['r', 0, .8, 1, .2, 'point']], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', align: 'center', orgOn: 'point'}},
  {
    key: 'two-circles', name: '겹친 두 원', group: 'shape', say: ['협력 워크숍', '함께 찾는 해법', '상생재단'], colors: ['#f7f5fa', '#6f63a6', '#e58f7b'], bg: ['paper', 'paper'],
    front: [['c', .39, .64, .27, 'main', .88], ['c', .63, .64, .27, 'point', .82]], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', align: 'center'}},
  {
    key: 'arches', name: '겹겹 아치', group: 'shape', say: ['건축 기행', '근대 건물을 걷다', '도시건축모임'], colors: ['#f4f3ec', '#2f5d50', '#d8b26e'], bg: ['paper', 'main'],
    front: [['p', [[.14, 1], [.14, .72], ...arc(.5, .72, .36, 180, 360), [.86, 1]], 'main'], ['p', [[.25, 1], [.25, .74], ...arc(.5, .74, .25, 180, 360), [.75, 1]], 'paper'], ['p', [[.35, 1], [.35, .76], ...arc(.5, .76, .15, 180, 360), [.65, 1]], 'point']],
    text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', align: 'center', orgY: .4}},
  {
    key: 'quarters', name: '사분원 타일', group: 'shape', say: ['디자인 포럼', '형태와 질서', '디자인학회'], colors: ['#f7f5f0', '#1f3354', '#d9a441'], bg: ['paper', 'paper'],
    front: [0, 1, 2, 3].flatMap(i => [0, 1].map(j => ['p', [[(i + (j ? 1 : 0)) / 4, .646 + (j ? 1 : 1) * .177 + j * .177], ...arc((i + (j ? 1 : 0)) / 4, .823 + j * .177, .25, j ? 180 : 270, j ? 270 : 360)], (i + j) % 3 === 1 ? 'point' : 'main'])),
    text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .52}},
  {
    key: 'one-dot', name: '점 하나', group: 'shape', say: ['짧은 생각들', '산문집', '글벗모임'], colors: ['#f5f4f1', '#c8452f'], bg: ['paper', 'paper'],
    front: [['c', .5, .36, .075, 'main']], text: {x: .1, w: .8, y: .54, v: 'top', on: 'paper', align: 'center'}},
  {
    key: 'steps', name: '올라가는 막대', group: 'shape', say: ['성장 전략 보고서', '5개년 계획', '새길컨설팅'], colors: ['#f6f9fb', '#1f3354', '#f0b35a'], bg: ['paper', 'main'],
    front: span(5, i => ['r', .1 + i * .165, .86 - i * .075, .14, .14 + i * .075, i === 4 ? 'point' : 'main']), text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .4}},
  {
    key: 'corner-squares', name: '모서리 사각형', group: 'shape', say: ['회사 안내', '2027', '모아디자인'], colors: ['#f8f3ef', '#7a2e3d', '#c9a27c'], bg: ['paper', 'paper'],
    front: [['r', .52, 0, .48, .34, 'main'], ['r', .34, .22, .3, .212, 'point', .92]], text: {x: .1, w: .8, y: .54, v: 'top', on: 'paper'}},
  {
    key: 'frame', name: '가는 테두리', group: 'line', say: ['졸업 논문집', '2027학년도', '인문대학'], colors: ['#f7f5f0', '#1f3354'], bg: ['paper', 'paper'],
    front: [['l', [[.08, .057], [.92, .057], [.92, .943], [.08, .943], [.08, .057]], 'main', .006]], back: [['l', [[.08, .057], [.92, .057], [.92, .943], [.08, .943], [.08, .057]], 'main', .006]],
    text: {x: .17, w: .66, y: .4, v: 'middle', on: 'paper', align: 'center', font: 'myeongjo', orgY: .87}},
  {
    key: 'fine-grid', name: '모눈과 칸 하나', group: 'line', say: ['기초 통계', '개념과 연습', '바른학원'], colors: ['#f6f9fb', '#4c86b8', '#f0b35a'], bg: ['paper', 'paper'],
    front: [...span(9, i => ['l', [[i / 8, .47], [i / 8, 1]], 'main', .003]), ...span(7, i => ['l', [[0, .47 + i * .0884], [1, .47 + i * .0884]], 'main', .003]), ['r', .625, .6468, .125, .0884, 'point']],
    text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .38}},
  {
    key: 'contour', name: '등고선', group: 'line', say: ['지형 조사 보고서', '2027년', '환경연구소'], colors: ['#f4f3ec', '#2f5d50'], bg: ['paper', 'main'],
    front: span(11, i => ['l', wave(.56 + i * .042, .03 + i * .002, 1.1, i * .045), 'main', .004]), text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .42}},
  {
    key: 'stripes', name: '굵어지는 가로줄', group: 'line', say: ['공연 안내', '2027 봄 시즌', '시립예술단'], colors: ['#f5f4f1', '#22252b'], bg: ['paper', 'paper'],
    front: span(8, i => ['r', 0, .5 + i * .063, 1, .004 + i * .0065, 'main']), text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .4}},
  {
    key: 'rays', name: '부챗살 선', group: 'line', say: ['개관 기념 자료집', '첫 번째 이야기', '시립도서관'], colors: ['#f7f5f0', '#1f3354', '#d9a441'], bg: ['main', 'main'],
    front: span(13, (i, t) => { const a = (182 + t * 86) * Math.PI / 180; return ['l', [[1, 1], [1 + Math.cos(a) * 1.05, 1 + Math.sin(a) * 1.05 / 1.414]], 'point', .004]; }), text: {x: .1, w: .7, y: .1, v: 'top', on: 'main', orgY: .32, orgX: .1}},
  {
    key: 'dot-fade', name: '작아지는 점', group: 'line', say: ['데이터 활용 보고서', '2027년', '정보화담당관'], colors: ['#f7f5fa', '#6f63a6'], bg: ['paper', 'main'],
    front: span(8, j => span(9, i => ['c', .1 + i * .1, .97 - j * .0707, .036 - j * .0042, 'main'])).flat(), text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .38}},
  {
    key: 'one-line', name: '한 줄로 그린 그림', group: 'picture', say: ['식물 관찰 일기', '사계절의 기록', '숲해설가모임'], colors: ['#faf4ec', '#2f3e46'], bg: ['paper', 'paper'],
    front: [['l', [[.3, .93], [.36, .82], [.45, .72], [.52, .6], [.6, .5]], 'main', .007], ...[[.36, .82, -1], [.42, .755, 1], [.47, .69, -1], [.52, .6, 1], [.56, .55, -1]].map(([x, y, d]) => ['l', [[x, y], ...span(49, (i, t) => [x + d * (.17 * Math.sin(t * Math.PI / 2)) + d * .03 * Math.sin(t * Math.PI * 2), y - .075 * (1 - Math.cos(t * Math.PI)) / 1]), [x, y]], 'main', .005])],
    text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', font: 'myeongjo', orgY: .92, orgX: .1}},
  {
    key: 'ridges', name: '겹친 풍경', group: 'picture', say: ['산길을 걷다', '둘레길 안내서', '산림문화과'], colors: ['#f6f9fb', '#35648c'], bg: ['paper', 'paper'],
    front: [['p', under(wave(.62, .035, 1.2, .1)), 'main', .28], ['p', under(wave(.71, .04, 1, .45)), 'main', .5], ['p', under(wave(.81, .035, 1.4, .8)), 'main', 1]], back: [['p', under(wave(.62, .035, 1.2, .9)), 'main', .28], ['p', under(wave(.71, .04, 1, .45)), 'main', .5], ['p', under(wave(.81, .035, 1.4, .4)), 'main', 1]],
    text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', orgOn: 'main'}},
  {
    key: 'cut-paper', name: '오려 붙인 모양', group: 'picture', say: ['숲 해설 자료집', '잎과 열매', '숲해설가모임'], colors: ['#f4f3ec', '#2f5d50', '#d8b26e'], bg: ['paper', 'main'],
    front: [['p', [...span(81, (i, t) => [.24 + .56 * t - .2 * Math.sin(t * Math.PI), .93 - .44 * t - .1 * Math.sin(t * Math.PI)]), ...span(81, (i, t) => [.8 - .56 * t + .2 * Math.sin(t * Math.PI), .49 + .44 * t + .1 * Math.sin(t * Math.PI)])], 'main'], ['l', [[.24, .93], [.72, .553]], 'paper', .008]],
    text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .4}},
  {
    key: 'paper-layers', name: '겹친 종이', group: 'texture', say: ['환경 보고서', '2027년', '환경정책과'], colors: ['#f6f9fb', '#4c86b8'], bg: ['paper', 'paper'],
    front: [['p', under(wave(.58, .05, .8, .15)), 'main', .22], ['p', under(wave(.68, .05, .8, .35)), 'main', .45], ['p', under(wave(.78, .045, .8, .55)), 'main', .7], ['p', under(wave(.88, .035, .8, .75)), 'main', 1]], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', orgY: .44}},
  {
    key: 'linen', name: '천 질감 단색', group: 'texture', say: ['창립 30주년 기념집', '1997~2027', '한빛산업'], colors: ['#f4ead8', '#7a2e3d'], bg: ['main', 'main'],
    front: [...WEAVE, ['r', .2, .235, .6, .26, 'paper']], back: WEAVE,
    text: {x: .25, w: .5, y: .365, v: 'middle', on: 'paper', orgOn: 'main', align: 'center', font: 'myeongjo', size: .05}},
  {
    key: 'soft-blend', name: '은은한 색 번짐', group: 'texture', say: ['마음 돌봄 안내서', '쉬어 가는 연습', '건강증진센터'], colors: ['#fbf3ec', '#e08a76', '#6f63a6'], bg: ['paper', 'paper'],
    front: [['g', .3, .9, .75, 'main', .85], ['g', .9, .72, .6, 'point', .6]], back: [['g', .7, .95, .7, 'main', .35]], text: {x: .1, w: .8, y: .12, v: 'top', on: 'paper', orgY: .92, orgX: .1}},
  {
    key: 'photo-window', name: '사진 한 칸', group: 'texture', say: ['사진 기록집', '우리 동네 풍경', '마을기록단'], colors: ['#f5f4f1', '#22252b'], bg: ['paper', 'main'],
    slot: [.1, .4, .8, .5], front: [['r', .1, .4, .8, .5, 'main', .22], ['p', [[.1, .72], [.3, .62], [.48, .7], [.66, .6], [.9, .7], [.9, .9], [.1, .9]], 'main', .4], ['r', .1, .78, .8, .12, 'main', .3]], text: {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .34}},
  {
    key: 'hanji-ink', name: '한지와 먹', group: 'texture', say: ['서예 작품집', '먹으로 쓴 한 해', '묵향회'], colors: ['#f3ecdd', '#2a2926', '#b83a2a'], bg: ['paper', 'paper'],
    front: [['l', arc(.5, .68, .25, -60, 262), 'main', .045], ['c', .8, .86, .025, 'point']], text: {x: .12, w: .76, y: .12, v: 'top', on: 'paper', align: 'center', font: 'batang', weight: 700, orgY: .92}}
];

/* ---- 용도별 디자인 ---- */
const K = 1 / 1.414; // 가로 비율로 적은 길이를 A4 세로 비율로 바꿉니다.
const box = (x, y, w, h, color, alpha) => ['r', x, y, w, h * K, color, alpha];
const oval = (cx, cy, rx, ry, turn = 0) => span(193, (i, t) => {
  const a = t * Math.PI * 2, r = turn * Math.PI / 180, u = Math.cos(a) * rx, v = Math.sin(a) * ry;
  return [cx + u * Math.cos(r) - v * Math.sin(r), cy + (u * Math.sin(r) + v * Math.cos(r)) * K];
});
const ring = (cx, cy, r, color, thick) => { const line = oval(cx, cy, r, r); return ['l', [...line, line[1]], color, thick]; };
const poly = (cx, cy, r, sides, turn = -90) => span(sides + 1, i => { const a = (turn + i * 360 / sides) * Math.PI / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * K]; });
const round = (x, y, w, h, color) => { const r = h / 2, c = y + r * K; return ['p', [...arc(x + r, c, r, 90, 270), ...arc(x + w - r, c, r, 270, 450)], color]; };
const TOP = {x: .1, w: .8, y: .1, v: 'top', on: 'paper', orgY: .41}, CENTER = {...TOP, align: 'center'}, FOOT = {...TOP, orgY: .92};
/* 바탕색 위에 그리는 표지. back은 뒷표지를 채울 색입니다. */
const make = (group, key, name, colors, say, back, front, text) => ({group, key, name, colors, say, front, text, bg: ['paper', back]});
const NAVY = ['#f7f5f0', '#1f3354', '#d9a441'], MINT = ['#f5faf8', '#2f9c86', '#f2b84b'], SKY = ['#f6f9fb', '#3f7fb5', '#f0b35a'], CLAY = ['#faf4ec', '#c4623f', '#2f3e46'];
const WOOD = ['#f4f3ec', '#2f5d50', '#d8b26e'], INK = ['#f5f4f1', '#22252b', '#c8452f'], WINE = ['#f8f3ef', '#7a2e3d', '#c9a27c'], PLUM = ['#f7f5fa', '#5d529b', '#e58f7b'];
const two = colors => colors.slice(0, 2), swap = (colors, at, color) => colors.map((old, i) => i === at ? color : old);

const MORE = [
  /* 학원교재 */
  {
    key: 'tb-cap', name: '윗면 색 교재', group: 'textbook', colors: MINT, say: ['개념 잡는 수학', '중학교 1학년 1학기', '푸른학원'], bg: ['paper', 'main'],
    front: [['r', 0, 0, 1, .46, 'main'], box(.8, .46 - .1 * K, .2, .2, 'point')], text: {x: .1, w: .66, y: .1, v: 'top', on: 'main', orgOn: 'paper'}},
  make('textbook', 'tb-tabs', '색인 탭', SKY, ['단원별 기본서', '고등학교 1학년', '바른학원'], 'paper',
    span(6, i => ['r', .9, .12 + i * .13, .1, .1, i === 1 ? 'point' : 'main']), {...FOOT, w: .7}),
  make('textbook', 'tb-note', '공책 줄', two(INK).concat('#d8574a'), ['매일 쓰는 영어 노트', '하루 한 장 30일', '아침학원'], 'paper',
    [...span(9, i => ['l', [[0, .5 + i * .055], [1, .5 + i * .055]], 'main', .002]), ['l', [[.16, 0], [.16, 1]], 'point', .005]], {...TOP, x: .22, w: .68}),
  make('textbook', 'tb-pencil', '연필 한 자루', ['#fdf8ec', '#e2a72e', '#2f3e46'], ['쓰기 연습장', '초등 1·2학년', '새싹학원'], 'main',
    [['p', [[.3, 1], [.3, .62], [.7, .62], [.7, 1]], 'main'], ['p', [[.3, .62], [.5, .46], [.7, .62]], 'point', .25], ['p', [[.445, .504], [.5, .46], [.555, .504]], 'point']], CENTER),
  make('textbook', 'tb-blocks', '쌓은 블록', MINT, ['차근차근 사고력', '기본편', '푸른학원'], 'paper',
    [[1, 0], [2, 0], [3, 0], [4, 0], [2, 1], [3, 1], [4, 1], [3, 2], [4, 2], [4, 3]].map(([x, y]) => box(x * .2, 1 - (y + 1) * .2 * K, .19, .19, x === 4 && y === 3 ? 'point' : 'main')), {...TOP, w: .66}),
  make('textbook', 'tb-check', '큰 체크 표시', two(MINT), ['핵심 확인 문제집', '중간고사 대비', '바른학원'], 'main',
    [['l', [[.2, .72], [.42, .86], [.84, .53]], 'main', .11]], TOP),
  make('textbook', 'tb-level', '단계 동그라미', SKY, ['단계별 독해', '3단계 · 심화', '새빛학원'], 'paper',
    span(5, i => i === 2 ? ['c', .14 + i * .18, .72, .07, 'point'] : ring(.14 + i * .18, .72, .067, 'main', .007)), {...TOP, orgY: .92}),
  make('textbook', 'tb-fold', '접힌 모서리', CLAY, ['기출 문제집', '최근 5개년', '정상학원'], 'main',
    [['p', [[1, .52], [1, 1], [.32, 1]], 'main'], ['p', [[1, .52], [.32, 1], [.38, .58]], 'point', .9]], TOP),
  make('textbook', 'tb-books', '쌓은 책', WOOD, ['독서 논술', '생각을 키우는 글 읽기', '책마루학원'], 'paper',
    [[.18, .5, 'point'], [.12, .7, 'main'], [.26, .56, 'main'], [.1, .78, 'point'], [.16, .66, 'main']].map(([x, w, color], i) => box(x, .56 + i * .082, w, .1, color)), TOP),
  make('textbook', 'tb-target', '동심원 과녁', INK, ['적중 예상 문제', '기말고사 대비', '정상학원'], 'main',
    [['c', .5, .72, .36, 'main'], ['c', .5, .72, .27, 'paper'], ['c', .5, .72, .18, 'main'], ['c', .5, .72, .08, 'point']], CENTER),
  make('textbook', 'tb-omr', '답안지 칸', two(NAVY).concat('#e0574f'), ['실전 모의고사', '고등 영어 10회분', '한길학원'], 'paper',
    span(7, j => span(5, i => (i * 3 + j * 2) % 5 === 1 ? ['c', .18 + i * .16, .54 + j * .062, .032, j === 3 ? 'point' : 'main'] : ring(.18 + i * .16, .54 + j * .062, .03, 'main', .004))).flat(), TOP),
  make('textbook', 'tb-season', '계절 특강', ['#fff9ee', '#2f86a6', '#f28c5b'], ['여름방학 특강', '4주 완성', '푸른학원'], 'main',
    [['c', .7, .58, .15, 'point'], ['p', under(wave(.72, .02, 2, .1)), 'main', .45], ['p', under(wave(.82, .02, 2, .5)), 'main', 1]], TOP),

  /* 과목별 */
  make('subject', 'sj-korean', '국어 · 원고지', two(WINE).concat('#d8a25e'), ['국어', '문학 작품 읽기', '푸른학원'], 'main',
    [...span(9, i => ['l', [[.1 + i * .1, .5], [.1 + i * .1, .924]], 'main', .003]), ...span(7, i => ['l', [[.1, .5 + i * .0707], [.9, .5 + i * .0707]], 'main', .003]), box(.1, .5, .1, .1, 'main'), box(.4, .6414, .1, .1, 'point'), box(.7, .7828, .1, .1, 'main')], TOP),
  make('subject', 'sj-english', '영어 · 말풍선', SKY, ['영어', '회화로 배우는 문법', '새빛학원'], 'paper',
    [['r', .1, .5, .58, .2, 'main'], ['p', [[.18, .69], [.34, .69], [.18, .75]], 'main'], ['r', .42, .72, .48, .16, 'point'], ['p', [[.82, .87], [.68, .87], [.82, .925]], 'point']], TOP),
  make('subject', 'sj-math', '수학 · 세 도형', swap(INK, 1, '#2b4c7e'), ['수학', '중학교 2학년', '정상학원'], 'paper',
    [['p', poly(.2, .74, .135, 3), 'main'], ['c', .5, .72, .115, 'point'], box(.69, .72 - .105 * K, .21, .21, 'main')], TOP),
  make('subject', 'sj-graph', '수학 · 함수 곡선', two(NAVY).concat('#d9574a'), ['미적분', '개념과 유형', '한길학원'], 'main',
    [['l', [[.1, .88], [.9, .88]], 'main', .005], ['l', [[.5, .48], [.5, .95]], 'main', .005], ['l', span(121, (i, t) => { const x = -1 + t * 2; return [.5 + x * .3, .86 - x * x * .33]; }), 'point', .014]], TOP),
  make('subject', 'sj-science', '과학 · 원자', swap(SKY, 1, '#2a6f97'), ['과학', '탐구로 배우는 기초', '새빛학원'], 'main',
    [...[0, 60, 120].map(turn => ['l', oval(.5, .71, .34, .12, turn), 'main', .008]), ['c', .5, .71, .055, 'point']], CENTER),
  make('subject', 'sj-physics', '물리 · 파동', PLUM, ['물리학', '힘과 운동', '정상학원'], 'main',
    [...span(5, i => ['l', wave(.7, .035 + i * .035, 2, 0), i === 4 ? 'point' : 'main', .006])], TOP),
  make('subject', 'sj-chemistry', '화학 · 육각형', swap(MINT, 1, '#24788f'), ['화학', '물질과 반응', '새빛학원'], 'paper',
    [[.32, .6], [.32 + .2425, .6], [.4413, .6 + .21 * K], [.6838, .6 + .21 * K], [.5625, .6 + .42 * K]].map(([x, y], i) => i === 2 ? ['p', poly(x, y, .13, 6), 'point'] : ['l', poly(x, y, .13, 6), 'main', .009]), {...TOP, orgY: .44}),
  make('subject', 'sj-biology', '생명 · 이중 나선', swap(WOOD, 1, '#2f7d5c'), ['생명과학', '세포와 유전', '한길학원'], 'main',
    [...span(13, (i, t) => { const s = Math.sin(t * Math.PI * 3) * .13; return ['l', [[.1 + t * .8, .71 - s], [.1 + t * .8, .71 + s]], 'main', .004]; }), ['l', span(193, (i, t) => [.1 + t * .8, .71 - Math.sin(t * Math.PI * 3) * .13]), 'main', .014], ['l', span(193, (i, t) => [.1 + t * .8, .71 + Math.sin(t * Math.PI * 3) * .13]), 'point', .014]], TOP),
  make('subject', 'sj-earth', '지구과학 · 행성', ['#f3f1fa', '#2d2f5e', '#e8a75c'], ['지구과학', '우주와 행성', '푸른학원'], 'main',
    [['c', .5, .71, .22, 'main'], ['l', oval(.5, .71, .42, .1, -18), 'point', .018]], CENTER),
  make('subject', 'sj-social', '사회 · 지구본', swap(SKY, 1, '#2c6e8f'), ['사회', '세계와 우리', '새빛학원'], 'main',
    [ring(.5, .71, .3, 'main', .009), ...[.2, .1].map(r => ['l', oval(.5, .71, r, .3), 'main', .005]), ['l', [[.5, .71 - .3 * K], [.5, .71 + .3 * K]], 'main', .005], ...[-.15, 0, .15].map(v => ['l', [[.5 - Math.sqrt(.09 - v * v), .71 + v * K], [.5 + Math.sqrt(.09 - v * v), .71 + v * K]], v ? 'main' : 'point', v ? .005 : .012])], CENTER),
  make('subject', 'sj-history', '역사 · 성곽', ['#f5efe2', '#6b4a35', '#c8452f'], ['역사', '사건으로 읽는 우리 역사', '책마루학원'], 'main',
    [['r', 0, .74, 1, .26, 'main'], ...span(6, i => ['r', .02 + i * .17, .68, .11, .07, 'main']), ['p', [[.4, 1], [.4, .88], ...arc(.5, .88, .1, 180, 360), [.6, 1]], 'paper'], ['c', .76, .55, .07, 'point']], TOP),
  make('subject', 'sj-koreanhistory', '한국사 · 유물', ['#f4f2e9', '#4d7f74', '#b98a4a'], ['한국사', '흐름으로 정리하기', '정상학원'], 'main',
    [['p', [[.44, .515], [.56, .515], [.545, .56], ...arc(.5, .672, .18, -72, 42), [.58, .87], [.6, .93], [.4, .93], [.42, .87], ...arc(.5, .672, .18, 138, 252), [.455, .56]], 'main'], ['r', .4, .505, .2, .016, 'point']], CENTER),
  make('subject', 'sj-coding', '코딩 · 픽셀', ['#f3f6f8', '#26324a', '#38b48b'], ['처음 만나는 코딩', '초등 고학년', '새빛학원'], 'main',
    [[0, 0], [1, 0], [2, 0], [4, 0], [5, 0], [0, 1], [2, 1], [3, 1], [5, 1], [1, 2], [4, 2], [5, 2], [3, 3], [5, 3]].map(([x, y], i) => box(.1 + x * .135, .92 - (y + 1) * .135 * K, .125, .125, i % 5 === 3 ? 'point' : 'main')), TOP),
  make('subject', 'sj-music', '음악 · 건반', INK, ['음악 이론', '악보 읽기부터 화성까지', '소리학원'], 'main',
    [...span(8, i => ['l', [[i / 7, .56], [i / 7, 1]], 'main', .005]), ['l', [[0, .56], [1, .56]], 'main', .005], ...[1, 2, 4, 5, 6].map(i => ['r', i / 7 - .045, .56, .09, .26, i === 4 ? 'point' : 'main'])], TOP),
  make('subject', 'sj-art', '미술 · 색종이 조각', ['#fbf6ec', '#2f5fa8', '#e8683f'], ['미술', '색과 형태', '그림학원'], 'paper',
    [['p', [[.1, .6], [.34, .52], [.46, .68], [.22, .78]], 'main'], ['c', .66, .62, .14, 'point'], ['p', [[.42, .78], [.72, .74], [.6, .93], [.36, .92]], 'main', .55], ['p', [[.76, .8], [.92, .72], [.9, .93]], 'main']], TOP),
  make('subject', 'sj-sports', '체육 · 트랙', ['#fbf3ec', '#c4512f', '#2f3e46'], ['체육', '몸으로 익히는 기초 체력', '한마당체육관'], 'main',
    [...span(5, i => ['l', arc(1, 1, .92 - i * .15, 180, 270, 1.414), i === 2 ? 'point' : 'main', .05])], TOP),
  make('subject', 'sj-hanja', '한문 · 붓 획', ['#f3ecdd', '#2a2926', '#b83a2a'], ['한문', '하루 다섯 글자', '책마루학원'], 'paper',
    [['p', [[.14, .69], [.3, .665], [.62, .675], [.86, .655], [.87, .7], [.6, .725], [.3, .72], [.15, .74]], 'main'], ['r', .78, .82, .07, .05, 'point']], {...FOOT, font: 'batang', weight: 700}),
  make('subject', 'sj-essay', '논술 · 문단', two(NAVY).concat('#d9574a'), ['논술', '생각을 글로 옮기기', '책마루학원'], 'paper',
    [[.8, 'main'], [.72, 'main'], [.8, 'main'], [.44, 'point'], [.8, 'main'], [.6, 'main']].map(([w, color], i) => ['r', .1, .54 + i * .06, w, .022, color]), TOP),
  make('subject', 'sj-language', '제2외국어 · 창문', swap(swap(CLAY, 1, '#3b6ea5'), 2, '#e2a45c'), ['여행 일본어', '왕초보 첫걸음', '새빛학원'], 'paper',
    span(3, i => ['p', [[.1 + i * .28, .92], [.1 + i * .28, .66], ...arc(.22 + i * .28, .66, .12, 180, 360), [.34 + i * .28, .92]], i === 1 ? 'point' : 'main']), {...TOP, orgY: .44}),
  make('subject', 'sj-kids', '유아 · 종이배', ['#fff9ee', '#4a9cc7', '#f28c5b'], ['즐거운 한글', '6·7세', '새싹학원'], 'main',
    [['p', [[.28, .75], [.72, .75], [.63, .84], [.37, .84]], 'point'], ['p', [[.38, .75], [.5, .6], [.62, .75]], 'point', .75], ['p', under(wave(.84, .012, 3)), 'main']], CENTER),

  /* 보고서 */
  make('report', 'rp-trend', '꺾은선', two(NAVY).concat('#d9574a'), ['연차보고서', '2027년 주요 성과', '푸른문화재단'], 'main',
    [['l', [[0, .9], [.18, .82], [.34, .85], [.52, .7], [.7, .73], [.88, .56]], 'main', .012], ['c', .88, .56, .035, 'point']], TOP),
  make('report', 'rp-donut', '도넛 그래프', SKY, ['실태조사 결과보고서', '응답 1,200건 분석', '지역연구원'], 'paper',
    [['l', arc(.5, .71, .24, -90, 150), 'main', .12], ['l', arc(.5, .71, .24, 156, 264), 'point', .12]], CENTER),
  make('report', 'rp-pillars', '세로 띠 셋', WOOD, ['정책연구 보고서', '지역 돌봄 체계 개선 방안', '정책연구원'], 'main',
    [['r', .7, 0, .1, 1, 'main'], ['r', .8, 0, .1, 1, 'main', .55], ['r', .9, 0, .1, 1, 'point']], {...FOOT, w: .54}),
  make('report', 'rp-corner', '꺾쇠 틀', two(INK), ['결과보고서', '2027년 시범사업', '행정지원과'], 'main',
    [['l', [[.4, .07], [.08, .07], [.08, .296]], 'main', .02], ['l', [[.6, .93], [.92, .93], [.92, .704]], 'main', .02]], {x: .16, w: .68, y: .42, v: 'middle', on: 'paper', orgY: .84}),
  make('report', 'rp-quarter', '큰 사분원', NAVY, ['사업보고서', '제12기', '한빛산업'], 'paper',
    [['p', [[1, 1], ...arc(1, 1, .82, 180, 270)], 'main'], ['p', [[1, 1], ...arc(1, 1, .4, 180, 270)], 'point']], TOP),
  make('report', 'rp-tiles', '네 칸 타일', CLAY, ['경영실적 보고서', '2027 상반기', '한빛산업'], 'main',
    [box(.1, .5, .39, .29, 'main'), box(.51, .5, .39, .29, 'point'), box(.1, .72, .39, .29, 'point', .35), box(.51, .72, .39, .29, 'main', .55)], TOP),
  make('report', 'rp-area', '겹친 면 그래프', two(MINT), ['성과분석 보고서', '3개년 비교', '지역연구원'], 'main',
    [['p', under([[0, .72], [.25, .6], [.5, .66], [.75, .52], [1, .56]]), 'main', .25], ['p', under([[0, .82], [.25, .74], [.5, .76], [.75, .64], [1, .68]]), 'main', .5], ['p', under([[0, .92], [.25, .88], [.5, .84], [.75, .8], [1, .82]]), 'main']], TOP),
  make('report', 'rp-band', '가운데 가로 띠', two(NAVY), ['감사보고서', '2027 회계연도', '감사실'], 'paper',
    [['r', 0, .36, 1, .24, 'main']], {x: .1, w: .8, y: .48, v: 'middle', on: 'main', orgOn: 'paper', orgY: .92}),
  make('report', 'rp-dots', '점 지도', SKY, ['현황조사 보고서', '우리 지역 기초자료', '도시계획과'], 'main',
    span(9, j => span(13, i => ({i, j}))).flat().filter(({i, j}) => Math.hypot((i - 6 - Math.sin(j) * 1.4) / 5.6, (j - 4) / 4.6) < .95).map(({i, j}) => ['c', .11 + i * .065, .53 + j * .048, .019, (i * 7 + j * 5) % 23 === 4 ? 'point' : 'main']), {...TOP, orgY: .43}),
  make('report', 'rp-index', '작은 표식', two(WINE), ['회의자료', '정기 이사회', '사무국'], 'paper',
    [box(.1, .075, .09, .09, 'main'), ['l', [[.1, .88], [.9, .88]], 'main', .004]], {x: .1, w: .8, y: .2, v: 'top', on: 'paper', orgY: .93}),

  /* 세미나·행사 */
  make('seminar', 'sm-nodes', '이어진 점', swap(SKY, 1, '#2b4c7e'), ['정책 세미나 자료집', '지역과 사람을 잇다', '지역연구원'], 'main',
    (() => { const at = [[.14, .62], [.36, .54], [.34, .78], [.58, .67], [.8, .56], [.62, .88], [.86, .8]]; return [...[[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [2, 5], [3, 5], [3, 6], [4, 6], [5, 6]].map(([a, b]) => ['l', [at[a], at[b]], 'main', .005]), ...at.map(([x, y], i) => ['c', x, y, i === 3 ? .055 : .028, i === 3 ? 'point' : 'main'])]; })(), TOP),
  {
    key: 'sm-stage', name: '무대 조명', group: 'seminar', colors: ['#fdf1d6', '#232a45', '#f0b94f'], say: ['학술대회', '전환의 시대를 말하다', '한국○○학회'], bg: ['main', 'main'],
    front: [['p', [[.5, .46], [.86, .88], [.14, .88]], 'point', .5], ['p', oval(.5, .88, .36, .08), 'point']], text: {...CENTER, on: 'main', orgY: .4}},
  make('seminar', 'sm-round', '둘러앉은 원', CLAY, ['토론회 자료집', '열린 원탁회의', '시민참여위원회'], 'paper',
    span(10, i => { const a = i * 36 * Math.PI / 180; return ['c', .5 + Math.cos(a) * .27, .71 + Math.sin(a) * .27 * K, .058, i === 7 ? 'point' : 'main']; }), CENTER),
  make('seminar', 'sm-voice', '소리 막대', PLUM, ['특강 자료', '함께 듣는 인문학', '시립도서관'], 'main',
    span(17, (i, t) => { const h = .05 + Math.abs(Math.sin(t * Math.PI * 2.4 + .5)) * .22 + (i % 3) * .02; return ['r', .1 + i * .0482, .71 - h / 2, .028, h, i === 8 ? 'point' : 'main']; }), TOP),
  make('seminar', 'sm-slant', '사선 띠', swap(swap(INK, 1, '#c8452f'), 2, '#22252b'), ['포럼', '미래 교육을 묻다', '교육포럼 조직위원회'], 'paper',
    [['p', [[.3, 1], [1, .5], [1, .66], [.525, 1]], 'main'], ['p', [[.62, 1], [1, .73], [1, .83], [.76, 1]], 'point']], TOP),
  make('seminar', 'sm-ring', '굵은 고리', two(CLAY), ['워크숍', '팀으로 일하는 법', '인재개발원'], 'main',
    [ring(.62, .74, .32, 'main', .1)], TOP),
  make('seminar', 'sm-confetti', '흩날리는 조각', ['#fffaf2', '#e0574f', '#3f7fb5'], ['축제 안내', '제10회 봄꽃 축제', '문화관광과'], 'main',
    [[.12, .58, 20], [.3, .7, 60], [.48, .56, 10], [.62, .75, 45], [.8, .62, 75], [.9, .84, 15], [.2, .88, 35], [.44, .88, 70], [.72, .91, 5]].map(([x, y, turn], i) => ['p', poly(x, y, .045, 4, turn), i % 3 === 1 ? 'point' : 'main']), TOP),
  make('seminar', 'sm-chairs', '줄지은 좌석', two(WOOD).concat('#e08a4a'), ['연수 교재', '신규 담당자 과정', '인재개발원'], 'paper',
    span(4, j => span(6, i => ['p', [...arc(.175 + i * .13, .6 + j * .095, .045, 180, 360), [.22 + i * .13, .64 + j * .095], [.13 + i * .13, .64 + j * .095]], i === 4 && j === 1 ? 'point' : 'main'])).flat(), TOP),
  make('seminar', 'sm-glow', '번지는 빛', ['#fff6ea', '#ee8a5e', '#d95f7f'], ['초청 강연회', '내일을 여는 이야기', '평생학습관'], 'paper',
    [['g', .5, .76, .5, 'main', 1], ['g', .5, .84, .3, 'point', .8]], CENTER),

  /* 제안·회사 */
  make('business', 'bz-peak', '세모 봉우리', two(NAVY).concat('#e0a13c'), ['사업제안서', '신규 시장 진출 전략', '한빛산업'], 'main',
    [['p', [[.08, 1], [.5, .54], [.92, 1]], 'main'], ['p', [[.5, .54], [.6095, .66], [.3905, .66]], 'point']], CENTER),
  make('business', 'bz-chevron', '나아가는 화살', SKY, ['제안서', '함께 성장하는 파트너', '새길컨설팅'], 'main',
    span(4, i => ['p', [[.06 + i * .2, .54], [.18 + i * .2, .54], [.36 + i * .2, .72], [.18 + i * .2, .9], [.06 + i * .2, .9], [.24 + i * .2, .72]], i === 3 ? 'point' : 'main', i === 3 ? 1 : .35 + i * .28]), TOP),
  make('business', 'bz-tower', '건물 창', two(INK).concat('#e8b04a'), ['회사소개서', 'Since 1998', '한빛건설'], 'main',
    [['r', .42, .5, .48, .5, 'main'], ...span(6, j => span(4, i => ['r', .48 + i * .1, .54 + j * .072, .055, .038, (i * 3 + j) % 7 === 2 ? 'point' : 'paper'])).flat()], TOP),
  make('business', 'bz-cube', '입체 상자', swap(swap(CLAY, 1, '#2f6f8f'), 2, '#e29a4b'), ['제품 카탈로그', '2027 봄', '모아디자인'], 'paper',
    [['p', [[.5, .5], [.78, .5 + .162 * K], [.5, .5 + .324 * K], [.22, .5 + .162 * K]], 'point'], ['p', [[.22, .5 + .162 * K], [.5, .5 + .324 * K], [.5, .5 + .64 * K], [.22, .5 + .478 * K]], 'main'], ['p', [[.78, .5 + .162 * K], [.5, .5 + .324 * K], [.5, .5 + .64 * K], [.78, .5 + .478 * K]], 'main', .6]], CENTER),
  make('business', 'bz-bridge', '이어 주는 다리', two(WOOD), ['협력 제안서', '두 기관을 잇는 방법', '상생재단'], 'main',
    [['r', 0, .78, 1, .018, 'main'], ...[.27, .73].map(x => ['r', x - .012, .54, .024, .34, 'main']), ['l', span(97, (i, t) => [.27 + t * .46, .545 + .2 * (1 - (2 * t - 1) ** 2)]), 'main', .008], ['l', [[0, .75], [.27, .545]], 'main', .008], ['l', [[.73, .545], [1, .75]], 'main', .008]], TOP),
  {
    key: 'bz-gold', name: '어두운 바탕에 세로 선', group: 'business', colors: ['#f5f4f1', '#1d222c', '#c9a35c'], say: ['프리미엄 제안서', '브랜드 새로 쓰기', '모아디자인'], bg: ['main', 'main'],
    front: [['r', .1, .1, .006, .5, 'point']], text: {x: .16, w: .7, y: .1, v: 'top', on: 'main', orgY: .9}},
  make('business', 'bz-puzzle', '맞물린 두 면', swap(swap(PLUM, 1, '#2b4c7e'), 2, '#e2795b'), ['업무협약 자료', '함께 만드는 내일', '상생재단'], 'paper',
    [['p', [[.1, .54], [.5, .54], [.5, .66], ...arc(.5, .73, .1, -90, 90), [.5, .92], [.1, .92]], 'main'], ['p', [[.9, .54], [.51, .54], [.51, .655], ...arc(.51, .73, .11, -90, 90), [.51, .92], [.9, .92]], 'point']], TOP),
  {
    key: 'bz-photo', name: '위쪽 큰 사진', group: 'business', colors: ['#ffffff', '#26324a'], say: ['회사소개서', '기술로 만드는 일상', '한빛산업'], bg: ['paper', 'main'],
    slot: [0, 0, 1, .56], front: [['r', 0, 0, 1, .56, 'main', .18], ...[[.04, .3], [.2, .16], [.36, .34], [.52, .1], [.68, .24], [.84, .38]].map(([x, y], i) => ['r', x, y, .13, .56 - y, 'main', .3 + (i % 3) * .15])], text: {x: .1, w: .8, y: .63, v: 'top', on: 'paper'}},
  make('business', 'bz-manual', '사용 설명서', two(SKY), ['업무 매뉴얼', '처음 오신 분을 위한 안내', '총무팀'], 'main',
    [round(.1, .56, .62, .1, 'main'), round(.28, .66, .62, .1, 'main'), round(.1, .76, .62, .1, 'main'), ['c', .67, .56 + .05 * K, .034, 'paper'], ['c', .33, .66 + .05 * K, .034, 'paper'], ['c', .67, .76 + .05 * K, .034, 'paper']], TOP),

  /* 자료집·문집 */
  make('archive', 'ar-book', '펼친 책', two(WOOD), ['독서 자료집', '함께 읽은 열두 권', '시립도서관'], 'main',
    [['p', [[.5, .64], [.4, .59], [.22, .585], [.1, .61], [.1, .86], [.22, .835], [.4, .84], [.5, .89]], 'main'], ['p', [[.5, .64], [.6, .59], [.78, .585], [.9, .61], [.9, .86], [.78, .835], [.6, .84], [.5, .89]], 'main', .55]], CENTER),
  make('archive', 'ar-tree', '나무 한 그루', WOOD, ['학교 문집', '우리가 자란 시간', '푸른초등학교'], 'paper',
    [['r', .485, .68, .03, .24, 'point'], ['c', .5, .64, .17, 'main'], ['l', [[.1, .92], [.9, .92]], 'main', .006]], {...CENTER, orgY: .97}),
  make('archive', 'ar-flower', '꽃 한 송이', ['#fbf5ef', '#d0647a', '#4f7f66'], ['시 모음집', '봄에 쓴 편지', '글벗모임'], 'paper',
    [['l', [[.5, .66], [.51, .8], [.48, 1]], 'point', .01], ...span(6, i => ['p', oval(.5 + Math.cos(i * Math.PI / 3) * .085, .63 + Math.sin(i * Math.PI / 3) * .085 * K, .075, .045, i * 60), 'main', .85]), ['c', .5, .63, .035, 'paper']], {...CENTER, font: 'myeongjo'}),
  make('archive', 'ar-window', '창 너머 풍경', ['#f7f3ea', '#3a6b7e', '#e7a65a'], ['마을 기록집', '오래된 골목의 이야기', '마을기록단'], 'main',
    [['r', .22, .47, .56, .44, 'main', .3], ['c', .6, .6, .06, 'point'], ['p', [[.22, .77], [.4, .7], [.56, .76], [.78, .68], [.78, .91], [.22, .91]], 'main'], ['l', [[.22, .47], [.78, .47], [.78, .91], [.22, .91], [.22, .47]], 'main', .014], ['l', [[.5, .47], [.5, .91]], 'main', .008]], {...CENTER, orgY: .97}),
  make('archive', 'ar-thread', '실 한 가닥', two(CLAY), ['사례집', '사람을 만나다', '복지관'], 'paper',
    [['l', span(121, (i, t) => [t + Math.sin(t * Math.PI * 6) * .09, .72 - Math.cos(t * Math.PI * 6) * .085 * (1 - Math.abs(t - .5)) - .02]), 'main', .009]], TOP),
  make('archive', 'ar-stamp', '우표', WINE, ['여행 사진집', '스무 살의 여름', '여행동호회'], 'paper',
    [['r', .28, .5, .44, .41, 'main'], ...span(12, i => [['c', .28 + i * .04, .5, .013, 'paper'], ['c', .28 + i * .04, .91, .013, 'paper']]).flat(), ...span(14, i => [['c', .28, .5 + i * .0315, .013, 'paper'], ['c', .72, .5 + i * .0315, .013, 'paper']]).flat(), ['c', .5, .69, .11, 'point']], {...CENTER, orgY: .97}),
  make('archive', 'ar-mosaic', '색 모자이크', swap(MINT, 1, '#2d6f8a'), ['우수사례 모음', '현장에서 찾은 열 가지', '교육지원청'], 'main',
    span(5, j => span(8, i => box(i * .125, .56 + j * .125 * K, .125, .125, (i * 5 + j * 3) % 7 === 0 ? 'point' : 'main', [.25, .5, .75, 1][(i * 3 + j * 5) % 4]))).flat(), TOP),
  make('archive', 'ar-links', '이어진 고리', two(PLUM), ['활동 자료집', '이웃과 이웃을 잇다', '자원봉사센터'], 'main',
    span(4, i => ring(.23 + i * .18, .71, .13, 'main', .022)), CENTER),
  {
    key: 'ar-night', name: '밤과 달', group: 'archive', colors: ['#f5ecd2', '#25304f'], say: ['수필집', '잠들기 전에 쓴 글', '글벗모임'], bg: ['main', 'main'],
    front: [['c', .68, .66, .15, 'paper'], ['c', .75, .635, .135, 'main'], ['p', under(wave(.9, .015, 1, .2)), 'paper', .16]], text: {...TOP, on: 'main', font: 'myeongjo'}},
  {
    key: 'ar-label', name: '이름표 붙인 노트', group: 'archive', colors: ['#faf4ec', '#c4623f', '#8f4327'], say: ['회의록 모음', '2027년 1월 ~ 12월', '운영위원회'], bg: ['main', 'main'],
    front: [['r', 0, 0, .12, 1, 'point'], ['r', .24, .16, .64, .3, 'paper']], text: {x: .29, w: .54, y: .31, v: 'middle', on: 'paper', orgOn: 'main', size: .055}}
];

/* 모양으로 묶은 디자인 가운데 용도별 묶음에도 함께 보여 줄 것 */
const ALSO = {
  textbook: 'mint-panel side-band fine-grid',
  report: 'mint-panel two-part side-band base-block diagonal steps contour dot-fade',
  seminar: 'big-circle half-sun two-circles quarters dot-fade',
  business: 'solid diagonal steps corner-squares photo-window',
  archive: 'frame quarters one-line ridges cut-paper photo-window hanji-ink'
};
BASIC.forEach(design => { design.also = Object.keys(ALSO).filter(group => ALSO[group].split(' ').includes(design.key)); });

// 새 디자인 세트: 양면 여백과 인쇄용 대비를 먼저 설계하고, 세밀한 선·면·패턴을 배치합니다.
const SIGNATURE = [
 {key:'pr-gallery',name:'갤러리 에디션',group:'premium',say:['작품 도록','선과 색의 기록','문화예술재단'],colors:['#f5f2e9','#233e3a','#bf9e69'],bg:['paper','paper'],
  front:[['r',.075,.07,.004,.86,'main'],['r',.1,.07,.8,.004,'main'],['p',oval(.68,.7,.27,.19,35),'main'],['p',oval(.72,.74,.19,.12,-35),'point'],['r',.1,.91,.12,.007,'main']],
  back:[['r',.9,.07,.004,.86,'main'],['r',.1,.07,.8,.004,'main'],['p',oval(.23,.84,.105,.065,35),'main'],['c',.265,.86,.055,'point']],text:{...TOP,x:.15,w:.72,y:.14,orgY:.42,font:'myeongjo'}},
 {key:'pr-linework',name:'황금 비례선',group:'premium',say:['비전과 전략','2027 사업계획','전략기획본부'],colors:['#f9f4e9','#182b3a','#c6a363'],bg:['main','main'],
  front:[...span(9,i=>['l',arc(.94,.81,.17+i*.062,112,285),'point',.0025]),['r',.1,.1,.15,.005,'point']],
  back:[['r',.1,.76,.8,.002,'point'],...span(5,i=>['l',arc(.05,1,.12+i*.045,180,350),'point',.002])],text:{...TOP,on:'main',orgY:.48,w:.72,y:.16}},
 {key:'pr-monograph',name:'모노그래프',group:'premium',say:['연구 성과집','사유와 실천','연구개발원'],colors:['#f8f8f5','#32373e','#b9bdc1'],bg:['paper','paper'],
  front:[['r',.08,.49,.84,.43,'main'],...span(7,i=>['l',[[.08,.52+i*.06],[.92,.72+i*.03]],'paper',.0018]),['r',.1,.94,.8,.004,'point']],
  back:[['r',.1,.8,.8,.06,'main'],['r',.1,.88,.43,.004,'point']],text:{...TOP,orgY:.43}},
 {key:'pr-folio',name:'클래식 폴리오',group:'premium',say:['창립 기념집','기억에서 미래로','기념사업위원회'],colors:['#f9f5e9','#643a42','#b99d6a'],bg:['paper','paper'],
  front:[['l',[[.08,.06],[.92,.06],[.92,.94],[.08,.94],[.08,.06]],'main',.004],['l',[[.105,.078],[.895,.078],[.895,.922],[.105,.922],[.105,.078]],'point',.002],['p',poly(.5,.27,.047,4),'point'],['r',.32,.68,.36,.004,'point']],
  back:[['l',[[.08,.06],[.92,.06],[.92,.94],[.08,.94],[.08,.06]],'main',.004],['p',poly(.5,.85,.035,4),'point']],text:{x:.18,w:.64,y:.46,v:'middle',on:'paper',orgY:.82,align:'center',font:'myeongjo',size:.055}},
 {key:'lt-morning',name:'고요한 아침',group:'literary',say:['빛이 머무는 자리','짧은 산문집','작은글방'],colors:['#fbf6e9','#567768','#d8a679'],bg:['paper','paper'],
  front:[['c',.72,.61,.14,'point'],['p',under(wave(.76,.035,.62,.1)),'main',.55],['p',under(wave(.88,.025,.8,.45)),'main']],
  back:[['p',under(wave(.85,.02,.65,.2)),'main',.3],['c',.16,.77,.045,'point']],text:{...TOP,align:'center',font:'myeongjo',orgY:.47}},
 {key:'lt-ribbon',name:'흐르는 리본',group:'literary',say:['우리의 계절','오래 남을 이야기','문예동아리'],colors:['#fcf5ef','#8e4e60','#d3ab94'],bg:['paper','paper'],
  front:[['p',[...wave(.63,.12,.78,.1),...wave(.73,.12,.78,.1).reverse()],'main',.86],['p',[...wave(.77,.065,.8,.65),...wave(.83,.065,.8,.65).reverse()],'point',.8]],
  back:[['p',[...wave(.83,.045,.8,.2),...wave(.88,.045,.8,.2).reverse()],'main',.55]],text:{...TOP,font:'myeongjo',orgY:.43}},
 {key:'ch-grace',name:'은혜의 여백',group:'church',say:['정기총회 자료집','2027년도','교회'],colors:['#f9f7f1','#516c61','#c7a76a'],bg:['paper','paper'],
  front:[['p',[[.82,0],[1,0],[1,1],[.93,1],[.76,.57]],'main',.88],['l',wave(.81,.02,.55,.1).map(([x,y])=>[.69+x*.31,y]),'point',.006],['r',.1,.1,.13,.006,'point']],
  back:[['p',[[0,0],[.11,0],[.19,.47],[.07,1],[0,1]],'main',.7],['r',.16,.85,.17,.004,'point']],text:{...TOP,w:.61,y:.15,orgY:.86}},
 {key:'ch-light',name:'빛과 소망',group:'church',say:['말씀으로 자라는 우리','겨울 수련회','중고등부'],colors:['#f8f3ee','#485870','#be9a60'],bg:['paper','paper'],
  front:[['g',.72,.76,.47,'point',.55],['p',[[.48,.72],[.62,.72],[.62,.51],[.69,.51],[.69,.72],[.83,.72],[.83,.77],[.69,.77],[.69,.98],[.62,.98],[.62,.77],[.48,.77]],'main'],['l',[[.1,.51],[.9,.51]],'point',.003]],
  back:[['g',.2,.89,.36,'point',.35],['r',.1,.78,.8,.003,'main',.6]],text:{...TOP,align:'center',orgY:.41}},
 {key:'ed-architect',name:'배움의 구조',group:'education',say:['교육과정 운영계획','2027학년도','교육지원청'],colors:['#f4f7f8','#284d75','#b5d7ca'],bg:['paper','paper'],
  front:[...span(9,i=>['r',.07+i*.1,.87-(i%4)*.075,.07,.13+(i%4)*.075,i%3===2?'point':'main',i%2?.8:1]),['l',[[.1,.51],[.9,.51]],'main',.003]],
  back:[['r',0,.87,1,.13,'main'],['r',.1,.79,.22,.012,'point']],text:{...TOP,orgY:.43}},
 {key:'ed-mosaic',name:'컬러 모듈',group:'education',say:['학생 실습 지침서','실무와 현장을 잇다','대학교'],colors:['#f8f6f1','#306e86','#dfb56a'],bg:['paper','paper'],
  front:[...span(4,i=>span(3,j=>['r',.1+i*.205,.55+j*.12,.18,.105,(i+j)%3===1?'point':'main',.55+(i+j)%2*.45])).flat(),['r',.1,.94,.8,.006,'main']],
  back:[...span(4,i=>['r',.1+i*.2,.83,.175,.06,i%2?'point':'main',.65]),['r',.1,.93,.8,.004,'main']],text:{...TOP,orgY:.43}}
];
  /* 시그니처 에디션: 양쪽 프로그램이 같은 정규화 좌표·색·타이포그래피를 쓰는 원본 컬렉션.
     b/s는 실제 3차 베지어 면/선이며 [기본색,혼합색,비율]은 사용자 색에서 만든 중간색입니다. */
  function editorialCollection() {
    const B=(path,color,alpha=1)=>['b',path,color,alpha];
    const S=(path,color,width=.0017,alpha=1)=>['s',path,color,width,alpha];
    const R=(x,y,w,h,color,alpha=1)=>['r',x,y,w,h,color,alpha];
    const C=(x,y,r,color,alpha=1)=>['c',x,y,r,color,alpha];
    const P=(points,color,alpha=1)=>['p',points,color,alpha];
    const L=(points,color,width=.0017,alpha=1)=>['l',points,color,width,alpha];
    const mix=(a,b,t)=>[a,b,t], tint=t=>mix('paper','main',t), shade=t=>mix('main','point',t);
    const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i,n>1?i/(n-1):0));
    const frame=(x,y,w,h,color,width=.0015)=>L([[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]],color,width);
    const arch=(x,y,w,h)=>[['M',x,y+h],['L',x,y+h*.39],['C',x,y-h*.13,x+w,y-h*.13,x+w,y+h*.39],['L',x+w,y+h]];
    const oval=(cx,cy,rx,ry,angle=0)=>{
      const a=angle*Math.PI/180,k=.5522847498,rot=(x,y)=>[cx+x*Math.cos(a)-y*Math.sin(a),cy+x*Math.sin(a)+y*Math.cos(a)];
      const pts=[['M',rx,0],['C',rx,k*ry,k*rx,ry,0,ry],['C',-k*rx,ry,-rx,k*ry,-rx,0],['C',-rx,-k*ry,-k*rx,-ry,0,-ry],['C',k*rx,-ry,rx,-k*ry,rx,0],['Z']];
      return pts.map(([cmd,...coords])=>[cmd,...seq(coords.length/2,i=>rot(coords[i*2],coords[i*2+1])).flat()]);
    };
    const leaf=(x,y,dx,dy,w,color)=>{
      const nx=-dy,ny=dx,tip=[x+dx,y+dy],a=[x+dx*.31+nx*w,y+dy*.31+ny*w],b=[x+dx*.75+nx*w,y+dy*.75+ny*w],d=[x+dx*.71-nx*w*.75,y+dy*.71-ny*w*.75],e=[x+dx*.19-nx*w*.75,y+dy*.19-ny*w*.75];
      return [B([['M',x,y],['C',...a,...b,...tip],['C',...d,...e,x,y],['Z']],color),S([['M',x,y],['C',x+dx*.33+nx*.07,y+dy*.33+ny*.07,x+dx*.65,y+dy*.65,...tip]],'point',.0012,.72)];
    };
    const contour=(cx,cy,rx,ry,phase=0)=>seq(73,(_,t)=>{
      const a=t*Math.PI*2,rad=1+.065*Math.sin(3*a+phase)+.032*Math.sin(5*a-phase);
      return [cx+rx*rad*Math.cos(a),cy+ry*rad*Math.sin(a)];
    });
    const ribbon=(y,t)=>[['M',-.03,y+.11],['C',.25,y+.21,.45,y-.21,.73,y-.08],['C',.86,y-.025,.94,y+.035,1.03,y-.005+t],['L',1.03,1.01],['L',-.03,1.01],['Z']];
    const flow=(y,t)=>[['M',-.03,y+.11],['C',.25,y+.21,.45,y-.21,.73,y-.08],['C',.86,y-.025,.94,y+.035,1.03,y-.005+t]];
    const mountain=(y,a)=>[['M',0,y+.03],['C',.15,y+.02,.23,y-.19,.36,y-.125],['C',.49,y-.055,.53,y-.19,.66,y-.11],['C',.79,y-.015,.88,y-.055,1,y+a],['L',1,1],['L',0,1],['Z']];
    const template=(key,name,colors,say,bg,front,back,layout,style,reverse,also=[])=>({
      key,name,colors,say,bg,front,back,group:'premium',collection:'signature',also,
      text:{x:.105,w:.79,y:.115,v:'top',on:bg[0],end:.42,orgY:.935,size:.092,weight:700,font:'pretendard',titleLine:1.12,titleGap:-1,subScale:.31,subWeight:400,subGap:3,orgSize:.022,orgWeight:400,...layout},
      ask:c=>`앞표지: 바탕색 ${c.paper}, 주색 ${c.main}, 포인트색 ${c.point}. ${style} 제목·부제목·기관명 자리는 깨끗하게 남기고 글자는 넣지 않습니다.\n뒷표지: 동일한 팔레트와 조형의 리듬을 유지해 ${reverse} 소개 문구와 기관 로고를 놓을 정돈된 여백을 확보합니다.`
    });
    return [
      template('pr-silk','실크 — 에어리 리본',['#f7f6f0','#415f56','#c3a675'],['함께 걷는 시간','기록과 이야기','문화교육연구원'],['paper','paper'],
        [B(ribbon(.58,0),tint(.20)),B(ribbon(.65,-.03),tint(.48)),B(ribbon(.73,-.035),'main'),B(ribbon(.82,-.06),shade(.32)),B(ribbon(.94,-.04),shade(.68)),
         ...seq(19,(i,t)=>S(flow(.53+t*.208,-.015*Math.sin(t*3)),i%6===0?'point':mix('paper','main',.17+t*.42),i%6===0?.0021:.00095)),
         R(0,.94,1,.06,'main'),R(.105,.081,.11,.0028,'point')],
        [B(ribbon(.81,.02),tint(.18)),B(ribbon(.91,.01),shade(.30)),...seq(9,(i,t)=>S(flow(.79+t*.15,0),mix('paper','main',.34),.0011)),R(0,.94,1,.06,'main')],
        {font:'myeongjo',weight:700,titleGap:1,size:.103,orgY:.982,orgOn:'main',orgSize:.019},
        '아이보리 위에 부드러운 실크 리본처럼 정밀한 유선형 색면 다섯 겹을 하단에 펼칩니다. 색면 위 간격이 자연스럽게 바뀌는 19개의 아주 가는 곡선, 매트한 세이지와 브라스. 상단 42%는 여백으로 남기고 하단은 짙은 주색의 차분한 마감.','하단에 두 겹의 곡선과 더 성긴 선을 조합하고 같은 짙은 마감으로', ['archive','church']),
      template('pr-quiet-arch','아치 — 모던 건축 드로잉',['#ede6d8','#203b3b','#c7a16b'],['새로운 지평','연구성과 보고서','정책연구원'],['main','main'],
        [R(.08,.49,.84,.41,shade(.11)),B([...arch(.17,.54,.66,.35),['Z']],shade(.26)),B([...arch(.25,.58,.50,.31),['Z']],mix('main','point',.47)),B([...arch(.35,.625,.30,.265),['Z']],'main'),
         ...seq(8,(i,t)=>S(arch(.112+t*.027,.505+t*.021,.776-t*.054,.392-t*.021),mix('paper','point',.45),.0015,.78)),
         ...seq(9,(i,t)=>L([[.12+t*.76,.9],[.5+(t-.5)*.20,.81]],'point',.0011,.66)),L([[.08,.90],[.92,.90]],'point',.002),R(.10,.081,.092,.003,'point')],
        [frame(.08,.08,.84,.84,shade(.45)),...seq(8,(i,t)=>S(arch(.16+t*.037,.71+t*.01,.68-t*.074,.21-t*.01),'point',.0012,.48))],
        {on:'main',orgY:.953,orgOn:'main',size:.104,weight:700,end:.455},
        '짙은 포레스트 차콜 전면. 하단에 깊이감 있는 아치 네 개를 겹친 건축 판화, 반복되는 브라스 아치선과 정교한 원근 격자. 상단은 무늬 없는 짙은 색면, 매트한 대비.','두 개의 가는 사각 테두리와 작은 아치 드로잉을 아래에 배치해', ['report','business']),
      template('pr-linen','리넨 — 절제된 세로 조형',['#fcfaf5','#7e706b','#cdb8a6'],['기억의 온도','오래 남을 이야기','기획팀'],['paper','paper'],
        [R(.83,0,.17,1,tint(.15)),B([['M',.89,0],['C',.72,.21,.96,.43,.68,.67],['C',.57,.77,.72,.94,.60,1],['L',1,1],['L',1,0],['Z']],tint(.55)),
         B([['M',1,0],['C',.86,.33,.99,.45,.81,.74],['C',.76,.85,.87,.94,.79,1],['L',1,1],['Z']],shade(.18)),
         ...seq(14,(i,t)=>S([['M',.90+t*.10,0],['C',.75+t*.17,.24,.99+t*.03,.43,.73+t*.18,.70],['C',.66+t*.15,.82,.82+t*.09,.93,.68+t*.20,1]],mix('paper','point',.30),.0010,.86)),
         L([[.09,.08],[.09,.92]],'point',.0017),R(.12,.081,.09,.0025,'main')],
        [B([['M',0,0],['L',.12,0],['C',.26,.31,.04,.52,.17,.72],['C',.21,.84,.16,.94,.20,1],['L',0,1],['Z']],tint(.35)),...seq(6,(i,t)=>S([['M',.04+t*.06,0],['C',.21+t*.06,.31,.03+t*.06,.52,.14+t*.06,1]],'point',.0012,.7))],
        {x:.14,w:.53,y:.17,end:.57,font:'myeongjo',weight:700,size:.094,orgY:.91,orgSize:.025},
        '미색 종이 위 오른쪽 세로 32%에 걸쳐 부드러운 곡선 층과 얇은 직물결 같은 선 14개. 왼쪽은 정갈한 세로 황금비 그리드와 넓은 여백. 평면 인쇄, 반짝이는 질감 없음.','왼쪽 가장자리에 더 가볍고 여린 리넨 형태만 이어지도록', ['archive','church']),
      template('pr-horizon','지평 — 고요한 산수 판화',['#f6f2e6','#2c4a5c','#c69b65'],['미래를 여는 연구','성과와 전망','정책기획실'],['paper','paper'],
        [C(.75,.52,.092,'point'),B(mountain(.68,.01),tint(.33)),B(mountain(.77,.035),tint(.62)),
         B([['M',0,.82],['C',.26,.67,.39,.86,.61,.75],['C',.77,.66,.86,.79,1,.73],['L',1,1],['L',0,1],['Z']],'main'),
         ...seq(16,(i,t)=>S([['M',0,.83+t*.125],['C',.26,.69+t*.14,.39,.87+t*.13,.61,.77+t*.12],['C',.77,.68+t*.14,.86,.79+t*.14,1,.75+t*.14]],mix('main','paper',.25),.0012)),
         R(0,.928,1,.072,'main'),L([[.10,.088],[.90,.088]],'point',.0015)],
        [B(mountain(.89,.015),tint(.32)),B(mountain(.96,.01),'main'),R(0,.928,1,.072,'main'),C(.20,.76,.042,'point')],
        {font:'myeongjo',size:.098,orgY:.971,orgOn:'main',orgSize:.020,end:.43},
        '상단 아이보리, 하단 절반에 억제된 산수의 세 겹 실루엣과 작은 따뜻한 해. 가장 깊은 산 능선에는 정교한 판화식 가는 곡선 열여섯 줄. 사진 없이 고급 출판 일러스트처럼. 하단 짙은 띠를 남깁니다.','멀리 보이는 산 능선과 작은 해, 같은 짙은 하단으로', ['report','academic']),
      template('pr-petal','페탈 — 투명한 종이 조각',['#f9f3ef','#a9506a','#c7a7b2'],['마음의 기록','에세이와 이야기','편집부'],['paper','paper'],
        [B(oval(.66,.68,.265,.112,-37),tint(.26)),B(oval(.77,.67,.277,.126,26),tint(.45)),B(oval(.73,.77,.25,.14,-65),'point',.76),B(oval(.56,.76,.24,.119,40),'main',.82),B(oval(.75,.82,.23,.11,10),shade(.30),.90),
         ...seq(8,(i,t)=>S([['M',.41,.92],['C',.51+t*.14,.75,.72+t*.08,.72,1.015,.61+t*.12]],mix('paper','main',.38),.0012,.7)),
         C(.865,.555,.017,'main'),L([[.105,.90],[.38,.90]],'main',.0018)],
        [B(oval(.15,.88,.19,.078,35),tint(.30)),B(oval(.20,.92,.18,.09,-35),'point',.72),S([['M',0,.93],['C',.16,.77,.24,.93,.42,.92]],'main',.0014)],
        {font:'myeongjo',size:.102,weight:400,titleGap:1,orgY:.952,orgSize:.022,w:.78,end:.45},
        '아래 오른쪽에 반투명한 둥근 종이 조각 다섯 겹을 회화적인 추상 콜라주처럼 정확하게 겹칩니다. 선은 아주 섬세하게 교차하며 보조점 하나만 강조. 따뜻한 로즈와 모브, 깨끗한 제목 여백.','작은 종이 조각 두 겹과 여린 선으로', ['archive']),
      template('pr-contour','컨투어 — 정밀한 등고 지형',['#f7f5ed','#456d63','#d2aa67'],['지역과 사람','사회조사 자료집','지역연구소'],['paper','paper'],
        [P(contour(.65,.71,.357,.182,.4),tint(.25)),P(contour(.65,.71,.235,.12,.4),tint(.63)),P(contour(.65,.71,.118,.064,.4),'main'),
         ...seq(24,(i,t)=>L(contour(.65,.71,.055+t*.37,.027+t*.185,.4),i%5===0?'point':mix('main','paper',.27),i%5===0?.0022:.00105)),
         L([[.09,.46],[.91,.46]],'main',.0015),L([[.09,.915],[.91,.915]],'main',.0015)],
        [P(contour(.14,.92,.21,.10,.4),tint(.30)),...seq(11,(i,t)=>L(contour(.14,.92,.03+t*.22,.013+t*.11,.4),'main',.0011,.62)),L([[.10,.75],[.90,.75]],'point',.0015)],
        {orgY:.962,size:.11,weight:700,end:.43},
        '정교하게 인쇄한 지형 판화처럼 하단 중앙의 불규칙한 유기적 등고선 24개, 세이지의 단계적인 색면과 간격이 있는 브라스 선. 상단 그리드 안은 매우 깨끗하게 두고 아래는 가는 수평선으로 마무리.','하단 왼편의 축소된 등고선과 한 줄의 구분선으로', ['report','academic']),
      template('pr-window','윈도 — 갤러리 모노그래프',['#f8f3e9','#242c35','#b97658'],['사유의 공간','기획 전시 도록','갤러리'],['paper','paper'],
        [R(.075,.065,.85,.48,'main'),B([['M',.15,.515],['L',.15,.265],['C',.15,.055,.64,.055,.64,.265],['L',.64,.515],['Z']],shade(.44)),
         B([['M',.25,.515],['L',.25,.282],['C',.25,.125,.54,.125,.54,.282],['L',.54,.515],['Z']],'main'),
         P([[.45,.515],[.86,.515],[.86,.14],[.70,.14]],'point'),C(.73,.23,.092,tint(.14)),
         ...seq(9,(i,t)=>L([[.665+t*.019,.49],[.885,.42+t*.011]],'paper',.0011,.7)),frame(.09,.08,.82,.45,tint(.35),.0013),R(.10,.925,.16,.0034,'point')],
        [R(.10,.72,.80,.18,tint(.11)),R(.10,.72,.21,.18,'main'),P([[.31,.90],[.58,.72],[.70,.72],[.45,.90]],'point'),L([[.10,.94],[.9,.94]],'main',.0018)],
        {y:.615,end:.875,size:.092,orgY:.966,font:'myeongjo',weight:700,titleGap:1},
        '상단의 넓은 직사각 전시 작품처럼 딥차콜 아치와 테라코타 사선 조각, 작은 밝은 원을 정교하게 결합합니다. 작품 내부에만 세밀한 해칭을 넣고 하단 36%는 제목과 부제목을 위한 아이보리 편집 영역.','하단의 작은 작품 색면과 가는 구분선으로', ['archive']),
      template('pr-orbit','오르빗 — 우주적 선화',['#f0eff7','#292d52','#b2a5d4'],['배움의 궤적','대학 실습 안내서','교육학과'],['main','main'],
        [C(.66,.68,.226,shade(.20)),C(.66,.68,.178,shade(.34)),C(.66,.68,.126,shade(.49)),
         ...seq(13,(i,t)=>S(oval(.66,.68,.095+t*.255,.026+t*.062,-23+t*46),i%4===0?'paper':'point',i%4===0?.0018:.0010,.76)),
         S(oval(.66,.68,.287,.119,-32),'paper',.0025),C(.435,.580,.014,'paper'),C(.887,.790,.020,'point'),L([[.1,.908],[.9,.908]],'point',.0017)],
        [S(oval(.18,.88,.27,.09,-22),'point',.0016),S(oval(.18,.88,.20,.056,25),'point',.0012),C(.18,.88,.085,shade(.44)),L([[.1,.91],[.9,.91]],'point',.0015)],
        {on:'main',orgOn:'main',orgY:.966,titleGap:0,size:.105,weight:700,end:.40},
        '미드나이트 인디고 바탕. 하단의 작은 행성과 다차원 타원 궤도, 짧은 점 두 개, 13개 정밀한 라벤더 선. 천문 관측의 추상적 시각 언어이며 의료·기술 클립아트는 금지. 상단 글자 영역에는 아무 선도 넣지 않습니다.','작은 궤도와 원으로 정리해', ['academic','education']),
      template('pr-fold','폴드 — 조형적인 페이퍼 컷',['#fafcfc','#2e7588','#b9d7d9'],['현장 실습 지침서','보건·간호 교육','간호학과'],['paper','paper'],
        [P([[.89,0],[1,0],[1,1],[.36,1],[.68,.69],[.84,.47]],tint(.20)),
         P([[1,.25],[1,1],[.39,1],[.76,.64]],'point'),P([[1,.38],[1,.88],[.56,.95],[.84,.67]],tint(.52)),
         P([[1,.49],[1,1],[.54,1],[.78,.78]],'main'),P([[1,.73],[1,1],[.73,1],[.8,.89]],shade(.32)),
         L([[.89,0],[.84,.47],[.68,.69],[.36,1]],'main',.00135),L([[1,.38],[.84,.67],[.56,.95]],'paper',.0022),
         ...seq(10,(i,t)=>L([[.68+t*.023,.96],[.96,.78+t*.012]],'paper',.00095,.4)),R(.10,.080,.12,.0035,'main')],
        [P([[0,.60],[.22,.81],[.48,1],[0,1]],'point'),P([[0,.73],[.12,.85],[.33,1],[0,1]],tint(.56)),P([[0,.88],[.16,1],[0,1]],'main'),L([[.10,.085],[.9,.085]],'main',.0015)],
        {x:.10,w:.61,y:.155,end:.56,orgY:.90,orgSize:.025,size:.087,weight:700},
        '흰 바탕과 청록, 오른쪽 모서리를 중심으로 종이가 접히며 자연스러운 대각 구조를 이루는 정밀한 평면 색면 다섯 겹. 과장된 3D·광택 대신 절제된 톤과 얇은 구조선. 보건 교육용으로 인물과 의료 장비를 제외.','왼쪽 아래의 작은 대각 종이접기와 차분한 선으로', ['academic','medical','education']),
      template('pr-sienna','시에나 — 컨템퍼러리 콜라주',['#f5efe4','#a55f46','#38574d'],['함께 만드는 내일','사업 결과보고서','마을교육센터'],['paper','paper'],
        [R(.095,.465,.81,.423,tint(.13)),R(.095,.465,.40,.223,'main'),B([['M',.495,.465],['L',.905,.465],['L',.905,.688],['C',.65,.688,.495,.595,.495,.465],['Z']],'point'),
         B([['M',.095,.888],['L',.095,.688],['C',.395,.688,.495,.75,.495,.888],['Z']],shade(.43)),B([['M',.495,.888],['L',.495,.688],['C',.72,.688,.905,.76,.905,.888],['Z']],'main'),
         C(.295,.58,.081,'paper'),...seq(10,(i,t)=>S(oval(.70,.80,.034+t*.142,.022+t*.073,-5),'paper',.0011,.75)),
         L([[.095,.435],[.905,.435]],'point',.0018),L([[.095,.916],[.905,.916]],'point',.0018)],
        [R(.10,.80,.80,.11,tint(.17)),R(.10,.80,.20,.11,'main'),B([['M',.3,.91],['L',.3,.80],['C',.51,.80,.65,.87,.65,.91],['Z']],'point'),L([[.1,.94],[.9,.94]],'point',.0015)],
        {size:.105,weight:700,orgY:.965,end:.42,titleGap:-2},
        '테라코타와 포레스트, 아이보리의 스위스 그리드. 아래의 정확한 사각 패널 안에 네 개의 둥근 모듈을 타이트하게 조합하고 원형 여백 및 섬세한 반복선으로 판화 감각을 냅니다. 제목 배치는 왼쪽의 깨끗한 상부.','작은 모듈 띠 하나와 하단 구분선으로', ['report','education']),
      template('pr-botanic','보태닉 — 섬세한 식물 선화',['#f8f8ef','#496b51','#a4946d'],['성장하는 공동체','2027 활동 기록','공동체'],['paper','paper'],
        [B([['M',.92,.31],['C',.58,.41,.66,.53,.61,.69],['C',.55,.86,.67,.94,1,1],['L',1,.31],['Z']],tint(.12)),
         S([['M',.88,1],['C',.85,.79,.60,.60,.82,.38]],'main',.003),
         ...leaf(.835,.87,-.24,-.12,.42,tint(.59)),...leaf(.805,.79,.17,-.18,.40,'main'),...leaf(.752,.72,-.21,-.16,.40,tint(.78)),
         ...leaf(.724,.63,.22,-.15,.47,shade(.18)),...leaf(.737,.54,-.12,-.11,.48,tint(.58)),...leaf(.78,.45,.13,-.12,.44,'main'),
         S([['M',.89,1],['C',.91,.81,1,.78,1.01,.66]],'point',.0018),...seq(8,(i,t)=>C(.965-t*.082,.65+t*.032,.0045,'point',.75)),
         R(.10,.082,.077,.0025,'point')],
        [B([['M',0,.69],['C',.17,.76,.13,.88,.25,1],['L',0,1],['Z']],tint(.16)),S([['M',.14,1],['C',.10,.91,.09,.82,.06,.77]],'main',.002),...leaf(.11,.93,.18,-.09,.32,tint(.59)),...leaf(.095,.87,-.085,-.07,.34,tint(.4))],
        {font:'myeongjo',size:.097,weight:700,x:.105,w:.56,y:.17,end:.52,orgY:.90,orgSize:.025},
        '자연스러운 식물 도감의 한 줄기만 오른쪽 하단에 놓습니다. 곡선 줄기와 서로 다른 방향의 잎 여섯 장, 얇은 잎맥, 고급 세이지와 올리브 톤. 면과 선을 섬세하게 표현하고 다른 쪽은 빈 여백.','왼쪽 하단에 작고 여린 줄기와 잎 두 장으로', ['church','archive']),
      template('pr-brass','브라스 — 클래식 북 에디션',['#f5eddb','#46343c','#bd9b68'],['품격 있는 기록','정기총회 회의자료','운영위원회'],['main','main'],
        [frame(.066,.052,.868,.896,'point',.0028),frame(.083,.064,.834,.872,shade(.44),.0013),
         ...seq(10,(i,t)=>S(arch(.25+t*.013,.65+t*.012,.50-t*.026,.245-t*.008),'point',.00115,.8)),
         B(oval(.5,.15,.040,.028,0),'point'),B(oval(.5,.15,.031,.021,0),'main'),C(.5,.15,.009,'point'),
         L([[.14,.205],[.40,.205]],'point',.0013),L([[.60,.205],[.86,.205]],'point',.0013)],
        [frame(.066,.052,.868,.896,'point',.0028),frame(.083,.064,.834,.872,shade(.44),.0013),...seq(5,(i,t)=>S(arch(.36+t*.015,.74+t*.01,.28-t*.03,.145-t*.009),'point',.00115,.7)),C(.5,.115,.008,'point')],
        {font:'myeongjo',size:.097,weight:700,titleGap:2,on:'main',align:'center',y:.38,v:'middle',start:.23,end:.59,orgY:.923,orgOn:'main',orgSize:.020},
        '차분한 딥 와인 차콜 전체. 이중의 매우 가는 브라스 테두리, 상단 작은 원형의 추상 장식과 좌우 대칭선, 하단 아치식 금속 판화. 중앙 23~59% 구간은 글자가 돋보이는 빈 색면. 실제 금속광택·금박 목업은 금지.','같은 테두리와 더 작은 아치 모티프를 아래에 배치하여', ['church','business']),
      template('pr-mono-type','모노 — 타이포그래피 에디션',['#f7f7f2','#252a2c','#a0a59e'],['생각의 구조','2027 연구 노트','편집실'],['paper','main'],
        [R(0,0,.036,1,'main'),R(.11,.09,.78,.003,'main'),R(.11,.106,.20,.004,'point'),
         R(.11,.62,.78,.266,'main'),R(.12,.632,.76,.242,'main'),...seq(19,(i,t)=>L([[.14+t*.68,.65],[.14+t*.68,.86]],mix('main','paper',.15+t*.20),.0015)),R(.11,.916,.78,.002,'main')],
        [R(.10,.09,.80,.002,'point'),R(.10,.90,.80,.002,'point'),R(.10,.77,.80,.08,shade(.13))],
        {x:.11,w:.78,y:.18,end:.58,size:.135,weight:700,titleGap:-3,subScale:.25,orgY:.964,orgSize:.022},
        '오프화이트와 흑연색의 대담한 모노크롬 타이포그래피 표지. 얇은 세로 제본색, 상단의 정교한 편집 그리드, 하단에만 짙은 가로형 미세 선 패널. 제목 영역은 컬러 도형 없이 크게 비웁니다.','딥차콜 전체에 정돈된 상하 선과 작은 톤온톤 띠로', ['report','business']),
      template('pr-ink-engrave','묵 — 동양적 에칭',['#faf4e8','#414743','#a58a64'],['빛과 바람','산문과 그림','작은글방'],['paper','paper'],
        [C(.73,.51,.075,'point',.83),P([[0,.77],[.14,.72],[.24,.55],[.36,.69],[.45,.60],[.58,.77],[.74,.67],[.88,.79],[1,.70],[1,1],[0,1]],tint(.27)),
         P([[0,.84],[.16,.76],[.32,.79],[.46,.73],[.61,.85],[.74,.76],[1,.82],[1,1],[0,1]],tint(.63)),
         P([[0,.89],[.18,.84],[.37,.92],[.57,.81],[.77,.90],[1,.87],[1,1],[0,1]],'main'),
         ...seq(22,(i,t)=>S([['M',0,.872+t*.1],['C',.18,.79+t*.12,.39,.94+t*.1,.57,.80+t*.10],['C',.74,.91+t*.09,.89,.87+t*.11,1,.86+t*.1]],mix('main','paper',.29),.0011)),
         R(0,.945,1,.055,'main')],
        [P([[0,.90],[.25,.84],[.43,.89],[.67,.85],[1,.93],[1,1],[0,1]],tint(.25)),R(0,.945,1,.055,'main'),C(.14,.80,.032,'point')],
        {font:'myeongjo',size:.103,weight:400,align:'center',y:.13,end:.43,orgY:.986,orgOn:'main',orgSize:.018,titleGap:2},
        '전통 산수의 분위기를 현대 판화로 해석합니다. 따뜻한 미색 종이, 단정한 수묵 톤의 얇고 중첩된 산 능선과 낮은 해. 미세한 22개 에칭선으로 깊이를 표현하고 상단은 완전히 비웁니다.','아주 낮은 작은 산 능선과 해를 반복하고 짙은 하단 마감으로', ['archive','church']),
      template('pr-grid-form','그리드 — 바우하우스 모듈',['#f3f1e8','#283c52','#d18a53'],['변화의 방향','전략과 실행','기획조정실'],['paper','paper'],
        [R(.08,.08,.84,.0023,'main'),R(.08,.087,.25,.007,'main'),R(.08,.49,.41,.394,'main'),R(.51,.49,.41,.19,'point'),R(.51,.698,.41,.186,tint(.25)),
         B([...arch(.13,.52,.31,.345),['Z']],'paper'),B([...arch(.185,.58,.20,.285),['Z']],'main'),
         ...seq(11,(i,t)=>L([[.54,.71+t*.014],[.89,.71+t*.014]],'main',.00125)),C(.72,.585,.086,'paper'),R(.08,.918,.84,.002,'main')],
        [R(.1,.78,.25,.13,'main'),R(.37,.78,.25,.13,'point'),R(.64,.78,.26,.13,tint(.2)),R(.10,.934,.80,.002,'main')],
        {x:.08,w:.84,y:.14,end:.46,weight:700,size:.119,orgY:.969,titleGap:-2},
        '현대 바우하우스 포스터처럼 세로와 가로의 엄밀한 모듈 그리드를 아랫면에 배치합니다. 딥블루 아치, 테라코타 네모, 밝은 원, 아주 가는 가로줄이 서로 대비됩니다. 위쪽은 전문적인 제목 영역으로 비워 두며 가짜 글자 없음.','하단에 세 개의 색 모듈과 가는 선을 놓아', ['report','business','education']),
      template('pr-weave','위브 — 실크 직조 북커버',['#f6f2e9','#3d5150','#b7a07a'],['시간의 결','창립 기념집','기념사업위원회'],['paper','paper'],
        [R(.09,.09,.82,.82,tint(.10)),...seq(50,(i,t)=>L([[.09+t*.82,.09],[.09+t*.82,.91]],mix('paper','main',.18),.00105)),
         ...seq(55,(i,t)=>L([[.09,.09+t*.82],[.91,.09+t*.82]],mix('paper','main',.12),.001)),
         R(.13,.155,.74,.64,'paper'),frame(.13,.155,.74,.64,'point',.0014),R(.17,.20,.66,.0024,'point'),
         B(oval(.5,.68,.035,.027,0),'main'),B(oval(.5,.68,.025,.018,0),'paper'),frame(.09,.09,.82,.82,'main',.0017)],
        [R(.09,.09,.82,.82,tint(.1)),...seq(36,(i,t)=>L([[.09+t*.82,.09],[.09+t*.82,.91]],tint(.19),.00115)),...seq(39,(i,t)=>L([[.09,.09+t*.82],[.91,.09+t*.82]],tint(.14),.00105)),R(.15,.16,.70,.62,'paper'),frame(.15,.16,.70,.62,'point',.0014),frame(.09,.09,.82,.82,'main',.0017)],
        {x:.18,w:.64,y:.42,v:'middle',start:.24,end:.61,orgY:.765,orgSize:.021,size:.099,font:'myeongjo',align:'center',titleGap:1.5},
        '섬세한 리넨 제본의 결을 모티프로 미색의 직조 패널을 두고, 가운데에 정교한 미색 라벨과 가는 브라스 테두리를 배치합니다. 가운데 라벨은 무늬 없는 인쇄 영역. 실제 천이나 책 목업 대신 미세한 평면 선을 표현합니다.','같은 직조 패널과 넓은 중앙 소개 라벨로', ['archive','business'])
    ];
  }

export const DESIGNS = [...WHITE_COLLECTION, ...editorialCollection().map(d=>({...d,also:d.also.filter(key=>GROUPS[key])})), ...SIGNATURE, ...MORE, ...BASIC];

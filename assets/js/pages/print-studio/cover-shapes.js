// 표지에 직접 놓는 모양 모음. 화면(SVG)과 PDF가 같은 윤곽선을 쓰므로 크게 키워도 흐려지지 않습니다.
const K=.5522847498,r3=v=>Math.round(v*1000)/1000;
const path=(...p)=>p.flat(9).map(v=>typeof v==='number'?r3(v):v).join(' ');
const range=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)),rad=a=>a*Math.PI/180;
const at=(x,y,r,a)=>[x+r*Math.sin(rad(a)),y-r*Math.cos(rad(a))]; // a: 12시 방향에서 시계 방향 각도
const poly=(...p)=>path('M',p.slice(0,2),'L',p.slice(2),'Z');
const line=(...p)=>path('M',p.slice(0,2),'L',p.slice(2));
const rect=(x,y,w,h)=>poly(x,y,x+w,y,x+w,y+h,x,y+h);
const hole=(x,y,w,h)=>poly(x,y,x,y+h,x+w,y+h,x+w,y); // 반대로 감아 뚫린 자리를 만듭니다.
/** 원호. 이어 붙일 수 있게 첫 점은 lead 명령으로 시작합니다. */
function arc(x,y,r,from,to,lead='M'){
 const n=Math.max(1,Math.ceil(Math.abs(to-from)/90-1e-9)),step=(to-from)/n,k=4/3*Math.tan(rad(step)/4)*r,out=[lead,at(x,y,r,from)];
 for(let i=0;i<n;i++){const a=from+i*step,b=a+step,[x0,y0]=at(x,y,r,a),[x1,y1]=at(x,y,r,b);out.push('C',x0+k*Math.cos(rad(a)),y0+k*Math.sin(rad(a)),x1-k*Math.cos(rad(b)),y1-k*Math.sin(rad(b)),x1,y1);}
 return path(out);
}
const circle=(x,y,r)=>arc(x,y,r,0,360)+' Z',punch=(x,y,r)=>arc(x,y,r,360,0)+' Z';
const round=(x,y,w,h,r)=>path('M',x+r,y,'L',x+w-r,y,'C',x+w-r+K*r,y,x+w,y+r-K*r,x+w,y+r,'L',x+w,y+h-r,'C',x+w,y+h-r+K*r,x+w-r+K*r,y+h,x+w-r,y+h,'L',x+r,y+h,'C',x+r-K*r,y+h,x,y+h-r+K*r,x,y+h-r,'L',x,y+r,'C',x,y+r-K*r,x+r-K*r,y,x+r,y,'Z');
/** 잎·꽃잎: (x,y)에서 (dx,dy)만큼 뻗고, b는 통통한 정도 */
const leaf=(x,y,dx,dy,b=.32)=>path('M',x,y,'C',x+dx*.25-dy*b,y+dy*.25+dx*b,x+dx*.75-dy*b,y+dy*.75+dx*b,x+dx,y+dy,'C',x+dx*.75+dy*b,y+dy*.75-dx*b,x+dx*.25+dy*b,y+dy*.25-dx*b,x,y,'Z');
const leafAt=(x,y,len,a,b)=>{const [ex,ey]=at(0,0,len,a);return leaf(x,y,ex,ey,b);};
const star=(x,y,R,r,n,turn=0)=>poly(...range(n*2,i=>at(x,y,i%2?r:R,turn+i*180/n)).flat());
const hex=(x,y,r,turn=0)=>poly(...range(6,i=>at(x,y,r,turn+i*60)).flat());
const wave=(x,y,s,n,h)=>path('M',x,y,range(n,i=>['C',x+(i+.25)*s,y-h,x+(i+.25)*s,y-h,x+(i+.5)*s,y,'C',x+(i+.75)*s,y+h,x+(i+.75)*s,y+h,x+(i+1)*s,y]));
const heart=(x,y,s)=>path('M',x,y+s*.9,'C',x-s*.35,y+s*.62,x-s,y+s*.3,x-s,y-s*.25,'C',x-s,y-s*.62,x-s*.72,y-s*.82,x-s*.5,y-s*.82,'C',x-s*.25,y-s*.82,x-s*.08,y-s*.66,x,y-s*.46,'C',x+s*.08,y-s*.66,x+s*.25,y-s*.82,x+s*.5,y-s*.82,'C',x+s*.72,y-s*.82,x+s,y-s*.62,x+s,y-s*.25,'C',x+s,y+s*.3,x+s*.35,y+s*.62,x,y+s*.9,'Z');
// 한 조각은 [윤곽선, 색(0 기본·1 두 번째), 선 굵기(없으면 면)]
const F=(d,tone=0)=>[d,tone],L=(d,w,tone=0)=>[d,tone,w];
const PINK='#d46a86',GREEN='#3f7d5b',NAVY='#24405e',TEAL='#1d7a80',CORAL='#e4674f',GOLD='#e0a030',PLUM='#6a4c93';
/** 모양: [이름, 기본 색, 폭, 높이, 조각들, 처음 넣을 때 폭(mm), {open: 안쪽은 눌리지 않음, page: 면 크기에 맞춰 넣음, floor: 면 바닥에 붙여 넣음}] */
const GROUPS={
 '꽃·잎':{
  flower:['꽃',PINK,100,100,[...range(6,i=>F(leafAt(50,50,48,i*60,.24))),F(circle(50,50,8),1)],38],
  daisy:['데이지',GOLD,100,100,[...range(12,i=>F(leafAt(50,50,49,i*30,.1),1)),F(circle(50,50,13))],38],
  cherry:['벚꽃',PINK,100,100,[...range(5,i=>{const p=(r,a)=>at(50,50,r,i*72+a);return F(path('M',50,50,'C',p(18,-52),p(38,-42),p(47,-17),'L',p(40,0),'L',p(47,17),'C',p(38,42),p(18,52),50,50,'Z'),1);}),...range(5,i=>L(line(50,50,...at(50,50,19,i*72)),1.6)),...range(5,i=>F(circle(...at(50,50,21,i*72),2.6)))],38],
  bloom:['둥근 꽃',CORAL,100,100,[...range(5,i=>F(circle(...at(50,52,25,i*72),23))),F(circle(50,52,13),1)],36],
  tulip:['튤립',CORAL,70,110,[L(path('M',35,48,'C',35,70,35,90,35,108),2.6,1),F(leaf(35,106,-28,-46,.2),1),F(leaf(35,106,28,-40,.2),1),F(path('M',13,12,'C',20,14,25,18,27,24,'C',28,14,31,6,35,1,'C',39,6,42,14,43,24,'C',45,18,50,14,57,12,'C',62,36,54,56,35,56,'C',16,56,8,36,13,12,'Z'))],28],
  leaf:['잎',GREEN,60,100,[F(leaf(30,98,0,-96,.36)),L(path('M',30,98,'L',30,22),1.6,1),...[[74,15],[58,17],[42,13]].flatMap(([y,s])=>[L(line(30,y,30-s,y-s*.9),1.2,1),L(line(30,y,30+s,y-s*.9),1.2,1)])],24],
  sprig:['나뭇가지',GREEN,70,110,[L(path('M',38,109,'C',40,78,37,48,27,18),1.8),F(leaf(27,20,-7,-19,.24)),F(leaf(31,34,24,-17,.24),1),F(leaf(33,45,-24,-14,.24)),F(leaf(36,60,27,-18,.24),1),F(leaf(37,72,-29,-15,.24)),F(leaf(38.5,88,26,-15,.24),1)],32],
  sprout:['새싹',GREEN,100,90,[L(path('M',50,89,'C',50,72,50,60,50,48),3.4),F(path('M',50,50,'C',22,54,5,36,4,10,'C',32,8,50,24,50,50,'Z')),F(path('M',50,50,'C',50,24,68,8,96,10,'C',95,36,78,54,50,50,'Z'),1)],28],
  clover:['클로버',GREEN,100,110,[L(path('M',50,50,'C',53,74,60,94,72,108),3,1),...range(4,i=>{const a=i*90,p=(r,b)=>at(50,48,r,a+b);return F(path('M',50,48,'C',p(24,-58),p(48,-52),p(46,-20),'C',p(45,-8),p(40,-2),p(36,0),'C',p(40,2),p(45,8),p(46,20),'C',p(48,52),p(24,58),50,48,'Z'),i%2);})],30],
  berry:['열매 가지',CORAL,80,110,[L(path('M',40,109,'C',40,80,40,50,40,20),1.8,1),...[[40,14,8],[20,32,7],[60,38,7],[18,60,7],[62,68,7]].flatMap(([x,y,r])=>[...(x===40?[]:[L(path('M',40,y+22,'C',40,y+12,x,y+16,x,y),1.6,1)]),F(circle(x,y,r))]),F(leaf(40,100,-26,-12,.24),1),F(leaf(40,104,26,-14,.24),1)],30],
  corner:['모서리 잎',GREEN,100,100,[...[[0,84],[90,84],[45,96]].map(([a,len],i)=>F(leafAt(0,100,len,a,.16),i===2?0:1)),F(leafAt(0,100,72,22,.13)),F(leafAt(0,100,72,68,.13))],60],
  laurel:['월계 장식',GOLD,120,110,[...[-1,1].flatMap(s=>[L(path('M',60+s*4,102,'C',60+s*52,92,60+s*58,44,60+s*36,10),1.6),...range(6,i=>{const t=i/6,x=60+s*(12+44*Math.sin(t*2.35)),y=98-t*82;return [F(leafAt(x,y,21,s*(20-t*48+48),.26)),F(leafAt(x,y,19,s*(-62-t*20+18),.26),1)];}).flat()])],58],
  wreath:['화환',GREEN,120,120,[L(circle(60,60,44),1.4),...range(18,i=>{const [x,y]=at(60,60,44,i*20);return F(leafAt(x,y,19,i*20+(i%2?52:122),.26),i%2);})],70],
  tree:['나무',GREEN,90,110,[F(path('M',41,109,'L',42.5,62,'L',47.5,62,'L',49,109,'Z')),F(circle(45,38,36),1),L(path('M',45,76,'L',45,34),2.4),L(line(45,60,31,46),2),L(line(45,50,58,38),2)],32],
 },
 '도형':{
  circle:['원',GOLD,100,100,[F(circle(50,50,50))],40],
  ringline:['원 테두리',NAVY,100,100,[L(circle(50,50,49),1.4)],50,{open:1}],
  donut:['도넛',CORAL,100,100,[F(circle(50,50,50)+' '+punch(50,50,30))],42],
  circles:['겹친 원',GOLD,130,100,[F(circle(82,48,46)),L(circle(48,54,45),1.4,1)],64],
  half:['반원',CORAL,100,50,[F(arc(50,50,50,-90,90)+' Z')],50],
  quarter:['사분원',TEAL,100,100,[F(path(arc(0,100,100,0,90),'L',0,100,'Z'))],45],
  square:['사각형',NAVY,100,100,[F(rect(0,0,100,100))],36],
  squareline:['사각 테두리',NAVY,100,100,[L(rect(.8,.8,98.4,98.4),1.4)],40,{open:1}],
  roundsquare:['둥근 사각',TEAL,100,100,[F(round(0,0,100,100,20))],36],
  pill:['둥근 막대',TEAL,100,28,[F(round(0,0,100,28,14))],50],
  triangle:['삼각형',CORAL,100,87,[F(poly(50,0,100,87,0,87))],38],
  triangleline:['삼각 테두리',CORAL,100,87,[L(poly(50,1.8,98,85.8,2,85.8),1.4)],42,{open:1}],
  righttriangle:['모서리 삼각',GOLD,100,100,[F(poly(0,0,100,100,0,100))],50],
  diamond:['마름모',PLUM,100,100,[F(poly(50,0,100,50,50,100,0,50))],30],
  hexagon:['육각형',GOLD,100,115,[F(hex(50,57.5,57.5))],32],
  hexagonline:['육각 테두리',NAVY,100,115,[L(hex(50,57.5,56),1.4)],34,{open:1}],
  star:['별',GOLD,100,96,[F(star(50,53,52,21,5))],28],
  sparkle:['반짝임',GOLD,100,100,[F(path('M',50,0,'C',53,34,66,47,100,50,'C',66,53,53,66,50,100,'C',47,66,34,53,0,50,'C',34,47,47,34,50,0,'Z'))],24],
  heart:['하트',PINK,100,88,[F(heart(50,42,50))],28],
  drop:['물방울','#4d8fbf',70,100,[F(path('M',35,0,'C',50,26,70,46,70,66,'C',70,86,54,100,35,100,'C',16,100,0,86,0,66,'C',0,46,20,26,35,0,'Z'))],22],
  arch:['아치','#c98a5e',70,100,[F(path(arc(35,35,35,-90,90),'L',70,100,'L',0,100,'Z'))],36],
  moon:['초승달',NAVY,84,100,[F(path('M',60,1,'C',28,-4,0,20,0,50,'C',0,80,28,104,62,98,'C',72,96,80,90,84,84,'C',52,88,34,70,34,46,'C',34,26,44,10,60,1,'Z'))],26],
  blob:['조약돌','#8fb5a5',110,100,[F(path('M',30,8,'C',56,-8,92,2,104,30,'C',116,60,98,88,68,96,'C',38,104,6,90,1,60,'C',-3,38,10,20,30,8,'Z'))],55],
  cloud:['구름','#7fa9c9',120,72,[F(path('M',26,72,'C',10,72,0,62,0,49,'C',0,36,10,27,22,27,'C',26,10,40,0,56,0,'C',72,0,85,10,89,25,'C',107,24,120,34,120,49,'C',120,62,110,72,95,72,'Z'))],42],
  sun:['햇살',GOLD,100,100,[F(circle(50,50,22)),...range(12,i=>L(line(...at(50,50,32,i*30),...at(50,50,i%2?41:48,i*30)),3))],36],
  chevron:['화살 무늬',TEAL,100,60,[[8,0],[36,0],[64,1]].map(([x,t])=>L(line(x,4,x+26,30,x,56),7,t)),40],
  ribbon:['책갈피','#b23a48',40,120,[F(poly(0,0,40,0,40,120,20,100,0,120))],16],
  fold:['접힌 종이',NAVY,100,100,[F(poly(0,0,100,0,0,100)),F(poly(100,0,100,100,0,100),1)],45],
 },
 '선':{
  line:['직선',NAVY,100,4,[L(line(0,2,100,2),.6)],120],
  bold:['굵은 선',GREEN,100,6,[L(line(2,3,98,3),4)],40],
  double:['이중선',NAVY,100,6,[L(line(0,1.5,100,1.5),1.4),L(line(0,4.8,100,4.8),.4)],120],
  dash:['점선',NAVY,100,4,range(13,i=>L(line(i*8,2,i*8+4,2),.8)),110],
  dotline:['점줄',CORAL,100,4,range(21,i=>F(circle(1+i*4.9,2,.8))),110],
  accent:['강조선',GREEN,100,5,[L(line(0,2.5,100,2.5),.4),L(line(1,2.5,17,2.5),2)],150],
  underline:['제목 밑줄',GOLD,100,8,[L(line(0,4,42,4),.8),L(line(58,4,100,4),.8),F(poly(50,0,54,4,50,8,46,4))],60],
  ornament:['장식선',PLUM,120,24,[L(path('M',2,12,'C',22,12,30,3,42,3,'C',50,3,52,12,46,13,'C',42,14,41,9,44,8),1.2),L(path('M',118,12,'C',98,12,90,3,78,3,'C',70,3,68,12,74,13,'C',78,14,79,9,76,8),1.2),F(leaf(60,22,0,-20,.34)),F(circle(52,18,1.6),1),F(circle(68,18,1.6),1)],70],
  wave:['물결','#2f6c94',120,12,[L(wave(1,6,14.75,8,6.6),1.4)],90],
  zigzag:['지그재그',CORAL,120,12,[L(line(...range(17,i=>[2+i*7.25,i%2?10:2]).flat()),1.6)],90],
  arrow:['화살표',NAVY,100,24,[L(line(2,12,96,12),1.8),L(line(86,2.5,97,12,86,21.5),1.8)],50],
  curve:['곡선',TEAL,120,40,[L(path('M',1,36,'C',36,40,52,2,119,3),1.4),L(path('M',1,39,'C',40,44,58,9,119,10),.6,1)],120],
  bracket:['꺾쇠',GREEN,100,100,[L(line(1.5,98,1.5,1.5,98,1.5),2.6)],28,{open:1}],
  crossline:['교차 선',NAVY,100,100,[L(line(16,0,16,100),.8),L(line(0,84,100,84),.8),F(rect(16,72,12,12),1)],70,{open:1}],
  frame:['테두리',NAVY,100,141,[L(rect(.5,.5,99,140),.5)],180,{open:1,page:1}],
  frame2:['이중 테두리',GOLD,100,141,[L(rect(.6,.6,98.8,139.8),.9),L(rect(3,3,94,135),.3)],180,{open:1,page:1}],
  cornerframe:['모서리 테두리',GOLD,100,141,[[0,0,1,1],[100,0,-1,1],[100,141,-1,-1],[0,141,1,-1]].map(([x,y,a,b])=>L(line(x+a*.6,y+b*18,x+a*.6,y+b*.6,x+a*18,y+b*.6),.9)),180,{open:1,page:1}],
  arcs:['둥근 선','#4356a8',100,100,range(4,i=>L(arc(100,0,99-i*22,180,270),1.1)),64,{open:1}],
  slashes:['빗금','#8c2f45',100,100,range(5,i=>L(line(1+i*20,99,99,1+i*20),1.1)),50],
 },
 '무늬':{
  dots:['점 무늬',PINK,100,100,range(36,i=>F(circle(5+18*(i%6),5+18*Math.floor(i/6),3))),40],
  halftone:['번진 점','#4356a8',100,100,range(64,i=>[i%8,Math.floor(i/8)]).filter(([a,b])=>a+b<8).map(([a,b])=>F(circle(6+a*12.5,94-b*12.5,5.2-.55*(a+b)))),55],
  plus:['플러스',TEAL,100,100,range(25,i=>{const x=7+21.5*(i%5),y=7+21.5*Math.floor(i/5);return [L(line(x-5,y,x+5,y),2),L(line(x,y-5,x,y+5),2)];}).flat(),42],
  grid:['모눈',NAVY,100,100,range(7,i=>[L(line(2+16*i,1,2+16*i,99),.7,1),L(line(1,2+16*i,99,2+16*i),.7,1)]).flat().concat([F(rect(50,34,16,16))]),45],
  checker:['바둑판',NAVY,120,30,range(16,i=>F(rect((i%8)*15,i<8?0:15,15,15),(i%8+(i<8?0:1))%2)),90],
  hatch:['빗살','#8c2f45',110,50,range(9,i=>F(poly(i*11.5,50,i*11.5+4,50,i*11.5+18,0,i*11.5+14,0),i%3===2?0:1)),45],
  scallop:['부채 무늬',TEAL,120,40,range(3,j=>range(j===1?5:6,i=>L(arc((j===1?20:10)+i*20,40-j*10,9.4,-90,90),1.2,j===2?1:0))).flat(),100],
  triangles:['세모 줄',GOLD,120,14,range(8,i=>F(poly(i*15+1.5,14,i*15+7.5,1,i*15+13.5,14),i%2)),90],
  waves:['잔물결','#2f6c94',100,46,range(4,i=>L(wave(2,6+i*11.3,19.2,5,6),1.8,i%2)),45],
  stripes:['가로줄',NAVY,120,44,range(6,i=>F(rect(0,44-3-i*(7+i*.35),120,3-.45*i))),120],
  confetti:['작은 조각',CORAL,110,80,[F(circle(14,16,6)),F(poly(40,6,54,12,42,21)),L(circle(78,14,6),2.2,1),F(rect(92,34,10,10),1),L(line(24,46,36,34),2.6,1),F(circle(58,42,3.6)),F(poly(16,66,28,62,24,75),1),L(circle(50,68,4.6),2.2),L(line(78,58,90,70),2.6),F(circle(100,70,3.6),1)],55],
  mountains:['산','#3f5a6e',140,60,[F(poly(0,60,52,0,104,60),1),F(poly(62,60,102,17,140,60))],110],
  hills:['언덕',GREEN,140,40,[F(path('M',0,34,'C',36,34,56,2,92,3,'C',112,3,126,12,140,16,'L',140,40,'L',0,40,'Z'),1),F(path('M',0,39,'C',54,39,86,34,140,20,'L',140,40,'L',0,40,'Z'))],210,{floor:1}],
  sunrise:['해돋이','#e8893f',140,44,[F(arc(70,40,30,-90,90)+' Z'),L(line(1,41,139,41),1.4),...range(5,i=>L(line(...at(70,40,34,-60+i*30),...at(70,40,40,-60+i*30)),1.6,1))],90],
 },
 '아이콘':{
  book:['펼친 책',NAVY,120,84,[F(path('M',57,14,'C',44,2,22,0,2,4,'L',2,72,'C',22,68,44,70,57,82,'Z')),F(path('M',63,14,'C',76,2,98,0,118,4,'L',118,72,'C',98,68,76,70,63,82,'Z'),1)],32],
  books:['책꽂이',TEAL,100,90,[F(rect(4,10,20,74)),F(rect(28,20,16,64),1),F(rect(48,4,18,80)),F(poly(71,24,86,19,99,78,84,84),1),L(line(1,88,99,88),3)],28],
  pencil:['연필',GOLD,100,100,[F(poly(22,64,64,22,78,36,36,78)),F(poly(68,18,76,10,90,24,82,32),1),F(poly(18,69,31,82,8,92),1)],24],
  gradcap:['졸업모',NAVY,120,90,[F(path('M',28,44,'L',60,58,'L',92,44,'L',92,68,'C',78,82,42,82,28,68,'Z'),1),F(poly(60,4,118,30,60,56,2,30)),L(line(108,34,108,66),2.8),F(circle(108,70,5))],34],
  bulb:['전구',GOLD,80,112,[F(path('M',40,2,'C',62,2,78,18,78,39,'C',78,58,62,66,60,82,'L',20,82,'C',18,66,2,58,2,39,'C',2,18,18,2,40,2,'Z')),L(line(28,42,36,50,44,42,52,50),2.6,1),L(line(40,80,40,50),2.6,1),L(line(23,91,57,91),5),L(line(30,102,50,102),5)],22],
  building:['건물',NAVY,100,100,[F(rect(12,8,44,92)+' '+range(8,i=>hole(20+(i%2)*17,18+Math.floor(i/2)*18,10,9)).join(' ')),F(rect(60,38,30,62)+' '+range(3,i=>hole(68,48+i*16,14,8)).join(' '),1)],28],
  house:['집',CORAL,100,92,[F(path('M',50,2,'L',98,44,'L',86,44,'L',86,90,'L',60,90,'L',60,62,'L',40,62,'L',40,90,'L',14,90,'L',14,44,'L',2,44,'Z')),F(rect(40,62,20,28),1)],26],
  chart:['막대 그래프',TEAL,100,90,[F(rect(8,52,16,32),1),F(rect(32,36,16,48)),F(rect(56,22,16,62),1),F(rect(80,4,16,80)),L(line(2,88,98,88),2.6)],28],
  growth:['상승 그래프',CORAL,110,84,[L(line(3,80,36,50,58,64,104,12),5),L(line(80,8,105,8,105,34),5),...[[36,50],[58,64]].map(([x,y])=>F(circle(x,y,6),1))],30],
  globe:['지구','#2f6c94',100,100,[L(circle(50,50,47),3),L(path('M',50,3,'C',20,24,20,76,50,97,'C',80,76,80,24,50,3,'Z'),2.4,1),L(line(50,3,50,97),2.4,1),L(line(3,50,97,50),2.4,1),L(path('M',11,26,'C',34,34,66,34,89,26),2.4,1),L(path('M',11,74,'C',34,66,66,66,89,74),2.4,1)],28],
  music:['음표',PLUM,90,100,[F(path('M',28,14,'L',84,2,'L',84,20,'L',28,32,'Z')),L(line(29.5,16,29.5,82),4),L(line(82.5,6,82.5,70),4),F(path('M',31,82,'C',31,92,24,98,16,98,'C',8,98,3,93,3,86,'C',3,78,10,73,18,73,'C',26,73,31,76,31,82,'Z')),F(path('M',84,70,'C',84,80,77,86,69,86,'C',61,86,56,81,56,74,'C',56,66,63,61,71,61,'C',79,61,84,64,84,70,'Z'))],22],
  phone:['전화',GREEN,100,100,[F(path('M',22,4,'L',36,3,'C',40,3,42,6,43,10,'L',47,28,'C',48,32,46,35,43,37,'L',35,43,'C',41,54,48,61,58,66,'L',64,58,'C',66,55,69,54,73,55,'L',91,59,'C',95,60,97,63,97,67,'L',96,80,'C',95,91,88,97,77,96,'C',38,92,8,62,4,23,'C',3,12,11,5,22,4,'Z'))],20],
  pin:['위치',CORAL,76,104,[F(path('M',38,2,'C',60,2,74,18,74,38,'C',74,62,50,80,38,102,'C',26,80,2,62,2,38,'C',2,18,16,2,38,2,'Z')+' '+punch(38,38,14))],18],
  mail:['편지','#2f6c94',110,78,[F(round(1,1,108,76,8),1),L(line(6,8,55,46,104,8),3.4)],28],
  camera:['카메라',NAVY,110,86,[F(path('M',12,18,'L',30,18,'L',38,4,'L',72,4,'L',80,18,'L',98,18,'C',104,18,108,22,108,28,'L',108,74,'C',108,80,104,84,98,84,'L',12,84,'C',6,84,2,80,2,74,'L',2,28,'C',2,22,6,18,12,18,'Z')+' '+punch(55,50,24)),F(circle(55,50,16),1)],28],
  people:['사람들',TEAL,120,84,[...[[24,26,12],[96,26,12]].flatMap(([x,y,r])=>[F(circle(x,y,r),1),F(path(arc(x,70,22,-90,90),'L',x+22,82,'L',x-22,82,'Z'),1)]),F(circle(60,20,17)),F(path(arc(60,72,30,-90,90),'L',90,82,'L',30,82,'Z'))],34],
  gear:['톱니',NAVY,100,100,[F(poly(...range(8,i=>[[40,-13],[49,-9],[49,9],[40,13]].map(([r,a])=>at(50,50,r,i*45+a))).flat(2))+' '+punch(50,50,17))],24],
  clock:['시계',TEAL,100,100,[F(circle(50,50,48),1),L(circle(50,50,46.5),4),L(line(50,22,50,52,70,62),4.4)],24],
  calendar:['달력',CORAL,100,96,[F(round(2,10,96,84,8),1),F(path('M',10,10,'L',90,10,'C',95,10,98,13,98,18,'L',98,34,'L',2,34,'L',2,18,'C',2,13,5,10,10,10,'Z')),L(line(28,3,28,18),5),L(line(72,3,72,18),5),...range(8,i=>F(rect(16+(i%4)*19,46+Math.floor(i/4)*20,11,11)))],26],
  flask:['플라스크',PLUM,84,104,[F(path('M',30,8,'L',30,38,'L',5,86,'C',1,95,6,102,16,102,'L',68,102,'C',78,102,83,95,79,86,'L',54,38,'L',54,8,'Z'),1),F(path('M',20,60,'C',32,54,46,68,65,60,'L',79,86,'C',83,95,78,102,68,102,'L',16,102,'C',6,102,1,95,5,86,'Z')),L(line(24,5,60,5),6)],22],
  medal:['메달',GOLD,80,108,[F(poly(14,2,34,2,48,42,32,48),1),F(poly(66,2,46,2,32,42,48,48),1),F(circle(40,72,34)),F(star(40,73,20,8,5),1)],22],
  cup:['커피잔','#8a5a3c',110,92,[F(path('M',10,34,'L',82,34,'L',82,58,'C',82,76,70,86,54,86,'L',38,86,'C',22,86,10,76,10,58,'Z')),L(path('M',83,42,'C',100,38,106,52,99,61,'C',95,67,88,69,80,68),5),...[30,46,62].map(x=>L(path('M',x,24,'C',x-6,18,x+6,10,x,3),2.8,1))],26],
  cross:['십자가','#8a5a3c',64,100,[F(poly(26,0,38,0,38,26,64,26,64,38,38,38,38,100,26,100,26,38,0,38,0,26,26,26))],18],
  check:['체크',GREEN,100,100,[F(circle(50,50,50)),L(line(27,52,44,68,75,33),8,1)],20],
  quote:['따옴표',CORAL,100,76,[0,54].map(x=>F(path('M',x+44,0,'L',x+44,8,'C',x+30,12,x+23,20,x+22,32,'L',x+46,32,'L',x+46,76,'L',x,76,'L',x,38,'C',x,16,x+16,2,x+44,0,'Z'))),24],
  laptop:['노트북',NAVY,120,80,[F(round(16,2,88,62,6)+' '+hole(24,10,72,46)),F(rect(24,10,72,46),1),F(path('M',2,68,'L',118,68,'C',117,75,113,78,106,78,'L',14,78,'C',7,78,3,75,2,68,'Z'))],32],
  search:['돋보기',TEAL,100,100,[F(circle(40,40,32),1),L(circle(40,40,34),7),L(line(66,66,93,93),11)],24],
  plane:['비행기','#2f6c94',110,100,[F(poly(4,50,106,4,78,94,48,66)),F(poly(48,66,106,4,44,94),1)],28],
  target:['과녁',CORAL,100,100,[F(circle(50,50,49)+' '+punch(50,50,37)),F(circle(50,50,27)+' '+punch(50,50,16),1),F(circle(50,50,8))],24],
 },
};
export const SHAPES={},SHAPE_GROUPS={};
for(const [group,items] of Object.entries(GROUPS)){SHAPE_GROUPS[group]=Object.keys(items);for(const [id,[name,color,w,h,parts,size,flags]] of Object.entries(items))SHAPES[id]={name,group,color,w,h,size,...flags,parts,twoTone:parts.some(p=>p[1]===1)&&parts.some(p=>p[1]===0),stroked:parts.some(p=>p[2])};}
/** 두 번째 색을 따로 고르지 않으면 기본 색을 옅게 씁니다. */
export const softColor=(hex,t=.62)=>'#'+[1,3,5].map(i=>{const v=parseInt(hex.slice(i,i+2),16);return Math.round(v+(255-v)*t).toString(16).padStart(2,'0');}).join('');
const parsed=new Map();
/** 절대 좌표 M·L·C·Z 만 씁니다. */
function commands(d){
 if(!parsed.has(d)){
  const out=[];for(const [,c,args] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)){const v=args.trim()?args.trim().split(/\s+/).map(Number):[],size=c==='C'?6:2;if(c==='Z')out.push(['Z']);else for(let i=0;i<v.length;i+=size)out.push([c==='M'&&i?'L':c,...v.slice(i,i+size)]);}
  parsed.set(d,out);
 }
 return parsed.get(d);
}
export const shapeCenter=(l,r)=>({x:r.x+r.w*l.x/100,y:r.y+r.h*l.y/100});
/** 놓은 자리의 윤곽선(mm). 늘여도 선 굵기는 고르게 유지합니다. */
export function shapePaths(l,r){
 const s=SHAPES[l.shape],c=shapeCenter(l,r),sx=l.width/s.w,sy=l.height/s.h,cos=Math.cos(rad(l.rotate||0)),sin=Math.sin(rad(l.rotate||0));
 const map=v=>v.map((_,i)=>{const x=((i%2?v[i-1]:v[i])-s.w/2)*sx*(l.flip?-1:1),y=((i%2?v[i]:v[i+1])-s.h/2)*sy;return i%2?c.y+x*sin+y*cos:c.x+x*cos-y*sin;});
 return s.parts.map(([d,tone,w])=>({path:commands(d).map(([cmd,...v])=>[cmd,...map(v)]),color:tone?l.color2||softColor(l.color):l.color,width:w?w*Math.min(sx,sy)*(l.weight||1):0}));
}
export const pathData=p=>p.map(([c,...v])=>c+v.map(r3).join(' ')).join('');
/** 눈에 보이는 상자(mm). 곡선은 나눠서 재고 선 굵기의 절반을 더합니다. */
export function shapeBox(l,r){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(const {path:p,width} of shapePaths(l,r)){const h=width/2,add=(x,y)=>{x0=Math.min(x0,x-h);y0=Math.min(y0,y-h);x1=Math.max(x1,x+h);y1=Math.max(y1,y+h);};let px=0,py=0;
  for(const [c,...v] of p){if(c==='Z')continue;if(c==='C')for(let i=1;i<12;i++){const t=i/12,u=1-t,b=k=>u*u*u*(k?py:px)+3*u*u*t*v[k]+3*u*t*t*v[2+k]+t*t*t*v[4+k];add(b(0),b(1));}[px,py]=v.slice(-2);add(px,py);}}
 return {x:x0,y:y0,w:x1-x0,h:y1-y0};
}
export const newShape=(id,shape,face)=>{const s=SHAPES[shape];return {id,type:'shape',shape,face,color:s.color,color2:'',width:s.size,height:r3(s.size*s.h/s.w),rotate:0,flip:false,weight:1,x:50,y:50};};
/** 고르기 목록의 작은 그림 */
export function shapeThumbnail(id){
 const s=SHAPES[id],w=100,m=Math.max(s.w,s.h),scale=86/m,layer={...newShape('t',id,'front'),width:s.w*scale,height:s.h*scale};
 // 가는 선도 작은 그림에서 보이도록 조금 굵게 그립니다.
 const marks=shapePaths(layer,{x:0,y:0,w,h:w}).map(p=>`<path d="${pathData(p.path)}" fill="${p.width?'none':p.color}"${p.width?` stroke="${p.color}" stroke-width="${r3(Math.max(p.width,2))}" stroke-linecap="round" stroke-linejoin="round"`:''}/>`).join('');
 return 'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}">${marks}</svg>`);
}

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
const ellipse=(x,y,a,b)=>path('M',x,y-b,'C',x+K*a,y-b,x+a,y-K*b,x+a,y,'C',x+a,y+K*b,x+K*a,y+b,x,y+b,'C',x-K*a,y+b,x-a,y+K*b,x-a,y,'C',x-a,y-K*b,x-K*a,y-b,x,y-b,'Z');
/** 점들을 부드럽게 잇는 곡선 */
function smooth(pts,closed=false){
 const n=pts.length,p=i=>closed?pts[(i+n)%n]:pts[Math.max(0,Math.min(n-1,i))],out=['M',pts[0]];
 for(let i=0;i<(closed?n:n-1);i++){const [a,b,c,d]=[p(i-1),p(i),p(i+1),p(i+2)];out.push('C',b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6,c[0]-(d[0]-b[0])/6,c[1]-(d[1]-b[1])/6,c);}
 return path(out,closed?'Z':'');
}
// 한 조각은 [윤곽선, 색(0 기본·1 두 번째), 선 굵기(없으면 면)]
const F=(d,tone=0)=>[d,tone],L=(d,w,tone=0)=>[d,tone,w];
const PINK='#d46a86',GREEN='#3f7d5b',NAVY='#24405e',TEAL='#1d7a80',CORAL='#e4674f',GOLD='#e0a030',PLUM='#6a4c93';
/** 모양: [이름, 기본 색, 폭, 높이, 조각들, 처음 넣을 때 폭(mm), {open: 안쪽은 눌리지 않음, page: 면 크기에 맞춰 넣음, at: 붙일 자리[가로,세로 0~1], fill: 꽉 채울 방향, wrap: 감쌀 글자(all 모두, title 제목만), keep: 감쌀 때 비율 유지}] */
const GROUPS={
 '면 장식':{
  inset:['안쪽 색면','#efe3cf',100,141,[F(rect(6,6,88,129))],213,{at:[.5,.5],fill:'wh'}],
  block:['아래 색면',NAVY,100,44,[F(rect(0,0,100,44)),F(rect(0,0,100,1.6),1)],213,{at:[.5,1],fill:'w'}],
  sideband:['세로 띠',GREEN,17,141,[F(rect(0,0,13,141)),F(rect(15,0,1,141),1)],36,{at:[0,.5],fill:'h'}],
  split:['반쪽 면','#e3d5c1',50,141,[F(rect(0,0,50,141))],106,{at:[1,.5],fill:'h'}],
  slope:['사선 면',TEAL,100,62,[F(poly(0,26,100,0,100,62,0,62),1),F(poly(0,44,100,14,100,62,0,62))],213,{at:[.5,1],fill:'w'}],
  hills:['언덕',GREEN,140,40,[F(path('M',0,34,'C',36,34,56,2,92,3,'C',112,3,126,12,140,16,'L',140,40,'L',0,40,'Z'),1),F(path('M',0,39,'C',54,39,86,34,140,20,'L',140,40,'L',0,40,'Z'))],210,{at:[.5,1],fill:'w'}],
  wavebase:['물결 면','#2f6c94',100,46,[F(path('M',0,14,'C',22,-2,40,0,58,11,'C',74,21,88,20,100,9,'L',100,46,'L',0,46,'Z'),1),F(path('M',0,30,'C',20,16,38,18,56,27,'C',74,36,88,35,100,25,'L',100,46,'L',0,46,'Z'))],213,{at:[.5,1],fill:'w'}],
  curvetop:['위 곡면',CORAL,100,42,[F(path('M',0,0,'L',100,0,'L',100,24,'C',72,46,28,46,0,24,'Z'),1),F(path('M',0,0,'L',100,0,'L',100,17,'C',72,39,28,39,0,17,'Z'))],213,{at:[.5,0],fill:'w'}],
  cornercut:['모서리 사선',NAVY,70,70,[F(poly(0,0,9,0,70,61,70,70),1),F(poly(20,0,70,0,70,50))],130,{at:[1,0]}],
  diagband:['사선 띠','#a83246',100,100,[F(poly(0,58,58,0,82,0,0,82)),F(poly(0,90,90,0,95,0,0,95),1)],128,{at:[0,0]}],
  cornercircle:['모서리 원',GOLD,70,70,[F(path(arc(70,70,70,270,360),'L',70,70,'Z'),1),F(path(arc(70,70,47,270,360),'L',70,70,'Z'))],130,{at:[1,1]}],
  halfsun:['옆 반원',CORAL,45,90,[F(arc(45,45,45,180,360)+' Z')],68,{at:[1,.62]}],
  softcorner:['부드러운 면','#d99a86',80,80,[F(path('M',80,80,'L',80,1,'C',58,-3,40,6,36,22,'C',32,36,18,32,7,46,'C',-1,56,0,70,1,80,'Z'),1),F(path('M',80,80,'L',80,20,'C',66,12,53,18,50,32,'C',47,46,34,42,24,53,'C',16,61,15,72,17,80,'Z'))],140,{at:[1,1]}],
  archwindow:['아치 창','#cf9f7c',76,96,[F(path(arc(38,38,38,-90,90),'L',76,96,'L',0,96,'Z'),1),F(path(arc(38,42,28,-90,90),'L',66,96,'L',10,96,'Z'))],116,{at:[.5,1]}],
  tiles:['기하 블록',CORAL,100,50,[F(path('M',0,25,'L',0,0,arc(0,25,25,0,90,'L'),'Z')),F(circle(37.5,12.5,12.5),1),F(poly(50,25,75,0,75,25)),F(path(arc(87.5,25,12.5,-90,90),'Z'),1),F(rect(0,25,25,25),1),F(path(arc(50,50,25,270,360),'L',50,50,'Z')),F(path(arc(50,25,25,90,180),'L',50,25,'Z'),1),F(poly(75,25,100,25,75,50)),F(circle(91,41,6),1)],213,{at:[.5,1],fill:'w'}],
  facets:['삼각 조각',PLUM,80,80,[[80,80,40,80,80,40,0],[40,80,80,40,40,40,1],[80,40,40,40,80,0,1],[40,80,0,80,40,40,0],[80,0,60,20,80,20,0],[40,40,60,40,60,20,0],[0,80,20,80,20,60,1],[40,40,20,60,40,60,1]].map(v=>F(poly(...v.slice(0,6)),v[6])),130,{at:[1,1]}],
  contour:['등고선',GREEN,90,90,range(9,k=>L(smooth(range(13,i=>{const a=180+i*7.5,q=rad(i*7.5),R=(k+1.2)*9.2;return at(90,0,R*(1+.1*Math.sin(3*q+k*.35)+.05*Math.sin(7*q-k*.5)),a);})),.42,k%3===2?0:1)),145,{at:[1,0],open:1}],
  bigarcs:['큰 호',GOLD,80,80,range(7,i=>L(arc(80,80,79-i*10,270,360),i?.45:1)),140,{at:[1,1],open:1}],
  flow:['흐르는 선','#2f6c94',100,56,range(16,i=>{const k=i/15;return L(smooth(range(9,j=>{const x=j*12.5,q=x/100*Math.PI*2;return [x,28+(12-24*k)*Math.sin(q+.5)+10*k*Math.sin(q*1.5+1)+k*7-3];})),.28,i%5?1:0);}),213,{at:[.5,.93],fill:'w',open:1}],
 },
 '제목 틀':{
  tlines:['위아래 선',NAVY,130,60,[L(line(1,2,129,2),.6),L(line(1,58,129,58),.6)],130,{wrap:'all',open:1}],
  tbar:['굵은 위선',NAVY,130,60,[L(line(1.5,2,128.5,2),2.6),L(line(.5,59,129.5,59),.4)],130,{wrap:'all',open:1}],
  tthin:['얇은 틀',NAVY,130,62,[L(rect(.5,.5,129,61),.5)],130,{wrap:'all',open:1}],
  tdouble:['이중 틀',GOLD,130,62,[L(rect(.6,.6,128.8,60.8),.9),L(rect(3.4,3.4,123.2,55.2),.3)],130,{wrap:'all',open:1}],
  tround:['둥근 틀',GREEN,130,62,[L(round(.5,.5,129,61,14),.7)],130,{wrap:'all',open:1}],
  tnotch:['오목 틀',GOLD,130,62,[[1,.8],[4,.3]].map(([o,w])=>L(path('M',o+9,o,'L',130-o-9,o,arc(130-o,o,9,270,180,'L'),'L',130-o,62-o-9,arc(130-o,62-o,9,360,270,'L'),'L',o+9,62-o,arc(o,62-o,9,90,0,'L'),'L',o,o+9,arc(o,o,9,180,90,'L'),'Z'),w)),130,{wrap:'all',open:1}],
  tgap:['열린 틀',PLUM,130,66,[L(line(54,5,.5,5,.5,65,129.5,65,129.5,5,76,5),.6),F(poly(65,0,70,5,65,10,60,5)),F(circle(56.5,5,.9),1),F(circle(73.5,5,.9),1)],130,{wrap:'all',open:1}],
  tbrackets:['괄호 틀',NAVY,130,62,[L(line(13,1,1,1,1,61,13,61),1.2),L(line(117,1,129,1,129,61,117,61),1.2)],130,{wrap:'all',open:1}],
  tdiag:['대각 틀',CORAL,130,62,[L(line(1,24,1,1,36,1),1.6),L(line(129,38,129,61,94,61),1.6)],130,{wrap:'all',open:1}],
  tcorners:['모서리 점 틀',GOLD,130,62,[[0,0,1,1],[130,0,-1,1],[130,62,-1,-1],[0,62,1,-1]].flatMap(([x,y,a,b])=>[L(line(x+a*.6,y+b*15,x+a*.6,y+b*.6,x+a*22,y+b*.6),.7),F(circle(x+a*5,y+b*5,1.1))]),130,{wrap:'all',open:1}],
  tsides:['양옆 선',GOLD,150,8,[L(line(.5,4,22,4),.6),L(line(128,4,149.5,4),.6),F(poly(28,1,31,4,28,7,25,4)),F(poly(122,1,125,4,122,7,119,4))],168,{wrap:'title',open:1}],
  thex:['긴 육각 틀',TEAL,130,62,[L(poly(15,.6,115,.6,129.2,31,115,61.4,15,61.4,.8,31),.8),L(poly(17,4,113,4,125.6,31,113,58,17,58,4.4,31),.3)],140,{wrap:'all',open:1}],
  toval:['타원 틀',PINK,130,76,[L(ellipse(65,38,64.5,37.5),.8),L(ellipse(65,38,61.5,34.5),.3)],150,{wrap:'all',keep:1,open:1}],
  tcircle:['원형 틀',NAVY,100,100,[L(circle(50,50,49.4),1),L(circle(50,50,46.5),.35)],118,{wrap:'all',keep:1,open:1}],
  tarch:['아치 틀','#b07a52',100,130,[L(path(arc(50,50,49.4,-90,90),'L',99.4,129.5,'L',.6,129.5,'Z'),.8),L(path(arc(50,50,46,-90,90),'L',96,126,'L',4,126,'Z'),.3)],124,{wrap:'all',keep:1,open:1}],
  tplate:['라벨 판','#e8d9bf',130,62,[F(rect(0,0,130,62)),L(rect(3.2,3.2,123.6,55.6),.5,1)],130,{wrap:'all'}],
  tribbon:['리본','#e3bfae',140,40,[F(poly(0,10,30,10,30,40,0,40,9,25),1),F(poly(140,10,110,10,110,40,140,40,131,25),1),F(rect(18,0,104,32))],140,{wrap:'title'}],
  tbrush:['붓 자국','#f0d6c4',130,44,[F(smooth([[1,18],[14,9],[34,5],[58,6],[82,2],[106,4],[124,8],[118,13],[129,17],[122,23],[128,29],[112,35],[90,37],[66,41],[40,39],[18,42],[5,36],[11,30],[2,26]],true))],140,{wrap:'title'}],
 },
 '라인 그림':{
  lbloom:['선 꽃',CORAL,100,100,[...range(8,i=>F(leafAt(53,53,44,i*45,.2),1)),...range(8,i=>L(leafAt(49,49,46,i*45,.2),.8)),L(circle(49,49,6),.8)],58],
  lsprig:['선 가지',GREEN,80,120,[L(path('M',42,119,'C',46,84,42,50,32,20),.9),...[[32,22,24,-8],[35,38,30,52],[37,48,28,-58],[40.5,64,34,56],[41.5,76,32,-58],[43,92,32,54]].flatMap(([x,y,n,a])=>[F(leafAt(x+3,y+2,n,a,.24),1),L(leafAt(x,y,n,a,.24),.8),L(line(x,y,...at(x,y,n*.7,a)),.5)])],52],
  leuca:['유칼립투스',TEAL,80,120,[...[[40,22,9],[26,38,11],[55,42,11],[24,62,12],[59,66,12],[27,88,11],[60,92,11]].map(([x,y,r])=>F(circle(x+3,y+2,r),1)),L(path('M',44,119,'C',46,84,42,54,40,14),.9),...[[40,22,9],[26,38,11],[55,42,11],[24,62,12],[59,66,12],[27,88,11],[60,92,11]].map(([x,y,r])=>L(circle(x,y,r),.8)),...[[26,38,41,50],[55,42,41.5,54],[24,62,42.5,76],[59,66,43,80],[27,88,44,102],[60,92,44,106]].map(v=>L(line(...v),.6))],50],
  ltulip:['선 튤립',PINK,70,120,[F(path('M',17,16,'C',24,20,29,22,31,28,'C',32,17,35,9,38,3,'C',42,9,45,17,46,28,'C',48,22,53,20,60,16,'C',66,42,58,60,38,60,'C',18,60,10,42,17,16,'Z'),1),L(path('M',14,14,'C',21,18,26,20,28,26,'C',29,15,32,7,35,1,'C',39,7,42,15,43,26,'C',45,20,50,18,57,14,'C',63,40,55,58,35,58,'C',15,58,7,40,14,14,'Z'),.8),L(path('M',28,26,'C',26,40,29,50,35,58),.6),L(path('M',43,26,'C',45,40,42,50,35,58),.6),L(path('M',35,58,'C',36,80,35,100,35,119),.9),L(leaf(35,117,-26,-46,.16),.8),L(leaf(35,117,26,-38,.16),.8)],40],
  lotus:['연꽃',PINK,120,74,[...[[-80,50],[80,50],[-56,56],[56,56],[-30,62],[30,62],[0,66]].flatMap(([a,n])=>[F(leafAt(60,70,n,a,.26),1),L(leafAt(60,70,n,a,.26),.8)]),L(line(24,73,96,73),.7)],70],
  ginkgo:['은행잎',GOLD,100,110,[F(path('M',52,78,'C',34,66,12,60,3,44,'C',8,20,28,6,48,5,'C',50,14,51,20,53,28,'C',55,20,57,14,60,6,'C',80,8,96,22,99,46,'C',88,60,68,66,52,78,'Z'),1),L(path('M',50,76,'C',32,64,10,58,1,42,'C',6,18,26,4,46,3,'C',48,12,49,18,51,26,'C',53,18,55,12,58,4,'C',78,6,94,20,97,44,'C',86,58,66,64,50,76,'C',50,90,46,100,38,109),.9),...[[12,40],[22,25],[35,16],[64,17],[78,27],[88,42]].map(([x,y])=>L(path('M',50,74,'C',(50+x)/2,62,x+(50-x)*.18,y+16,x,y),.5))],46],
  barley:['보리',GOLD,60,130,[L(path('M',28,129,'C',30,92,30,60,30,24),.9),...range(7,i=>[-1,1].flatMap(s=>[F(leafAt(30,30+i*9,15,s*28,.26),1),L(leafAt(30,30+i*9,15,s*28,.26),.6),L(line(...at(30,30+i*9,15,s*28),...at(30,30+i*9,32,s*20)),.35)])).flat(),L(leafAt(30,24,15,0,.26),.6),L(line(30,9,30,1),.35),L(path('M',29.5,116,'C',34,100,44,92,56,90,'C',50,100,42,110,29.5,116,'Z'),.6)],30],
  fern:['고사리',GREEN,90,130,[L(path('M',40,129,'C',40,90,46,40,70,6),.9),...range(12,i=>{const k=i/12,u=1-k,b=(p,q,r,s)=>u*u*u*p+3*u*u*k*q+3*u*k*k*r+k*k*k*s,x=b(40,40,46,70),y=b(118,86,42,10),n=30*(1-k*.78);return [F(leafAt(x,y,n,-62+k*42,.15),i%2),F(leafAt(x,y,n,74+k*8,.15),(i+1)%2)];}).flat()],50],
  lvase:['화병과 가지','#b07a52',90,130,[F(path('M',36,78,'C',38,86,24,92,24,108,'C',24,120,32,128,46,128,'C',60,128,68,120,68,108,'C',68,92,54,86,56,78,'Z'),1),L(path('M',33,76,'C',35,84,21,90,21,106,'C',21,118,29,126,43,126,'C',57,126,65,118,65,106,'C',65,90,51,84,53,76,'Z'),.9),L(path('M',43,76,'C',43,56,38,30,30,8),.8),L(path('M',46,76,'C',50,58,58,44,72,32),.8),...[[30,10,14,-20],[33,22,20,-72],[36,32,20,44],[39,46,20,-68],[42,60,18,-62],[72,32,14,50],[64,38,16,-10],[58,45,17,92],[52,55,15,-8]].flatMap(([x,y,n,a],i)=>i%2?[L(leafAt(x,y,n,a,.24),.7)]:[F(leafAt(x,y,n,a,.24),1),L(leafAt(x,y,n,a,.24),.7)])],56],
  feather:['깃털','#4f6d8a',60,130,[F(path('M',22,108,'C',4,84,8,34,46,3,'C',62,40,52,90,26,108,'Z'),1),L(path('M',18,106,'C',0,82,4,32,42,1,'C',58,38,48,88,22,106,'Z'),.8),L(path('M',12,129,'C',20,96,28,50,42,2),.9),...range(8,i=>{const y=88-i*10,x=22+i*2.2;return [L(line(x,y,x-13+i*.7,y-9),.45),L(line(x+.6,y-2,x+16-i*.5,y-13),.45)];}).flat()],32],
  butterfly:['나비',PLUM,120,92,[...[-1,1].flatMap(s=>{const p=(x,y)=>[60+s*x,y],up=(d)=>path('M',p(3+d,40+d),'C',p(12+d,12+d),p(36+d,-2+d),p(53+d,5+d),'C',p(60+d,18+d),p(46+d,44+d),p(4+d,48+d),'Z'),dn=(d)=>path('M',p(4+d,50+d),'C',p(26+d,46+d),p(43+d,54+d),p(40+d,70+d),'C',p(35+d,88+d),p(14+d,84+d),p(3+d,56+d),'Z');return [F(up(2),1),F(dn(2),1),L(up(0),.8),L(dn(0),.8),L(path('M',p(5,44),'C',p(18,30),p(32,18),p(46,12)),.45),L(path('M',p(5,46),'C',p(20,40),p(34,32),p(46,24)),.45),L(path('M',p(5,53),'C',p(16,58),p(26,64),p(33,72)),.45),L(path('M',p(1,36),'C',p(4,24),p(10,16),p(16,12)),.6)];}),F(ellipse(60,50,2,17))],60],
  gulls:['새',NAVY,110,60,[[30,36,1],[74,20,.8],[86,46,.55]].map(([x,y,k])=>L(path('M',x-28*k,y-8*k,'C',x-18*k,y-18*k,x-6*k,y-12*k,x,y,'C',x+6*k,y-14*k,x+18*k,y-20*k,x+28*k,y-12*k),1)),60],
  lmount:['선 산','#3f5a6e',150,76,[F(circle(108,20,14),1),L(path('M',1,75,'L',42,20,'L',56,38,'L',64,28,'L',100,75),.9),L(path('M',76,45,'L',96,30,'L',149,75),.9),L(line(42,20,46,36,40,44,48,56),.5),L(line(96,30,98,42,106,48),.5),L(line(1,75,149,75),.7)],110],
  seasun:['해와 바다',CORAL,120,80,[F(path(arc(60,42,30,-90,90),'Z'),1),L(arc(56,42,30,-90,90),.9),...[[4,116,42],[18,102,49],[10,82,56],[34,112,56],[26,94,63],[40,76,70],[52,68,77]].map(([a,b,y])=>L(line(a,y,b,y),.8))],84],
  moonlight:['달빛',NAVY,100,100,[F(path('M',58,8,'C',24,6,10,30,12,54,'C',14,80,40,96,70,86,'C',46,82,34,66,34,46,'C',34,28,43,15,58,8,'Z'),1),L(path('M',54,4,'C',20,2,6,26,8,50,'C',10,76,36,92,66,82,'C',42,78,30,62,30,42,'C',30,24,39,11,54,4,'Z'),.8),...[[72,26,9],[86,52,6],[60,50,5]].map(([x,y,r])=>F(star(x,y,r,r*.24,4))),F(circle(80,14,1.3)),F(circle(74,64,1.3)),F(circle(92,34,1))],48],
  stones:['돌탑','#6b7c78',100,110,[[50,96,44,12],[47,74,34,11],[53,54,26,10],[49,36,18,8],[52,22,11,6]].flatMap(([x,y,a,b])=>[F(ellipse(x+2,y+1.5,a,b),1),L(ellipse(x,y,a,b),.8)]),44],
 },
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
  sunrise:['해돋이','#e8893f',140,44,[F(arc(70,40,30,-90,90)+' Z'),L(line(1,41,139,41),1.4),...range(5,i=>L(line(...at(70,40,34,-60+i*30),...at(70,40,40,-60+i*30)),1.6,1))],90],
 },
};
// 새 목록은 인쇄용 편집 디자인에 맞춘 장식만 제공합니다. 예전 ID는 저장 파일 렌더링을 위해 아래에서 유지합니다.
const EDITORIAL_GROUPS={
 '편집 프레임':{
  'ed-editorial-frame':['에디토리얼 이중 프레임',NAVY,100,141,[L(rect(0,0,100,141),.55),L(rect(2,2,96,137),.25,1)],195,{page:1,open:1}],
  'ed-corner-keys':['절제된 코너 프레임',NAVY,100,141,[L(path('M',0,16,'L',0,0,18,0,'M',82,0,'L',100,0,100,16,'M',100,125,'L',100,141,82,141,'M',18,141,'L',0,141,0,125),1),L(path('M',3,12,'L',3,3,13,3,'M',87,3,'L',97,3,97,12,'M',97,129,'L',97,138,87,138,'M',13,138,'L',3,138,3,129),.45,1)],195,{page:1,open:1}],
  'ed-arch-frame':['아치 갤러리 프레임',PLUM,100,141,[L(path('M',1,140,'L',1,50,'C',1,-15,99,-15,99,50,'L',99,140,'Z'),.7),L(line(13,133,87,133),.8,1)],195,{page:1,open:1}],
  'ed-index-frame':['인덱스 편집 테두리',TEAL,100,141,[L(rect(0,0,100,141),.55),F(rect(0,0,20,2.4),1),F(rect(98,115,2,26),1)],195,{page:1,open:1}],
  'ed-offset-frame':['엇갈린 라인 프레임',NAVY,100,141,[L(path('M',0,136,'L',0,0,93,0,'M',100,5,'L',100,141,7,141),.75),L(path('M',4,131,'L',4,4,91,4,'M',96,10,'L',96,137,9,137),.35,1)],195,{page:1,open:1}],
  'ed-catalog-frame':['도록 마운트 프레임','#70665d',100,141,[L(rect(0,0,100,141),.4),L(rect(5,5,90,116),.6,1),L(line(5,132,95,132),.4)],195,{page:1,open:1}],
 },
 '타이틀 포인트':{
  'ed-title-frame':['타이틀 더블 라인',NAVY,120,46,[L(rect(0,0,120,46),.65),L(line(5,4,115,4),.35,1),L(line(5,42,115,42),.35,1)],112,{wrap:'all',open:1}],
  'ed-title-brackets':['타이틀 브래킷',TEAL,120,46,[L(path('M',16,0,'L',0,0,0,46,16,46,'M',104,0,'L',120,0,120,46,104,46),1.1),F(rect(0,0,5,2),1),F(rect(115,44,5,2),1)],110,{wrap:'all',open:1}],
  'ed-title-rules':['여백형 상하 구분선',NAVY,120,44,[L(line(0,0,120,0),.65),L(line(0,44,120,44),.65),F(rect(0,0,24,2),1),F(rect(96,42,24,2),1)],115,{wrap:'all',open:1}],
  'ed-title-arch':['아치 타이틀 장식',GOLD,120,64,[L(path('M',0,64,'L',0,44,'C',0,-14,120,-14,120,44,'L',120,64),.7),L(line(34,59,86,59),.5,1)],114,{wrap:'all',open:1}],
  'ed-title-dash':['장절 구분 에디션',NAVY,100,12,[F(rect(0,5,27,2)),L(line(32,6,100,6),.7,1),F(circle(50,6,2))],100],
  'ed-label-tab':['간결한 라벨 띠',PLUM,100,19,[L(round(0,0,100,19,3),.65),F(rect(5,4,4,11),1),L(line(91,5,91,14),.75)],75,{open:1}],
 },
 '곡선·리본':{
  'ed-flow-base':['새틴 플로우 하단',TEAL,140,42,[F(path('M',0,32,'C',43,32,66,5,106,6,'C',123,6,132,13,140,12,'L',140,42,0,42,'Z')),F(path('M',0,40,'C',44,38,76,26,112,19,'C',126,17,133,23,140,24,'L',140,42,0,42,'Z'),1)],213,{at:[.5,1],fill:'w'}],
  'ed-ribbon-side':['세로 트위스트 리본',PLUM,48,141,[F(path('M',48,0,'L',32,0,'C',-18,38,67,88,24,141,'L',48,141,'Z')),F(path('M',48,0,'L',39,0,'C',15,42,58,102,36,141,'L',48,141,'Z'),1)],66,{at:[1,.5],fill:'h'}],
  'ed-silk-corner':['실크 코너 곡면',CORAL,100,100,[F(path('M',100,0,'C',94,51,39,69,0,100,'L',100,100,'Z')),F(path('M',100,28,'C',81,72,44,91,25,100,'L',100,100,'Z'),1)],130,{at:[1,1]}],
  'ed-thread-wave':['실선 오버레이 웨이브',NAVY,120,48,range(9,i=>L(path('M',0,5+i*3.6,'C',33,0+i*3.6,47,41+i*.5,78,29+i*1.2,'C',92,24+i*1.7,104,14+i*2.4,120,14+i*2.4),.55,i%3===0?0:1)),124,{open:1}],
  'ed-orbit-rings':['가느다란 궤도',NAVY,100,74,range(7,i=>L(ellipse(50,37,49-i*5.5,36-i*3.5),.5,i%2)),100,{open:1}],
  'ed-paper-knot':['폴디드 페이퍼 매듭',TEAL,100,80,[F(path('M',1,40,'C',25,-9,69,-9,99,40,'C',73,17,28,65,1,40,'Z')),F(path('M',1,40,'C',28,15,74,66,99,40,'C',70,89,25,89,1,40,'Z'),1)],78],
 },
 '모서리·색면':{
  'ed-mosaic-stamp':['모듈 컬러 스탬프',NAVY,100,100,[F(rect(0,0,100,100)),F(poly(0,100,100,0,100,100),1),F(circle(28,28,17),1)],65],
  'ed-pane-corner':['컬러 패널 모서리',TEAL,100,100,[F(rect(48,0,52,100)),F(rect(0,63,48,37),1),F(rect(0,0,22,27))],112,{at:[1,1]}],
  'ed-diagonal-fold':['폴드 에디션 모서리',NAVY,100,100,[F(poly(0,100,100,0,100,100)),F(poly(34,100,100,34,100,100),1),L(line(21,100,100,21),.65)],114,{at:[1,1]}],
  'ed-index-edge':['색인형 사이드 탭',PLUM,16,141,[F(rect(0,0,6,141)),F(rect(6,12,10,28),1),F(rect(6,64,7,24)),F(rect(6,111,10,18),1)],25,{at:[0,.5],fill:'h'}],
  'ed-arch-panels':['아치 블록 콜라주',CORAL,120,56,[F(path(arc(29,29,28,-90,90),'L',57,56,1,56,'Z')),F(path(arc(87,29,28,-90,90),'L',115,56,59,56,'Z'),1),F(rect(25,43,8,13),1)],118,{at:[.5,1]}],
  'ed-print-foot':['하단 인쇄 마감띠',NAVY,100,12,[F(rect(0,0,100,12)),F(rect(0,0,32,2.2),1)],213,{at:[.5,1],fill:'w'}],
 },
 '섬세한 선화':{
  'ed-petalmark':['페탈 콜라주',PLUM,100,100,[F(leaf(50,50,-46,-46,.24)),F(leaf(50,50,46,46,.24)),F(leaf(50,50,46,-46,.24),1),F(leaf(50,50,-46,46,.24),1)],76],
  'ed-botanical':['보태니컬 가지 선화',GREEN,100,104,[L(path('M',16,104,'C',39,78,50,48,83,0),1),...range(6,i=>L(leaf(24+i*9,86-i*12,i%2?27:-20,-25,.27),.85,i%2))],79,{open:1}],
  'ed-contours':['지형도 등고선 패널',GREEN,100,100,range(11,i=>L(smooth(range(19,j=>{const a=j*Math.PI/18,r=4+i*4.1;return [50+(r+2*Math.sin(j*.7+i*.4))*Math.cos(a),50+(r+2*Math.cos(j*.8+i*.3))*Math.sin(a)];})),.65,i%3===0?0:1)),112,{open:1}],
  'ed-music-staff':['리듬 오선 흐름',NAVY,120,66,[...range(5,i=>L(path('M',0,13+i*8,'C',36,-2+i*8,71,28+i*8,120,14+i*8),.65)),F(circle(44,28,4),1),F(circle(85,39,4),1),L(line(48,28,48,5),.8,1),L(line(89,39,89,16),.8,1)],105,{open:1}],
  'ed-architecture':['건축 도면 라인',NAVY,100,100,[L(path('M',8,92,'L',8,28,50,4,92,28,92,92,8,92,'M',8,28,'L',50,50,92,28,'M',50,50,'L',50,92),.9),L(path('M',19,84,'L',19,38,50,20,81,38,81,84,'M',19,56,'L',50,73,81,56),.5,1)],70,{open:1}],
  'ed-sunburst':['정제된 광선 선화',GOLD,100,100,[L(circle(50,50,24),.7),...range(32,i=>L(line(...at(50,50,29,i*11.25),...at(50,50,i%2?38:49,i*11.25)),.55,i%2))],80,{open:1}],
 },
 '패턴·텍스처':{
  'ed-dots-matrix':['도트 그라데이션 행렬',TEAL,100,80,range(80,i=>F(circle(5+10*(i%10),8+9*Math.floor(i/10),.7+(i%10)*.24),i%4===0?1:0)),100],
  'ed-grid-lines':['그래픽 그리드 패널',NAVY,100,100,[...range(11,i=>L(line(i*10,0,i*10,100),.42,i%5===0?0:1)),...range(11,i=>L(line(0,i*10,100,i*10),.42,i%5===0?0:1))],104,{open:1}],
  'ed-deco-fan':['아르데코 부채 패턴',GOLD,100,56,range(11,i=>L(arc(50,55,5+4.45*i,-90,90),.65,i%2)),100,{open:1}],
  'ed-crosshatch':['사선 인그레이빙',NAVY,100,100,range(19,i=>L(line(Math.max(0,i*10-100),Math.min(100,i*10),Math.min(100,i*10),Math.max(0,i*10-100)),.55,i%3===0?0:1)),100,{open:1}],
  'ed-horizon':['평행 파장 패턴',TEAL,120,70,range(12,i=>L(wave(0,5+i*5,40,3,2.4),.48,i%3===0?0:1)),114,{open:1}],
  'ed-microtiles':['마이크로 모듈 패턴',PLUM,100,80,range(20,i=>{const x=5+i%5*20,y=5+Math.floor(i/5)*20;return F(i%3===0?rect(x,y,10,10):i%3===1?circle(x+5,y+5,5):poly(x,y+10,x+10,y,x+10,y+10),i%2);}),96],
 },
 '책등·마감':{
  'ed-colophon':['콜로폰 구분 마크',NAVY,100,24,[L(line(0,12,40,12),.8),L(line(60,12,100,12),.8),F(poly(50,4,58,12,50,20,42,12),1)],70],
  'ed-spine-ticks':['책등 에디션 라인',NAVY,100,22,[F(rect(0,1,100,6)),F(rect(0,11,100,3),1),L(line(0,21,100,21),.6)],55],
  'ed-spine-mark':['미니 에디션 인장',PLUM,100,100,[L(circle(50,50,47),1.5),F(poly(50,17,83,50,50,83,17,50),1),F(circle(50,50,12))],24],
  'ed-page-marker':['책장 포인트 마크',TEAL,100,100,[F(poly(0,0,100,0,100,70,50,100,0,70)),F(poly(12,12,88,12,88,64,50,86,12,64),1)],22],
  'ed-endline':['판권용 이중 마감선',NAVY,100,12,[L(line(0,3,100,3),.8),L(line(0,9,100,9),.4,1)],100],
  'ed-folio':['폴리오 넘버 프레임',GOLD,60,60,[L(circle(30,30,27),1),L(path('M',30,0,'L',30,8,'M',60,30,'L',52,30,'M',30,60,'L',30,52,'M',0,30,'L',8,30),1.3,1)],28,{open:1}],
 },
};
export const SHAPES={},SHAPE_GROUPS={};
function register(groups,visible){
 for(const [group,items] of Object.entries(groups)){
  if(visible)SHAPE_GROUPS[group]=Object.keys(items);
  for(const [id,[name,color,w,h,parts,size,flags]] of Object.entries(items))SHAPES[id]={name,group,color,w,h,size,...flags,parts,twoTone:parts.some(p=>p[1]===1)&&parts.some(p=>p[1]===0),stroked:parts.some(p=>p[2])};
 }
}
register(GROUPS,false);
export const LEGACY_SHAPE_IDS=Object.freeze(Object.keys(SHAPES));
register(EDITORIAL_GROUPS,true);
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
/**
 * 면 장식이 붙을 자리와 크기(mm). 뒷표지에서는 좌우를 뒤집어 앞표지와 마주 보게 합니다.
 * @param area 도련을 포함한 면
 */
export function edgePlacement(id,area,mirror=false){
 const s=SHAPES[id],fill=s.fill||'',k=fill.includes('w')?area.w/s.w:fill?area.h/s.h:Math.min(area.w/213,area.h/297)*s.size/s.w;
 const w=fill==='wh'?area.w:s.w*k,h=fill==='wh'?area.h:Math.min(s.h*k,area.h*.75+(fill==='h'?area.h:0)),left=mirror?1-s.at[0]:s.at[0];
 return {width:w,height:h,flip:mirror,cx:area.x+w/2+(area.w-w)*left,cy:area.y+h/2+(area.h-h)*s.at[1]};
}
/** 제목 틀이 글자 상자(mm)를 사방 여백을 두고 한가운데에 감싸는 자리 */
export function wrapPlacement(id,box,face,margin){
 const s=SHAPES[id],k=Math.min(1,face.w/210),top=face.w-2*margin,w=Math.min(top,Math.max(s.size*k,box.w+28*k)),cx=box.x+box.w/2,cy=box.y+box.h/2;
 return {width:w,height:s.wrap==='title'||s.keep?s.h*w/s.w:Math.max(box.h+26*k,34*k),cx,cy};
}
/** 고르기 목록의 작은 그림. 면 장식은 표지에 붙은 모습으로 보여 줍니다. */
export function shapeThumbnail(id,colors={}){
 const s=SHAPES[id],w=100,box={x:0,y:0,w,h:w},scale=86/Math.max(s.w,s.h),layer={...newShape('t',id,'front'),width:s.w*scale,height:s.h*scale,...colors};
 let page='',least=id.startsWith('ed-')?.75:['라인 그림','제목 틀'].includes(s.group)?1.1:2;
 if(s.at){const area={x:18,y:5,w:64,h:90},p=edgePlacement(id,area);Object.assign(layer,{width:p.width,height:p.height,x:p.cx,y:p.cy});least=.7;page='<clipPath id="p"><rect x="18" y="5" width="64" height="90"/></clipPath><rect x="17.5" y="4.5" width="65" height="91" fill="#fff" stroke="#c3ccd4"/>';}
 // 가는 선도 작은 그림에서 보이도록 조금 굵게 그립니다.
 const marks=shapePaths(layer,box).map(p=>`<path d="${pathData(p.path)}" fill="${p.width?'none':p.color}"${p.width?` stroke="${p.color}" stroke-width="${r3(Math.max(p.width,least))}" stroke-linecap="round" stroke-linejoin="round"`:''}/>`).join('');
 return 'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}">${page}<g${page?' clip-path="url(#p)"':''}>${marks}</g></svg>`);
}

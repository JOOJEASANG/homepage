// 기본 표지 디자인. 흰 바탕에 선과 도형 포인트만 둡니다.
// 자른 뒤 크기(mm)에 맞춰 그리므로 가로 책에서도 원과 도형이 찌그러지지 않습니다.
export const DESIGN_GROUPS={
 '선':{line:'초록 선',band:'남색 띠',rings:'둥근 선',wave:'물결 선',cross:'교차 선',bracket:'꺾쇠 선',double:'위아래 선',slash:'빗금 선',side:'옆 세로선',underline:'제목 밑줄',arc:'큰 곡선',steps:'계단 선',grid:'모눈 선',ribbon:'사선 띠',loop:'고리 선',horizon:'수평선'},
 '도형':{corner:'주황 코너',wedge:'청록 사선',circles:'겹친 원',blocks:'도형 조각',half:'반원',quarter:'사분원',squares:'겹친 사각',triangle:'겹친 삼각',diamond:'마름모',hexagon:'육각형',moon:'초승달',pill:'둥근 막대',mountain:'산',hill:'언덕',sun:'해돋이',leaf:'나뭇잎',petal:'꽃잎',fold:'접힌 종이',chevron:'화살',stack:'층층 띠',ring:'도넛',tag:'책갈피',arch:'아치'},
 '무늬':{dots:'점 무늬',dotline:'점선',plus:'플러스',confetti:'작은 조각',halftone:'번진 점',scallop:'부채 무늬',zigzag:'지그재그',checker:'체크',hatch:'빗살',triangles:'세모 줄',wavelets:'잔물결'},
};
export const DESIGN_NAMES=Object.assign({},...Object.values(DESIGN_GROUPS));
const E=15,K=.5522847498; // E: 도련 밖까지 넉넉히 이어 그리는 길이
const r3=v=>Math.round(v*1000)/1000,path=parts=>parts.map(p=>typeof p==='string'?p:r3(p)).join(' ');
const fill=(d,color)=>({d,fill:color}),stroke=(d,color,width)=>({d,stroke:color,width:r3(width)});
const rect=(x,y,w,h)=>path(['M',x,y,'H',x+w,'V',y+h,'H',x,'Z']);
const poly=(...points)=>path(['M',...points.slice(0,2),'L',...points.slice(2),'Z']);
const circle=(x,y,r)=>path(['M',x+r,y,'C',x+r,y+K*r,x+K*r,y+r,x,y+r,'C',x-K*r,y+r,x-r,y+K*r,x-r,y,'C',x-r,y-K*r,x-K*r,y-r,x,y-r,'C',x+K*r,y-r,x+r,y-K*r,x+r,y,'Z']);
/** 앞표지와 뒷표지 그림. W·H는 자른 뒤 크기, u는 A4 폭을 210으로 본 단위 길이 */
const designs={
 line:(W,H,u,back)=>[...(back?[]:[fill(rect(W/2-14*u,H*.21,28*u,2.4*u),'#1f7a5a')]),fill(rect(20*u,H-33*u,W-40*u,.6*u),'#1f7a5a'),fill(rect(back?W-48*u:20*u,H-34.2*u,28*u,3*u),'#1f7a5a')],
 band:(W,H,u,back)=>[fill(rect(back?W-19*u:12*u,-E,7*u,H+2*E),'#1f3a5f'),fill(rect(back?W-22.7*u:21.5*u,-E,1.2*u,H+2*E),'#8fb0d3')],
 corner:(W,H,u,back)=>{
  // 앞은 오른쪽 위, 뒤는 왼쪽 아래 모서리
  const tri=(leg,color)=>fill(back?poly(-E,H-leg-E,leg+E,H+E,-E,H+E):poly(W-leg-E,-E,W+E,-E,W+E,leg+E),color),big=(back?24:50)*u;
  return [tri(big+9*u,'#efc3a6'),tri(big+6.5*u,'#ffffff'),tri(big,'#d9703a')];
 },
 wedge:(W,H,u,back)=>{
  const x=v=>back?W-v:v,at=(rise,v)=>H-rise*u*v/W;
  return [fill(poly(x(0),H,x(W+E),at(41,W+E),x(W+E),at(34,W+E)),'#b9dcdc'),fill(poly(x(0),H,x(W+E),at(32,W+E),x(W+E),H+E,x(0),H+E),'#1d7a80')];
 },
 rings:(W,H,u,back)=>{
  const [x,y]=back?[0,H]:[W,0],radii=back?[16,28]:[22,36,50,64];
  return radii.map(r=>stroke(circle(x,y,r*u),'#4356a8',.7*u));
 },
 circles:(W,H,u,back)=>back?[fill(circle(34*u,H-38*u,9*u),'#f0b252'),stroke(circle(42*u,H-34*u,14*u),'#2b3a55',.8*u)]
  :[fill(circle(W-46*u,H-56*u,34*u),'#f0b252'),stroke(circle(W-68*u,H-46*u,34*u),'#2b3a55',.8*u)],
 dots:(W,H,u,back)=>{
  const n=back?3:5,at=i=>(18+8*i)*u;
  return Array.from({length:n*n},(_,k)=>{const x=at(k%n),y=at(Math.floor(k/n));return fill(circle(back?x:W-x,back?H-y:y,1.1*u),'#b8406a');});
 },
 wave:(W,H,u,back)=>Array.from({length:5},(_,i)=>{
  const x=v=>back?W-v:v,t=i/4,mix=(a,b)=>Math.round(a+(b-a)*t).toString(16).padStart(2,'0'),y=H-22*u-i*1.4*u;
  return stroke(path(['M',x(-E),y,'C',x(W*.32),y-(34-3*i)*u,x(W*.62),y+(20-6*i)*u,x(W+E),H-(20+7*i)*u]),'#'+mix(24,132)+mix(108,196)+mix(140,214),.7*u);
 }),
 blocks:(W,H,u,back)=>{
  // 사분원, 원, 삼각형 세 조각만 나란히
  const s=24*u,y=H-22*u-s,x=back?W-22*u-s:22*u,quarter=fill(path(['M',x,y+s,'V',y,'C',x+K*s,y,x+s,y+s-K*s,x+s,y+s,'Z']),'#24405e');
  return back?[quarter]:[quarter,fill(circle(x+1.5*s,y+s/2,s/2),'#e4674f'),fill(poly(x+2*s,y+s,x+3*s,y,x+3*s,y+s),'#cfd8de')];
 },
 cross:(W,H,u,back)=>{
  const x=back?W-26*u:26*u,y=H-44*u;
  return [fill(rect(x-.35*u,-E,.7*u,H+2*E),'#3a4452'),fill(rect(back?-E:x,y-.35*u,back?x+E:W+E-x,.7*u),'#3a4452'),...(back?[]:[fill(rect(x,y-9*u,9*u,9*u),'#c94b45')])];
 },
};
const range=(n,fn)=>Array.from({length:Math.max(1,n)},(_,i)=>fn(i));
/** 나뭇잎·꽃잎: (x,y)에서 (dx,dy)만큼 뻗는 모양. b는 통통한 정도 */
const leaf=(x,y,dx,dy,b=.32)=>path(['M',x,y,'C',x+dx*.25-dy*b,y+dy*.25+dx*b,x+dx*.75-dy*b,y+dy*.75+dx*b,x+dx,y+dy,'C',x+dx*.75+dy*b,y+dy*.75-dx*b,x+dx*.25+dy*b,y+dy*.25-dx*b,x,y,'Z']);
const dome=(x,y,r,close='Z')=>path(['M',x-r,y,'C',x-r,y-K*r,x-K*r,y-r,x,y-r,'C',x+K*r,y-r,x+r,y-K*r,x+r,y,...(close?[close]:[])]);
// 아래 디자인은 앞표지 기준으로 그리고 뒷표지는 좌우를 뒤집습니다. k: 뒷표지에서 작아지는 단위 길이
const mirroredDesigns={
 bracket:(W,H,u,back)=>{const a=18*u,len=(back?18:28)*u,c='#1f7a5a',w=1.6*u,end=stroke(path(['M',W-a-len,H-a,'H',W-a,'V',H-a-len]),c,w);return back?[end]:[stroke(path(['M',a,a+len,'V',a,'H',a+len]),c,w),end];},
 double:(W,H,u,back)=>[...(back?[]:[fill(rect(-E,H*.11,W+2*E,.6*u),'#24405e')]),fill(rect(-E,H*.89,W+2*E,.6*u),'#24405e'),fill(rect(W-(back?28:52)*u,H*.89-1.4*u,(back?28:52)*u+E,3.4*u),'#24405e')],
 slash:(W,H,u,back,k)=>range(back?3:5,i=>{const a=(24+11*i)*k+E;return stroke(path(['M',W-a,H+E,'L',W+E,H-a]),'#8c2f45',.8*u);}),
 side:(W,H,u,back)=>[[1.8,.86,'#2f6f5e'],[1,.6,'#6fa394'],[1,.36,'#b5d0c7']].slice(0,back?2:3).map(([w,len,c],i)=>fill(rect(W-(16+7*i)*u,-E,w*u,H*len*(back?.6:1)+E),c)),
 underline:(W,H,u,back)=>back?[fill(rect(W/2-10*u,H-28*u,20*u,.9*u),'#b08a3e'),fill(circle(W/2,H-27.55*u,1.9*u),'#b08a3e')]:[fill(rect(W/2-24*u,H*.36,48*u,.9*u),'#b08a3e'),fill(circle(W/2,H*.36+.45*u,1.9*u),'#b08a3e')],
 arc:(W,H,u,back,k)=>[stroke(circle(W+10*k,H+40*k,126*k),'#1d7a80',2.2*u),stroke(circle(W+10*k,H+40*k,133*k),'#8cc2c4',.6*u)],
 steps:(W,H,u,back,k)=>[stroke(path(['M',W-78*k,H+E,'V',H-14*k,'H',W-58*k,'V',H-28*k,'H',W-38*k,'V',H-42*k,'H',W-18*k,'V',H-56*k,'H',W+E]),'#4356a8',1.1*u)],
 grid:(W,H,u,back,k)=>[fill(rect(W-34*k,H-44*k,11*k,11*k),'#e4674f'),...range(5,i=>stroke(path(['M',W-(12+11*i)*k,H+E,'V',H-66*k]),'#7d93a8',.5*u)),...range(5,i=>stroke(path(['M',W+E,H-(11+11*i)*k,'H',W-66*k]),'#7d93a8',.5*u))],
 ribbon:(W,H,u,back,k)=>[[44,57,'#6a4c93'],[62,63.6,'#b9a5d3']].map(([a,b,c])=>fill(poly(W-b*k-E,H+E,W+E,H-b*k-E,W+E,H-a*k-E,W-a*k-E,H+E),c)),
 loop:(W,H,u,back,k)=>[stroke(circle(W-66*k,H-42*k,21*k),'#1d7a80',1.3*u),stroke(circle(W-41*k,H-42*k,21*k),'#e07b5a',1.3*u)],
 horizon:(W,H,u,back)=>range(back?3:6,i=>fill(rect(-E,H-(12+4*i+1.1*i*i)*u,W+2*E,(1.8-.27*i)*u),'#2f4858')),
 half:(W,H,u,back,k)=>[fill(circle(W,H*.76,36*k),'#e4674f')],
 quarter:(W,H,u,back,k)=>[fill(circle(W,H,64*k),'#a9c4b4'),fill(circle(W,H,32*k),'#2f5d4a')],
 squares:(W,H,u,back,k)=>[fill(rect(W-56*k,H-66*k,36*k,36*k),'#cbdde7'),stroke(rect(W-72*k,H-52*k,32*k,32*k),'#24405e',.9*u)],
 triangle:(W,H,u,back,k)=>[fill(poly(W-70*k,H-28*k,W-43*k,H-74*k,W-16*k,H-28*k),'#f0c9b0'),stroke(poly(W-86*k,H-20*k,W-61*k,H-62*k,W-36*k,H-20*k),'#8c3b2a',.9*u)],
 diamond:(W,H,u,back,k)=>['#24405e','#7f9bb5','#d3dee8'].map((c,i)=>{const x=W-(28+19*i)*k,y=H-30*k,r=8*k;return fill(poly(x,y-r,x+r,y,x,y+r,x-r,y),c);}),
 hexagon:(W,H,u,back,k)=>{const hex=(x,y,r=13)=>poly(...range(6,i=>[x+r*k*Math.sin(i*Math.PI/3),y-r*k*Math.cos(i*Math.PI/3)]).flat()),y=30*k;return [fill(hex(W-30*k,y),'#eab04c'),stroke(hex(W-55*k,y),'#3a4452',.8*u),stroke(hex(W-42.5*k,y+21.7*k),'#3a4452',.8*u)];},
 moon:(W,H,u,back,k)=>[fill(circle(W-38*k,38*k,19*k),'#24405e'),fill(circle(W-46*k,33*k,16.5*k),'#ffffff')],
 pill:(W,H,u,back,k)=>[[54,'#3a8f85'],[38,'#8cc2ba'],[24,'#cfe5e1']].map(([h,c],i)=>{const r=4.6*k,x=W-(24+13*i)*k,b=H-20*k,t=b-h*k;return fill(path(['M',x-r,t+r,'C',x-r,t+r-K*r,x-K*r,t,x,t,'C',x+K*r,t,x+r,t+r-K*r,x+r,t+r,'V',b-r,'C',x+r,b-r+K*r,x+K*r,b,x,b,'C',x-K*r,b,x-r,b-r+K*r,x-r,b-r,'Z']),c);}),
 mountain:(W,H,u,back,k)=>[[W-78*k,46,70,'#c5d3dc'],[W-38*k,32,52,'#3f5a6e']].map(([x,h,half,c])=>{const reach=half*k*(1+E/(h*k));return fill(poly(x-reach,H+E,x,H-h*k,x+reach,H+E),c);}),
 hill:(W,H,u,back,k)=>[fill(path(['M',-E,H-8*k,'C',W*.3,H-8*k,W*.45,H-36*k,W*.7,H-34*k,'C',W*.85,H-33*k,W,H-24*k,W+E,H-22*k,'V',H+E,'H',-E,'Z']),'#bfd3c5'),fill(path(['M',-E,H,'C',W*.4,H,W*.65,H-4*k,W+E,H-20*k,'V',H+E,'H',-E,'Z']),'#5f8a72')],
 sun:(W,H,u,back,k)=>[fill(dome(W-58*u,H-40*u,19*k),'#e8893f'),fill(rect(22*u,H-40*u,W-44*u,.7*u),'#3a4452')],
 leaf:(W,H,u,back,k)=>[stroke(path(['M',W-34*k,H+E,'C',W-32*k,H-24*k,W-34*k,H-48*k,W-44*k,H-72*k]),'#4d7a58',.9*u),...[[-33,-14,-22,-14],[-33,-24,20,-16],[-34,-38,-20,-13],[-36.5,-50,17,-15],[-44,-71,-5,-17]].map(([x,y,dx,dy],i)=>fill(leaf(W+x*k,H+y*k,dx*k,dy*k,.2),i%2?'#9dbf9f':'#4d7a58'))],
 petal:(W,H,u,back,k)=>[...range(6,i=>{const a=i*Math.PI/3;return fill(leaf(W-40*k,40*k,20*k*Math.sin(a),-20*k*Math.cos(a),.2),i%2?'#eab9c4':'#d98ba0');}),fill(circle(W-40*k,40*k,2.6*k),'#8c3b55')],
 fold:(W,H,u,back,k)=>[fill(poly(W-46*k,H+E,W-46*k,H,W,H-46*k,W+E,H-46*k,W+E,H+E),'#dde5ec'),fill(poly(W-46*k,H,W,H-46*k,W-46*k,H-46*k),'#8199ae')],
 chevron:(W,H,u,back,k)=>['#1d7a80','#6fb3b5','#c2dfdf'].map((c,i)=>stroke(path(['M',W-(36+15*i)*k,H-46*k,'L',W-(24+15*i)*k,H-34*k,'L',W-(36+15*i)*k,H-22*k]),c,3*k)),
 stack:(W,H,u,back,k)=>[[96,'#24405e'],[66,'#5b7fa3'],[38,'#b8cbdc']].map(([len,c],i)=>fill(rect(W-len*k,H-(28+10*i)*k,len*k+E,6*k),c)),
 ring:(W,H,u,back,k)=>[stroke(circle(W-8*k,H-46*k,30*k),'#d98880',12*k)],
 tag:(W,H,u,back,k)=>[fill(poly(W-42*k,-E,W-26*k,-E,W-26*k,58*k,W-34*k,50*k,W-42*k,58*k),'#b23a48')],
 arch:(W,H,u,back,k)=>[[-50,24,56,'#ecd3b8'],[-26,18,36,'#b5694a']].map(([x,w,h,c])=>{const r=w*k/2,cx=W+x*k,y=H-h*k+r;return fill(path(['M',cx-r,H+E,'V',y,'C',cx-r,y-K*r,cx-K*r,y-r,cx,y-r,'C',cx+K*r,y-r,cx+r,y-K*r,cx+r,y,'V',H+E,'Z']),c);}),
 dotline:(W,H,u,back)=>{const n=Math.round((W-44*u)/(8*u)),mark=Math.round(n*.75),y=H-(back?22:28)*u;return range(n+1,i=>fill(circle(22*u+i*(W-44*u)/n,y,(i===mark&&!back?3:.9)*u),i===mark&&!back?'#e4674f':'#9aa8b4'));},
 plus:(W,H,u,back)=>{const n=back?2:4;return range(n*n,i=>{const x=W-(24+11*(i%n))*u,y=H-(24+11*Math.floor(i/n))*u;return stroke(path(['M',x-2.4*u,y,'H',x+2.4*u,'M',x,y-2.4*u,'V',y+2.4*u]),'#3a8f85',.9*u);});},
 confetti:(W,H,u,back,k)=>{const X=v=>W-v*k,all=[fill(circle(X(24),26*k,4*k),'#e4674f'),fill(poly(X(48),18*k,X(40),22*k,X(47),27*k),'#24405e'),stroke(circle(X(66),30*k,3.4*k),'#3a8f85',.9*u),fill(rect(X(36),40*k,5.5*k,5.5*k),'#eab04c'),stroke(path(['M',X(22),46*k,'L',X(16),54*k]),'#24405e',1.2*u),fill(circle(X(56),46*k,1.8*k),'#e4674f')];return back?all.slice(0,3):all;},
 halftone:(W,H,u,back)=>{const n=back?4:7;return range(n*n,i=>[i%n,Math.floor(i/n)]).filter(([a,b])=>a+b<n).map(([a,b])=>fill(circle(W-(15+7*a)*u,H-(15+7*b)*u,(2.1-1.5*(a+b)/n)*u),'#4356a8'));},
 scallop:(W,H,u,back)=>{const n=Math.max(2,Math.round(W/(22*u))),r=W/n/2;return range(back?1:2,j=>range(n+3,i=>stroke(dome((2*i-1+j)*r,H-j*r,r,''),j?'#9ccac4':'#3a8f85',.8*u))).flat();},
 zigzag:(W,H,u,back)=>{const n=Math.max(2,Math.round(W/(9*u))),step=W/n,y=H-(back?20:28)*u,a=(back?2:3.4)*u;return [stroke(path(range(n+5,i=>[i?'L':'M',(i-2)*step,y+(i%2?a:-a)]).flat()),'#d9703a',1.1*u)];},
 checker:(W,H,u,back)=>{const n=Math.max(4,2*Math.round(W/(18*u))),s=W/n;return range(back?1:2,j=>range(Math.ceil(n/2)+4,i=>fill(rect((2*i-4+j)*s,H-(j+1)*s,s,s+(j?0:E)),j?'#b8cbdc':'#24405e'))).flat();},
 hatch:(W,H,u,back,k)=>range(8,i=>{const x=W-(24+6*i)*k;return fill(poly(x-2*k,H-22*k,x,H-22*k,x+10*k,H-50*k,x+8*k,H-50*k),i<3?'#8c2f45':'#dcb4bd');}),
 triangles:(W,H,u,back)=>{const n=back?3:Math.round((W-44*u)/(14*u)),s=(W-44*u)/Math.round((W-44*u)/(14*u)),y=H-22*u;return range(n,i=>fill(poly(W-22*u-(i+1)*s+2*u,y,W-22*u-(i+.5)*s,y-9*u,W-22*u-i*s-2*u,y),['#3a8f85','#eab04c','#cfd8de'][i%3]));},
 wavelets:(W,H,u,back,k)=>range(back?2:3,j=>{const n=4,s=13*k,x=W-20*k-n*s,y=H-(24+8*j)*k;return stroke(path(['M',x,y,...range(n,i=>['C',x+(i+.25)*s,y-5*k,x+(i+.25)*s,y-5*k,x+(i+.5)*s,y,'C',x+(i+.75)*s,y+5*k,x+(i+.75)*s,y+5*k,x+(i+1)*s,y]).flat()]),['#2f6c94','#6fa3c4','#b5d0e0'][j],1.2*u);}),
};
/** 뒷표지는 좌우를 뒤집어 펼쳤을 때 앞표지와 마주 보게 합니다. */
const mirror=(d,W)=>d.replace(/([A-Z])([^A-Z]*)/g,(_,c,args)=>{
 const v=args.trim()?args.trim().split(/\s+/).map(Number):[];
 return c+' '+v.map((n,i)=>c==='V'||(c!=='H'&&i%2)?n:r3(W-n)).join(' ')+' ';
}).trim();
/** @returns {{d:string,fill?:string,stroke?:string,width?:number}[]} 표지 한 면의 도형. 없는 디자인은 빈 흰색 */
export function designShapes(id,face,W,H){
 const u=Math.min(W,H)/210,back=face==='back';
 if(Object.hasOwn(designs,id))return designs[id](W,H,u,back);
 if(!Object.hasOwn(mirroredDesigns,id))return [];
 const shapes=mirroredDesigns[id](W,H,u,back,back?u*.6:u);
 return back?shapes.map(s=>({...s,d:mirror(s.d,W)})):shapes;
}
/** 고르기 목록에 쓰는 앞표지 그림. 작게 보여도 가는 선이 보이도록 조금 굵게 그립니다. */
export function designThumbnail(id,W=210,H=297){
 const marks=designShapes(id,'front',W,H).map(s=>`<path d="${s.d}" fill="${s.fill||'none'}" stroke="${s.stroke||s.fill}" stroke-width="${(s.width||0)+1.4}"/>`).join('');
 return 'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>${marks}</svg>`);
}

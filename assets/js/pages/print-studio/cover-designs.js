// 기본 표지 디자인. 흰 바탕에 선과 도형 포인트만 둡니다.
// 자른 뒤 크기(mm)에 맞춰 그리므로 가로 책에서도 원과 도형이 찌그러지지 않습니다.
export const DESIGN_NAMES={line:'초록 선',band:'남색 띠',corner:'주황 코너',wedge:'청록 사선',rings:'둥근 선',circles:'겹친 원',dots:'점 무늬',wave:'물결 선',blocks:'도형 조각',cross:'교차 선'};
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
/** @returns {{d:string,fill?:string,stroke?:string,width?:number}[]} 표지 한 면의 도형. 없는 디자인은 빈 흰색 */
export const designShapes=(id,face,W,H)=>Object.hasOwn(designs,id)?designs[id](W,H,Math.min(W,H)/210,face==='back'):[];
/** 고르기 목록에 쓰는 앞표지 그림. 작게 보여도 가는 선이 보이도록 조금 굵게 그립니다. */
export function designThumbnail(id,W=210,H=297){
 const marks=designShapes(id,'front',W,H).map(s=>`<path d="${s.d}" fill="${s.fill||'none'}" stroke="${s.stroke||s.fill}" stroke-width="${(s.width||0)+1.4}"/>`).join('');
 return 'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>${marks}</svg>`);
}

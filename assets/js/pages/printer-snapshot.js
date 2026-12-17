import {fields,parseDiscovery} from './printer-discovery.js';
import {localIp} from './printer-diagnostics.js';
const rootByKey=new Map(fields.map(([k,,oid,kind])=>[k,{oid,kind}]));
const normalizeOid=s=>String(s).replace(/^\./,'').replace(/^(?!1\.3\.6\.1\.2\.1\.)(\d+(?:\.\d+)+)$/,'1.3.6.1.2.1.$1');
function integer(s){if(!/^-?\d+$/.test(s??''))return null;const v=Number(s);return Number.isSafeInteger(v)?v:null;}
export function buildSnapshot(raw,ip){
 const r=parseDiscovery(raw,ip);
 if(r.mode==='vendor'||r.rows.some(x=>x.key==='vendorNumeric')||r.errors.some(x=>x.key==='vendorNumeric'))throw Error('제조사 탐색은 검증용이며 최신 장비 정보에 저장하지 않습니다.');
 const rows=[],seen=new Set();
 for(const x of r.rows){
  const oid=normalizeOid(x.oid),root=rootByKey.get(x.key);
  if(!root||!(root.kind==='scalar'?oid===root.oid:oid.startsWith(root.oid+'.')))continue;
  const identity=x.key+'|'+oid;
  if(seen.has(identity))continue;seen.add(identity);
  rows.push({key:x.key,oid,value:x.value});
 }
 if(!rows.length)throw Error('저장할 수 있는 실제 SNMP 응답이 없습니다. 원본 진단 결과를 확인하세요.');
 // Bounded to fit Firestore. Raw data is not used to modify billing counters.
 const data={version:1,ip:localIp(ip),testedAt:new Date(r.testedAt).toISOString(),rows,errors:r.errors.map(e=>({key:e.key,message:e.message.slice(0,500)}))};
 if(new TextEncoder().encode(JSON.stringify(data)).length>180000)throw Error('진단 데이터가 너무 큽니다. JSON 파일로 보관해 주세요.');
 return data;
}
export function summarizeSnapshot(data){
 const rows=Array.isArray(data?.rows)?data.rows:[];
 const by=new Map();
 for(const x of rows){if(!rootByKey.has(x.key))continue;const root=rootByKey.get(x.key).oid;const index=x.oid.slice(root.length).replace(/^\./,'');if(!by.has(x.key))by.set(x.key,new Map());by.get(x.key).set(index,x.value);}
 const get=(k,i)=>by.get(k)?.get(i);
 const first=k=>by.get(k)?.values().next().value??null;
 const counters=[...(by.get('lifeCount')??[])].map(([i,v])=>({index:i,value:integer(v),unit:integer(get('counterUnit',i))}));
 const supplies=[...(by.get('supplyDescr')??[])].map(([i,name])=>{
  const max=integer(get('supplyMax',i)),level=integer(get('supplyLevel',i)),kind=integer(get('supplyClass',i)),unit=integer(get('supplyUnit',i));
  return {index:i,name,max,level,kind,unit,percent:max!==null&&level!==null&&max>0&&level>=0&&level<=max&&[3,4].includes(kind)?Math.round(level/max*100):null};
 });
 const trays=[...(by.get('trayDescr')??[])].map(([i,name])=>{const level=integer(get('trayLevel',i)),max=integer(get('trayMax',i)),unit=integer(get('trayUnit',i));return {index:i,name,level,max,unit,percent:level!==null&&max!==null&&max>0&&level>=0&&level<=max?Math.round(level/max*100):null};});
 return {description:first('sysDescr'),serial:first('serial'),counters,supplies,trays,alerts:[...(by.get('alertDescr')??new Map()).values()],status:first('printerStatus')};
}
export function isNewerSnapshot(next,old){return !old||Date.parse(next.testedAt)>Date.parse(old.testedAt);}

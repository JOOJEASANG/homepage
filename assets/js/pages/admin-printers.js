import {auth,db,onAuthStateChanged,doc,getDoc,collection,onSnapshot,query,orderBy,limit,runTransaction,serverTimestamp} from '../firebase.js';
const $=id=>document.getElementById(id), deviceForm=$('device-form'), meterForm=$('meter-form');
const devicesRef=collection(db,'printer_devices');
let uid='',epoch=0,devices=[],selected='',editing='',editRevision=0,stopDevices=()=>{},stopHistory=()=>{},busy=false;
const status=s=>$('status').textContent=s;
const n=v=>Number(v),fmt=v=>Number.isFinite(v)?v.toLocaleString('ko-KR'):'—';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
const node=(tag,value,cls)=>{const el=document.createElement(tag);if(value!=null)el.textContent=value;if(cls)el.className=cls;return el;};
function button(label,fn){const el=node('button',label,'secondary');el.type='button';el.onclick=fn;return el;}
function current(){return !!uid&&auth.currentUser?.uid===uid;}
function cost(d){if(d.latestMono==null||d.latestColor==null||d.latestMono<d.baseMono||d.latestColor<d.baseColor)return null;const mono=d.latestMono-d.baseMono,color=d.latestColor-d.baseColor;return Math.round(d.fee+Math.max(0,mono-d.freeMono)*d.monoRate+Math.max(0,color-d.freeColor)*d.colorRate);}
function render(){
  const root=$('devices'),summary=$('summary');root.replaceChildren();summary.replaceChildren();
  const amounts=devices.map(cost);for(const [label,value] of [['등록 장비',devices.length+'대'],['검침 기록 장비',devices.filter(d=>d.latestMono!=null).length+'대'],['개별 기준일 이후 예상 비용 합계',amounts.some(v=>v!==null)?fmt(amounts.reduce((a,b)=>a+(b??0),0))+'원':'—']]){const c=node('div',null,'device');c.append(node('p',label,'muted'),node('p',value,'metric'));summary.append(c);}
  if(!devices.length)root.append(node('p','등록된 장비가 없습니다. 아래에서 실제 장비를 등록해 주세요.','muted'));
  for(const d of devices){const c=node('article',null,'device');c.append(node('h3',d.name),node('p',d.model+' · '+(d.kind==='color'?'컬러':'흑백'),'muted'),node('p',d.ip),node('p','최근 수동 검침','muted'),node('p','흑백 '+fmt(d.latestMono)+' / 컬러 '+fmt(d.latestColor)),node('p','기준일 '+d.baselineDate+' 이후 예상 비용','muted'),node('p',cost(d)===null?'검침 필요':fmt(cost(d))+'원','metric'));const a=node('div',null,'actions');a.append(button('검침 기록',()=>selectDevice(d.id)),button('설정 수정',()=>editDevice(d.id)));c.append(a);root.append(c);}
}
function resetDevice(){editing='';editRevision=0;deviceForm.reset();deviceForm.elements.baselineDate.value=today();$('device-title').textContent='장비 등록';}
function editDevice(id){const d=devices.find(x=>x.id===id);if(!d||!current())return;editing=id;editRevision=d.revision;for(const el of deviceForm.elements)if(el.name&&d[el.name]!=null)el.value=d[el.name];$('device-title').textContent=d.name+' 설정 수정';deviceForm.scrollIntoView({block:'start',behavior:'smooth'});}
function readDevice(){
  const data=Object.fromEntries(new FormData(deviceForm));
  for(const k of ['name','model','vendor','ip'])data[k]=data[k].trim();
  if(!data.name||!data.model||!/^\d{1,3}(\.\d{1,3}){3}$/.test(data.ip)||data.ip.split('.').some(x=>Number(x)>255))throw Error('장비 이름, 모델명, IPv4 주소를 확인해 주세요.');
  data.ip=data.ip.split('.').map(Number).join('.');
  for(const k of ['baseMono','baseColor','fee','freeMono','freeColor','monoRate','colorRate']){data[k]=n(data[k]);if(!Number.isFinite(data[k])||data[k]<0)throw Error('숫자 입력값을 확인해 주세요.');}
  if(data.baselineDate>today())throw Error('정산 기준일은 오늘 또는 과거여야 합니다.');
  if(data.kind==='mono'&&(data.baseColor||data.freeColor||data.colorRate))throw Error('흑백 전용 장비의 컬러 관련 값은 0이어야 합니다.');
  return data;
}
async function saveDevice(e){e.preventDefault();if(busy||!current()||!deviceForm.reportValidity())return;let data;try{data=readDevice();}catch(err){status(err.message);return;}const owner=uid,editingId=editing,expected=editRevision;busy=true;deviceForm.inert=true;try{
  const target=editingId?doc(devicesRef,editingId):doc(devicesRef);
  await runTransaction(db,async tx=>{if(!current()||uid!==owner)throw Error('로그인 상태가 변경되었습니다.');const snap=await tx.get(target);
    if(editingId){if(!snap.exists()||snap.data().revision!==expected)throw Error('다른 PC에서 수정되었습니다. 설정을 다시 열어 주세요.');const old=snap.data();if(old.latestMono!=null&&(data.baseMono>old.latestMono||data.baseColor>old.latestColor))throw Error('기준 카운터가 최근 검침값보다 큽니다.');if(old.latestColor>0&&data.kind==='mono')throw Error('컬러 검침 이력이 있는 장비는 흑백으로 변경할 수 없습니다.');tx.update(target,{...data,revision:expected+1,updatedAt:serverTimestamp(),updatedBy:owner});}
    else {if(snap.exists())throw Error('장비 ID가 중복되었습니다.');tx.set(target,{...data,revision:1,latestMono:null,latestColor:null,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),updatedBy:owner});}
  });if(uid===owner){resetDevice();status('장비 설정을 저장했습니다.');}
}catch(err){if(uid===owner)status('저장 실패: '+err.message);}finally{busy=false;deviceForm.inert=false;}}
function selectDevice(id){if(!current())return;const d=devices.find(x=>x.id===id);if(!d)return;selected=id;stopHistory();$('meter-panel').hidden=false;$('selected-device').textContent=d.name+' · '+d.model;meterForm.elements.mono.value=d.latestMono??d.baseMono;meterForm.elements.color.value=d.latestColor??d.baseColor;meterForm.elements.color.readOnly=d.kind==='mono';meterForm.elements.memo.value='';$('history').replaceChildren();const owner=uid;stopHistory=onSnapshot(query(collection(devicesRef,id,'readings'),orderBy('recordedAt','desc'),limit(30)),snap=>{if(uid!==owner||selected!==id)return;const rows=$('history');rows.replaceChildren();for(const entry of snap.docs){const r=entry.data(),tr=node('tr');for(const v of [r.recordedAt?.toDate().toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})??'저장 중',fmt(r.mono),fmt(r.color),'수동',r.memo])tr.append(node('td',v));rows.append(tr);}},err=>{if(uid===owner&&selected===id)status('검침 이력 조회 실패: '+err.message);});$('meter-panel').scrollIntoView({block:'start',behavior:'smooth'});}
async function record(e){e.preventDefault();if(busy||!current()||!selected||!meterForm.reportValidity())return;const owner=uid,id=selected,mono=n(meterForm.elements.mono.value),color=n(meterForm.elements.color.value),memo=meterForm.elements.memo.value.trim();if(!Number.isSafeInteger(mono)||!Number.isSafeInteger(color)||mono<0||color<0)return status('카운터는 0 이상의 정수여야 합니다.');const target=doc(devicesRef,id),reading=doc(collection(target,'readings'));busy=true;meterForm.inert=true;
try{await runTransaction(db,async tx=>{if(!current()||uid!==owner)throw Error('로그인 상태가 변경되었습니다.');const s=await tx.get(target);if(!s.exists())throw Error('장비가 없습니다.');const d=s.data();if(d.kind==='mono'&&color!==0)throw Error('흑백 장비의 컬러 카운터는 0이어야 합니다.');if(mono<Math.max(d.baseMono,d.latestMono??0)||color<Math.max(d.baseColor,d.latestColor??0))throw Error('카운터가 감소했습니다. 장비 교체 또는 리셋을 확인해 주세요.');tx.set(reading,{mono,color,memo,source:'manual',recordedAt:serverTimestamp(),recordedBy:owner});tx.update(target,{latestMono:mono,latestColor:color,latestAt:serverTimestamp(),updatedAt:serverTimestamp(),updatedBy:owner,revision:d.revision+1});});if(uid===owner&&selected===id){meterForm.elements.memo.value='';status('검침 기록을 저장했습니다.');}}
catch(err){if(uid===owner)status('검침 저장 실패: '+err.message);}finally{busy=false;meterForm.inert=false;}}
deviceForm.onsubmit=saveDevice;meterForm.onsubmit=record;$('reset-device').onclick=resetDevice;resetDevice();
onAuthStateChanged(auth,async user=>{const token=++epoch;uid='';selected='';devices=[];stopDevices();stopHistory();$('workspace').hidden=true;$('meter-panel').hidden=true;$('history').replaceChildren();render();resetDevice();status('관리자 권한 확인 중…');try{if(!user||user.isAnonymous)throw Error('관리자 로그인이 필요합니다.');const role=await getDoc(doc(db,'users',user.uid));if(token!==epoch)return;if(!role.exists()||role.data().role!=='admin')throw Error('관리자 권한이 필요합니다.');uid=user.uid;$('workspace').hidden=false;status('관리자 확인 완료 · 수동 검침 모드');stopDevices=onSnapshot(devicesRef,snap=>{if(token!==epoch)return;devices=snap.docs.map(x=>({...x.data(),id:x.id})).sort((a,b)=>a.name.localeCompare(b.name,'ko'));render();},err=>{if(token===epoch){$('workspace').hidden=true;status('장비 조회 실패: '+err.message);}});}catch(err){if(token===epoch)status(err.message);}});

import {localIp} from './printer-diagnostics.js';
// Printer-MIB and Host Resources MIB column roots; never interpret engine counters as billing counters.
export const fields=Object.freeze([
 ['sysDescr','장비 설명','1.3.6.1.2.1.1.1.0','scalar'],
 ['sysObjectID','장비 객체 ID','1.3.6.1.2.1.1.2.0','scalar'],
 ['deviceDescr','장비 모델 후보','1.3.6.1.2.1.25.3.2.1.3','tree'],
 ['serial','시리얼 번호','1.3.6.1.2.1.43.5.1.1.17','tree'],
 ['printerStatus','프린터 상태 코드','1.3.6.1.2.1.25.3.5.1.1','tree'],
 ['counterUnit','엔진 카운터 단위 코드','1.3.6.1.2.1.43.10.2.1.3','tree'],
 ['lifeCount','엔진 누적 카운터 (청구용 미검증)','1.3.6.1.2.1.43.10.2.1.4','tree'],
 ['supplyClass','소모품 유형 코드','1.3.6.1.2.1.43.11.1.1.4','tree'],
 ['supplyType','소모품 종류 코드','1.3.6.1.2.1.43.11.1.1.5','tree'],
 ['supplyDescr','소모품 이름','1.3.6.1.2.1.43.11.1.1.6','tree'],
 ['supplyUnit','소모품 단위 코드','1.3.6.1.2.1.43.11.1.1.7','tree'],
 ['supplyMax','소모품 최대 용량','1.3.6.1.2.1.43.11.1.1.8','tree'],
 ['supplyLevel','소모품 현재 수준 (음수는 미확인 등)','1.3.6.1.2.1.43.11.1.1.9','tree'],
 ['trayDescr','용지함 이름','1.3.6.1.2.1.43.8.2.1.18','tree'],
 ['trayLevel','용지함 현재 수준','1.3.6.1.2.1.43.8.2.1.10','tree'],
 ['alertDescr','장비 알림','1.3.6.1.2.1.43.18.1.1.8','tree']
].map(Object.freeze));
export function discoveryCommand(value){
 const ip=localIp(value);
 const entries=fields.map(([key,,oid,kind])=>"@{key='"+key+"';oid='."+oid+"';kind='"+kind+"'}").join(',');
 return "$ip='"+ip+"'; $fields=@("+entries+"); "+"$rows=@(); $errors=@(); $s=$null; try { $s=New-Object -ComObject OlePrn.OleSNMP -ErrorAction Stop; [void]$s.Open($ip,'public',1,1200); foreach($f in $fields){ try { if($f.kind -eq 'scalar'){ try{$v=$s.Get($f.oid)}catch{$v=$s.Get($f.oid.Substring(13))}; if($null -ne $v){ $rows+=@{key=$f.key;oid=$f.oid;value=[string]$v} } }else{ try{$a=$s.GetTree($f.oid)}catch{$a=$s.GetTree($f.oid.Substring(13))}; if($null -ne $a -and $a.Rank -eq 2){ $x=$a.GetLowerBound(0); $y=$a.GetLowerBound(1); $first=[string]$a[$x,$y]; if($a.GetLength(0) -eq 2 -and $first -match '^[.]?[0-9]+([.][0-9]+)+ } } catch { $errors+=@{key=$f.key;message=$_.Exception.Message} } } } catch { $errors+=@{key='connection';message=$_.Exception.Message} } finally { if($null -ne $s){try{[void]$s.Close()}catch{};try{[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($s)}catch{}} }; [ordered]@{version=2;ip=$ip;testedAt=[DateTime]::UtcNow.ToString('o');rows=@($rows);errors=@($errors)} | ConvertTo-Json -Depth 5 -Compress";
}
export function parseDiscovery(raw,ip){
 if(typeof raw!=='string'||raw.length>250000)throw Error('JSON 결과 크기 또는 형식을 확인해 주세요.');
 let r;try{r=JSON.parse(raw)}catch{throw Error('PowerShell의 JSON 결과 한 줄을 붙여넣어 주세요.');}
 const keys=new Set(fields.map(f=>f[0]));
 if(!r||r.version!==2||r.ip!==localIp(ip)||typeof r.testedAt!=='string'||!Number.isFinite(Date.parse(r.testedAt))||!Array.isArray(r.rows)||r.rows.length>1600||!Array.isArray(r.errors)||r.errors.length>32)throw Error('진단 IP 또는 결과 형식이 일치하지 않습니다.');
 for(const x of r.rows)if(!x||!keys.has(x.key)||typeof x.oid!=='string'||x.oid.length>512||typeof x.value!=='string'||x.value.length>4000)throw Error('SNMP 응답 항목 형식이 잘못되었습니다.');
 for(const x of r.errors)if(!x||!(keys.has(x.key)||x.key==='connection')||typeof x.message!=='string'||x.message.length>4000)throw Error('SNMP 오류 항목 형식이 잘못되었습니다.');
 return r;
}
){ for($i=0;$i -lt [Math]::Min(100,$a.GetLength(1));$i++){ $o=[string]$a[$x,($y+$i)]; if($o -match '^[.]?[0-9]+([.][0-9]+)+ } } catch { $errors+=@{key=$f.key;message=$_.Exception.Message} } } } catch { $errors+=@{key='connection';message=$_.Exception.Message} } finally { if($null -ne $s){try{[void]$s.Close()}catch{};try{[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($s)}catch{}} }; [ordered]@{version=2;ip=$ip;testedAt=[DateTime]::UtcNow.ToString('o');rows=@($rows);errors=@($errors)} | ConvertTo-Json -Depth 5 -Compress";
}
export function parseDiscovery(raw,ip){
 if(typeof raw!=='string'||raw.length>250000)throw Error('JSON 결과 크기 또는 형식을 확인해 주세요.');
 let r;try{r=JSON.parse(raw)}catch{throw Error('PowerShell의 JSON 결과 한 줄을 붙여넣어 주세요.');}
 const keys=new Set(fields.map(f=>f[0]));
 if(!r||r.version!==2||r.ip!==localIp(ip)||typeof r.testedAt!=='string'||!Number.isFinite(Date.parse(r.testedAt))||!Array.isArray(r.rows)||r.rows.length>1600||!Array.isArray(r.errors)||r.errors.length>32)throw Error('진단 IP 또는 결과 형식이 일치하지 않습니다.');
 for(const x of r.rows)if(!x||!keys.has(x.key)||typeof x.oid!=='string'||x.oid.length>512||typeof x.value!=='string'||x.value.length>4000)throw Error('SNMP 응답 항목 형식이 잘못되었습니다.');
 for(const x of r.errors)if(!x||!(keys.has(x.key)||x.key==='connection')||typeof x.message!=='string'||x.message.length>4000)throw Error('SNMP 오류 항목 형식이 잘못되었습니다.');
 return r;
}
){ $rows+=@{key=$f.key;oid=$o;value=[string]$a[($x+1),($y+$i)]} } } }elseif($a.GetLength(1) -eq 2){ for($i=0;$i -lt [Math]::Min(100,$a.GetLength(0));$i++){ $o=[string]$a[($x+$i),$y]; if($o -match '^[.]?[0-9]+([.][0-9]+)+ } } catch { $errors+=@{key=$f.key;message=$_.Exception.Message} } } } catch { $errors+=@{key='connection';message=$_.Exception.Message} } finally { if($null -ne $s){try{[void]$s.Close()}catch{};try{[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($s)}catch{}} }; [ordered]@{version=2;ip=$ip;testedAt=[DateTime]::UtcNow.ToString('o');rows=@($rows);errors=@($errors)} | ConvertTo-Json -Depth 5 -Compress";
}
export function parseDiscovery(raw,ip){
 if(typeof raw!=='string'||raw.length>250000)throw Error('JSON 결과 크기 또는 형식을 확인해 주세요.');
 let r;try{r=JSON.parse(raw)}catch{throw Error('PowerShell의 JSON 결과 한 줄을 붙여넣어 주세요.');}
 const keys=new Set(fields.map(f=>f[0]));
 if(!r||r.version!==2||r.ip!==localIp(ip)||typeof r.testedAt!=='string'||!Number.isFinite(Date.parse(r.testedAt))||!Array.isArray(r.rows)||r.rows.length>1600||!Array.isArray(r.errors)||r.errors.length>32)throw Error('진단 IP 또는 결과 형식이 일치하지 않습니다.');
 for(const x of r.rows)if(!x||!keys.has(x.key)||typeof x.oid!=='string'||x.oid.length>512||typeof x.value!=='string'||x.value.length>4000)throw Error('SNMP 응답 항목 형식이 잘못되었습니다.');
 for(const x of r.errors)if(!x||!(keys.has(x.key)||x.key==='connection')||typeof x.message!=='string'||x.message.length>4000)throw Error('SNMP 오류 항목 형식이 잘못되었습니다.');
 return r;
}
){ $rows+=@{key=$f.key;oid=$o;value=[string]$a[($x+$i),($y+1)]} } } }else{ $errors+=@{key=$f.key;message='Unsupported table shape'} } }else{ $errors+=@{key=$f.key;message='No table or unsupported shape'} } } } catch { $errors+=@{key=$f.key;message=$_.Exception.Message} } } } catch { $errors+=@{key='connection';message=$_.Exception.Message} } finally { if($null -ne $s){try{[void]$s.Close()}catch{};try{[void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($s)}catch{}} }; [ordered]@{version=2;ip=$ip;testedAt=[DateTime]::UtcNow.ToString('o');rows=@($rows);errors=@($errors)} | ConvertTo-Json -Depth 5 -Compress";
}
export function parseDiscovery(raw,ip){
 if(typeof raw!=='string'||raw.length>250000)throw Error('JSON 결과 크기 또는 형식을 확인해 주세요.');
 let r;try{r=JSON.parse(raw)}catch{throw Error('PowerShell의 JSON 결과 한 줄을 붙여넣어 주세요.');}
 const keys=new Set(fields.map(f=>f[0]));
 if(!r||r.version!==2||r.ip!==localIp(ip)||typeof r.testedAt!=='string'||!Number.isFinite(Date.parse(r.testedAt))||!Array.isArray(r.rows)||r.rows.length>1600||!Array.isArray(r.errors)||r.errors.length>32)throw Error('진단 IP 또는 결과 형식이 일치하지 않습니다.');
 for(const x of r.rows)if(!x||!keys.has(x.key)||typeof x.oid!=='string'||x.oid.length>512||typeof x.value!=='string'||x.value.length>4000)throw Error('SNMP 응답 항목 형식이 잘못되었습니다.');
 for(const x of r.errors)if(!x||!(keys.has(x.key)||x.key==='connection')||typeof x.message!=='string'||x.message.length>4000)throw Error('SNMP 오류 항목 형식이 잘못되었습니다.');
 return r;
}

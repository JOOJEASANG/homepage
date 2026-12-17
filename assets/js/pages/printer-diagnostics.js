// Local-only, read-only connection probe; the website never contacts a printer.
export function localIp(value) {
  const s=String(value??'').trim();
  if(!/^\d{1,3}(\.\d{1,3}){3}$/.test(s))throw Error('내부 IPv4 주소를 입력해 주세요.');
  const a=s.split('.').map(Number);
  if(a.some(v=>v>255)||!(a[0]===10||(a[0]===172&&a[1]>=16&&a[1]<=31)||(a[0]===192&&a[1]===168)||(a[0]===169&&a[1]===254)))throw Error('진단은 사설 IPv4 주소만 지원합니다.');
  return a.join('.');
}
export function probeCommand(value){
  const ip=localIp(value);
  return "$ip='"+ip+"'; "+"function Test-PrinterPort([int]$port) { $c=New-Object System.Net.Sockets.TcpClient; try { $a=$c.BeginConnect($ip,$port,$null,$null); if(-not $a.AsyncWaitHandle.WaitOne(1500)){return $false}; $c.EndConnect($a); return $true } catch { return $false } finally { $c.Dispose() } }; $snmp='no-response'; $u=$null; try { $u=New-Object System.Net.Sockets.UdpClient; $u.Client.ReceiveTimeout=1800; $u.Connect($ip,161); [byte[]]$q=0x30,0x29,0x02,0x01,0x01,0x04,0x06,0x70,0x75,0x62,0x6c,0x69,0x63,0xa0,0x1c,0x02,0x04,0x12,0x34,0x56,0x78,0x02,0x01,0x00,0x02,0x01,0x00,0x30,0x10,0x30,0x0e,0x06,0x08,0x2b,0x06,0x01,0x02,0x01,0x01,0x01,0x00,0x05,0x00; [void]$u.Send($q,$q.Length); $remote=New-Object System.Net.IPEndPoint ([System.Net.IPAddress]::Any),0; $bytes=$u.Receive([ref]$remote); $hex=[BitConverter]::ToString($bytes).Replace('-',''); if($hex -match 'A2(?:[0-7][0-9A-F]|81[0-9A-F]{2}|82[0-9A-F]{4})020412345678020100020100' -and $hex.Contains('06082B06010201010100')){$snmp='get-response'}else{$snmp='other-response'} } catch {} finally { if($null -ne $u){$u.Dispose()} }; [ordered]@{version=1;ip=$ip;testedAt=[DateTime]::UtcNow.ToString('o');http=(Test-PrinterPort 80);https=(Test-PrinterPort 443);ipp=(Test-PrinterPort 631);raw=(Test-PrinterPort 9100);snmp=$snmp} | ConvertTo-Json -Compress";
}
export function parseProbe(raw,ip){
  if(typeof raw!=='string'||raw.length>4096)throw Error('진단 결과 JSON 한 줄을 붙여넣어 주세요.');
  let r;try{r=JSON.parse(raw);}catch{throw Error('PowerShell에서 출력된 JSON 한 줄을 확인해 주세요.');}
  if(!r||r.version!==1||r.ip!==localIp(ip)||!['http','https','ipp','raw'].every(k=>typeof r[k]==='boolean')||!['get-response','other-response','no-response'].includes(r.snmp)||typeof r.testedAt!=='string'||!Number.isFinite(Date.parse(r.testedAt)))throw Error('선택한 IP와 진단 결과가 일치하지 않거나 결과 형식이 잘못되었습니다.');
  return {ip:r.ip,testedAt:r.testedAt,http:r.http,https:r.https,ipp:r.ipp,raw:r.raw,snmp:r.snmp};
}

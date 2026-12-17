// Estimate from manually verified per-meter usage, not automatic billing.
export function estimateMaintenance({fee,discount,vat,lines}){
 if(!Number.isSafeInteger(fee)||fee<0||fee>100000000||!Number.isInteger(discount)||discount<0||discount>100||!Number.isInteger(vat)||vat<0||vat>100||!Array.isArray(lines)||lines.length<1||lines.length>12)throw Error('계약 조건을 확인하세요.');
 const result=lines.map(x=>{
 if(!Number.isSafeInteger(x.usage)||x.usage<0||x.usage>1000000000||!Number.isSafeInteger(x.free)||x.free<0||x.free>1000000000||!Number.isSafeInteger(x.rateHundredths)||x.rateHundredths<0||x.rateHundredths>100000000)throw Error('사용 매수와 단가를 확인하세요.');
 const reduction=Math.floor(x.usage*discount/100),billable=x.usage-reduction,extra=Math.max(0,billable-x.free);
 const chargeBig=BigInt(extra)*BigInt(x.rateHundredths)/100n;
 if(chargeBig>BigInt(Number.MAX_SAFE_INTEGER))throw Error('금액 범위를 초과했습니다.');
 return {...x,reduction,billable,extra,charge:Number(chargeBig)};
 });
 const subtotal=result.reduce((n,x)=>n+x.charge,fee);
 if(!Number.isSafeInteger(subtotal))throw Error('금액 범위를 초과했습니다.');
 const tax=Number(BigInt(subtotal)*BigInt(vat)/100n),total=subtotal+tax;
 if(!Number.isSafeInteger(total))throw Error('금액 범위를 초과했습니다.');
 return {lines:result,fee,subtotal,tax,total};
}

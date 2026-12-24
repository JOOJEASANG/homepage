// 접수 문서(quotes)를 화면에 쓰기 전에 형식을 맞춥니다.

// 화면에서 글자로만 쓰는 항목입니다. 객체·목록이 들어오면 빈 값으로 바꿉니다.
const QUOTE_TEXT_FIELDS = [
  'orderName', 'title', 'receiptNo', 'productSubType', 'status', 'cancelPrevStatus', 'cancelReason',
  'guestName', 'guestContact', 'guestContactRaw', 'guestContactHyphen',
  'ordererName', 'ordererContact', 'ordererCompany', 'userName', 'userContact',
];
const QUOTE_NUMBER_FIELDS = [
  'finalPrice', 'totalPrice', 'total', 'totalRounded', 'supplyPrice', 'supply', 'vat', 'vatPrice',
];

export function plainText(value) {
  if (typeof value === 'string') return value;
  return typeof value === 'number' ? String(value) : '';
}

export function escapeHtml(value) {
  return plainText(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;',
  })[c]);
}

// 다운로드 링크에는 http(s) 주소만 사용합니다.
export function safeFileUrl(value) {
  try {
    const url = new URL(plainText(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

export function normalizeQuote(data) {
  const quote = { ...data };
  for (const key of QUOTE_TEXT_FIELDS) {
    if (quote[key] !== undefined && quote[key] !== null) quote[key] = plainText(quote[key]);
  }
  for (const key of QUOTE_NUMBER_FIELDS) {
    if (quote[key] !== null && typeof quote[key] === 'object') quote[key] = 0;
  }
  return quote;
}

// formData / breakdownData(JSON 문자열)를 항상 객체 목록으로 돌려줍니다.
export function parseQuoteItems(json) {
  try {
    const parsed = typeof json === 'string' ? JSON.parse(json) : json;
    return Array.isArray(parsed) ? parsed.map(item => (item && typeof item === 'object' ? item : {})) : [];
  } catch {
    return [];
  }
}

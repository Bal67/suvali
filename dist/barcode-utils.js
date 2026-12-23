// Numeric GS1 product identifiers only. An arbitrary QR code is not a product barcode.
const GTIN_LENGTHS = new Set([8, 12, 13, 14]);
export function validGTIN(value) {
  const code = String(value ?? '').trim();
  if (!/^\d+$/.test(code) || !GTIN_LENGTHS.has(code.length)) return false;
  let sum = 0;
  for (let i = code.length - 2, weight = 3; i >= 0; i--, weight = weight === 3 ? 1 : 3) sum += Number(code[i]) * weight;
  return (10 - sum % 10) % 10 === Number(code.at(-1));
}
// Convert UPC-E as scanned to UPC-A. The UPC-E number system and check digit remain intact.
export function expandUPCE(value) {
  const s = String(value ?? '').trim();
  if (!/^[01]\d{7}$/.test(s)) return null;
  const [n,a,b,c,d,e,f,k] = s;
  const middle = /[012]/.test(f) ? a+b+f+'0000'+c+d+e
    : f==='3' ? a+b+c+'00000'+d+e
    : f==='4' ? a+b+c+d+'00000'+e
    : a+b+c+d+e+'0000'+f;
  const expanded=n+middle+k;
  return validGTIN(expanded) ? expanded : null;
}
export function normalizeBarcode(value, format='') {
  const code=String(value??'').trim(), type=String(format??'').toUpperCase().replace(/[- ]/g,'_');
  if (type==='UPC_E' || type==='UPCE') return expandUPCE(code);
  if (type && !['EAN_8','EAN_13','UPC_A','ITF','GTIN','EAN8','EAN13','UPCA'].includes(type)) return null;
  const lengths={EAN_8:8,EAN8:8,EAN_13:13,EAN13:13,UPC_A:12,UPCA:12,ITF:14};
  if(lengths[type]&&code.length!==lengths[type])return null;
  return validGTIN(code) ? code : null;
}

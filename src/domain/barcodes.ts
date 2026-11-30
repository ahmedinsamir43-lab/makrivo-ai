/** Normalize EAN-8, EAN-13 and UPC-A/E without guessing or dropping leading zeros. */
export type BarcodeKind = 'ean13' | 'ean8' | 'upc_a' | 'upc_e' | 'manual';

export function checkDigit(body: string): number {
  if (!/^\d+$/.test(body) || body.length === 0) throw new RangeError('Ungültige Barcodeziffern.');
  let sum = 0;
  for (let i = body.length - 1, position = 0; i >= 0; i--, position++) {
    sum += Number(body[i]) * (position % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function hasValidCheckDigit(code: string): boolean {
  return /^\d+$/.test(code) && code.length >= 2 && checkDigit(code.slice(0, -1)) === Number(code.at(-1));
}

/** UPC-E (6 or 8 digits) -> UPC-A (12 digits); no barcode identity is lost. */
export function expandUpce(input: string): string | null {
  const raw = input.trim();
  if (!/^(?:\d{6}|\d{8})$/.test(raw)) return null;
  const numberSystem = raw.length === 8 ? raw[0] : '0';
  if (!['0', '1'].includes(numberSystem)) return null;
  const digits = raw.length === 8 ? raw.slice(1, 7) : raw;
  const [a,b,c,d,e,f] = digits;
  let body: string;
  if ('012'.includes(f)) body = numberSystem + a + b + f + '0000' + c + d + e;
  else if (f === '3') body = numberSystem + a + b + c + '00000' + d + e;
  else if (f === '4') body = numberSystem + a + b + c + d + '00000' + e;
  else body = numberSystem + a + b + c + d + e + '0000' + f;
  if (body.length !== 11) return null;
  const upca = body + checkDigit(body);
  return raw.length === 8 && upca.at(-1) !== raw[7] ? null : upca;
}

export function normalizeBarcode(raw: string, kind: BarcodeKind = 'manual'): string | null {
  const value = raw.trim();
  if (kind === 'upc_e') return expandUpce(value);
  if (!/^(?:\d{8}|\d{12}|\d{13})$/.test(value)) return null;
  if (!hasValidCheckDigit(value)) return null;
  if (kind === 'ean8' && value.length !== 8) return null;
  if (kind === 'ean13' && value.length !== 13) return null;
  if (kind === 'upc_a' && value.length !== 12 && !(value.length === 13 && value[0] === '0')) return null;
  return value;
}

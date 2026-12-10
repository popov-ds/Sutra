const NATIONAL_LEN = 10;

export function extractNationalDigits(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('8')) d = `7${d.slice(1)}`;
  if (d.startsWith('7')) d = d.slice(1);
  return d.slice(0, NATIONAL_LEN);
}

export function formatPhoneRuInput(raw: string): string {
  const d = extractNationalDigits(raw);
  if (d.length === 0) return '+7';

  let out = `+7 (${d.slice(0, 3)}`;
  if (d.length <= 3) return out;
  out += `) ${d.slice(3, 6)}`;
  if (d.length <= 6) return out;
  out += `-${d.slice(6, 8)}`;
  if (d.length <= 8) return out;
  out += `-${d.slice(8, 10)}`;
  return out;
}

const NATIONAL_DIGIT_INDEX = [4, 5, 6, 9, 10, 11, 13, 14, 16, 17] as const;

export function nationalDigitCountBefore(masked: string, cursor: number): number {
  const slice = masked.slice(0, Math.max(0, cursor));
  return extractNationalDigits(slice).length;
}

export function cursorAfterNationalCount(count: number, formatted: string): number {
  if (count <= 0) {
    return formatted.length <= 2 ? formatted.length : NATIONAL_DIGIT_INDEX[0];
  }
  if (count >= NATIONAL_LEN) return formatted.length;
  return NATIONAL_DIGIT_INDEX[count - 1] + 1;
}

export function phoneDigitsForSave(masked: string): string {
  const d = extractNationalDigits(masked);
  if (d.length === 0) return '';
  if (d.length === 10) return `+7${d}`;
  return masked.trim();
}
const NATIONAL_LEN = 10;

/** 10 цифр после кода страны (без ведущей 7/8). */
export function extractNationalDigits(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("8")) d = `7${d.slice(1)}`;
  if (d.startsWith("7")) d = d.slice(1);
  return d.slice(0, NATIONAL_LEN);
}

/** Маска +7 (999) 999-99-99; без цифр — «+7». */
export function formatPhoneRuInput(raw: string): string {
  const d = extractNationalDigits(raw);
  if (d.length === 0) return "+7";

  let out = `+7 (${d.slice(0, 3)}`;
  if (d.length <= 3) return out;
  out += `) ${d.slice(3, 6)}`;
  if (d.length <= 6) return out;
  out += `-${d.slice(6, 8)}`;
  if (d.length <= 8) return out;
  out += `-${d.slice(8, 10)}`;
  return out;
}

/** Позиции национальных цифр в полной маске +7 (999) 999-99-99. */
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
  if (d.length === 0) return "";
  if (d.length === 10) return `+7${d}`;
  return masked.trim();
}

function applyMaskToInput(input: HTMLInputElement): void {
  const start = input.selectionStart ?? input.value.length;
  const digitsBefore = nationalDigitCountBefore(input.value, start);
  const formatted = formatPhoneRuInput(input.value);
  input.value = formatted;
  const pos = cursorAfterNationalCount(digitsBefore, formatted);
  input.setSelectionRange(pos, pos);
}

function onPhoneBackspace(input: HTMLInputElement, e: KeyboardEvent): void {
  const start = input.selectionStart ?? 0;
  const end = input.selectionEnd ?? start;
  if (start !== end || start === 0) return;

  const charBefore = input.value[start - 1];
  if (!charBefore || /\d/.test(charBefore)) return;

  e.preventDefault();
  const digitsBefore = nationalDigitCountBefore(input.value, start);
  const national = extractNationalDigits(input.value);
  const nextNational =
    digitsBefore <= 0
      ? ""
      : national.slice(0, digitsBefore - 1) + national.slice(digitsBefore);
  const formatted = formatPhoneRuInput(nextNational ? `7${nextNational}` : "");
  input.value = formatted;
  const pos = cursorAfterNationalCount(Math.max(0, digitsBefore - 1), formatted);
  input.setSelectionRange(pos, pos);
}

/** Маска ввода: фиксированные слоты, курсор не прыгает при вставке и Backspace. */
export function attachPhoneMask(input: HTMLInputElement): void {
  if (input.dataset.phoneMaskAttached === "1") return;
  input.dataset.phoneMaskAttached = "1";

  input.addEventListener("input", () => applyMaskToInput(input));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Backspace") onPhoneBackspace(input, e);
  });
  input.addEventListener("focus", () => {
    requestAnimationFrame(() => {
      if (!input.value) input.value = "+7";
      const count = extractNationalDigits(input.value).length;
      const pos = cursorAfterNationalCount(count, input.value);
      input.setSelectionRange(pos, pos);
    });
  });
  input.addEventListener("click", () => {
    requestAnimationFrame(() => {
      const start = input.selectionStart ?? 0;
      if (start < 2 && input.value.startsWith("+7")) {
        const pos = cursorAfterNationalCount(extractNationalDigits(input.value).length, input.value);
        input.setSelectionRange(Math.max(2, pos), Math.max(2, pos));
      }
    });
  });
}
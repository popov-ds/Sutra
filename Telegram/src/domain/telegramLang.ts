import type { AppLanguage } from "../bot/i18n.js";

export function languageFromTelegramCode(code: string | undefined | null): AppLanguage {
  const c = (code ?? "").trim().toLowerCase();
  if (c.startsWith("en")) return "en";
  return "ru";
}
import type { AppLanguage } from "./i18n.js";
import { config } from "../config.js";

export function supportConfigured(): boolean {
  return config.supportEnabled && config.supportPublicUrl.trim().startsWith("https://");
}

/** Web App кнопка только если форма на другом хосте (иначе откроется SPA бота). */
export function supportUseTelegramWebApp(): boolean {
  if (!supportConfigured() || !config.publicBaseUrl.trim().startsWith("https://")) return false;
  try {
    const supportHost = new URL(config.supportPublicUrl.trim()).host;
    const botHost = new URL(config.publicBaseUrl.trim()).host;
    return supportHost !== botHost;
  } catch {
    return false;
  }
}

export function supportFormUrl(telegramId: number, lang: AppLanguage): string {
  const base = config.supportPublicUrl.replace(/\/$/, "");
  const url = new URL(`${base}/`);
  url.searchParams.set("source", "Telegram");
  url.searchParams.set("product_id", "Sutra");
  url.searchParams.set("user_id", String(telegramId));
  url.searchParams.set("lang", lang);
  return url.toString();
}
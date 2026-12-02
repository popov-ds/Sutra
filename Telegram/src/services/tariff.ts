import { strings, type AppLanguage } from "../bot/i18n.js";
import { config } from "../config.js";
import { dbEnabled } from "../db/pool.js";
import { getBotUser } from "../db/botUsers.js";
import { isProActive, proExpiresAt } from "../db/users.js";
import { isProTier } from "../domain/plan.js";

function formatExpires(d: Date, lang: AppLanguage): string {
  const locale = lang === "en" ? "en-US" : "ru-RU";
  return d.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

export async function tariffMessage(telegramId: number, lang: AppLanguage): Promise<string> {
  const t = strings(lang);
  if (dbEnabled()) {
    const pro = await isProActive(telegramId);
    if (!pro) return t.tariffFree(config.freeRecordLimit);
    const exp = await proExpiresAt(telegramId);
    const until = exp ? formatExpires(exp, lang) : "?";
    return t.tariffProActive(until);
  }
  const user = await getBotUser(telegramId);
  if (user && isProTier(user.tier)) {
    const until = user.proExpiresAt ? formatExpires(new Date(user.proExpiresAt), lang) : "?";
    return t.tariffProActive(until);
  }
  return t.tariffFree(config.freeRecordLimit);
}
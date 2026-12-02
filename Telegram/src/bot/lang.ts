import type { AppLanguage } from "./i18n.js";
import { languageFromTelegramCode } from "../domain/telegramLang.js";
import { getUserRow } from "../db/users.js";
import type { BotContext } from "./context.js";

export async function userLanguage(ctx: BotContext): Promise<AppLanguage> {
  const tid = ctx.from?.id;
  if (!tid) return "ru";
  const row = await getUserRow(tid);
  if (row?.language === "en" || row?.language === "ru") return row.language;
  return languageFromTelegramCode(ctx.from?.language_code);
}
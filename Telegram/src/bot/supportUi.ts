import { InlineKeyboard } from "grammy";
import type { BotContext } from "./context.js";
import { supportStrings, type AppLanguage } from "./i18n.js";
import { userLanguage } from "./lang.js";
import { mainMenuExtra, refreshUserChatChrome, restoreMainReplyKeyboard, sendMainReplyKeyboard } from "./menu.js";
import { supportConfigured, supportFormUrl, supportUseTelegramWebApp } from "./supportLink.js";

export async function showSupportForm(ctx: BotContext): Promise<void> {
  const tid = ctx.from?.id;
  if (!tid) return;
  const lang = await userLanguage(ctx);
  const s = supportStrings(lang);

  if (!supportConfigured()) {
    await ctx.reply(s.notConfigured);
    await restoreMainReplyKeyboard(ctx, lang);
    return;
  }

  const url = supportFormUrl(tid, lang);
  const openBtn = supportUseTelegramWebApp()
    ? new InlineKeyboard().webApp(s.openButton, url)
    : new InlineKeyboard().url(s.openButton, url);
  await ctx.reply(s.hint, { reply_markup: openBtn });
  const chatId = ctx.chat?.id;
  if (chatId) await sendMainReplyKeyboard(ctx.api, chatId, tid, lang);
}

export function registerSupportHandlers(bot: import("grammy").Bot<BotContext>): void {
  bot.on("message:web_app_data", async (ctx) => {
    const raw = ctx.message?.web_app_data?.data?.trim();
    if (!raw) return;
    let parsed: { type?: string };
    try {
      parsed = JSON.parse(raw) as { type?: string };
    } catch {
      return;
    }
    if (parsed.type !== "support_ticket") return;
    const tid = ctx.from?.id;
    if (!tid) return;
    const lang = await userLanguage(ctx);
    await ctx.reply(supportStrings(lang).sentConfirmation, await mainMenuExtra(lang, tid));
    await refreshUserChatChrome(ctx, lang);
  });
}
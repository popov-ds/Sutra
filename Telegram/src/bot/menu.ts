import { type Api, type Bot } from "grammy";
import { actionForMenuText, allMenuLabels, strings, type AppLanguage } from "./i18n.js";
import { getUserRow } from "../db/users.js";
import type { BotContext } from "./context.js";
import { userLanguage } from "./lang.js";
import { mainReplyKeyboard } from "./replyKeyboard.js";
import { syncUserChatChrome } from "./menuButton.js";
import { showProInfo } from "./billingFlow.js";
import { sendSettingsMain } from "./settingsFlow.js";
import { tariffMessage } from "../services/tariff.js";
import { showSupportForm } from "./supportUi.js";
import { tryHandlePromoMessage } from "./promoFlow.js";
import type { MessageTarget } from "../telegram/client.js";

const MENU_VALUES = allMenuLabels();

export function isMainMenuText(text: string): boolean {
  return MENU_VALUES.has(text.trim());
}

export async function mainMenuExtra(lang: import("./i18n.js").AppLanguage, _telegramId?: number) {
  return { reply_markup: mainReplyKeyboard(lang) };
}

export async function replyWithMenu(ctx: BotContext, text: string): Promise<void> {
  const lang = await userLanguage(ctx);
  const tid = ctx.from?.id;
  await ctx.reply(text, await mainMenuExtra(lang, tid));
}

const RESTORE_TEXT = "📋";

export async function restoreMainReplyKeyboard(ctx: BotContext, lang?: import("./i18n.js").AppLanguage): Promise<void> {
  const tid = ctx.from?.id;
  const chatId = ctx.chat?.id;
  if (!tid || !chatId) return;
  await sendMainReplyKeyboard(ctx.api, chatId, tid, lang);
}

export async function refreshUserChatChrome(ctx: BotContext, lang?: AppLanguage): Promise<void> {
  const tid = ctx.from?.id;
  const chatId = ctx.chat?.id;
  if (!tid || !chatId) return;
  const l = lang ?? (await userLanguage(ctx));
  await syncUserChatChrome(ctx.api, chatId, tid, l).catch((err) =>
    console.error("syncUserChatChrome:", err),
  );
}

export async function sendMainReplyKeyboard(
  api: Api,
  chatId: number,
  telegramId: number,
  lang?: AppLanguage,
): Promise<void> {
  const row = await getUserRow(telegramId);
  const l: AppLanguage = lang ?? (row?.language === "en" ? "en" : "ru");
  try {
    await api.sendMessage(chatId, RESTORE_TEXT, {
      reply_markup: mainReplyKeyboard(l),
      disable_notification: true,
    });
  } catch (err) {
    console.error("sendMainReplyKeyboard:", err);
  }
}

function targetFromCtx(ctx: BotContext): MessageTarget | null {
  const userId = ctx.from?.id;
  const chatId = ctx.chat?.id;
  if (!userId) return null;
  return { userId, chatId };
}

export function registerMenuHandlers(bot: Bot<BotContext>): void {
  for (const label of MENU_VALUES) {
    bot.hears(label, async (ctx) => {
      const target = targetFromCtx(ctx);
      if (!target?.userId) return;
      const lang = await userLanguage(ctx);
      const text = ctx.message?.text?.trim();
      if (!text) return;
      const action = actionForMenuText(text);
      if (!action) return;

      if (action === "tariff") {
        const msg = await tariffMessage(target.userId, lang);
        await replyWithMenu(ctx, msg);
        return;
      }
      if (action === "settings") {
        await sendSettingsMain(target, lang);
        await restoreMainReplyKeyboard(ctx, lang);
        return;
      }
      if (action === "pro") {
        await showProInfo(target, lang);
        await restoreMainReplyKeyboard(ctx, lang);
        return;
      }
      if (action === "support") {
        await showSupportForm(ctx);
        return;
      }
    });
  }

  bot.command("status", async (ctx) => {
    const target = targetFromCtx(ctx);
    if (!target?.userId) return;
    const lang = await userLanguage(ctx);
    const msg = await tariffMessage(target.userId, lang);
    await replyWithMenu(ctx, msg);
  });

}

export async function sendWelcome(ctx: BotContext): Promise<void> {
  const tid = ctx.from?.id;
  if (!tid) return;
  const lang = await userLanguage(ctx);
  await ctx.reply(strings(lang).welcome, await mainMenuExtra(lang, tid));
  await syncUserChatChrome(ctx.api, ctx.chat!.id, tid, lang).catch((err) =>
    console.error("syncUserChatChrome:", err),
  );
}
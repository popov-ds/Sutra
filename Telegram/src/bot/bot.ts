import { Bot, session } from "grammy";
import { config } from "../config.js";
import { ensureBotUser } from "../db/users.js";
import { setTelegramApi } from "../telegram/client.js";
import { handleProCallback, showProInfo } from "./billingFlow.js";
import type { BotContext, SessionData } from "./context.js";
import { strings } from "./i18n.js";
import { userLanguage } from "./lang.js";
import { registerMenuHandlers, replyWithMenu, sendWelcome } from "./menu.js";
import { syncUserChatChrome } from "./menuButton.js";
import { registerSupportHandlers } from "./supportUi.js";
import {
  PROMO_CANCEL_PAYLOAD,
  PROMO_ENTER_PAYLOAD,
  handlePromoCallback,
  tryHandlePromoMessage,
} from "./promoFlow.js";
import { handleSettingsCallback } from "./settingsFlow.js";
import { languageFromTelegramCode } from "../domain/telegramLang.js";

function messageTarget(ctx: BotContext) {
  const userId = ctx.from?.id;
  const chatId = ctx.chat?.id;
  if (!userId) return null;
  return { userId, chatId };
}

export function createBot(): Bot<BotContext> {
  const bot = new Bot<BotContext>(config.botToken);
  setTelegramApi(bot.api);

  bot.use(
    session({
      initial: (): SessionData => ({}),
    }),
  );

  bot.use(async (ctx, next) => {
    const tid = ctx.from?.id;
    if (tid) {
      const lang = languageFromTelegramCode(ctx.from?.language_code);
      await ensureBotUser(tid, lang);
    }
    await next();
  });

  bot.command("start", async (ctx) => {
    await sendWelcome(ctx);
  });

  bot.command("help", async (ctx) => {
    const tid = ctx.from?.id;
    const lang = await userLanguage(ctx);
    const msg = `${strings(lang).welcome}\n\n${strings(lang).unknown}`;
    await ctx.reply(msg, { reply_markup: (await import("./replyKeyboard.js")).mainReplyKeyboard(lang) });
    if (tid && ctx.chat?.id) {
      await syncUserChatChrome(ctx.api, ctx.chat.id, tid, lang).catch((e) =>
        console.error("syncUserChatChrome:", e),
      );
    }
  });

  bot.command("pro", async (ctx) => {
    const target = messageTarget(ctx);
    if (!target) return;
    const lang = await userLanguage(ctx);
    await showProInfo(target, lang);
  });

  bot.command("settings", async (ctx) => {
    const target = messageTarget(ctx);
    if (!target) return;
    const lang = await userLanguage(ctx);
    const { sendSettingsMain } = await import("./settingsFlow.js");
    await sendSettingsMain(target, lang);
  });

  registerSupportHandlers(bot);
  registerMenuHandlers(bot);

  bot.on("message:text", async (ctx, next) => {
    const tid = ctx.from?.id;
    if (!tid) {
      await next();
      return;
    }
    const text = ctx.message.text.trim();
    if (text.startsWith("/")) {
      await next();
      return;
    }
    const target = messageTarget(ctx);
    const lang = await userLanguage(ctx);
    if (target && (await tryHandlePromoMessage(tid, text, lang, target))) return;
    await next();
  });

  bot.on("callback_query:data", async (ctx) => {
    const data = ctx.callbackQuery.data;
    const target = messageTarget(ctx);
    if (!target) return;
    await ctx.answerCallbackQuery().catch(() => undefined);

    if (data === PROMO_ENTER_PAYLOAD) {
      await handlePromoCallback(target, await userLanguage(ctx));
      return;
    }
    if (data === PROMO_CANCEL_PAYLOAD) {
      const lang = await userLanguage(ctx);
      await showProInfo(target, lang);
      return;
    }
    if (data.startsWith("sutra:pro:")) {
      await handleProCallback(target, data);
      return;
    }
    if (data.startsWith("sutra:set:") || data.startsWith("sutra:lang:")) {
      await handleSettingsCallback(target, data);
      return;
    }
  });

  bot.catch((err) => {
    console.error("Bot error:", err);
  });

  return bot;
}
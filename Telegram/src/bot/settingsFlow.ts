import { getBotUser, upsertBotUser } from "../db/botUsers.js";
import { getTelegramApi, sendMessage, type MaxInlineButton, type MessageTarget } from "../telegram/client.js";
import { strings, type AppLanguage } from "./i18n.js";
import { sendBotMenu } from "./sendMenu.js";
import { sendMainReplyKeyboard } from "./menu.js";
import { syncUserChatChrome } from "./menuButton.js";

async function sendInline(target: MessageTarget, text: string, buttons: MaxInlineButton[][]): Promise<void> {
  await sendMessage({ ...target, text, buttons });
}

async function refreshChatChrome(target: MessageTarget, lang: AppLanguage): Promise<void> {
  const api = getTelegramApi();
  const userId = target.userId;
  const chatId = target.chatId ?? userId;
  if (!api || userId == null || chatId == null) return;
  await sendMainReplyKeyboard(api, chatId, userId, lang);
  await syncUserChatChrome(api, chatId, userId, lang).catch((err) =>
    console.error("syncUserChatChrome (settings):", err),
  );
}

export async function sendSettingsMain(target: MessageTarget, lang?: AppLanguage): Promise<void> {
  const userId = target.userId;
  if (userId == null) return;
  try {
    await upsertBotUser(userId, {});
    const user = await getBotUser(userId);
    const l = lang ?? user?.language ?? "ru";
    const t = strings(l);
    await sendInline(target, t.settings, [
      [{ type: "callback", text: t.btnLanguage, payload: "sutra:set:lang" }],
      [{ type: "callback", text: t.btnBack, payload: "sutra:set:back" }],
    ]);
  } catch (err) {
    const l = lang ?? "ru";
    const t = strings(l);
    console.error("sendSettingsMain:", err);
    await sendBotMenu(target, `${t.settingsTitle}\n\n${t.botTempError}`, l);
  }
}

export async function handleSettingsCallback(target: MessageTarget, payload: string): Promise<void> {
  const userId = target.userId;
  if (userId == null) return;
  const user = await upsertBotUser(userId, {});
  const lang = user.language;
  const t = strings(lang);

  if (payload === "sutra:set:back") {
    await sendBotMenu(target, t.menuRestored, lang);
    return;
  }
  if (payload === "sutra:set:lang") {
    await sendInline(target, t.languageTitle, [
      [{ type: "callback", text: t.langRu, payload: "sutra:lang:ru" }],
      [{ type: "callback", text: t.langEn, payload: "sutra:lang:en" }],
      [{ type: "callback", text: t.btnBack, payload: "sutra:set:main" }],
    ]);
    return;
  }
  if (payload === "sutra:lang:ru" || payload === "sutra:lang:en") {
    const nextLang = payload.endsWith(":en") ? "en" : "ru";
    const updated = await upsertBotUser(userId, { language: nextLang });
    await sendSettingsMain(target, updated.language);
    await refreshChatChrome(target, updated.language);
    return;
  }
  if (payload === "sutra:set:main") {
    const fresh = await getBotUser(userId);
    const l = fresh?.language ?? lang;
    await sendSettingsMain(target, l);
    return;
  }

  console.warn("settings: unknown payload", payload);
  await sendBotMenu(target, t.unknown, lang);
}
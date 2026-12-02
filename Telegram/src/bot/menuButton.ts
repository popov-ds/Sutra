import type { Api } from "grammy";
import type { AppLanguage } from "./i18n.js";
import { strings } from "./i18n.js";
import { issueLaunchToken } from "../miniapp/launchToken.js";
import { miniAppConfigured, miniAppCrmUrl } from "./webApp.js";
import { getUserRow } from "../db/users.js";

const COMMANDS_RU = [
  { command: "start", description: "Главное меню" },
  { command: "help", description: "Справка" },
  { command: "status", description: "Тариф" },
  { command: "settings", description: "Настройки" },
  { command: "pro", description: "Подписка Pro" },
] as const;

const COMMANDS_EN = [
  { command: "start", description: "Main menu" },
  { command: "help", description: "Help" },
  { command: "status", description: "Plan" },
  { command: "settings", description: "Settings" },
  { command: "pro", description: "Pro subscription" },
] as const;

function commandsFor(lang: AppLanguage) {
  return lang === "en" ? [...COMMANDS_EN] : [...COMMANDS_RU];
}

export async function syncUserChatChrome(
  api: Api,
  chatId: number,
  telegramId: number,
  lang: AppLanguage,
): Promise<void> {
  await api.setMyCommands(commandsFor(lang), {
    scope: { type: "chat", chat_id: chatId },
  });

  if (miniAppConfigured()) {
    let url = miniAppCrmUrl();
    try {
      const launch = await issueLaunchToken(telegramId);
      url = miniAppCrmUrl(launch);
    } catch (err) {
      console.error("issueLaunchToken (menu button):", err);
    }
    const text = strings(lang).btnSutra;
    await api.setChatMenuButton({
      chat_id: chatId,
      menu_button: {
        type: "web_app",
        text,
        web_app: { url },
      },
    });
    return;
  }

  await api
    .setChatMenuButton({
      chat_id: chatId,
      menu_button: { type: "default" },
    })
    .catch(() => undefined);
  await api.setChatMenuButton({
    chat_id: chatId,
    menu_button: { type: "commands" },
  });
}

export async function setupGlobalMenuButton(api: Api): Promise<void> {
  await api.setMyCommands([...COMMANDS_RU]);
  await api.setMyCommands([...COMMANDS_EN], { language_code: "en" });
  await api.setChatMenuButton({ menu_button: { type: "default" } }).catch(() => undefined);
  await api.setChatMenuButton({ menu_button: { type: "commands" } });
}

export async function defaultLangForTelegramId(telegramId: number): Promise<AppLanguage> {
  const row = await getUserRow(telegramId);
  if (row?.language === "en" || row?.language === "ru") return row.language;
  return "ru";
}
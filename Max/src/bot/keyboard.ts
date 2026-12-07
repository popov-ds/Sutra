import { config, miniAppConfigured } from "../config.js";
import type { MaxInlineButton } from "../max/client.js";
import { MENU_PAYLOADS, strings, type AppLanguage } from "./i18n.js";
import { helpConfigured, helpPageUrl } from "./helpLink.js";
import { supportConfigured, supportFormUrl } from "./supportLink.js";

function appendMainMenuRows(rows: MaxInlineButton[][], lang: AppLanguage, maxUserId: number): void {
  const t = strings(lang);
  rows.push([
    { type: "callback", text: t.btnTariff, payload: MENU_PAYLOADS.tariff },
    { type: "callback", text: t.btnPro, payload: MENU_PAYLOADS.pro },
  ]);

  const rowSettings: MaxInlineButton[] = [
    { type: "callback", text: t.btnSettings, payload: MENU_PAYLOADS.settings },
  ];
  if (supportConfigured()) {
    rowSettings.push({ type: "link", text: t.btnSupport, url: supportFormUrl(maxUserId, lang) });
  }
  rows.push(rowSettings);

  if (helpConfigured()) {
    rows.push([{ type: "link", text: t.btnHelp, url: helpPageUrl() }]);
  }
}

/** Inline-меню: до 2 кнопок в ряду (рекомендация MAX по длине текста). */
export function mainMenuKeyboard(lang: AppLanguage, maxUserId: number): MaxInlineButton[][] {
  const t = strings(lang);
  const rows: MaxInlineButton[][] = [];

  if (config.maxBotWebApp) {
    rows.push([{ type: "open_app", text: t.btnSutra, web_app: config.maxBotWebApp }]);
  } else if (miniAppConfigured()) {
    rows.push([
      {
        type: "link",
        text: t.btnSutra,
        url: `${config.publicBaseUrl}/miniapp/`,
      },
    ]);
  }

  appendMainMenuRows(rows, lang, maxUserId);
  return rows;
}

/** Только callback — если link/open_app ломают клавиатуру в API. */
export function mainMenuKeyboardCallbacksOnly(lang: AppLanguage, maxUserId: number): MaxInlineButton[][] {
  const rows: MaxInlineButton[][] = [];
  appendMainMenuRows(rows, lang, maxUserId);
  return rows;
}
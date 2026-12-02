import { Api, InlineKeyboard, Keyboard } from "grammy";
import type { AppLanguage } from "../bot/i18n.js";
import { mainReplyKeyboard } from "../bot/replyKeyboard.js";

let telegramApi: Api | null = null;

export function setTelegramApi(api: Api): void {
  telegramApi = api;
}

export function getTelegramApi(): Api | null {
  return telegramApi;
}

export type MaxInlineButton =
  | { type: "link"; text: string; url: string }
  | { type: "open_app"; text: string; url?: string; web_app?: string; payload?: string }
  | { type: "callback"; text: string; payload: string }
  | { type: "message"; text: string };

export type MessageTarget = {
  userId?: number;
  chatId?: number;
};

export type SendMessageParams = MessageTarget & {
  text: string;
  buttons?: MaxInlineButton[][];
  format?: "markdown" | "html";
};

function chatIdFromTarget(target: MessageTarget): number | null {
  const id = target.chatId ?? target.userId;
  return id != null && Number.isFinite(id) ? id : null;
}

function buttonsToInline(rows: MaxInlineButton[][]): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const row of rows) {
    for (const btn of row) {
      if (btn.type === "link") {
        kb.url(btn.text, btn.url);
      } else if (btn.type === "callback") {
        kb.text(btn.text, btn.payload);
      } else if (btn.type === "message") {
        kb.text(btn.text, btn.text);
      }
    }
    kb.row();
  }
  return kb;
}

export async function sendMessage(params: SendMessageParams): Promise<void> {
  const api = telegramApi;
  if (!api) throw new Error("Telegram API not initialized");
  const chatId = chatIdFromTarget(params);
  if (chatId == null) throw new Error("sendMessage: missing chat id");
  const extra: { reply_markup?: InlineKeyboard; parse_mode?: "HTML" | "Markdown" } = {};
  if (params.buttons?.length) extra.reply_markup = buttonsToInline(params.buttons);
  if (params.format === "html") extra.parse_mode = "HTML";
  if (params.format === "markdown") extra.parse_mode = "Markdown";
  await api.sendMessage(chatId, params.text, extra);
}

export async function sendMessageWithMenu(
  target: MessageTarget,
  text: string,
  _buttonRows: MaxInlineButton[][],
  options?: { format?: "markdown" | "html" },
): Promise<void> {
  await sendMessage({ ...target, text, format: options?.format });
}

/** Сообщение + главная reply-клавиатура (без inline-меню MAX). */
export async function sendWithReplyMenu(
  target: MessageTarget,
  text: string,
  lang: AppLanguage,
  options?: { format?: "markdown" | "html"; disableNotification?: boolean },
): Promise<void> {
  const api = telegramApi;
  if (!api) throw new Error("Telegram API not initialized");
  const chatId = chatIdFromTarget(target);
  if (chatId == null) throw new Error("sendWithReplyMenu: missing chat id");
  const extra: {
    reply_markup?: Keyboard;
    parse_mode?: "HTML" | "Markdown";
    disable_notification?: boolean;
  } = {
    reply_markup: mainReplyKeyboard(lang),
    disable_notification: options?.disableNotification,
  };
  if (options?.format === "html") extra.parse_mode = "HTML";
  if (options?.format === "markdown") extra.parse_mode = "Markdown";
  await api.sendMessage(chatId, text, extra);
}
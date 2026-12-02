import { Keyboard } from "grammy";
import { strings, type AppLanguage } from "./i18n.js";

/** Reply: «Настройки»|«Pro», «Тариф»|«Поддержка». Mini App — кнопка слева от ввода. */
export function mainReplyKeyboard(lang: AppLanguage): Keyboard {
  const t = strings(lang);
  return new Keyboard()
    .text(t.btnSettings)
    .text(t.btnPro)
    .row()
    .text(t.btnTariff)
    .text(t.btnSupport)
    .resized()
    .persistent();
}
import { sendWithReplyMenu, type MessageTarget } from "../telegram/client.js";
import type { AppLanguage } from "./i18n.js";

export async function sendBotMenu(
  target: MessageTarget,
  text: string,
  lang: AppLanguage,
  options?: { markdown?: boolean },
): Promise<void> {
  await sendWithReplyMenu(target, text, lang, {
    format: options?.markdown ? "markdown" : undefined,
  });
}
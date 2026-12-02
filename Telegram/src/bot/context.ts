import type { Context, SessionFlavor } from "grammy";

export type SessionData = {
  promoAwait?: boolean;
};

export type BotContext = Context & SessionFlavor<SessionData>;
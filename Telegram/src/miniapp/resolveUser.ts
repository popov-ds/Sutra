import { config } from "../config.js";
import { validateWebAppInitData } from "./telegramAuth.js";
import { verifyLaunchToken } from "./launchToken.js";

export function resolveTelegramId(
  searchParams: URLSearchParams,
  initDataHeader: string | undefined,
): number | null {
  const launch = searchParams.get("launch");
  const initData =
    searchParams.get("initData")?.trim() ||
    searchParams.get("tgWebAppData")?.trim() ||
    (typeof initDataHeader === "string" ? initDataHeader.trim() : "");
  let telegramId: number | null = null;
  if (launch) {
    const claims = verifyLaunchToken(launch);
    if (claims) telegramId = claims.telegramId;
  }
  if (telegramId === null && initData) {
    const validated = validateWebAppInitData(initData, config.botToken);
    if (validated) telegramId = validated.user.id;
  }
  return telegramId;
}
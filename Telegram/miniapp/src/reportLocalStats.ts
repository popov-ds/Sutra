import { countClients } from "./db/localDb.js";
import { apiUrl, buildTelegramApiAuth, resolveTelegramAuth } from "./tgBridge.js";

/** Сообщаем серверу число клиентов (для «Синхронизировать» в чате бота). */
export async function reportLocalClientCount(): Promise<void> {
  try {
    const clients = await countClients();
    const { initData, launch } = await resolveTelegramAuth();
    if (!initData && !launch) return;

    const { headers, search } = buildTelegramApiAuth(initData, launch);
    headers["Content-Type"] = "application/json";
    const q = search ? `?${search}` : "";

    await fetch(apiUrl(`/api/local-stats${q}`), {
      method: "POST",
      headers,
      credentials: "same-origin",
      body: JSON.stringify({ clients }),
    });
  } catch {
    /* не мешаем CRM */
  }
}
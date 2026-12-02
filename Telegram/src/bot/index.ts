import { assertBotReady, config, miniAppConfigured } from "../config.js";
import { migrate } from "../db/migrate.js";
import { dbEnabled } from "../db/pool.js";
import { syncPromoCodesFromEnv } from "../db/promo.js";
import { listenHttp } from "../http/server.js";
import { createBot } from "./bot.js";
import { setupGlobalMenuButton } from "./menuButton.js";
import { dispatchPendingNotifications } from "../services/notificationDispatch.js";
import { startNotificationPollScheduler } from "../services/notificationPollScheduler.js";
import { startMorningDigestScheduler } from "../services/morningDigestScheduler.js";

async function main(): Promise<void> {
  assertBotReady();
  if (dbEnabled()) {
    await migrate();
    const promoN = await syncPromoCodesFromEnv();
    console.log(`Postgres OK, promo codes synced: ${promoN}`);
  } else {
    console.warn("DATABASE_URL не задан — bot_users.json (dev only)");
  }

  const bot = createBot();
  listenHttp(bot);

  await setupGlobalMenuButton(bot.api).catch((err) => console.error("setupGlobalMenuButton:", err));

  if (miniAppConfigured()) {
    console.log(`Mini App: ${config.publicBaseUrl}/miniapp/`);
  } else {
    console.warn("PUBLIC_BASE_URL без https — Mini App из Telegram не откроется.");
  }

  if (!config.supportEnabled) {
    console.log("Support form: отключена (SUPPORT_ENABLED=0)");
  } else if (config.supportPublicUrl) {
    const via =
      config.supportPublicUrlSource === "explicit"
        ? "SUPPORT_PUBLIC_URL"
        : "PUBLIC_BASE_URL/support (fallback, nginx → DreamerSoftSupport)";
    console.log(`Support form: ${config.supportPublicUrl} (${via})`);
  } else {
    console.warn(
      "Support form: недоступна (задайте SUPPORT_PUBLIC_URL или https PUBLIC_BASE_URL + прокси /support/)",
    );
  }

  if (dbEnabled()) {
    try {
      await dispatchPendingNotifications();
      console.log("notifications: рассылка при старте");
    } catch (err) {
      console.error("notifications startup:", err);
    }
    startNotificationPollScheduler();
    startMorningDigestScheduler();
  }

  console.log("Starting bot (long polling)...");
  await bot.start();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
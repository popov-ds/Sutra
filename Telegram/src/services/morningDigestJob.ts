import type { AppLanguage } from "../bot/i18n.js";
import { todayIsoInTimeZone } from "../domain/digestDates.js";
import { formatTouchNotification } from "../domain/morningDigest.js";
import { config } from "../config.js";
import { dbEnabled } from "../db/pool.js";
import { listDigestRecipients, markDigestSent } from "../db/digest.js";
import { sendMessage } from "../telegram/client.js";
import { loadDigestTasksForDay, markOverdueInCloud } from "./morningDigestTasks.js";
import { supabaseAdminEnabled } from "./supabaseAdmin.js";

const SEND_GAP_MS = 200;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function runMorningDigestJob(now = new Date()): Promise<void> {
  if (!config.morningDigestEnabled || !dbEnabled() || !supabaseAdminEnabled()) {
    return;
  }

  const touchOn = todayIsoInTimeZone(config.morningDigestTz, now);
  const recipients = await listDigestRecipients(touchOn);
  if (recipients.length === 0) {
    console.log(`morning-digest: нет получателей на ${touchOn}`);
    return;
  }

  console.log(`morning-digest: ${touchOn}, получателей ${recipients.length}`);

  let messages = 0;
  let empty = 0;
  let failed = 0;

  for (const row of recipients) {
    const lang: AppLanguage = row.language === "en" ? "en" : "ru";
    try {
      await markOverdueInCloud(row.supabaseUserId, touchOn);
      const tasks = await loadDigestTasksForDay(row.supabaseUserId, touchOn, lang);
      if (tasks.length === 0) {
        await markDigestSent(row.userId, touchOn);
        empty += 1;
        continue;
      }
      for (const task of tasks) {
        await sendMessage({
          userId: row.telegramId,
          text: formatTouchNotification(task, touchOn, lang),
        });
        messages += 1;
        await sleep(SEND_GAP_MS);
      }
      await markDigestSent(row.userId, touchOn);
    } catch (err) {
      failed += 1;
      console.error(`morning-digest: telegram_id=${row.telegramId}:`, err);
    }
  }

  console.log(`morning-digest: готово — сообщений ${messages}, пусто ${empty}, ошибок ${failed}`);
}
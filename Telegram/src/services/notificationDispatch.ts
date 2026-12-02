import type { AppLanguage } from "../bot/i18n.js";
import { dbEnabled } from "../db/pool.js";
import { getPool } from "../db/pool.js";
import { sendMessage } from "../telegram/client.js";

type LatestNotification = {
  id: string;
  message: string;
  planStartsWith: string | null;
};

type UserRow = {
  id: string;
  telegram_id: string;
  language: string;
};

function pickLocalizedText(message: string, language: string): string {
  const [ru = "", en = ""] = message.split("#", 2);
  const lang: AppLanguage = language === "en" ? "en" : "ru";
  const text = lang === "ru" ? ru : en;
  return text.trim();
}

function normalizePlanFilter(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

async function loadLatestNotification(): Promise<LatestNotification | null> {
  const res = await getPool().query<{
    id: string;
    message: string;
    plan_starts_with: string | null;
  }>(
    `SELECT id::text, message, plan_starts_with FROM notifications ORDER BY id DESC LIMIT 1`,
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    message: row.message,
    planStartsWith: row.plan_starts_with,
  };
}

async function loadUsersBehindNotification(maxId: bigint, planStartsWith: string | null): Promise<UserRow[]> {
  const filter = normalizePlanFilter(planStartsWith);
  const baseFrom = `FROM users u
     LEFT JOIN settings s ON s.user_id = u.id
     LEFT JOIN notified_users n ON n.user_id = u.id
     WHERE (n.last_notification_id IS NULL OR n.last_notification_id < $1::bigint)`;

  if (!filter) {
    const res = await getPool().query<UserRow>(
      `SELECT u.id::text, u.telegram_id::text, COALESCE(s.language, 'ru') AS language
       ${baseFrom}
       ORDER BY u.id`,
      [maxId.toString()],
    );
    return res.rows;
  }

  if (filter.toLowerCase() === "free") {
    const res = await getPool().query<UserRow>(
      `SELECT u.id::text, u.telegram_id::text, COALESCE(s.language, 'ru') AS language
       ${baseFrom}
         AND NOT EXISTS (
           SELECT 1 FROM subscriptions sub
           WHERE sub.user_id = u.id AND sub.expires_at > now()
         )
       ORDER BY u.id`,
      [maxId.toString()],
    );
    return res.rows;
  }

  const res = await getPool().query<UserRow>(
    `SELECT u.id::text, u.telegram_id::text, COALESCE(s.language, 'ru') AS language
     ${baseFrom}
       AND EXISTS (
         SELECT 1 FROM subscriptions sub
         WHERE sub.user_id = u.id
           AND sub.expires_at > now()
           AND lower(sub.plan) LIKE lower($2) || '%'
       )
     ORDER BY u.id`,
    [maxId.toString(), filter],
  );
  return res.rows;
}

async function markUserNotified(userId: string, maxId: bigint): Promise<void> {
  await getPool().query(
    `INSERT INTO notified_users (user_id, last_notification_id, updated_at)
     VALUES ($2::bigint, $1::bigint, now())
     ON CONFLICT (user_id) DO UPDATE
     SET last_notification_id = EXCLUDED.last_notification_id, updated_at = now()`,
    [maxId.toString(), userId],
  );
}

/** После старта: разослать последнее уведомление по фильтру plan_starts_with. */
export async function dispatchPendingNotifications(): Promise<void> {
  if (!dbEnabled()) return;

  const latest = await loadLatestNotification();
  if (!latest) {
    console.log("notifications: таблица пуста, пропуск");
    return;
  }

  const maxId = BigInt(latest.id);
  const planFilter = normalizePlanFilter(latest.planStartsWith);
  const users = await loadUsersBehindNotification(maxId, planFilter);
  if (users.length === 0) {
    console.log(`notifications: все пользователи уже на id=${maxId}`);
    return;
  }

  const audience = planFilter ?? "all";
  console.log(`notifications: id=${maxId}, аудитория=${audience}, к отправке ${users.length} пользователей`);

  let sent = 0;
  let markedOnly = 0;
  let failed = 0;

  for (const row of users) {
    const text = pickLocalizedText(latest.message, row.language);
    const telegramId = Number(row.telegram_id);
    if (!Number.isFinite(telegramId)) {
      console.warn(`notifications: пропуск user id=${row.id}, неверный telegram_id`);
      continue;
    }

    if (!text) {
      await markUserNotified(row.id, maxId);
      markedOnly += 1;
      continue;
    }

    try {
      await sendMessage({ userId: telegramId, text });
      await markUserNotified(row.id, maxId);
      sent += 1;
    } catch (err) {
      failed += 1;
      console.error(`notifications: не отправлено telegram_id=${telegramId}:`, err);
    }
  }

  console.log(
    `notifications: готово id=${maxId} — отправлено ${sent}, без текста (отмечено) ${markedOnly}, ошибок ${failed}`,
  );
}
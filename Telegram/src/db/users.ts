import type { PoolClient } from "pg";
import type { AppLanguage } from "../bot/i18n.js";
import { dbEnabled } from "./pool.js";
import { getPool } from "./pool.js";

let cloudEmailColumnReady = false;

/** После 005 (DROP) без 006 бот и Mini App падают на SELECT cloud_email. */
export async function ensureCloudEmailColumn(): Promise<void> {
  if (cloudEmailColumnReady || !dbEnabled()) return;
  try {
    await getPool().query(`ALTER TABLE settings ADD COLUMN IF NOT EXISTS cloud_email TEXT`);
    cloudEmailColumnReady = true;
  } catch (err) {
    console.error("ensureCloudEmailColumn:", err);
    cloudEmailColumnReady = true;
  }
}

type UserRow = {
  language: string;
  cloud_email: string | null;
};

function db(client?: PoolClient) {
  return client ?? getPool();
}

const userIdByMaxSql = `(SELECT id FROM users WHERE telegram_id = $1)`;

export async function ensureBotUser(
  telegramId: number,
  defaultLanguage: AppLanguage = "ru",
  client?: PoolClient,
): Promise<void> {
  await db(client).query(
    `INSERT INTO users (telegram_id)
     VALUES ($1)
     ON CONFLICT (telegram_id) DO NOTHING`,
    [telegramId],
  );
  const userIdRes = await db(client).query<{ id: string }>(`SELECT id FROM users WHERE telegram_id = $1`, [telegramId]);
  const userId = Number(userIdRes.rows[0]!.id);
  await db(client).query(
    `INSERT INTO settings (user_id, language)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, defaultLanguage],
  );
  await db(client).query(
    `INSERT INTO notified_users (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
    [userId],
  );
}

export async function isProActive(telegramId: number): Promise<boolean> {
  const res = await getPool().query<{ ok: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM subscriptions
       WHERE user_id = ${userIdByMaxSql} AND expires_at > now()
     ) AS ok`,
    [telegramId],
  );
  return res.rows[0]?.ok ?? false;
}

export async function proExpiresAt(telegramId: number): Promise<Date | null> {
  const res = await getPool().query<{ e: Date }>(
    `SELECT MAX(expires_at) AS e FROM subscriptions
     WHERE user_id = ${userIdByMaxSql} AND expires_at > now()`,
    [telegramId],
  );
  return res.rows[0]?.e ?? null;
}

export async function getUserRow(telegramId: number): Promise<UserRow | null> {
  await ensureCloudEmailColumn();
  const res = await getPool().query<UserRow>(
    `SELECT s.language, s.cloud_email
     FROM settings s
     INNER JOIN users u ON u.id = s.user_id
     WHERE u.telegram_id = $1`,
    [telegramId],
  );
  return res.rows[0] ?? null;
}

export async function setCloudEmail(telegramId: number, email: string | null): Promise<void> {
  await ensureCloudEmailColumn();
  await ensureBotUser(telegramId);
  await getPool().query(
    `UPDATE settings SET cloud_email = $2, updated_at = now()
     WHERE user_id = ${userIdByMaxSql}`,
    [telegramId, email],
  );
}

export async function patchUser(
  telegramId: number,
  patch: {
    language?: AppLanguage;
    cloudEmail?: string | null;
  },
): Promise<void> {
  await ensureBotUser(telegramId, patch.language ?? "ru");
  if (patch.language !== undefined) {
    await getPool().query(
      `UPDATE settings SET language = $2, updated_at = now()
       WHERE user_id = ${userIdByMaxSql}`,
      [telegramId, patch.language],
    );
  }
  if (patch.cloudEmail !== undefined) {
    await setCloudEmail(telegramId, patch.cloudEmail);
  }
}
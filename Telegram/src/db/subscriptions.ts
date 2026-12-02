import type { PoolClient } from "pg";
import type { ProPlanId } from "../domain/billingPlans.js";
import { PLAN_DAYS, planIdForGrantDays } from "../domain/billingPlans.js";
import { getPool } from "./pool.js";
import { ensureBotUser } from "./users.js";

export type SubscriptionProvider = "promo" | "manual" | "yookassa" | "rustore";

const userIdByMaxSql = `(SELECT id FROM users WHERE telegram_id = $1)`;

export async function activatePro(
  telegramId: number,
  plan: ProPlanId,
  provider: SubscriptionProvider,
  externalPaymentId: string | null,
): Promise<{ expiresAt: Date; alreadyProcessed: boolean }> {
  const pool = getPool();
  if (externalPaymentId) {
    const dup = await pool.query(
      `SELECT id FROM subscriptions
       WHERE provider = $1 AND external_payment_id = $2`,
      [provider, externalPaymentId],
    );
    if ((dup.rowCount ?? 0) > 0) {
      const active = await pool.query<{ e: Date }>(
        `SELECT MAX(expires_at) AS e FROM subscriptions
         WHERE user_id = ${userIdByMaxSql} AND expires_at > now()`,
        [telegramId],
      );
      return {
        expiresAt: active.rows[0]?.e ?? new Date(),
        alreadyProcessed: true,
      };
    }
  }

  const days = PLAN_DAYS[plan];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureBotUser(telegramId, "ru", client);
    const cur = await client.query<{ e: Date | null }>(
      `SELECT MAX(expires_at) AS e FROM subscriptions
       WHERE user_id = ${userIdByMaxSql} AND expires_at > now()`,
      [telegramId],
    );
    const now = new Date();
    const base =
      cur.rows[0]?.e && new Date(cur.rows[0].e) > now ? new Date(cur.rows[0].e) : now;
    const expiresAt = new Date(base.getTime() + days * 86400000);
    await client.query(
      `INSERT INTO subscriptions (user_id, plan, provider, external_payment_id, expires_at)
       VALUES (${userIdByMaxSql}, $2, $3, $4, $5)`,
      [telegramId, plan, provider, externalPaymentId, expiresAt.toISOString()],
    );
    await client.query("COMMIT");
    return { expiresAt, alreadyProcessed: false };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function grantProDays(
  telegramId: number,
  days: number,
  provider: SubscriptionProvider,
  externalPaymentId: string | null,
  existingClient?: PoolClient,
  planLabel?: string,
): Promise<{ expiresAt: Date }> {
  if (days <= 0) throw new Error("days must be positive");
  const pool = getPool();
  const client = existingClient ?? (await pool.connect());
  const own = !existingClient;
  try {
    if (own) await client.query("BEGIN");
    await ensureBotUser(telegramId, "ru", client);
    const cur = await client.query<{ e: Date | null }>(
      `SELECT MAX(expires_at) AS e FROM subscriptions
       WHERE user_id = ${userIdByMaxSql} AND expires_at > now()`,
      [telegramId],
    );
    const now = new Date();
    const base =
      cur.rows[0]?.e && new Date(cur.rows[0].e) > now ? new Date(cur.rows[0].e) : now;
    const expiresAt = new Date(base.getTime() + days * 86400000);
    const plan = planLabel?.trim() || planIdForGrantDays(days);
    await client.query(
      `INSERT INTO subscriptions (user_id, plan, provider, external_payment_id, expires_at)
       VALUES (${userIdByMaxSql}, $2, $3, $4, $5)`,
      [telegramId, plan, provider, externalPaymentId, expiresAt.toISOString()],
    );
    if (own) await client.query("COMMIT");
    return { expiresAt };
  } catch (err) {
    if (own) await client.query("ROLLBACK");
    throw err;
  } finally {
    if (own) client.release();
  }
}
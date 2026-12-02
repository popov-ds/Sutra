import { dbEnabled } from "../db/pool.js";
import { getPool } from "../db/pool.js";
import { dispatchPendingNotifications } from "./notificationDispatch.js";

const POLL_MS = 5 * 60 * 1000;

let lastSeenNotificationId = 0n;
let started = false;

async function maxNotificationId(): Promise<bigint> {
  const res = await getPool().query<{ m: string }>(
    `SELECT COALESCE(MAX(id), 0)::text AS m FROM notifications`,
  );
  return BigInt(res.rows[0]?.m ?? "0");
}

async function hasUsersBehindLatest(maxId: bigint): Promise<boolean> {
  const res = await getPool().query<{ ok: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM users u
       LEFT JOIN notified_users n ON n.user_id = u.id
       WHERE n.last_notification_id IS NULL OR n.last_notification_id < $1::bigint
     ) AS ok`,
    [maxId.toString()],
  );
  return res.rows[0]?.ok ?? false;
}

async function tick(): Promise<void> {
  if (!dbEnabled()) return;
  const maxId = await maxNotificationId();
  if (maxId === 0n) return;

  const isNew = maxId > lastSeenNotificationId;
  const hasPending = await hasUsersBehindLatest(maxId);
  if (!isNew && !hasPending) return;

  if (isNew) {
    console.log(`notifications poll: новая запись id=${maxId} (было ${lastSeenNotificationId})`);
  } else {
    console.log(`notifications poll: догоняющая рассылка id=${maxId}`);
  }

  try {
    await dispatchPendingNotifications();
    if (isNew) lastSeenNotificationId = maxId;
  } catch (err) {
    console.error("notifications poll:", err);
  }
}

export function startNotificationPollScheduler(): void {
  if (started) return;
  if (!dbEnabled()) return;
  started = true;

  void (async () => {
    lastSeenNotificationId = await maxNotificationId();
    console.log(
      `notifications poll: каждые ${POLL_MS / 60_000} мин, max(id)=${lastSeenNotificationId}`,
    );
  })();

  setInterval(() => void tick(), POLL_MS);
}
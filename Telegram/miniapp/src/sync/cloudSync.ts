import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "sql.js";
import { emitDataChanged } from "../data/events.js";
import { getLocalDb, persistDb } from "../db/localDb.js";
import { applyRemoteChanges, loadLocalRowsForPush } from "./cloudApply.js";
import { pullFromSupabase, upsertRecords } from "./supabaseAdapter.js";
import {
  fetchServerSyncRevision,
  loadLocalSyncRevision,
  persistLocalSyncRevisionFromServer,
} from "./syncRevision.js";
import { SYNC_ENTITIES, type RemoteRecord, type SyncEntity } from "./syncTypes.js";

const CURSOR_KEY = "sync_cursor";
const PUSH_WATERMARK_KEY = "sync_push_watermark";

let client: SupabaseClient | null = null;

export function getSupabase(url: string, anonKey: string): SupabaseClient {
  if (!client) client = createClient(url, anonKey);
  return client;
}

export async function sendEmailOtp(supabase: SupabaseClient, email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({ email });
  if (error) throw error;
}

export async function verifyEmailOtp(supabase: SupabaseClient, email: string, code: string) {
  const result = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (result.error) throw result.error;
  return result;
}

export type CloudSyncResult = {
  clients: number;
  pushed: number;
  pulled: number;
};

export type CloudSyncOptions = {
  /** Кнопка «Синхронизировать»: отправить все локальные строки. */
  fullPush?: boolean;
};

function loadMeta(db: Database, key: string): string | null {
  const stmt = db.prepare("SELECT value FROM meta WHERE key = ?");
  stmt.bind([key]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const row = stmt.getAsObject() as { value: string };
  stmt.free();
  return row.value ?? null;
}

function saveMeta(db: Database, key: string, value: string): void {
  db.run(
    "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value],
  );
}

function mapRowForPush(entity: SyncEntity, row: Record<string, unknown>, userId: string): RemoteRecord {
  const base: RemoteRecord = {
    ...row,
    id: String(row.id),
    user_id: userId,
    updated_at: String(row.updated_at),
    deleted_at: row.deleted_at == null ? null : String(row.deleted_at),
  };
  if (entity === "products" && base.duration_days != null) {
    base.duration_days = Number(base.duration_days);
  }
  return base;
}

async function pushLocalChanges(
  supabase: SupabaseClient,
  userId: string,
  db: Database,
  options?: CloudSyncOptions,
): Promise<number> {
  const watermark = options?.fullPush ? null : loadMeta(db, PUSH_WATERMARK_KEY);
  let pushed = 0;
  let maxUpdated = watermark ?? "";

  for (const entity of SYNC_ENTITIES) {
    const rows = loadLocalRowsForPush(db, entity, watermark);
    if (rows.length === 0) continue;

    const records = rows.map((row) => mapRowForPush(entity, row, userId));
    await upsertRecords(supabase, entity, records);
    pushed += records.length;
    for (const record of records) {
      const ts = String(record.updated_at);
      if (ts > maxUpdated) maxUpdated = ts;
    }
  }

  if (pushed > 0 && maxUpdated) {
    saveMeta(db, PUSH_WATERMARK_KEY, maxUpdated);
    await persistDb();
  }

  return pushed;
}

export async function runCloudSyncPull(supabase: SupabaseClient): Promise<number> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("supabase_no_session");

  const userId = data.session.user.id;
  const db = await getLocalDb();
  const cursor = loadMeta(db, CURSOR_KEY);

  const pulled = await pullFromSupabase(supabase, userId, cursor);
  let applied = 0;
  if (pulled.changes.length > 0) {
    applied = applyRemoteChanges(db, pulled.changes);
    if (pulled.cursor) saveMeta(db, CURSOR_KEY, pulled.cursor);
    await persistDb();
  } else if (pulled.cursor && pulled.cursor !== (cursor ?? "")) {
    saveMeta(db, CURSOR_KEY, pulled.cursor);
    await persistDb();
  }

  await persistLocalSyncRevisionFromServer(supabase, userId, db);

  if (applied > 0) emitDataChanged();
  return applied;
}

/** Лёгкая проверка revision; pull только если на сервере новее. */
export async function runCloudSyncPullIfStale(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) return false;

  const userId = data.session.user.id;
  const db = await getLocalDb();
  const local = loadLocalSyncRevision(db);
  const server = await fetchServerSyncRevision(supabase, userId);
  if (server <= local) return false;

  await runCloudSyncPull(supabase);
  return true;
}

export async function runCloudSyncPush(
  supabase: SupabaseClient,
  options?: CloudSyncOptions,
): Promise<number> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("supabase_no_session");

  const db = await getLocalDb();
  const userId = data.session.user.id;
  const pushed = await pushLocalChanges(supabase, userId, db, options);
  await persistLocalSyncRevisionFromServer(supabase, userId, db);
  return pushed;
}

export async function runCloudSync(
  supabase: SupabaseClient,
  options?: CloudSyncOptions,
): Promise<CloudSyncResult> {
  const applied = await runCloudSyncPull(supabase);
  const pushed = await runCloudSyncPush(supabase, options);

  const db = await getLocalDb();
  const row = db.exec(`SELECT COUNT(*) AS c FROM clients WHERE deleted_at IS NULL`)[0]?.values[0]?.[0];
  const clients = typeof row === "number" ? row : Number(row ?? 0);

  return { clients, pushed, pulled: applied };
}
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "sql.js";
import { getLocalDb, persistDb } from "../db/localDb.js";

export const SYNC_REVISION_META_KEY = "sync_server_revision";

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

export async function fetchServerSyncRevision(
  client: SupabaseClient,
  userId: string,
): Promise<number> {
  const { data, error } = await client
    .from("user_sync_state")
    .select("revision")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return Number(data?.revision ?? 0);
}

export function loadLocalSyncRevision(db: Database): number {
  const raw = loadMeta(db, SYNC_REVISION_META_KEY);
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function saveLocalSyncRevision(db: Database, revision: number): void {
  saveMeta(db, SYNC_REVISION_META_KEY, String(revision));
}

export async function persistLocalSyncRevisionFromServer(
  supabase: SupabaseClient,
  userId: string,
  db?: Database,
): Promise<number> {
  const store = db ?? (await getLocalDb());
  const revision = await fetchServerSyncRevision(supabase, userId);
  saveLocalSyncRevision(store, revision);
  if (!db) await persistDb();
  return revision;
}

export async function isServerRevisionAhead(
  supabase: SupabaseClient,
  userId: string,
  localRevision: number,
): Promise<boolean> {
  const server = await fetchServerSyncRevision(supabase, userId);
  return server > localRevision;
}
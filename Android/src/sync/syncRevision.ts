import type { SupabaseClient } from '@supabase/supabase-js';
import type { SQLiteDatabase } from 'expo-sqlite';

import { ensureSettingsTable } from '@/data/settings';

export const SYNC_REVISION_META_KEY = 'sync_server_revision';

export async function fetchServerSyncRevision(
  client: SupabaseClient,
  userId: string,
): Promise<number> {
  const { data, error } = await client
    .from('user_sync_state')
    .select('revision')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return Number(data?.revision ?? 0);
}

export async function loadLocalSyncRevision(db: SQLiteDatabase): Promise<number> {
  await ensureSettingsTable(db);
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    SYNC_REVISION_META_KEY,
  );
  if (!row?.value) return 0;
  const n = Number(row.value);
  return Number.isFinite(n) ? n : 0;
}

export async function saveLocalSyncRevision(db: SQLiteDatabase, revision: number): Promise<void> {
  await ensureSettingsTable(db);
  await db.runAsync(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    SYNC_REVISION_META_KEY,
    String(revision),
  );
}

export async function persistLocalSyncRevisionFromServer(
  db: SQLiteDatabase,
  client: SupabaseClient,
  userId: string,
): Promise<number> {
  const revision = await fetchServerSyncRevision(client, userId);
  await saveLocalSyncRevision(db, revision);
  return revision;
}

export async function isServerRevisionAhead(
  client: SupabaseClient,
  userId: string,
  localRevision: number,
): Promise<boolean> {
  const server = await fetchServerSyncRevision(client, userId);
  return server > localRevision;
}
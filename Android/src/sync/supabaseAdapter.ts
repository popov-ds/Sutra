import type { SupabaseClient } from '@supabase/supabase-js';

import { DomainError } from '@/domain/errors';
import type { RemoteChange } from '@/sync/adapter';
import { SYNC_ENTITIES, type RemoteRecord, type SyncEntity } from '@/sync/syncRecords';

const ISO_EPOCH = '1970-01-01T00:00:00.000Z';
const UPSERT_CHUNK = 200;

/** Postgres rejects batched upserts when the same conflict key appears twice in one statement. */
export function dedupeRowsForPush(entity: SyncEntity, rows: RemoteRecord[]): RemoteRecord[] {
  const byId = new Map<string, RemoteRecord>();
  for (const row of rows) {
    byId.set(row.id, row);
  }
  let deduped = [...byId.values()];
  if (entity === 'tasks') {
    const byDedupeKey = new Map<string, RemoteRecord>();
    for (const row of deduped) {
      const dedupeKey = String(row.dedupe_key);
      const prev = byDedupeKey.get(dedupeKey);
      if (!prev || String(row.updated_at) >= String(prev.updated_at)) {
        byDedupeKey.set(dedupeKey, row);
      }
    }
    deduped = [...byDedupeKey.values()];
  }
  return deduped;
}

export type PushPackage = {
  outboxId: string;
  entity: SyncEntity;
  op: 'upsert' | 'delete';
  record: RemoteRecord;
};

async function upsertChunks(
  client: SupabaseClient,
  entity: SyncEntity,
  rows: RemoteRecord[],
): Promise<void> {
  const batch = dedupeRowsForPush(entity, rows);
  for (let i = 0; i < batch.length; i += UPSERT_CHUNK) {
    const chunk = batch.slice(i, i + UPSERT_CHUNK);
    const { error } = await client.from(entity).upsert(chunk, { onConflict: 'user_id,id' });
    if (error) throw new DomainError(error.message);
  }
}

export async function pushToSupabase(
  client: SupabaseClient,
  userId: string,
  packages: PushPackage[],
): Promise<string[]> {
  if (packages.length === 0) return [];

  const outboxIds = packages.map((pkg) => pkg.outboxId);
  const upserts = new Map<SyncEntity, RemoteRecord[]>();

  for (const pkg of packages) {
    const record: RemoteRecord = { ...pkg.record, user_id: userId };
    if (pkg.op === 'delete' && record.deleted_at == null) {
      record.deleted_at = record.updated_at;
    }
    const bucket = upserts.get(pkg.entity) ?? [];
    bucket.push(record);
    upserts.set(pkg.entity, bucket);
  }

  for (const [entity, rows] of upserts) {
    if (rows.length === 0) continue;
    await upsertChunks(client, entity, rows);
  }

  return outboxIds;
}

async function pullEntity(
  client: SupabaseClient,
  entity: SyncEntity,
  userId: string,
  since: string,
): Promise<RemoteChange[]> {
  const { data, error } = await client
    .from(entity)
    .select('*')
    .eq('user_id', userId)
    .gt('updated_at', since)
    .order('updated_at', { ascending: true });
  if (error) throw new DomainError(error.message);

  const out: RemoteChange[] = [];
  for (const row of data ?? []) {
    const updatedAt = String(row.updated_at);
    const deletedAt = row.deleted_at;
    out.push({
      entity,
      entityId: String(row.id),
      op: deletedAt ? 'delete' : 'upsert',
      payload: row,
      updatedAt,
    });
  }
  return out;
}

export async function pullFromSupabase(
  client: SupabaseClient,
  userId: string,
  cursor: string | null,
): Promise<{ cursor: string; changes: RemoteChange[] }> {
  const since = cursor ?? ISO_EPOCH;
  const batches = await Promise.all(
    SYNC_ENTITIES.map((entity) => pullEntity(client, entity, userId, since)),
  );
  const changes = batches.flat();
  let newest = since;
  for (const change of changes) {
    if (change.updatedAt > newest) newest = change.updatedAt;
  }
  return { cursor: newest, changes };
}

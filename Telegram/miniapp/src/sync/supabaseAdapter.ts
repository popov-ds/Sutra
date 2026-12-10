import type { SupabaseClient } from "@supabase/supabase-js";
import type { RemoteChange, RemoteRecord, SyncEntity } from "./syncTypes.js";
import { SYNC_ENTITIES } from "./syncTypes.js";

const ISO_EPOCH = "1970-01-01T00:00:00.000Z";

export function dedupeRowsForPush(entity: SyncEntity, rows: RemoteRecord[]): RemoteRecord[] {
  const byId = new Map<string, RemoteRecord>();
  for (const row of rows) {
    byId.set(row.id, row);
  }
  let deduped = [...byId.values()];
  if (entity === "tasks") {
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

async function pullEntity(
  client: SupabaseClient,
  entity: SyncEntity,
  userId: string,
  since: string,
): Promise<RemoteChange[]> {
  const { data, error } = await client
    .from(entity)
    .select("*")
    .eq("user_id", userId)
    .gt("updated_at", since)
    .order("updated_at", { ascending: true });
  if (error) throw new Error(error.message);

  const out: RemoteChange[] = [];
  for (const row of data ?? []) {
    const updatedAt = String(row.updated_at);
    const deletedAt = row.deleted_at;
    out.push({
      entity,
      entityId: String(row.id),
      op: deletedAt ? "delete" : "upsert",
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

const UPSERT_CHUNK = 200;

export async function upsertRecords(
  client: SupabaseClient,
  entity: SyncEntity,
  rows: RemoteRecord[],
): Promise<void> {
  if (rows.length === 0) return;
  const batch = dedupeRowsForPush(entity, rows);
  for (let i = 0; i < batch.length; i += UPSERT_CHUNK) {
    const chunk = batch.slice(i, i + UPSERT_CHUNK);
    const { error } = await client.from(entity).upsert(chunk, { onConflict: "user_id,id" });
    if (error) throw new Error(error.message);
  }
}
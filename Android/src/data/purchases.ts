import type { SQLiteDatabase } from 'expo-sqlite';

import { assertIsoDate, nowIso, todayIso } from '@/domain/dates';
import { DomainError } from '@/domain/errors';
import { createId } from '@/domain/ids';
import type { Purchase, TaskDraft } from '@/domain/types';
import {
  buildPurchaseTasksWithBackdate,
  courseEndsOn,
} from '@/domain/touchPlan';
import { enqueueWrite } from '@/db/queue';

import { emitDataChanged } from './events';
import { requireClientUnlocked } from './mappers';
import { insertOutbox } from './outbox';
import { requireProductUnlocked } from './products';
import { insertTaskUnlocked } from './tasks';

export type RecordedPurchase = {
  purchase: Purchase;
  tasks: TaskDraft[];
};

type PurchaseJoinRow = {
  id: string;
  client_id: string;
  product_id: string;
  purchased_on: string;
  received_on: string | null;
  created_at: string;
  product_name: string;
  duration_days: number;
};

async function requirePurchaseUnlocked(db: SQLiteDatabase, purchaseId: string): Promise<PurchaseJoinRow> {
  const row = await db.getFirstAsync<PurchaseJoinRow>(
    `SELECT pu.id, pu.client_id, pu.product_id, pu.purchased_on, pu.received_on, pu.created_at,
            p.name AS product_name, p.duration_days
     FROM purchases pu
     JOIN products p ON p.id = pu.product_id
     WHERE pu.id = ? AND pu.deleted_at IS NULL AND p.deleted_at IS NULL`,
    purchaseId,
  );
  if (!row) throw new DomainError('Покупка не найдена');
  return row;
}

function toPurchasePayload(row: PurchaseJoinRow, receivedOn: string | null): Purchase {
  return {
    id: row.id,
    clientId: row.client_id,
    productId: row.product_id,
    productName: row.product_name,
    purchasedOn: row.purchased_on,
    receivedOn,
    courseEndsOn: courseEndsOn(row.purchased_on, row.duration_days),
    createdAt: row.created_at,
  };
}

async function upsertPurchaseOutbox(db: SQLiteDatabase, row: PurchaseJoinRow, receivedOn: string | null): Promise<void> {
  await insertOutbox(db, {
    entity: 'purchases',
    entityId: row.id,
    op: 'upsert',
    payload: toPurchasePayload(row, receivedOn),
  });
}

async function syncPurchaseTouchTasksUnlocked(
  db: SQLiteDatabase,
  row: PurchaseJoinRow,
  receivedOn: string,
  timestamp: string,
): Promise<TaskDraft[]> {
  const today = todayIso();
  const drafts = buildPurchaseTasksWithBackdate(
    {
      purchaseId: row.id,
      clientId: row.client_id,
      product: { name: row.product_name, durationDays: row.duration_days },
      purchasedOn: row.purchased_on,
      touchAnchorOn: receivedOn,
      createId,
    },
    today,
  );
  const draftByKey = new Map(drafts.map((task) => [task.dedupeKey, task]));

  const existing = await db.getAllAsync<{
    id: string;
    dedupe_key: string;
    status: string;
    deleted_at: string | null;
  }>(
    `SELECT id, dedupe_key, status, deleted_at FROM tasks
     WHERE purchase_id = ? AND source IN ('purchase_cascade', 'reorder')`,
    row.id,
  );

  for (const draft of drafts) {
    const prev = existing.find((t) => t.dedupe_key === draft.dedupeKey && !t.deleted_at);
    if (prev?.status === 'done') continue;
    if (prev) {
      await db.runAsync(
        `UPDATE tasks
         SET touch_on = ?, title = ?, details = ?, status = 'pending', updated_at = ?, sync_status = 'pending',
             deleted_at = NULL
         WHERE id = ?`,
        draft.touchOn,
        draft.title,
        draft.details,
        timestamp,
        prev.id,
      );
      await insertOutbox(db, {
        entity: 'tasks',
        entityId: prev.id,
        op: 'upsert',
        payload: { id: prev.id, touch_on: draft.touchOn, status: 'pending' },
      });
      continue;
    }
    await insertTaskUnlocked(db, draft, timestamp);
  }

  for (const prev of existing) {
    if (prev.deleted_at || prev.status === 'done') continue;
    if (draftByKey.has(prev.dedupe_key)) continue;
    await db.runAsync(
      `UPDATE tasks SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND deleted_at IS NULL`,
      timestamp,
      timestamp,
      prev.id,
    );
    await insertOutbox(db, { entity: 'tasks', entityId: prev.id, op: 'delete', payload: { id: prev.id } });
  }

  return drafts;
}

export async function recordPurchase(
  db: SQLiteDatabase,
  input: { clientId: string; productId: string; purchasedOn: string },
): Promise<RecordedPurchase> {
  const purchasedOn = assertIsoDate(input.purchasedOn);
  const recorded = await enqueueWrite(db, async () => {
    const client = await requireClientUnlocked(db, input.clientId);
    const product = await requireProductUnlocked(db, input.productId);
    const timestamp = nowIso();
    const purchaseId = createId();

    await db.runAsync(
      `INSERT INTO purchases
        (id, client_id, product_id, purchased_on, received_on, created_at, updated_at, sync_status)
       VALUES (?, ?, ?, ?, NULL, ?, ?, 'pending')`,
      purchaseId,
      client.id,
      product.id,
      purchasedOn,
      timestamp,
      timestamp,
    );

    const purchase: Purchase = {
      id: purchaseId,
      clientId: client.id,
      productId: product.id,
      productName: product.name,
      purchasedOn,
      receivedOn: null,
      courseEndsOn: courseEndsOn(purchasedOn, product.durationDays),
      createdAt: timestamp,
    };
    await insertOutbox(db, { entity: 'purchases', entityId: purchaseId, op: 'upsert', payload: purchase });
    return { purchase, tasks: [] as TaskDraft[] };
  });

  emitDataChanged();
  return recorded;
}

export async function setPurchaseReceivedOn(
  db: SQLiteDatabase,
  purchaseId: string,
  receivedOn: string,
): Promise<RecordedPurchase> {
  const received = assertIsoDate(receivedOn);
  const result = await enqueueWrite(db, async () => {
    const row = await requirePurchaseUnlocked(db, purchaseId);
    const timestamp = nowIso();

    await db.runAsync(
      `UPDATE purchases SET received_on = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND deleted_at IS NULL`,
      received,
      timestamp,
      purchaseId,
    );

    const tasks = await syncPurchaseTouchTasksUnlocked(db, { ...row, received_on: received }, received, timestamp);
    await upsertPurchaseOutbox(db, { ...row, received_on: received }, received);
    return { purchase: toPurchasePayload({ ...row, received_on: received }, received), tasks };
  });

  emitDataChanged();
  return result;
}

export async function deletePurchase(db: SQLiteDatabase, purchaseId: string): Promise<void> {
  await enqueueWrite(db, async () => {
    const purchase = await db.getFirstAsync<{ id: string }>(
      `SELECT id FROM purchases WHERE id = ? AND deleted_at IS NULL`,
      purchaseId,
    );
    if (!purchase) throw new DomainError('Покупка не найдена');

    const timestamp = nowIso();
    const taskRows = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM tasks WHERE purchase_id = ? AND deleted_at IS NULL`,
      purchaseId,
    );
    for (const task of taskRows) {
      await db.runAsync(
        `UPDATE tasks SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND deleted_at IS NULL`,
        timestamp,
        timestamp,
        task.id,
      );
      await insertOutbox(db, { entity: 'tasks', entityId: task.id, op: 'delete', payload: { id: task.id } });
    }

    const result = await db.runAsync(
      `UPDATE purchases SET deleted_at = ?, updated_at = ?, sync_status = 'pending' WHERE id = ? AND deleted_at IS NULL`,
      timestamp,
      timestamp,
      purchaseId,
    );
    if (result.changes === 0) throw new DomainError('Покупка не найдена');
    await insertOutbox(db, { entity: 'purchases', entityId: purchaseId, op: 'delete', payload: { id: purchaseId } });
  });
  emitDataChanged();
}
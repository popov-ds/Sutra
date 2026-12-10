import { NativeModules, Platform } from 'react-native';

import { isPurchasableRuStoreProProductId } from './config';

const GRANTS_PRO_STATUSES = new Set(['ACTIVE', 'PAUSED', 'CONFIRMED', 'PAID']);
const PENDING_SUBSCRIPTION_STATUSES = new Set(['PROCESSING', 'INVOICE_CREATED']);

export type RuStoreBillingErrorCode =
  | 'unavailable'
  | 'cancelled'
  | 'payment_failed'
  | 'payment_pending'
  | 'purchase_not_found'
  | 'invalid_purchase_id'
  | 'promo_not_found'
  | 'unknown';

const PURCHASE_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class RuStoreBillingError extends Error {
  readonly code: RuStoreBillingErrorCode;

  constructor(code: RuStoreBillingErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'RuStoreBillingError';
    this.code = code;
  }
}

type PurchaseLaunchResult = {
  purchaseId?: string;
  invoiceId?: string;
  productId?: string;
};

type ProPurchaseRecord = {
  productId: string;
  status: string;
  purchaseId?: string;
  acknowledgementState?: string;
};

type ProductPurchaseInner = {
  productId: string;
  status: string;
  purchaseId?: string;
  acknowledgementState?: string;
  productType?: string;
};

type SubscriptionPurchaseInner = {
  productId: string;
  status: string;
  purchaseId: string;
  acknowledgementState?: string;
};

type PurchaseEnvelope = {
  productPurchase?: ProductPurchaseInner;
  subscriptionPurchase?: SubscriptionPurchaseInner;
};

type BillingSubscriptionRow = {
  productId: string;
  status?: string;
  purchaseId?: string;
  acknowledgementState?: string;
};

export type RuStoreProduct = {
  productId: string;
  type?: string;
  amountLabel?: string;
  price?: number;
  currency?: string;
  title?: string;
};

type RuStoreReactPaySdkModule = {
  getProducts?(productIds: string[]): Promise<RuStoreProduct[]>;
  getPurchaseAvailability(): Promise<{ availability?: boolean; isAvailable?: boolean }>;
  purchase(
    productId: string,
    orderId: string | null,
    quantity: string | null,
    developerPayload: string | null,
    appUserId: string | null,
    appUserEmail: string | null,
    preferredPurchaseType: string | null,
    sdkTheme: string | null,
    purchaseEventListener: unknown | null,
  ): Promise<PurchaseLaunchResult>;
  getPurchases(
    productType: string | null,
    purchaseStatus: string | null,
    acknowledgementState: string | null,
  ): Promise<PurchaseEnvelope[]>;
  getPurchase?(purchaseId: string): Promise<PurchaseEnvelope>;
  confirmTwoStepPurchase?(purchaseId: string, developerPayload: string | null): Promise<void>;
  updateAcknowledgementState?(
    purchaseId: string,
    acknowledgementState: string,
    developerPayload: string | null,
  ): Promise<unknown>;
  getBillingSubscriptions?(): Promise<BillingSubscriptionRow[]>;
};

function getModule(): RuStoreReactPaySdkModule | null {
  if (Platform.OS !== 'android') return null;
  const api = (NativeModules as Record<string, unknown>).RuStoreReactPaySDKModule;
  return (api as RuStoreReactPaySdkModule) ?? null;
}

export function isRuStorePayNativeLinked(): boolean {
  return getModule() != null;
}

export async function assertRuStorePurchasesAvailable(): Promise<void> {
  const api = getModule();
  if (!api) {
    throw new RuStoreBillingError('unavailable', 'RuStore Pay SDK is not linked in this build');
  }
  try {
    const value = await api.getPurchaseAvailability();
    const available = value.availability ?? value.isAvailable ?? false;
    if (!available) {
      throw new RuStoreBillingError(
        'unavailable',
        'RuStore payments are unavailable (install RuStore and sign in)',
      );
    }
  } catch (error) {
    if (error instanceof RuStoreBillingError) throw error;
    throw new RuStoreBillingError('unavailable', 'RuStore payments are unavailable');
  }
}

async function acknowledgeSubscriptionDelivery(purchaseId: string): Promise<void> {
  const api = getModule();
  if (!api?.updateAcknowledgementState) return;
  try {
    await api.updateAcknowledgementState(purchaseId, 'ACKNOWLEDGED', null);
  } catch {
    /* keep Pro if subscription already ACTIVE */
  }
}

function normalizePurchaseStatus(status: string): string {
  return status.trim().toUpperCase();
}

function extractProPurchaseRecords(envelope: PurchaseEnvelope): ProPurchaseRecord[] {
  const out: ProPurchaseRecord[] = [];
  const sub = envelope.subscriptionPurchase;
  if (sub?.productId) {
    out.push({
      productId: sub.productId,
      status: normalizePurchaseStatus(sub.status),
      purchaseId: sub.purchaseId,
      acknowledgementState: sub.acknowledgementState,
    });
  }
  const prod = envelope.productPurchase;
  if (prod?.productId && isPurchasableRuStoreProProductId(prod.productId)) {
    out.push({
      productId: prod.productId,
      status: normalizePurchaseStatus(prod.status),
      purchaseId: prod.purchaseId,
      acknowledgementState: prod.acknowledgementState,
    });
  }
  return out;
}

async function loadAllProPurchaseRecords(): Promise<ProPurchaseRecord[]> {
  const api = getModule();
  if (!api) return [];

  const byKey = new Map<string, ProPurchaseRecord>();
  const add = (record: ProPurchaseRecord) => {
    const key = record.purchaseId ?? `${record.productId}:${record.status}`;
    byKey.set(key, record);
  };

  const queries: Array<[string | null, string | null]> = [
    [null, null],
    ['SUBSCRIPTION', null],
    [null, 'PAID'],
    [null, 'CONFIRMED'],
    [null, 'ACTIVE'],
    ['SUBSCRIPTION', 'ACTIVE'],
    ['SUBSCRIPTION', 'PAID'],
    ['SUBSCRIPTION', 'CONFIRMED'],
    ['SUBSCRIPTION', 'PAUSED'],
  ];

  for (const [productType, purchaseStatus] of queries) {
    try {
      const batch = await api.getPurchases(productType, purchaseStatus, null);
      for (const envelope of batch ?? []) {
        for (const record of extractProPurchaseRecords(envelope)) add(record);
      }
    } catch {
      /* try next query */
    }
  }

  if (api.getBillingSubscriptions) {
    try {
      const billing = await api.getBillingSubscriptions();
      for (const row of billing ?? []) {
        if (!row?.productId) continue;
        add({
          productId: row.productId,
          status: normalizePurchaseStatus(String(row.status ?? 'ACTIVE')),
          purchaseId: row.purchaseId,
          acknowledgementState: row.acknowledgementState,
        });
      }
    } catch {
      /* billing list optional */
    }
  }

  return [...byKey.values()];
}

export async function listRuStoreSubscriptionPurchases(): Promise<SubscriptionPurchaseInner[]> {
  const records = await loadAllProPurchaseRecords();
  return records
    .filter((r) => isPurchasableRuStoreProProductId(r.productId) && r.purchaseId)
    .map((r) => ({
      productId: r.productId,
      status: r.status,
      purchaseId: r.purchaseId!,
      acknowledgementState: r.acknowledgementState,
    }));
}

async function reconcileRecords(records: ProPurchaseRecord[]): Promise<{ productIds: string[]; pending: boolean }> {
  let pending = false;
  const productIds: string[] = [];

  for (const record of records) {
    if (!isPurchasableRuStoreProProductId(record.productId)) continue;

    if (PENDING_SUBSCRIPTION_STATUSES.has(record.status)) {
      pending = true;
      continue;
    }
    if (!GRANTS_PRO_STATUSES.has(record.status)) continue;

    if (record.purchaseId && record.acknowledgementState === 'PENDING') {
      await acknowledgeSubscriptionDelivery(record.purchaseId);
    }
    if (!productIds.includes(record.productId)) {
      productIds.push(record.productId);
    }
  }

  return { productIds, pending };
}

/** После оплаты / при возврате в приложение. */
export async function reconcileRuStoreProAccess(): Promise<{ productIds: string[]; pending: boolean }> {
  const records = await loadAllProPurchaseRecords();
  return reconcileRecords(records);
}

export async function summarizeRuStoreProPurchases(): Promise<{
  productIds: string[];
  pending: boolean;
  paidUnknownProductIds: string[];
  sawAnyPurchase: boolean;
}> {
  const records = await loadAllProPurchaseRecords();
  const { productIds, pending } = await reconcileRecords(records);
  const paidUnknownProductIds = [
    ...new Set(
      records
        .filter(
          (r) =>
            !isPurchasableRuStoreProProductId(r.productId) &&
            GRANTS_PRO_STATUSES.has(r.status),
        )
        .map((r) => r.productId),
    ),
  ];
  return {
    productIds,
    pending,
    paidUnknownProductIds,
    sawAnyPurchase: records.length > 0,
  };
}

async function tryRecoverAfterPaymentInterruption(productId: string): Promise<boolean> {
  const { productIds, pending } = await reconcileRuStoreProAccess();
  if (productIds.some((id) => id === productId) || productIds.length > 0) return true;
  if (pending) throw new RuStoreBillingError('payment_pending');
  return false;
}

function mapPurchaseError(error: unknown): RuStoreBillingError {
  if (error instanceof RuStoreBillingError) return error;
  const err = error as { code?: string; message?: string };
  const blob = `${String(err.code ?? '')} ${String(err.message ?? '')}`.toLowerCase();
  if (blob.includes('cancel')) {
    return new RuStoreBillingError('cancelled');
  }
  if (blob.includes('fail') || blob.includes('error')) {
    return new RuStoreBillingError('payment_failed', err.message);
  }
  return new RuStoreBillingError('unknown', err.message);
}

export async function purchaseRuStoreProduct(productId: string): Promise<void> {
  const api = getModule();
  if (!api) throw new RuStoreBillingError('unavailable');

  await assertRuStorePurchasesAvailable();

  try {
    const result = await api.purchase(
      productId,
      null,
      null,
      null,
      null,
      null,
      'ONE_STEP',
      null,
      null,
    );
    if (result?.purchaseId || result?.invoiceId) return;
    throw new RuStoreBillingError('unknown', 'Purchase did not return a receipt');
  } catch (error) {
    if (error instanceof RuStoreBillingError && error.code === 'payment_pending') throw error;
    if (await tryRecoverAfterPaymentInterruption(productId)) return;
    throw mapPurchaseError(error);
  }
}

export async function getRuStoreProducts(productIds: string[]): Promise<RuStoreProduct[]> {
  const api = getModule();
  if (!api?.getProducts || productIds.length === 0) return [];

  try {
    const products = await api.getProducts(productIds);
    return Array.isArray(products) ? products : [];
  } catch {
    return [];
  }
}

export async function findRuStoreSubscriptionProduct(productId: string): Promise<RuStoreProduct | null> {
  const products = await getRuStoreProducts([productId]);
  const hit = products.find((item) => item.productId === productId);
  if (!hit) return null;
  if (hit.type && hit.type !== 'SUBSCRIPTION') return null;
  return hit;
}

export async function findActiveRuStoreSubscriptionProductIds(): Promise<string[]> {
  const { productIds } = await reconcileRuStoreProAccess();
  return productIds;
}

export async function hasPendingRuStoreSubscriptionPayment(): Promise<boolean> {
  const { productIds, pending } = await reconcileRuStoreProAccess();
  return pending && productIds.length === 0;
}

function parsePurchaseIdInput(raw: string): string {
  const purchaseId = raw.trim();
  if (!PURCHASE_ID_RE.test(purchaseId)) {
    throw new RuStoreBillingError('invalid_purchase_id');
  }
  return purchaseId;
}

async function maybeConfirmTwoStepPurchase(purchaseId: string, status: string): Promise<void> {
  if (status !== 'PAID') return;
  const api = getModule();
  if (!api?.confirmTwoStepPurchase) return;
  try {
    await api.confirmTwoStepPurchase(purchaseId, null);
  } catch {
    /* one-step subscriptions also use PAID in UI; ignore confirm errors */
  }
}

async function applyProFromPurchaseRecord(record: ProPurchaseRecord): Promise<string> {
  if (!isPurchasableRuStoreProProductId(record.productId)) {
    throw new RuStoreBillingError('unknown', `Unknown subscription product: ${record.productId}`);
  }
  if (PENDING_SUBSCRIPTION_STATUSES.has(record.status)) {
    throw new RuStoreBillingError('payment_pending');
  }
  if (!GRANTS_PRO_STATUSES.has(record.status)) {
    throw new RuStoreBillingError('purchase_not_found');
  }
  const purchaseId = record.purchaseId;
  if (purchaseId) {
    await maybeConfirmTwoStepPurchase(purchaseId, record.status);
    if (record.acknowledgementState === 'PENDING') {
      await acknowledgeSubscriptionDelivery(purchaseId);
    }
  }
  return record.productId;
}

/** Запрос покупки по UUID из RuStore (история покупок / квитанция). */
export async function activateProFromRuStorePurchaseId(rawPurchaseId: string): Promise<string> {
  const api = getModule();
  if (!api?.getPurchase) {
    throw new RuStoreBillingError('unavailable', 'RuStore Pay SDK is not linked in this build');
  }
  await assertRuStorePurchasesAvailable();

  const purchaseId = parsePurchaseIdInput(rawPurchaseId);
  let envelope: PurchaseEnvelope;
  try {
    envelope = await api.getPurchase(purchaseId);
  } catch {
    throw new RuStoreBillingError('purchase_not_found');
  }

  const records = extractProPurchaseRecords(envelope);
  const record = records[0];
  if (!record) {
    throw new RuStoreBillingError('purchase_not_found');
  }
  if (!record.purchaseId) {
    record.purchaseId = purchaseId;
  }
  return applyProFromPurchaseRecord(record);
}
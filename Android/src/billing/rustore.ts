import type { SubscriptionTier } from '@/domain/plan';

import {
  getRuStoreProProductIds,
  isPurchasableRuStoreProProductId,
  isRuStoreProProductId,
  promoCodeToRuStoreProductId,
} from './config';
import {
  activateProFromRuStorePurchaseId,
  findActiveRuStoreSubscriptionProductIds,
  findRuStoreSubscriptionProduct,
  hasPendingRuStoreSubscriptionPayment,
  isRuStorePayNativeLinked,
  purchaseRuStoreProduct,
  reconcileRuStoreProAccess,
  RuStoreBillingError,
  summarizeRuStoreProPurchases,
} from './ruStoreApi';

function tierFromRuStorePurchases(productIds: string[]): SubscriptionTier {
  return productIds.some((id) => isPurchasableRuStoreProProductId(id)) ? 'pro' : 'free';
}

export async function purchaseProSubscription(productId: string): Promise<SubscriptionTier> {
  if (!isRuStorePayNativeLinked()) {
    throw new RuStoreBillingError('unavailable', 'RuStore billing is not integrated yet');
  }
  if (!isPurchasableRuStoreProProductId(productId)) {
    throw new RuStoreBillingError('unknown', `Unknown subscription product: ${productId}`);
  }
  try {
    await purchaseRuStoreProduct(productId);
  } catch (error) {
    if (error instanceof RuStoreBillingError && error.code === 'payment_pending') throw error;
    const { productIds } = await reconcileRuStoreProAccess();
    if (productIds.length === 0) throw error;
  }
  const owned = await findActiveRuStoreSubscriptionProductIds();
  return tierFromRuStorePurchases(owned.length ? owned : [productId]);
}

export async function restoreProSubscription(): Promise<SubscriptionTier> {
  if (!isRuStorePayNativeLinked()) {
    throw new RuStoreBillingError('unavailable', 'RuStore billing is not integrated yet');
  }
  const owned = await findActiveRuStoreSubscriptionProductIds();
  if (owned.length === 0) {
    return 'free';
  }
  return tierFromRuStorePurchases(owned);
}

export async function checkRuStoreProSubscription(): Promise<{
  tier: SubscriptionTier;
  pending: boolean;
  paidUnknownProductIds: string[];
  sawAnyPurchase: boolean;
}> {
  if (!isRuStorePayNativeLinked()) {
    throw new RuStoreBillingError('unavailable', 'RuStore billing is not integrated yet');
  }
  let summary = await summarizeRuStoreProPurchases();
  if (summary.productIds.length === 0 && summary.sawAnyPurchase) {
    summary = await summarizeRuStoreProPurchases();
  }
  if (summary.productIds.length > 0) {
    return {
      tier: tierFromRuStorePurchases(summary.productIds),
      pending: false,
      paidUnknownProductIds: summary.paidUnknownProductIds,
      sawAnyPurchase: summary.sawAnyPurchase,
    };
  }
  const stillPending = summary.pending || (await hasPendingRuStoreSubscriptionPayment());
  return {
    tier: 'free',
    pending: stillPending,
    paidUnknownProductIds: summary.paidUnknownProductIds,
    sawAnyPurchase: summary.sawAnyPurchase,
  };
}

export function defaultRuStoreProProductId(): string {
  const ids = getRuStoreProProductIds();
  return ids.includes('pro_month') ? 'pro_month' : ids[0];
}

export async function purchaseProPromoSubscription(promoCode: string): Promise<SubscriptionTier> {
  if (!isRuStorePayNativeLinked()) {
    throw new RuStoreBillingError('unavailable', 'RuStore billing is not integrated yet');
  }
  const productId = promoCodeToRuStoreProductId(promoCode);
  if (!isPurchasableRuStoreProProductId(productId) || isRuStoreProProductId(productId)) {
    throw new RuStoreBillingError('promo_not_found');
  }
  const product = await findRuStoreSubscriptionProduct(productId);
  if (!product) {
    throw new RuStoreBillingError('promo_not_found');
  }
  return purchaseProSubscription(productId);
}

export async function activateProSubscriptionByPurchaseId(purchaseId: string): Promise<SubscriptionTier> {
  if (!isRuStorePayNativeLinked()) {
    throw new RuStoreBillingError('unavailable', 'RuStore billing is not integrated yet');
  }
  const productId = await activateProFromRuStorePurchaseId(purchaseId);
  return tierFromRuStorePurchases([productId]);
}

export { RuStoreBillingError };
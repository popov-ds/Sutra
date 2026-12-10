import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { requireClientUnlocked } from '@/data/mappers';
import { listProducts } from '@/data/products';
import { recordPurchase } from '@/data/purchases';
import { parseUserDate, todayIso } from '@/domain/dates';
import { useLanguage } from '@/i18n/LanguageProvider';
import { translateError } from '@/i18n/text';
import { CatalogPickerModal } from '@/ui/catalog/CatalogPickerModal';
import { CatalogSelectField } from '@/ui/catalog/CatalogSelectField';
import { ScreenFooter, useScreenFooterScrollPad } from '@/ui/ScreenFooter';
import { theme } from '@/ui/theme';
import { Button, DatePickerField, Notice } from '@/ui/ui';
import { useLoader } from '@/ui/useLoader';

export default function NewPurchaseScreen() {
  const db = useSQLiteContext();
  const params = useLocalSearchParams<{ clientId?: string | string[] }>();
  const clientId = Array.isArray(params.clientId) ? params.clientId[0] : params.clientId;
  const { text } = useLanguage();
  const scrollPad = useScreenFooterScrollPad();

  const { data, error, loading } = useLoader(clientId ? `purchase-new-${clientId}` : 'purchase-new-missing', async () => {
    if (!clientId) throw new Error(text.missingClient);
    await requireClientUnlocked(db, clientId);
    const products = await listProducts(db);
    return { products };
  });

  const [productId, setProductId] = useState<string | null>(null);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [purchasedOn, setPurchasedOn] = useState(todayIso());
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedProduct = data?.products.find((item) => item.id === productId) ?? null;
  const productValueLabel = selectedProduct
    ? `${selectedProduct.name} · ${text.durationDays(selectedProduct.durationDays)}`
    : null;

  const dateError = useMemo(() => {
    if (!productId) return null;
    try {
      parseUserDate(purchasedOn);
      return null;
    } catch (caught) {
      return translateError(caught, text, text.checkDate);
    }
  }, [productId, purchasedOn, text]);

  const save = async () => {
    if (!clientId || !productId) {
      setNotice(text.chooseProduct);
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await recordPurchase(db, {
        clientId,
        productId,
        purchasedOn: parseUserDate(purchasedOn),
      });
      router.back();
    } catch (caught) {
      setNotice(translateError(caught, text, text.recordFailed));
      setSaving(false);
    }
  };

  if (!clientId) {
    return (
      <ScrollView contentContainerStyle={styles.contentPlain}>
        <Stack.Screen options={{ title: text.newPurchase }} />
        <Text style={styles.error}>{text.missingClient}</Text>
        <Button label={text.back} tone="quiet" onPress={() => router.back()} />
      </ScrollView>
    );
  }

  return (
    <>
      <View style={styles.root}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: scrollPad }]}
          keyboardShouldPersistTaps="handled"
        >
          <Stack.Screen options={{ title: text.newPurchase }} />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {loading && !data ? <ActivityIndicator color={theme.service} /> : null}

          <CatalogSelectField
            label={text.productLabel}
            valueLabel={productValueLabel}
            placeholder={text.chooseProduct}
            onPress={() => setProductPickerOpen(true)}
          />
          {data && data.products.length === 0 ? <Text style={styles.hint}>{text.noProductsForPurchase}</Text> : null}

          <DatePickerField label={text.purchaseDate} valueIso={purchasedOn} onChangeIso={setPurchasedOn} hint={text.dateHint} />
          <Button label={text.today} tone="quiet" onPress={() => setPurchasedOn(todayIso())} />

          {dateError ? <Text style={styles.error}>{dateError}</Text> : null}
          {productId && !dateError ? (
            <Text style={styles.hint}>{text.touchesAfterReceiptHint}</Text>
          ) : null}

          <Notice text={notice} />
        </ScrollView>

        <ScreenFooter>
          <View style={styles.footerBtn}>
            <Button
              label={saving ? text.recording : text.recordPurchaseAction}
              onPress={() => void save()}
              disabled={saving || !productId || Boolean(dateError)}
            />
          </View>
        </ScreenFooter>
      </View>

      <CatalogPickerModal
        visible={productPickerOpen}
        kind="product"
        selectedId={productId}
        onSelectedIdChange={setProductId}
        onClose={() => setProductPickerOpen(false)}
        onConfirm={setProductId}
      />
    </>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: theme.bg, flex: 1 },
  content: { gap: 12, padding: 16 },
  contentPlain: { gap: 12, padding: 16, paddingBottom: 40 },
  label: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  hint: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  error: { color: theme.danger, fontSize: 14 },
  footerBtn: { flex: 1, minWidth: 0 },
});
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { listClientRequests } from '@/data/clientRequests';
import { loadClientCard, updateClientProfile, updateClientStatus } from '@/data/clients';
import { deletePurchase, setPurchaseReceivedOn } from '@/data/purchases';
import { formatRuDate, todayIso } from '@/domain/dates';
import { CLIENT_STATUSES, type Client, type ClientStatus } from '@/domain/types';
import { useStrings } from '@/i18n/LanguageProvider';
import { translateError } from '@/i18n/text';
import { CatalogPickerModal } from '@/ui/catalog/CatalogPickerModal';
import { CatalogSelectField } from '@/ui/catalog/CatalogSelectField';
import { ScreenFooter, useScreenFooterScrollPad } from '@/ui/ScreenFooter';
import { PurchaseReceiveModal } from '@/ui/PurchaseReceiveModal';
import { formatPhoneRuInput, phoneDigitsForSave } from '@/lib/phoneMask';
import { PhoneField } from '@/ui/PhoneField';
import { theme } from '@/ui/theme';
import { Button, Field, Notice, SectionTitle, TaskCard } from '@/ui/ui';
import { useLoader } from '@/ui/useLoader';

type Draft = {
  name: string;
  phone: string;
  status: ClientStatus;
  clientRequestId: string | null;
  additionalInfo: string;
};

export default function ClientCardScreen() {
  const db = useSQLiteContext();
  const text = useStrings();
  const scrollPad = useScreenFooterScrollPad();
  const params = useLocalSearchParams<{ id: string | string[] }>();
  const clientId = Array.isArray(params.id) ? params.id[0] : params.id;
  const { data, error, loading } = useLoader(clientId ?? '', () => {
    if (!clientId) throw new Error(text.missingClient);
    return loadClientCard(db, clientId);
  });
  const { data: clientRequests } = useLoader('client-requests-card', () => listClientRequests(db));
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftClientId, setDraftClientId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [requestPickerOpen, setRequestPickerOpen] = useState(false);
  const [receivePurchase, setReceivePurchase] = useState<{
    id: string;
    receivedOn: string | null;
  } | null>(null);

  if (data && draftClientId !== data.client.id) {
    setDraftClientId(data.client.id);
    setDraft(toDraft(data.client));
  }

  const requestLabel =
    draft?.clientRequestId != null
      ? (clientRequests?.find((item) => item.id === draft.clientRequestId)?.name ?? null)
      : null;

  const changeStatus = async (next: ClientStatus) => {
    if (!clientId || !draft || draft.status === next) return;
    setNotice(null);
    try {
      const result = await updateClientStatus(db, clientId, next, todayIso());
      setDraft((current) => (current ? { ...current, status: result.client.status } : current));
      setNotice(
        result.partnershipTask
          ? text.partnershipScheduled(formatRuDate(result.partnershipTask.touchOn))
          : null,
      );
    } catch (caught) {
      setNotice(translateError(caught, text, text.statusFailed));
    }
  };

  const confirmDeletePurchase = (purchaseId: string, productName: string) => {
    Alert.alert(text.deletePurchase, text.deletePurchaseConfirm(productName), [
      { text: text.back, style: 'cancel' },
      {
        text: text.deletePurchase,
        style: 'destructive',
        onPress: () =>
          void deletePurchase(db, purchaseId).catch((caught) => {
            Alert.alert(text.deletePurchase, translateError(caught, text, text.deletePurchaseFailed));
          }),
      },
    ]);
  };

  const saveProfile = async () => {
    if (!clientId || !draft) return;
    setSaving(true);
    setNotice(null);
    try {
      const updated = await updateClientProfile(db, clientId, {
        name: draft.name,
        phone: phoneDigitsForSave(draft.phone),
        clientRequestId: draft.clientRequestId,
        additionalInfo: draft.additionalInfo,
      });
      setDraft(toDraft(updated));
      setNotice(text.profileSaved);
    } catch (caught) {
      setNotice(translateError(caught, text, text.saveFailed));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <View style={styles.root}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: scrollPad }]}
          keyboardShouldPersistTaps="handled"
        >
          <Stack.Screen options={{ title: draft?.name || data?.client.name || text.client }} />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {loading && !draft ? <ActivityIndicator color={theme.service} /> : null}
          {draft ? (
            <>
              <Field label={text.name} value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} />
              <PhoneField
                label={text.phone}
                value={draft.phone}
                onChangeText={(phone) => setDraft({ ...draft, phone })}
              />
              {draft.phone ? (
                <Pressable onPress={() => void Linking.openURL(`tel:${draft.phone.replace(/[^\d+]/g, '')}`)}>
                  <Text style={styles.call}>{text.call}</Text>
                </Pressable>
              ) : null}

              <CatalogSelectField
                label={text.clientRequestLabel}
                valueLabel={requestLabel}
                placeholder={text.chooseClientRequest}
                onPress={() => setRequestPickerOpen(true)}
              />

              <Field
                label={text.additionalInfo}
                value={draft.additionalInfo}
                onChangeText={(additionalInfo) => setDraft({ ...draft, additionalInfo })}
                multiline
              />

              <View style={styles.block}>
                <Text style={styles.label}>{text.funnel}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statuses}>
                  {CLIENT_STATUSES.map((status) => {
                    const selected = draft.status === status;
                    return (
                      <Pressable
                        key={status}
                        accessibilityRole="button"
                        accessibilityLabel={text.statusLabel[status]}
                        accessibilityState={{ selected }}
                        onPress={() => void changeStatus(status)}
                        style={[styles.chip, selected && styles.chipOn]}
                      >
                        <Text style={[styles.chipText, selected && styles.chipTextOn]}>{text.statusLabel[status]}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
                <Text style={styles.hint}>{text.funnelHint}</Text>
              </View>

              <Notice text={notice} />

              <View style={styles.block}>
                <SectionTitle>{text.purchases}</SectionTitle>
                {data && data.purchases.length === 0 ? <Text style={styles.hint}>{text.noPurchases}</Text> : null}
                {data?.purchases.map((purchase) => {
                  const awaiting = purchase.receivedOn == null;
                  return (
                    <View
                      key={purchase.id}
                      style={[styles.purchase, awaiting && styles.purchaseAwaiting]}
                    >
                      <View style={styles.purchaseBody}>
                        <Text style={styles.purchaseTitle}>{purchase.productName}</Text>
                        <Text style={styles.hint}>
                          {text.orderPurchasedOn(formatRuDate(purchase.purchasedOn))}
                        </Text>
                        {awaiting ? (
                          <Text style={styles.awaiting}>{text.awaitingReceipt}</Text>
                        ) : (
                          <Text style={styles.hint}>
                            {text.receivedOn(
                              formatRuDate(purchase.receivedOn),
                              formatRuDate(purchase.courseEndsOn),
                            )}
                          </Text>
                        )}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={text.markReceipt}
                        hitSlop={8}
                        onPress={() =>
                          setReceivePurchase({
                            id: purchase.id,
                            receivedOn: purchase.receivedOn,
                          })
                        }
                        style={styles.purchaseAction}
                      >
                        <MaterialCommunityIcons
                          name="package-variant-closed"
                          size={22}
                          color={theme.ink}
                        />
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={text.deletePurchase}
                        hitSlop={8}
                        onPress={() => confirmDeletePurchase(purchase.id, purchase.productName)}
                        style={styles.purchaseAction}
                      >
                        <MaterialCommunityIcons name="trash-can-outline" size={22} color={theme.danger} />
                      </Pressable>
                    </View>
                  );
                })}
              </View>

              <View style={styles.block}>
                <SectionTitle>{text.timeline}</SectionTitle>
                {data && data.tasks.length === 0 ? <Text style={styles.hint}>{text.emptyTimeline}</Text> : null}
                {data?.tasks.map((task) => (
                  <TaskCard key={task.id} task={task} today={todayIso()} />
                ))}
              </View>
            </>
          ) : null}
        </ScrollView>

        {draft && clientId ? (
          <ScreenFooter>
            <View style={styles.footerBtn}>
              <Button
                label={saving ? text.saving : text.saveProfile}
                onPress={() => void saveProfile()}
                disabled={saving}
              />
            </View>
            <View style={styles.footerBtn}>
              <Button
                label={text.recordPurchase}
                tone="quiet"
                onPress={() => router.push({ pathname: '/purchase/new', params: { clientId } })}
              />
            </View>
          </ScreenFooter>
        ) : null}
      </View>

      <PurchaseReceiveModal
        visible={receivePurchase != null}
        initialReceivedOn={receivePurchase?.receivedOn ?? null}
        onClose={() => setReceivePurchase(null)}
        onSave={async (receivedOn) => {
          if (!receivePurchase) return;
          try {
            await setPurchaseReceivedOn(db, receivePurchase.id, receivedOn);
          } catch (caught) {
            Alert.alert(text.markReceipt, translateError(caught, text, text.receiptFailed));
            throw caught;
          }
        }}
      />

      <CatalogPickerModal
        visible={requestPickerOpen}
        kind="clientRequest"
        selectedId={draft?.clientRequestId ?? null}
        onSelectedIdChange={(id) => setDraft((current) => (current ? { ...current, clientRequestId: id } : current))}
        onClose={() => setRequestPickerOpen(false)}
        onConfirm={(id) => setDraft((current) => (current ? { ...current, clientRequestId: id } : current))}
        allowClear
        onClear={() => setDraft((current) => (current ? { ...current, clientRequestId: null } : current))}
      />
    </>
  );
}

function toDraft(client: Client): Draft {
  return {
    name: client.name,
    phone: client.phone ? formatPhoneRuInput(client.phone) : '+7',
    status: client.status,
    clientRequestId: client.clientRequestId,
    additionalInfo: client.additionalInfo,
  };
}

const styles = StyleSheet.create({
  root: { backgroundColor: theme.bg, flex: 1 },
  content: { gap: 16, padding: 16 },
  block: { gap: 10 },
  label: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  statuses: { gap: 8 },
  chip: {
    backgroundColor: theme.white,
    borderColor: theme.line,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipOn: { backgroundColor: theme.ink, borderColor: theme.ink },
  chipText: { color: theme.ink, fontSize: 14 },
  chipTextOn: { color: theme.white, fontWeight: '700' },
  hint: { color: theme.muted, fontSize: 14, lineHeight: 20 },
  call: { color: theme.service, fontSize: 15, fontWeight: '700' },
  purchase: {
    alignItems: 'center',
    backgroundColor: theme.card,
    borderColor: theme.line,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingRight: 4,
  },
  purchaseAwaiting: { borderColor: theme.awaiting, borderWidth: 2 },
  purchaseBody: { flex: 1, gap: 4, padding: 12 },
  purchaseAction: { padding: 10 },
  purchaseTitle: { color: theme.ink, fontSize: 16, fontWeight: '700' },
  awaiting: { color: theme.awaiting, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  error: { color: theme.danger },
  footerBtn: { flex: 1, minWidth: 0 },
});
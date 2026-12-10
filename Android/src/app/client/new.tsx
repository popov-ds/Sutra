import { router, Stack } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { createClient } from '@/data/clients';
import { CLIENT_STATUSES, type ClientStatus } from '@/domain/types';
import { useStrings } from '@/i18n/LanguageProvider';
import { translateError } from '@/i18n/text';
import { ScreenFooter, useScreenFooterScrollPad } from '@/ui/ScreenFooter';
import { theme } from '@/ui/theme';
import { phoneDigitsForSave } from '@/lib/phoneMask';
import { PhoneField } from '@/ui/PhoneField';
import { Button, Field, Notice } from '@/ui/ui';

export default function NewClientScreen() {
  const db = useSQLiteContext();
  const text = useStrings();
  const scrollPad = useScreenFooterScrollPad();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+7');
  const [status, setStatus] = useState<ClientStatus>('newbie');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const client = await createClient(db, {
        name,
        phone: phoneDigitsForSave(phone),
        status,
      });
      router.replace({ pathname: '/client/[id]', params: { id: client.id } });
    } catch (caught) {
      setError(translateError(caught, text, text.saveClientFailed));
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: scrollPad }]}
        keyboardShouldPersistTaps="handled"
      >
        <Stack.Screen options={{ title: text.newClient }} />
        <Field label={text.name} value={name} onChangeText={setName} placeholder="Анна" />
        <PhoneField label={text.phone} value={phone} onChangeText={setPhone} />
        <View style={styles.field}>
          <Text style={styles.label}>{text.status}</Text>
          <View style={styles.tags}>
            {CLIENT_STATUSES.map((item) => {
              const selected = item === status;
              return (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityLabel={text.statusLabel[item]}
                  accessibilityState={{ selected }}
                  onPress={() => setStatus(item)}
                  style={[styles.chip, selected && styles.chipOn]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextOn]}>{text.statusLabel[item]}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>{text.partnershipLater}</Text>
        </View>
        <Notice text={error} />
      </ScrollView>
      <ScreenFooter>
        <View style={styles.footerBtn}>
          <Button label={saving ? text.saving : text.createClient} onPress={() => void save()} disabled={saving} />
        </View>
      </ScreenFooter>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: theme.bg, flex: 1 },
  content: { gap: 16, padding: 16 },
  field: { gap: 8 },
  label: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
  hint: { color: theme.muted, fontSize: 13, lineHeight: 18 },
  footerBtn: { flex: 1, minWidth: 0 },
});
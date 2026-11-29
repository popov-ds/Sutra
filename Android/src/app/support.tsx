import { Stack, router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLanguage } from '@/i18n/LanguageProvider';
import { isValidSupportEmail, submitSupportTicket, SupportSubmitError } from '@/lib/supportApi';
import { SupportResultModal } from '@/ui/SupportResultModal';
import { theme } from '@/ui/theme';
import { Button } from '@/ui/ui';

export default function SupportScreen() {
  const { text, language } = useLanguage();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);

  const submit = () => {
    void (async () => {
      if (!isValidSupportEmail(email)) {
        setResult({ success: false, message: text.supportErrEmail });
        return;
      }
      if (!message.trim()) {
        setResult({ success: false, message: text.supportErrMessage });
        return;
      }

      setBusy(true);
      try {
        await submitSupportTicket({ email, subject, message, language });
        setResult({ success: true, message: text.supportSent });
      } catch (err) {
        const msg =
          err instanceof SupportSubmitError && err.code === 'invalid_email'
            ? text.supportErrEmail
            : err instanceof SupportSubmitError && err.code === 'message_required'
              ? text.supportErrMessage
              : text.supportErrNetwork;
        setResult({ success: false, message: msg });
      } finally {
        setBusy(false);
      }
    })();
  };

  const onResultOk = () => {
    const success = result?.success ?? false;
    setResult(null);
    if (success) router.back();
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <Stack.Screen options={{ title: text.supportTitle, headerBackTitle: text.back }} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <Text style={styles.hint}>{text.supportHint}</Text>

          <View style={styles.field}>
            <Text style={styles.label}>{text.supportEmailLabel}</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              placeholderTextColor={theme.muted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{text.supportSubjectLabel}</Text>
            <TextInput
              value={subject}
              onChangeText={setSubject}
              maxLength={255}
              placeholderTextColor={theme.muted}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>{text.supportMessageLabel}</Text>
            <TextInput
              value={message}
              onChangeText={setMessage}
              maxLength={8000}
              multiline
              placeholderTextColor={theme.muted}
              style={[styles.input, styles.textarea]}
              textAlignVertical="top"
            />
          </View>

          {busy ? (
            <ActivityIndicator color={theme.service} style={styles.spinner} />
          ) : (
            <Button label={text.supportSubmit} onPress={submit} />
          )}
        </View>
      </ScrollView>

      <SupportResultModal
        visible={result !== null}
        message={result?.message ?? ''}
        okLabel={text.ok}
        onOk={onResultOk}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { backgroundColor: theme.bg, flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    backgroundColor: theme.card,
    borderRadius: 12,
    gap: 12,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 3,
  },
  hint: {
    color: theme.muted,
    fontSize: 14,
    marginBottom: 4,
  },
  field: { gap: 4 },
  label: {
    color: theme.muted,
    fontSize: 12,
  },
  input: {
    backgroundColor: theme.white,
    borderColor: theme.line,
    borderRadius: 8,
    borderWidth: 1,
    color: theme.ink,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  textarea: {
    minHeight: 140,
    paddingTop: 12,
  },
  spinner: { marginVertical: 8 },
});
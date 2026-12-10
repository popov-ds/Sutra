import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { todayIso } from '@/domain/dates';
import { useLanguage } from '@/i18n/LanguageProvider';
import { DatePickerField } from '@/ui/ui';
import { theme } from '@/ui/theme';

type Props = {
  visible: boolean;
  initialReceivedOn: string | null;
  onClose: () => void;
  onSave: (receivedOn: string) => Promise<void>;
};

export function PurchaseReceiveModal({ visible, initialReceivedOn, onClose, onSave }: Props) {
  const { text } = useLanguage();
  const [step, setStep] = useState<'pick' | 'date'>(initialReceivedOn ? 'date' : 'pick');
  const [receivedOn, setReceivedOn] = useState(initialReceivedOn ?? todayIso());
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setStep(initialReceivedOn ? 'date' : 'pick');
    setReceivedOn(initialReceivedOn ?? todayIso());
    setBusy(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.panel}>
          <Text style={styles.title}>{text.whenReceivedQuestion}</Text>

          {step === 'pick' ? (
            <View style={styles.actions}>
              <Pressable
                style={styles.primary}
                onPress={() => {
                  setReceivedOn(todayIso());
                  void (async () => {
                    setBusy(true);
                    try {
                      await onSave(todayIso());
                      close();
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
                disabled={busy}
              >
                <Text style={styles.primaryText}>{text.today}</Text>
              </Pressable>
              <Pressable style={styles.secondary} onPress={() => setStep('date')} disabled={busy}>
                <Text style={styles.secondaryText}>{text.chooseDate}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.dateBlock}>
              <DatePickerField label={text.markReceipt} valueIso={receivedOn} onChangeIso={setReceivedOn} />
              <View style={styles.actions}>
                <Pressable
                  style={styles.primary}
                  onPress={() => {
                    void (async () => {
                      setBusy(true);
                      try {
                        await onSave(receivedOn);
                        close();
                      } finally {
                        setBusy(false);
                      }
                    })();
                  }}
                  disabled={busy}
                >
                  <Text style={styles.primaryText}>{text.saveProfile}</Text>
                </Pressable>
                <Pressable style={styles.secondary} onPress={close} disabled={busy}>
                  <Text style={styles.secondaryText}>{text.cancel}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: 'rgba(28, 25, 21, 0.45)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  panel: {
    backgroundColor: theme.card,
    borderRadius: 18,
    gap: 16,
    padding: 18,
  },
  title: { color: theme.ink, fontSize: 17, fontWeight: '700', lineHeight: 24 },
  dateBlock: { gap: 12 },
  actions: { gap: 10 },
  primary: {
    alignItems: 'center',
    backgroundColor: theme.service,
    borderRadius: 12,
    paddingVertical: 12,
  },
  primaryText: { color: theme.white, fontSize: 16, fontWeight: '700' },
  secondary: {
    alignItems: 'center',
    borderColor: theme.line,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
  },
  secondaryText: { color: theme.ink, fontSize: 16, fontWeight: '600' },
});
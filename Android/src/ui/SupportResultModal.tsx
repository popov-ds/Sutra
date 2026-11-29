import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '@/ui/theme';

type SupportResultModalProps = {
  visible: boolean;
  message: string;
  okLabel: string;
  onOk: () => void;
};

export function SupportResultModal({ visible, message, okLabel, onOk }: SupportResultModalProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onOk}>
      <Pressable style={styles.backdrop} onPress={onOk}>
        <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.message}>{message}</Text>
          <Pressable accessibilityRole="button" onPress={onOk} style={styles.okBtn}>
            <Text style={styles.okText}>{okLabel}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(20, 28, 24, 0.45)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  panel: {
    backgroundColor: theme.white,
    borderColor: theme.line,
    borderRadius: 12,
    borderWidth: 1,
    gap: 16,
    maxWidth: 420,
    padding: 20,
    width: '100%',
  },
  message: {
    color: theme.ink,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
  okBtn: {
    alignItems: 'center',
    backgroundColor: theme.service,
    borderRadius: 8,
    paddingVertical: 14,
  },
  okText: {
    color: theme.white,
    fontSize: 16,
    fontWeight: '700',
  },
});
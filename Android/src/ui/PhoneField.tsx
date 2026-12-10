import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import {
  cursorAfterNationalCount,
  extractNationalDigits,
  formatPhoneRuInput,
  nationalDigitCountBefore,
} from '@/lib/phoneMask';

import { theme } from './theme';

type Selection = { start: number; end: number };

export function PhoneField({
  label,
  value,
  onChangeText,
  placeholder = '+7 (999) 999-99-99',
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
}) {
  const selectionRef = useRef<Selection>({ start: value.length, end: value.length });
  const [selection, setSelection] = useState<Selection | undefined>(undefined);

  const applySelection = (start: number, end = start) => {
    const next = { start, end };
    selectionRef.current = next;
    setSelection(next);
    queueMicrotask(() => setSelection(undefined));
  };

  const handleChange = (incoming: string) => {
    const prev = value || '+7';
    const digitsBefore = nationalDigitCountBefore(prev, selectionRef.current.start);
    const formatted = formatPhoneRuInput(incoming);
    onChangeText(formatted);
    const pos = cursorAfterNationalCount(digitsBefore, formatted);
    applySelection(pos);
  };

  const handleFocus = () => {
    const display = value && value.trim() ? value : '+7';
    if (display !== value) onChangeText(display);
    const pos = cursorAfterNationalCount(extractNationalDigits(display).length, display);
    applySelection(pos);
  };

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={handleChange}
        onSelectionChange={(e) => {
          selectionRef.current = e.nativeEvent.selection;
        }}
        onFocus={handleFocus}
        selection={selection}
        placeholder={placeholder}
        placeholderTextColor={theme.muted}
        keyboardType="phone-pad"
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { color: theme.muted, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: theme.white,
    borderColor: theme.line,
    borderRadius: 10,
    borderWidth: 1,
    color: theme.ink,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});
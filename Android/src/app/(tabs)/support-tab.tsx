import { View } from 'react-native';

import { theme } from '@/ui/theme';

/** Слот кнопки в таббаре (маршрут /support-tab). Форма — app/support.tsx → /support. */
export default function SupportTabPlaceholder() {
  return <View style={{ flex: 1, backgroundColor: theme.bg }} />;
}
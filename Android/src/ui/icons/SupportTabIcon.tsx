import { Image, StyleSheet } from 'react-native';

const source = require('../../../assets/support-tab.png');

export function SupportTabIcon({ size = 24, focused = false }: { size?: number; focused?: boolean }) {
  return (
    <Image
      source={source}
      style={[styles.icon, { width: size, height: size, opacity: focused ? 1 : 0.72 }]}
      resizeMode="contain"
    />
  );
}

const styles = StyleSheet.create({
  icon: {},
});
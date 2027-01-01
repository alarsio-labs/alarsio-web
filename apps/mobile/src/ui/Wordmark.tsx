import { StyleSheet, Text } from 'react-native';

import { brand } from '../theme';

/** "Alarsio" in one colour, as in the logo. */
export function Wordmark({ size = 28, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <Text accessibilityLabel="Alarsio" style={[styles.mark, { fontSize: size, color: onDark ? brand.cream : brand.ink }]}>
      Alarsio
    </Text>
  );
}

const styles = StyleSheet.create({
  mark: { fontWeight: '600', letterSpacing: -0.5 },
});

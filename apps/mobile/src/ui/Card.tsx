// A white card on the grey ground: 1 px border, no shadow (docs/DESIGN.md section 5).

import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { radius, space } from '../theme';
import { useTheme } from './useTheme';

export function Card({ style, ...rest }: ViewProps & { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return <View {...rest} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }, style]} />;
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.sm,
  },
});

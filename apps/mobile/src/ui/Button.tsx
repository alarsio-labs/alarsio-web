// The app's button (docs/DESIGN.md section 5): at least 48 dp tall.
// primary: the one main action on a screen (orange). secondary: a normal action. ghost: a quiet one.
// While busy it keeps its label and shows a spinner beside it, so the button does not jump.

import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { primaryTarget, radius, space } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { useTheme } from './useTheme';

export type ButtonKind = 'primary' | 'secondary' | 'ghost';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  /** Read by screen readers instead of the label, when the label alone is not enough. */
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link';
  disabled?: boolean;
  busy?: boolean;
  /** Tells screen readers this button is the chosen one of a group; colour alone does not. */
  selected?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  accessibilityLabel,
  accessibilityRole = 'button',
  disabled = false,
  busy = false,
  selected,
  style,
}: ButtonProps) {
  const { colors } = useTheme();
  const ghost = kind === 'ghost';
  const look = disabled
    ? { bg: ghost ? 'transparent' : colors.disabled, fg: ghost ? colors.muted : colors.onDisabled, border: ghost ? 'transparent' : colors.disabled }
    : {
        primary: { bg: colors.action, fg: colors.onAction, border: colors.action },
        secondary: { bg: colors.card, fg: colors.text, border: colors.field },
        ghost: { bg: 'transparent', fg: colors.actionText, border: 'transparent' },
      }[kind];
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy, selected }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: look.bg, borderColor: look.border },
        pressed && styles.pressed,
        busy && styles.busy,
        style,
      ]}
    >
      <View style={styles.inner}>
        {busy ? <ActivityIndicator size="small" color={look.fg} /> : icon ? <Icon name={icon} color={look.fg} size={20} /> : null}
        <Text bold color={look.fg} style={styles.label}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: primaryTarget,
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
    borderRadius: radius.button,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  label: { textAlign: 'center', flexShrink: 1 },
  pressed: { opacity: 0.85 },
  busy: { opacity: 0.7 },
});

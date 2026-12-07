// Asks before something that cannot be undone (sign out, delete). The safe choice is the main button when
// the action is destructive, so a quick tap does no harm. The phone's Back button means "cancel".

import { Modal, StyleSheet, View } from 'react-native';

import { radius, space } from '../theme';
import { Button } from './Button';
import { useReducedMotion } from './motion';
import { Text } from './Text';
import { useTheme } from './useTheme';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Delete and sign out: Cancel becomes the main button and the action the quiet one. */
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ visible, title, message, confirmLabel, cancelLabel, destructive = false, onConfirm, onCancel }: ConfirmDialogProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Modal visible={visible} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onCancel} statusBarTranslucent testID="confirm-dialog">
      <View style={styles.scrim}>
        <View accessibilityViewIsModal style={[styles.panel, { backgroundColor: colors.raised, borderColor: colors.border }]}>
          <Text variant="heading" bold accessibilityRole="header">
            {title}
          </Text>
          {message ? <Text color={colors.muted}>{message}</Text> : null}
          <Button kind={destructive ? 'secondary' : 'primary'} label={confirmLabel} onPress={onConfirm} />
          <Button kind={destructive ? 'primary' : 'secondary'} label={cancelLabel} onPress={onCancel} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(0,0,0,0.5)' },
  panel: { borderWidth: 1, borderRadius: radius.card, padding: space.lg, gap: space.md },
});

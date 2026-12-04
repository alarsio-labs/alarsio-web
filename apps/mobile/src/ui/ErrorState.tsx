// What a screen shows when it cannot read something: one plain sentence, a Try again button and a
// reassuring hint. Never the error's own text (ADR-029); that stays behind "Show details" in StartupError.

import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { space } from '../theme';
import { Button } from './Button';
import { Icon } from './Icon';
import { Text } from './Text';
import { useTheme } from './useTheme';

export interface ErrorStateProps {
  /** The fixed sentence for this screen, in plain words. */
  message: string;
  onRetry: () => void;
  /** Replaces the default hint ("Nothing you saved is lost"). */
  hint?: string;
}

export function ErrorState({ message, onRetry, hint }: ErrorStateProps) {
  const { t } = useTranslation();
  const { colors, tone } = useTheme();
  return (
    <View style={styles.box} accessibilityLiveRegion="polite">
      <View style={styles.message}>
        <Icon name="attention" size={24} color={tone.attention.text} />
        <Text color={tone.attention.text} style={styles.text}>
          {message}
        </Text>
      </View>
      <Button kind="secondary" label={t('common.retry')} onPress={onRetry} style={styles.button} />
      <Text variant="small" color={colors.muted}>
        {hint ?? t('common.loadFailedHint')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.md, paddingVertical: space.sm },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  text: { flexShrink: 1 },
  button: { alignSelf: 'flex-start' },
});

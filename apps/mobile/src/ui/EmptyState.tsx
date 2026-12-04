// What is missing, in one sentence, and the one action that fills it.

import { StyleSheet } from 'react-native';

import { space } from '../theme';
import { Button } from './Button';
import { Icon } from './Icon';
import { FadeIn } from './motion';
import { Text } from './Text';
import { useTheme } from './useTheme';

export interface EmptyStateProps {
  title: string;
  hint?: string;
  action?: { label: string; onPress: () => void };
}

export function EmptyState({ title, hint, action }: EmptyStateProps) {
  const { colors } = useTheme();
  return (
    <FadeIn style={styles.wrap}>
      <Icon name="empty" size={40} color={colors.muted} />
      <Text variant="heading" bold style={styles.center}>
        {title}
      </Text>
      {hint ? (
        <Text color={colors.muted} style={styles.center}>
          {hint}
        </Text>
      ) : null}
      {action ? <Button label={action.label} onPress={action.onPress} /> : null}
    </FadeIn>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.md, padding: space.xl },
  center: { textAlign: 'center' },
});

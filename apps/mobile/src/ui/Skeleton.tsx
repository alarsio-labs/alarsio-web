// Grey bars shaped like the cards that will replace them, so a slow read does not make the layout jump.
// They pulse gently, and stand still when the phone's "remove animations" setting is on.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, StyleSheet, View } from 'react-native';

import { radius, space } from '../theme';
import { Card } from './Card';
import { useReducedMotion } from './motion';
import { useTheme } from './useTheme';

function usePulse(): Animated.Value {
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, opacity]);
  return opacity;
}

/** `rows` card-shaped placeholders, read by a screen reader as one "Loading". */
export function Skeleton({ rows = 3 }: { rows?: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const opacity = usePulse();
  const bar = { backgroundColor: colors.border };
  return (
    <View accessible accessibilityLabel={t('common.loading')} accessibilityState={{ busy: true }} style={styles.list}>
      {Array.from({ length: rows }, (_, i) => (
        <Card key={i}>
          <Animated.View style={{ opacity, gap: space.sm }}>
            <View testID="skeleton-bar" style={[styles.bar, styles.title, bar]} />
            <View style={[styles.bar, styles.hint, bar]} />
          </Animated.View>
        </Card>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.md },
  bar: { height: 16, borderRadius: radius.chip },
  title: { width: '55%' },
  hint: { width: '80%', height: 12 },
});

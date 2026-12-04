// A circle with the person's initials. A name gives two letters ("Asha Rao" -> AR); an email gives
// the first letters of its name part ("asha.rao@x.in" -> AR). Decorative: the screen names the person.

import { StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useTheme } from './useTheme';

export function initialsOf(label: string): string {
  const words = label.split('@')[0]!.split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words[1]!] : [words[0] ?? '?'];
  return letters.map((w) => Array.from(w)[0]!.toUpperCase()).join('');
}

export function Avatar({ label, size = 40 }: { label: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      testID="avatar"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.action }]}
    >
      <Text bold color={colors.onAction} style={{ fontSize: size * 0.4 }}>
        {initialsOf(label)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
});

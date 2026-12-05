// A circle with the person's initials. A name gives two letters ("Asha Rao" -> AR); an email gives
// the first letters of its name part ("asha.rao@x.in" -> AR). With a picture (`uri`) it shows that;
// if the picture cannot be read it falls back to the initials. Decorative: the screen names the person.

import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useTheme } from './useTheme';

export function initialsOf(label: string): string {
  const words = label.split('@')[0]!.split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0]!, words[1]!] : [words[0] ?? '?'];
  return letters.map((w) => Array.from(w)[0]!.toUpperCase()).join('');
}

export function Avatar({ label, size = 40, uri }: { label: string; size?: number; uri?: string | null }) {
  const { colors } = useTheme();
  // The address that failed, so a new picture gets a fresh try.
  const [brokenUri, setBrokenUri] = useState<string | null>(null);
  const broken = brokenUri === uri;
  return (
    <View
      testID="avatar"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.action }]}
    >
      {uri && !broken ? (
        <Image
          testID="avatar-image"
          source={{ uri }}
          onError={() => setBrokenUri(uri ?? null)}
          style={{ width: size, height: size, borderRadius: size / 2 }}
        />
      ) : (
        <Text bold color={colors.onAction} style={{ fontSize: size * 0.4 }}>
          {initialsOf(label)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});

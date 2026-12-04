// A calm amber line shown only while the phone has no connection. It says what still works, so offline
// never looks like a fault. Text and icon use the "wait" tone, which passes AA in both palettes.

import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { space } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';
import { useTheme } from './useTheme';

export interface NetState {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}

/** The connection source; tests pass their own. */
export interface NetSource {
  addEventListener(listener: (state: NetState) => void): () => void;
}

export const isOnline = (s: NetState) => s.isConnected === true && s.isInternetReachable !== false;

/** True until the phone reports it has no connection. */
export function useOnline(netInfo: NetSource = NetInfo): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => netInfo.addEventListener((state) => setOnline(isOnline(state))), [netInfo]);
  return online;
}

export function OfflineBanner({ message, netInfo }: { message: string; netInfo?: NetSource }) {
  const { tone } = useTheme();
  const online = useOnline(netInfo);
  if (online) return null;
  return (
    <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: tone.wait.tint }]}>
      <Icon name="offline" size={20} color={tone.wait.text} />
      <Text variant="small" color={tone.wait.text} style={styles.text}>
        {message}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  text: { flexShrink: 1 },
});

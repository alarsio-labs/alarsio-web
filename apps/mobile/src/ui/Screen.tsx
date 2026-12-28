// The page frame every signed-in screen shares: grey ground, side and bottom safe areas (the header
// owns the top one), the keyboard kept off the fields, and taps that still reach buttons while a
// field has focus. `scroll={false}` is for screens that hold their own list. `footer` is pinned under
// the scroll and rides above the keyboard: a form puts its error and Save there.

import type { ReactElement, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { space } from '../theme';
import { useTheme } from './useTheme';

export interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  /** Safe-area edges to pad. Default: all but the top, which the header covers. */
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  /** Pull-to-refresh, for a scrolling screen. */
  refreshControl?: ReactElement<RefreshControlProps>;
  /** Pinned below the scroll, in reach of the thumb. */
  footer?: ReactNode;
  /** An Add button that stays on top of the list, bottom right. */
  floating?: ReactNode;
}

const NO_TOP: Edge[] = ['left', 'right', 'bottom'];

export function Screen({ children, scroll = true, edges = NO_TOP, contentStyle, refreshControl, footer, floating }: ScreenProps) {
  const { colors } = useTheme();
  const ground = { backgroundColor: colors.ground };
  return (
    <SafeAreaView edges={edges} style={[styles.fill, ground]}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView
            testID="screen-scroll"
            style={styles.fill}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
            contentContainerStyle={[styles.content, floating ? styles.underFloating : null, contentStyle]}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.fill, styles.content, contentStyle]}>{children}</View>
        )}
        {floating && <View style={styles.floating}>{floating}</View>}
        {footer && (
          <View testID="screen-footer" style={[styles.footer, ground, { borderTopColor: colors.border }]}>
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: space.lg, gap: space.md },
  // Room to scroll the last row clear of the floating button.
  underFloating: { paddingBottom: 96 },
  floating: { position: 'absolute', right: space.lg, bottom: space.lg },
  footer: { padding: space.lg, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
});

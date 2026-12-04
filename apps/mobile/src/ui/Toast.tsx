// A short message at the bottom ("Saved on this phone"), gone after a few seconds. One at a time: a new
// message replaces the old one. A screen reader hears it through the live region. With an action it
// stays longer, so there is time to tap it.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { minTarget, radius, space } from '../theme';
import { FadeIn } from './motion';
import { Text } from './Text';
import { useTheme } from './useTheme';

export interface ToastOptions {
  action?: { label: string; onPress: () => void };
}

type Show = (message: string, options?: ToastOptions) => void;
interface Current extends ToastOptions {
  message: string;
  id: number;
}

const ToastContext = createContext<Show>(() => undefined);

export const useToast = (): Show => useContext(ToastContext);

const SHORT_MS = 4000;
const WITH_ACTION_MS = 8000;
/** Keeps the toast above the tab bar. */
const ABOVE_TABS = 72;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Current | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const next = useRef(0);

  const dismiss = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setCurrent(null);
  }, []);

  const show = useCallback<Show>(
    (message, options) => {
      if (timer.current) clearTimeout(timer.current);
      next.current += 1;
      setCurrent({ message, id: next.current, ...options });
      timer.current = setTimeout(dismiss, options?.action ? WITH_ACTION_MS : SHORT_MS);
    },
    [dismiss],
  );

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {current && <ToastBar key={current.id} current={current} onDismiss={dismiss} />}
    </ToastContext.Provider>
  );
}

function ToastBar({ current, onDismiss }: { current: Current; onDismiss: () => void }) {
  const { colors } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { action } = current;
  return (
    <FadeIn style={[styles.wrap, { bottom: bottom + ABOVE_TABS }]}>
      <View
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.bar, { backgroundColor: colors.strong }]}
      >
        <Text color={colors.onStrong} style={styles.message}>
          {current.message}
        </Text>
        {action && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              onDismiss();
              action.onPress();
            }}
            style={styles.action}
          >
            <Text bold color={colors.onStrong}>
              {action.label}
            </Text>
          </Pressable>
        )}
      </View>
    </FadeIn>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: minTarget,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.button,
  },
  message: { flex: 1 },
  action: { minHeight: minTarget, justifyContent: 'center' },
});

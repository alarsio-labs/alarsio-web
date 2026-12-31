// The one short animation the app uses: a fade-in of about 200 ms on the native thread. It is skipped
// when the phone's "remove animations" setting is on. Nothing here may delay a save or a sync.

import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, type StyleProp, type ViewStyle } from 'react-native';

import { space } from '../theme';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => live && setReduced(on))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

/** Says if a row was added after the list first showed, so only a new row fades in. `ids` is undefined while loading. */
export function useNewRows(ids: string[] | undefined): (id: string) => boolean {
  const [first, setFirst] = useState<Set<string> | null>(null);
  if (first === null && ids) setFirst(new Set(ids));
  return (id) => first !== null && !first.has(id);
}

export function FadeIn({ children, style, skip = false }: { children: ReactNode; style?: StyleProp<ViewStyle>; skip?: boolean }) {
  const reduced = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(skip ? 1 : 0));
  useEffect(() => {
    if (reduced || skip) {
      opacity.setValue(1);
      return;
    }
    const fade = Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [reduced, skip, opacity]);
  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}

/** What takes a Skeleton's place: it fades in and keeps the screen's gap between its parts. */
export function Loaded({ children }: { children: ReactNode }) {
  return <FadeIn style={{ gap: space.md }}>{children}</FadeIn>;
}

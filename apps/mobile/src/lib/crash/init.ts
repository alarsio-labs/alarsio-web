import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

import { scrubEvent } from './scrub';

// No DSN, no reporter: local work and CI send nothing. No replay, no tracing (no sample rate),
// no breadcrumbs, no sessions, no default personal data (ADR-072).
// enableNative is off so every event is a JS event and passes the scrubber; a native crash
// (which the native layer would send on its own) is not reported.
export function initCrashReporting() {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    release: Constants.expoConfig?.version,
    enableNative: false,
    sendDefaultPii: false,
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    beforeSend: scrubEvent,
  });
}

export const reportCrash = (error: unknown) => Sentry.captureException(error);

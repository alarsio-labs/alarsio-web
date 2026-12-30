import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "./scrub";

export { captureException } from "@sentry/nextjs";

// Runs in the browser and on the server. No DSN, no reporter: local work and CI send nothing.
// No replay, no tracing (no sample rate), no breadcrumbs, no default personal data (ADR-072).
export function initCrashReporting() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
    // Sentry 11 replaced sendDefaultPii with dataCollection: everything off. The scrubber is the real guard.
    dataCollection: {
      userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false,
      databaseQueryData: false, queues: false, stackFrameVariables: false, frameContextLines: 0
    },
    maxBreadcrumbs: 0,
    beforeBreadcrumb: () => null,
    beforeSend: scrubEvent
  });
}

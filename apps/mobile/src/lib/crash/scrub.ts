// Crash reports keep an allowlist (ADR-072): error type, message, stack and app version.
// Anything not copied below (user, device, breadcrumbs, contexts, tags) never leaves the phone.
// Same rules as apps/web/src/lib/crash/scrub.ts; keep the two in step.
import type { ErrorEvent, Exception, StackFrame } from '@sentry/react-native';

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const NUMBER = /\+?\d[\d\s-]{5,}\d/g;
// Postgres and PostgREST put the row value in the message: "Key (phone)=(98...) already exists".
const ROW_VALUE = /\bKey \(|\bDETAIL\b|=\(/;
const MAX_MESSAGE = 200;

export function scrubMessage(text: string | undefined): string | undefined {
  if (!text || ROW_VALUE.test(text)) return undefined;
  return text.replace(EMAIL, '[email]').replace(NUMBER, '[number]').slice(0, MAX_MESSAGE);
}

const scrubFrame = (f: StackFrame): StackFrame => ({
  filename: f.filename?.split(/[?#]/)[0],
  function: f.function,
  lineno: f.lineno,
  colno: f.colno,
  in_app: f.in_app,
  module: f.module,
});

const scrubException = (e: Exception): Exception => ({
  type: e.type,
  value: scrubMessage(e.value),
  mechanism: e.mechanism && { type: e.mechanism.type, handled: e.mechanism.handled },
  stacktrace: e.stacktrace && { frames: e.stacktrace.frames?.map(scrubFrame) },
});

// Returning null drops the event: only real exceptions are sent, never free-text messages.
export function scrubEvent(event: ErrorEvent): ErrorEvent | null {
  const values = event.exception?.values;
  if (!values) return null;
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    sdk: event.sdk,
    exception: { values: values.map(scrubException) },
  };
}

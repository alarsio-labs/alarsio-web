// Browser crash reporting. Sentry is heavy, so it loads after the page (low-end phones).
// Errors thrown before then wait in a short queue. No DSN, nothing loads (ADR-072).
const MAX_WAITING = 10;
const waiting: unknown[] = [];
let send: ((error: unknown) => void) | undefined;

export function captureError(error: unknown) {
  if (send) send(error);
  else if (waiting.length < MAX_WAITING) waiting.push(error);
}

export function startCrashReporting() {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;

  const onError = (e: ErrorEvent) => captureError(e.error);
  const onRejection = (e: PromiseRejectionEvent) => captureError(e.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);

  const load = () =>
    import("./init").then(
      ({ initCrashReporting, captureException }) => {
        // Sentry listens for errors itself from here on.
        window.removeEventListener("error", onError);
        window.removeEventListener("unhandledrejection", onRejection);
        initCrashReporting();
        send = captureException;
        waiting.splice(0).forEach(send);
      },
      () => {} // The chunk did not arrive (weak signal). Nothing to report it with.
    );

  if (document.readyState === "complete") void load();
  else window.addEventListener("load", () => void load(), { once: true });
}

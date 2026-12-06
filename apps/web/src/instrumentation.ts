import * as Sentry from "@sentry/nextjs";
import { initCrashReporting } from "@/lib/crash/init";

export const register = initCrashReporting;

// Next calls this for every error thrown on the server; the scrubber drops the request details.
export const onRequestError = Sentry.captureRequestError;

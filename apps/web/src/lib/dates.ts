// Dates on screen. A date-only value (a rate's start) is a calendar day, so it
// is shown as written, never shifted by the server's time zone. A timestamp is
// shown in India time, the project's day rule (ADR-021).

import type { Lang } from "@/lib/i18n";

const locale = (lang: Lang) => (lang === "hi" ? "hi-IN" : "en-IN");
const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

export function formatDay(isoDate: string, lang: Lang = "en"): string {
  return new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale(lang), { ...DAY, timeZone: "UTC" });
}

export function formatInstant(iso: string, lang: Lang = "en"): string {
  return new Date(iso).toLocaleDateString(locale(lang), { ...DAY, timeZone: "Asia/Kolkata" });
}

/** Today's date in India, as YYYY-MM-DD. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

/** The India day of a timestamp, as YYYY-MM-DD. */
export const dayOfInstant = (iso: string): string => todayInIndia(new Date(iso));

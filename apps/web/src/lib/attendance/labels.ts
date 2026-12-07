import type { Flag } from "./list";
import type { EntryStatus, ExceptionKind, Hours } from "./rows";
import { t, type Lang } from "@/lib/i18n";

// Fixed text for every enum the pages show, so nothing from the database is
// printed as a label. The words live in the dictionary (att.* keys).
export const flagLabel = (lang: Lang, flag: Flag): string => t(lang, `att.flag.${flag}`);

export const exceptionLabel = (lang: Lang, kind: ExceptionKind): string =>
  t(lang, kind === "day_awaiting_review" || kind === "day_rejected" ? `att.exc.${kind}` : `att.flag.${kind}`);

export const entryStatusLabel = (lang: Lang, status: EntryStatus): string => t(lang, `att.entry.${status}`);

export const hoursLabel = (h: Hours, lang: Lang = "en"): string => t(lang, "att.hours", { h: Number(h) });

/** The phone starts the reason of a visit it could not locate with this, and sends 0,0 (ADR-034 D1). */
const LOCATION_NOT_SHARED = "Location not shared: ";

/** The distance line of an exception. A visit sent without a location has no real distance, so it has none. */
export function distanceLine(distanceM: number | string | null, reason: string | null, lang: Lang = "en"): string | null {
  if (distanceM === null || reason?.startsWith(LOCATION_NOT_SHARED)) return null;
  return t(lang, "att.distance", { m: Math.round(Number(distanceM)) });
}

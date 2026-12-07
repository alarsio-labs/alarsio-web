// Day labels for the working screens. Every day the app shows is a YYYY-MM-DD in
// India time (the pages compute it that way), so no time zone maths happens here.

import type { Lang } from "@/lib/i18n";

const DAY: Record<Lang, string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  hi: ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"]
};
const MONTH: Record<Lang, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  hi: ["जन", "फ़र", "मार्च", "अप्रै", "मई", "जून", "जुला", "अग", "सित", "अक्तू", "नव", "दिस"]
};

/** "Fri 30 Oct" for "2026-10-30"; the input unchanged if it is not a date. */
export function dayLabel(date: string, lang: Lang = "en"): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAY[lang][weekday]} ${d} ${MONTH[lang][m - 1]}`;
}

/** The eyebrow over a page title: "Fri 30 Oct · Asia/Kolkata". */
export function eyebrowFor(date: string, lang: Lang = "en"): string {
  const day = dayLabel(date, lang);
  return day === date ? "Asia/Kolkata" : `${day} · Asia/Kolkata`;
}

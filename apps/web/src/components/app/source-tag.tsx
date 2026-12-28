import { t, type Lang } from "@/lib/i18n";
import { StatusTag } from "./status-tag";

/** Who paid: the office, or the cash the site holds (ADR-085 M3). */
export function SourceTag({ source, lang = "en" }: { source: "office" | "site"; lang?: Lang }) {
  return <StatusTag tone={source === "office" ? "ink" : "muted"}>{t(lang, source === "office" ? "list.office" : "list.site")}</StatusTag>;
}

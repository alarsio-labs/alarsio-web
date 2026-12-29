import { t, type Lang } from "@/lib/i18n";

/** Numbered links to the photos of one record. */
export function PhotoLinks({ lang, urls = [] }: { lang: Lang; urls?: string[] }) {
  return urls.map((url, i) => (
    <a key={url} href={url} target="_blank" rel="noreferrer" className="mr-2 underline">
      {t(lang, "cash.photo", { n: i + 1 })}
    </a>
  ));
}

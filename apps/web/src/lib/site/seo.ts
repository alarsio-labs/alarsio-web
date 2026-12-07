import type { Metadata } from "next";
import { SITE_URL } from "./url";
import { TRANSLATED, enPath, hiPath, isHindi } from "./locale";

type Page = { path: string; title: string; description: string; absolute?: boolean };

// The share preview from app/opengraph-image.tsx. A page that sets openGraph drops the file-based
// image, so every page names it again here.
const IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Alarsio: attendance, reports and materials, recorded on site with no signal"
};

/** schema.org FAQPage for a page's own question list, as a string safe to put in a script tag. */
export function faqJsonLd(items: { q: string; a: string }[]): string {
  const data = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } }))
  };
  // "<" escaped so no string in the data can close the script tag.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** schema.org Article for a guide, as a string safe to put in a script tag. */
export function articleJsonLd(a: { path: string; title: string; description: string; updated: string }): string {
  const org = { "@type": "Organization", name: "Alarsio", url: SITE_URL };
  const data = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: a.title,
    description: a.description,
    datePublished: a.updated,
    dateModified: a.updated,
    mainEntityOfPage: `${SITE_URL}${a.path}`,
    inLanguage: "en-IN",
    author: org,
    publisher: org
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

// A page that sets openGraph replaces the layout's whole object, so each public page repeats the
// site name and locale here. `absolute` keeps the title as written, without the "| Alarsio" suffix.
export function pageMetadata({ path, title, description, absolute = false }: Page): Metadata {
  const full = absolute ? title : `${title} | Alarsio`;
  const english = enPath(path);
  // A page with a Hindi twin names both, and each names itself, so search shows the right one.
  const languages = TRANSLATED.includes(english) ? { "en-IN": english, "hi-IN": hiPath(english), "x-default": english } : undefined;
  return {
    title: absolute ? { absolute: title } : title,
    description,
    alternates: { canonical: path, languages },
    openGraph: { type: "website", siteName: "Alarsio", locale: isHindi(path) ? "hi_IN" : "en_IN", url: path, title: full, description, images: [IMAGE] },
    twitter: { card: "summary_large_image", title: full, description, images: [IMAGE] }
  };
}

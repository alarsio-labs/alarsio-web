import type { Metadata } from "next";

type Page = { path: string; title: string; description: string; absolute?: boolean };

// The share preview from app/opengraph-image.tsx. A page that sets openGraph drops the file-based
// image, so every page names it again here.
const IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Alarsio: attendance, reports and materials, recorded on site with no signal"
};

// A page that sets openGraph replaces the layout's whole object, so each public page repeats the
// site name and locale here. `absolute` keeps the title as written, without the "| Alarsio" suffix.
export function pageMetadata({ path, title, description, absolute = false }: Page): Metadata {
  const full = absolute ? title : `${title} | Alarsio`;
  return {
    title: absolute ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: "Alarsio", locale: "en_IN", url: path, title: full, description, images: [IMAGE] },
    twitter: { card: "summary_large_image", title: full, description, images: [IMAGE] }
  };
}

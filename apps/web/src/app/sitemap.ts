import type { MetadataRoute } from "next";
import { GUIDES } from "@/lib/site/guides";
import { SITE_URL } from "@/lib/site/url";

type Entry = { path: string; changeFrequency: "monthly" | "yearly"; priority: number; updated: string };

// Only public pages are indexable. Add a page here when it ships, with the date its content last changed.
export const PAGES: Entry[] = [
  { path: "", changeFrequency: "monthly", priority: 1, updated: "2026-12-07" },
  { path: "/demo", changeFrequency: "monthly", priority: 0.9, updated: "2026-12-07" },
  { path: "/pricing", changeFrequency: "monthly", priority: 0.9, updated: "2026-12-07" },
  { path: "/download", changeFrequency: "monthly", priority: 0.8, updated: "2026-12-07" },
  { path: "/about", changeFrequency: "yearly", priority: 0.6, updated: "2026-12-07" },
  { path: "/contact", changeFrequency: "yearly", priority: 0.5, updated: "2026-12-07" },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.3, updated: "2026-12-06" },
  { path: "/terms", changeFrequency: "yearly", priority: 0.3, updated: "2026-12-07" },
  { path: "/resources", changeFrequency: "monthly", priority: 0.7, updated: "2026-12-07" },
  ...GUIDES.map((g): Entry => ({ path: `/resources/${g.slug}`, changeFrequency: "monthly", priority: 0.6, updated: g.updated })),
  { path: "/hi", changeFrequency: "monthly", priority: 0.7, updated: "2026-12-07" },
  { path: "/hi/pricing", changeFrequency: "monthly", priority: 0.6, updated: "2026-12-07" },
  { path: "/hi/download", changeFrequency: "monthly", priority: 0.6, updated: "2026-12-07" },
  { path: "/hi/contact", changeFrequency: "yearly", priority: 0.4, updated: "2026-12-07" },
  { path: "/delete-account", changeFrequency: "yearly", priority: 0.3, updated: "2026-11-06" }
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({
    url: `${SITE_URL}${p.path}`,
    lastModified: new Date(p.updated),
    changeFrequency: p.changeFrequency,
    priority: p.priority
  }));
}

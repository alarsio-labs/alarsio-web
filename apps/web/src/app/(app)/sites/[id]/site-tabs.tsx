import { t, type Lang } from "@/lib/i18n";

/** The two tabs of a site's own page (issue #469). */
export function SiteTabs({ org, siteId, current, lang }: { org: string; siteId: string; current: "dashboard" | "details"; lang: Lang }) {
  const query = `?org=${encodeURIComponent(org)}`;
  const tabs = [
    { id: "dashboard", path: `/sites/${siteId}${query}` },
    { id: "details", path: `/sites/${siteId}/details${query}` }
  ] as const;
  return (
    <nav className="ax-seg justify-self-start" aria-label={t(lang, "common.site")}>
      {tabs.map((tab) => (
        <a key={tab.id} href={tab.path} className="ax-seg-item" aria-current={tab.id === current ? "page" : undefined}>
          {t(lang, `site.tab.${tab.id}`)}
        </a>
      ))}
    </nav>
  );
}

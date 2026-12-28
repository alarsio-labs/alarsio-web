import Link from "next/link";

/** The tabs of one person's page: links, so each tab has its own address. */
export function Tabs({ label, tabs, current }: { label: string; tabs: readonly { id: string; label: string; href: string }[]; current: string }) {
  return (
    <nav className="ax-tabs ax-noprint" aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.id} href={tab.href} aria-current={tab.id === current ? "page" : undefined}>{tab.label}</Link>
      ))}
    </nav>
  );
}

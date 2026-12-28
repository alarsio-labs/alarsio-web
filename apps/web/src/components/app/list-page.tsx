import Link from "next/link";
import type { ReactNode } from "react";
import { PageHead } from "./page-head";
import { SummaryBar } from "./summary-bar";

// The one layout every list page uses (ADR-092 N10): title card with the Add button and totals,
// then messages, the filter bar, the table, and the export bar.
export function ListPage({
  back,
  eyebrow,
  title,
  add,
  summary,
  notices,
  filters,
  exports,
  children
}: {
  back?: { href: string; label: string };
  eyebrow?: string;
  title: string;
  add?: { href: string; label: string };
  summary?: readonly { label: string; value: string }[];
  notices?: ReactNode;
  filters?: ReactNode;
  exports?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div className="ax-title-card">
        {back && <Link href={back.href} className="app-back">← {back.label}</Link>}
        <PageHead eyebrow={eyebrow} title={title} action={add && <a href={add.href} className="ax-btn ax-btn-primary ax-noprint">{add.label}</a>} />
        {summary && <SummaryBar items={summary} />}
      </div>
      {notices}
      {filters}
      {children}
      {exports}
    </main>
  );
}

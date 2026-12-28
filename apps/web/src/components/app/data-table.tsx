import Link from "next/link";
import type { ReactNode } from "react";
import { t, type Lang } from "@/lib/i18n";
import { pageSlice, PAGE_SIZE, type SortDir, type SortState } from "@/lib/list/state";

// A table that scrolls sideways inside its own box on a narrow screen, with the first
// column pinned and a minimum width so columns never squash (docs/DESIGN.md section 4).
// Every header is a <th scope="col">; the first cell of each row is its <th scope="row">.
// `rows` is the whole filtered and sorted list: rows off the current page are hidden on
// screen only, so Print gives every row (issue #468).

export type Column<T> = {
  key: string;
  label: string;
  numeric?: boolean;
  sortable?: boolean;
  /** Left out of the printed page, such as a column of buttons. */
  noPrint?: boolean;
  render: (row: T) => ReactNode;
};

export type Sorting = SortState & { href: (key: string, dir: SortDir) => string };
export type Paging = { page: number; href: (page: number) => string; size?: number };

const cellClass = <T,>(c: Column<T>) => [c.numeric ? "ax-num" : "", c.noPrint ? "ax-noprint" : ""].filter(Boolean).join(" ") || undefined;

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  minWidth = 640,
  empty,
  sort,
  paging,
  lang = "en",
  alertRow
}: {
  caption: string;
  columns: readonly Column<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  minWidth?: number;
  empty: string;
  sort?: Sorting;
  paging?: Paging;
  lang?: Lang;
  /** A row that needs action is filled red. */
  alertRow?: (row: T) => boolean;
}) {
  if (rows.length === 0) return <p className="ax-empty">{empty}</p>;
  const slice = paging ? pageSlice(rows.length, paging.page, paging.size ?? PAGE_SIZE) : null;
  return (
    <>
      <div className="ax-table-wrap" role="region" aria-label={caption} tabIndex={0}>
        <table className="ax-table" style={{ minWidth }}>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => {
                const active = sort && c.sortable && sort.key === c.key ? sort.dir : null;
                return (
                  <th key={c.key} scope="col" className={cellClass(c)} aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : undefined}>
                    {sort && c.sortable ? (
                      <Link href={sort.href(c.key, active === "asc" ? "desc" : "asc")} className="ax-sort">
                        {c.label}
                        <span aria-hidden="true">{active === "asc" ? " ↑" : active === "desc" ? " ↓" : ""}</span>
                      </Link>
                    ) : (
                      c.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, at) => (
              <tr key={rowKey(row)} className={[slice && (at < slice.start || at >= slice.end) ? "ax-off-page" : "", alertRow?.(row) ? "ax-row-alert" : ""].filter(Boolean).join(" ") || undefined}>
                {columns.map((c, i) =>
                  i === 0 ? (
                    <th key={c.key} scope="row" className={cellClass(c)}>
                      {c.render(row)}
                    </th>
                  ) : (
                    <td key={c.key} className={cellClass(c)}>
                      {c.render(row)}
                    </td>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paging && slice && slice.pages > 1 && (
        <nav className="ax-pager ax-noprint" aria-label={t(lang, "list.pages")}>
          {slice.page > 1 && <Link href={paging.href(slice.page - 1)} className="ax-btn ax-btn-secondary ax-btn-sm">{t(lang, "list.prev")}</Link>}
          <span>{t(lang, "list.page", { page: slice.page, pages: slice.pages })}</span>
          {slice.page < slice.pages && <Link href={paging.href(slice.page + 1)} className="ax-btn ax-btn-secondary ax-btn-sm">{t(lang, "list.next")}</Link>}
        </nav>
      )}
    </>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { siteFilter } from "@/lib/sites/filter";
import { SitePicker } from "@/components/app/site-picker";
import { SiteTabs } from "@/components/app/site-tabs";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { messageFor } from "@/lib/messages";
import { Field, buttonClass, inputClass } from "@/components/form";
import { Button, buttonClasses } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { dayLabel } from "@/lib/app/dates";
import { readPeriod, readSummaryRows } from "@/lib/wages/read";
import { formatIst } from "@/lib/wages/time";
import { formatPaise, formatRupees, summaryTable, NUMERIC_COLUMNS } from "@/lib/wages/summary";
import { balanceRows } from "@/lib/advances/balance";
import { toAdvanceRow, type AdvanceRow } from "@/lib/advances/rows";
import { addAdjustment, calculatePeriod, lockPeriod, reopenPeriod } from "../actions";

type Change = {
  worker_id: string;
  work_date: string;
  change: string;
  snapshot_status: string | null;
  snapshot_overtime_hours: number | null;
  current_status: string | null;
  current_overtime_hours: number | null;
  amount_difference: number;
};

function toChange(v: unknown): Change | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const diff = typeof r.amount_difference === "string" ? Number(r.amount_difference) : r.amount_difference;
  if (typeof r.worker_id !== "string" || typeof r.work_date !== "string" || typeof r.change !== "string" || typeof diff !== "number") {
    return null;
  }
  const n = (x: unknown) => (typeof x === "number" ? x : typeof x === "string" ? Number(x) : null);
  return {
    worker_id: r.worker_id,
    work_date: r.work_date,
    change: r.change,
    snapshot_status: typeof r.snapshot_status === "string" ? r.snapshot_status : null,
    snapshot_overtime_hours: n(r.snapshot_overtime_hours),
    current_status: typeof r.current_status === "string" ? r.current_status : null,
    current_overtime_hours: n(r.current_overtime_hours),
    amount_difference: diff
  };
}

export const metadata = { title: "Wage period" };

// PostgREST stops at 1000 rows without saying so.
const ADVANCE_CAP = 1000;

export default async function WagePeriodPage({
  params,
  searchParams
}: {
  params: Promise<{ period: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { period: periodId } = await params;
  const query = await searchParams;
  const org = query.org;
  if (!UUID.test(periodId) || typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/wages/${periodId}?org=${org}`)}`);

  const siteId = siteFilter(query.site);
  const [period, { data: canView }, { data: isOwner }, { data: siteData }] = await Promise.all([
    readPeriod(supabase, periodId, org),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("is_org_owner", { p_org_id: org }),
    // site_directory is cut by RLS to the sites the caller can see, so an accountant gets only their own.
    supabase.from("site_directory").select("id, name, status").eq("org_id", org).order("name")
  ]);
  if (canView !== true) redirect("/dashboard");
  if (!period) redirect(`/wages?org=${org}&error=wage_not_found`);
  const sites = rows(siteData, isSiteRow);
  const siteRow = sites.find((s) => s.id === siteId);
  if (siteId && !siteRow) redirect(`/wages/${periodId}?org=${org}`);
  const siteQs = siteId ? `&site=${siteId}` : "";

  const locked = period.status === "locked";

  // The summary and, after a lock, where Attendance now differs from the snapshot
  // (ADR-032, ADR-035 D11) do not depend on each other, so they are read together.
  const [fullSummary, changeResult, advanceResult, siteDays] = await Promise.all([
    readSummaryRows(supabase, periodId),
    locked ? supabase.rpc("wage_period_attendance_changes", { p_period_id: periodId }) : Promise.resolve({ data: null }),
    supabase
      .from("worker_advance_lines")
      .select("id, worker_id, paid_on, amount_paise, note, reverses_id")
      .eq("org_id", org)
      .gte("paid_on", period.start_date)
      .lte("paid_on", period.end_date)
      .limit(ADVANCE_CAP),
    // Days and overtime hours per worker per site only: no rupees, so amounts below stay whole-period.
    siteId
      ? supabase.from("wage_summary_by_site").select("worker_id").eq("period_id", periodId).eq("site_id", siteId)
      : Promise.resolve({ data: null, error: null })
  ]);
  // With a site chosen, keep the workers who have approved days there.
  const siteWorkers = Array.isArray(siteDays.data) ? new Set(siteDays.data.map((r) => r.worker_id)) : null;
  const onSite = (workerId: string) => !siteId || (siteWorkers?.has(workerId) ?? false);
  const summary = fullSummary && siteId ? { ...fullSummary, rows: fullSummary.rows.filter((r) => onSite(r.worker_id)) } : fullSummary;
  const advances: AdvanceRow[] = Array.isArray(advanceResult.data)
    ? advanceResult.data.map(toAdvanceRow).filter((a): a is AdvanceRow => a !== null && onSite(a.worker_id))
    : [];
  const balance = summary ? balanceRows(summary.rows, advances) : null;
  // A cut-off list would give a wrong "left", so say so instead of showing it.
  const advancesCut = advanceResult.error !== null || advances.length >= ADVANCE_CAP;
  const table = summary ? summaryTable(summary.rows) : null;
  // PostgREST stops a function that returns a set at 1000 rows without saying so.
  const changesMayBeCut = Array.isArray(changeResult.data) && changeResult.data.length >= 1000;
  const changes: Change[] = Array.isArray(changeResult.data)
    ? changeResult.data.map(toChange).filter((c): c is Change => c !== null)
    : [];
  const names = new Map((summary?.rows ?? []).map((r) => [r.worker_id, `${r.worker_code} ${r.worker_name ?? ""}`.trim()]));

  const error = messageFor(query.error);
  const saved = query.saved === "1";
  // Locking is for the whole period, so a missing rate is reported from every row, not just this site's.
  const noRate = (fullSummary?.rows ?? []).filter((r) => r.no_rate_days > 0);
  const exportBase = `/wages/${periodId}/export?org=${org}`;

  const num = (i: number) => (NUMERIC_COLUMNS.has(i) ? "ax-num" : undefined);

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/wages?org=${org}${siteQs}`} className="app-back">← Wage periods</Link>
        <PageHead
          eyebrow={period.period_type === "month" ? "Monthly wage period" : "Weekly wage period"}
          title={`${dayLabel(period.start_date)} to ${dayLabel(period.end_date)}`}
        />
        <p className="at-meta">
          <StatusTag tone={locked ? "ink" : "muted"}>{locked ? "Locked" : "Draft"}</StatusTag>
          <span>
            Approved attendance only.{" "}
            {period.calculated_at ? `Calculated ${formatIst(period.calculated_at) ?? "at an unknown time"} IST.` : "Not calculated yet."}
          </span>
        </p>
      </div>

      {sites.length > 0 && <SitePicker org={org} sites={sites} value={siteId} allLabel="All sites" />}
      {siteId && <SiteTabs org={org} siteId={siteId} pathname={`/wages/${periodId}`} />}
      {siteRow && (
        <Notice kind="info">
          Workers with approved days on {siteRow.name}. Amounts are for the whole period, across all sites.{" "}
          <Link href={`/wages/${periodId}?org=${org}`} className="underline">Show all sites</Link>
        </Notice>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {saved && !error && <Notice kind="info">Saved.</Notice>}
      {summary && summary.dropped > 0 && <Notice kind="error">Some rows could not be shown. Reload, and tell the team if this stays.</Notice>}
      {!summary && <Notice kind="error">The summary could not be read. Reload and try again.</Notice>}
      {noRate.length > 0 && (
        <Notice kind="error">
          No rate for payable days: {noRate.map((r) => r.worker_code).join(", ")}. A rate is added on the worker&apos;s page. The
          period cannot be locked until every payable day has one.
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {!locked && (
          <form action={calculatePeriod}>
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="period_id" value={periodId} />
            <Button type="submit" variant="secondary">Calculate</Button>
          </form>
        )}
        {!locked && (
          <form action={lockPeriod}>
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="period_id" value={periodId} />
            <Button type="submit">Lock period</Button>
          </form>
        )}
        {/* File downloads, not pages: plain links, so nothing prefetches them. */}
        <a href={`${exportBase}&format=csv`} className={buttonClasses("secondary")}>Download CSV</a>
        <a href={`${exportBase}&format=xlsx`} className={buttonClasses("secondary")}>Download Excel</a>
      </div>

      <Card title="Summary" id="wg-summary">
        {!table || table.body.length === 0 ? (
          <p className="ax-empty">No lines yet. Press Calculate to read the approved days of this period.</p>
        ) : (
          <div className="ax-table-wrap" role="region" aria-label="Wage summary for this period" tabIndex={0}>
            <table className="ax-table" style={{ minWidth: 896 }}>
              <caption className="sr-only">Wage summary for this period</caption>
              <thead>
                <tr>
                  {table.header.map((h, i) => <th key={h} scope="col" className={num(i)}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {table.body.map((cells, r) => (
                  <tr key={summary?.rows[r]?.worker_id ?? r}>
                    {cells.map((c, i) => {
                      const content =
                        i === 4 && c === "" && (summary?.rows[r]?.no_rate_days ?? 0) > 0 ? <StatusTag tone="action">No rate</StatusTag> : c;
                      return i === 0 ? (
                        <th key={i} scope="row" className={num(i)}>{content}</th>
                      ) : (
                        <td key={i} className={num(i)}>{content}</td>
                      );
                    })}
                  </tr>
                ))}
                <tr className="font-semibold">
                  {table.totals.map((c, i) =>
                    i === 0 ? <th key={i} scope="row" className={num(i)}>{c}</th> : <td key={i} className={num(i)}>{c}</td>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {balance && balance.rows.length > 0 && (
        <Card title="Advances and balance" id="wg-balance">
          {advancesCut ? (
            <p className="ax-empty">The advances could not be read in full, so the balance is not shown. Reload and try again.</p>
          ) : (
            <>
              <p className="ax-empty">
                Advances paid on these dates, with cancelled ones taken off. If you already took an advance off with an
                adjustment, it is counted in both places.
              </p>
              <div className="ax-table-wrap" role="region" aria-label="Earned, advances and balance for this period" tabIndex={0}>
                <table className="ax-table" style={{ minWidth: 560 }}>
                  <caption className="sr-only">Earned, advances and balance for this period</caption>
                  <thead>
                    <tr>
                      <th scope="col">Worker</th>
                      <th scope="col" className="ax-num">Earned</th>
                      <th scope="col" className="ax-num">Advances</th>
                      <th scope="col" className="ax-num">Left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {balance.rows.map((b) => (
                      <tr key={b.worker_id}>
                        <th scope="row">{names.get(b.worker_id)}</th>
                        <td className="ax-num">{formatPaise(b.earned_paise)}</td>
                        <td className="ax-num">{formatPaise(b.advance_paise)}</td>
                        <td className="ax-num">{formatPaise(b.left_paise)}</td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <th scope="row">Total</th>
                      <td className="ax-num">{formatPaise(balance.rows.reduce((s, b) => s + b.earned_paise, 0))}</td>
                      <td className="ax-num">{formatPaise(balance.rows.reduce((s, b) => s + b.advance_paise, 0))}</td>
                      <td className="ax-num">{formatPaise(balance.rows.reduce((s, b) => s + b.left_paise, 0))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {balance.otherPaise !== 0 && (
                <p className="ax-empty">Advances to workers with no line in this period: {formatPaise(balance.otherPaise)}.</p>
              )}
            </>
          )}
        </Card>
      )}

      {!locked && summary && summary.rows.length > 0 && (
        <Card title="Add an adjustment" id="wg-adjust">
          <p className="ax-empty">
            A paid leave day, a bonus, or a difference from a correction after a lock. It is a new row with a
            reason; it is never edited later.
          </p>
          <form action={addAdjustment} className="mt-3 max-w-lg space-y-4">
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="period_id" value={periodId} />
            <Field label="Worker">
              <select name="worker_id" required className={inputClass}>
                {summary.rows.map((r) => (
                  <option key={r.worker_id} value={r.worker_id}>{r.worker_code} {r.worker_name ?? ""}</option>
                ))}
              </select>
            </Field>
            <Field label="Amount in rupees (negative recovers)">
              <input name="amount" inputMode="decimal" required className={inputClass} />
            </Field>
            <Field label="Reason">
              <input name="reason" required maxLength={500} className={inputClass} />
            </Field>
            <button type="submit" className={buttonClass}>Add adjustment</button>
          </form>
        </Card>
      )}

      {locked && (
        <Card title="Attendance changed after the lock" id="wg-changes">
          {changesMayBeCut && (
            <div className="mb-3">
              <Notice kind="error">
                This list shows the first 1000 changes and may be incomplete. Ask the owner to reopen the period and recalculate it.
              </Notice>
            </div>
          )}
          {changes.length === 0 ? (
            <p className="ax-empty">Attendance still matches what this period was locked with.</p>
          ) : (
            <>
              <p className="ax-empty">
                A locked period never changes by itself. Pay a difference as an adjustment in the next open period, or ask the
                owner to reopen this one.
              </p>
              <ul className="ov-todo mt-3">
                {changes.map((c) => (
                  <li key={`${c.worker_id}-${c.work_date}-${c.change}`}>
                    <span>
                      {names.get(c.worker_id) ?? "Worker"} · {dayLabel(c.work_date)} ·{" "}
                      {c.change === "approved_after_lock" ? "approved after the lock" : "corrected"}
                    </span>
                    <span className="tabular-nums">
                      {c.snapshot_status ?? "none"} {c.snapshot_overtime_hours ?? ""} → {c.current_status ?? "none"}{" "}
                      {c.current_overtime_hours ?? ""} · {formatRupees(c.amount_difference)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      {locked && isOwner === true && (
        <Card title="Reopen this period" id="wg-reopen">
          <p className="ax-empty">Only the owner can reopen a locked period. The reason is kept.</p>
          <form action={reopenPeriod} className="mt-3 max-w-lg space-y-4">
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="period_id" value={periodId} />
            <Field label="Reason">
              <input name="reason" required maxLength={500} className={inputClass} />
            </Field>
            <button type="submit" className={buttonClass}>Reopen period</button>
          </form>
        </Card>
      )}
    </main>
  );
}

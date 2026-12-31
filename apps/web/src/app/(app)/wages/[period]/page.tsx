import { PendingButton } from "@/components/app/pending-button";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { siteFilter } from "@/lib/sites/filter";
import { SitePicker } from "@/components/app/site-picker";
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
import { formatPaise, formatRupees, summaryTable, NUMERIC_COLUMNS, SUMMARY_COLUMN_KEYS } from "@/lib/wages/summary";
import { entryStatusLabel } from "@/lib/attendance/labels";
import { ENTRY_MARK } from "@/lib/attendance/screen";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";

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

export async function generateMetadata() {
  return { title: tr(await getLang(), "wg.periodTitle") };
}

// PostgREST stops at 1000 rows without saying so.
const ADVANCE_CAP = 1000;

export default async function WagePeriodPage({
  params,
  searchParams
}: {
  params: Promise<{ period: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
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
  const [period, { data: canView }, { data: canSee }, { data: isOwner }, { data: siteData }] = await Promise.all([
    readPeriod(supabase, periodId, org),
    supabase.rpc("can_view_wages", { p_org_id: org }),
    supabase.rpc("can_see_amounts", { p_org_id: org }),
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

  // Every figure here is money, so a user whose amounts are hidden gets the dates only: RLS
  // returns no rows to them, which would read as nothing earned (ADR-089).
  if (canSee !== true) {
    return (
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
        <div>
          <Link href={`/wages?org=${org}${siteQs}`} className="app-back">← {t("wg.captionPeriods")}</Link>
          <PageHead
            eyebrow={t(period.period_type === "month" ? "wg.eyebrow.month" : "wg.eyebrow.week")}
            title={t("wg.range", { from: dayLabel(period.start_date, lang), to: dayLabel(period.end_date, lang) })}
          />
        </div>
        <Notice kind="info">{t("money.hidden")}</Notice>
      </main>
    );
  }

  const locked = period.status === "locked";

  // The summary and, after a lock, where Attendance now differs from the snapshot
  // (ADR-032, ADR-035 D11) do not depend on each other, so they are read together.
  const [fullSummary, changeResult, advanceResult, siteDays, gangWorkers, gangNames] = await Promise.all([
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
      : Promise.resolve({ data: null, error: null }),
    // Who is in a gang now, so a gang paid through its contractor is not paid again (ADR-091).
    supabase.from("workers").select("id, contractor_id").eq("org_id", org).not("contractor_id", "is", null).limit(1000),
    supabase.from("labour_contractors").select("id, name").eq("org_id", org)
  ]);
  const gangName = new Map((gangNames.data ?? []).map((c) => [c.id as string, c.name as string]));
  const gangOf = new Map((gangWorkers.data ?? []).map((w) => [w.id as string, gangName.get(w.contractor_id as string)]));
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

  const state = (s: string | null) => (s === null ? t("wg.noneLower") : s in ENTRY_MARK ? entryStatusLabel(lang, s as keyof typeof ENTRY_MARK) : s);
  const num = (i: number) => (NUMERIC_COLUMNS.has(i) ? "ax-num" : undefined);

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/wages?org=${org}${siteQs}`} className="app-back">← {t("wg.captionPeriods")}</Link>
        <PageHead
          eyebrow={t(period.period_type === "month" ? "wg.eyebrow.month" : "wg.eyebrow.week")}
          title={t("wg.range", { from: dayLabel(period.start_date, lang), to: dayLabel(period.end_date, lang) })}
        />
        <p className="at-meta">
          <StatusTag tone={locked ? "ink" : "muted"}>{locked ? t("wg.locked") : t("wg.draft")}</StatusTag>
          <span>
            {t("wg.approvedAtt")}{" "}
            {period.calculated_at ? t("wg.calculated", { when: formatIst(period.calculated_at, lang) ?? t("wg.unknownTime") }) : t("wg.notCalculated")}
          </span>
        </p>
      </div>

      {sites.length > 0 && <SitePicker org={org} sites={sites} value={siteId} allLabel={t("att.allSites")} />}
      {siteRow && (
        <Notice kind="info">
          {t("wg.siteNote", { site: siteRow.name })}{" "}
          <Link href={`/wages/${periodId}?org=${org}`} className="underline">{t("wg.showAllSites")}</Link>
        </Notice>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {saved && !error && <Notice kind="info">{t("form.saved")}</Notice>}
      {summary && summary.dropped > 0 && <Notice kind="error">{t("wg.rowsDropped")}</Notice>}
      {!summary && <Notice kind="error">{t("wg.summaryFail")}</Notice>}
      {noRate.length > 0 && (
        <Notice kind="error">
          {t("wg.noRateNotice", { codes: noRate.map((r) => r.worker_code).join(", ") })}
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {!locked && (
          <form action={calculatePeriod}>
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="period_id" value={periodId} />
            <Button type="submit" variant="secondary">{t("wg.calculate")}</Button>
          </form>
        )}
        {!locked && (
          <form action={lockPeriod}>
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="period_id" value={periodId} />
            <Button type="submit">{t("wg.lock")}</Button>
          </form>
        )}
        {/* File downloads, not pages: plain links, so nothing prefetches them. */}
        <a href={`${exportBase}&format=csv`} className={buttonClasses("secondary")}>{t("wg.csv")}</a>
        <a href={`${exportBase}&format=xlsx`} className={buttonClasses("secondary")}>{t("wg.xlsx")}</a>
      </div>

      <Card title={t("wg.summary")} id="wg-summary">
        {!table || table.body.length === 0 ? (
          <p className="ax-empty">{t("wg.summaryEmpty")}</p>
        ) : (
          <div className="ax-table-wrap" role="region" aria-label={t("wg.summaryLabel")} tabIndex={0}>
            <table className="ax-table" style={{ minWidth: 896 }}>
              <caption className="sr-only">{t("wg.summaryLabel")}</caption>
              <thead>
                <tr>
                  {table.header.map((h, i) => <th key={h} scope="col" className={num(i)}>{t(`wg.c.${SUMMARY_COLUMN_KEYS[i]!}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {table.body.map((cells, r) => (
                  <tr key={summary?.rows[r]?.worker_id ?? r}>
                    {cells.map((c, i) => {
                      const gang = i === 1 ? gangOf.get(summary?.rows[r]?.worker_id ?? "") : undefined;
                      const content = gang ? (
                        <>
                          {c} <StatusTag tone="muted">{gang}</StatusTag>
                        </>
                      ) :
                        i === 4 && c === "" && (summary?.rows[r]?.no_rate_days ?? 0) > 0 ? <StatusTag tone="action">No rate</StatusTag> : i === 2 ? t(c === "hourly" ? "wk.pay.hourly" : "wk.pay.daily") : c;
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
                    i === 0 ? <th key={i} scope="row" className={num(i)}>{t("wg.c.total")}</th> : <td key={i} className={num(i)}>{c}</td>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {balance && balance.rows.length > 0 && (
        <Card title={t("wg.adv")} id="wg-balance">
          {advancesCut ? (
            <p className="ax-empty">{t("wg.advCut")}</p>
          ) : (
            <>
              <p className="ax-empty">
                {t("wg.advHint")}
              </p>
              <div className="ax-table-wrap" role="region" aria-label={t("wg.advLabel")} tabIndex={0}>
                <table className="ax-table" style={{ minWidth: 560 }}>
                  <caption className="sr-only">{t("wg.advLabel")}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("common.worker")}</th>
                      <th scope="col" className="ax-num">{t("wg.col.earned")}</th>
                      <th scope="col" className="ax-num">{t("wg.col.advances")}</th>
                      <th scope="col" className="ax-num">{t("wg.col.left")}</th>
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
                      <th scope="row">{t("wg.c.total")}</th>
                      <td className="ax-num">{formatPaise(balance.rows.reduce((s, b) => s + b.earned_paise, 0))}</td>
                      <td className="ax-num">{formatPaise(balance.rows.reduce((s, b) => s + b.advance_paise, 0))}</td>
                      <td className="ax-num">{formatPaise(balance.rows.reduce((s, b) => s + b.left_paise, 0))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              {balance.otherPaise !== 0 && (
                <p className="ax-empty">{t("wg.advOther", { amount: formatPaise(balance.otherPaise) })}</p>
              )}
            </>
          )}
        </Card>
      )}

      {!locked && summary && summary.rows.length > 0 && (
        <Card title={t("wg.adjust")} id="wg-adjust">
          <p className="ax-empty">
            {t("wg.adjustHint")}
          </p>
          <form action={addAdjustment} className="mt-3 max-w-lg space-y-4">
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="period_id" value={periodId} />
            <input type="hidden" name="adjustment_id" value={randomUUID()} />
            <Field label={t("common.worker")}>
              <select name="worker_id" required className={inputClass}>
                {summary.rows.map((r) => (
                  <option key={r.worker_id} value={r.worker_id}>{r.worker_code} {r.worker_name ?? ""}</option>
                ))}
              </select>
            </Field>
            <Field label={t("wg.amount")}>
              <input name="amount" inputMode="decimal" required className={inputClass} />
            </Field>
            <Field label={t("common.reason")}>
              <input name="reason" required maxLength={500} className={inputClass} />
            </Field>
            <PendingButton className={buttonClass}>{t("wg.addAdjust")}</PendingButton>
          </form>
        </Card>
      )}

      {locked && (
        <Card title={t("wg.changed")} id="wg-changes">
          {changesMayBeCut && (
            <div className="mb-3">
              <Notice kind="error">
                {t("wg.cut")}
              </Notice>
            </div>
          )}
          {changes.length === 0 ? (
            <p className="ax-empty">{t("wg.matches")}</p>
          ) : (
            <>
              <p className="ax-empty">
                {t("wg.changedHint")}
              </p>
              <ul className="ov-todo mt-3">
                {changes.map((c) => (
                  <li key={`${c.worker_id}-${c.work_date}-${c.change}`}>
                    <span>
                      {names.get(c.worker_id) ?? t("common.worker")} · {dayLabel(c.work_date, lang)} ·{" "}
                      {c.change === "approved_after_lock" ? t("wg.approvedAfter") : t("wg.corrected")}
                    </span>
                    <span className="tabular-nums">
                      {state(c.snapshot_status)} {c.snapshot_overtime_hours ?? ""} → {state(c.current_status)}{" "}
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
        <Card title={t("wg.reopen")} id="wg-reopen">
          <p className="ax-empty">{t("wg.reopenHint")}</p>
          <form action={reopenPeriod} className="mt-3 max-w-lg space-y-4">
            <input type="hidden" name="org_id" value={org} />
            <input type="hidden" name="period_id" value={periodId} />
            <Field label={t("common.reason")}>
              <input name="reason" required maxLength={500} className={inputClass} />
            </Field>
            <PendingButton className={buttonClass}>{t("wg.reopenBtn")}</PendingButton>
          </form>
        </Card>
      )}
    </main>
  );
}

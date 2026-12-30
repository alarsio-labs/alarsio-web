import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { readAll } from "@/lib/app/read-all";
import { WORK_COLUMNS, isWorkProgressRow } from "@/lib/work/rows";
import { lowStockNames } from "@/lib/overview/low-stock";
import { dprSites } from "@/lib/overview/dpr";
import { parseOverviewParams, previousDay } from "@/lib/overview/params";
import { istToday } from "@/lib/attendance/time";
import { isAbsentRow, isAlertRow, isApprovedDayRow, isOverviewExceptionRow, isOverviewReportRow, isOverviewSiteRow, isRosterNameRow, strictRows } from "@/lib/overview/rows";
import { absentBySite } from "@/lib/overview/absent";
import { isOvertimeRow, overtimeBySite } from "@/lib/overview/overtime";
import { hoursLabel } from "@/lib/attendance/labels";
import { CEMENT_WORD, cementBySite, cementRows } from "@/lib/overview/cement";
import { cashWeek, isCashDayRow, weekStart } from "@/lib/overview/cash";
import { banner } from "@/lib/overview/banner";
import { companyMoney, HEAD_LIMIT, type SiteBalance } from "@/lib/overview/company-money";
import { headText } from "@/lib/cash/expense";
import { isBalanceRow, isWaitingRow, owedBySite, waitingTotal } from "@/lib/overview/money";
import { formatRupees } from "@/lib/advances/rows";
import { formatQty } from "@/lib/materials/stock";
import { buildBoard, sortBoard, type BoardRow } from "@/lib/overview/board";
import { DAY_WORD, dayBeforeWord, eyebrowFor, filedAtTime, needsYou, overviewStatDetails, overviewStats, reportWord } from "@/lib/overview/screen";
import { isOn } from "@/lib/flags";
import { siteStatusLabel, t as tr, tn } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { inputClass } from "@/components/form";
import { AskCard } from "@/components/app/ask-card";
import { ButtonLink } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatCard } from "@/components/app/stat-card";
import { StatusTag } from "@/components/app/status-tag";
import { SummaryBar } from "@/components/app/summary-bar";

// One day of 20 sites is 20 reports and a few exceptions; approved days are one row
// per worker, so their cap is the one a large roster could reach. Each read is
// ordered, and a hit cap is said on the page rather than read as "not recorded".
const SITE_LIMIT = 500;
const REPORT_LIMIT = 500;
const EXCEPTION_LIMIT = 1000;
const APPROVED_LIMIT = 5000;
const ALERT_LIMIT = 1000;
const ABSENT_LIMIT = 1000;
const OVERTIME_LIMIT = 5000;
const ROSTER_LIMIT = 5000;
const CEMENT_LIMIT = 500;
const CASH_LIMIT = 5000;
const PAY_LIMIT = 1000;
const OWED_LIMIT = 5000;
const WORK_LIMIT = 1000;

export async function generateMetadata() {
  return { title: tr(await getLang(), "link.overview") };
}

export default async function OverviewPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const params = await searchParams;
  const org = params.org;
  if (typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/overview?org=${org}`)}`);

  const { date } = parseOverviewParams(params, new Date());
  const today = istToday(new Date());

  // Everything below runs as the signed-in user, and only through published views
  // (ADR-041): RLS shows an owner every site of the organisation, a project manager
  // only the sites they are assigned to (ADR-061), and nothing of another organisation. Supervisors and accountants are sent away below
  // (pre-launch audit issue 16); RLS would show them only their sites, or none.
  const [{ data: isMember }, { data: canManage }, { data: isOwner }, siteRes, reportRes, exceptionRes, approvedRes, alertRes, absentRes, cementRes, workRes, overtimeRes] = await Promise.all([
    supabase.rpc("is_org_member", { p_org_id: org }),
    // The overview is a manager's page: a supervisor or accountant is sent to their own home
    // (via /dashboard), as their menus already suggest. Presentation only; RLS stays the boundary.
    supabase.rpc("can_manage_sites", { p_org_id: org }),
    // Only the owner may export (export_org_data checks again); this only draws the button.
    supabase.rpc("is_org_owner", { p_org_id: org }),
    supabase.from("site_details").select("id, name, status, approval_status").eq("org_id", org).order("name").order("id").limit(SITE_LIMIT),
    supabase
      .from("daily_report_status")
      .select("id, site_id, report_date, status, headcount, serious_blocker, safety_incident, flagged, submitted_at")
      .eq("org_id", org)
      .in("report_date", [date, previousDay(date), today])
      .order("site_id")
      .limit(REPORT_LIMIT),
    supabase
      .from("site_exceptions")
      .select("site_id, kind")
      .eq("org_id", org)
      .eq("exception_date", date)
      .order("site_id")
      .order("source_id")
      .limit(EXCEPTION_LIMIT),
    readAll((from, to) => supabase
      .from("approved_attendance_days")
      .select("site_id")
      .eq("org_id", org)
      .eq("work_date", date)
      .order("site_id")
      .order("entry_id")
      .range(from, to), APPROVED_LIMIT),
    supabase.from("material_alerts").select("site_id, material_id, alert, name").eq("org_id", org).order("site_id").limit(ALERT_LIMIT),
    // Absent marks of the day (ADR-083 T3); names come from the roster view below.
    supabase
      .from("attendance_month_entries")
      .select("site_id, worker_id")
      .eq("org_id", org)
      .eq("work_date", date)
      .eq("status", "absent")
      .order("site_id")
      .order("worker_id")
      .limit(ABSENT_LIMIT),
    // Cement left (ADR-083 T4): current stock, not the stock of the day shown.
    supabase
      .from("material_balances")
      .select("material_id, site_id, name, unit, low_stock_threshold, balance, transaction_count, last_movement_on")
      .eq("org_id", org)
      .ilike("name", `%${CEMENT_WORD}%`)
      .order("site_id")
      .order("material_id")
      .limit(CEMENT_LIMIT),
    // Open work that has started (#437). Always today's, whichever day the board shows.
    supabase
      .from("site_work_progress")
      .select(WORK_COLUMNS)
      .eq("org_id", org)
      .eq("closed", false)
      .lte("start_date", today)
      .order("site_id")
      .order("name")
      .order("id")
      .limit(WORK_LIMIT),
    // Overtime marked on the day, approved or not (#409): hours, never amounts.
    readAll((from, to) => supabase
      .from("attendance_month_entries")
      .select("site_id, overtime_hours")
      .eq("org_id", org)
      .eq("work_date", date)
      .gt("overtime_hours", 0)
      .order("site_id")
      .order("entry_id")
      .range(from, to), OVERTIME_LIMIT)
  ]);
  if (isMember !== true || canManage !== true) redirect("/dashboard");

  const absentMarks = strictRows(absentRes.data, isAbsentRow);
  const absentSiteIds = [...new Set((absentMarks ?? []).map((a) => a.site_id))];
  const rosterRes =
    absentSiteIds.length === 0
      ? null
      : await readAll((from, to) => supabase.from("worker_roster").select("worker_id, name").eq("org_id", org).in("site_id", absentSiteIds).order("worker_id").order("assignment_id").range(from, to), ROSTER_LIMIT);

  // Cash this week (ADR-083 T5): the owner's card only, seven India days ending today.
  const cashRes =
    isOwner !== true
      ? null
      : await readAll((from, to) => supabase
          .from("cash_book_days")
          .select("site_id, in_paise, out_paise, advances_paise")
          .eq("org_id", org)
          .gte("day", weekStart(today))
          .lte("day", today)
          .order("site_id")
          .order("day")
          .range(from, to), CASH_LIMIT);

  // Money cards (ADR-085): the owner's only. Waiting requests, and the balances above zero.
  const payRes =
    isOwner !== true
      ? null
      : await supabase.from("payment_request_status").select("amount_paise").eq("org_id", org).eq("status", "pending").order("requested_at").limit(PAY_LIMIT);
  const owedRes =
    isOwner !== true
      ? null
      : await readAll((from, to) => supabase
          .from("party_balances")
          .select("site_id, balance_paise")
          .eq("org_id", org)
          .gt("balance_paise", 0)
          .order("site_id")
          .order("party_id")
          .range(from, to), OWED_LIMIT);

  // Site balances and spend by head (#469): all time, the owner's only. A failure here blanks only
  // these two cards, so the rest of the page works before the view's migration is pushed.
  const headsRes =
    isOwner !== true
      ? null
      : await supabase.from("cash_book_heads").select("site_id, source, head, paise").eq("org_id", org).order("site_id").order("source").order("head").limit(HEAD_LIMIT);

  // Edits the owner has not checked yet (#438): all of them, not only the day shown.
  const editsRes =
    isOwner !== true
      ? null
      : await supabase.from("edit_review_queue").select("audit_id", { count: "exact", head: true }).eq("org_id", org).is("checked_at", null);

  // A failed read is not an empty one, and a row the page cannot read is not a
  // missing one: show nothing but the error, never a board where either would read
  // as "not filed" or "no attendance" (ADR-041 D8, ADR-043 D4).
  const read = {
    sites: strictRows(siteRes.data, isOverviewSiteRow),
    reports: strictRows(reportRes.data, isOverviewReportRow),
    exceptions: strictRows(exceptionRes.data, isOverviewExceptionRow),
    approvedDays: strictRows(approvedRes.data, isApprovedDayRow),
    alerts: strictRows(alertRes.data, isAlertRow),
    absentMarks,
    roster: rosterRes ? strictRows(rosterRes.data, isRosterNameRow) : [],
    cement: cementRows(cementRes.data),
    cash: cashRes ? strictRows(cashRes.data, isCashDayRow) : [],
    payments: payRes ? strictRows(payRes.data, isWaitingRow) : [],
    owed: owedRes ? strictRows(owedRes.data, isBalanceRow) : [],
    work: strictRows(workRes.data, isWorkProgressRow),
    overtime: strictRows(overtimeRes.data, isOvertimeRow)
  };
  const failed =
    [siteRes, reportRes, exceptionRes, approvedRes, alertRes, absentRes, rosterRes, cementRes, cashRes, payRes, owedRes, workRes, editsRes, overtimeRes].some((r) => r?.error) ||
    Object.values(read).some((r) => r === null);
  const sites = read.sites ?? [];
  const reports = read.reports ?? [];
  const exceptions = read.exceptions ?? [];
  const approvedDays = read.approvedDays ?? [];
  const alerts = read.alerts ?? [];
  const absentRowsOfDay = read.absentMarks ?? [];
  const roster = read.roster ?? [];
  const absent = absentBySite(sites, absentRowsOfDay, roster, t("common.worker"));
  const cementRowsRead = read.cement ?? [];
  const cement = cementBySite(sites, cementRowsRead);
  const cashRowsRead = read.cash ?? [];
  const cash = cashWeek(sites, cashRowsRead);
  const paymentRowsRead = read.payments ?? [];
  const waiting = waitingTotal(paymentRowsRead);
  const owedRowsRead = read.owed ?? [];
  const owed = owedBySite(sites, owedRowsRead);
  const overtimeRowsRead = read.overtime ?? [];
  const overtime = overtimeBySite(overtimeRowsRead);
  const board = sortBoard(
    buildBoard({
      sites,
      reports: reports.filter((r) => r.report_date === date),
      previousReports: reports.filter((r) => r.report_date === previousDay(date)),
      exceptions,
      approvedDays,
      alerts
    })
  );
  const work = read.work ?? [];
  const dpr = dprSites(sites, work, new Set(reports.filter((r) => r.report_date === today).map((r) => r.site_id)));
  const dprMissing = dpr.filter((s) => !s.filled);
  // A cut-off read could hide a site or a report, so it never reads as all filled.
  const dprCut = work.length === WORK_LIMIT || sites.length === SITE_LIMIT;
  const stats = overviewStats(board);
  const details = overviewStatDetails(board);
  const yesterday = previousDay(today);
  const q = encodeURIComponent(org);
  const todo = needsYou(board, org, date, lang);
  const money = headsRes ? companyMoney(sites, headsRes) : null;
  const edits = isOwner === true ? (editsRes?.count ?? null) : undefined;
  const attention = banner(
    {
      dpr: dprMissing.length === 0 && dprCut ? null : dprMissing.length,
      payments: isOwner === true ? waiting.count : undefined,
      edits,
      lowStock: stats.lowStock
    },
    org
  );
  const alertText = {
    dpr: (n: number) => tn(lang, "ov.banner.dpr", n),
    payments: (n: number) => `${tn(lang, "ov.banner.payments", n)} · ${formatRupees(waiting.totalPaise)}`,
    edits: (n: number) => tn(lang, "ov.edits", n),
    lowStock: (n: number) => tn(lang, "ov.banner.lowStock", n)
  };
  const low = lowStockNames(alertRes.data ?? [], new Map(sites.map((s) => [s.id, s.name])));
  const capped = [
    sites.length === SITE_LIMIT && t("ov.cap.sites", { n: SITE_LIMIT }),
    reports.length === REPORT_LIMIT && t("ov.cap.reports", { n: REPORT_LIMIT }),
    exceptions.length === EXCEPTION_LIMIT && t("ov.cap.exceptions", { n: EXCEPTION_LIMIT }),
    approvedDays.length === APPROVED_LIMIT && t("ov.cap.approved", { n: APPROVED_LIMIT }),
    alerts.length === ALERT_LIMIT && t("ov.cap.alerts", { n: ALERT_LIMIT }),
    absentRowsOfDay.length === ABSENT_LIMIT && t("ov.cap.absent", { n: ABSENT_LIMIT }),
    roster.length === ROSTER_LIMIT && t("ov.cap.roster", { n: ROSTER_LIMIT }),
    cementRowsRead.length === CEMENT_LIMIT && t("ov.cap.cement", { n: CEMENT_LIMIT }),
    cashRowsRead.length === CASH_LIMIT && t("ov.cap.cash", { n: CASH_LIMIT }),
    paymentRowsRead.length === PAY_LIMIT && t("ov.cap.pay", { n: PAY_LIMIT }),
    owedRowsRead.length === OWED_LIMIT && t("ov.cap.owed", { n: OWED_LIMIT }),
    work.length === WORK_LIMIT && t("ov.cap.work", { n: WORK_LIMIT }),
    overtimeRowsRead.length === OVERTIME_LIMIT && t("ov.cap.overtime", { n: OVERTIME_LIMIT })
  ].filter((c): c is string => typeof c === "string");

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:py-10">
      <PageHead
        eyebrow={eyebrowFor(date, lang)}
        title={t("link.overview")}
        aside={
          <nav className="ax-seg" aria-label={t("ov.dayNav")}>
            {[
              { label: t("common.yesterday"), day: yesterday },
              { label: t("common.today"), day: today }
            ].map((d) => (
              <a key={d.day} href={`/overview?org=${q}&date=${d.day}`} className="ax-seg-item" aria-current={d.day === date ? "page" : undefined}>
                {d.label}
              </a>
            ))}
          </nav>
        }
        action={isOwner === true ? <ButtonLink href={`/export?org=${org}`}>{t("common.exportData")}</ButtonLink> : undefined}
      />

      <form method="get" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="org" value={org} />
        <label className="au-field-row">
          <span className="ax-eyebrow">{t("common.day")}</span>
          <input type="date" name="date" defaultValue={date} className={inputClass} />
        </label>
        <button type="submit" className="ax-btn ax-btn-secondary">{t("common.show")}</button>
      </form>

      {failed ? (
        <Notice kind="error">{t("ov.loadFailed")}</Notice>
      ) : (
        <>
          {attention.alerts.length > 0 ? (
            <Card title={t("ov.banner.title")} id="ov-banner">
              <ul className="ov-alerts">
                {attention.alerts.map((a) => (
                  <li key={a.key} className="ov-alert ov-alert-act">
                    <span className="ov-alert-text">
                      <span className="ov-alert-title">{alertText[a.key](a.n)}</span>
                      {a.key === "lowStock" && <span className="ax-empty block">{low.names}{low.more > 0 && ` ${t("ov.banner.more", { n: low.more })}`}</span>}
                    </span>
                    <ButtonLink href={a.href} variant="secondary">{t("common.open")}</ButtonLink>
                  </li>
                ))}
              </ul>
              <p className="ax-empty mt-2">{t("ov.banner.synced")}</p>
            </Card>
          ) : (
            !attention.unsure && <Notice kind="info">{t("ov.needs.none")}</Notice>
          )}
          {attention.unsure && <Notice kind="error">{t("ov.banner.unsure")}</Notice>}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label={t("ov.stat.activeSites")}
              value={stats.activeSites}
              href={`/sites?org=${q}`}
              foot={tn(lang, "ov.stat.ofSites", details.allSites)}
              progress={details.activeSites}
            />
            <StatCard
              label={t("ov.stat.headcount")}
              value={stats.headcountReported}
              unit={t("ov.stat.workers")}
              href={`/reports?org=${q}`}
              foot={t("ov.stat.fromReports")}
              footEnd={t("ov.stat.filed", { a: details.reportsFiled.value, b: details.reportsFiled.max })}
              progress={details.reportsFiled}
            />
            <StatCard
              label={t("ov.stat.toApprove")}
              value={stats.toApprove}
              alertAbove0
              href={`/attendance?org=${q}`}
              foot={t("ov.stat.waitingReview")}
              footEnd={t("ov.stat.daysApproved", { a: details.daysApproved.value, b: details.daysApproved.max })}
              progress={details.daysApproved}
            />
            <StatCard
              label={t("ov.stat.lowStock")}
              value={stats.lowStock}
              alertAbove0
              unit={tn(lang, "ov.stat.material", stats.lowStock)}
              href={`/materials?org=${q}`}
              foot={t("ov.stat.lowOrBelow")}
              footEnd={tn(lang, "ov.stat.acrossSites", details.lowStockSites)}
            />
            <StatCard label={t("ov.stat.dprMissing")} value={dprMissing.length === 0 && dprCut ? "—" : dprMissing.length} alertAbove0 href={`/reports?org=${q}`} foot={t("common.today")} />
            {isOwner === true && <StatCard label={t("ov.pay")} value={waiting.count} alertAbove0 href={`/payments?org=${q}`} foot={formatRupees(waiting.totalPaise)} />}
            {isOwner === true && <StatCard label={t("ov.stat.edits")} value={edits ?? "—"} alertAbove0 href={`/edits?org=${q}`} />}
          </div>

          {isOwner === true &&
            (money === null ? (
              <Notice kind="error">{t("ov.money.failed")}</Notice>
            ) : (
              <div className="ov-columns">
                <Card title={t("ov.money")} id="ov-money">
                  {money.sites.length > 0 && (
                    <SummaryBar
                      items={[
                        { label: t("cash.credit"), value: formatRupees(money.total.credit) },
                        { label: t("cash.debit"), value: formatRupees(money.total.debit) },
                        { label: t("ov.money.net"), value: formatRupees(money.total.net) }
                      ]}
                    />
                  )}
                  <DataTable<SiteBalance>
                    caption={t("ov.money")}
                    rows={money.sites}
                    rowKey={(r) => r.siteId}
                    minWidth={480}
                    empty={t("ov.money.none")}
                    columns={[
                      { key: "site", label: t("common.site"), render: (r) => <a href={`/cash?org=${q}&site=${encodeURIComponent(r.siteId)}`} className="underline">{r.siteName}</a> },
                      { key: "credit", label: t("cash.credit"), numeric: true, render: (r) => formatRupees(r.credit) },
                      { key: "debit", label: t("cash.debit"), numeric: true, render: (r) => formatRupees(r.debit) },
                      { key: "net", label: t("ov.money.net"), numeric: true, render: (r) => formatRupees(r.net) }
                    ]}
                  />
                </Card>
                <Card title={t("ov.spend")} id="ov-spend">
                  <DataTable<(typeof money.heads)[number]>
                    caption={t("ov.spend")}
                    rows={money.heads}
                    rowKey={(r) => r.head}
                    minWidth={280}
                    empty={t("ov.money.none")}
                    columns={[
                      { key: "head", label: t("ov.spend.head"), render: (r) => headText(lang, r.head) },
                      { key: "amount", label: t("ov.spend.amount"), numeric: true, render: (r) => formatRupees(r.paise) }
                    ]}
                  />
                </Card>
              </div>
            ))}

          {isOn("AI_ASK") && isOwner === true && <AskCard org={org} />}

          <Card title={`${t("ov.dpr")} · ${dprMissing.length}`} id="ov-dpr">
            {dprMissing.length === 0 ? (
              <p>{dprCut ? t("ov.dpr.cut") : dpr.length === 0 ? t("ov.dpr.noWork") : t("ov.dpr.allFilled")}</p>
            ) : (
              <ul className="ov-alerts">
                {dprMissing.map((s) => (
                  <li key={s.siteId} className="ov-alert ov-alert-warn">
                    <span className="ov-alert-text">
                      <span className="ov-alert-title">{s.siteName}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {dpr.length > 0 && (
            <Card title={t("ov.work")} id="ov-work">
              <ul className="ov-alerts">
                {dpr.map((s) => (
                  <li key={s.siteId} className={`ov-alert ${s.items.some((i) => i.behind) ? "ov-alert-warn" : "ov-alert-ok"}`}>
                    <span className="ov-alert-text">
                      <span className="ov-alert-title">{s.siteName}</span>
                      {s.items.map((i) => (
                        <span key={i.id} className="ov-alert-sub">
                          {t("ov.work.line", { name: i.name, percent: i.percent })}{" "}
                          {i.behind && <StatusTag tone="attention">{t("work.behind")}</StatusTag>}
                        </span>
                      ))}
                    </span>
                    <ButtonLink href={`/sites/${encodeURIComponent(s.siteId)}?org=${q}`} variant="secondary">{t("common.open")}</ButtonLink>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="ov-columns">
            <Card title={t("ov.bySite")} id="ov-sites">
              <DataTable<BoardRow>
                caption={t("ov.bySite")}
                rows={board}
                rowKey={(r) => r.siteId}
                minWidth={840}
                empty={t("ov.noSites")}
                columns={[
                  {
                    key: "site",
                    label: t("common.site"),
                    render: (r) => (
                      <>
                        {r.siteName}
                        {r.siteStatus !== "active" && <span className="ov-site-status"> · {siteStatusLabel(lang, r.siteStatus)}</span>}
                      </>
                    )
                  },
                  { key: "headcount", label: t("ov.col.headcount"), numeric: true, render: (r) => r.report?.headcount ?? "—" },
                  {
                    key: "overtime",
                    label: t("att.col.overtime"),
                    numeric: true,
                    render: (r) => (overtime.has(r.siteId) ? hoursLabel(overtime.get(r.siteId) ?? 0, lang) : "—")
                  },
                  { key: "day", label: t("ov.col.dayStatus"), render: (r) => <StatusTag>{DAY_WORD[r.attendance]}</StatusTag> },
                  {
                    key: "report",
                    label: t("ov.col.report"),
                    render: (r) => (
                      <span className="ov-tags">
                        <StatusTag>{reportWord(r)}</StatusTag>
                        {r.report?.seriousBlocker && <StatusTag tone="attention">Serious blocker</StatusTag>}
                        {r.report?.safetyIncident && <StatusTag tone="attention">Safety incident</StatusTag>}
                        {r.report?.flagged && !r.report.seriousBlocker && !r.report.safetyIncident && <StatusTag>Flagged</StatusTag>}
                      </span>
                    )
                  },
                  { key: "filedAt", label: t("ov.col.filedAt"), render: (r) => filedAtTime(r.report?.submittedAt ?? null) },
                  { key: "dayBefore", label: t("ov.col.dayBefore"), render: (r) => dayBeforeWord(r) }
                ]}
              />
            </Card>

            <Card title={t("ov.alerts")} id="ov-todo">
              <ul className="ov-alerts">
                {todo.length === 0 ? (
                  <li className="ov-alert ov-alert-ok">
                    <span className="ov-alert-text">
                      <span className="ov-alert-title">{t("ov.allClear")}</span>
                      <span className="ov-alert-sub">{t("ov.nothingWaiting")}</span>
                    </span>
                  </li>
                ) : (
                  todo.map((item) => {
                    const [site, ...rest] = item.text.split(" · ");
                    return (
                      <li key={item.key} className={`ov-alert ${item.primary ? "ov-alert-act" : "ov-alert-warn"}`}>
                        <span className="ov-alert-text">
                          <span className="ov-alert-title">{rest.length > 0 ? rest.join(" · ") : item.text}</span>
                          {rest.length > 0 && <span className="ov-alert-sub">{site}</span>}
                        </span>
                        <ButtonLink href={item.href} variant={item.primary ? "primary" : "secondary"}>{item.action}</ButtonLink>
                      </li>
                    );
                  })
                )}
              </ul>
            </Card>
          </div>

          <Card title={t("ov.absent")} id="ov-absent">
            <p className="ax-empty">{t("ov.absent.note")}</p>
            {absent.length === 0 ? (
              <p>{t("ov.absent.none")}</p>
            ) : (
              <ul className="ov-alerts">
                {absent.map((s) => (
                  <li key={s.siteId} className="ov-alert ov-alert-warn">
                    <span className="ov-alert-text">
                      <span className="ov-alert-title">{s.siteName} · {s.names.length}</span>
                      <span className="ov-alert-sub">{s.names.join(", ")}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t("ov.cement")} id="ov-cement">
            <p className="ax-empty">{t("ov.cement.note")}</p>
            {cement.length === 0 ? (
              <p>{t("ov.cement.none")}</p>
            ) : (
              <ul className="ov-alerts">
                {cement.map((s) => (
                  <li key={s.siteId} className={`ov-alert ${s.lines.some((l) => l.balance < 0) ? "ov-alert-act" : "ov-alert-ok"}`}>
                    <span className="ov-alert-text">
                      <span className="ov-alert-title">{s.siteName}</span>
                      <span className="ov-alert-sub">{s.lines.map((l) => `${l.name}: ${formatQty(l.balance)} ${l.unit}`).join(" · ")}</span>
                    </span>
                    <ButtonLink href={`/materials?org=${q}&site=${encodeURIComponent(s.siteId)}`} variant="secondary">{t("common.open")}</ButtonLink>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {isOwner === true && (
            <Card title={t("ov.cash")} id="ov-cash">
              <p className="ax-empty">{t("ov.cash.note")}</p>
              {cash.sites.length === 0 ? (
                <p>{t("ov.cash.none")}</p>
              ) : (
                <>
                  <p>{t("ov.cash.total", { in: formatRupees(cash.receivedPaise), out: formatRupees(cash.spentPaise) })}</p>
                  <ul className="ov-alerts">
                    {cash.sites.map((s) => (
                      <li key={s.siteId} className="ov-alert ov-alert-ok">
                        <span className="ov-alert-text">
                          <span className="ov-alert-title">{s.siteName}</span>
                          <span className="ov-alert-sub">{t("ov.cash.total", { in: formatRupees(s.receivedPaise), out: formatRupees(s.spentPaise) })}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          )}

          {isOwner === true && (
            <Card title={t("ov.owed")} id="ov-owed">
              <p className="ax-empty">{t("ov.owed.note")}</p>
              {owed.sites.length === 0 ? (
                <p>{t("ov.owed.none")}</p>
              ) : (
                <>
                  <p>{t("ov.owed.total", { amount: formatRupees(owed.totalPaise) })}</p>
                  <ul className="ov-alerts">
                    {owed.sites.map((s) => (
                      <li key={s.siteId} className="ov-alert ov-alert-ok">
                        <span className="ov-alert-text">
                          <span className="ov-alert-title">{s.siteName}</span>
                          <span className="ov-alert-sub">{t("ov.owed.total", { amount: formatRupees(s.owedPaise) })}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          )}

          {capped.length > 0 && (
            <p className="ax-empty">{t("ov.capped", { list: capped.join(", ") })}</p>
          )}
        </>
      )}
    </main>
  );
}

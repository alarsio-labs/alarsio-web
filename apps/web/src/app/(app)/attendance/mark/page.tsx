import { PendingButton } from "@/components/app/pending-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { todayInIndia } from "@/lib/dates";
import { dayLabel } from "@/lib/app/dates";
import { searchTerm } from "@/lib/app/search";
import {
  MARK_FILTERS,
  MARK_STATUSES,
  filterMarkRows,
  isUuid,
  parseMarkDate,
  parseMarkFilter,
  shiftDate,
  type MarkRow,
  type MarkStatus
} from "@/lib/attendance/mark";
import { t as tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { inputClass } from "@/components/form";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { markAll, markWorker } from "./actions";

const ROWS = 1000;
const HOURS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const ERRORS = ["locked", "window", "denied", "generic"] as const;

export async function generateMetadata() {
  return { title: tr(await getLang(), "att.mk.title") };
}

export default async function MarkAttendancePage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const params = await searchParams;
  const { org, site } = params;
  if (!isUuid(org) || !isUuid(site)) redirect("/dashboard");

  const today = todayInIndia();
  const date = parseMarkDate(params.date, today);
  const show = parseMarkFilter(params.show);
  const q = searchTerm(params.q);
  const href = (over: { date?: string; show?: string }) => {
    const query = new URLSearchParams({ org, site, date: over.date ?? date, show: over.show ?? show });
    if (q) query.set("q", q);
    return `/attendance/mark?${query}`;
  };

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(href({}))}`);

  // As the signed-in user: RLS decides which site, roster and entries are read.
  const [siteRes, recordRes, dayRes, rosterRes, entryRes] = await Promise.all([
    supabase.from("site_directory").select("id, name").eq("id", site).eq("org_id", org).maybeSingle(),
    supabase.rpc("can_record_on_site", { p_site_id: site }),
    supabase.from("attendance_days").select("status").eq("site_id", site).eq("attendance_date", date).maybeSingle(),
    supabase
      .from("worker_roster")
      .select("worker_id, worker_code, name, father_name, contractor_name, assigned_at, unassigned_at")
      .eq("site_id", site)
      .order("name")
      .limit(ROWS),
    supabase.from("attendance_entries").select("worker_id, status, overtime_hours").eq("site_id", site).eq("attendance_date", date).limit(ROWS)
  ]);
  if (!siteRes.error && !siteRes.data) redirect(`/sites?org=${org}`);

  const failed = Boolean(siteRes.error || recordRes.error || dayRes.error || rosterRes.error || entryRes.error);
  const entries = new Map((entryRes.data ?? []).map((e) => [e.worker_id, e]));
  // On the roster that day in India: the start and end days both count.
  const onDate = new Map(
    (rosterRes.data ?? [])
      .filter(
        (r) =>
          todayInIndia(new Date(r.assigned_at)) <= date && (!r.unassigned_at || todayInIndia(new Date(r.unassigned_at)) >= date)
      )
      .map((r) => [r.worker_id, r])
  );
  const all: MarkRow[] = [...onDate.values()].map((r) => {
    const entry = entries.get(r.worker_id);
    return {
      workerId: r.worker_id,
      name: r.name,
      code: r.worker_code,
      fatherName: r.father_name,
      contractorName: r.contractor_name,
      status: (entry?.status as MarkStatus | undefined) ?? null,
      overtimeHours: Number(entry?.overtime_hours ?? 0)
    };
  });
  const rows = filterMarkRows(all, show, q);
  const locked = dayRes.data?.status === "approved";
  const canMark = recordRes.data === true && !locked && !failed;
  const unmarked = all.filter((r) => r.status === null).length;
  const error = ERRORS.find((e) => e === params.error);

  const hidden = (
    <>
      <input type="hidden" name="org_id" value={org} />
      <input type="hidden" name="site_id" value={site} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="show" value={show} />
      <input type="hidden" name="q" value={q} />
    </>
  );

  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/sites/${site}?org=${org}`} className="app-back">← {siteRes.data?.name ?? t("common.site")}</Link>
        <PageHead eyebrow={siteRes.data?.name ?? t("common.site")} title={t("att.mk.title")} />
      </div>
      {error && <Notice kind="error">{t(`att.mk.error.${error}`)}</Notice>}
      {params.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}
      {failed && <Notice kind="error">{t("common.loadFailed")}</Notice>}
      {locked && <Notice kind="info">{t("att.mk.locked")}</Notice>}
      {recordRes.data === false && <Notice kind="info">{t("att.mk.readOnly")}</Notice>}

      <nav className="flex items-center justify-between gap-3" aria-label={t("common.date")}>
        <Link href={href({ date: shiftDate(date, -1) })} className="ax-btn ax-btn-secondary" aria-label={t("att.mk.prev")}>←</Link>
        <strong>{dayLabel(date, lang)}</strong>
        {date < today ? (
          <Link href={href({ date: shiftDate(date, 1) })} className="ax-btn ax-btn-secondary" aria-label={t("att.mk.next")}>→</Link>
        ) : (
          <span className="ax-btn ax-btn-secondary" aria-disabled="true">→</span>
        )}
      </nav>

      <nav className="ov-tags">
        {MARK_FILTERS.map((f) => (
          <Link key={f} href={href({ show: f })} aria-current={f === show ? "true" : undefined} className={f === show ? "ax-btn" : "ax-btn ax-btn-secondary"}>
            {t(`att.mk.show.${f}`)}
          </Link>
        ))}
      </nav>

      <form method="get" className="flex gap-2">
        <input type="hidden" name="org" value={org} />
        <input type="hidden" name="site" value={site} />
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="show" value={show} />
        <input type="search" name="q" defaultValue={q} maxLength={40} aria-label={t("att.mk.search")} placeholder={t("att.mk.search")} className={inputClass} />
        <button type="submit" className="ax-btn ax-btn-secondary">{t("att.filter")}</button>
      </form>

      {canMark && unmarked > 0 && (
        <form action={markAll}>
          {hidden}
          <PendingButton className="ax-btn">{t("att.mk.all", { n: unmarked })}</PendingButton>
        </form>
      )}

      <Card title={t("att.mk.workers", { n: rows.length })} id="mk-list">
        {rows.length === 0 ? (
          <p className="ax-empty">{all.length === 0 ? t("att.mk.empty") : t("att.mk.noMatch")}</p>
        ) : (
          <ul className="at-list">
            {rows.map((r) => (
              <li key={r.workerId}>
                <p><strong>{r.name}</strong>{r.fatherName ? ` · ${t("att.mk.father", { name: r.fatherName })}` : ""}</p>
                <p className="ax-empty">{r.code} · {r.contractorName ?? t("att.mk.direct")}</p>
                <p>
                  {r.status ? t(`att.mk.status.${r.status}`) : t("att.mk.show.not_marked")}
                  {r.overtimeHours > 0 ? ` · ${t("att.mk.ot", { hours: r.overtimeHours })}` : ""}
                </p>
                {canMark && (
                  <div className="at-meta">
                    <form action={markWorker} className="ov-tags">
                      {hidden}
                      <input type="hidden" name="worker_id" value={r.workerId} />
                      <input type="hidden" name="overtime" value={r.overtimeHours} />
                      {MARK_STATUSES.map((s) => (
                        <PendingButton key={s} name="status" value={s} aria-pressed={r.status === s} className={r.status === s ? "ax-btn" : "ax-btn ax-btn-secondary"}>
                          {t(`att.mk.status.${s}`)}
                        </PendingButton>
                      ))}
                    </form>
                    {r.status !== "absent" && r.status !== "leave" && (
                      <details>
                        <summary>{t("att.mk.hours")}</summary>
                        <form action={markWorker} className="mt-2 flex gap-2">
                          {hidden}
                          <input type="hidden" name="worker_id" value={r.workerId} />
                          {/* Hours on an unmarked worker also marks them present. */}
                          <input type="hidden" name="status" value={r.status ?? "present"} />
                          <select name="overtime" defaultValue={r.overtimeHours} aria-label={t("att.mk.hours")} className={inputClass}>
                            {[...new Set([...HOURS, r.overtimeHours])].sort((a, b) => a - b).map((h) => <option key={h} value={h}>{h}</option>)}
                          </select>
                          <PendingButton className="ax-btn ax-btn-secondary">{t("common.save")}</PendingButton>
                        </form>
                      </details>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}

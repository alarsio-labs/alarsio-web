import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { UUID } from "@/lib/uuid";
import { messageFor } from "@/lib/messages";
import { isSiteRow, rows } from "@/lib/reports/rows";
import { distanceLine, entryStatusLabel, exceptionLabel, hoursLabel } from "@/lib/attendance/labels";
import { correctionTag, dayTag, ENTRY_MARK, headcount } from "@/lib/attendance/screen";
import { eyebrowFor } from "@/lib/app/dates";
import { canReviewCorrection, canReviewDay, recordedByViewer } from "@/lib/attendance/review";
import { istStamp } from "@/lib/attendance/time";
import { t as tr, tn, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import {
  isCorrectionRow,
  isDayRow,
  isEntryRow,
  isExceptionRow,
  isWorkerRow,
  type CorrectionRow,
  type EntryRow
} from "@/lib/attendance/rows";
import { Card } from "@/components/app/card";
import { DataTable } from "@/components/app/data-table";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatCard } from "@/components/app/stat-card";
import { StatusTag } from "@/components/app/status-tag";
import { reviewCorrection, reviewDay } from "./actions";
import { ReviewForm } from "./review-form";

const text = (v: string | null) => (v && v.trim() ? v : "–");

function Change({ lang, title, status, hours, note }: { lang: Lang; title: string; status: EntryRow["status"]; hours: EntryRow["overtime_hours"]; note: string | null }) {
  return (
    <div className="at-change">
      <p className="ax-eyebrow">{title}</p>
      <p>{entryStatusLabel(lang, status)} · {hoursLabel(hours, lang)}</p>
      <p className="whitespace-pre-wrap ax-empty">{tr(lang, "att.noteLine", { note: text(note) })}</p>
    </div>
  );
}

export async function generateMetadata() {
  return { title: tr(await getLang(), "att.dayTitle") };
}

export default async function AttendanceDayPage({
  params,
  searchParams
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const lang = await getLang();
  const t = (key: Parameters<typeof tr>[1], vars?: Parameters<typeof tr>[2]) => tr(lang, key, vars);
  const { id } = await params;
  const query = await searchParams;
  const org = query.org;
  if (!UUID.test(id) || typeof org !== "string" || !UUID.test(org)) redirect("/dashboard");

  const supabase = await supabaseServer();
  const {
    data: { user }
  } = await getAuthUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/attendance/${id}?org=${org}`)}`);

  const { data: dayData } = await supabase
    .from("attendance_days")
    .select("id, site_id, attendance_date, status, recorded_by, reviewed_at, review_reason")
    .eq("id", id)
    .eq("org_id", org)
    .maybeSingle();
  // RLS hides another organisation's day and a site the caller cannot see, both
  // as no row.
  if (!isDayRow(dayData)) redirect(`/attendance?org=${org}`);
  const day = dayData;

  const [{ data: siteData }, { data: canReview }, { data: entryData }, { data: correctionData }, { data: exceptionData }] =
    await Promise.all([
      supabase.from("site_directory").select("id, name, status").eq("id", day.site_id).maybeSingle(),
      supabase.rpc("can_review_site", { p_site_id: day.site_id }),
      supabase
        .from("attendance_entries")
        .select("id, worker_id, status, overtime_hours, note, recorded_by")
        .eq("org_id", org)
        .eq("site_id", day.site_id)
        .eq("attendance_date", day.attendance_date)
        .order("created_at", { ascending: true }),
      supabase
        .from("attendance_corrections")
        .select(
          "id, worker_id, old_status, old_overtime_hours, old_note, new_status, new_overtime_hours, new_note, reason, proposed_by, created_at, review_status, reviewed_at, review_reason"
        )
        .eq("org_id", org)
        .eq("site_id", day.site_id)
        .eq("attendance_date", day.attendance_date)
        .order("created_at", { ascending: true }),
      supabase
        .from("site_exceptions")
        .select("site_id, exception_date, kind, source_id, worker_id, reason, distance_m, changed_since_review")
        .eq("org_id", org)
        .eq("site_id", day.site_id)
        .eq("exception_date", day.attendance_date)
    ]);

  const site = isSiteRow(siteData) ? siteData : null;
  const entries = rows(entryData, isEntryRow);
  const corrections: CorrectionRow[] = rows(correctionData, isCorrectionRow);
  // day_awaiting_review repeats the status line above.
  const exceptions = rows(exceptionData, isExceptionRow).filter((e) => e.kind !== "day_awaiting_review");

  // Worker names through Workforce's published roster view. It has one row per
  // assignment, so a worker may appear twice; one name is enough.
  const workerIds = [...new Set([...entries.map((e) => e.worker_id), ...corrections.map((c) => c.worker_id)])];
  const { data: workerData } =
    workerIds.length === 0
      ? { data: [] }
      : await supabase.from("worker_roster").select("worker_id, name").eq("org_id", org).in("worker_id", workerIds);
  const workerName = new Map(rows(workerData, isWorkerRow).map((w) => [w.worker_id, w.name]));
  const who = (workerId: string) => workerName.get(workerId) ?? t("common.worker");

  const mayReview = canReview === true;
  const entryRecorders = entries.map((e) => e.recorded_by);
  const ownDay = recordedByViewer({ dayRecordedBy: day.recorded_by, entryRecorders, viewerId: user.id });
  const showDayReview = canReviewDay({
    canReview: mayReview,
    status: day.status,
    dayRecordedBy: day.recorded_by,
    entryRecorders,
    viewerId: user.id
  });
  const error = messageFor(query.error);
  const count = headcount(entries);

  return (
    <main className="cx-still mx-auto grid max-w-4xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/attendance?org=${org}`} className="app-back">← {t("att.title")}</Link>
        <PageHead eyebrow={eyebrowFor(day.attendance_date, lang)} title={site?.name ?? t("common.site")} />
        <p className="at-meta">
          <StatusTag>{dayTag(day.status)}</StatusTag>
          <span>{tn(lang, "att.entries", entries.length)}</span>
          {day.recorded_by === user.id && <span className="ax-empty">{t("att.openedByYou")}</span>}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <StatCard label={t("att.entry.present")} value={count.present} />
        <StatCard label={t("att.entry.absent")} value={count.absent} />
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {query.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}

      {day.reviewed_at && (
        <Card title={day.status === "approved" ? t("att.approved") : t("att.sentBack")} id="at-reviewed">
          <p className="ax-empty">{istStamp(day.reviewed_at, lang)}</p>
          <p className="mt-2 whitespace-pre-wrap">{day.review_reason ?? t("att.noNote")}</p>
        </Card>
      )}

      {showDayReview && (
        <Card title={t("att.reviewThis")} id="at-review">
          <p className="ax-empty">{t("att.reviewHint")}</p>
          <ReviewForm action={reviewDay} fields={{ day_id: day.id, org_id: org }} label={t("att.reasonLabel")} />
        </Card>
      )}
      {mayReview && ownDay && (day.status === "open" || day.status === "rejected") && (
        <Notice kind="info">{t("att.ownDay")}</Notice>
      )}

      {exceptions.length > 0 && (
        <Card title={t("att.exceptions")} id="at-exceptions">
          <ul className="at-list">
            {exceptions.map((e) => {
              const distance = distanceLine(e.distance_m, e.reason, lang);
              return (
                <li key={`${e.kind}:${e.source_id}`}>
                  <StatusTag tone="action">{exceptionLabel(lang, e.kind)}</StatusTag>
                  <div className="at-change mt-2">
                    {distance && <p>{distance}</p>}
                    {e.reason && <p className="whitespace-pre-wrap">{t("att.reasonLine", { reason: e.reason })}</p>}
                    {e.kind === "day_rejected" && e.changed_since_review === true && <p>{t("att.editedAfter")}</p>}
                    {e.worker_id && <p>{t("att.workerLine", { name: who(e.worker_id) })}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card title={t("att.entries")} id="at-entries">
        {/* Scrolls inside its card on a phone with the worker pinned, so the page never scrolls sideways (#138). */}
        <DataTable<EntryRow>
          caption={t("att.captionEntries")}
          rows={entries}
          rowKey={(e) => e.id}
          minWidth={560}
          empty={t("att.noEntries")}
          columns={[
            { key: "worker", label: t("common.worker"), render: (e) => who(e.worker_id) },
            {
              key: "status",
              label: t("common.status"),
              render: (e) => <StatusTag tone={ENTRY_MARK[e.status].tone}>{`${ENTRY_MARK[e.status].mark} · ${entryStatusLabel(lang, e.status)}`}</StatusTag>
            },
            { key: "overtime", label: t("att.col.overtime"), numeric: true, render: (e) => hoursLabel(e.overtime_hours, lang) },
            { key: "note", label: t("att.col.note"), render: (e) => <span className="whitespace-pre-wrap">{text(e.note)}</span> }
          ]}
        />
      </Card>

      <Card title={t("att.corrections")} id="at-corrections">
        {corrections.length === 0 ? (
          <p className="ax-empty">{t("att.noCorrections")}</p>
        ) : (
          <ol className="at-list">
            {corrections.map((c) => (
              <li key={c.id}>
                <p className="at-meta mt-0">
                  <strong>{who(c.worker_id)}</strong>
                  <StatusTag>{correctionTag(c.review_status)}</StatusTag>
                  {c.proposed_by === user.id && <span className="ax-empty">{t("att.proposedByYou")}</span>}
                </p>
                <p className="mt-1 ax-empty">{t("att.proposedAt", { when: istStamp(c.created_at, lang) })}</p>
                <div className="at-changes">
                  <Change lang={lang} title={t("att.before")} status={c.old_status} hours={c.old_overtime_hours} note={c.old_note} />
                  <Change lang={lang} title={t("att.proposed")} status={c.new_status} hours={c.new_overtime_hours} note={c.new_note} />
                </div>
                <p className="mt-3 whitespace-pre-wrap">{t("att.reasonLine", { reason: c.reason })}</p>
                {c.reviewed_at && (
                  <p className="mt-2 ax-empty">
                    {t(c.review_status === "approved" ? "att.approvedAt" : "att.rejectedAt", { when: istStamp(c.reviewed_at, lang) })}
                    {c.review_reason && ` · ${c.review_reason}`}
                  </p>
                )}
                {canReviewCorrection({ canReview: mayReview, reviewStatus: c.review_status, proposedBy: c.proposed_by, viewerId: user.id }) && (
                  <ReviewForm
                    action={reviewCorrection}
                    fields={{ correction_id: c.id, day_id: day.id, org_id: org }}
                    label={t("att.reasonLabel")}
                  />
                )}
                {mayReview && c.review_status === "pending" && c.proposed_by === user.id && (
                  <div className="mt-3"><Notice kind="info">{t("att.ownCorrection")}</Notice></div>
                )}
              </li>
            ))}
          </ol>
        )}
      </Card>
    </main>
  );
}

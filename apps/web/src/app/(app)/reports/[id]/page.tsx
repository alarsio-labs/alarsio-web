import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthUser, supabaseServer } from "@/lib/supabase/server";
import { messageFor } from "@/lib/messages";
import { canMarkReviewed, MAX_REVIEW_NOTE, MAX_SEND_BACK_REASON } from "@/lib/reports/review";
import { UUID, isPhotoRow, isReportRow, isRevisionRow, isSiteRow, rows } from "@/lib/reports/rows";
import { inputClass } from "@/components/form";
import { Button } from "@/components/app/button";
import { Card } from "@/components/app/card";
import { Notice } from "@/components/app/notice";
import { PageHead } from "@/components/app/page-head";
import { StatusTag } from "@/components/app/status-tag";
import { eyebrowFor } from "@/lib/app/dates";
import { reportTag } from "@/lib/reports/screen";
import { t as tr, type Lang } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { reviewReport, sendBackReport } from "./actions";
import { formatQty } from "@/lib/materials/stock";
import { quantitiesOf } from "@/lib/work/rows";

const PHOTO_URL_SECONDS = 300;

// The server's own time zone is not the viewer's, so say which one this is.
// Days are UTC throughout (ADR-025 W4).
const stamp = (iso: string, lang: Lang) =>
  `${new Date(iso).toLocaleString(lang === "hi" ? "hi-IN" : "en-IN", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC`;

function Block({ title, text }: { title: string; text: string | null }) {
  return (
    <div className="at-change mt-4 first:mt-0">
      <h3 className="ax-eyebrow">{title}</h3>
      <p className="whitespace-pre-wrap">{text && text.trim() ? text : "–"}</p>
    </div>
  );
}

type WorkName = { id: string; name: string; unit: string };

function Quantities({ lang, items, value }: { lang: Lang; items: WorkName[]; value: unknown }) {
  const done = quantitiesOf(value);
  const listed = items.flatMap((i) => (done[i.id] === undefined ? [] : [{ ...i, quantity: done[i.id] as number }]));
  if (listed.length === 0) return null;
  return (
    <div className="at-change mt-4">
      <h3 className="ax-eyebrow">{tr(lang, "rp.quantities")}</h3>
      <ul>
        {listed.map((i) => (
          <li key={i.id}>{tr(lang, "rp.quantity", { name: i.name, quantity: formatQty(i.quantity), unit: i.unit })}</li>
        ))}
      </ul>
    </div>
  );
}

export async function generateMetadata() {
  return { title: tr(await getLang(), "rp.dayTitle") };
}

export default async function ReportPage({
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
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/reports/${id}?org=${org}`)}`);

  const { data: reportData } = await supabase
    .from("daily_reports")
    .select(
      "id, site_id, report_date, author_id, status, headcount, work_done, blockers, serious_blocker, safety_incident, next_day_plan, submitted_at, reviewed_at, review_note, work_quantities"
    )
    .eq("id", id)
    .eq("org_id", org)
    .maybeSingle();
  // RLS hides a draft, another organisation's report and a site the caller
  // cannot see, all the same way: as no row.
  if (!isReportRow(reportData)) redirect(`/reports?org=${org}`);
  const report = reportData;

  const [{ data: siteData }, { data: canReview }, { data: revData }, { data: photoData }, { data: workData, error: workError }] = await Promise.all([
    supabase.from("site_directory").select("id, name, status").eq("id", report.site_id).maybeSingle(),
    supabase.rpc("can_review_site", { p_site_id: report.site_id }),
    supabase
      .from("daily_report_revisions")
      .select(
        "id, revision_no, headcount, work_done, blockers, serious_blocker, safety_incident, next_day_plan, reason, edited_at, sent_back_reason, sent_back_at, work_quantities"
      )
      .eq("report_id", id)
      .order("revision_no", { ascending: true }),
    supabase.from("report_photos").select("id, storage_path, caption").eq("report_id", id).order("created_at", { ascending: true }),
    supabase.from("site_work_items").select("id, name, unit").eq("site_id", report.site_id).order("created_at")
  ]);

  const site = isSiteRow(siteData) ? siteData : null;
  const revisions = rows(revData, isRevisionRow);
  const photos = rows(photoData, isPhotoRow);
  const workNames = (workData ?? []) as WorkName[];

  // Signed under the viewer's own session, so storage RLS applies. A file the
  // phone has not uploaded yet has no object, so it gets no URL.
  const signed = await Promise.all(
    photos.map(async (p) => {
      const { data, error } = await supabase.storage.from("report-photos").createSignedUrl(p.storage_path, PHOTO_URL_SECONDS);
      return { ...p, url: error ? null : (data?.signedUrl ?? null) };
    })
  );

  const error = messageFor(query.error);
  const showReview = canMarkReviewed({
    canReview: canReview === true,
    status: report.status,
    authorId: report.author_id,
    viewerId: user.id
  });

  // A draft never reaches this page.
  const tag = reportTag(report.status);

  return (
    <main className="mx-auto grid max-w-4xl gap-6 px-4 py-8 sm:py-10">
      <div>
        <Link href={`/reports?org=${org}`} className="app-back">← {t("rp.title")}</Link>
        <PageHead eyebrow={eyebrowFor(report.report_date, lang)} title={site?.name ?? t("common.site")} />
        <p className="at-meta">
          <StatusTag tone={tag.tone}>{tag.word}</StatusTag>
          {report.serious_blocker && <StatusTag tone="attention">Serious blocker</StatusTag>}
          {report.safety_incident && <StatusTag tone="attention">Safety incident</StatusTag>}
          <span>{t("rp.workers", { n: report.headcount ?? "–" })}</span>
          {report.author_id === user.id && <span className="ax-empty">{t("rp.filedByYou")}</span>}
        </p>
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {query.saved === "1" && !error && <Notice kind="info">{t("form.saved")}</Notice>}

      <Card title={t("rp.report")} id="rp-report">
        <Block title={t("rp.workDone")} text={report.work_done} />
        {workError ? <Notice kind="error">{t("work.loadFailed")}</Notice> : <Quantities lang={lang} items={workNames} value={report.work_quantities} />}
        <Block title={t("rp.blockers")} text={report.blockers} />
        <Block title={t("rp.nextPlan")} text={report.next_day_plan} />
      </Card>

      {report.reviewed_at && (
        <Card title={report.status === "rejected" ? t("rp.status.rejected") : t("rp.review")} id="rp-reviewed">
          <p className="ax-empty">{stamp(report.reviewed_at, lang)}</p>
          <p className="mt-2 whitespace-pre-wrap">{report.review_note ?? t("att.noNote")}</p>
          {report.status === "rejected" && report.author_id === user.id && (
            <div className="mt-3"><Notice kind="info">{t("rp.fixOnPhone")}</Notice></div>
          )}
        </Card>
      )}

      {showReview && (
        <Card title={t("rp.review")} id="rp-review">
          <form action={reviewReport} className="space-y-3">
            <input type="hidden" name="report_id" value={report.id} />
            <input type="hidden" name="org_id" value={org} />
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("rp.reviewNote")}</span>
              <textarea name="note" maxLength={MAX_REVIEW_NOTE} rows={3} className={inputClass} />
            </label>
            <Button type="submit">{t("rp.markReviewed")}</Button>
          </form>

          <form action={sendBackReport} className="mt-6 space-y-3 border-t border-neutral-200 pt-6">
            <input type="hidden" name="report_id" value={report.id} />
            <input type="hidden" name="org_id" value={org} />
            <label className="au-field-row">
              <span className="ax-eyebrow">{t("rp.sendBackReason")}</span>
              <textarea name="reason" required maxLength={MAX_SEND_BACK_REASON} rows={3} className={inputClass} />
            </label>
            <p className="ax-empty">{t("rp.sendBackHint")}</p>
            <Button type="submit" variant="secondary">{t("rp.sendBack")}</Button>
          </form>
        </Card>
      )}

      <Card title={t("rp.photos")} id="rp-photos">
        {signed.length === 0 ? (
          <p className="ax-empty">{t("rp.noPhotos")}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {signed.map((p) => (
              <li key={p.id}>
                {p.url ? (
                  /* The size is not stored, so each photo keeps a 4:3 box: nothing moves when it arrives. */
                  <img
                    src={p.url}
                    alt={p.caption ?? t("rp.photoAlt")}
                    width={400}
                    height={300}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[4/3] h-auto w-full border border-neutral-200 bg-[var(--hover)] object-contain"
                  />
                ) : (
                  <div className="border border-dashed border-neutral-300 p-6 ax-empty">{t("rp.uploading")}</div>
                )}
                {p.caption && <p className="mt-1 ax-empty">{p.caption}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={t("rp.history")} id="rp-history">
        {revisions.length === 0 ? (
          <p className="ax-empty">{t("rp.noHistory")}</p>
        ) : (
          <ol className="at-list">
            {revisions.map((r) => (
              <li key={r.id}>
                <p className="font-semibold">{t("rp.edit", { n: r.revision_no, when: stamp(r.edited_at, lang) })}</p>
                {r.sent_back_reason && (
                  <p className="mt-1 ax-empty">
                    {r.sent_back_at
                      ? t("rp.answersOf", { when: stamp(r.sent_back_at, lang), reason: r.sent_back_reason })
                      : t("rp.answers", { reason: r.sent_back_reason })}
                  </p>
                )}
                <p className="mt-1 ax-empty">{t("att.reasonLine", { reason: r.reason })}</p>
                <p className="mt-3 ax-eyebrow">{t("rp.beforeEdit")}</p>
                <p className="mt-1">{t("rp.workers", { n: r.headcount ?? "–" })}{r.serious_blocker && ` · ${t("rp.seriousLower")}`}{r.safety_incident && ` · ${t("rp.safetyLower")}`}</p>
                <Block title={t("rp.workDone")} text={r.work_done} />
                <Quantities lang={lang} items={workNames} value={r.work_quantities} />
                <Block title={t("rp.blockers")} text={r.blockers} />
                <Block title={t("rp.nextPlan")} text={r.next_day_plan} />
              </li>
            ))}
          </ol>
        )}
      </Card>
    </main>
  );
}

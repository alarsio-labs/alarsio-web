// Saves and reads a user's daily reports through the outbox. Owner: Daily
// Reporting (Anuradha). Issue #81, ADR-036. The outbox is the only place a report
// lives on the phone (D1): a draft and a submit are both saves of one record per
// author, site and day, and the screen reads it back from there. Nothing is sent
// from here; the sync engine does that. Where the outbox holds no record, findReport shows
// the server's copy from the mirror (#267, ADR-057).

import type { DeviceDb } from '../db/device-db';
import type { OutboxStatus } from '../sync/entities';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import {
  buildPayload,
  buildReport,
  parsePayload,
  ReportError,
  type Report,
  type ReportFields,
  type ReportSite,
  type ReportStatus,
  type ReportServerView,
  sentBackNote,
} from './report';
import { readReportStatus, readReportStatuses, type ReportStatus as MirrorReportStatus } from '../sync/pull';

export interface StoredReport {
  recordId: string;
  report: Report;
  status: OutboxStatus;
  reason: string | null;
  /** When the outbox last changed this record, e.g. when the server accepted it. */
  updatedAt: string;
  /** The server's status from the last pull (ADR-051), or null when the phone holds none. */
  server: ReportServerView | null;
}

// listRecords reads newest first and stops at a limit. One report per site and day
// means 400 rows is more than a year of one site, so the day asked for is found.
const SITE_LIMIT = 400;
const UNFINISHED_SCAN = 400;
const UNFINISHED_SHOWN = 10;

/** The phone's reports, and the server's statuses it read alongside them for the same user. */
async function loadReports(
  db: DeviceDb,
  userId: string,
  siteId?: string,
): Promise<{ reports: StoredReport[]; mirror: MirrorReportStatus[] }> {
  // Without a user there is nothing: never another user's reports (ADR-020).
  if (!userId) return { reports: [], mirror: [] };
  const records = await listRecords(db, userId, 'daily_reports', {
    siteId: siteId?.toLowerCase(),
    limit: siteId ? SITE_LIMIT : UNFINISHED_SCAN,
  });
  // One read of the mirror for all of them (#137): site and day name a report.
  const mirror = await readReportStatuses(db, userId);
  const server = new Map<string, ReportServerView>();
  for (const s of mirror) {
    server.set(`${s.siteId}|${s.reportDate}`, { status: s.status, reviewNote: s.reviewNote, reviewedAt: s.reviewedAt });
  }
  const reports: StoredReport[] = [];
  for (const r of records) {
    const report = parsePayload(r.payload);
    if (report) {
      reports.push({
        recordId: r.recordId,
        report,
        status: r.status,
        reason: r.reason,
        updatedAt: r.updatedAt,
        server: server.get(`${report.siteId}|${report.reportDate}`) ?? null,
      });
    }
  }
  return { reports, mirror };
}

async function readReports(db: DeviceDb, userId: string, siteId?: string): Promise<StoredReport[]> {
  return (await loadReports(db, userId, siteId)).reports;
}

/**
 * The report the server holds, from the mirror (#267, ADR-057), shown as saved on the server.
 * Null while its content is not known: the server needs a headcount and work done to submit,
 * so a row without them was pulled before the content columns existed.
 */
function fromMirror(s: MirrorReportStatus): StoredReport | null {
  if (s.headcount === null || s.workDone === null) return null;
  return {
    recordId: s.id,
    report: {
      // Not mirrored and not needed: a save builds the report from the site, not from this one.
      orgId: '',
      siteId: s.siteId,
      reportDate: s.reportDate,
      status: 'submitted',
      headcount: s.headcount,
      workDone: s.workDone,
      blockers: s.blockers,
      seriousBlocker: s.seriousBlocker,
      safetyIncident: s.safetyIncident,
      nextDayPlan: s.nextDayPlan,
      work: s.work,
      editReason: null,
    },
    status: s.status === 'reviewed' ? 'conflict' : 'synced',
    reason: s.status === 'reviewed' ? 'reviewed' : null,
    // Older than any review, so a send-back (`rejected`) still shows.
    updatedAt: '1970-01-01T00:00:00.000Z',
    server: { status: s.status, reviewNote: s.reviewNote, reviewedAt: s.reviewedAt },
  };
}

/**
 * This user's report for one site and day: the phone's own record if it holds one, else the
 * server's copy from the mirror (ADR-057 C3).
 */
export async function findReport(
  db: DeviceDb,
  userId: string,
  siteId: string,
  reportDate: string,
): Promise<StoredReport | null> {
  const reports = await readReports(db, userId, siteId);
  const own = reports.find((r) => r.report.reportDate === reportDate);
  if (own || !userId) return own ?? null;
  const mirrored = await readReportStatus(db, userId, siteId, reportDate);
  return mirrored ? fromMirror(mirrored) : null;
}

/** This user's reports for one site, newest saved first. */
export async function listSiteReports(db: DeviceDb, userId: string, siteId: string): Promise<StoredReport[]> {
  return readReports(db, userId, siteId);
}

/** A manager reviewed it: final, so there is nothing left for the supervisor to do (ADR-013 R5). */
function isReviewed(r: StoredReport): boolean {
  return r.status === 'conflict' && r.reason === 'reviewed';
}

/**
 * This user's reports from before `today` that still need them: drafts never
 * submitted, and reports the server refused or kept its own version of, except
 * a reviewed one. Newest day first, at most ten (D2).
 */
export async function listUnfinished(db: DeviceDb, userId: string, today: string): Promise<StoredReport[]> {
  return pickUnfinished(await readReports(db, userId), today);
}

function pickUnfinished(reports: StoredReport[], today: string): StoredReport[] {
  return reports
    .filter(
      (r) =>
        r.report.reportDate < today &&
        !isReviewed(r) &&
        (r.report.status === 'draft' || r.status === 'conflict' || r.status === 'rejected' || sentBackNote(r) !== undefined),
    )
    .sort((a, b) => (a.report.reportDate < b.report.reportDate ? 1 : a.report.reportDate > b.report.reportDate ? -1 : 0))
    .slice(0, UNFINISHED_SHOWN);
}

/**
 * What the Today screen needs, read once for every site: each site's report for `today`
 * (as `findReport` gives it) and the unfinished earlier ones (as `listUnfinished` gives them).
 */
export async function readTodayReports(
  db: DeviceDb,
  userId: string,
  today: string,
  siteIds: string[],
): Promise<{ bySite: Map<string, StoredReport | null>; unfinished: StoredReport[] }> {
  const { reports, mirror } = await loadReports(db, userId);
  const bySite = new Map<string, StoredReport | null>();
  for (const id of siteIds) {
    const site = id.toLowerCase();
    const own = reports.find((r) => r.report.siteId.toLowerCase() === site && r.report.reportDate === today);
    const mirrored = own ? undefined : mirror.find((s) => s.siteId === site && s.reportDate === today);
    bySite.set(id, own ?? (mirrored ? fromMirror(mirrored) : null));
  }
  return { bySite, unfinished: pickUnfinished(reports, today) };
}

/**
 * Saves a draft or a submit of this user's report for the site and day, under the
 * record id the phone already holds for it, or a new one. Anything the rules
 * refuse throws a ReportError and writes nothing. Returns the record id.
 */
export async function saveReport(
  db: DeviceDb,
  userId: string,
  site: ReportSite,
  reportDate: string,
  fields: ReportFields,
  status: ReportStatus,
  { reason }: { reason?: string },
  now: Date = new Date(),
): Promise<string> {
  if (!userId) throw new ReportError('not_found');
  const existing = await findReport(db, userId, site.id, reportDate);
  // A reviewed report is final (ADR-013 R5): resending would only be refused again.
  if (existing && isReviewed(existing)) throw new ReportError('reviewed');

  const report = buildReport(site, reportDate, fields, status, { previous: existing?.report ?? null, reason });
  const recordId = existing?.recordId ?? newRecordId();
  await enqueue(db, { entity: 'daily_reports', recordId, authorId: userId, payload: buildPayload(report) }, now);
  return recordId;
}

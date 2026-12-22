// A daily report as the phone builds it, checks it and sends it. Owner: Daily
// Reporting (Anuradha). Issue #81, ADR-036. The database is the boundary
// (ADR-013): these checks repeat its limits only so the supervisor hears what is
// wrong before anything is saved. The payload is exactly what sync_daily_reports
// reads (ADR-022 H2), one JSON type per field.

import i18n from '../i18n';
import type { OutboxStatus } from '../sync/entities';
import { reasonText } from '../sync/status-text';
import { isQuantities, type Quantities } from './quantities';

const t = i18n.t.bind(i18n);

/** ADR-013 R4, and the table's CHECKs. Text is counted as char_length counts it. */
export const REPORT_LIMITS = {
  headcount: 1000,
  workDone: 4000,
  blockers: 2000,
  nextDayPlan: 2000,
  reason: 500,
} as const;

export type ReportStatus = 'draft' | 'submitted';

/** What the form holds: text as typed, flags as switched. */
export interface ReportFields {
  headcount: string;
  workDone: string;
  blockers: string;
  seriousBlocker: boolean;
  safetyIncident: boolean;
  nextDayPlan: string;
  /** Quantity done per work item id, as typed. */
  work: Record<string, string>;
}

export interface Report {
  orgId: string;
  siteId: string;
  /** The IST day, YYYY-MM-DD. */
  reportDate: string;
  status: ReportStatus;
  headcount: number | null;
  workDone: string | null;
  blockers: string | null;
  seriousBlocker: boolean;
  safetyIncident: boolean;
  nextDayPlan: string | null;
  /** Only the items a quantity was entered for. */
  work: Quantities;
  /** Write-only on the server: used for the revision, never stored (ADR-013 R6). */
  editReason: string | null;
}

export interface ReportSite {
  id: string;
  /** Null on a phone whose mirror predates device migration 5 (#79). */
  orgId: string | null;
}

export type ReportErrorCode =
  | 'headcount_invalid'
  | 'headcount_required'
  | 'work_done_required'
  | 'work_done_too_long'
  | 'blockers_too_long'
  | 'plan_too_long'
  | 'blocker_text_required'
  | 'quantity_invalid'
  | 'reason_required'
  | 'reason_too_long'
  | 'already_submitted'
  | 'different_report'
  | 'no_org'
  | 'bad_date'
  | 'reviewed'
  | 'not_found';

export class ReportError extends Error {
  constructor(readonly code: ReportErrorCode) {
    super(code);
    this.name = 'ReportError';
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WHOLE = /^\d{1,4}$/;
// Also "12." and ".5", which a decimal keyboard leaves half typed.
const QUANTITY = /^(\d{1,9}(\.\d{0,3})?|\.\d{1,3})$/;

/** Characters as Postgres char_length counts them (code points), not UTF-16 units. */
export function charCount(text: string): number {
  return [...text].length;
}

function isCalendarDay(text: string): boolean {
  if (!DAY.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

function kept(text: string, limit: number, tooLong: ReportErrorCode): string | null {
  const t = text.trim();
  if (t === '') return null;
  if (charCount(t) > limit) throw new ReportError(tooLong);
  return t;
}

function headcountOf(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  if (!WHOLE.test(t)) throw new ReportError('headcount_invalid');
  const n = Number(t);
  if (n > REPORT_LIMITS.headcount) throw new ReportError('headcount_invalid');
  return n;
}

/** For the autosave: a quantity that cannot be read is left out, so it does not cost the rest of the draft. */
export const savableQuantities = (typed: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(typed).filter(([, text]) => text.trim() === '' || QUANTITY.test(text.trim())));

/**
 * The saved quantities with what was typed laid over them, so an item the form no longer shows
 * (closed since) keeps its value. Clearing a saved one sends 0: the server only adds or replaces.
 */
function quantitiesOf(typed: Record<string, string>, saved: Quantities): Quantities {
  const work = { ...saved };
  for (const [id, text] of Object.entries(typed)) {
    const t = text.trim();
    if (t === '') {
      if (id in work) work[id] = 0;
    } else if (QUANTITY.test(t)) work[id] = Number(t);
    else throw new ReportError('quantity_invalid');
  }
  return work;
}

/**
 * Once a report was submitted on this phone, every change needs a reason: the
 * phone cannot tell whether the server already holds the submitted version, and
 * an insert ignores edit_reason (D4).
 */
export function needsReason(previous: Report | null): boolean {
  return previous?.status === 'submitted';
}

/**
 * Builds the report to save from the form, refusing what the database would
 * refuse. `previous` is this user's saved version of the same report, if any.
 * A submitted report may be sent again unchanged with a reason: the phone cannot
 * know a manager sent it back until it pushes, and a reason alone answers a
 * send-back (ADR-042 D4, D7). On a report the server holds as submitted, the same
 * content is a replay and changes nothing.
 */
export function buildReport(
  site: ReportSite,
  reportDate: string,
  fields: ReportFields,
  status: ReportStatus,
  { previous, reason }: { previous: Report | null; reason?: string },
): Report {
  if (site.orgId === null) throw new ReportError('no_org');
  if (!isCalendarDay(reportDate)) throw new ReportError('bad_date');
  if (previous && (previous.siteId !== site.id || previous.reportDate !== reportDate)) {
    throw new ReportError('different_report');
  }
  if (previous?.status === 'submitted' && status === 'draft') throw new ReportError('already_submitted');

  const headcount = headcountOf(fields.headcount);
  const workDone = kept(fields.workDone, REPORT_LIMITS.workDone, 'work_done_too_long');
  const blockers = kept(fields.blockers, REPORT_LIMITS.blockers, 'blockers_too_long');
  const nextDayPlan = kept(fields.nextDayPlan, REPORT_LIMITS.nextDayPlan, 'plan_too_long');

  // daily_reports_serious_blocker_explained has no status condition: drafts too.
  if (fields.seriousBlocker && blockers === null) throw new ReportError('blocker_text_required');
  if (status === 'submitted') {
    if (headcount === null) throw new ReportError('headcount_required');
    if (workDone === null) throw new ReportError('work_done_required');
  }

  const report: Report = {
    orgId: site.orgId.toLowerCase(),
    siteId: site.id.toLowerCase(),
    reportDate,
    status,
    headcount,
    workDone,
    blockers,
    seriousBlocker: fields.seriousBlocker,
    safetyIncident: fields.safetyIncident,
    nextDayPlan,
    work: quantitiesOf(fields.work, previous?.work ?? {}),
    editReason: null,
  };

  if (needsReason(previous)) {
    const why = (reason ?? '').trim();
    if (why === '') throw new ReportError('reason_required');
    if (charCount(why) > REPORT_LIMITS.reason) throw new ReportError('reason_too_long');
    report.editReason = why;
  }
  return report;
}

/** The payload sync_daily_reports reads. Every key is always there, null where empty. */
export function buildPayload(r: Report): Record<string, unknown> {
  return {
    org_id: r.orgId,
    site_id: r.siteId,
    report_date: r.reportDate,
    status: r.status,
    headcount: r.headcount,
    work_done: r.workDone,
    blockers: r.blockers,
    serious_blocker: r.seriousBlocker,
    safety_incident: r.safetyIncident,
    next_day_plan: r.nextDayPlan,
    work_quantities: Object.keys(r.work).length > 0 ? r.work : null,
    edit_reason: r.editReason,
  };
}

const isText = (v: unknown): v is string => typeof v === 'string';
const isTextOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string';

/** A saved payload read back, or null if it is not a report this phone wrote. */
export function parsePayload(p: unknown): Report | null {
  if (typeof p !== 'object' || p === null || Array.isArray(p)) return null;
  const v = p as Record<string, unknown>;
  if (
    !isText(v.org_id) ||
    !isText(v.site_id) ||
    !isText(v.report_date) ||
    !isCalendarDay(v.report_date) ||
    (v.status !== 'draft' && v.status !== 'submitted') ||
    !(v.headcount === null || (typeof v.headcount === 'number' && Number.isInteger(v.headcount))) ||
    !isTextOrNull(v.work_done) ||
    !isTextOrNull(v.blockers) ||
    typeof v.serious_blocker !== 'boolean' ||
    typeof v.safety_incident !== 'boolean' ||
    !isTextOrNull(v.next_day_plan) ||
    !isTextOrNull(v.edit_reason) ||
    // Missing on a report saved before work quantities.
    !(v.work_quantities === undefined || v.work_quantities === null || isQuantities(v.work_quantities))
  ) {
    return null;
  }
  return {
    orgId: v.org_id,
    siteId: v.site_id,
    reportDate: v.report_date,
    status: v.status,
    headcount: v.headcount,
    workDone: v.work_done,
    blockers: v.blockers,
    seriousBlocker: v.serious_blocker,
    safetyIncident: v.safety_incident,
    nextDayPlan: v.next_day_plan,
    work: v.work_quantities ?? {},
    editReason: v.edit_reason,
  };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const;

/** "2026-10-19" as "19 Oct". */
export function dayLabel(day: string): string {
  const month = MONTHS[Number(day.slice(5, 7)) - 1];
  return `${Number(day.slice(8, 10))} ${month ? t(`dailyReport.month.${month}`) : ''}`;
}

/** The day to report on: the one asked for if it is a real day up to today, else today (D2). */
export function reportDay(asked: string | undefined, today: string): string {
  return asked !== undefined && isCalendarDay(asked) && asked <= today ? asked : today;
}

/** The form's text for a saved report, or an empty form. */
export function fieldsOf(r: Report | null): ReportFields {
  return {
    headcount: r?.headcount === null || r === null ? '' : String(r.headcount),
    workDone: r?.workDone ?? '',
    blockers: r?.blockers ?? '',
    seriousBlocker: r?.seriousBlocker ?? false,
    safetyIncident: r?.safetyIncident ?? false,
    nextDayPlan: r?.nextDayPlan ?? '',
    work: Object.fromEntries(Object.entries(r?.work ?? {}).map(([id, q]) => [id, String(q)])),
  };
}

/** The day's attendance on this phone, as Attendance's readHeadcount answers it (#109). */
export interface DayAttendance {
  onSite: number;
  halfDay: number;
}

/**
 * The form a report opens with. A saved report keeps its own values; a new one
 * starts with the headcount from the day's attendance when the phone holds any,
 * and empty otherwise, to be typed (ADR-038 D4).
 */
export function openingFields(saved: Report | null, attendance: DayAttendance | null): ReportFields {
  const fields = fieldsOf(saved);
  if (saved === null && attendance !== null) fields.headcount = String(attendance.onSite);
  return fields;
}

/** Where the pre-filled number came from, said under the field (ADR-038 D5). */
export function headcountHint(a: DayAttendance): string {
  return a.halfDay > 0
    ? t('dailyReport.headcountHintHalf', { onSite: a.onSite, half: a.halfDay })
    : t('dailyReport.headcountHint', { onSite: a.onSite });
}

/** A serious blocker or a safety incident flags the report to managers (ADR-013 R3). */
export function isFlagged(f: Pick<ReportFields, 'seriousBlocker' | 'safetyIncident'>): boolean {
  return f.seriousBlocker || f.safetyIncident;
}

export type ReportTone = 'wait' | 'ok' | 'attention';

// The handler's codes (ADR-022 H5) and sync_push's mapping, said for a report.
const REPORT_REASONS = {
  reviewed: 'dailyReport.reason.reviewed',
  sent_back: 'dailyReport.reason.sent_back',
  duplicate: 'dailyReport.reason.duplicate',
  different_report: 'dailyReport.reason.different_report',
  invalid_input: 'dailyReport.reason.invalid_input',
  invalid_state: 'dailyReport.reason.invalid_state',
  permission_denied: 'dailyReport.reason.permission_denied',
} as const;

const isReportReason = (reason: string): reason is keyof typeof REPORT_REASONS => reason in REPORT_REASONS;

/** The reason in words, falling back to the shared sync wording for a code the report does not know. */
const reasonFor = (reason: string | null): string =>
  reason !== null && isReportReason(reason) ? t(REPORT_REASONS[reason]) : reasonText(reason);

/** The server's status of a report, as the phone's mirror holds it (ADR-051). */
export interface ReportServerView {
  status: 'submitted' | 'reviewed' | 'rejected';
  reviewNote: string | null;
  reviewedAt: string | null;
}

/**
 * Whether a manager sent this report back and the phone has not answered yet (#137):
 * undefined when not, else the manager's note (null if the mirror holds none).
 * Sent back means the server's copy is `rejected` and either the last push was answered
 * `sent_back`, or the phone's copy was sent before the review (once the supervisor
 * resubmits, the phone's send is newer than the review and the old note is not shown).
 */
export function sentBackNote(stored: {
  report: { status: ReportStatus };
  status: OutboxStatus;
  reason: string | null;
  updatedAt: string;
  server: ReportServerView | null;
}): string | null | undefined {
  const server = stored.server;
  if (!server || server.status !== 'rejected' || stored.report.status !== 'submitted') return undefined;
  if (stored.status === 'conflict' && stored.reason === 'sent_back') return server.reviewNote;
  if (stored.status !== 'synced' || server.reviewedAt === null) return undefined;
  const reviewed = Date.parse(server.reviewedAt.replace(/(\.\d{3})\d+/, '$1'));
  const sent = Date.parse(stored.updatedAt);
  return Number.isFinite(reviewed) && Number.isFinite(sent) && reviewed > sent ? server.reviewNote : undefined;
}

/** The words for a send-back: the manager's own note when there is one (#137). */
export function sentBackText(note: string | null): string {
  return note ? t('dailyReport.status.sentBack', { note }) : t('dailyReport.reason.sent_back');
}

/**
 * Where a report stands, in plain words. "Submitted" only for a submitted report
 * the server has accepted (ADR-009): nothing else on this phone may say it. A report a
 * manager sent back (sentBackNote) says so, with the note, instead of "Submitted".
 */
export function reportStatusText(
  status: ReportStatus,
  outbox: OutboxStatus,
  reason: string | null,
  sentBack?: string | null,
): { tone: ReportTone; text: string } {
  switch (outbox) {
    case 'pending':
    case 'syncing':
      return { tone: 'wait', text: t('dailyReport.status.waiting') };
    case 'failed':
      return { tone: 'wait', text: t('dailyReport.status.failed') };
    case 'synced':
      if (status === 'submitted' && sentBack !== undefined) return { tone: 'attention', text: sentBackText(sentBack) };
      return status === 'submitted'
        ? { tone: 'ok', text: t('dailyReport.status.submitted') }
        : { tone: 'ok', text: t('dailyReport.status.draftOnServer') };
    case 'conflict':
    case 'rejected':
      if (reason === 'sent_back' && sentBack) {
        return { tone: 'attention', text: t('dailyReport.status.attention', { reason: sentBackText(sentBack) }) };
      }
      return { tone: 'attention', text: t('dailyReport.status.attention', { reason: reasonFor(reason) }) };
  }
}

/**
 * The one-line status for a site's report on a list or card: "Not started" with none,
 * and a draft still on the phone says so, not only "waiting to send".
 */
export function reportCardStatus(
  stored:
    | {
        report: { status: ReportStatus };
        status: OutboxStatus;
        reason: string | null;
        updatedAt?: string;
        server?: ReportServerView | null;
      }
    | null,
): { tone: ReportTone | null; text: string } {
  if (!stored) return { tone: null, text: t('dailyReport.status.notStarted') };
  const note =
    stored.updatedAt !== undefined && stored.server !== undefined
      ? sentBackNote({ ...stored, updatedAt: stored.updatedAt, server: stored.server })
      : undefined;
  const s = reportStatusText(stored.report.status, stored.status, stored.reason, note);
  if (stored.report.status === 'draft' && s.tone === 'wait') return { tone: 'wait', text: t('dailyReport.status.draftOnPhone') };
  return s;
}

// The limit each too-long or out-of-range code names in its sentence.
const REPORT_MAX: Partial<Record<ReportErrorCode, number>> = {
  headcount_invalid: REPORT_LIMITS.headcount,
  work_done_too_long: REPORT_LIMITS.workDone,
  blockers_too_long: REPORT_LIMITS.blockers,
  plan_too_long: REPORT_LIMITS.nextDayPlan,
  reason_too_long: REPORT_LIMITS.reason,
};

/** One fixed sentence per failure, never the error's own text (it can name files, ADR-029). */
export function reportErrorText(error: unknown): string {
  if (error instanceof ReportError) return t(`dailyReport.error.${error.code}`, { max: REPORT_MAX[error.code] });
  return t('dailyReport.error.generic');
}

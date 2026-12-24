import { EXCEPTION_KINDS, type ExceptionKind } from "../attendance/rows";
import { isSiteRow, REPORT_STATUSES, type ReportStatus, type SiteRow } from "../reports/rows";

// Narrowing for the rows /overview reads from four published views. The
// database is the boundary; these only make the page's types honest, and each
// one names only the columns the page selects.
export type OverviewReportRow = {
  id: string;
  site_id: string;
  report_date: string;
  status: ReportStatus;
  headcount: number | null;
  serious_blocker: boolean;
  safety_incident: boolean;
  flagged: boolean;
  submitted_at: string | null;
};

export type OverviewSiteRow = SiteRow & { approval_status: string };

export type OverviewExceptionRow = { site_id: string; kind: ExceptionKind };

// approved_attendance_days has one row per entry; only the site matters here.
export type ApprovedDayRow = { site_id: string };

export type AlertRow = { site_id: string; material_id: string; alert: "low" | "negative" };

// attendance_month_entries filtered to absent marks: the site and worker are enough.
export type AbsentRow = { site_id: string; worker_id: string };

// worker_roster has one row per assignment, so a worker may repeat; only the name matters.
export type RosterNameRow = { worker_id: string; name: string };

type Rec = Record<string, unknown>;
const rec = (v: unknown): v is Rec => typeof v === "object" && v !== null;
const str = (v: unknown): v is string => typeof v === "string";
const bool = (v: unknown): v is boolean => typeof v === "boolean";

export const isOverviewReportRow = (v: unknown): v is OverviewReportRow =>
  rec(v) && str(v.id) && str(v.site_id) && str(v.report_date) && REPORT_STATUSES.some((k) => k === v.status) &&
  (v.headcount === null || typeof v.headcount === "number") &&
  bool(v.serious_blocker) && bool(v.safety_incident) && bool(v.flagged) &&
  (v.submitted_at === null || str(v.submitted_at));

export const isOverviewSiteRow = (v: unknown): v is OverviewSiteRow => isSiteRow(v) && "approval_status" in v && str(v.approval_status);

export const isOverviewExceptionRow = (v: unknown): v is OverviewExceptionRow =>
  rec(v) && str(v.site_id) && EXCEPTION_KINDS.some((k) => k === v.kind);

// Every row, or null when the data is not a list or any one row fails the guard.
// The page treats null as a failed read (ADR-041 D8): a row it cannot read must
// never be dropped, or a sent-back report reads as "not filed" (#116, ADR-043).
export const strictRows = <T>(data: unknown, guard: (v: unknown) => v is T): T[] | null =>
  Array.isArray(data) && data.every(guard) ? data : null;

export const isApprovedDayRow = (v: unknown): v is ApprovedDayRow => rec(v) && str(v.site_id);

export const isAbsentRow = (v: unknown): v is AbsentRow => rec(v) && str(v.site_id) && str(v.worker_id);

export const isRosterNameRow = (v: unknown): v is RosterNameRow => rec(v) && str(v.worker_id) && str(v.name);

export const isAlertRow =(v: unknown): v is AlertRow =>
  rec(v) && str(v.site_id) && str(v.material_id) && (v.alert === "low" || v.alert === "negative");

// The owner's read-only "Today across sites" (ADR-081). Online only: it reads the same published
// views as the web /overview (ADR-041) as the signed-in user, and keeps nothing on the phone.

import type { AlarsioClient } from '../lib/supabase';

export type ReportState = 'not_filed' | 'waiting' | 'sent_back' | 'reviewed';

export interface TodayRow {
  siteId: string;
  siteName: string;
  report: ReportState;
  flagged: boolean;
  /** Attendance items to look at today: geofence flags, open visits, days waiting or sent back, corrections. */
  attention: number;
  /** Overtime hours marked today, approved or not (#409). Hours only, never amounts. */
  overtimeHours: number;
  /** Open work that has started (#437). A site with some, and no report, owes today's DPR. */
  work: WorkItem[];
}

export interface WorkItem {
  id: string;
  name: string;
  percent: number;
  behind: boolean;
}

const WORK_LIMIT = 1000;
const OVERTIME_LIMIT = 1000;
const EXCEPTION_PAGE = 1000;
const EXCEPTION_LIMIT = 10_000;

// Rounded down, in whole thousandths like the web's percentDone, so 29 of 100 is not 28%.
const percentDone = (done: number, target: number) => Math.floor((Math.round(done * 1000) * 100) / Math.round(target * 1000));

const REPORT_STATE: Record<string, ReportState> = { submitted: 'waiting', rejected: 'sent_back', reviewed: 'reviewed' };

const text = (v: unknown): v is string => typeof v === 'string';
const rec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** The Asia/Kolkata calendar day, whatever zone the phone is set to. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

/** Every row must read; one that does not is a failed read, never a site that "did not file". */
function strict<T>(data: unknown, pick: (r: Record<string, unknown>) => T | null): T[] {
  if (!Array.isArray(data)) throw new Error('unreadable');
  return data.map((r) => {
    const row = rec(r) ? pick(r) : null;
    if (row === null) throw new Error('unreadable');
    return row;
  });
}

/**
 * The site of every attendance item of the day, to count in memory. The server returns at most its
 * row limit per request, so this reads pages until it has the exact total; a short list would count low.
 */
async function exceptionSites(supabase: AlarsioClient, orgs: string[], day: string): Promise<string[]> {
  const sites: string[] = [];
  for (;;) {
    const res = await supabase
      .from('site_exceptions')
      .select('site_id', { count: 'exact' })
      .in('org_id', orgs)
      .eq('exception_date', day)
      .order('site_id')
      .order('source_id')
      .order('kind')
      .range(sites.length, sites.length + EXCEPTION_PAGE - 1);
    if (res.error) throw new Error(res.error.message);
    const page = strict(res.data, (r) => (text(r.site_id) ? r.site_id : null));
    if (typeof res.count !== 'number') throw new Error('unreadable');
    if (res.count > EXCEPTION_LIMIT) throw new Error('too many attendance items');
    sites.push(...page);
    if (sites.length >= res.count) return sites;
    if (page.length === 0) throw new Error('unreadable');
  }
}

/** Lower first: flagged, then not filed, then anything to look at, then the rest. */
function rank(r: TodayRow): number {
  if (r.flagged) return 0;
  if (r.report === 'not_filed') return 1;
  return r.report !== 'reviewed' || r.attention > 0 ? 2 : 3;
}

/** The rows for today, or null when the user is neither owner nor project manager. RLS limits a project manager to their sites. Throws when any read fails. */
export async function fetchOwnerToday(supabase: AlarsioClient, userId: string, now: Date = new Date()): Promise<TodayRow[] | null> {
  const owned = await supabase.from('memberships').select('org_id').eq('user_id', userId).in('role', ['owner', 'project_manager']);
  if (owned.error) throw new Error(owned.error.message);
  const orgs = strict(owned.data, (r) => (text(r.org_id) ? r.org_id : null));
  if (orgs.length === 0) return null;

  const day = istToday(now);
  const [sites, reports, work, overtime, exceptions] = await Promise.all([
    supabase.from('site_details').select('id, name, status, approval_status').in('org_id', orgs).order('name').order('id').limit(200),
    supabase.from('daily_report_status').select('site_id, status, flagged').in('org_id', orgs).eq('report_date', day).limit(500),
    supabase
      .from('site_work_progress')
      .select('id, site_id, name, target_quantity, done_quantity, behind')
      .in('org_id', orgs)
      .eq('closed', false)
      .lte('start_date', day)
      .order('site_id')
      .order('name')
      .order('id')
      .limit(WORK_LIMIT),
    supabase
      .from('attendance_month_entries')
      .select('site_id, overtime_hours')
      .in('org_id', orgs)
      .eq('work_date', day)
      .gt('overtime_hours', 0)
      .order('site_id')
      .order('entry_id')
      .limit(OVERTIME_LIMIT),
    exceptionSites(supabase, orgs, day),
  ]);
  for (const res of [sites, reports, work, overtime]) if (res.error) throw new Error(res.error.message);

  const reportBySite = new Map(
    strict(reports.data, (r) => {
      const state = text(r.status) ? REPORT_STATE[r.status] : undefined;
      return text(r.site_id) && state && typeof r.flagged === 'boolean' ? { id: r.site_id, state, flagged: r.flagged } : null;
    }).map((r) => [r.id, r]),
  );
  const items = strict(work.data, (r) =>
    text(r.id) && text(r.site_id) && text(r.name) && typeof r.target_quantity === 'number' && typeof r.done_quantity === 'number' && typeof r.behind === 'boolean'
      ? { siteId: r.site_id, item: { id: r.id, name: r.name, percent: percentDone(r.done_quantity, r.target_quantity), behind: r.behind } }
      : null,
  );
  // A cut-off list could leave a site out of "DPR not filled", so it is a failed read.
  if (items.length === WORK_LIMIT) throw new Error('too many work items');
  const extra = strict(overtime.data, (r) =>
    text(r.site_id) && typeof r.overtime_hours === 'number' ? { siteId: r.site_id, hours: r.overtime_hours } : null,
  );
  // A cut-off list would add up short.
  if (extra.length === OVERTIME_LIMIT) throw new Error('too many overtime entries');
  // Summed in hundredths, so 0.1 + 0.2 stays 0.3.
  const overtimeBySite = new Map<string, number>();
  for (const e of extra) overtimeBySite.set(e.siteId, (overtimeBySite.get(e.siteId) ?? 0) + Math.round(e.hours * 100));
  // Only an approved, active site can take a record, so only it can be "not filed".
  const open = strict(sites.data, (r) =>
    text(r.id) && text(r.name) && text(r.status) && text(r.approval_status)
      ? { id: r.id, name: r.name, active: r.status === 'active' && r.approval_status === 'approved' }
      : null,
  ).filter((s) => s.active);

  const attention = new Map<string, number>();
  for (const siteId of exceptions) attention.set(siteId, (attention.get(siteId) ?? 0) + 1);

  return open
    .map((s): TodayRow => {
      const rep = reportBySite.get(s.id);
      return { siteId: s.id, siteName: s.name, report: rep?.state ?? 'not_filed', flagged: rep?.flagged ?? false, attention: attention.get(s.id) ?? 0, overtimeHours: (overtimeBySite.get(s.id) ?? 0) / 100, work: items.filter((i) => i.siteId === s.id).map((i) => i.item) };
    })
    .sort((a, b) => rank(a) - rank(b) || a.siteName.localeCompare(b.siteName) || a.siteId.localeCompare(b.siteId));
}

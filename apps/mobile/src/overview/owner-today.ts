// The owner's read-only "Today across sites" (ADR-081). Online only: it reads the same published
// views as the web /overview (ADR-041) as the signed-in user, and keeps nothing on the phone.

import type { SupabaseClient } from '@supabase/supabase-js';

export type ReportState = 'not_filed' | 'waiting' | 'sent_back' | 'reviewed';

export interface TodayRow {
  siteId: string;
  siteName: string;
  report: ReportState;
  flagged: boolean;
  /** Attendance items to look at today: geofence flags, open visits, days waiting or sent back, corrections. */
  attention: number;
}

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

/** Lower first: flagged, then not filed, then anything to look at, then the rest. */
function rank(r: TodayRow): number {
  if (r.flagged) return 0;
  if (r.report === 'not_filed') return 1;
  return r.report !== 'reviewed' || r.attention > 0 ? 2 : 3;
}

/** The rows for today, or null when the user is neither owner nor project manager. RLS limits a project manager to their sites. Throws when any read fails. */
export async function fetchOwnerToday(supabase: SupabaseClient, userId: string, now: Date = new Date()): Promise<TodayRow[] | null> {
  const owned = await supabase.from('memberships').select('org_id').eq('user_id', userId).in('role', ['owner', 'project_manager']);
  if (owned.error) throw new Error(owned.error.message);
  const orgs = strict(owned.data, (r) => (text(r.org_id) ? r.org_id : null));
  if (orgs.length === 0) return null;

  const day = istToday(now);
  const [sites, reports, exceptions] = await Promise.all([
    supabase.from('site_directory').select('id, name, status').in('org_id', orgs).order('name').order('id').limit(200),
    supabase.from('daily_report_status').select('site_id, status, flagged').in('org_id', orgs).eq('report_date', day).limit(500),
    supabase.from('site_exceptions').select('site_id').in('org_id', orgs).eq('exception_date', day).limit(2000),
  ]);
  for (const res of [sites, reports, exceptions]) if (res.error) throw new Error(res.error.message);

  const reportBySite = new Map(
    strict(reports.data, (r) => {
      const state = text(r.status) ? REPORT_STATE[r.status] : undefined;
      return text(r.site_id) && state && typeof r.flagged === 'boolean' ? { id: r.site_id, state, flagged: r.flagged } : null;
    }).map((r) => [r.id, r]),
  );
  const attention = new Map<string, number>();
  for (const id of strict(exceptions.data, (r) => (text(r.site_id) ? r.site_id : null))) attention.set(id, (attention.get(id) ?? 0) + 1);

  return strict(sites.data, (r) =>
    text(r.id) && text(r.name) && text(r.status) ? { id: r.id, name: r.name, status: r.status } : null,
  )
    .filter((s) => s.status === 'active')
    .map((s): TodayRow => {
      const rep = reportBySite.get(s.id);
      return { siteId: s.id, siteName: s.name, report: rep?.state ?? 'not_filed', flagged: rep?.flagged ?? false, attention: attention.get(s.id) ?? 0 };
    })
    .sort((a, b) => rank(a) - rank(b) || a.siteName.localeCompare(b.siteName) || a.siteId.localeCompare(b.siteId));
}

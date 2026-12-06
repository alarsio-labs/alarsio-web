// What "Today" shows for each site: whether this user checked in, how much of
// the register is marked, and where today's report stands. Owner: Offline Sync
// (Nikhil), for the home screen. Read-only and offline: every figure comes from
// the device database, through the owning modules' own readers, under the
// signed-in user (ADR-020). Nothing is sent from here.
//
// Every read covers all sites at once, so the number of queries does not grow
// with the number of sites (audit M1).

import { SCAN_LIMIT } from '../attendance/register-store';
import { parseEntryPayload } from '../attendance/register';
import { listVisits } from '../attendance/visit-store';
import type { DeviceDb } from '../db/device-db';
import { readTodayReports, type StoredReport } from '../reports/report-store';
import { listRecords } from '../sync/outbox';
import { istDate, readApprovedDay, readRosterOn, readSites, type MirrorSite } from '../sync/pull';

export interface TodaySite {
  site: MirrorSite;
  /** This user has a check-in at this site today (IST). */
  checkedIn: boolean;
  /** Workers with a mark today (on this phone, or approved by the server) out of the roster. */
  register: { marked: number; total: number };
  /** Today's report for this site, or null if none is started. */
  report: StoredReport | null;
}

export interface TodayData {
  sites: TodaySite[];
  /** Earlier days' reports still to finish, only for sites on this phone. */
  unfinished: StoredReport[];
}

const workerKey = (siteId: string, workerId: string) => `${siteId.toLowerCase()}|${workerId.toLowerCase()}`;

export async function readToday(db: DeviceDb, userId: string, today: string): Promise<TodayData> {
  const sites = await readSites(db, userId);
  const [visits, roster, approved, entryRecords, reports] = await Promise.all([
    listVisits(db, userId),
    readRosterOn(db, userId, null, today),
    readApprovedDay(db, userId, null, today),
    listRecords(db, userId, 'attendance_entries', { date: today, limit: SCAN_LIMIT }),
    readTodayReports(db, userId, today, sites.map((s) => s.id)),
  ]);

  const checkedIn = new Set(
    visits.filter((v) => istDate(v.visit.checkIn.at) === today).map((v) => v.visit.siteId.toLowerCase()),
  );
  const marked = new Set(approved.map((a) => workerKey(a.siteId, a.workerId)));
  for (const r of entryRecords) {
    const entry = parseEntryPayload(r.payload);
    if (entry) marked.add(workerKey(entry.key.siteId, entry.workerId));
  }

  const rows: TodaySite[] = sites.map((site) => {
    const workers = roster.filter((w) => w.siteId.toLowerCase() === site.id.toLowerCase());
    return {
      site,
      checkedIn: checkedIn.has(site.id.toLowerCase()),
      register: { marked: workers.filter((w) => marked.has(workerKey(site.id, w.workerId))).length, total: workers.length },
      report: reports.bySite.get(site.id) ?? null,
    };
  });
  const held = new Set(sites.map((s) => s.id));
  return { sites: rows, unfinished: reports.unfinished.filter((r) => held.has(r.report.siteId)) };
}

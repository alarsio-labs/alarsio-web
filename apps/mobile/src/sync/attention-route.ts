// Where a "needs attention" record is opened and fixed. Owner: Offline Sync
// (Nikhil). A refused record is fixed by saving it again from its own capture
// screen (ADR-016), so each row leads to that screen. Pure: the panel does the
// navigating.

import type { AttentionRow } from './outbox';

/** The app route for a row, or null when there is no screen to open (no site, or a report photo). */
export function attentionRoute(row: Pick<AttentionRow, 'entity' | 'siteId' | 'day' | 'cashPhoto'>): string | null {
  const { entity, siteId, day } = row;
  if (!siteId) return null;
  if (row.cashPhoto) return `/cash/${siteId}`;
  switch (entity) {
    case 'site_visits':
      return `/attendance/${siteId}`;
    case 'attendance_days':
    case 'attendance_entries':
    case 'attendance_corrections':
      // The register screen opens on today; it takes no day.
      return `/attendance/register/${siteId}`;
    case 'daily_reports':
      return day ? `/reports/${siteId}?date=${day}` : `/reports/${siteId}`;
    case 'material_transactions':
    case 'material_requests':
    case 'material_request_photos':
    case 'material_request_receipts':
      return `/materials/${siteId}`;
    case 'store_movements':
      return `/store/${siteId}`;
    case 'work_entries':
    case 'work_entry_photos':
      return `/subcontract/${siteId}`;
    case 'vehicle_days':
    case 'fuel_movements':
      return `/vehicles/${siteId}`;
    case 'task_comments':
    case 'task_completions':
    case 'task_photos':
      return `/tasks/${siteId}`;
    case 'worker_advances':
      return `/advances/${siteId}`;
    case 'cash_entries':
      return `/cash/${siteId}`;
    case 'parties':
    case 'party_entries':
    case 'payment_requests':
    case 'money_photos':
      return `/parties/${siteId}`;
    case 'report_photos':
      return null;
  }
}

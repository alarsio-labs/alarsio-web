// The day slip: one site's day as plain text for the phone's share sheet (#183). Owner:
// Attendance (Manish). Everything is read from this phone under the signed-in user, so it
// works with no signal. It says "Submitted" only where the report text does (ADR-009).
// Visits, headcount and report, then material used and received, cash and photo count,
// each read through its own module's reader. Stock left is the phone's estimate, said so.

import { formatRupees } from '../advances/advance';
import { readAmountsHidden } from '../sync/pull';
import { cashBalance } from '../cash/cash';
import { loadSiteCash } from '../cash/cash-store';
import type { DeviceDb } from '../db/device-db';
import i18n from '../i18n';
import type { MaterialKind } from '../materials/kinds';
import { formatMilli } from '../materials/movement';
import { listMovements, loadSiteMaterials } from '../materials/movement-store';
import { listPhotos } from '../reports/photo-store';
import { reportCardStatus } from '../reports/report';
import { findReport } from '../reports/report-store';
import { readHeadcount } from './headcount';
import { dayLabel } from './labels';
import { istDay, istTime } from './visit';
import { listVisits } from './visit-store';

const t = i18n.t.bind(i18n);

/** One line per material that was used or received that day, with the phone's estimate of what is left. */
async function materialLines(db: DeviceDb, userId: string, siteId: string, date: string): Promise<string[]> {
  const { materials } = await loadSiteMaterials(db, userId, siteId);
  const moves = await listMovements(db, userId, materials.map((m) => m.id));
  return materials.flatMap((m) => {
    const day = moves.filter(
      ({ movement, status }) =>
        movement.materialId.toLowerCase() === m.id &&
        movement.occurredOn === date &&
        status !== 'rejected' &&
        status !== 'conflict',
    );
    const total = (kind: MaterialKind) =>
      day.filter(({ movement }) => movement.kind === kind).reduce((sum, { movement }) => sum + movement.quantityMilli, 0);
    const qty = (milli: number) => `${formatMilli(milli)} ${m.unit}`;
    const used = total('usage');
    const received = total('receipt');
    if (used === 0 && received === 0) return [];
    const parts = [
      used > 0 ? t('attendance.slipUsed', { qty: qty(used) }) : null,
      received > 0 ? t('attendance.slipReceived', { qty: qty(received) }) : null,
      t('attendance.slipLeft', { qty: qty(m.estimateMilli) }),
    ].filter((part) => part !== null);
    return [t('attendance.slipMaterial', { name: m.name, parts: parts.join(' · ') })];
  });
}

/** The day's cash line, or nothing when the book has no entry for that day. */
async function cashLine(db: DeviceDb, userId: string, siteId: string, date: string): Promise<string[]> {
  if (await readAmountsHidden(db, userId)) return [];
  const { lines } = await loadSiteCash(db, userId, siteId);
  // cashBalance matches a prefix, so a full date gives that one day.
  const { inPaise, outPaise, advancesPaise } = cashBalance(lines, date);
  const parts = [
    outPaise !== 0 ? t('attendance.slipCashOut', { amount: formatRupees(outPaise) }) : null,
    advancesPaise !== 0 ? t('attendance.slipCashAdvances', { amount: formatRupees(advancesPaise) }) : null,
    inPaise !== 0 ? t('attendance.slipCashIn', { amount: formatRupees(inPaise) }) : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? [t('attendance.slipCash', { parts: parts.join(' · ') })] : [];
}

/** The slip for one site and one IST day, newest check-in last. */
export async function buildDaySlip(
  db: DeviceDb,
  userId: string,
  site: { id: string; name: string },
  date: string,
): Promise<string> {
  const [visits, headcount, report, materials, cash] = await Promise.all([
    listVisits(db, userId, site.id),
    readHeadcount(db, userId, site.id, date),
    findReport(db, userId, site.id, date),
    materialLines(db, userId, site.id, date),
    cashLine(db, userId, site.id, date),
  ]);
  const photos = report ? (await listPhotos(db, userId, report.recordId)).length : 0;

  const visitLines = visits
    .filter((v) => istDay(v.visit) === date)
    .reverse()
    .map(({ visit }) =>
      [
        t('attendance.checkedIn', { time: istTime(visit.checkIn.at) }),
        visit.checkOut ? t('attendance.checkedOut', { time: istTime(visit.checkOut.at) }) : null,
      ]
        .filter((part) => part !== null)
        .join(' · '),
    );

  const people = headcount
    ? [t('attendance.slipOnSite', { count: headcount.onSite }), headcount.halfDay > 0 ? t('attendance.slipHalfDay', { count: headcount.halfDay }) : null]
        .filter((part) => part !== null)
        .join(' · ')
    : t('attendance.slipNoAttendance');

  return [
    `${site.name} · ${dayLabel(date)}`,
    ...(visitLines.length > 0 ? visitLines : [t('attendance.slipNoCheckIn')]),
    people,
    ...materials,
    ...cash,
    t('attendance.slipReport', { status: reportCardStatus(report).text }),
    ...(photos > 0 ? [t('attendance.slipPhotos', { count: photos })] : []),
  ].join('\n');
}

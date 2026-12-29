// Saves vehicle days and fuel on the phone, and works out the fuel in stock (ADR-092, #480): the last
// pull, plus this user's movements the server's answer does not hold yet.

import type { DeviceDb } from '../db/device-db';
import { isRefused } from '../party/party';
import { loadSiteParties } from '../party/party-store';
import type { OutboxStatus } from '../sync/entities';
import { enqueue, listRecords, newRecordId } from '../sync/outbox';
import { mirrorInfo, readFuelStock, readVehicles, type MirroredVehicle } from '../sync/pull';
import {
  buildDayPayload,
  buildFuelPayload,
  cleanNote,
  DAY_MAX,
  parseDayPayload,
  parseFuelPayload,
  parseLitres,
  parseMeter,
  parsePaise,
  parseWorked,
  VehicleError,
  type FuelMovement,
} from './vehicles';

const READ_LIMIT = 500;
const UNSENT: readonly OutboxStatus[] = ['pending', 'syncing', 'failed'];

export interface Supplier {
  id: string;
  name: string;
}

export type YardEntry = { recordId: string; status: OutboxStatus; date: string } & (
  | { type: 'day'; vehicle: MirroredVehicle; quantity: number }
  | { type: 'issue'; vehicle: MirroredVehicle; litres: number }
  | { type: 'purchase'; supplier: string; litres: number }
);

export interface SiteVehicles {
  vehicles: MirroredVehicle[];
  /** Parties fuel can be bought from. */
  suppliers: Supplier[];
  /** Hundredths of a litre. */
  inCenti: number;
  outCenti: number;
  /** Recorded on this phone by this user, newest date first. */
  entries: YardEntry[];
}

export async function loadSiteVehicles(db: DeviceDb, userId: string, siteId: string): Promise<SiteVehicles> {
  const [vehicles, stock, dayRecords, fuelRecords, info, parties] = await Promise.all([
    readVehicles(db, userId, siteId),
    readFuelStock(db, userId, siteId),
    listRecords(db, userId, 'vehicle_days', { siteId, limit: READ_LIMIT }),
    listRecords(db, userId, 'fuel_movements', { siteId, limit: READ_LIMIT }),
    mirrorInfo(db),
    loadSiteParties(db, userId, siteId),
  ]);
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  const suppliers = parties.parties.filter((p) => !isRefused(p.status)).map((p) => ({ id: p.id, name: p.name }));
  const nameOf = new Map(parties.parties.map((p) => [p.id, p.name]));
  const pulled = Date.parse(info?.refreshedAt ?? '');
  let { inCenti, outCenti } = stock;
  const entries: YardEntry[] = [];

  for (const record of dayRecords) {
    const d = parseDayPayload(record.payload as Record<string, unknown>);
    const vehicle = d ? byId.get(d.vehicleId) : undefined;
    if (!d || !vehicle) continue;
    entries.push({ type: 'day', recordId: record.recordId, status: record.status, date: d.workDate, vehicle, quantity: d.quantity });
  }

  for (const record of fuelRecords) {
    const f = parseFuelPayload(record.payload as Record<string, unknown>);
    if (!f) continue;
    if (UNSENT.includes(record.status) || (record.status === 'synced' && Date.parse(record.updatedAt) > pulled)) {
      if (f.kind === 'purchase') inCenti += Math.round(f.litres * 100);
      else outCenti += Math.round(f.litres * 100);
    }
    const base = { recordId: record.recordId, status: record.status, date: f.entryDate, litres: f.litres };
    const vehicle = f.vehicleId ? byId.get(f.vehicleId) : undefined;
    if (f.kind === 'purchase') entries.push({ ...base, type: 'purchase', supplier: nameOf.get(f.partyId ?? '') ?? '' });
    else if (vehicle) entries.push({ ...base, type: 'issue', vehicle });
  }

  // Stable: within a date, each list keeps its newest first.
  entries.sort((a, b) => b.date.localeCompare(a.date));
  return { vehicles, suppliers, inCenti, outCenti, entries };
}

async function vehicleAt(db: DeviceDb, userId: string, siteId: string, vehicleId: string): Promise<MirroredVehicle> {
  const vehicle = (await readVehicles(db, userId, siteId)).find((v) => v.id === vehicleId);
  if (!vehicle) throw new VehicleError('not_found');
  return vehicle;
}

export async function saveVehicleDay(
  db: DeviceDb,
  userId: string,
  siteId: string,
  draft: { vehicleId: string; quantity: string; meter: string; note: string; workDate: string },
  now: Date = new Date(),
): Promise<string> {
  const vehicle = await vehicleAt(db, userId, siteId, draft.vehicleId);
  const day = {
    vehicleId: vehicle.id,
    workDate: draft.workDate,
    quantity: parseWorked(draft.quantity, vehicle.rateUnit),
    meter: parseMeter(draft.meter),
    note: cleanNote(draft.note, 300),
  };
  // Only what is still unsent: a sent day may have been cancelled in the office, and the server
  // refuses a second mark anyway.
  const waiting = (await listRecords(db, userId, 'vehicle_days', { siteId, limit: READ_LIMIT }))
    .filter((r) => UNSENT.includes(r.status))
    .map((r) => parseDayPayload(r.payload as Record<string, unknown>))
    .reduce((sum, d) => (d && d.vehicleId === vehicle.id && d.workDate === day.workDate ? sum + d.quantity : sum), 0);
  if (waiting + day.quantity > DAY_MAX[vehicle.rateUnit]) throw new VehicleError('already_marked');

  const recordId = newRecordId();
  await enqueue(db, { entity: 'vehicle_days', recordId, authorId: userId, payload: buildDayPayload(siteId, day) }, now);
  return recordId;
}

async function queueFuel(db: DeviceDb, userId: string, siteId: string, fuel: FuelMovement, now: Date): Promise<string> {
  const recordId = newRecordId();
  await enqueue(db, { entity: 'fuel_movements', recordId, authorId: userId, payload: buildFuelPayload(siteId, fuel) }, now);
  return recordId;
}

/** More than the stock is saved: it happened. The screen warns. */
export async function saveFuelIssue(
  db: DeviceDb,
  userId: string,
  siteId: string,
  draft: { vehicleId: string; litres: string; note: string; entryDate: string },
  now: Date = new Date(),
): Promise<string> {
  const vehicle = await vehicleAt(db, userId, siteId, draft.vehicleId);
  return queueFuel(
    db,
    userId,
    siteId,
    { kind: 'issue', entryDate: draft.entryDate, litres: parseLitres(draft.litres), vehicleId: vehicle.id, partyId: null, amountPaise: null, note: cleanNote(draft.note, 200) },
    now,
  );
}

/** A purchase is also the supplier's bill: the server writes it under the same id. */
export async function saveFuelPurchase(
  db: DeviceDb,
  userId: string,
  siteId: string,
  draft: { partyId: string; litres: string; amount: string; note: string; entryDate: string },
  now: Date = new Date(),
): Promise<string> {
  const { parties } = await loadSiteParties(db, userId, siteId);
  if (!parties.some((p) => p.id === draft.partyId && !isRefused(p.status))) throw new VehicleError('party_required');
  return queueFuel(
    db,
    userId,
    siteId,
    {
      kind: 'purchase',
      entryDate: draft.entryDate,
      litres: parseLitres(draft.litres),
      vehicleId: null,
      partyId: draft.partyId,
      amountPaise: parsePaise(draft.amount),
      note: cleanNote(draft.note, 200),
    },
    now,
  );
}

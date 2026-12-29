// A vehicle's day and a fuel movement as the phone holds them (ADR-092, #480), and the payloads
// sync_vehicle_days and sync_fuel_movements accept. Server side: 20270106090000_vehicles_fuel.sql.
// Owner: Manish. Pure: no database, no React.

import { parseAmount } from '../advances/advance';
import i18n from '../i18n';

export interface VehicleDay {
  vehicleId: string;
  workDate: string;
  /** Days or hours, by the vehicle's rate unit. */
  quantity: number;
  meter: number | null;
  note: string | null;
}

export interface FuelMovement {
  kind: 'purchase' | 'issue';
  entryDate: string;
  litres: number;
  vehicleId: string | null;
  partyId: string | null;
  amountPaise: number | null;
  note: string | null;
}

export type VehicleErrorCode =
  | 'quantity_invalid'
  | 'meter_invalid'
  | 'litres_invalid'
  | 'amount_invalid'
  | 'party_required'
  | 'already_marked'
  | 'not_found';

export class VehicleError extends Error {
  constructor(readonly code: VehicleErrorCode) {
    super(code);
  }
}

export function vehicleErrorText(code: VehicleErrorCode): string {
  return i18n.t(`siteVehicles.error.${code}`);
}

/** The most one vehicle can work on one date. */
export const DAY_MAX = { day: 1, hour: 24 } as const;

function decimal(text: string, pattern: RegExp, max: number, code: VehicleErrorCode): number {
  const trimmed = text.trim();
  const n = Number(trimmed);
  if (!pattern.test(trimmed) || n > max) throw new VehicleError(code);
  return n;
}

export function parseWorked(text: string, unit: 'day' | 'hour'): number {
  const n = decimal(text, /^\d{1,2}(\.\d{1,2})?$/, DAY_MAX[unit], 'quantity_invalid');
  if (n <= 0) throw new VehicleError('quantity_invalid');
  return n;
}

/** Blank is no reading. */
export function parseMeter(text: string): number | null {
  return text.trim() === '' ? null : decimal(text, /^\d{1,10}(\.\d)?$/, 99_999_999_999, 'meter_invalid');
}

export function parseLitres(text: string): number {
  const n = decimal(text, /^\d{1,6}(\.\d{1,2})?$/, 100_000, 'litres_invalid');
  if (n <= 0) throw new VehicleError('litres_invalid');
  return n;
}

export function parsePaise(text: string): number {
  const amount = parseAmount(text);
  if (!amount.ok) throw new VehicleError('amount_invalid');
  return amount.paise;
}

export const cleanNote = (text: string, max: number): string | null => text.trim().slice(0, max).trim() || null;

export function buildDayPayload(siteId: string, d: VehicleDay): Record<string, unknown> {
  return { site_id: siteId, vehicle_id: d.vehicleId, work_date: d.workDate, quantity: d.quantity, meter: d.meter, note: d.note };
}

export function parseDayPayload(p: Record<string, unknown>): VehicleDay | null {
  const { vehicle_id, work_date, quantity, meter, note } = p;
  if (typeof vehicle_id !== 'string' || typeof work_date !== 'string' || typeof quantity !== 'number') return null;
  return { vehicleId: vehicle_id, workDate: work_date, quantity, meter: typeof meter === 'number' ? meter : null, note: typeof note === 'string' ? note : null };
}

export function buildFuelPayload(siteId: string, f: FuelMovement): Record<string, unknown> {
  return {
    site_id: siteId,
    kind: f.kind,
    entry_date: f.entryDate,
    litres: f.litres,
    vehicle_id: f.vehicleId,
    party_id: f.partyId,
    amount_paise: f.amountPaise,
    note: f.note,
  };
}

export function parseFuelPayload(p: Record<string, unknown>): FuelMovement | null {
  const { kind, entry_date, litres, vehicle_id, party_id, amount_paise, note } = p;
  if ((kind !== 'purchase' && kind !== 'issue') || typeof entry_date !== 'string' || typeof litres !== 'number') return null;
  return {
    kind,
    entryDate: entry_date,
    litres,
    vehicleId: typeof vehicle_id === 'string' ? vehicle_id : null,
    partyId: typeof party_id === 'string' ? party_id : null,
    amountPaise: typeof amount_paise === 'number' ? amount_paise : null,
    note: typeof note === 'string' ? note : null,
  };
}

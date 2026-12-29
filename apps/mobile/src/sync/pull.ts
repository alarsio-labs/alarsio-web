// Pull: copies what the signed-in user may see onto the phone, so capture
// screens work with no signal. Owner: Offline Sync (Nikhil). Issue #49, ADR-023.
//
// Full refresh, not incremental: when a supervisor is taken off a site, RLS
// simply stops returning it, and only a full refresh notices that. The data
// is small (a few sites, dozens of materials, hundreds of workers).
//
// A pull replaces every mirror in one transaction, and only when every page of
// every source arrived and parsed; otherwise the old mirror stays whole. The
// server is reached through a MirrorSource, so every path is tested offline.

import { isQuantities, type Quantities } from '../reports/quantities';
import { isCashCategory, type CashCategory } from '../cash/cash';
import type { DeviceDb } from '../db/device-db';
import type { Decision } from '../party/party';
import { SESSION_CHANGED, SyncTransportError } from './sender';

/** The page the phone asks for. A server may return fewer: its own cap can be lower. */
export const PULL_PAGE_SIZE = 1000;
/** A safety stop, far above any real size, so a misbehaving server cannot loop a pull forever. */
const MAX_PAGES = 1000;

export type MirrorKind = 'sites' | 'materials' | 'roster' | 'approved_days' | 'report_status' | 'month_entries' | 'advances' | 'cash_entries' | 'parties' | 'party_entries' | 'payment_requests' | 'work_items' | 'expense_heads' | 'material_requests' | 'store_items' | 'store_out' | 'work_orders' | 'vehicles' | 'fuel_stock' | 'tasks' | 'task_comments';

/** The column each source is ordered and paged by. */
const KEY_FIELD: Record<MirrorKind, string> = {
  sites: 'id',
  materials: 'material_id',
  roster: 'assignment_id',
  approved_days: 'entry_id',
  report_status: 'id',
  month_entries: 'entry_id',
  advances: 'id',
  cash_entries: 'id',
  parties: 'id',
  party_entries: 'id',
  payment_requests: 'id',
  expense_heads: 'id',
  work_items: 'id',
  material_requests: 'id',
  store_items: 'item_id',
  store_out: 'issue_id',
  work_orders: 'id',
  vehicles: 'id',
  fuel_stock: 'site_id',
  tasks: 'id',
  task_comments: 'id',
};

export interface MirrorSource {
  /** The signed-in user's id, or null when no one is signed in. */
  currentUserId(): Promise<string | null>;
  /**
   * Up to `limit` rows of one source, in key order, whose key is greater than
   * `after` (null for the first page), read under `userId`'s session only.
   * Paging by key, not by offset, so a row added or removed between pages cannot
   * make the next page skip a row or repeat one. Throws
   * SyncTransportError('session_changed') if someone else is signed in by now, or
   * another SyncTransportError on failure.
   */
  fetchPage(kind: MirrorKind, userId: string, after: string | null, limit: number): Promise<unknown[]>;
  /** False when the owner has hidden amounts from this user (ADR-089). Without it, they are shown. */
  canSeeAmounts?(userId: string, orgId: string): Promise<boolean>;
  /** Whether an organisation has an add-on module on (ADR-092). Without it, add-ons stay hidden. */
  moduleOn?(userId: string, orgId: string, module: AddOnModule): Promise<boolean>;
}

/** The add-on modules this app has screens for. */
const ADD_ON_MODULES = ['material_requests', 'other_expenses', 'store', 'subcontractors', 'vehicles', 'team_tasks'] as const;
export type AddOnModule = (typeof ADD_ON_MODULES)[number];

export type PullResult =
  | { kind: 'signed_out' }
  // `monthStale`: the month view failed, so the month rows are the ones from an earlier pull (ADR-053).
  | { kind: 'done'; sites: number; materials: number; roster: number; approvedDays: number; monthStale?: true }
  | { kind: 'failed'; reason: string };

export interface MirrorSite {
  id: string;
  /**
   * The site's organisation, which every Attendance payload names (#79). Null only
   * on a phone whose mirror was pulled before device migration 5; the next pull
   * fills it.
   */
  orgId: string | null;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  geofenceRadiusM: number;
  status: string;
  /** Only an approved site takes records (ADR-062). A rejected one is never stored. */
  approvalStatus: SiteApproval;
}

export type SiteApproval = 'pending' | 'approved' | 'rejected';
const isSiteApproval = (v: unknown): v is SiteApproval => v === 'pending' || v === 'approved' || v === 'rejected';

export interface MirrorMaterial {
  id: string;
  siteId: string;
  name: string;
  unit: string;
  /** Low-stock threshold in thousandths of the unit, or null for no alert. */
  thresholdMilli: number | null;
  /** Server balance at the last pull, in thousandths of the unit. */
  balanceMilli: number;
}

/** A worker rostered at a site on some date, once however many assignment rows they hold. */
export interface RosterWorker {
  workerId: string;
  siteId: string;
  code: string;
  name: string;
  trade: string;
  /** The labour contractor whose gang the worker is in today, if any (ADR-091). */
  contractorId: string | null;
  contractorName: string | null;
  fatherName: string | null;
}

/** The statuses an attendance entry can hold (attendance_entries). */
export type ApprovedStatus = 'present' | 'absent' | 'half_day' | 'leave';
const isApprovedStatus = (v: unknown): v is ApprovedStatus =>
  v === 'present' || v === 'absent' || v === 'half_day' || v === 'leave';

/** One worker's entry on an approved day, as the server held it at the last pull (ADR-049). */
export interface ApprovedEntry {
  siteId: string;
  workerId: string;
  status: ApprovedStatus;
  /** Paid overtime hours, 0 to 8, at most two decimals. */
  overtimeHours: number;
  approvedAt: string;
}

/** The statuses daily_report_status shows; a draft never leaves the phone that wrote it. */
export type ReportServerStatus = 'submitted' | 'reviewed' | 'rejected';
const isReportServerStatus = (v: unknown): v is ReportServerStatus => v === 'submitted' || v === 'reviewed' || v === 'rejected';

/**
 * The server's view of one of the author's reports at the last pull (#136, ADR-051).
 * `rejected` is what a manager's "Send back" stores; its note is then never blank.
 */
export interface ReportStatus {
  id: string;
  siteId: string;
  /** Asia/Kolkata calendar day. */
  reportDate: string;
  status: ReportServerStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  /** The report's content (#267, ADR-057). Null means "not known", never an empty report. */
  headcount: number | null;
  workDone: string | null;
  blockers: string | null;
  nextDayPlan: string | null;
  seriousBlocker: boolean;
  safetyIncident: boolean;
  work: Quantities;
}

/** A work item a report takes a quantity for (ADR-086). */
export interface WorkItem {
  id: string;
  siteId: string;
  name: string;
  unit: string;
  closed: boolean;
}

/** The status of an attendance day (attendance_days). */
export type DayStatus = 'open' | 'approved' | 'rejected';
const isDayStatus = (v: unknown): v is DayStatus => v === 'open' || v === 'approved' || v === 'rejected';

/** One entry of the month mirror (#234, ADR-053): a worker's mark, and the status of its day. */
export interface MonthEntry {
  /** Asia/Kolkata calendar day. */
  workDate: string;
  status: ApprovedStatus;
  /** Paid overtime hours, 0 to 8, at most two decimals. */
  overtimeHours: number;
  dayStatus: DayStatus;
}

interface MonthRow extends MonthEntry {
  entryId: string;
  siteId: string;
  workerId: string;
  overtimeHundredths: number;
}

/** An advance, or its cancellation (reversesId set), as the server holds it. */
export interface MirroredAdvance {
  id: string;
  siteId: string;
  workerId: string;
  /** Asia/Kolkata calendar day. */
  paidOn: string;
  amountPaise: number;
  note: string | null;
  reversesId: string | null;
}

/** A cash book entry, or its cancellation (reversesId set), as the server holds it. */
export interface MirroredCashEntry {
  id: string;
  siteId: string;
  /** Asia/Kolkata calendar day. */
  entryDate: string;
  category: CashCategory;
  amountPaise: number;
  note: string | null;
  reversesId: string | null;
  head?: string;
  quantity?: number;
  ratePaise?: number;
  /** Paid by the office: shown in the book, but not part of the site's box (ADR-085). */
  office: boolean;
}

/** What the phone holds for its owner, and when it was refreshed. */
export interface MirrorSummary {
  refreshedAt: string;
  sites: number;
  materials: number;
  roster: number;
  approvedDays: number;
}

interface ApprovedRow extends ApprovedEntry {
  entryId: string;
  siteId: string;
  /** Asia/Kolkata calendar day. */
  workDate: string;
  overtimeHundredths: number;
}

interface AssignmentRow extends RosterWorker {
  assignmentId: string;
  /** Asia/Kolkata calendar day, as ADR-021 D10 counts days. */
  assignedOn: string;
  /** The same, or null while the assignment is open. */
  unassignedOn: string | null;
}

/** A row the phone cannot read, or a server that does not page. Fixed reasons, never raw text. */
class PullError extends Error {}

export interface RunPullOptions {
  now?: () => Date;
  pageSize?: number;
}

/** Refreshes every mirror for the signed-in user, or leaves them as they were. */
export async function runPull(
  db: DeviceDb,
  source: MirrorSource,
  { now = () => new Date(), pageSize = PULL_PAGE_SIZE }: RunPullOptions = {},
): Promise<PullResult> {
  let userId: string | null;
  let sites: MirrorSite[];
  let materials: MirrorMaterial[];
  let materialsPulledAt: string;
  let roster: AssignmentRow[];
  let approved: ApprovedRow[];
  let reports: ReportStatus[];
  let months: MonthRow[] | null;
  let advances: MirroredAdvance[] | null;
  let cash: MirroredCashEntry[] | null;
  let party: { parties: MirroredParty[]; entries: MirroredPartyEntry[] } | null;
  let requests: MirroredRequest[] | null;
  let work: WorkItem[] | null;
  let heads: ExpenseHead[] | null;
  let asks: MirroredAsk[] | null;
  let store: { items: MirroredStoreItem[]; out: MirroredStoreOut[] } | null;
  let orders: MirroredWorkOrder[] | null;
  let yard: { vehicles: MirroredVehicle[]; stock: MirroredFuelStock[] } | null;
  let board: { tasks: MirroredTask[]; comments: MirroredTaskComment[] } | null;
  // Null: the server could not be asked, so the last answer stands.
  let hidden: boolean | null;
  let modules: [orgId: string, module: AddOnModule][] | null;
  try {
    userId = await source.currentUserId();
    if (userId === null) return { kind: 'signed_out' };
    sites = (await fetchAll(source, 'sites', userId, pageSize, toSite)).filter(
      (s) => s.status !== 'archived' && s.approvalStatus !== 'rejected',
    );
    hidden = await amountsHidden(source, userId, sites);
    modules = await modulesOn(source, userId, sites);
    // Stamped before the balances are read: a movement the server accepts later than
    // this is not in them, so the estimate must still count it.
    materialsPulledAt = now().toISOString();
    materials = await fetchAll(source, 'materials', userId, pageSize, toMaterial);
    roster = await fetchAll(source, 'roster', userId, pageSize, toAssignment);
    approved = await fetchAll(source, 'approved_days', userId, pageSize, toApprovedDay);
    reports = await fetchAll(source, 'report_status', userId, pageSize, toReportStatus);
    months = await fetchOptional(source, 'month_entries', userId, pageSize, toMonthEntry);
    advances = await fetchOptional(source, 'advances', userId, pageSize, toMirroredAdvance);
    cash = await fetchOptional(source, 'cash_entries', userId, pageSize, toMirroredCashEntry);
    // Parties and their bills go together: one without the other is no account (ADR-085).
    const parties = await fetchOptional(source, 'parties', userId, pageSize, toMirroredParty);
    const partyEntries = await fetchOptional(source, 'party_entries', userId, pageSize, toMirroredPartyEntry);
    party = parties && partyEntries ? { parties, entries: partyEntries } : null;
    requests = await fetchOptional(source, 'payment_requests', userId, pageSize, toMirroredRequest);
    work = await fetchOptional(source, 'work_items', userId, pageSize, toWorkItem);
    heads = await fetchOptional(source, 'expense_heads', userId, pageSize, toExpenseHead);
    asks = await fetchOptional(source, 'material_requests', userId, pageSize, toMirroredAsk);
    // Items and what is out go together, like a party and its bills.
    const storeItems = await fetchOptional(source, 'store_items', userId, pageSize, toStoreItem);
    const storeOut = await fetchOptional(source, 'store_out', userId, pageSize, toStoreOut);
    store = storeItems && storeOut ? { items: storeItems, out: storeOut } : null;
    orders = await fetchOptional(source, 'work_orders', userId, pageSize, toWorkOrder);
    // A site's vehicles and its fuel stock go together too.
    const vehicles = await fetchOptional(source, 'vehicles', userId, pageSize, toVehicle);
    const stock = await fetchOptional(source, 'fuel_stock', userId, pageSize, toFuelStock);
    yard = vehicles && stock ? { vehicles, stock } : null;
    // Tasks and their comments go together.
    const tasks = await fetchOptional(source, 'tasks', userId, pageSize, toTask);
    const taskComments = await fetchOptional(source, 'task_comments', userId, pageSize, toTaskComment);
    board = tasks && taskComments ? { tasks, comments: taskComments } : null;

    // Still the same user? A sign-out that landed while the pages were coming in
    // must not be undone by a write of that user's data afterwards. This narrows
    // the window; clearMirrors on sign-out covers what is left.
    const stillSignedIn = await source.currentUserId();
    if (stillSignedIn === null || stillSignedIn.toLowerCase() !== userId.toLowerCase()) {
      return { kind: 'failed', reason: SESSION_CHANGED };
    }
  } catch (error) {
    return { kind: 'failed', reason: reasonOf(error) };
  }

  // Only what belongs to a site the phone can work on: an archived site's materials and
  // roster would be orphans, and a pending site takes no records.
  const siteIds = new Set(sites.filter((s) => s.approvalStatus === 'approved').map((s) => s.id));
  materials = materials.filter((m) => siteIds.has(m.siteId));
  roster = roster.filter((w) => siteIds.has(w.siteId));
  approved = approved.filter((a) => siteIds.has(a.siteId));
  reports = reports.filter((r) => siteIds.has(r.siteId));
  months = months?.filter((m) => siteIds.has(m.siteId)) ?? null;
  advances = advances?.filter((a) => siteIds.has(a.siteId)) ?? null;
  cash = cash?.filter((c) => siteIds.has(c.siteId)) ?? null;
  party = party && { parties: party.parties, entries: party.entries.filter((e) => siteIds.has(e.siteId)) };
  requests = requests?.filter((r) => siteIds.has(r.siteId)) ?? null;
  work = work?.filter((w) => siteIds.has(w.siteId)) ?? null;
  asks = asks?.filter((a) => siteIds.has(a.siteId)) ?? null;
  store = store && { items: store.items.filter((i) => siteIds.has(i.siteId)), out: store.out.filter((o) => siteIds.has(o.siteId)) };

  orders = orders?.filter((o) => siteIds.has(o.siteId)) ?? null;
  yard = yard && { vehicles: yard.vehicles.filter((v) => siteIds.has(v.siteId)), stock: yard.stock.filter((s) => siteIds.has(s.siteId)) };
  board = board && { tasks: board.tasks.filter((t) => siteIds.has(t.siteId)), comments: board.comments };

  const owner = userId.toLowerCase();
  try {
    // Old month, advance and cash rows are kept only when they are this user's own.
    const before = await mirrorInfo(db);
    const hide = hidden ?? (await readAmountsHidden(db, userId));
    // No money stays on a phone whose amounts are hidden. The outbox is not a mirror, so unsent records stay.
    if (hide) {
      advances = [];
      cash = [];
      party = party && { parties: party.parties, entries: [] };
      requests = [];
    }
    const keepMonth = months === null && before?.userId === owner;
    const keepAdvances = advances === null && before?.userId === owner;
    const keepCash = cash === null && before?.userId === owner;
    const keepParty = party === null && before?.userId === owner;
    const keepRequests = requests === null && before?.userId === owner;
    const keepWork = work === null && before?.userId === owner;
    const keepModules = modules === null && before?.userId === owner;
    const keepHeads = heads === null && before?.userId === owner;
    const keepAsks = asks === null && before?.userId === owner;
    const keepStore = store === null && before?.userId === owner;
    const keepOrders = orders === null && before?.userId === owner;
    const keepYard = yard === null && before?.userId === owner;
    const keepBoard = board === null && before?.userId === owner;
    const monthRefreshedAt = now().toISOString();
    await db.transaction(async () => {
      await deleteMirrors(db, keepMonth, keepAdvances, keepCash, keepParty, keepRequests, keepWork, keepModules, keepHeads, keepAsks, keepStore, keepOrders, keepYard, keepBoard);
      for (const t of board?.tasks ?? []) {
        await db.run(`insert into mirror_tasks (id, site_id, title, due_on, done_at) values (?, ?, ?, ?, ?)`, [t.id, t.siteId, t.title, t.dueOn, t.doneAt]);
      }
      for (const c of board?.comments ?? []) {
        await db.run(`insert into mirror_task_comments (id, task_id, author_id, body, created_at) values (?, ?, ?, ?, ?)`, [c.id, c.taskId, c.authorId, c.body, c.createdAt]);
      }
      for (const v of yard?.vehicles ?? []) {
        await db.run(`insert into mirror_vehicles (id, site_id, name, number, rate_unit, meter) values (?, ?, ?, ?, ?, ?)`, [v.id, v.siteId, v.name, v.number, v.rateUnit, v.meter]);
      }
      for (const s of yard?.stock ?? []) {
        await db.run(`insert into mirror_fuel_stock (site_id, in_centi, out_centi) values (?, ?, ?)`, [s.siteId, s.inCenti, s.outCenti]);
      }
      for (const o of orders ?? []) {
        await db.run(
          `insert into mirror_work_orders (id, site_id, name, work_type, unit, quantity_milli, done_milli) values (?, ?, ?, ?, ?, ?, ?)`,
          [o.id, o.siteId, o.name, o.workType, o.unit, o.quantityMilli, o.doneMilli],
        );
      }
      for (const i of store?.items ?? []) {
        await db.run(`insert into mirror_store_items (id, site_id, name, min_quantity, in_stock) values (?, ?, ?, ?, ?)`, [i.id, i.siteId, i.name, i.minQuantity, i.inStock]);
      }
      for (const o of store?.out ?? []) {
        await db.run(
          `insert into mirror_store_out (issue_id, site_id, item_id, item_name, holder_name, issued_on, due_on, quantity)
           values (?, ?, ?, ?, ?, ?, ?, ?)`,
          [o.issueId, o.siteId, o.itemId, o.itemName, o.holderName, o.issuedOn, o.dueOn, o.quantity],
        );
      }
      for (const row of modules ?? []) await db.run(`insert into mirror_modules (org_id, module) values (?, ?)`, row);
      if (hide) await db.run(`delete from mirror_party_entries`);
      for (const h of heads ?? []) await db.run(`insert into mirror_expense_heads (id, org_id, name) values (?, ?, ?)`, [h.id, h.orgId, h.name]);
      for (const a of asks ?? []) {
        await db.run(
          `insert into mirror_material_requests (id, site_id, material_id, quantity_milli, note, needed_by, status, reason, requested_at, received)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [a.id, a.siteId, a.materialId, a.quantityMilli, a.note, a.neededBy, a.status, a.reason, a.requestedAt, a.received ? 1 : 0],
        );
      }
      for (const s of sites) {
        await db.run(
          `insert into mirror_sites (id, org_id, name, address, latitude, longitude, geofence_radius_m, status, approval_status)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [s.id, s.orgId, s.name, s.address, s.latitude, s.longitude, s.geofenceRadiusM, s.status, s.approvalStatus],
        );
      }
      for (const m of materials) {
        await db.run(
          `insert into mirror_materials (id, site_id, name, unit, threshold_milli, balance_milli)
           values (?, ?, ?, ?, ?, ?)`,
          [m.id, m.siteId, m.name, m.unit, m.thresholdMilli, m.balanceMilli],
        );
      }
      for (const w of roster) {
        await db.run(
          `insert into mirror_roster (assignment_id, worker_id, site_id, code, name, trade, assigned_on, unassigned_on, contractor_id, contractor_name, father_name)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [w.assignmentId, w.workerId, w.siteId, w.code, w.name, w.trade, w.assignedOn, w.unassignedOn, w.contractorId, w.contractorName, w.fatherName],
        );
      }
      for (const a of approved) {
        await db.run(
          `insert into mirror_approved_days (entry_id, site_id, worker_id, work_date, status, overtime_hundredths, approved_at)
           values (?, ?, ?, ?, ?, ?, ?)`,
          [a.entryId, a.siteId, a.workerId, a.workDate, a.status, a.overtimeHundredths, a.approvedAt],
        );
      }
      for (const r of reports) {
        await db.run(
          `insert into mirror_report_status (id, site_id, report_date, status, review_note, reviewed_at,
             headcount, work_done, blockers, serious_blocker, safety_incident, next_day_plan, work_quantities)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            r.id,
            r.siteId,
            r.reportDate,
            r.status,
            r.reviewNote,
            r.reviewedAt,
            r.headcount,
            r.workDone,
            r.blockers,
            r.seriousBlocker ? 1 : 0,
            r.safetyIncident ? 1 : 0,
            r.nextDayPlan,
            JSON.stringify(r.work),
          ],
        );
      }
      // Up to thousands of rows: one statement per 100 rows, not one per row. 700 values stay under SQLite's 999 limit.
      if (keepMonth) await db.run(`delete from mirror_month_entries where site_id not in (select id from mirror_sites)`);
      const fresh = months ?? [];
      for (let i = 0; i < fresh.length; i += 100) {
        const chunk = fresh.slice(i, i + 100);
        await db.run(
          `insert into mirror_month_entries (entry_id, site_id, worker_id, work_date, status, overtime_hundredths, day_status)
           values ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
          chunk.flatMap((m) => [m.entryId, m.siteId, m.workerId, m.workDate, m.status, m.overtimeHundredths, m.dayStatus]),
        );
      }
      if (keepAdvances) await db.run(`delete from mirror_advances where site_id not in (select id from mirror_sites)`);
      const freshAdvances = advances ?? [];
      for (let i = 0; i < freshAdvances.length; i += 100) {
        const chunk = freshAdvances.slice(i, i + 100);
        await db.run(
          `insert into mirror_advances (id, site_id, worker_id, paid_on, amount_paise, note, reverses_id)
           values ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
          chunk.flatMap((a) => [a.id, a.siteId, a.workerId, a.paidOn, a.amountPaise, a.note, a.reversesId]),
        );
      }
      if (keepCash) await db.run(`delete from mirror_cash_entries where site_id not in (select id from mirror_sites)`);
      const freshCash = cash ?? [];
      for (let i = 0; i < freshCash.length; i += 100) {
        const chunk = freshCash.slice(i, i + 100);
        await db.run(
          `insert into mirror_cash_entries (id, site_id, entry_date, category, amount_paise, note, reverses_id, source, head, quantity, rate_paise)
           values ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
          chunk.flatMap((c) => [c.id, c.siteId, c.entryDate, c.category, c.amountPaise, c.note, c.reversesId, c.office ? 'office' : 'site', c.head ?? null, c.quantity ?? null, c.ratePaise ?? null]),
        );
      }
      if (keepParty) await db.run(`delete from mirror_party_entries where site_id not in (select id from mirror_sites)`);
      for (const p of party?.parties ?? []) {
        await db.run(`insert into mirror_parties (id, org_id, name) values (?, ?, ?)`, [p.id, p.orgId, p.name]);
      }
      const freshEntries = party?.entries ?? [];
      for (let i = 0; i < freshEntries.length; i += 100) {
        const chunk = freshEntries.slice(i, i + 100);
        await db.run(
          `insert into mirror_party_entries (id, site_id, party_id, entry_date, kind, amount_paise, note, reverses_id)
           values ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
          chunk.flatMap((e) => [e.id, e.siteId, e.partyId, e.entryDate, e.kind, e.amountPaise, e.note, e.reversesId]),
        );
      }
      if (keepRequests) await db.run(`delete from mirror_payment_requests where site_id not in (select id from mirror_sites)`);
      const freshRequests = requests ?? [];
      for (let i = 0; i < freshRequests.length; i += 100) {
        const chunk = freshRequests.slice(i, i + 100);
        await db.run(
          `insert into mirror_payment_requests (id, site_id, party_id, amount_paise, note, status, reason, requested_at, cash_entry_id)
           values ${chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ')}`,
          chunk.flatMap((r) => [r.id, r.siteId, r.partyId, r.amountPaise, r.note, r.status, r.reason, r.requestedAt, r.cashEntryId]),
        );
      }
      if (keepWork) await db.run(`delete from mirror_work_items where site_id not in (select id from mirror_sites)`);
      for (const w of work ?? []) {
        await db.run(`insert into mirror_work_items (id, site_id, name, unit, closed) values (?, ?, ?, ?, ?)`, [w.id, w.siteId, w.name, w.unit, w.closed ? 1 : 0]);
      }
      await db.run(`insert into mirror_state (id, user_id, refreshed_at, month_refreshed_at, amounts_hidden) values (1, ?, ?, ?, ?)`, [
        owner,
        materialsPulledAt,
        months ? monthRefreshedAt : keepMonth ? (before?.monthRefreshedAt ?? null) : null,
        hide ? 1 : 0,
      ]);
    });
  } catch {
    // The transaction rolled back, so the old mirror is intact. The message can
    // name files, so it is not kept.
    return { kind: 'failed', reason: 'local_error' };
  }
  return {
    kind: 'done',
    sites: siteIds.size,
    materials: materials.length,
    roster: roster.length,
    approvedDays: approved.length,
    ...(months === null && { monthStale: true as const }),
  };
}

/** Whether this user's amounts were hidden at their last pull. */
export async function readAmountsHidden(db: DeviceDb, userId: string): Promise<boolean> {
  const [row] = await db.all<{ amounts_hidden: number }>(`select amounts_hidden from mirror_state where id = 1 and user_id = ?`, [userId.toLowerCase()]);
  return row?.amounts_hidden === 1;
}

/** Whether an add-on was on at this user's last pull. False when the phone has no answer (ADR-092). */
export async function readModuleOn(db: DeviceDb, userId: string, orgId: string | null, module: AddOnModule): Promise<boolean> {
  if (orgId === null || !(await ownedBy(db, userId))) return false;
  const rows = await db.all(`select 1 from mirror_modules where org_id = ? and module = ?`, [orgId, module]);
  return rows.length > 0;
}

const orgIdsOf = (sites: MirrorSite[]) => [...new Set(sites.flatMap((s) => (s.orgId ? [s.orgId] : [])))];

/** The add-ons that are on in each organisation the phone has a site of. Null when it could not be asked. */
async function modulesOn(source: MirrorSource, userId: string, sites: MirrorSite[]): Promise<[string, AddOnModule][] | null> {
  if (!source.moduleOn) return null;
  const on: [string, AddOnModule][] = [];
  try {
    for (const orgId of orgIdsOf(sites)) {
      for (const module of ADD_ON_MODULES) if (await source.moduleOn(userId, orgId, module)) on.push([orgId, module]);
    }
    return on;
  } catch (error) {
    if (reasonOf(error) === SESSION_CHANGED) throw error;
    return null;
  }
}

/** Asks about each organisation the phone has a site of. Null when it could not be asked. */
async function amountsHidden(source: MirrorSource, userId: string, sites: MirrorSite[]): Promise<boolean | null> {
  try {
    for (const orgId of orgIdsOf(sites)) if ((await source.canSeeAmounts?.(userId, orgId)) === false) return true;
    return false;
  } catch (error) {
    if (reasonOf(error) === SESSION_CHANGED) throw error;
    return null;
  }
}

/**
 * Whose mirror this is, when it was refreshed, and when its month rows were (null if it
 * holds none); null before the first pull.
 */
export async function mirrorInfo(
  db: DeviceDb,
): Promise<{ userId: string; refreshedAt: string; monthRefreshedAt: string | null } | null> {
  const [row] = await db.all<{ user_id: string; refreshed_at: string; month_refreshed_at: string | null }>(
    `select user_id, refreshed_at, month_refreshed_at from mirror_state where id = 1`,
  );
  return row ? { userId: row.user_id, refreshedAt: row.refreshed_at, monthRefreshedAt: row.month_refreshed_at } : null;
}

/** What the phone holds for this user, or null when it holds nothing of theirs. */
export async function mirrorSummary(db: DeviceDb, userId: string): Promise<MirrorSummary | null> {
  const info = await mirrorInfo(db);
  if (info === null || info.userId !== userId.toLowerCase()) return null;
  const [row] = await db.all<{ sites: number; materials: number; roster: number; approved: number }>(
    `select (select count(*) from mirror_sites where approval_status = 'approved') as sites,
            (select count(*) from mirror_materials) as materials,
            (select count(distinct worker_id) from mirror_roster) as roster,
            (select count(*) from mirror_approved_days) as approved`,
  );
  return {
    refreshedAt: info.refreshedAt,
    sites: row?.sites ?? 0,
    materials: row?.materials ?? 0,
    roster: row?.roster ?? 0,
    approvedDays: row?.approved ?? 0,
  };
}

/** Empties every mirror. For sign-out on a shared phone (#56). */
export async function clearMirrors(db: DeviceDb): Promise<void> {
  await db.transaction(() => deleteMirrors(db));
}

/**
 * The sites to work on. `includePending` adds those waiting for the owner, for a list that
 * only shows them: nothing can be recorded there.
 */
export async function readSites(db: DeviceDb, userId: string, { includePending = false } = {}): Promise<MirrorSite[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{
    id: string;
    org_id: string | null;
    name: string;
    address: string;
    latitude: number;
    longitude: number;
    geofence_radius_m: number;
    status: string;
    approval_status: SiteApproval;
  }>(
    `select id, org_id, name, address, latitude, longitude, geofence_radius_m, status, approval_status
       from mirror_sites where approval_status = 'approved' or ? order by name, id`,
    [includePending ? 1 : 0],
  );
  return rows.map((r) => ({
    id: r.id,
    orgId: r.org_id,
    name: r.name,
    address: r.address,
    latitude: r.latitude,
    longitude: r.longitude,
    geofenceRadiusM: r.geofence_radius_m,
    status: r.status,
    approvalStatus: r.approval_status,
  }));
}

/** This user's mirrored materials, for one site or all of them. */
export async function readMaterials(db: DeviceDb, userId: string, siteId?: string): Promise<MirrorMaterial[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{
    id: string;
    site_id: string;
    name: string;
    unit: string;
    threshold_milli: number | null;
    balance_milli: number;
  }>(
    `select id, site_id, name, unit, threshold_milli, balance_milli from mirror_materials
      where (? is null or site_id = ?) order by name, id`,
    [siteId ?? null, siteId ?? null],
  );
  return rows.map((r) => ({
    id: r.id,
    siteId: r.site_id,
    name: r.name,
    unit: r.unit,
    thresholdMilli: r.threshold_milli,
    balanceMilli: r.balance_milli,
  }));
}

interface RosterRow {
  worker_id: string;
  site_id: string;
  code: string;
  name: string;
  trade: string;
  contractor_id: string | null;
  contractor_name: string | null;
  father_name: string | null;
}

const toRosterWorker = (r: RosterRow): RosterWorker => ({
  workerId: r.worker_id,
  siteId: r.site_id,
  code: r.code,
  name: r.name,
  trade: r.trade,
  contractorId: r.contractor_id,
  contractorName: r.contractor_name,
  fatherName: r.father_name,
});

/**
 * Who is rostered at a site on a date (YYYY-MM-DD, an Asia/Kolkata day), by the
 * rule the server uses for mark-all-present (ADR-021 D10): the assigned day is on
 * or before the date, and the assignment is open or its unassigned day is on or
 * after it, both ends inclusive. One row per worker, however many assignment rows
 * they hold. The mirror reaches back only a few days, so an older date lists only
 * who is still assigned. A null `siteId` lists every site.
 */
export async function readRosterOn(db: DeviceDb, userId: string, siteId: string | null, date: string): Promise<RosterWorker[]> {
  if (!isCalendarDay(date)) throw new Error('date must be YYYY-MM-DD');
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<RosterRow>(
    `select worker_id, site_id, min(code) as code, min(name) as name, min(trade) as trade,
            max(contractor_id) as contractor_id, max(contractor_name) as contractor_name, max(father_name) as father_name
       from mirror_roster
      where (? is null or site_id = ?) and assigned_on <= ? and (unassigned_on is null or unassigned_on >= ?)
      group by worker_id, site_id
      order by min(name), worker_id`,
    [siteId, siteId, date, date],
  );
  return rows.map(toRosterWorker);
}

/**
 * Who has an entry on an approved day at a site, from the phone's copy of the server's
 * approved days (ADR-049): one row per worker. An empty answer means "not known to be
 * approved", never "open": the day may be approved after the last pull, or be older than
 * the week the mirror reaches. The date is an Asia/Kolkata day. A null `siteId` lists every site.
 */
export async function readApprovedDay(db: DeviceDb, userId: string, siteId: string | null, date: string): Promise<ApprovedEntry[]> {
  if (!isCalendarDay(date)) throw new Error('date must be YYYY-MM-DD');
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{
    site_id: string;
    worker_id: string;
    status: ApprovedStatus;
    overtime_hundredths: number;
    approved_at: string;
  }>(
    `select site_id, worker_id, status, overtime_hundredths, approved_at from mirror_approved_days
      where (? is null or site_id = ?) and work_date = ? order by worker_id`,
    [siteId, siteId, date],
  );
  return rows.map((r) => ({
    siteId: r.site_id,
    workerId: r.worker_id,
    status: r.status,
    overtimeHours: r.overtime_hundredths / 100,
    approvedAt: r.approved_at,
  }));
}

interface ReportStatusRow {
  id: string;
  site_id: string;
  report_date: string;
  status: ReportServerStatus;
  review_note: string | null;
  reviewed_at: string | null;
  headcount: number | null;
  work_done: string | null;
  blockers: string | null;
  serious_blocker: number | null;
  safety_incident: number | null;
  next_day_plan: string | null;
  work_quantities: string | null;
}

const REPORT_STATUS_COLUMNS = `id, site_id, report_date, status, review_note, reviewed_at, headcount, work_done,
  blockers, serious_blocker, safety_incident, next_day_plan, work_quantities`;

const reportStatusOf = (row: ReportStatusRow): ReportStatus => ({
  id: row.id,
  siteId: row.site_id,
  reportDate: row.report_date,
  status: row.status,
  reviewNote: row.review_note,
  reviewedAt: row.reviewed_at,
  headcount: row.headcount,
  workDone: row.work_done,
  blockers: row.blockers,
  nextDayPlan: row.next_day_plan,
  seriousBlocker: row.serious_blocker === 1,
  safetyIncident: row.safety_incident === 1,
  work: row.work_quantities === null ? {} : (JSON.parse(row.work_quantities) as Quantities),
});

/**
 * The server's status of this user's report for a site and day, from the last pull (ADR-051),
 * or null: not pulled yet, not this user's mirror, a draft, or older than two weeks. Null means
 * "not known", never "not sent back".
 */
export async function readReportStatus(db: DeviceDb, userId: string, siteId: string, date: string): Promise<ReportStatus | null> {
  if (!isCalendarDay(date)) throw new Error('date must be YYYY-MM-DD');
  if (!(await ownedBy(db, userId))) return null;
  const [row] = await db.all<ReportStatusRow>(
    `select ${REPORT_STATUS_COLUMNS} from mirror_report_status where site_id = ? and report_date = ? order by id limit 1`,
    [siteId.toLowerCase(), date],
  );
  return row ? reportStatusOf(row) : null;
}

/** Every report status the phone holds for this user (ADR-051), or none when the mirror is not theirs. */
export async function readReportStatuses(db: DeviceDb, userId: string): Promise<ReportStatus[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<ReportStatusRow>(`select ${REPORT_STATUS_COLUMNS} from mirror_report_status order by id`);
  return rows.map(reportStatusOf);
}

/** The site's work items from the last pull, by name. None when the mirror is not this user's. */
export async function readWorkItems(db: DeviceDb, userId: string, siteId: string): Promise<WorkItem[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ id: string; site_id: string; name: string; unit: string; closed: number }>(
    `select id, site_id, name, unit, closed from mirror_work_items where site_id = ? order by name, id`,
    [siteId.toLowerCase()],
  );
  return rows.map((r) => ({ id: r.id, siteId: r.site_id, name: r.name, unit: r.unit, closed: r.closed === 1 }));
}

/**
 * One worker's entries in one month (YYYY-MM) at a site, from the month mirror (#234, ADR-053),
 * oldest day first. Only the current and the previous month are held: an empty answer for an
 * older month means "not on this phone", never "no entries".
 */
export async function readMonthEntries(
  db: DeviceDb,
  userId: string,
  siteId: string,
  workerId: string,
  month: string,
): Promise<MonthEntry[]> {
  assertMonth(month);
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{
    work_date: string;
    status: ApprovedStatus;
    overtime_hundredths: number;
    day_status: DayStatus;
  }>(
    `select work_date, status, overtime_hundredths, day_status from mirror_month_entries
      where site_id = ? and worker_id = ? and work_date like ? order by work_date`,
    [siteId, workerId, `${month}-%`],
  );
  return rows.map((r) => ({
    workDate: r.work_date,
    status: r.status,
    overtimeHours: r.overtime_hundredths / 100,
    dayStatus: r.day_status,
  }));
}

/**
 * The status of a site's day as the month mirror holds it, from any worker's entry that day, or
 * null when the mirror holds none. Null means "not known", never "open": the day may be older than
 * the mirror reaches, or approved since the last pull.
 */
export async function readDayStatus(db: DeviceDb, userId: string, siteId: string, date: string): Promise<DayStatus | null> {
  if (!isCalendarDay(date)) throw new Error('date must be YYYY-MM-DD');
  if (!(await ownedBy(db, userId))) return null;
  const rows = await db.all<{ day_status: DayStatus }>(
    `select day_status from mirror_month_entries where site_id = ? and work_date = ? limit 1`,
    [siteId, date],
  );
  return rows[0]?.day_status ?? null;
}

/** The days of one month (YYYY-MM) at a site that the phone knows are approved, from the month and approved-days mirrors. */
export async function readApprovedDates(db: DeviceDb, userId: string, siteId: string, month: string): Promise<string[]> {
  assertMonth(month);
  if (!(await ownedBy(db, userId))) return [];
  const like = `${month}-%`;
  const rows = await db.all<{ work_date: string }>(
    `select work_date from mirror_month_entries where site_id = ? and work_date like ? and day_status = 'approved'
     union
     select work_date from mirror_approved_days where site_id = ? and work_date like ?`,
    [siteId, like, siteId, like],
  );
  return rows.map((r) => r.work_date);
}

/** The advances the mirror holds for a site, newest day first. Empty for anyone but the mirror's owner. */
export async function readSiteAdvances(db: DeviceDb, userId: string, siteId: string): Promise<MirroredAdvance[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{
    id: string;
    site_id: string;
    worker_id: string;
    paid_on: string;
    amount_paise: number;
    note: string | null;
    reverses_id: string | null;
  }>(
    `select id, site_id, worker_id, paid_on, amount_paise, note, reverses_id from mirror_advances
      where site_id = ? order by paid_on desc, id`,
    [siteId],
  );
  return rows.map((r) => ({
    id: r.id,
    siteId: r.site_id,
    workerId: r.worker_id,
    paidOn: r.paid_on,
    amountPaise: r.amount_paise,
    note: r.note,
    reversesId: r.reverses_id,
  }));
}

/** The cash entries the mirror holds for a site, newest day first. Empty for anyone but the mirror's owner. */
export async function readSiteCashEntries(db: DeviceDb, userId: string, siteId: string): Promise<MirroredCashEntry[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{
    id: string;
    site_id: string;
    entry_date: string;
    category: CashCategory;
    amount_paise: number;
    note: string | null;
    reverses_id: string | null;
    source: 'site' | 'office';
    head: string | null;
    quantity: number | null;
    rate_paise: number | null;
  }>(
    `select id, site_id, entry_date, category, amount_paise, note, reverses_id, source, head, quantity, rate_paise from mirror_cash_entries
      where site_id = ? order by entry_date desc, id`,
    [siteId],
  );
  return rows.map((r) => ({
    id: r.id,
    siteId: r.site_id,
    entryDate: r.entry_date,
    category: r.category,
    amountPaise: r.amount_paise,
    note: r.note,
    reversesId: r.reverses_id,
    office: r.source === 'office',
    ...expenseParts(r.head, r.quantity, r.rate_paise),
  }));
}

/** Every party the mirror holds, by name. Empty for anyone but the mirror's owner. */
export async function readParties(db: DeviceDb, userId: string): Promise<MirroredParty[]> {
  if (!(await ownedBy(db, userId))) return [];
  return db.all<MirroredParty>(`select id, org_id as "orgId", name from mirror_parties order by lower(name), id`);
}

/** The bills, payments and cancellations the mirror holds for a site, newest day first. Empty for anyone but the mirror's owner. */
export async function readSitePartyEntries(db: DeviceDb, userId: string, siteId: string): Promise<MirroredPartyEntry[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{
    id: string;
    site_id: string;
    party_id: string;
    entry_date: string;
    kind: 'bill' | 'payment';
    amount_paise: number;
    note: string | null;
    reverses_id: string | null;
  }>(
    `select id, site_id, party_id, entry_date, kind, amount_paise, note, reverses_id from mirror_party_entries
      where site_id = ? order by entry_date desc, id`,
    [siteId],
  );
  return rows.map((r) => ({
    id: r.id,
    siteId: r.site_id,
    partyId: r.party_id,
    entryDate: r.entry_date,
    kind: r.kind,
    amountPaise: r.amount_paise,
    note: r.note,
    reversesId: r.reverses_id,
  }));
}

/** The payment requests the mirror holds for a site, newest first. Empty for anyone but the mirror's owner. */
export async function readSitePaymentRequests(db: DeviceDb, userId: string, siteId: string): Promise<MirroredRequest[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{
    id: string;
    site_id: string;
    party_id: string;
    amount_paise: number;
    note: string | null;
    status: Decision;
    reason: string | null;
    requested_at: string;
    cash_entry_id: string | null;
  }>(
    `select id, site_id, party_id, amount_paise, note, status, reason, requested_at, cash_entry_id from mirror_payment_requests
      where site_id = ? order by requested_at desc, id`,
    [siteId],
  );
  return rows.map((r) => ({
    id: r.id,
    siteId: r.site_id,
    partyId: r.party_id,
    amountPaise: r.amount_paise,
    note: r.note,
    status: r.status,
    reason: r.reason,
    requestedAt: r.requested_at,
    cashEntryId: r.cash_entry_id,
  }));
}

/** Every worker the roster mirror holds for a site, once each, by name. */
export async function readSiteWorkers(db: DeviceDb, userId: string, siteId: string): Promise<RosterWorker[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<RosterRow>(
    `select worker_id, site_id, min(code) as code, min(name) as name, min(trade) as trade,
            max(contractor_id) as contractor_id, max(contractor_name) as contractor_name, max(father_name) as father_name
       from mirror_roster where site_id = ? group by worker_id, site_id order by min(name), worker_id`,
    [siteId],
  );
  return rows.map(toRosterWorker);
}

/** One worker's assignments at a site: the days they were on its roster, both ends inclusive (ADR-021 D10). */
export async function readWorkerAssignments(
  db: DeviceDb,
  userId: string,
  siteId: string,
  workerId: string,
): Promise<{ assignedOn: string; unassignedOn: string | null }[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ assigned_on: string; unassigned_on: string | null }>(
    `select assigned_on, unassigned_on from mirror_roster where site_id = ? and worker_id = ? order by assigned_on`,
    [siteId, workerId],
  );
  return rows.map((r) => ({ assignedOn: r.assigned_on, unassignedOn: r.unassigned_on }));
}

/** The Asia/Kolkata calendar day (YYYY-MM-DD) of a timestamp. India has no daylight saving. */
export function istDate(timestamp: string): string {
  // Postgres can send microseconds; trim to the milliseconds every date parser reads.
  const ms = Date.parse(timestamp.replace(/(\.\d{3})\d+/, '$1'));
  if (!Number.isFinite(ms)) throw new Error('not a timestamp');
  return new Date(ms + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

async function fetchAll<T>(
  source: MirrorSource,
  kind: MirrorKind,
  userId: string,
  pageSize: number,
  parse: (row: unknown) => T,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const got = await source.fetchPage(kind, userId, after, pageSize);
    // An empty page is the only end: a server may cap a page below what was asked
    // for, so a short page does not mean there is no more.
    if (got.length === 0) return rows;
    for (const row of got) rows.push(parse(row));
    const last: unknown = (got[got.length - 1] as Record<string, unknown> | null)?.[KEY_FIELD[kind]];
    // The cursor must move forward, or the same page would come back forever.
    if (typeof last !== 'string' || last === after) throw new PullError('bad_paging');
    after = last;
  }
  throw new PullError('bad_paging');
}

async function ownedBy(db: DeviceDb, userId: string): Promise<boolean> {
  const info = await mirrorInfo(db);
  return info !== null && info.userId === userId.toLowerCase();
}

/**
 * The month view, the advances and the cash entries are the newest sources and the only ones a missing
 * view or table can break, so they must not block the others: if one fails, the pull goes on without it and keeps
 * the old rows (ADR-053). A changed session still stops the whole pull.
 */
async function fetchOptional<T>(
  source: MirrorSource,
  kind: MirrorKind,
  userId: string,
  pageSize: number,
  parse: (row: unknown) => T,
): Promise<T[] | null> {
  try {
    return await fetchAll(source, kind, userId, pageSize, parse);
  } catch (error) {
    if (reasonOf(error) === SESSION_CHANGED) throw error;
    return null;
  }
}

async function deleteMirrors(db: DeviceDb, keepMonth = false, keepAdvances = false, keepCash = false, keepParty = false, keepRequests = false, keepWork = false, keepModules = false, keepHeads = false, keepAsks = false, keepStore = false, keepOrders = false, keepYard = false, keepBoard = false): Promise<void> {
  await db.run(`delete from mirror_sites`);
  await db.run(`delete from mirror_materials`);
  await db.run(`delete from mirror_roster`);
  await db.run(`delete from mirror_approved_days`);
  await db.run(`delete from mirror_report_status`);
  if (!keepMonth) await db.run(`delete from mirror_month_entries`);
  if (!keepAdvances) await db.run(`delete from mirror_advances`);
  if (!keepCash) await db.run(`delete from mirror_cash_entries`);
  if (!keepParty) {
    await db.run(`delete from mirror_parties`);
    await db.run(`delete from mirror_party_entries`);
  }
  if (!keepRequests) await db.run(`delete from mirror_payment_requests`);
  if (!keepWork) await db.run(`delete from mirror_work_items`);
  if (!keepModules) await db.run(`delete from mirror_modules`);
  if (!keepHeads) await db.run(`delete from mirror_expense_heads`);
  if (!keepAsks) await db.run(`delete from mirror_material_requests`);
  if (!keepStore) {
    await db.run(`delete from mirror_store_items`);
    await db.run(`delete from mirror_store_out`);
  }
  if (!keepOrders) await db.run(`delete from mirror_work_orders`);
  if (!keepYard) {
    await db.run(`delete from mirror_vehicles`);
    await db.run(`delete from mirror_fuel_stock`);
  }
  if (!keepBoard) {
    await db.run(`delete from mirror_tasks`);
    await db.run(`delete from mirror_task_comments`);
  }
  await db.run(`delete from mirror_state`);
}

function reasonOf(error: unknown): string {
  if (error instanceof SyncTransportError) return error.reason;
  if (error instanceof PullError) return error.message;
  // Anything else is a local failure; its message can name files or data.
  return 'local_error';
}

// ---- parsing: every row is checked before anything is replaced

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length === 36;
const isText = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A number, or a numeric sent as a string; never null, '' or anything else. */
function toNumber(v: unknown): number | undefined {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return isNum(n) ? n : undefined;
}

/** A numeric(…, 3) from PostgREST, as exact integer thousandths. */
function toMilli(v: unknown): number | undefined {
  const n = toNumber(v);
  return n === undefined ? undefined : Math.round(n * 1000);
}

/** A numeric(4,2) of overtime hours as exact integer hundredths. More than two decimals, or outside 0 to 8, is refused. */
function toHundredths(v: unknown): number | undefined {
  const n = toNumber(v);
  if (n === undefined) return undefined;
  const hundredths = Math.round(n * 100);
  return Math.abs(n * 100 - hundredths) < 1e-6 && hundredths >= 0 && hundredths <= 800 ? hundredths : undefined;
}

function bad(kind: MirrorKind): never {
  throw new PullError(`bad_row:${kind}`);
}

function toSite(v: unknown): MirrorSite {
  const latitude = isRow(v) ? toNumber(v.latitude) : undefined;
  const longitude = isRow(v) ? toNumber(v.longitude) : undefined;
  if (
    !isRow(v) ||
    !isId(v.id) ||
    !isId(v.org_id) ||
    !isText(v.name) ||
    !isText(v.address) ||
    latitude === undefined ||
    longitude === undefined ||
    !isNum(v.geofence_radius_m) ||
    !isText(v.status) ||
    !isSiteApproval(v.approval_status)
  ) {
    return bad('sites');
  }
  return {
    id: v.id.toLowerCase(),
    orgId: v.org_id.toLowerCase(),
    name: v.name,
    address: v.address,
    latitude,
    longitude,
    geofenceRadiusM: v.geofence_radius_m,
    status: v.status,
    approvalStatus: v.approval_status,
  };
}

function toMaterial(v: unknown): MirrorMaterial & { siteId: string } {
  if (!isRow(v) || !isId(v.material_id) || !isId(v.site_id) || !isText(v.name) || !isText(v.unit)) {
    return bad('materials');
  }
  const balanceMilli = toMilli(v.balance);
  const thresholdMilli = v.low_stock_threshold === null ? null : toMilli(v.low_stock_threshold);
  if (balanceMilli === undefined || thresholdMilli === undefined) return bad('materials');
  return {
    id: v.material_id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    name: v.name,
    unit: v.unit,
    thresholdMilli,
    balanceMilli,
  };
}

function toAssignment(v: unknown): AssignmentRow {
  if (
    !isRow(v) ||
    !isId(v.assignment_id) ||
    !isId(v.worker_id) ||
    !isId(v.site_id) ||
    !isText(v.worker_code) ||
    !isText(v.name) ||
    !isText(v.trade) ||
    !isText(v.assigned_at) ||
    !(v.unassigned_at === null || isText(v.unassigned_at))
  ) {
    return bad('roster');
  }
  const gang = v.contractor_id ?? null;
  if (gang !== null && !(isId(gang) && isText(v.contractor_name))) return bad('roster');
  const father = v.father_name ?? null;
  if (father !== null && !isText(father)) return bad('roster');
  let assignedOn: string;
  let unassignedOn: string | null;
  try {
    assignedOn = istDate(v.assigned_at);
    unassignedOn = v.unassigned_at === null ? null : istDate(v.unassigned_at);
  } catch {
    return bad('roster');
  }
  return {
    assignmentId: v.assignment_id.toLowerCase(),
    workerId: v.worker_id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    code: v.worker_code,
    name: v.name,
    trade: v.trade,
    contractorId: gang === null ? null : gang.toLowerCase(),
    contractorName: gang === null ? null : (v.contractor_name as string),
    fatherName: father,
    assignedOn,
    unassignedOn,
  };
}

/** A real calendar day (YYYY-MM-DD), not just ten characters. */
function isCalendarDay(v: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(Date.parse(`${v}T00:00:00Z`)) &&
    new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
  );
}

/** Refuses anything but a month written YYYY-MM. */
export function assertMonth(month: string): void {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('month must be YYYY-MM');
}

function toApprovedDay(v: unknown): ApprovedRow {
  if (
    !isRow(v) ||
    !isId(v.entry_id) ||
    !isId(v.site_id) ||
    !isId(v.worker_id) ||
    !isText(v.work_date) ||
    !isApprovedStatus(v.status) ||
    !isText(v.approved_at)
  ) {
    return bad('approved_days');
  }
  const overtimeHundredths = toHundredths(v.overtime_hours);
  // A timestamp Postgres could have sent.
  const dayOk = isCalendarDay(v.work_date);
  const approvedOk = Number.isFinite(Date.parse(v.approved_at.replace(/(\.\d{3})\d+/, '$1')));
  if (overtimeHundredths === undefined || !dayOk || !approvedOk) return bad('approved_days');
  return {
    entryId: v.entry_id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    workerId: v.worker_id.toLowerCase(),
    workDate: v.work_date,
    status: v.status,
    overtimeHours: overtimeHundredths / 100,
    overtimeHundredths,
    approvedAt: v.approved_at,
  };
}

function toMonthEntry(v: unknown): MonthRow {
  if (
    !isRow(v) ||
    !isId(v.entry_id) ||
    !isId(v.site_id) ||
    !isId(v.worker_id) ||
    !isText(v.work_date) ||
    !isApprovedStatus(v.status) ||
    !isDayStatus(v.day_status)
  ) {
    return bad('month_entries');
  }
  const overtimeHundredths = toHundredths(v.overtime_hours);
  if (overtimeHundredths === undefined || !isCalendarDay(v.work_date)) return bad('month_entries');
  return {
    entryId: v.entry_id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    workerId: v.worker_id.toLowerCase(),
    workDate: v.work_date,
    status: v.status,
    overtimeHours: overtimeHundredths / 100,
    overtimeHundredths,
    dayStatus: v.day_status,
  };
}

function toMirroredAdvance(v: unknown): MirroredAdvance {
  if (
    !isRow(v) ||
    !isId(v.id) ||
    !isId(v.site_id) ||
    !isId(v.worker_id) ||
    !isText(v.paid_on) ||
    !isCalendarDay(v.paid_on) ||
    !isNum(v.amount_paise) ||
    !Number.isSafeInteger(v.amount_paise) ||
    v.amount_paise <= 0 ||
    !(v.note === null || isText(v.note)) ||
    !(v.reverses_id === null || isId(v.reverses_id))
  ) {
    return bad('advances');
  }
  return {
    id: v.id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    workerId: v.worker_id.toLowerCase(),
    paidOn: v.paid_on,
    amountPaise: v.amount_paise,
    note: v.note,
    reversesId: v.reverses_id === null ? null : v.reverses_id.toLowerCase(),
  };
}

export interface MirroredParty {
  id: string;
  orgId: string;
  name: string;
}

export interface MirroredPartyEntry {
  id: string;
  siteId: string;
  partyId: string;
  /** Asia/Kolkata calendar day. */
  entryDate: string;
  kind: 'bill' | 'payment';
  amountPaise: number;
  note: string | null;
  reversesId: string | null;
}

function toMirroredParty(v: unknown): MirroredParty {
  if (!isRow(v) || !isId(v.id) || !isId(v.org_id) || !isText(v.name) || v.name.trim() === '') return bad('parties');
  return { id: v.id.toLowerCase(), orgId: v.org_id.toLowerCase(), name: v.name };
}

function toMirroredPartyEntry(v: unknown): MirroredPartyEntry {
  if (
    !isRow(v) ||
    !isId(v.id) ||
    !isId(v.site_id) ||
    !isId(v.party_id) ||
    !isText(v.entry_date) ||
    !isCalendarDay(v.entry_date) ||
    !(v.kind === 'bill' || v.kind === 'payment') ||
    !isNum(v.amount_paise) ||
    !Number.isSafeInteger(v.amount_paise) ||
    v.amount_paise <= 0 ||
    !(v.note === null || isText(v.note)) ||
    !(v.reverses_id === null || isId(v.reverses_id))
  ) {
    return bad('party_entries');
  }
  return {
    id: v.id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    partyId: v.party_id.toLowerCase(),
    entryDate: v.entry_date,
    kind: v.kind,
    amountPaise: v.amount_paise,
    note: v.note,
    reversesId: v.reverses_id === null ? null : v.reverses_id.toLowerCase(),
  };
}

export interface MirroredRequest {
  id: string;
  siteId: string;
  partyId: string;
  amountPaise: number;
  note: string | null;
  /** The office's decision. */
  status: Decision;
  /** Why it was declined. */
  reason: string | null;
  requestedAt: string;
  /** The cash entry that paid it. Only Undo reverses that one, so the cash screen offers no Cancel. */
  cashEntryId: string | null;
}

function toMirroredRequest(v: unknown): MirroredRequest {
  if (
    !isRow(v) ||
    !isId(v.id) ||
    !isId(v.site_id) ||
    !isId(v.party_id) ||
    !isNum(v.amount_paise) ||
    !Number.isSafeInteger(v.amount_paise) ||
    v.amount_paise <= 0 ||
    !(v.note === null || isText(v.note)) ||
    !(v.status === 'pending' || v.status === 'paid' || v.status === 'declined' || v.status === 'undone') ||
    !(v.reason === null || isText(v.reason)) ||
    !isText(v.requested_at) ||
    !(v.cash_entry_id === null || isId(v.cash_entry_id))
  ) {
    return bad('payment_requests');
  }
  return {
    id: v.id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    partyId: v.party_id.toLowerCase(),
    amountPaise: v.amount_paise,
    note: v.note,
    status: v.status,
    reason: v.reason,
    requestedAt: v.requested_at,
    cashEntryId: v.cash_entry_id === null ? null : v.cash_entry_id.toLowerCase(),
  };
}

function toMirroredCashEntry(v: unknown): MirroredCashEntry {
  if (
    !isRow(v) ||
    !isId(v.id) ||
    !isId(v.site_id) ||
    !isText(v.entry_date) ||
    !isCalendarDay(v.entry_date) ||
    !isCashCategory(v.category) ||
    !isNum(v.amount_paise) ||
    !Number.isSafeInteger(v.amount_paise) ||
    v.amount_paise <= 0 ||
    !(v.note === null || isText(v.note)) ||
    !(v.reverses_id === null || isId(v.reverses_id)) ||
    !(v.source === 'site' || v.source === 'office')
  ) {
    return bad('cash_entries');
  }
  return {
    id: v.id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    entryDate: v.entry_date,
    category: v.category,
    amountPaise: v.amount_paise,
    note: v.note,
    reversesId: v.reverses_id === null ? null : v.reverses_id.toLowerCase(),
    office: v.source === 'office',
    ...expenseParts(v.head, v.quantity, v.rate_paise),
  };
}

/** The expense fields of a cash row, left out of an entry that is not an expense. */
function expenseParts(head: unknown, quantity: unknown, ratePaise: unknown): { head?: string; quantity?: number; ratePaise?: number } {
  if (!isText(head)) return {};
  return { head, ...(isNum(quantity) && isNum(ratePaise) ? { quantity, ratePaise } : {}) };
}

export interface ExpenseHead {
  id: string;
  orgId: string;
  name: string;
}

export interface MirroredAsk {
  id: string;
  siteId: string;
  materialId: string;
  quantityMilli: number;
  note: string | null;
  neededBy: string | null;
  status: 'pending' | 'approved' | 'sent' | 'rejected';
  reason: string | null;
  requestedAt: string;
  /** A receipt is linked to it (#476). */
  received: boolean;
}

const ASK_STATUSES = ['pending', 'approved', 'sent', 'rejected'] as const;

function toMirroredAsk(v: unknown): MirroredAsk {
  if (!isRow(v) || !isId(v.id) || !isId(v.site_id) || !isId(v.material_id) || !isText(v.requested_at)) return bad('material_requests');
  const status = ASK_STATUSES.find((x) => x === v.status);
  const quantity = Number(v.quantity);
  if (!status || !Number.isFinite(quantity)) return bad('material_requests');
  const textOrNull = (x: unknown) => (isText(x) ? x : null);
  return {
    id: v.id,
    siteId: v.site_id,
    materialId: v.material_id,
    quantityMilli: Math.round(quantity * 1000),
    note: textOrNull(v.note),
    neededBy: textOrNull(v.needed_by),
    status,
    reason: textOrNull(v.reason),
    requestedAt: v.requested_at,
    received: Array.isArray(v.material_request_receipts) && v.material_request_receipts.length > 0,
  };
}

/** The site's material requests as of the last pull, newest first. */
export async function readMirroredAsks(db: DeviceDb, userId: string, siteId: string): Promise<MirroredAsk[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ id: string; material_id: string; quantity_milli: number; note: string | null; needed_by: string | null; status: MirroredAsk['status']; reason: string | null; requested_at: string; received: number }>(
    `select id, material_id, quantity_milli, note, needed_by, status, reason, requested_at, received
       from mirror_material_requests where site_id = ? order by requested_at desc, id`,
    [siteId],
  );
  return rows.map((r) => ({
    id: r.id,
    siteId,
    materialId: r.material_id,
    quantityMilli: r.quantity_milli,
    note: r.note,
    neededBy: r.needed_by,
    status: r.status,
    reason: r.reason,
    requestedAt: r.requested_at,
    received: r.received === 1,
  }));
}

function toExpenseHead(v: unknown): ExpenseHead {
  if (!isRow(v) || !isId(v.id) || !isId(v.org_id) || !isText(v.name)) return bad('expense_heads');
  return { id: v.id.toLowerCase(), orgId: v.org_id.toLowerCase(), name: v.name };
}

/** The owner's own heads for one organisation, by name. Empty for anyone but the mirror's owner. */
export async function readExpenseHeads(db: DeviceDb, userId: string, orgId: string | null): Promise<string[]> {
  if (orgId === null || !(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ name: string }>(`select name from mirror_expense_heads where org_id = ? order by name`, [orgId]);
  return rows.map((r) => r.name);
}

const nonBlank = (text: string | null): string | null => (text === null || text.trim() === '' ? null : text);

function toReportStatus(v: unknown): ReportStatus {
  if (
    !isRow(v) ||
    !isId(v.id) ||
    !isId(v.site_id) ||
    !isText(v.report_date) ||
    !isReportServerStatus(v.status) ||
    !(v.review_note === null || isText(v.review_note)) ||
    !(v.reviewed_at === null || isText(v.reviewed_at)) ||
    !(v.headcount === null || (typeof v.headcount === 'number' && Number.isInteger(v.headcount))) ||
    !(v.work_done === null || isText(v.work_done)) ||
    !(v.blockers === null || isText(v.blockers)) ||
    !(v.next_day_plan === null || isText(v.next_day_plan)) ||
    typeof v.serious_blocker !== 'boolean' ||
    typeof v.safety_incident !== 'boolean' ||
    !(v.work_quantities === undefined || v.work_quantities === null || isQuantities(v.work_quantities))
  ) {
    return bad('report_status');
  }
  const dayOk = isCalendarDay(v.report_date);
  const reviewedOk = v.reviewed_at === null || Number.isFinite(Date.parse(v.reviewed_at.replace(/(\.\d{3})\d+/, '$1')));
  if (!dayOk || !reviewedOk) return bad('report_status');
  return {
    id: v.id.toLowerCase(),
    siteId: v.site_id.toLowerCase(),
    reportDate: v.report_date,
    status: v.status,
    reviewNote: nonBlank(v.review_note),
    reviewedAt: v.reviewed_at,
    headcount: v.headcount,
    workDone: nonBlank(v.work_done),
    blockers: nonBlank(v.blockers),
    nextDayPlan: nonBlank(v.next_day_plan),
    seriousBlocker: v.serious_blocker,
    safetyIncident: v.safety_incident,
    work: v.work_quantities ?? {},
  };
}

function toWorkItem(v: unknown): WorkItem {
  if (!isRow(v) || !isId(v.id) || !isId(v.site_id) || !isText(v.name) || !isText(v.unit) || typeof v.closed !== 'boolean') {
    return bad('work_items');
  }
  return { id: v.id.toLowerCase(), siteId: v.site_id.toLowerCase(), name: v.name, unit: v.unit, closed: v.closed };
}

export interface MirroredStoreItem {
  id: string;
  siteId: string;
  name: string;
  minQuantity: number;
  /** As the server held it at the last pull. */
  inStock: number;
}

export interface MirroredStoreOut {
  issueId: string;
  siteId: string;
  itemId: string;
  itemName: string;
  holderName: string;
  issuedOn: string;
  dueOn: string | null;
  /** How many of that issue are still out. */
  quantity: number;
}

function toStoreItem(v: unknown): MirroredStoreItem {
  if (!isRow(v) || !isId(v.item_id) || !isId(v.site_id) || !isText(v.name) || !isNum(v.min_quantity) || !isNum(v.in_stock)) return bad('store_items');
  return { id: v.item_id, siteId: v.site_id, name: v.name, minQuantity: v.min_quantity, inStock: v.in_stock };
}

function toStoreOut(v: unknown): MirroredStoreOut {
  if (
    !isRow(v) || !isId(v.issue_id) || !isId(v.site_id) || !isId(v.item_id) || !isText(v.item_name) ||
    !isText(v.holder_name) || !isText(v.issued_on) || !isNum(v.out_quantity)
  ) {
    return bad('store_out');
  }
  return {
    issueId: v.issue_id,
    siteId: v.site_id,
    itemId: v.item_id,
    itemName: v.item_name,
    holderName: v.holder_name,
    issuedOn: v.issued_on,
    dueOn: isText(v.due_on) ? v.due_on : null,
    quantity: v.out_quantity,
  };
}

export async function readStoreItems(db: DeviceDb, userId: string, siteId: string): Promise<MirroredStoreItem[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ id: string; name: string; min_quantity: number; in_stock: number }>(
    `select id, name, min_quantity, in_stock from mirror_store_items where site_id = ? order by name, id`,
    [siteId],
  );
  return rows.map((r) => ({ id: r.id, siteId, name: r.name, minQuantity: r.min_quantity, inStock: r.in_stock }));
}

export async function readStoreOut(db: DeviceDb, userId: string, siteId: string): Promise<MirroredStoreOut[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ issue_id: string; item_id: string; item_name: string; holder_name: string; issued_on: string; due_on: string | null; quantity: number }>(
    `select issue_id, item_id, item_name, holder_name, issued_on, due_on, quantity
       from mirror_store_out where site_id = ? order by issued_on, issue_id`,
    [siteId],
  );
  return rows.map((r) => ({
    issueId: r.issue_id,
    siteId,
    itemId: r.item_id,
    itemName: r.item_name,
    holderName: r.holder_name,
    issuedOn: r.issued_on,
    dueOn: r.due_on,
    quantity: r.quantity,
  }));
}

export interface MirroredWorkOrder {
  id: string;
  siteId: string;
  /** The subcontractor's name. */
  name: string;
  workType: string;
  unit: string;
  quantityMilli: number;
  /** As the server held it at the last pull. */
  doneMilli: number;
}

function toWorkOrder(v: unknown): MirroredWorkOrder {
  if (!isRow(v) || !isId(v.id) || !isId(v.site_id) || !isText(v.subcontractor_name) || !isText(v.work_type) || !isText(v.unit) || !isNum(v.quantity) || !isNum(v.done_quantity)) {
    return bad('work_orders');
  }
  return {
    id: v.id,
    siteId: v.site_id,
    name: v.subcontractor_name,
    workType: v.work_type,
    unit: v.unit,
    quantityMilli: Math.round(v.quantity * 1000),
    doneMilli: Math.round(v.done_quantity * 1000),
  };
}

export async function readWorkOrders(db: DeviceDb, userId: string, siteId: string): Promise<MirroredWorkOrder[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ id: string; name: string; work_type: string; unit: string; quantity_milli: number; done_milli: number }>(
    `select id, name, work_type, unit, quantity_milli, done_milli from mirror_work_orders where site_id = ? order by name, work_type, id`,
    [siteId],
  );
  return rows.map((r) => ({ id: r.id, siteId, name: r.name, workType: r.work_type, unit: r.unit, quantityMilli: r.quantity_milli, doneMilli: r.done_milli }));
}

export interface MirroredVehicle {
  id: string;
  siteId: string;
  name: string;
  number: string | null;
  rateUnit: 'day' | 'hour';
  meter: 'km' | 'hour';
}

/** A site's fuel as the server held it at the last pull, in hundredths of a litre. */
export interface MirroredFuelStock {
  siteId: string;
  inCenti: number;
  outCenti: number;
}

function toVehicle(v: unknown): MirroredVehicle {
  if (!isRow(v) || !isId(v.id) || !isId(v.site_id) || !isText(v.name) || (v.rate_unit !== 'day' && v.rate_unit !== 'hour') || (v.meter !== 'km' && v.meter !== 'hour')) {
    return bad('vehicles');
  }
  return { id: v.id, siteId: v.site_id, name: v.name, number: isText(v.number) ? v.number : null, rateUnit: v.rate_unit, meter: v.meter };
}

function toFuelStock(v: unknown): MirroredFuelStock {
  if (!isRow(v) || !isId(v.site_id) || !isNum(v.in_litres) || !isNum(v.out_litres)) return bad('fuel_stock');
  return { siteId: v.site_id, inCenti: Math.round(v.in_litres * 100), outCenti: Math.round(v.out_litres * 100) };
}

export async function readVehicles(db: DeviceDb, userId: string, siteId: string): Promise<MirroredVehicle[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ id: string; name: string; number: string | null; rate_unit: 'day' | 'hour'; meter: 'km' | 'hour' }>(
    `select id, name, number, rate_unit, meter from mirror_vehicles where site_id = ? order by name, id`,
    [siteId],
  );
  return rows.map((r) => ({ id: r.id, siteId, name: r.name, number: r.number, rateUnit: r.rate_unit, meter: r.meter }));
}

export async function readFuelStock(db: DeviceDb, userId: string, siteId: string): Promise<MirroredFuelStock> {
  const none = { siteId, inCenti: 0, outCenti: 0 };
  if (!(await ownedBy(db, userId))) return none;
  const [row] = await db.all<{ in_centi: number; out_centi: number }>(`select in_centi, out_centi from mirror_fuel_stock where site_id = ?`, [siteId]);
  return row ? { siteId, inCenti: row.in_centi, outCenti: row.out_centi } : none;
}

// ---- team tasks (#481)

export interface MirroredTask {
  id: string;
  siteId: string;
  title: string;
  dueOn: string;
  doneAt: string | null;
}

export interface MirroredTaskComment {
  id: string;
  taskId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

function toTask(v: unknown): MirroredTask {
  if (!isRow(v) || !isId(v.id) || !isId(v.site_id) || !isText(v.title) || !isText(v.due_on) || !(v.done_at === null || isText(v.done_at))) {
    return bad('tasks');
  }
  return { id: v.id, siteId: v.site_id, title: v.title, dueOn: v.due_on, doneAt: v.done_at };
}

function toTaskComment(v: unknown): MirroredTaskComment {
  if (!isRow(v) || !isId(v.id) || !isId(v.task_id) || !isId(v.author_id) || !isText(v.body) || !isText(v.created_at)) {
    return bad('task_comments');
  }
  return { id: v.id, taskId: v.task_id, authorId: v.author_id, body: v.body, createdAt: v.created_at };
}

/** The site's tasks this user can see, the oldest due date first. */
export async function readTasks(db: DeviceDb, userId: string, siteId: string): Promise<MirroredTask[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ id: string; title: string; due_on: string; done_at: string | null }>(
    `select id, title, due_on, done_at from mirror_tasks where site_id = ? order by due_on, title, id`,
    [siteId],
  );
  return rows.map((r) => ({ id: r.id, siteId, title: r.title, dueOn: r.due_on, doneAt: r.done_at }));
}

/** The comments on that site's tasks, oldest first. */
export async function readTaskComments(db: DeviceDb, userId: string, siteId: string): Promise<MirroredTaskComment[]> {
  if (!(await ownedBy(db, userId))) return [];
  const rows = await db.all<{ id: string; task_id: string; author_id: string; body: string; created_at: string }>(
    `select c.id, c.task_id, c.author_id, c.body, c.created_at from mirror_task_comments c
       join mirror_tasks t on t.id = c.task_id
      where t.site_id = ?
      order by c.created_at, c.id`,
    [siteId],
  );
  return rows.map((r) => ({ id: r.id, taskId: r.task_id, authorId: r.author_id, body: r.body, createdAt: r.created_at }));
}

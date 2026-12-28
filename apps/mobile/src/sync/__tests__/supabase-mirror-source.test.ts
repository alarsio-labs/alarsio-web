import type { SupabaseClient } from '@supabase/supabase-js';

import { SESSION_CHANGED, SyncTransportError } from '../sender';
import { REPORT_LOOKBACK_DAYS, ROSTER_LOOKBACK_DAYS, supabaseMirrorSource } from '../supabase-mirror-source';

const USER_A = '11111111-0000-4000-8000-00000000000a';
const USER_B = '22222222-0000-4000-8000-00000000000b';

type FakeSession = { user: { id: string }; access_token: string } | null;

/** Records every builder call; resolves to `result` when awaited. */
function fakeClient(session: FakeSession, result: { data: unknown; error: unknown } = { data: [], error: null }) {
  const calls: [string, unknown[]][] = [];
  const from = jest.fn((table: string) => {
    calls.push(['from', [table]]);
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'order', 'limit', 'gt', 'gte', 'neq', 'eq', 'or', 'setHeader']) {
      builder[method] = (...args: unknown[]) => {
        calls.push([method, args]);
        return builder;
      };
    }
    builder.then = (resolve: (v: unknown) => unknown) => resolve(result);
    return builder;
  });
  const client = { auth: { getSession: async () => ({ data: { session } }) }, from };
  return { client: client as unknown as SupabaseClient, from, calls };
}

const call = (calls: [string, unknown[]][], method: string) => calls.find((c) => c[0] === method)?.[1];
const all = (calls: [string, unknown[]][], method: string) => calls.filter((c) => c[0] === method).map((c) => c[1]);

describe('moduleOn (ADR-092)', () => {
  const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';
  const ask = (session: FakeSession, answer: { data: unknown; error: unknown }) => {
    const setHeader = jest.fn(async () => answer);
    const rpc = jest.fn(() => ({ setHeader }));
    const client = { auth: { getSession: async () => ({ data: { session } }) }, rpc } as unknown as SupabaseClient;
    return { result: supabaseMirrorSource(client).moduleOn!(USER_A, ORG, 'material_requests'), rpc, setHeader };
  };
  const signedInA = { user: { id: USER_A }, access_token: 'token-a' };

  it('asks the published function with this session, and only true means on', async () => {
    const { result, rpc, setHeader } = ask(signedInA, { data: true, error: null });
    expect(await result).toBe(true);
    expect(rpc).toHaveBeenCalledWith('module_enabled', { p_org_id: ORG, p_module: 'material_requests' });
    expect(setHeader).toHaveBeenCalledWith('Authorization', 'Bearer token-a');
    for (const data of [false, null]) expect(await ask(signedInA, { data, error: null }).result).toBe(false);
  });

  it('throws a fixed reason on an error, and never asks for another user', async () => {
    await expect(ask(signedInA, { data: null, error: { code: 'PGRST202' } }).result).rejects.toMatchObject({ reason: 'server:PGRST202' });
    const other = ask({ user: { id: USER_B }, access_token: 'token-b' }, { data: true, error: null });
    await expect(other.result).rejects.toMatchObject({ reason: SESSION_CHANGED });
    expect(other.rpc).not.toHaveBeenCalled();
  });
});

describe('supabaseMirrorSource (#49)', () => {
  const signedInA = { user: { id: USER_A }, access_token: 'token-a' };
  const NOW = new Date('2026-10-20T08:00:00.000Z'); // 13:30 IST on the 20th

  it('reads sites through the published site_details view, without archived or unapproved ones', async () => {
    const { client, calls } = fakeClient(signedInA, { data: [{ id: 'x' }], error: null });

    expect(await supabaseMirrorSource(client).fetchPage('sites', USER_A, null, 1000)).toEqual([{ id: 'x' }]);

    // Never the `sites` table: ARCHITECTURE rule 4 (Sites publishes this view, ADR-028).
    expect(call(calls, 'from')).toEqual(['site_details']);
    // org_id: every Attendance payload names the organisation (#79).
    expect(call(calls, 'select')).toEqual(['id, org_id, name, address, status, latitude, longitude, geofence_radius_m, approval_status']);
    expect(calls.filter(([method]) => method === 'neq').map(([, args]) => args)).toEqual([
      ['status', 'archived'],
      ['approval_status', 'rejected'], // ADR-062
    ]);
    expect(call(calls, 'order')).toEqual(['id']);
    expect(call(calls, 'limit')).toEqual([1000]);
    expect(call(calls, 'gt')).toBeUndefined(); // the first page has no cursor
    expect(call(calls, 'setHeader')).toEqual(['Authorization', 'Bearer token-a']);
  });

  it('continues after the last key it was given, rather than from an offset', async () => {
    const { client, calls } = fakeClient(signedInA);
    await supabaseMirrorSource(client).fetchPage('sites', USER_A, 'abc-key', 1000);

    expect(call(calls, 'gt')).toEqual(['id', 'abc-key']);
    expect(call(calls, 'order')).toEqual(['id']);
    expect(call(calls, 'range')).toBeUndefined();
  });

  it('reads balances from material_balances, never the ledger', async () => {
    const { client, calls } = fakeClient(signedInA);
    await supabaseMirrorSource(client).fetchPage('materials', USER_A, 'm-key', 500);

    expect(call(calls, 'from')).toEqual(['material_balances']);
    expect(call(calls, 'select')).toEqual(['material_id, site_id, name, unit, low_stock_threshold, balance']);
    expect(call(calls, 'gt')).toEqual(['material_id', 'm-key']);
    expect(call(calls, 'order')).toEqual(['material_id']);
    expect(call(calls, 'limit')).toEqual([500]);
  });

  it('reads the roster as ADR-021 D10 needs it: active workers, open or recently closed, no phone or rate', async () => {
    const { client, calls } = fakeClient(signedInA);
    await supabaseMirrorSource(client, { now: () => NOW }).fetchPage('roster', USER_A, null, 1000);

    expect(call(calls, 'from')).toEqual(['worker_roster']);
    const columns = String(call(calls, 'select')?.[0]);
    expect(columns).toBe('assignment_id, worker_id, site_id, worker_code, name, trade, assigned_at, unassigned_at, contractor_id, contractor_name, father_name');
    expect(columns).not.toMatch(/phone|rate/);
    expect(call(calls, 'eq')).toEqual(['status', 'active']);
    expect(call(calls, 'order')).toEqual(['assignment_id']);

    // Open, or closed on or after the first IST day of the window: 7 days before the
    // 20th is the 13th, which starts at 18:30 UTC on the 12th.
    expect(ROSTER_LOOKBACK_DAYS).toBe(7);
    expect(all(calls, 'or')).toEqual([['unassigned_at.is.null,unassigned_at.gte.2026-10-12T18:30:00.000Z']]);
  });

  it('reads approved days from the view Attendance publishes, paged by entry id, in the roster window (ADR-049)', async () => {
    const { client, calls } = fakeClient(signedInA);
    await supabaseMirrorSource(client, { now: () => NOW }).fetchPage('approved_days', USER_A, 'e-key', 500);

    // Never attendance_entries or attendance_days: ARCHITECTURE rule 4 (Attendance publishes this view, ADR-032).
    expect(call(calls, 'from')).toEqual(['approved_attendance_days']);
    const columns = String(call(calls, 'select')?.[0]);
    expect(columns).toBe('entry_id, site_id, worker_id, work_date, status, overtime_hours, approved_at');
    expect(columns).not.toMatch(/approved_by|org_id|note/);
    expect(call(calls, 'gt')).toEqual(['entry_id', 'e-key']);
    expect(call(calls, 'order')).toEqual(['entry_id']);
    expect(call(calls, 'limit')).toEqual([500]);
    expect(call(calls, 'setHeader')).toEqual(['Authorization', 'Bearer token-a']);
    // Today and 7 days back, as Asia/Kolkata days: the 13th is in, the 12th is out.
    expect(call(calls, 'gte')).toEqual(['work_date', '2026-10-13']);
  });

  it('opens the approved-days window on the Asia/Kolkata day, not the UTC one', async () => {
    const { client, calls } = fakeClient(signedInA);
    // 19:00 UTC on the 20th is 00:30 IST on the 21st, so the window opens on the 14th.
    await supabaseMirrorSource(client, { now: () => new Date('2026-10-20T19:00:00.000Z') }).fetchPage(
      'approved_days',
      USER_A,
      null,
      1000,
    );

    expect(call(calls, 'gte')).toEqual(['work_date', '2026-10-14']);
    expect(call(calls, 'gt')).toBeUndefined();
  });

  it('reads advances from the worker_advance_lines view, paged by id, from the first day of last month (ADR-054)', async () => {
    const { client, calls } = fakeClient(signedInA);
    await supabaseMirrorSource(client, { now: () => NOW }).fetchPage('advances', USER_A, 'a-key', 500);

    expect(call(calls, 'from')).toEqual(['worker_advance_lines']);
    expect(String(call(calls, 'select')?.[0])).toBe('id, site_id, worker_id, paid_on, amount_paise, note, reverses_id');
    expect(call(calls, 'gt')).toEqual(['id', 'a-key']);
    expect(call(calls, 'order')).toEqual(['id']);
    expect(call(calls, 'gte')).toEqual(['paid_on', '2026-09-01']);
  });

  it('reads cash entries from cash_entries, paged by id, from the first day of last month (ADR-058)', async () => {
    const { client, calls } = fakeClient(signedInA);
    await supabaseMirrorSource(client, { now: () => NOW }).fetchPage('cash_entries', USER_A, 'c-key', 500);

    expect(call(calls, 'from')).toEqual(['cash_entries']);
    expect(String(call(calls, 'select')?.[0])).toBe('id, site_id, entry_date, category, amount_paise, note, reverses_id, source, head, quantity, rate_paise');
    expect(call(calls, 'gt')).toEqual(['id', 'c-key']);
    expect(call(calls, 'order')).toEqual(['id']);
    expect(call(calls, 'gte')).toEqual(['entry_date', '2026-09-01']);
  });

  it('reads every party, and every bill with no date window, each paged by id (ADR-085)', async () => {
    const parties = fakeClient(signedInA);
    await supabaseMirrorSource(parties.client, { now: () => NOW }).fetchPage('parties', USER_A, 'p-key', 500);
    expect(call(parties.calls, 'from')).toEqual(['party_directory']);
    expect(String(call(parties.calls, 'select')?.[0])).toBe('id, org_id, name');
    expect(call(parties.calls, 'gt')).toEqual(['id', 'p-key']);
    expect(call(parties.calls, 'order')).toEqual(['id']);

    const entries = fakeClient(signedInA);
    await supabaseMirrorSource(entries.client, { now: () => NOW }).fetchPage('party_entries', USER_A, null, 500);
    expect(call(entries.calls, 'from')).toEqual(['party_ledger_lines']);
    expect(String(call(entries.calls, 'select')?.[0])).toBe('id, site_id, party_id, entry_date, kind, amount_paise, note, reverses_id');
    expect(call(entries.calls, 'gte')).toBeUndefined(); // a balance is the whole account
    expect(call(entries.calls, 'order')).toEqual(['id']);
  });

  it('reads payment requests from the view, with the cash entry that paid each (ADR-085)', async () => {
    const { client, calls } = fakeClient(signedInA);
    await supabaseMirrorSource(client, { now: () => NOW }).fetchPage('payment_requests', USER_A, null, 500);
    expect(call(calls, 'from')).toEqual(['payment_request_status']);
    expect(String(call(calls, 'select')?.[0])).toContain('cash_entry_id');
  });

  it("reads only the signed-in author's report statuses, from Daily Reporting's view, for two weeks (ADR-051)", async () => {
    const { client, calls } = fakeClient(signedInA);
    await supabaseMirrorSource(client, { now: () => NOW }).fetchPage('report_status', USER_A, 'r-key', 500);

    // Never daily_reports: ARCHITECTURE rule 4 (Daily Reporting publishes this view, ADR-025).
    expect(call(calls, 'from')).toEqual(['daily_report_status']);
    // Only what the phone shows: no headcount, blockers or reviewer.
    expect(call(calls, 'select')).toEqual([
      'id, site_id, report_date, status, review_note, reviewed_at, headcount, blockers, serious_blocker, safety_incident, work_done, next_day_plan, work_quantities',
    ]);
    // RLS also shows a manager other people's reports; the phone keeps only its author's.
    expect(call(calls, 'eq')).toEqual(['author_id', USER_A]);
    expect(REPORT_LOOKBACK_DAYS).toBe(14);
    expect(call(calls, 'gte')).toEqual(['report_date', '2026-10-06']);
    expect(call(calls, 'gt')).toEqual(['id', 'r-key']);
    expect(call(calls, 'order')).toEqual(['id']);
  });

  it('refuses, without querying, when someone else or no one is signed in', async () => {
    for (const session of [{ user: { id: USER_B }, access_token: 'token-b' }, null]) {
      const { client, from } = fakeClient(session);
      const page = supabaseMirrorSource(client).fetchPage('sites', USER_A, null, 1000);
      await expect(page).rejects.toBeInstanceOf(SyncTransportError);
      await expect(page).rejects.toMatchObject({ reason: SESSION_CHANGED });
      expect(from).not.toHaveBeenCalled();
    }
  });

  it('turns a query error into a reason code', async () => {
    const { client } = fakeClient(signedInA, { data: null, error: { code: '42501' } });
    await expect(supabaseMirrorSource(client).fetchPage('sites', USER_A, null, 1000)).rejects.toMatchObject({
      reason: 'server:42501',
    });
  });

  it("reports the stored session's user", async () => {
    expect(await supabaseMirrorSource(fakeClient(signedInA).client).currentUserId()).toBe(USER_A);
    expect(await supabaseMirrorSource(fakeClient(null).client).currentUserId()).toBeNull();
  });
});

import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchOwnerToday, istToday } from '../owner-today';

const USER = '11111111-0000-4000-8000-00000000000a';
type Result = { data: unknown; error: { message: string } | null; count?: number | null };
type Answer = Result | ((filters: Record<string, unknown>) => Result);

// A fake client: each table answers with its result, and every filter is recorded.
function fake(tables: Record<string, Answer>) {
  const calls: { table: string; filters: Record<string, unknown> }[] = [];
  const client = {
    from(table: string) {
      const call = { table, filters: {} as Record<string, unknown> };
      calls.push(call);
      const q: Record<string, unknown> = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (col: string, v: unknown) => ((call.filters[col] = v), q),
        in: (col: string, v: unknown) => ((call.filters[col] = v), q),
        range: (from: number, to: number) => ((call.filters.range = [from, to]), q),
        lte: (col: string, v: unknown) => ((call.filters[col] = v), q),
        gt: (col: string, v: unknown) => ((call.filters[col] = v), q),
        then: (resolve: (r: Result) => unknown) => {
          const answer = tables[table] ?? { data: [], error: null, count: 0 };
          return resolve(typeof answer === 'function' ? answer(call.filters) : answer);
        },
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

const ok = (data: unknown): Result => ({ data, error: null });
const owner = ok([{ org_id: 'org-1' }]);
// site_exceptions answers one page of rows and the exact total, as PostgREST does.
const exceptions = (bySite: Record<string, number>, maxRows = 1000): Answer => {
  const rows = Object.entries(bySite).flatMap(([site_id, n]) => Array.from({ length: n }, () => ({ site_id })));
  return (f) => {
    const [from, to] = f.range as [number, number];
    return { data: rows.slice(from, Math.min(to + 1, from + maxRows)), error: null, count: rows.length };
  };
};
const NOW = new Date('2026-12-08T20:00:00Z'); // 01:30 on the 9th in India

describe('istToday', () => {
  it('uses the India calendar day, not the phone zone', () => {
    expect(istToday(NOW)).toBe('2026-12-09');
    expect(istToday(new Date('2026-12-08T10:00:00Z'))).toBe('2026-12-08');
  });
});

describe('fetchOwnerToday', () => {
  it('is null for a user who owns no company, and reads no site', async () => {
    const { client, calls } = fake({ memberships: ok([]) });
    expect(await fetchOwnerToday(client, USER, NOW)).toBeNull();
    expect(calls.map((c) => c.table)).toEqual(['memberships']);
  });

  it('asks only for the owner and project manager memberships of this user, and the views for that day', async () => {
    const { client, calls } = fake({
      memberships: owner,
      site_details: ok([{ id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' }]),
    });
    await fetchOwnerToday(client, USER, NOW);
    expect(calls[0]?.filters).toEqual({ user_id: USER, role: ['owner', 'project_manager'] });
    expect(calls.find((c) => c.table === 'daily_report_status')?.filters).toEqual({ org_id: ['org-1'], report_date: '2026-12-09' });
    expect(calls.find((c) => c.table === 'site_exceptions')?.filters).toEqual({ org_id: ['org-1'], exception_date: '2026-12-09', range: [0, 999] });
  });

  it('builds a row per active site: filed, flagged, not filed, and attendance items', async () => {
    const { client } = fake({
      memberships: owner,
      site_details: ok([
        { id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' },
        { id: 's2', name: 'Beta', status: 'active', approval_status: 'approved' },
        { id: 's3', name: 'Gamma', status: 'active', approval_status: 'approved' },
        { id: 's4', name: 'Old', status: 'archived', approval_status: 'approved' },
      ]),
      daily_report_status: ok([
        { site_id: 's1', status: 'reviewed', flagged: false },
        { site_id: 's3', status: 'submitted', flagged: true },
      ]),
      site_exceptions: exceptions({ s1: 2, s2: 1 }),
      attendance_month_entries: ok([
        { site_id: 's1', overtime_hours: 0.1 },
        { site_id: 's1', overtime_hours: 0.2 },
        { site_id: 's2', overtime_hours: 2 },
      ]),
    });
    expect(await fetchOwnerToday(client, USER, NOW)).toEqual([
      { siteId: 's3', siteName: 'Gamma', report: 'waiting', flagged: true, attention: 0, overtimeHours: 0, work: [] },
      { siteId: 's2', siteName: 'Beta', report: 'not_filed', flagged: false, attention: 1, overtimeHours: 2, work: [] },
      { siteId: 's1', siteName: 'Alpha', report: 'reviewed', flagged: false, attention: 2, overtimeHours: 0.3, work: [] },
    ]);
  });

  it('reads today\'s overtime from the published month view', async () => {
    const { client, calls } = fake({ memberships: owner });
    await fetchOwnerToday(client, USER, NOW);
    expect(calls.find((c) => c.table === 'attendance_month_entries')?.filters).toEqual({
      org_id: ['org-1'],
      work_date: '2026-12-09',
      overtime_hours: 0,
    });
  });

  it('does not list a site that is pending or rejected as not filed (B5)', async () => {
    const { client } = fake({
      memberships: owner,
      site_details: ok([
        { id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' },
        { id: 's2', name: 'Beta', status: 'active', approval_status: 'pending' },
        { id: 's3', name: 'Gamma', status: 'active', approval_status: 'rejected' },
      ]),
    });
    expect((await fetchOwnerToday(client, USER, NOW))?.map((r) => r.siteId)).toEqual(['s1']);
  });

  it('reads the attendance items of every site in one request', async () => {
    const { client, calls } = fake({
      memberships: owner,
      site_details: ok([
        { id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' },
        { id: 's2', name: 'Beta', status: 'active', approval_status: 'approved' },
      ]),
      site_exceptions: exceptions({ s1: 3, s2: 1 }),
    });
    expect((await fetchOwnerToday(client, USER, NOW))?.map((r) => [r.siteId, r.attention])).toEqual([['s1', 3], ['s2', 1]]);
    expect(calls.filter((c) => c.table === 'site_exceptions')).toHaveLength(1);
  });

  it.each([
    [1000, 3],
    [500, 5],
  ])('counts 2500 items exactly when the server returns %i rows a request (B6)', async (maxRows, requests) => {
    const { client, calls } = fake({
      memberships: owner,
      site_details: ok([{ id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' }]),
      site_exceptions: exceptions({ s1: 2500 }, maxRows),
    });
    expect((await fetchOwnerToday(client, USER, NOW))?.[0]?.attention).toBe(2500);
    expect(calls.filter((c) => c.table === 'site_exceptions')).toHaveLength(requests);
  });

  it.each([
    ['errors', { data: null, error: { message: 'offline' } }, 'offline'],
    ['comes back without a total', { data: [], error: null, count: null }, 'unreadable'],
    ['has an unreadable row', { data: [{ site_id: null }], error: null, count: 1 }, 'unreadable'],
    ['stops before the total', { data: [], error: null, count: 3 }, 'unreadable'],
    ['is over the limit', { data: [], error: null, count: 10_001 }, 'too many attendance items'],
  ])('fails when the attendance item read %s, instead of counting low', async (_, answer, message) => {
    const { client } = fake({ memberships: owner, site_exceptions: answer });
    await expect(fetchOwnerToday(client, USER, NOW)).rejects.toThrow(message);
  });

  it('shows a sent-back report as sent back, not as not filed', async () => {
    const { client } = fake({
      memberships: owner,
      site_details: ok([{ id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' }]),
      daily_report_status: ok([{ site_id: 's1', status: 'rejected', flagged: false }]),
    });
    expect((await fetchOwnerToday(client, USER, NOW))?.[0]?.report).toBe('sent_back');
  });

  it('fails when a read errors, instead of showing every site as not filed', async () => {
    const { client } = fake({
      memberships: owner,
      site_details: ok([{ id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' }]),
      daily_report_status: { data: null, error: { message: 'offline' } },
    });
    await expect(fetchOwnerToday(client, USER, NOW)).rejects.toThrow('offline');
  });

  it('fails when one report row is unreadable, instead of dropping it', async () => {
    const { client } = fake({
      memberships: owner,
      site_details: ok([{ id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' }]),
      daily_report_status: ok([{ site_id: 's1', status: 'something_new', flagged: false }]),
    });
    await expect(fetchOwnerToday(client, USER, NOW)).rejects.toThrow('unreadable');
  });

  it('fails when the membership read errors', async () => {
    const { client } = fake({ memberships: { data: null, error: { message: 'denied' } } });
    await expect(fetchOwnerToday(client, USER, NOW)).rejects.toThrow('denied');
  });
});

describe('fetchOwnerToday work progress (#437)', () => {
  const sites = ok([{ id: 's1', name: 'Alpha', status: 'active', approval_status: 'approved' }]);
  const item = { id: 'w1', site_id: 's1', name: 'Plaster', target_quantity: 1000, done_quantity: 996, behind: true };

  it('asks only for open work started by the India date, and rounds % done down', async () => {
    const { client, calls } = fake({ memberships: owner, site_details: sites, site_work_progress: ok([item]) });
    expect((await fetchOwnerToday(client, USER, NOW))?.[0]).toMatchObject({
      report: 'not_filed',
      work: [{ id: 'w1', name: 'Plaster', percent: 99, behind: true }],
    });
    expect(calls.find((c) => c.table === 'site_work_progress')?.filters).toEqual({ org_id: ['org-1'], closed: false, start_date: '2026-12-09' });
  });

  it('does not lose 1% on 29 of 100', async () => {
    const { client } = fake({ memberships: owner, site_details: sites, site_work_progress: ok([{ ...item, target_quantity: 100, done_quantity: 29 }]) });
    expect((await fetchOwnerToday(client, USER, NOW))?.[0]?.work[0]?.percent).toBe(29);
  });

  it.each([
    ['errors', { data: null, error: { message: 'offline' } }, 'offline'],
    ['has an unreadable row', ok([{ ...item, behind: null }]), 'unreadable'],
    ['is cut off at the limit', ok(Array.from({ length: 1000 }, () => item)), 'too many work items'],
  ])('fails when the work read %s, instead of saying all filled', async (_, answer, message) => {
    const { client } = fake({ memberships: owner, site_details: sites, site_work_progress: answer });
    await expect(fetchOwnerToday(client, USER, NOW)).rejects.toThrow(message);
  });
});

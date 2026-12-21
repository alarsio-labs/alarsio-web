import type { SupabaseClient } from '@supabase/supabase-js';

import { fetchOwnerToday, istToday } from '../owner-today';

const USER = '11111111-0000-4000-8000-00000000000a';
type Result = { data: unknown; error: { message: string } | null };

// A fake client: each table answers with its result, and every filter is recorded.
function fake(tables: Record<string, Result>) {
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
        then: (resolve: (r: Result) => unknown) => resolve(tables[table] ?? { data: [], error: null }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

const ok = (data: unknown): Result => ({ data, error: null });
const owner = ok([{ org_id: 'org-1' }]);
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
    const { client, calls } = fake({ memberships: owner });
    await fetchOwnerToday(client, USER, NOW);
    expect(calls[0]?.filters).toEqual({ user_id: USER, role: ['owner', 'project_manager'] });
    expect(calls.find((c) => c.table === 'daily_report_status')?.filters).toEqual({ org_id: ['org-1'], report_date: '2026-12-09' });
    expect(calls.find((c) => c.table === 'site_exceptions')?.filters).toEqual({ org_id: ['org-1'], exception_date: '2026-12-09' });
  });

  it('builds a row per active site: filed, flagged, not filed, and attendance items', async () => {
    const { client } = fake({
      memberships: owner,
      site_directory: ok([
        { id: 's1', name: 'Alpha', status: 'active' },
        { id: 's2', name: 'Beta', status: 'active' },
        { id: 's3', name: 'Gamma', status: 'active' },
        { id: 's4', name: 'Old', status: 'archived' },
      ]),
      daily_report_status: ok([
        { site_id: 's1', status: 'reviewed', flagged: false },
        { site_id: 's3', status: 'submitted', flagged: true },
      ]),
      site_exceptions: ok([{ site_id: 's1' }, { site_id: 's1' }, { site_id: 's2' }]),
    });
    expect(await fetchOwnerToday(client, USER, NOW)).toEqual([
      { siteId: 's3', siteName: 'Gamma', report: 'waiting', flagged: true, attention: 0 },
      { siteId: 's2', siteName: 'Beta', report: 'not_filed', flagged: false, attention: 1 },
      { siteId: 's1', siteName: 'Alpha', report: 'reviewed', flagged: false, attention: 2 },
    ]);
  });

  it('shows a sent-back report as sent back, not as not filed', async () => {
    const { client } = fake({
      memberships: owner,
      site_directory: ok([{ id: 's1', name: 'Alpha', status: 'active' }]),
      daily_report_status: ok([{ site_id: 's1', status: 'rejected', flagged: false }]),
    });
    expect((await fetchOwnerToday(client, USER, NOW))?.[0]?.report).toBe('sent_back');
  });

  it('fails when a read errors, instead of showing every site as not filed', async () => {
    const { client } = fake({
      memberships: owner,
      site_directory: ok([{ id: 's1', name: 'Alpha', status: 'active' }]),
      daily_report_status: { data: null, error: { message: 'offline' } },
    });
    await expect(fetchOwnerToday(client, USER, NOW)).rejects.toThrow('offline');
  });

  it('fails when one report row is unreadable, instead of dropping it', async () => {
    const { client } = fake({
      memberships: owner,
      site_directory: ok([{ id: 's1', name: 'Alpha', status: 'active' }]),
      daily_report_status: ok([{ site_id: 's1', status: 'something_new', flagged: false }]),
    });
    await expect(fetchOwnerToday(client, USER, NOW)).rejects.toThrow('unreadable');
  });

  it('fails when the membership read errors', async () => {
    const { client } = fake({ memberships: { data: null, error: { message: 'denied' } } });
    await expect(fetchOwnerToday(client, USER, NOW)).rejects.toThrow('denied');
  });
});

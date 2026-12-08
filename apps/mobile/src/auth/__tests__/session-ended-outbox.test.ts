// ADR-078 and ADR-020: when the server ends a session, unsent records stay on the phone and are
// not sent under anyone else's name. Only the person's own sign-out wipes (ADR-070).

import type { SupabaseClient } from '@supabase/supabase-js';

import { deviceMigrations } from '../../db/migrations';
import { prepareDeviceDb } from '../../db/prepare-device-db';
import { openTestDeviceDb } from '../../db/test-support/sqljs-device-db';
import { claimBatch, countUnsent, enqueue } from '../../sync/outbox';
import { supabaseAuthClient } from '../auth-client';

const A = '0a000000-0000-4000-8000-00000000000a';
const B = '0b000000-0000-4000-8000-00000000000b';
const NOW = new Date('2026-12-08T04:00:00.000Z');

describe('a session the server ended', () => {
  it('keeps the unsent records, and they send only for the person who wrote them', async () => {
    const db = await openTestDeviceDb();
    await prepareDeviceDb(db, deviceMigrations);
    await enqueue(db, { entity: 'cash_entries', recordId: 'dddddddd-0000-4000-8000-000000000001', authorId: A, payload: { amount: 100 } }, NOW);

    let fire: (e: string, s: null) => void = () => undefined;
    const supabase = {
      auth: {
        getSession: jest.fn(async () => ({ data: { session: null }, error: null })),
        startAutoRefresh: jest.fn(),
        stopAutoRefresh: jest.fn(),
        onAuthStateChange: jest.fn((cb: typeof fire) => {
          fire = cb;
          return { data: { subscription: { unsubscribe: jest.fn() } } };
        }),
      },
    } as unknown as SupabaseClient;
    const client = supabaseAuthClient(supabase, { getItem: async () => null, removeItem: async () => undefined }, 'k');
    const seen: (boolean | undefined)[] = [];
    client.onChange((_u, ended) => seen.push(ended));

    fire('SIGNED_OUT', null);

    expect(seen).toEqual([true]);
    expect(await countUnsent(db, A)).toBe(1);
    // Someone else signing in on this phone cannot send it; the author signing in again can.
    expect(await claimBatch(db, B, NOW)).toEqual([]);
    expect(await claimBatch(db, A, NOW)).toHaveLength(1);
  });
});

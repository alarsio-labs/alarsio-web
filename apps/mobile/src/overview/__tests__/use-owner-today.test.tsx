import NetInfo from '@react-native-community/netinfo';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { fetchOwnerToday } from '../owner-today';
import { useOwnerToday } from '../use-owner-today';

jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock('../../config/public-config', () => ({
  readPublicConfig: () => ({ ok: true, config: { supabaseUrl: 'https://x.supabase.co', supabasePublishableKey: 'k' } }),
}));
jest.mock('../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('../owner-today', () => ({ fetchOwnerToday: jest.fn() }));

const fetchToday = jest.mocked(fetchOwnerToday);
const net = jest.mocked(NetInfo.fetch);

describe('useOwnerToday', () => {
  beforeEach(() => {
    fetchToday.mockReset();
    net.mockReset();
  });

  it('reads nothing without a user', async () => {
    const { result } = await renderHook(() => useOwnerToday(undefined));
    expect(result.current.today).toBeNull();
    expect(fetchToday).not.toHaveBeenCalled();
  });

  it('is null for a user who is not an owner', async () => {
    fetchToday.mockResolvedValue(null);
    const { result } = await renderHook(() => useOwnerToday('u1'));
    await waitFor(() => expect(result.current.today).toBeNull());
  });

  it('is ready with the rows for an owner', async () => {
    const rows = [{ siteId: 's1', siteName: 'Alpha', report: 'reviewed' as const, flagged: false, attention: 0, overtimeHours: 0, work: [] }];
    fetchToday.mockResolvedValue(rows);
    const { result } = await renderHook(() => useOwnerToday('u1'));
    await waitFor(() => expect(result.current.today).toEqual({ state: 'ready', rows }));
  });

  it('says offline with no connection, and error with a connection', async () => {
    fetchToday.mockRejectedValue(new Error('x'));
    net.mockResolvedValue({ isConnected: false } as never);
    const { result } = await renderHook(() => useOwnerToday('u1'));
    await waitFor(() => expect(result.current.today).toEqual({ state: 'offline' }));

    net.mockResolvedValue({ isConnected: true } as never);
    await act(async () => result.current.retry());
    await waitFor(() => expect(result.current.today).toEqual({ state: 'error' }));
    expect(fetchToday).toHaveBeenCalledTimes(2);
  });
});

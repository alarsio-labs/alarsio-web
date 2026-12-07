import { act, renderHook } from '@testing-library/react-native';

import { syncNowSoon } from '../../sync/request-sync';
import { usePullRefresh } from '../use-pull-refresh';

jest.mock('../../sync/request-sync', () => ({ syncNowSoon: jest.fn() }));

const pull = async (refresh: () => unknown) => {
  const { result } = await renderHook(() => usePullRefresh(refresh));
  await act(async () => result.current.props.onRefresh());
  return result.current.props.refreshing;
};

beforeEach(() => jest.mocked(syncNowSoon).mockResolvedValue(undefined));

describe('usePullRefresh', () => {
  it('syncs, then reads again, then stops spinning', async () => {
    const order: string[] = [];
    jest.mocked(syncNowSoon).mockImplementation(async () => void order.push('sync'));
    const refreshing = await pull(async () => void order.push('read'));
    expect(order).toEqual(['sync', 'read']);
    expect(refreshing).toBe(false);
  });

  it('stops spinning when the read fails', async () => {
    expect(await pull(() => Promise.reject(new Error('read failed')))).toBe(false);
  });
});

import { act, render } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { usePoll } from '../use-poll';

type Listener = (state: string) => void;
let listener: Listener | undefined;
const remove = jest.fn();

function Harness({ refresh, enabled = true }: { refresh: () => void; enabled?: boolean }) {
  usePoll(refresh, 1000, enabled);
  return null;
}

const state = (value: string) => Object.defineProperty(AppState, 'currentState', { value, configurable: true });
const wait = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });
const send = (value: string) =>
  act(async () => {
    listener?.(value);
  });

beforeEach(() => {
  jest.useFakeTimers();
  listener = undefined;
  remove.mockClear();
  state('active');
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: Listener) => {
    listener = fn;
    return { remove };
  }) as never);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('usePoll', () => {
  it('reads once at once and then on every tick while active', async () => {
    const refresh = jest.fn();
    await render(<Harness refresh={refresh} />);
    await wait(0);
    expect(refresh).toHaveBeenCalledTimes(1);
    await wait(2000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('stops in the background and reads again when the app returns', async () => {
    const refresh = jest.fn();
    await render(<Harness refresh={refresh} />);
    await wait(0);
    await send('background');
    await wait(5000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await send('active');
    expect(refresh).toHaveBeenCalledTimes(2);
    await wait(1000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('does not start the tick while disabled, and cleans up on unmount', async () => {
    const refresh = jest.fn();
    const view = await render(<Harness refresh={refresh} enabled={false} />);
    await wait(3000);
    expect(refresh).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(remove).toHaveBeenCalled();
  });

  it('does not start the tick when the app is already in the background', async () => {
    state('background');
    const refresh = jest.fn();
    await render(<Harness refresh={refresh} />);
    await wait(3000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

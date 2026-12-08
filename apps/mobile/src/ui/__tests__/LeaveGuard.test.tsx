import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { LeaveGuard } from '../LeaveGuard';
import { fakeNavigation } from '../test-support/navigation';

const mockNav = fakeNavigation();
jest.mock('expo-router', () => ({ useNavigation: () => mockNav }));

beforeEach(() => jest.clearAllMocks());

describe('LeaveGuard', () => {
  it('lets Back through when nothing is typed', async () => {
    await render(<LeaveGuard dirty={false} />);
    expect(mockNav.back()).toBe(false);
    expect(screen.queryByRole('header', { name: 'Leave without saving?' })).toBeNull();
  });

  it('stops Back when text is typed, and Stay keeps the screen', async () => {
    await render(<LeaveGuard dirty />);
    await act(async () => expect(mockNav.back()).toBe(true));
    expect(screen.getByRole('header', { name: 'Leave without saving?' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Stay and keep typing' }));
    expect(mockNav.dispatch).not.toHaveBeenCalled();
    expect(screen.queryByRole('header', { name: 'Leave without saving?' })).toBeNull();
  });

  it('Leave goes back with the action that was stopped', async () => {
    await render(<LeaveGuard dirty />);
    await act(async () => mockNav.back());
    await fireEvent.press(screen.getByRole('button', { name: 'Leave' }));
    expect(mockNav.dispatch).toHaveBeenCalledWith({ type: 'GO_BACK' });
  });

  it('follows the latest value when text is typed after the screen opened', async () => {
    const { rerender } = await render(<LeaveGuard dirty={false} />);
    expect(mockNav.back()).toBe(false);
    await rerender(<LeaveGuard dirty />);
    await act(async () => expect(mockNav.back()).toBe(true));
  });
});

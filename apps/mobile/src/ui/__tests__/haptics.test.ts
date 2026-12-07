import * as Haptics from 'expo-haptics';

import { tapFailed, tapSaved } from '../haptics';

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));

describe.each([
  ['tapSaved', tapSaved, 'success'],
  ['tapFailed', tapFailed, 'error'],
])('%s', (_name, tap, type) => {
  it(`sends a ${type} tap`, () => {
    jest.mocked(Haptics.notificationAsync).mockResolvedValue(undefined);
    tap();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(type);
  });

  it('ignores a phone that cannot vibrate', async () => {
    jest.mocked(Haptics.notificationAsync).mockRejectedValue(new Error('no motor'));
    expect(() => tap()).not.toThrow();
    await Promise.resolve();
  });
});

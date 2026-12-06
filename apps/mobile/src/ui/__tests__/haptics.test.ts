import * as Haptics from 'expo-haptics';

import { tapSaved } from '../haptics';

jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: { Success: 'success' },
}));

describe('tapSaved', () => {
  it('sends a success tap', () => {
    jest.mocked(Haptics.notificationAsync).mockResolvedValue(undefined);
    tapSaved();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
  });

  it('ignores a phone that cannot vibrate', async () => {
    jest.mocked(Haptics.notificationAsync).mockRejectedValue(new Error('no motor'));
    expect(() => tapSaved()).not.toThrow();
    await Promise.resolve();
  });
});

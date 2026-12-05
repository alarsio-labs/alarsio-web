import { openAppDb, recoverAppDbWipe, wipeAppDb } from '../../lib/app-db';

const mockEvents: string[] = [];
const mockClose = jest.fn(async () => { mockEvents.push('close'); });
let mockPending = false;

jest.mock('../open-device-db', () => ({
  openDeviceDb: async () => ({ close: mockClose }),
  markDeviceWipe: async () => { mockPending = true; mockEvents.push('mark'); },
  deviceWipePending: async () => mockPending,
  eraseDeviceData: async () => { mockEvents.push('erase'); },
  clearDeviceWipe: async () => { mockPending = false; mockEvents.push('clear marker'); },
}));

describe('device work wipe', () => {
  it('marks intent, blocks new opens, ends the session, and closes before erasing', async () => {
    const before = await openAppDb();
    const wiping = wipeAppDb(async () => { mockEvents.push('sign out'); });
    await expect(openAppDb()).rejects.toThrow('being cleared');
    await wiping;
    expect(mockEvents).toEqual(['mark', 'sign out', 'close', 'erase', 'clear marker']);
    expect(await openAppDb()).not.toBe(before);
  });

  it('erases work after the user confirms even if session cleanup fails', async () => {
    mockEvents.length = 0;
    await expect(wipeAppDb(async () => { throw new Error('session cleanup failed'); })).rejects.toThrow('session cleanup');
    expect(mockEvents).toEqual(['mark', 'close', 'erase']);
    expect(mockPending).toBe(true);
  });

  it('completes an interrupted wipe before reading the stored session', async () => {
    mockPending = true;
    mockEvents.length = 0;
    await recoverAppDbWipe(async () => { mockEvents.push('erase session'); });
    expect(mockEvents).toEqual(['erase session', 'erase', 'clear marker']);
    expect(mockPending).toBe(false);
  });
});

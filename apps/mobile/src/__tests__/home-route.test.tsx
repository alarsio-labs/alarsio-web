import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import Index from '../app/(tabs)/index';
import { deviceMigrations } from '../db/migrations';
import { prepareDeviceDb } from '../db/prepare-device-db';
import { openTestDeviceDb } from '../db/test-support/sqljs-device-db';
import { SessionUserContext } from '../auth/session-user';
import type { DeviceDb } from '../db/device-db';
import { runPhotoUploads } from '../reports/photo-upload';
import { startSyncEngine, type SyncHandle } from '../sync/engine';

// Waits for the screen to read the phone; with no user there is nothing to find by text.
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

jest.setTimeout(30_000);

// This file is not under src/app, so expo-router does not take it for a route.
// It checks the wiring that decides whose records the home screen shows: the
// signed-in user's id must reach the sync engine, and no user means no engine.

// Jest hoists jest.mock above the imports.
let mockDb: DeviceDb = {} as DeviceDb;
jest.mock('../config/public-config', () => ({
  readPublicConfig: () => ({
    ok: true,
    config: { supabaseUrl: 'https://example.supabase.co', supabasePublishableKey: 'sb_publishable_abc' },
  }),
}));
jest.mock('../lib/app-db', () => ({ openAppDb: () => Promise.resolve(mockDb) }));
jest.mock('../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('../sync/supabase-transport', () => ({ supabaseTransport: () => 'transport' }));
jest.mock('../sync/supabase-mirror-source', () => ({ supabaseMirrorSource: () => 'mirror-source' }));
jest.mock('../sync/engine', () => ({ startSyncEngine: jest.fn() }));
// The photo adapters are native; the wiring only has to hand them to the uploader.
jest.mock('../reports/photo-device', () => ({
  expoPhotoFiles: 'files',
  devicePhotoFiles: (kind: string) => kind,
  supabasePhotoStorage: (_supabase: unknown, bucket = 'report-photos') => (bucket === 'report-photos' ? 'storage' : bucket),
}));
jest.mock('../reports/photo-upload', () => ({ runPhotoUploads: jest.fn(async () => ({ uploaded: 0, refused: 0, retry: 0 })) }));
// The "Wi-Fi only" choice and the kind of connection, for the photo upload gate (ADR-080).
const mockStore = new Map<string, string>();
let mockNetType = 'cellular';
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (k: string) => mockStore.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockStore.set(k, v),
    removeItem: async (k: string) => void mockStore.delete(k),
  },
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    fetch: async () => ({ type: mockNetType }),
    addEventListener: (listener: (s: unknown) => void) => {
      listener({ isConnected: true, isInternetReachable: true });
      return () => undefined;
    },
  },
}));
// expo-router's own dependencies are not transformed by Jest, and only its navigator needs them.
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const USER = { id: '11111111-0000-4000-8000-00000000000a', email: 'a@example.com' };
const zero = { pending: 0, syncing: 0, synced: 0, failed: 0, conflict: 0, rejected: 0 };

function handle(): SyncHandle {
  return {
    requestSync: jest.fn(),
    syncNow: jest.fn(),
    retryNow: jest.fn(),
    getStatus: () => ({
      counts: zero,
      attention: [],
      loaded: true,
      readFailed: false,
      lastPull: null,
      mirror: null,
      userId: USER.id,
      last: null,
      running: false,
    }),
    subscribe: () => () => undefined,
    stop: jest.fn(),
  };
}

describe('home route wiring', () => {
  beforeEach(() => {
    jest.mocked(startSyncEngine).mockReset().mockReturnValue(handle());
  });

  it("starts the sync engine for the signed-in user, with that user's id", async () => {
    await render(
      <SessionUserContext.Provider value={USER}>
        <Index />
      </SessionUserContext.Provider>,
    );

    expect(await screen.findByText('All your records are on the server')).toBeTruthy();
    expect(startSyncEngine).toHaveBeenCalledTimes(1);
    expect(startSyncEngine).toHaveBeenCalledWith(mockDb, 'transport', {
      userId: USER.id,
      mirrorSource: 'mirror-source',
      afterRun: expect.any(Function),
    });
  });

  it("uploads report photos after each run for the signed-in user only (#81)", async () => {
    await render(
      <SessionUserContext.Provider value={USER}>
        <Index />
      </SessionUserContext.Provider>,
    );
    await screen.findByText('All your records are on the server');

    const options = jest.mocked(startSyncEngine).mock.calls[0]![2];
    await options.afterRun!(mockDb, USER.id);
    expect(runPhotoUploads).toHaveBeenCalledWith(mockDb, USER.id, 'storage', 'files');
    // Bill and request photos go to their own bucket and queue (ADR-088).
    expect(runPhotoUploads).toHaveBeenCalledWith(mockDb, USER.id, 'money-photos', 'money-photos', expect.any(Date), expect.objectContaining({ table: 'money_photo_files', entity: 'money_photos' }));
    expect(runPhotoUploads).toHaveBeenCalledWith(mockDb, USER.id, 'material-request-photos', 'material-request-photos', expect.any(Date), expect.objectContaining({ entity: 'material_request_photos' }));
    expect(runPhotoUploads).toHaveBeenCalledWith(mockDb, USER.id, 'task-photos', 'task-photos', expect.any(Date), expect.objectContaining({ entity: 'task_photos' }));
    expect(runPhotoUploads).toHaveBeenCalledWith(mockDb, USER.id, 'work-entry-photos', 'work-entry-photos', expect.any(Date), expect.objectContaining({ entity: 'work_entry_photos' }));
  });

  describe('photo uploads and "Wi-Fi only" (ADR-080)', () => {
    const afterRun = async () => {
      await render(
        <SessionUserContext.Provider value={USER}>
          <Index />
        </SessionUserContext.Provider>,
      );
      await screen.findByText('All your records are on the server');
      jest.mocked(runPhotoUploads).mockClear();
      await jest.mocked(startSyncEngine).mock.calls.at(-1)![2].afterRun!(mockDb, USER.id);
    };
    afterEach(() => mockStore.clear());

    it('uploads on mobile data while the setting is off', async () => {
      mockNetType = 'cellular';
      await afterRun();
      expect(runPhotoUploads).toHaveBeenCalledTimes(5);
    });

    it('holds the photos on mobile data when Wi-Fi only is on', async () => {
      mockStore.set('alarsio.photos.wifiOnly', '1');
      mockNetType = 'cellular';
      await afterRun();
      expect(runPhotoUploads).not.toHaveBeenCalled();
    });

    it('sends them once Wi-Fi is there', async () => {
      mockStore.set('alarsio.photos.wifiOnly', '1');
      mockNetType = 'wifi';
      await afterRun();
      expect(runPhotoUploads).toHaveBeenCalledTimes(5);
    });
  });

  describe('Today rows open their routes', () => {
    const SITE = '51000000-0000-4000-8000-000000000001';
    const ORG = '0a0a0a0a-0000-4000-8000-0000000000a1';

    beforeEach(async () => {
      const real = await openTestDeviceDb();
      await prepareDeviceDb(real, deviceMigrations);
      await real.run(`insert into mirror_state (id, user_id, refreshed_at) values (1, ?, '2026-10-20T03:00:00.000Z')`, [USER.id]);
      await real.run(
        `insert into mirror_sites (id, org_id, name, address, latitude, longitude, geofence_radius_m, status)
         values (?, ?, 'Kothrud', 'Pune', 18.52, 73.85, 200, 'active')`,
        [SITE, ORG],
      );
      mockDb = real;
    });
    afterEach(() => {
      mockDb = {} as DeviceDb;
    });

    const open = (name: RegExp) =>
      render(
        <SessionUserContext.Provider value={USER}>
          <Index />
        </SessionUserContext.Provider>,
      ).then(async () => fireEvent.press(await screen.findByRole('button', { name })));

    it('opens check-in for the site (#79)', async () => {
      await open(/^Kothrud. Check in/);
      expect(router.push).toHaveBeenCalledWith({ pathname: '/attendance/[siteId]', params: { siteId: SITE } });
    });

    it('opens the day register for the site (#79)', async () => {
      await open(/^Kothrud. Register/);
      expect(router.push).toHaveBeenCalledWith({ pathname: '/attendance/register/[siteId]', params: { siteId: SITE } });
    });

    it("opens today's report for the site (#81)", async () => {
      await open(/^Kothrud. Report/);
      expect(router.push).toHaveBeenCalledWith({ pathname: '/reports/[siteId]', params: { siteId: SITE } });
    });
  });

  it('opens the Materials route for a signed-in user (#82)', async () => {
    await render(
      <SessionUserContext.Provider value={USER}>
        <Index />
      </SessionUserContext.Provider>,
    );

    await fireEvent.press(await screen.findByRole('button', { name: 'Materials' }));
    expect(router.push).toHaveBeenCalledWith('/materials');
  });

  it('starts no engine when no user is signed in', async () => {
    await render(<Index />);

    await settle();
    expect(startSyncEngine).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Sync now' })).toBeNull();
  });
});

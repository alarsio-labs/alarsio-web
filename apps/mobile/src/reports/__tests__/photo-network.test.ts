import { isWifiOnly, photosMayGo, setWifiOnly, type WifiStore } from '../photo-network';

const memory = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  const store: WifiStore = {
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
    removeItem: async (k) => void data.delete(k),
  };
  return { store, data };
};
const on = (type: string) => ({ fetch: jest.fn(async () => ({ type })) });

describe('Wi-Fi only photos', () => {
  it('is off until the person turns it on', async () => {
    const { store } = memory();
    expect(await isWifiOnly(store)).toBe(false);
    await setWifiOnly(store, true);
    expect(await isWifiOnly(store)).toBe(true);
    await setWifiOnly(store, false);
    expect(await isWifiOnly(store)).toBe(false);
  });

  it.each(['cellular', 'wifi', 'ethernet', 'none', 'unknown'])('lets photos go on %s while the setting is off', async (type) => {
    const net = on(type);
    expect(await photosMayGo(memory().store, net)).toBe(true);
    expect(net.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['wifi', true],
    ['ethernet', true],
    ['cellular', false],
    ['none', false],
    ['unknown', false],
    ['other', false],
  ])('on %s with the setting on, photos go: %s', async (type, goes) => {
    const { store } = memory();
    await setWifiOnly(store, true);
    expect(await photosMayGo(store, on(type))).toBe(goes);
  });

  it('keeps the choice under one key, so sign-out wiping other data cannot be confused with it', async () => {
    const { store, data } = memory();
    await setWifiOnly(store, true);
    expect([...data.keys()]).toEqual(['alarsio.photos.wifiOnly']);
  });
});

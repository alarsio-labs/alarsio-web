// "Upload photos on Wi-Fi only" (ADR-080). Off unless the person turns it on. It decides only whether
// the photo files go up on this run: the report and its photo records still send on any network, and a
// photo that waits stays on the phone, tried again on the next run.

export interface WifiStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** What the uploader needs from NetInfo: the kind of connection now. */
export interface ConnectionSource {
  fetch(): Promise<{ type: string }>;
}

const WIFI_ONLY_KEY = 'alarsio.photos.wifiOnly';

export const isWifiOnly = async (store: WifiStore) => (await store.getItem(WIFI_ONLY_KEY)) === '1';

export const setWifiOnly = (store: WifiStore, on: boolean) =>
  on ? store.setItem(WIFI_ONLY_KEY, '1') : store.removeItem(WIFI_ONLY_KEY);

/** True when photo files may go up now: always, unless Wi-Fi only is on and the phone is not on Wi-Fi or a cable. */
export async function photosMayGo(store: WifiStore, net: ConnectionSource): Promise<boolean> {
  if (!(await isWifiOnly(store))) return true;
  const { type } = await net.fetch();
  return type === 'wifi' || type === 'ethernet';
}

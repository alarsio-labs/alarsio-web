import { fetchLatestVersion, isNewerVersion } from '../app-update';

const reply = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

describe('isNewerVersion', () => {
  it('compares each number, not the text', () => {
    expect(isNewerVersion('0.1.2', '0.1.1')).toBe(true);
    expect(isNewerVersion('0.10.0', '0.9.0')).toBe(true);
    expect(isNewerVersion('1.0', '0.9.9')).toBe(true);
    expect(isNewerVersion('0.1.1', '0.1.1')).toBe(false);
    expect(isNewerVersion('0.1.0', '0.1.1')).toBe(false);
    expect(isNewerVersion('0.1', '0.1.0')).toBe(false);
  });

  it('never offers an update for a version it cannot read', () => {
    expect(isNewerVersion('latest', '0.1.1')).toBe(false);
    expect(isNewerVersion('0.2.0-beta', '0.1.1')).toBe(false);
    expect(isNewerVersion('0.2.0', 'unknown')).toBe(false);
    expect(isNewerVersion('', '0.1.1')).toBe(false);
  });
});

describe('fetchLatestVersion', () => {
  it('reads the version the page names', async () => {
    await expect(fetchLatestVersion(reply({ version: '0.2.0' }))).resolves.toBe('0.2.0');
  });

  it('asks the public page with no body, headers or identity', async () => {
    const spy = jest.fn(async (_url: unknown, _init?: RequestInit) => ({ ok: true, json: async () => ({ version: '0.2.0' }) }));
    await fetchLatestVersion(spy as unknown as typeof fetch);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBe('https://alarsio.com/api/app-version');
    expect(Object.keys(spy.mock.calls[0]![1] ?? {})).toEqual(['signal']);
  });

  it('gives null for no version, a bad answer or a bad version', async () => {
    await expect(fetchLatestVersion(reply({ version: null }))).resolves.toBeNull();
    await expect(fetchLatestVersion(reply({ version: '<script>' }))).resolves.toBeNull();
    await expect(fetchLatestVersion(reply('text'))).resolves.toBeNull();
    await expect(fetchLatestVersion(reply(null))).resolves.toBeNull();
    await expect(fetchLatestVersion(reply({ version: '0.2.0' }, false))).resolves.toBeNull();
  });

  it('gives null with no signal', async () => {
    const offline = (async () => {
      throw new TypeError('Network request failed');
    }) as typeof fetch;
    await expect(fetchLatestVersion(offline)).resolves.toBeNull();
  });

  it('gives up after the time limit', async () => {
    const hangs = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
    await expect(fetchLatestVersion(hangs, 10)).resolves.toBeNull();
  });
});

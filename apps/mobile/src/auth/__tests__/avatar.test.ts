import { avatarPath, createAvatarApi, type AvatarFiles, type AvatarPick, type AvatarRemote } from '../avatar';

const asha = '0a000000-0000-4000-8000-00000000000a';
const bina = '0b000000-0000-4000-8000-00000000000b';

function setup(over: { remote?: Partial<AvatarRemote>; files?: Partial<AvatarFiles>; pick?: AvatarPick } = {}) {
  const kept = new Map<string, string>();
  const remote: AvatarRemote = {
    signedUrl: jest.fn(async () => null),
    upload: jest.fn(async () => true),
    remove: jest.fn(async () => true),
    ...over.remote,
  };
  const files: AvatarFiles = {
    uri: (id) => kept.get(id) ?? null,
    download: jest.fn(async (_url, id) => (kept.set(id, `file:///${id}.jpg?v=1`), `file:///${id}.jpg?v=1`)),
    keep: jest.fn(async (id, source) => (kept.set(id, `kept:${source}`), `kept:${source}`)),
    read: jest.fn(async () => new Uint8Array([1, 2, 3])),
    remove: jest.fn((id) => void kept.delete(id)),
    discard: jest.fn(),
    ...over.files,
  };
  const pick: AvatarPick = over.pick ?? (async () => ({ kind: 'picked', uri: 'cache:/p.jpg' }));
  return { api: createAvatarApi(remote, files, pick), remote, files, kept };
}

describe('avatar', () => {
  it('keeps one fixed path per person', () => {
    expect(avatarPath(asha)).toBe(`${asha}/avatar.jpg`);
  });

  it('downloads the picture from a short link and shows the kept copy', async () => {
    const { api, files } = setup({ remote: { signedUrl: async () => 'https://x/signed' } });
    await api.load(asha);
    expect(files.download).toHaveBeenCalledWith('https://x/signed', asha);
    expect(api.getUri()).toBe(`file:///${asha}.jpg?v=1`);
  });

  it('shows initials (null) when there is no file, and offline keeps the kept copy', async () => {
    const none = setup();
    await none.api.load(asha);
    expect(none.api.getUri()).toBeNull();

    const offline = setup({ remote: { signedUrl: async () => Promise.reject(new Error('offline')) } });
    offline.kept.set(asha, 'file:///old.jpg');
    await offline.api.load(asha);
    expect(offline.api.getUri()).toBe('file:///old.jpg');
  });

  it('loads once per person, but refresh always looks again', async () => {
    const { api, remote } = setup();
    await api.load(asha);
    await api.load(asha);
    expect(remote.signedUrl).toHaveBeenCalledTimes(1);
    await api.refresh(asha);
    expect(remote.signedUrl).toHaveBeenCalledTimes(2);
  });

  it('uploads first and keeps the copy only when the upload worked', async () => {
    const ok = setup();
    expect(await ok.api.change(asha)).toBe('changed');
    expect(ok.remote.upload).toHaveBeenCalledWith(asha, new Uint8Array([1, 2, 3]));
    expect(ok.api.getUri()).toBe('kept:cache:/p.jpg');

    const refused = setup({ remote: { upload: async () => false } });
    refused.kept.set(asha, 'file:///old.jpg');
    await refused.api.load(asha);
    expect(await refused.api.change(asha)).toBe('failed');
    expect(refused.files.keep).not.toHaveBeenCalled();
    expect(refused.api.getUri()).toBe('file:///old.jpg');
  });

  it('turns a throwing upload or read into failed', async () => {
    const { api } = setup({ files: { read: async () => Promise.reject(new Error('gone')) } });
    expect(await api.change(asha)).toBe('failed');
  });

  it.each(['cancelled', 'denied', 'failed'] as const)('passes %s through and uploads nothing', async (kind) => {
    const { api, remote } = setup({ pick: async () => ({ kind }) });
    expect(await api.change(asha)).toBe(kind);
    expect(remote.upload).not.toHaveBeenCalled();
  });

  it('removes the file and the copy, or keeps both when the bucket refuses', async () => {
    const ok = setup();
    await ok.api.change(asha);
    expect(await ok.api.remove(asha)).toBe(true);
    expect(ok.api.getUri()).toBeNull();
    expect(ok.files.remove).toHaveBeenCalledWith(asha);

    const refused = setup({ remote: { remove: async () => false } });
    await refused.api.change(asha);
    expect(await refused.api.remove(asha)).toBe(false);
    expect(refused.api.getUri()).toBe('kept:cache:/p.jpg');
  });

  it('tells subscribers when the picture changes', async () => {
    const { api } = setup();
    const heard = jest.fn();
    const stop = api.subscribe(heard);
    await api.change(asha);
    expect(heard).toHaveBeenCalled();
    stop();
    heard.mockClear();
    await api.remove(asha);
    expect(heard).not.toHaveBeenCalled();
  });

  it('forgets the picture on sign-out and ignores late answers', async () => {
    let release: (url: string | null) => void = () => undefined;
    let calls = 0;
    // Only the first look (Asha's) waits; Bina's answers at once.
    const signedUrl = () => (calls++ === 0 ? new Promise<string | null>((resolve) => (release = resolve)) : Promise.resolve(null));
    const slow = setup({ remote: { signedUrl } });
    const loading = slow.api.load(asha);
    await Promise.resolve(); // the signed URL request is in flight
    slow.api.clear();
    await slow.api.load(bina);
    release('https://x/late');
    await loading;
    expect(slow.files.download).not.toHaveBeenCalled();
    expect(slow.api.getUri()).toBeNull();
  });

  it('discards the temporary cache image when the server refuses upload', async () => {
    const { api, files } = setup({ remote: { upload: async () => false } });
    await api.change(asha);
    expect(files.discard).toHaveBeenCalledWith('cache:/p.jpg');
  });
});

import { exportEncryptedDatabase, rawCipherKey, requireCipher } from '../cipher-migration';

const key = 'a'.repeat(64);

function connection(options: { cipher?: boolean; copied?: number; changed?: number } = {}) {
  return {
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async () => undefined),
    getAllAsync: jest.fn(async () => [{ name: 'outbox' }]),
    getFirstAsync: jest.fn(async (sql: string) => {
      if (sql === 'PRAGMA cipher_version') return options.cipher === false ? null : { cipher_version: '4' };
      if (sql === 'PRAGMA user_version') return { user_version: 16 };
      if (sql.includes('count(*)')) return { original: 3, copied: options.copied ?? 3 };
      return { changed: options.changed ?? 0 };
    }),
  };
}

it('exports with a bound key, preserves the schema version and verifies the outbox', async () => {
  const db = connection();
  await exportEncryptedDatabase(db as never, '/files/protected.db', key);
  expect(db.runAsync).toHaveBeenCalledWith('ATTACH DATABASE ? AS protected_copy KEY ?', '/files/protected.db', rawCipherKey(key));
  expect(db.execAsync.mock.calls).toEqual([
    ['PRAGMA temp_store = MEMORY'],
    ["SELECT sqlcipher_export('protected_copy')"],
    ['PRAGMA protected_copy.user_version = 16'],
    ['DETACH DATABASE protected_copy'],
  ]);
  expect(db.getFirstAsync).toHaveBeenCalledWith(expect.stringContaining('main.outbox except select * from protected_copy.outbox'));
});

it.each([{ copied: 2 }, { changed: 1 }])('fails and detaches if the copy cannot be verified (%j)', async (options) => {
  const db = connection(options);
  await expect(exportEncryptedDatabase(db as never, '/files/protected.db', key)).rejects.toThrow('verify');
  expect(db.execAsync).toHaveBeenLastCalledWith('DETACH DATABASE protected_copy');
});

it('refuses a plaintext build and rejects a missing or malformed key', async () => {
  await expect(requireCipher(connection({ cipher: false }) as never)).rejects.toThrow('does not support');
  expect(() => rawCipherKey("not a key'")).toThrow('unavailable');
});

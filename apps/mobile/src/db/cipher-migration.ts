import type { SQLiteDatabase } from 'expo-sqlite';

type Connection = Pick<SQLiteDatabase, 'execAsync' | 'getAllAsync' | 'runAsync' | 'getFirstAsync'>;

export function rawCipherKey(hex: string): string {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('Device encryption key is unavailable.');
  return `x'${hex}'`;
}

export async function requireCipher(connection: Connection): Promise<void> {
  const version = await connection.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
  if (!version?.cipher_version) throw new Error('This build does not support encrypted device storage.');
}

export async function exportEncryptedDatabase(
  source: Connection,
  destinationPath: string,
  hexKey: string,
): Promise<void> {
  await requireCipher(source);
  await source.execAsync('PRAGMA temp_store = MEMORY');
  const key = rawCipherKey(hexKey);
  const version = await source.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const schemaVersion = version?.user_version;
  if (schemaVersion === undefined || !Number.isSafeInteger(schemaVersion) || schemaVersion < 0) {
    throw new Error('Cannot read the old device database version.');
  }
  const tables = await source.getAllAsync<{ name: string }>(
    "select name from main.sqlite_schema where type = 'table' and name not glob 'sqlite_*'",
  );
  await source.runAsync('ATTACH DATABASE ? AS protected_copy KEY ?', destinationPath, key);
  try {
    await source.execAsync("SELECT sqlcipher_export('protected_copy')");
    await source.execAsync(`PRAGMA protected_copy.user_version = ${schemaVersion}`);
    for (const { name } of tables) {
      if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('Unexpected table in the old device database.');
      const counts = await source.getFirstAsync<{ original: number; copied: number }>(
        `select (select count(*) from main."${name}") as original,
                (select count(*) from protected_copy."${name}") as copied`,
      );
      if (!counts || counts.original !== counts.copied) throw new Error('Device database copy did not verify.');
    }
    if (tables.some(({ name }) => name === 'outbox')) {
      const outbox = await source.getFirstAsync<{ changed: number }>(
        'select exists(select * from main.outbox except select * from protected_copy.outbox) as changed',
      );
      if (outbox?.changed !== 0) throw new Error('Device outbox copy did not verify.');
    }
  } finally {
    await source.execAsync('DETACH DATABASE protected_copy');
  }
}

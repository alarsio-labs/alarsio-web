// Opens the app's on-device database through expo-sqlite.
// Owner: Offline Sync (Nikhil). Issue #14.

import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import { getRandomBytesAsync } from 'expo-crypto';
import { File } from 'expo-file-system';

import { pruneSynced, recoverInterrupted } from '../sync/outbox';
import { exportEncryptedDatabase, rawCipherKey, requireCipher } from './cipher-migration';
import { serialTransactions, type DeviceDb } from './device-db';
import { importLegacyDeviceFiles, removeLegacyDeviceFiles } from './device-files';
import { deviceMigrations } from './migrations';
import { prepareDeviceDb } from './prepare-device-db';

export const DEVICE_DB_NAME = 'alarsio-encrypted.db';
const LEGACY_DB_NAME = 'alarsio.db';
const DEVICE_KEY = 'alarsio-device-key-v1';
const WIPE_PENDING = 'alarsio-device-wipe-pending';

export interface OpenDeviceDb extends DeviceDb {
  close(): Promise<void>;
}

const databasePath = (name: string) => `${SQLite.defaultDatabaseDirectory}/${name}`;
const fileFor = (name: string) => new File(`file://${databasePath(name)}`);

async function removeDatabase(name: string): Promise<void> {
  if (fileFor(name).exists) await SQLite.deleteDatabaseAsync(name);
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const sidecar = fileFor(name + suffix);
    if (sidecar.exists) sidecar.delete();
  }
}

export async function markDeviceWipe(): Promise<void> {
  await SecureStore.setItemAsync(WIPE_PENDING, '1');
}

export async function deviceWipePending(): Promise<boolean> {
  return (await SecureStore.getItemAsync(WIPE_PENDING)) !== null;
}

export async function clearDeviceWipe(): Promise<void> {
  await SecureStore.deleteItemAsync(WIPE_PENDING);
}

export async function eraseDeviceData(): Promise<void> {
  await removeDatabase(DEVICE_DB_NAME);
  await removeDatabase(LEGACY_DB_NAME);
  removeLegacyDeviceFiles();
  await SecureStore.deleteItemAsync(DEVICE_KEY);
}

async function readKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_KEY);
  if (existing !== null) {
    rawCipherKey(existing);
    return existing;
  }
  if (fileFor(DEVICE_DB_NAME).exists) throw new Error('Device encryption key is unavailable.');
  const bytes = await getRandomBytesAsync(32);
  const generated = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(DEVICE_KEY, generated);
  return generated;
}

export async function openDeviceDb(): Promise<OpenDeviceDb> {
  if (await deviceWipePending()) throw new Error('Device storage is being cleared.');
  const key = await readKey();
  if (fileFor(LEGACY_DB_NAME).exists) {
    const legacy = await SQLite.openDatabaseAsync(LEGACY_DB_NAME, { useNewConnection: true });
    try {
      await requireCipher(legacy);
      // The old file is authoritative until independently verified and removed.
      await removeDatabase(DEVICE_DB_NAME);
      await exportEncryptedDatabase(legacy, databasePath(DEVICE_DB_NAME), key);
    } finally {
      await legacy.closeAsync();
    }
  }

  const native = await SQLite.openDatabaseAsync(DEVICE_DB_NAME, { useNewConnection: true });
  try {
    await native.execAsync(`PRAGMA key = "${rawCipherKey(key)}"`);
    await requireCipher(native);
    await native.execAsync('PRAGMA temp_store = MEMORY');
    const integrity = await native.getFirstAsync<{ quick_check: string }>('PRAGMA quick_check');
    if (integrity?.quick_check !== 'ok') throw new Error('Encrypted device database did not verify.');
    const db = wrapExpoDatabase(native);
    await prepareDeviceDb(db, deviceMigrations);
    // If startup stops after removing the old DB, the verified copy stays authoritative.
    // Move media only after that handover so a restart cannot discard migrated JPEGs.
    await removeDatabase(LEGACY_DB_NAME);
    await importLegacyDeviceFiles(db);
    await recoverInterrupted(db);
    // Housekeeping only: a failure here must not stop the app from opening.
    await pruneSynced(db).catch(() => undefined);
    return db;
  } catch {
    await native.closeAsync();
    throw new Error('Could not open encrypted device storage.');
  }
}

function wrapExpoDatabase(native: SQLite.SQLiteDatabase): OpenDeviceDb {
  const exec = (sql: string) => native.execAsync(sql);
  return {
    exec,
    async run(sql, params = []) {
      const result = await native.runAsync(sql, ...params);
      return { changes: result.changes };
    },
    all: (sql, params = []) => native.getAllAsync(sql, ...params),
    // Our own BEGIN/COMMIT rather than withTransactionAsync, so the app and the
    // sql.js tests share one implementation.
    transaction: serialTransactions(exec),
    close: () => native.closeAsync(),
  };
}

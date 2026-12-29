import { Directory, File, Paths } from 'expo-file-system';

import type { DeviceDb } from './device-db';

export type DeviceFileKind = 'report-photos' | 'avatars' | 'money-photos' | 'material-request-photos' | 'work-entry-photos' | 'task-photos';
const kinds: readonly DeviceFileKind[] = ['report-photos', 'avatars', 'money-photos', 'material-request-photos', 'work-entry-photos', 'task-photos'];
const fileName = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg$/i;

export async function storeDeviceFile(db: DeviceDb, kind: DeviceFileKind, id: string, bytes: Uint8Array): Promise<void> {
  await db.run(
    'insert into device_files (kind, id, bytes) values (?, ?, ?) on conflict (kind, id) do update set bytes = excluded.bytes',
    [kind, id.toLowerCase(), bytes],
  );
}

export async function readDeviceFile(db: DeviceDb, kind: DeviceFileKind, id: string): Promise<Uint8Array | null> {
  const rows = await db.all<{ bytes: Uint8Array }>('select bytes from device_files where kind = ? and id = ?', [kind, id.toLowerCase()]);
  return rows[0]?.bytes ?? null;
}

export async function removeDeviceFile(db: DeviceDb, kind: DeviceFileKind, id: string): Promise<void> {
  await db.run('delete from device_files where kind = ? and id = ?', [kind, id.toLowerCase()]);
}

/** Old outbox rows still refer to a path. Only their filename becomes a lookup key. */
export function deviceFileId(uri: string): string {
  const match = fileName.exec(uri.slice(uri.lastIndexOf('/') + 1));
  if (!match?.[1]) throw new Error('Unknown device photo reference.');
  return match[1].toLowerCase();
}

export function discardPickerCache(uri: string): void {
  try {
    const folder = new Directory(Paths.cache, 'ImagePicker').uri.replace(/\/+$/, '');
    if (!uri.startsWith(folder + '/')) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // The next explicit wipe also clears the picker's cache directory.
  }
}

const legacyDirectory = (kind: DeviceFileKind) => new Directory(Paths.document, kind);

export async function importLegacyDeviceFiles(db: DeviceDb): Promise<void> {
  for (const kind of kinds) {
    const directory = legacyDirectory(kind);
    if (!directory.exists) continue;
    for (const file of directory.list()) {
      if (!(file instanceof File)) continue;
      const id = fileName.exec(file.name)?.[1];
      if (!id) continue;
      const bytes = await file.bytes();
      await storeDeviceFile(db, kind, id, bytes);
      const copied = await readDeviceFile(db, kind, id);
      if (!copied || copied.length !== bytes.length || !copied.every((byte, index) => byte === bytes[index])) {
        throw new Error('An offline photo could not be verified.');
      }
      file.delete();
    }
  }
}

export function removeLegacyDeviceFiles(): void {
  for (const kind of kinds) {
    const directory = legacyDirectory(kind);
    if (directory.exists) directory.delete();
  }
  // Both folders are owned by Expo capture modules inside this app's cache.
  for (const name of ['ImageManipulator', 'ImagePicker']) {
    const directory = new Directory(Paths.cache, name);
    if (directory.exists) directory.delete();
  }
}

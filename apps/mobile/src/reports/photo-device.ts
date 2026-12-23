// The phone's side of report photos: the camera and gallery, the compression, the
// app's own folder, and the bucket. Owner: Daily Reporting (Anuradha). Issue #81
// PR 2, ADR-037. Everything else in reports/ talks to these through the small
// interfaces in photo-store.ts and photo-upload.ts, so it is tested without a
// phone. Expo APIs checked against the SDK 57 docs.

import type { AlarsioClient } from '../lib/supabase';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import {
  deviceFileId,
  type DeviceFileKind,
  discardPickerCache,
  readDeviceFile,
  removeDeviceFile,
  storeDeviceFile,
} from '../db/device-files';
import { openAppDb } from '../lib/app-db';
import type { PhotoFiles } from './photo-store';
import type { PhotoStorage, UploadOutcome } from './photo-upload';

/** P1: the long side of a stored photo, in pixels, and the JPEG quality. */
export const PHOTO_MAX_SIDE = 1600;
export const PHOTO_QUALITY = 0.7;

export type PickResult =
  | { kind: 'picked'; uri: string }
  | { kind: 'cancelled' }
  | { kind: 'denied' }
  | { kind: 'failed' };

/**
 * Takes a photo or picks one, then shrinks and re-encodes it as a JPEG in the
 * app's cache. Asks the phone's permission first, once the screen has said why.
 * Never throws and never returns the error's text (ADR-029).
 */
export async function pickAndCompress(source: 'camera' | 'library'): Promise<PickResult> {
  let pickedUri: string | undefined;
  try {
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return { kind: 'denied' };

    // One image, no cropping, at full quality: compression is ours, below.
    const options = { mediaTypes: ['images' as const], allowsEditing: false, quality: 1 };
    const picked =
      source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset) return { kind: 'cancelled' };
    pickedUri = asset.uri;

    const context = ImageManipulator.manipulate(asset.uri);
    // Only the long side is set, so the ratio holds; a small photo is not enlarged.
    if (Math.max(asset.width, asset.height) > PHOTO_MAX_SIDE) {
      context.resize(asset.width >= asset.height ? { width: PHOTO_MAX_SIDE } : { height: PHOTO_MAX_SIDE });
    }
    const rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: PHOTO_QUALITY });
    return { kind: 'picked', uri: saved.uri };
  } catch {
    return { kind: 'failed' };
  } finally {
    if (pickedUri) discardPickerCache(pickedUri);
  }
}

/** The phone's encrypted copies of one kind of photo. A kind is also the name of its bucket. */
export function devicePhotoFiles(kind: DeviceFileKind): PhotoFiles {
  return {
    async keep(sourceUri, photoId) {
      const source = new File(sourceUri);
      try {
        const db = await openAppDb();
        const bytes = await source.bytes();
        await storeDeviceFile(db, kind, photoId, bytes);
        return { uri: `${kind}/${photoId}.jpg`, sizeBytes: bytes.length };
      } finally {
        if (source.exists) source.delete();
      }
    },
    async read(uri) {
      const bytes = await readDeviceFile(await openAppDb(), kind, deviceFileId(uri));
      if (!bytes) throw new Error('The offline photo is unavailable.');
      return bytes;
    },
    async remove(uri) {
      await removeDeviceFile(await openAppDb(), kind, deviceFileId(uri));
    },
  };
}

export const expoPhotoFiles = devicePhotoFiles('report-photos');

type StorageFailure = { status?: number | string; statusCode?: number | string; message?: string; error?: string; code?: string };

function isTokenFailure(error: StorageFailure): boolean {
  return [error.error, error.code, error.message].some((text) => typeof text === 'string' && /jwt/i.test(text));
}

function codeOf(error: StorageFailure): number | null {
  const n = Number(error.statusCode ?? error.status);
  return Number.isFinite(n) ? n : null;
}

/**
 * The bucket, as the signed-in user. The session is read once, and refused if it
 * is not the photo author's, with that session's token sent as the header
 * (ADR-020, like the push). An existing object is a replay, not an error.
 */
export function supabasePhotoStorage(supabase: AlarsioClient, bucket: DeviceFileKind = 'report-photos'): PhotoStorage {
  return {
    async upload(userId, path, bytes, contentType): Promise<UploadOutcome> {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (!session || session.user.id.toLowerCase() !== userId.toLowerCase()) {
        // Not this user's turn: the photo waits for its author to be signed in.
        return 'retry';
      }
      try {
        // React Native's fetch sends an ArrayBuffer, not a Uint8Array, as a file body.
        const body = bytes.slice().buffer as ArrayBuffer;
        const { error } = await supabase.storage.from(bucket).upload(path, body, {
          contentType,
          upsert: false,
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!error) return 'uploaded';
        const failure = error as StorageFailure;
        const code = codeOf(failure);
        if (code === 409) return 'exists';
        // Storage reports an expired or bad token as 400 InvalidJWT. A fresh session fixes it.
        if (isTokenFailure(failure)) return 'retry';
        // Policy, size and type refusals cannot be cured by trying again; 401 is an
        // expired token, which a later run's fresh session fixes.
        if (code !== null && code >= 400 && code < 500 && code !== 401 && code !== 408 && code !== 429) return 'refused';
        return 'retry';
      } catch {
        return 'retry';
      }
    },
  };
}

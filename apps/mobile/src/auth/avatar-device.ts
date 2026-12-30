// The phone's side of the profile picture (ADR-067): the gallery, the 512 px square JPEG, the
// kept copy in encrypted device storage, and the avatars bucket. Owner: Identity (Manish).
// Gallery only, so no camera permission. Expo APIs checked against the SDK 57 type files.

import type { AlarsioClient } from '../lib/supabase';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { discardPickerCache, readDeviceFile, removeDeviceFile, storeDeviceFile } from '../db/device-files';
import { openAppDb } from '../lib/app-db';
import { timeoutFetch } from '../lib/timeout-fetch';
import { AVATAR_BUCKET, avatarPath, type AvatarFiles, type AvatarPick, type AvatarRemote } from './avatar';

export const AVATAR_SIDE = 512;
const AVATAR_QUALITY = 0.7;

/** One image from the gallery, cut to the middle square and shrunk to a JPEG. Never throws. */
export const pickAvatar: AvatarPick = async () => {
  let pickedUri: string | undefined;
  try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return { kind: 'denied' };
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset) return { kind: 'cancelled' };
    pickedUri = asset.uri;

    const side = Math.min(asset.width, asset.height);
    const context = ImageManipulator.manipulate(asset.uri).crop({
      originX: Math.floor((asset.width - side) / 2),
      originY: Math.floor((asset.height - side) / 2),
      width: side,
      height: side,
    });
    if (side > AVATAR_SIDE) context.resize({ width: AVATAR_SIDE });
    const saved = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: AVATAR_QUALITY });
    return { kind: 'picked', uri: saved.uri };
  } catch {
    return { kind: 'failed' };
  } finally {
    if (pickedUri) discardPickerCache(pickedUri);
  }
};

function imageUri(bytes: Uint8Array): string {
  const base64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = 'data:image/jpeg;base64,';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0;
    const second = bytes[index + 1] ?? 0;
    const third = bytes[index + 2] ?? 0;
    result += base64.charAt(first >>> 2) + base64.charAt(((first & 3) << 4) | (second >>> 4));
    result += index + 1 < bytes.length ? base64.charAt(((second & 15) << 2) | (third >>> 6)) : '=';
    result += index + 2 < bytes.length ? base64.charAt(third & 63) : '=';
  }
  return result;
}

export const expoAvatarFiles: AvatarFiles = {
  async uri(userId) {
    const bytes = await readDeviceFile(await openAppDb(), 'avatars', userId);
    return bytes ? imageUri(bytes) : null;
  },
  async download(url, userId) {
    // Hold this session's connection across the fetch. A sign-out closes it.
    const db = await openAppDb();
    const response = await timeoutFetch(url);
    if (!response.ok) throw new Error('Could not download the profile photo.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 512 * 1024) throw new Error('Invalid profile photo size.');
    await storeDeviceFile(db, 'avatars', userId, bytes);
    return imageUri(bytes);
  },
  async keep(userId, sourceUri) {
    const db = await openAppDb();
    const source = new File(sourceUri);
    const bytes = await source.bytes();
    await storeDeviceFile(db, 'avatars', userId, bytes);
    return imageUri(bytes);
  },
  read: (uri) => new File(uri).bytes(),
  discard(uri) {
    const file = new File(uri);
    if (file.exists) file.delete();
  },
  async remove(userId) {
    await removeDeviceFile(await openAppDb(), 'avatars', userId);
  },
};

/** The bucket, as the signed-in user: the policy only lets a person reach their own path. */
export function supabaseAvatarRemote(supabase: AlarsioClient): AvatarRemote {
  const bucket = () => supabase.storage.from(AVATAR_BUCKET);
  return {
    async signedUrl(userId) {
      const { data, error } = await bucket().createSignedUrl(avatarPath(userId), 60);
      return error ? null : data.signedUrl;
    },
    async upload(userId, bytes) {
      // React Native's fetch sends an ArrayBuffer, not a Uint8Array, as a file body.
      const { error } = await bucket().upload(avatarPath(userId), bytes.slice().buffer as ArrayBuffer, {
        contentType: 'image/jpeg',
        upsert: true,
      });
      return !error;
    },
    async remove(userId) {
      const { error } = await bucket().remove([avatarPath(userId)]);
      return !error;
    },
  };
}

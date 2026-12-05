// The phone's side of the profile picture (ADR-067): the gallery, the 512 px square JPEG, the
// kept copy in the app's own folder, and the avatars bucket. Owner: Identity (Ishant).
// Gallery only, so no camera permission. Expo APIs checked against the SDK 57 type files.

import type { SupabaseClient } from '@supabase/supabase-js';
import { File, Directory, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { AVATAR_BUCKET, avatarPath, type AvatarFiles, type AvatarPick, type AvatarRemote } from './avatar';

export const AVATAR_SIDE = 512;
const AVATAR_QUALITY = 0.7;

/** One image from the gallery, cut to the middle square and shrunk to a JPEG. Never throws. */
export const pickAvatar: AvatarPick = async () => {
  try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return { kind: 'denied' };
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1 });
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset) return { kind: 'cancelled' };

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
  }
};

const FOLDER = 'avatars';
const folder = () => new Directory(Paths.document, FOLDER);
const fileOf = (userId: string) => new File(folder(), `${userId}.jpg`);
// The changed time in the address makes the picture reload after a replace.
const withVersion = (file: File) => `${file.uri}?v=${file.modificationTime ?? 0}`;

/** Under Paths.document, which the system does not clear. */
export const expoAvatarFiles: AvatarFiles = {
  uri(userId) {
    const file = fileOf(userId);
    return file.exists ? withVersion(file) : null;
  },
  async download(url, userId) {
    folder().create({ idempotent: true, intermediates: true });
    const file = await File.downloadFileAsync(url, fileOf(userId), { idempotent: true });
    return withVersion(file);
  },
  async keep(userId, sourceUri) {
    folder().create({ idempotent: true, intermediates: true });
    const source = new File(sourceUri);
    const kept = fileOf(userId);
    if (kept.exists) kept.delete();
    source.copy(kept);
    if (source.exists) source.delete();
    return withVersion(kept);
  },
  read: (uri) => new File(uri).bytes(),
  remove(userId) {
    const file = fileOf(userId);
    if (file.exists) file.delete();
  },
  clearAll() {
    const dir = folder();
    if (dir.exists) dir.delete();
  },
};

/** The bucket, as the signed-in user: the policy only lets a person reach their own path. */
export function supabaseAvatarRemote(supabase: SupabaseClient): AvatarRemote {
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

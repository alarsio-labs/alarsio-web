// The app's one Supabase client. Owner: Offline Sync (Nikhil) for now; the
// sign-in screens on top of it are Identity's (#14). Issue #47.
//
// SecureStore holds the key, and AsyncStorage holds the authenticated ciphertext.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import aesjs from 'aes-js';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import type { PublicConfig } from '../config/public-config';

const SESSION_FORMAT = 'gcm:';
const sessionKeyName = (key: string) => `${key}.gcm-key`;

export class LargeSecureStore {
  private tail: Promise<unknown> = Promise.resolve();

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation, operation);
    this.tail = result;
    return result;
  }

  private async write(key: string, value: string): Promise<void> {
    const name = sessionKeyName(key);
    const existing = await SecureStore.getItemAsync(name);
    const encryptionKey = existing
      ? await Crypto.AESEncryptionKey.import(existing, 'hex')
      : await Crypto.AESEncryptionKey.generate();
    if (!existing) await SecureStore.setItemAsync(name, await encryptionKey.encoded('hex'));
    const sealed = await Crypto.aesEncryptAsync(Uint8Array.from(aesjs.utils.utf8.toBytes(value)), encryptionKey);
    await AsyncStorage.setItem(key, SESSION_FORMAT + await sealed.combined('base64'));
    await SecureStore.deleteItemAsync(key).catch(() => undefined);
  }

  private async decryptLegacy(key: string, value: string): Promise<string | null> {
    if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
    const encryptionKeyHex = await SecureStore.getItemAsync(key);
    if (!encryptionKeyHex) return null;
    const cipher = new aesjs.ModeOfOperation.ctr(
      aesjs.utils.hex.toBytes(encryptionKeyHex),
      new aesjs.Counter(1),
    );
    return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(value)));
  }

  getItem(key: string): Promise<string | null> {
    return this.serial(async () => {
      const encrypted = await AsyncStorage.getItem(key);
      if (!encrypted) {
        console.warn(`[alarsio-diag] session read: nothing stored for ${key}`);
        return null;
      }
      if (!encrypted.startsWith(SESSION_FORMAT)) {
        const value = await this.decryptLegacy(key, encrypted);
        if (value === null) console.warn(`[alarsio-diag] session read: old-format session for ${key} is unreadable`);
        else await this.write(key, value).catch(() => undefined);
        return value;
      }
      const encodedKey = await SecureStore.getItemAsync(sessionKeyName(key));
      if (!encodedKey) {
        console.warn(`[alarsio-diag] session read: no key in SecureStore for ${key}`);
        return null;
      }
      try {
        const encryptionKey = await Crypto.AESEncryptionKey.import(encodedKey, 'hex');
        const sealed = Crypto.AESSealedData.fromCombined(encrypted.slice(SESSION_FORMAT.length));
        const bytes = await Crypto.aesDecryptAsync(sealed, encryptionKey);
        return aesjs.utils.utf8.fromBytes(bytes);
      } catch (error) {
        console.warn(`[alarsio-diag] session read: decrypt failed for ${key}`, error);
        return null;
      }
    });
  }

  setItem(key: string, value: string): Promise<void> {
    return this.serial(() =>
      this.write(key, value).catch((error: unknown) => {
        console.warn(`[alarsio-diag] session write failed for ${key}`, error);
        throw error;
      }),
    );
  }

  removeItem(key: string): Promise<void> {
    return this.serial(async () => {
      await AsyncStorage.removeItem(key);
      await Promise.all([SecureStore.deleteItemAsync(key), SecureStore.deleteItemAsync(sessionKeyName(key))]);
    });
  }
}

/**
 * Where the session lives. Named, rather than supabase-js's default, so sign-in
 * can read the stored session itself when a refresh cannot reach the server
 * (offline with an expired token) and keep the user signed in (Identity, #56).
 */
export const AUTH_STORAGE_KEY = 'alarsio-auth';

/** The one encrypted store the client uses, shared with the sign-in code. */
export const authStorage = new LargeSecureStore();

let client: SupabaseClient | null = null;

/** The shared client, created on first use from the app's public config. */
export function getSupabase(config: PublicConfig, beforeSessionRead?: () => Promise<void>): SupabaseClient {
  if (!client) {
    client = createClient(config.supabaseUrl, config.supabasePublishableKey, {
      auth: {
        storage: {
          async getItem(key: string) {
            await beforeSessionRead?.();
            return authStorage.getItem(key);
          },
          setItem: (key, value) => authStorage.setItem(key, value),
          removeItem: (key) => authStorage.removeItem(key),
        },
        storageKey: AUTH_STORAGE_KEY,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        // Google sign-in returns a one-time code, not tokens in the link (ADR-074).
        flowType: 'pkce',
      },
    });
  }
  return client;
}

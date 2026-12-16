import AsyncStorage from '@react-native-async-storage/async-storage';
import aesjs from 'aes-js';
import * as SecureStore from 'expo-secure-store';

import { LargeSecureStore } from '../supabase';

const mockDeviceValues = new Map<string, string>();
const mockKeys = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (name: string) => mockDeviceValues.get(name) ?? null,
  setItem: async (name: string, value: string) => { mockDeviceValues.set(name, value); },
  removeItem: async (name: string) => { mockDeviceValues.delete(name); },
}));
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (name: string) => mockKeys.get(name) ?? null,
  setItemAsync: async (name: string, value: string) => { mockKeys.set(name, value); },
  deleteItemAsync: async (name: string) => { mockKeys.delete(name); },
}));

// Match Expo's combined GCM byte format using Node's authenticated encryption.
jest.mock('expo-crypto', () => {
  const { webcrypto } = jest.requireActual<{ webcrypto: Crypto }>('node:crypto');
  const sealed = (bytes: Uint8Array<ArrayBuffer>) => ({ bytes, combined: async () => btoa(String.fromCharCode(...bytes)) });
  return {
    AESEncryptionKey: {
      generate: async () => {
        const bytes = webcrypto.getRandomValues(new Uint8Array(32));
        return { key: await webcrypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']),
          encoded: async () => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('') };
      },
      import: async (hex: string) => ({ key: await webcrypto.subtle.importKey(
        'raw', Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16)), 'AES-GCM', false, ['encrypt', 'decrypt'],
      ) }),
    },
    AESSealedData: { fromCombined: (value: string) => sealed(Uint8Array.from(atob(value), (char) => char.charCodeAt(0))) },
    aesEncryptAsync: async (data: Uint8Array<ArrayBuffer>, { key }: { key: CryptoKey }) => {
      const iv = webcrypto.getRandomValues(new Uint8Array(12));
      const encrypted = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
      const bytes = new Uint8Array(iv.length + encrypted.length);
      bytes.set(iv);
      bytes.set(encrypted, iv.length);
      return sealed(bytes);
    },
    aesDecryptAsync: async ({ bytes }: ReturnType<typeof sealed>, { key }: { key: CryptoKey }) =>
      new Uint8Array(await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12))),
  };
});

const name = 'fixture-session';
const message = '{"refresh_token":"fixture","name":"आशा"}';

beforeEach(() => {
  mockDeviceValues.clear();
  mockKeys.clear();
});

it('keeps the key in SecureStore and encrypts every new session write with a fresh nonce', async () => {
  const storage = new LargeSecureStore();
  await storage.setItem(name, message);
  const first = await AsyncStorage.getItem(name);
  const key = await SecureStore.getItemAsync(`${name}.gcm-key`);
  expect(first).toMatch(/^gcm:/);
  expect(first).not.toContain('refresh_token');
  expect(key).toMatch(/^[a-f0-9]{64}$/);
  await storage.setItem(name, message);
  expect(await AsyncStorage.getItem(name)).not.toBe(first);
  expect(await SecureStore.getItemAsync(`${name}.gcm-key`)).toBe(key);
  await expect(new LargeSecureStore().getItem(name)).resolves.toBe(message);
  await storage.removeItem(name);
  expect(await AsyncStorage.getItem(name)).toBeNull();
  expect(await SecureStore.getItemAsync(`${name}.gcm-key`)).toBeNull();
});

it('upgrades an older stored session and clears the old key after committing new ciphertext', async () => {
  const key = new Uint8Array(32).fill(3);
  const ctr = new aesjs.ModeOfOperation.ctr(key, new aesjs.Counter(1));
  await AsyncStorage.setItem(name, aesjs.utils.hex.fromBytes(ctr.encrypt(aesjs.utils.utf8.toBytes(message))));
  await SecureStore.setItemAsync(name, aesjs.utils.hex.fromBytes(key));
  await expect(new LargeSecureStore().getItem(name)).resolves.toBe(message);
  expect(await AsyncStorage.getItem(name)).toMatch(/^gcm:/);
  expect(await SecureStore.getItemAsync(name)).toBeNull();
});

it('ignores unreadable session ciphertext', async () => {
  const storage = new LargeSecureStore();
  await storage.setItem(name, message);
  await AsyncStorage.setItem(name, 'gcm:unreadable');
  await expect(storage.getItem(name)).resolves.toBeNull();
});

it('says why a session read finds nothing', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    await expect(new LargeSecureStore().getItem(name)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`nothing stored for ${name}`));
    await AsyncStorage.setItem(name, 'abcd');
    await expect(new LargeSecureStore().getItem(name)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`old-format session for ${name}`));
  } finally {
    warn.mockRestore();
  }
});

it('preserves the previous session if writing its replacement fails', async () => {
  const storage = new LargeSecureStore();
  await storage.setItem(name, message);
  const interrupted = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('write failed'));
  try {
    await expect(storage.setItem(name, 'replacement')).rejects.toThrow('write failed');
  } finally {
    interrupted.mockRestore();
  }
  await expect(new LargeSecureStore().getItem(name)).resolves.toBe(message);
});

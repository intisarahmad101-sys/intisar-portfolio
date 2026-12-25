import AsyncStorage from '@react-native-async-storage/async-storage';

/** Namespaced, JSON-typed wrapper around AsyncStorage. All keys live under one prefix. */
const PREFIX = '@nuvela/v1/';

export const StorageKeys = {
  onboarded: 'onboarded',
  session: 'session',
  settings: 'settings',
  bookings: 'bookings',
  bookingsCache: 'cache/bookings',
  servicesCache: 'cache/services',
  staffCache: 'cache/staff',
  chat: 'chat',
} as const;

export type StorageKey = (typeof StorageKeys)[keyof typeof StorageKeys];

export async function readJSON<T>(key: StorageKey, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    // Corrupt value or storage unavailable: behave as if nothing was saved.
    return fallback;
  }
}

export async function writeJSON<T>(key: StorageKey, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable. The app keeps working from memory.
  }
}

export async function removeKey(key: StorageKey): Promise<void> {
  try {
    await AsyncStorage.removeItem(PREFIX + key);
  } catch {
    // ignore
  }
}

/** Remove everything this app stored (used by "Sign out and clear data"). */
export async function clearAll(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(PREFIX)));
}

export interface Cached<T> {
  savedAt: string;
  data: T;
}

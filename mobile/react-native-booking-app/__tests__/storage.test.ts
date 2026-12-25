import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearAll, readJSON, removeKey, StorageKeys, writeJSON } from '../src/storage/storage';
import { validateLogin } from '../src/lib/validation';

beforeEach(() => AsyncStorage.clear());

describe('storage', () => {
  it('round-trips JSON under a namespaced key', async () => {
    await writeJSON(StorageKeys.settings, { theme: 'dark' });
    expect(await readJSON(StorageKeys.settings, {})).toEqual({ theme: 'dark' });
    expect(await AsyncStorage.getAllKeys()).toEqual(['@nuvela/v1/settings']);
  });

  it('returns the fallback for missing or corrupt values', async () => {
    expect(await readJSON(StorageKeys.session, null)).toBeNull();
    await AsyncStorage.setItem('@nuvela/v1/session', '{broken');
    expect(await readJSON(StorageKeys.session, 'fallback')).toBe('fallback');
  });

  it('removes one key or everything it owns, leaving other apps alone', async () => {
    await writeJSON(StorageKeys.chat, []);
    await writeJSON(StorageKeys.onboarded, true);
    await AsyncStorage.setItem('other-app', '1');
    await removeKey(StorageKeys.chat);
    expect(await readJSON(StorageKeys.chat, 'gone')).toBe('gone');
    await clearAll();
    expect(await AsyncStorage.getAllKeys()).toEqual(['other-app']);
  });
});

describe('validateLogin', () => {
  it('checks email format and password length', () => {
    expect(validateLogin('sara@example.com', 'demo1234')).toEqual({});
    expect(validateLogin('sara@', 'demo1234').email).toBeDefined();
    expect(validateLogin('sara@example.com', '123').password).toBeDefined();
  });
});

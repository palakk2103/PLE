import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * `localStorage` for the app.
 *
 * The web services read the session synchronously (`getStoredSales()`, the
 * access token in the api client), and keeping that shape is what lets them
 * be ported line for line. So everything stored is read into memory once at
 * boot (`hydrateStorage`, awaited by the splash screen), reads come from
 * memory, and writes go to memory immediately and to disk in the background.
 */
const cache = new Map();
let hydrated = false;

export async function hydrateStorage() {
  if (hydrated) return;
  try {
    const keys = await AsyncStorage.getAllKeys();
    const values = keys.length ? await AsyncStorage.getMany(keys) : {};
    Object.entries(values).forEach(([k, v]) => {
      if (v !== null && v !== undefined) cache.set(k, v);
    });
  } catch {
    /* A storage failure starts the app signed out rather than not at all. */
  }
  hydrated = true;
}

export const storage = {
  getItem(key) {
    return cache.has(key) ? cache.get(key) : null;
  },
  setItem(key, value) {
    const v = String(value);
    cache.set(key, v);
    AsyncStorage.setItem(key, v).catch(() => {});
  },
  removeItem(key) {
    cache.delete(key);
    AsyncStorage.removeItem(key).catch(() => {});
  },
};

export default storage;

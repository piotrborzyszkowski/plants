/**
 * Thin typed wrapper over AsyncStorage.
 *
 * Centralises JSON serialisation/deserialisation and error handling so
 * the rest of the codebase never imports AsyncStorage directly.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_PREFIX = '@plantera/';

function prefixedKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

/** Retrieve and parse a JSON value, or return `null` if missing. */
export async function getItem<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(prefixedKey(key));
    return raw != null ? (JSON.parse(raw) as T) : null;
  } catch (error) {
    console.error(`[Storage] Failed to get "${key}":`, error);
    return null;
  }
}

/** Serialise a value to JSON and persist it. */
export async function setItem<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(prefixedKey(key), JSON.stringify(value));
  } catch (error) {
    console.error(`[Storage] Failed to set "${key}":`, error);
  }
}

/** Remove a key from storage. */
export async function removeItem(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(prefixedKey(key));
  } catch (error) {
    console.error(`[Storage] Failed to remove "${key}":`, error);
  }
}


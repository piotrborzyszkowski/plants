/**
 * On-device cache for AI plant profiles.
 *
 * A profile depends only on *(plant, setting, climate zone)* — never on
 * the user — so caching it is correct rather than merely convenient, and
 * it is the largest saving available against the shared daily quota
 * (AI contract §1). The backend has no profile cache yet, so this is the
 * only one there is.
 *
 * List results are deliberately **not** cached: they are per-request.
 */
import { getItem, setItem, removeItem } from './asyncStorageClient';
import { ensureCurrentSchema } from './schemaVersion';
import type { PlantProfile } from '../api';

const CACHE_KEY = 'ai/profileCache';

/**
 * Profiles describe a species in a place, both of which change on the
 * scale of years — but not never, and the model improves. A month keeps
 * the quota saving while letting corrections through.
 */
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Keeps the cache from growing without bound; oldest entries go first. */
const MAX_ENTRIES = 50;

interface CacheEntry {
  profile: PlantProfile;
  /** Epoch ms. */
  storedAt: number;
}

type CacheShape = Record<string, CacheEntry>;

async function readCache(): Promise<CacheShape> {
  await ensureCurrentSchema();
  return (await getItem<CacheShape>(CACHE_KEY)) ?? {};
}

/** A cached profile for `key`, or `null` when absent or stale. */
export async function getCachedProfile(key: string): Promise<PlantProfile | null> {
  const cache = await readCache();
  const entry = cache[key];
  if (!entry) return null;

  if (Date.now() - entry.storedAt > TTL_MS) {
    // Drop it now rather than leaving it to be re-checked every time.
    delete cache[key];
    await setItem(CACHE_KEY, cache);
    return null;
  }
  return entry.profile;
}

/** Store a profile under `key`, evicting the oldest entries if needed. */
export async function putCachedProfile(
  key: string,
  profile: PlantProfile,
): Promise<void> {
  const cache = await readCache();
  cache[key] = { profile, storedAt: Date.now() };

  const keys = Object.keys(cache);
  if (keys.length > MAX_ENTRIES) {
    const oldestFirst = keys.sort((a, b) => cache[a].storedAt - cache[b].storedAt);
    for (const stale of oldestFirst.slice(0, keys.length - MAX_ENTRIES)) {
      delete cache[stale];
    }
  }

  await setItem(CACHE_KEY, cache);
}

/** Empty the cache — e.g. when the user changes their conditions. */
export async function clearProfileCache(): Promise<void> {
  await removeItem(CACHE_KEY);
}

/**
 * Persisted-schema guard.
 *
 * The stored shape carries a version (`SCHEMA_VERSION`). When what is on
 * disk was written by a different version, this drops the domain stores
 * and records the current one.
 *
 * **Dropping, not migrating, is deliberate.** The app has no released
 * users, so the only data a version change can destroy is a developer's
 * test data — while migration code, once written, is permanent: every
 * future shape has to keep reading every past one. That trade flips the
 * day the app ships, and this module is where the flip happens — the
 * version check stays, only the body of {@link ensureCurrentSchema}
 * would grow an upgrade path.
 *
 * Auth and subscription are **not** domain data and are never cleared:
 * a schema bump must not sign anyone out.
 */

import { SCHEMA_VERSION } from '../models';
import { getItem, removeItem, setItem } from './asyncStorageClient';

const VERSION_KEY = 'schema/version';

/**
 * Every key holding data shaped by the domain model. Anything added to
 * the model layer belongs here too, or it will outlive a version bump
 * and be read back at the wrong shape.
 */
const DOMAIN_KEYS = [
  'plants',
  'areas',
  'reminders',
  'reminder_occurrences',
  'locations',
  'locations/active',
  // Written by builds before locations existed; still dropped so the
  // value cannot linger unread.
  'conditions/local',
  'ai/profileCache',
  // Sync's watermark and dirty set describe the domain data above, so
  // they must be dropped in the same sweep. Otherwise a device believes
  // it already holds entities it just deleted and never re-downloads
  // them — the watermark survives, the rows it describes do not. Losing
  // these keys simply forces a full re-seed on the next sync, which is
  // the correct (if wasteful) recovery.
  'sync/meta',
  'sync/entities',
  'sync/blobs',
  'sync/serverState',
];

let inFlight: Promise<void> | null = null;

async function check(): Promise<void> {
  const stored = await getItem<number>(VERSION_KEY);
  if (stored === SCHEMA_VERSION) return;

  // A missing version means either a fresh install (nothing to drop) or
  // a build from before this guard existed (data at an unknown shape).
  // Clearing covers both, and costs the fresh install nothing.
  await Promise.all(DOMAIN_KEYS.map((key) => removeItem(key)));
  await setItem(VERSION_KEY, SCHEMA_VERSION);
}

/**
 * Run the version check, at most once per app session.
 *
 * Every domain repository awaits this before touching storage, so the
 * first read of any store is what triggers it — no app-startup ordering
 * to get right, and concurrent callers share the one check rather than
 * racing to clear the same keys.
 */
export function ensureCurrentSchema(): Promise<void> {
  if (!inFlight) {
    // Cache the promise, not its result: a failed check should be
    // retried rather than remembered as "done".
    inFlight = check().catch((error) => {
      inFlight = null;
      throw error;
    });
  }
  return inFlight;
}

/** Forget that the check ran. Test seam. */
export function resetSchemaGuardForTests(): void {
  inFlight = null;
}

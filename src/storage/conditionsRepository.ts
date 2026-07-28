/**
 * Persistence for the user's growing conditions.
 *
 * Collected once and attached to every AI call. Without it the model
 * cannot judge hardiness — `hardiness` comes back `null` and the
 * outdoor-only blocks are empty — so this is the single biggest quality
 * lever the client controls (AI contract §5.1).
 */
import { getItem, setItem, removeItem } from './asyncStorageClient';
import { ensureCurrentSchema } from './schemaVersion';
import type { LocalConditions } from '../api';

const CONDITIONS_KEY = 'conditions/local';

/**
 * The API rejects a mismatched branch with a 400 rather than ignoring
 * it, so a stored value that disagrees with itself must never be sent.
 * That happens easily enough across app versions or a half-finished
 * edit, so it is checked on the way out of storage.
 */
export function isValidConditions(value: unknown): value is LocalConditions {
  if (!value || typeof value !== 'object') return false;
  const conditions = value as LocalConditions;

  if (conditions.setting === 'indoor') {
    return (
      conditions.outdoor === undefined &&
      typeof conditions.indoor?.humidity?.level === 'string'
    );
  }
  if (conditions.setting === 'outdoor') {
    return (
      conditions.indoor === undefined &&
      typeof conditions.outdoor?.climateZone?.zone === 'string' &&
      conditions.outdoor.climateZone.zone.length > 0 &&
      typeof conditions.outdoor.windExposure === 'string'
    );
  }
  return false;
}

/** Load the stored conditions, or `null` when unset or unusable. */
export async function getStoredConditions(): Promise<LocalConditions | null> {
  await ensureCurrentSchema();
  const stored = await getItem<LocalConditions>(CONDITIONS_KEY);
  return isValidConditions(stored) ? stored : null;
}

/** Persist the conditions. Rejects a value the API would refuse. */
export async function saveConditions(conditions: LocalConditions): Promise<void> {
  if (!isValidConditions(conditions)) {
    throw new Error('Conditions must have exactly the branch matching their setting.');
  }
  await ensureCurrentSchema();
  await setItem(CONDITIONS_KEY, conditions);
}

/** Forget the stored conditions. */
export async function clearConditions(): Promise<void> {
  await removeItem(CONDITIONS_KEY);
}

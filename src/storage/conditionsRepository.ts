/**
 * Validation for a set of growing conditions.
 *
 * The conditions themselves live on a `Location` now
 * (`locationRepository`); what remains here is the branch check every
 * writer needs, kept where it has always been so the rule has one home.
 */
import type { LocalConditions } from '../api';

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

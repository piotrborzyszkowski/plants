/**
 * Shared helpers for the entity codecs in this directory.
 *
 * Two rules every codec must obey (docs/SYNC_PLAN.md §2.2, handoff §13):
 *  1. Preserve unknown keys — a field this build doesn't recognise must
 *     still survive a pull-then-push round trip, or an older client
 *     deletes it for every device the moment it edits the entity.
 *  2. Never echo `serverState` back into `data` — it is a sibling field on
 *     the wire, not part of the envelope these codecs read and write.
 */

/** Split a wire `data` object into the keys this build knows about and everything else. */
export function splitWireData(
  data: Record<string, unknown>,
  knownKeys: readonly string[],
): { known: Record<string, unknown>; rest: Record<string, unknown> } {
  const known: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (knownKeys.includes(key)) known[key] = value;
    else rest[key] = value;
  }
  return { known, rest };
}

/**
 * Where a codec stashes keys it didn't recognise on the way in, so they can
 * be written back out unchanged on the way out.
 *
 * The known local types (`Area`, `Plant`) are closed TS interfaces with no
 * field for "everything else", so the passthrough bag lives as a plain
 * property attached to the object rather than a change to the shared model
 * types — every other reader of `Area`/`Plant` only ever looks at the
 * fields it already knows about; only `toWire` reads this one.
 *
 * Deliberately a plain string-keyed property, not a `Symbol` — every write
 * in this app goes through `JSON.stringify` on the way into AsyncStorage,
 * which silently drops symbol-keyed properties. A `Symbol` would survive
 * exactly one in-memory round trip and then vanish the moment the entity
 * was persisted and reloaded, which is precisely the round trip this
 * exists to protect.
 */
const UNKNOWN_FIELDS_KEY = '__syncUnknownFields';

export function attachUnknownFields<T extends object>(entity: T, rest: Record<string, unknown>): T {
  if (Object.keys(rest).length === 0) return entity;
  return { ...entity, [UNKNOWN_FIELDS_KEY]: rest };
}

export function readUnknownFields(entity: object): Record<string, unknown> {
  return (entity as Record<string, unknown>)[UNKNOWN_FIELDS_KEY] as
    | Record<string, unknown>
    | undefined ?? {};
}

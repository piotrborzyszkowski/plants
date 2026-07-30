/**
 * Conflict resolution — what happens when a pulled change lands on an
 * entity that is also dirty locally.
 *
 * Default (and only, in v1) policy: **remote wins**. A tombstone always
 * beats a local edit, and there is no field-level merge (docs/SYNC_PLAN.md
 * §7 / handoff §7) — the whole point of last-writer-wins is that exactly
 * one version of the entity survives.
 *
 * Kept as an injectable function, not inlined into the engine, so a future
 * "local wins while the entity is open on screen" policy is a second
 * function here rather than a rewrite of the engine's pull loop.
 */

export type ConflictDecision = 'apply-remote' | 'keep-local';

export interface ConflictPolicy {
  resolve(): ConflictDecision;
}

export const remoteWinsPolicy: ConflictPolicy = {
  // Tombstone or live edit, remote always wins under this policy — there
  // is nothing to branch on. The identical-payload case from handoff §3.4
  // (a lost response echoed back) resolves to the same outcome as any
  // other remote change: apply it and clear dirty. It is only a distinct
  // case for future policies that keep the local edit by default.
  resolve: () => 'apply-remote',
};

/**
 * Structural equality for the "lost response" check — every field involved
 * is plain JSON-safe data (wire payloads, never functions or class
 * instances), so a recursive key/value walk is enough. Deliberately not a
 * `JSON.stringify` comparison: two objects with the same keys in a
 * different order stringify to different strings despite being equal, and
 * wire payloads from independently-serialised sources have no guaranteed
 * key order.
 */
export function payloadsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((value, index) => payloadsEqual(value, b[index]));
  }

  const aKeys = Object.keys(a as Record<string, unknown>);
  const bKeys = Object.keys(b as Record<string, unknown>);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((key) =>
    payloadsEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

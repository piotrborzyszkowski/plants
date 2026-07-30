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
  // is nothing to branch on.
  //
  // The handoff's §3.4 "identical payload" optimisation (compare the
  // pulled payload against the local one, clear `dirty` instead of
  // re-pushing) needs no code here: under remote-wins the engine already
  // clears `dirty` for *any* pulled change before applying it, so a lost
  // response echoed back converges on exactly the same outcome without a
  // comparison. It would only become a distinct case for a future policy
  // that keeps the local edit by default — at which point the comparison
  // belongs with that policy, not ahead of it.
  resolve: () => 'apply-remote',
};

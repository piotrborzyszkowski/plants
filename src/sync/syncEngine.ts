/**
 * The sync engine — one `sync()` call implements the whole client side of
 * `/v2/sync`: single-flight, bounded push/pull loop, reseed, backoff.
 * Direct transcription of docs/SYNC_PLAN.md §4 and the handoff's §3.2
 * pseudocode.
 */
import { isCognitoConfigured, isSignedIn } from '../api';
import { ApiError } from '../api/errors';
import * as SyncClient from '../api/syncClient';
import type { CheckinResponse, WireChange, WireEntity } from '../api/syncClient';
import * as Journal from '../storage/syncJournal';
import type { JournalEntry } from '../storage/syncJournal';
import { ENTITY_ADAPTERS, isSyncType } from './entityRegistry';
import type { SyncType } from './entityRegistry';
import { remoteWinsPolicy } from './conflict';
import { syncConfig } from './config';
import { SCHEMA_VERSION } from '../models';
import { notifyRemoteApplied, notifySyncStateChanged } from './syncEvents';
import { processUploadQueue } from './blobQueue';

export { onRemoteApplied, onSyncStateChanged, emitRemoteAppliedForTests } from './syncEvents';

const MAX_LOOP_ITERATIONS = 5;

/**
 * Backoff between retryable (5xx / network / timeout) failures, and the
 * cap on how many of them one run will sit through.
 *
 * Three, not five: the schedule is per-*run*, and a run that has failed
 * three times is not about to succeed on the fourth — meanwhile a manual
 * "Sync now" is holding a spinner for the whole time. Three steps is
 * ~7 s worst case instead of ~31 s. Nothing is lost by stopping: the
 * dirty set is durable and the next trigger picks it up, which is exactly
 * the handoff's "leaving work for the next trigger is always safe".
 */
const BACKOFF_MS = [1_000, 2_000, 4_000];
const MAX_RETRYABLE_FAILURES = BACKOFF_MS.length;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Backoff with jitter, so a fleet of devices retrying a recovering server doesn't march in lockstep. */
function backoffFor(failureCount: number): number {
  const base = BACKOFF_MS[Math.min(failureCount, BACKOFF_MS.length - 1)];
  return base + Math.random() * base * 0.25;
}

export type SkipReason = 'disabled' | 'signed-out' | 'backup-unavailable';

export type SyncOutcome =
  /** Preconditions not met; nothing was attempted. */
  | { status: 'skipped'; reason: SkipReason }
  /** Everything local reached the server and everything remote was applied. */
  | { status: 'synced' }
  /**
   * Real progress may have been made, but the run ended with work still
   * queued — the server kept failing, or the bounded loop ran out. Not an
   * error (nothing was lost, the next trigger resumes) but emphatically
   * not success either: reporting `synced` here is what would let a
   * manual "Sync now" claim it worked when nothing was pushed.
   */
  | { status: 'incomplete'; pending: number; lastError?: unknown }
  /** The run aborted on something unexpected. */
  | { status: 'error'; error: unknown };

// ──────────────────────── Single-flight ──────────────────────────

let currentRun: Promise<SyncOutcome> | null = null;

export interface SyncOptions {
  /**
   * Clear the `backupUnavailable` latch before running.
   *
   * A `403` parks sync for the whole session, which is right for
   * background triggers — re-asking on every foreground would be a
   * pointless request per launch. But it must not be a *permanent* latch:
   * a user who subscribes after seeing the upgrade card has to be able to
   * get sync back, and nothing else in the app ever clears it. An
   * explicit "Sync now" is precisely the signal that the user believes
   * something changed, so that is what re-arms it.
   */
  force?: boolean;
}

/**
 * Run a sync cycle. Concurrent callers all get the *same* in-flight
 * promise rather than starting their own — two overlapping runs would race
 * on the watermark and dirty flags (handoff mistake #4). A durable dirty
 * flag in the journal means a write that arrives mid-run is never lost,
 * just picked up by whichever trigger fires next — so coalescing here does
 * not need to force an extra run to stay correct.
 */
export function sync(options: SyncOptions = {}): Promise<SyncOutcome> {
  if (currentRun) return currentRun;
  currentRun = runSync(options)
    .catch((error): SyncOutcome => ({ status: 'error', error }))
    .finally(() => {
      currentRun = null;
      notifySyncStateChanged();
    });
  return currentRun;
}

// ──────────────────────── Batch building ─────────────────────────

interface BatchEntry {
  entry: JournalEntry;
  change: WireChange;
}

async function buildBatch(
  dirty: JournalEntry[],
  maxEntities: number,
  maxBytes: number,
): Promise<BatchEntry[]> {
  const byType = new Map<SyncType, JournalEntry[]>();
  for (const entry of dirty) {
    if (!isSyncType(entry.type)) continue;
    const list = byType.get(entry.type) ?? [];
    list.push(entry);
    byType.set(entry.type, list);
  }

  // Look up each dirty entity's current local data, one getAll() per
  // touched type rather than per entity.
  const localById = new Map<string, unknown>(); // `${type}:${id}` -> entity
  for (const [type, entries] of byType) {
    const all = await ENTITY_ADAPTERS[type].getAll();
    const ids = new Set(entries.map((e) => e.id));
    for (const entity of all) {
      if (ids.has(entity.id)) localById.set(`${type}:${entity.id}`, entity);
    }
  }

  const batch: BatchEntry[] = [];
  let bytes = 0;
  for (const entry of dirty) {
    if (!isSyncType(entry.type)) continue;
    if (batch.length >= maxEntities) break;

    let change: WireChange;
    if (entry.deleted) {
      change = { type: entry.type, id: entry.id, deleted: true };
    } else {
      const local = localById.get(`${entry.type}:${entry.id}`);
      if (local === undefined) {
        // Dirty but the entity is gone locally with no tombstone recorded —
        // shouldn't happen (deletes always go through markDeleted), but
        // skip rather than push a phantom change.
        continue;
      }
      const adapter = ENTITY_ADAPTERS[entry.type];
      const wireData = adapter.attachBlobFields
        ? await adapter.attachBlobFields(adapter.toWire(local), local)
        : adapter.toWire(local);
      change = { type: entry.type, id: entry.id, data: wireData, schemaVersion: SCHEMA_VERSION };
    }

    const size = JSON.stringify(change).length;
    if (batch.length > 0 && bytes + size > maxBytes) break;
    bytes += size;
    batch.push({ entry, change });
  }
  return batch;
}

// ──────────────────────── Applying pulled entities ───────────────

/**
 * Apply one page of pulled entities and announce it.
 *
 * The announcement belongs here, per page, rather than once at the end of
 * the run: a first sync of a large account then renders progressively —
 * the user watches plants appear page by page instead of facing a spinner
 * until the last of N pages lands.
 */
async function applyPulledEntities(entities: WireEntity[]): Promise<void> {
  const appliedTypes = new Set<SyncType>();
  const byType = new Map<SyncType, Array<{ id: string; deleted: boolean; data?: unknown }>>();
  // Blobs this page found but hasn't downloaded yet. Reconciling them has
  // to wait until every write below has committed — see
  // `sync/blobs/photoFields.ts` for why starting it any earlier races the
  // two writes.
  const pendingReconciliations: Array<{ type: SyncType; id: string; blobIds: string[] }> = [];

  for (const entity of entities) {
    if (!isSyncType(entity.type)) {
      console.warn(`[sync] ignoring pulled entity of unknown type "${entity.type}"`);
      continue;
    }
    if (
      entity.schemaVersion !== undefined &&
      entity.schemaVersion > SCHEMA_VERSION &&
      !entity.deleted
    ) {
      // A newer build wrote this. Applying it here — and later pushing it
      // back — would downgrade fields this build doesn't understand,
      // deleting them for every device (handoff §13). Leave it untouched.
      console.warn(
        `[sync] quarantining ${entity.type}:${entity.id} — schemaVersion ${entity.schemaVersion} is newer than this build (${SCHEMA_VERSION})`,
      );
      continue;
    }

    const local = await Journal.getEntry(entity.type, entity.id);
    if (local?.dirty) {
      const decision = remoteWinsPolicy.resolve();
      if (decision === 'keep-local') continue;
      // 'apply-remote': the pending local edit is discarded in favour of
      // whichever change the server accepted first.
      await Journal.clearDirty(entity.type, entity.id);
    }

    let data: unknown;
    if (entity.deleted) {
      data = undefined;
    } else {
      const adapter = ENTITY_ADAPTERS[entity.type];
      const fromWire = adapter.fromWire(entity.id, entity.data ?? {});
      if (adapter.resolveBlobFields) {
        const resolved = await adapter.resolveBlobFields(fromWire, entity.data ?? {});
        data = resolved.entity;
        if (resolved.pendingBlobIds.length > 0) {
          pendingReconciliations.push({ type: entity.type, id: entity.id, blobIds: resolved.pendingBlobIds });
        }
      } else {
        data = fromWire;
      }
    }
    const list = byType.get(entity.type) ?? [];
    list.push({ id: entity.id, deleted: entity.deleted, data });
    byType.set(entity.type, list);

    if (entity.deleted) {
      await Journal.forgetEntry(entity.type, entity.id);
    } else {
      await Journal.recordPulled(entity.type, entity.id, entity.version, false, entity.schemaVersion);
    }
    if (entity.serverState) {
      await Journal.setServerState(entity.type, entity.id, entity.serverState);
    }
    appliedTypes.add(entity.type);
  }

  for (const [type, changes] of byType) {
    await ENTITY_ADAPTERS[type].applyRemote(changes);
  }

  notifyRemoteApplied(appliedTypes);

  // Only now — after every write above has committed — is it safe to let
  // a download race to completion and patch its entity; nothing more can
  // clobber it after this point in *this* apply, and any earlier point
  // could.
  for (const { type, id, blobIds } of pendingReconciliations) {
    void ENTITY_ADAPTERS[type].reconcileBlobFields?.(id, blobIds);
  }
}

/**
 * Apply an initial page (already fetched, e.g. from a `checkin`'s "behind"
 * response) and follow `nextSince` to the end, committing the watermark
 * exactly once at the end — matching the handoff's §3.2 pseudocode, and
 * §3.3's rule that a partial page must never look committed.
 *
 * `pendingPage` records that a pull is underway from `startSince`. Because
 * `lastSyncedVersion` itself does not move until this whole function
 * returns, a crash partway through simply leaves the watermark where it
 * was — the next sync resumes from the same `since` and re-applies
 * whatever was already applied, which is safe (handoff: "applying a page
 * twice is harmless").
 */
async function drainAndCommit(
  initial: { changes: WireEntity[]; nextSince?: number; head: number },
  startSince: number,
): Promise<void> {
  await Journal.setMeta({ pendingPage: { since: startSince } });

  await applyPulledEntities(initial.changes);
  let cursor = initial.nextSince;
  let finalHead = initial.head;

  while (cursor !== undefined) {
    const page = await SyncClient.getChanges(cursor);
    await applyPulledEntities(page.changes);
    finalHead = page.head;
    cursor = page.nextSince;
  }

  await Journal.setMeta({
    lastSyncedVersion: finalHead,
    lastSuccessAt: new Date().toISOString(),
    pendingPage: null,
  });
}

// ──────────────────────── Reseed (409 RESEED_REQUIRED) ───────────

/**
 * §8.3 of the handoff: our watermark is unreadable to the server (too far
 * behind its tombstone retention, or restored from a support snapshot).
 * Keep every unsynced local edit, replace the local view of everything
 * else with a fresh full pull, then re-apply the kept edits on top and let
 * the main loop push them.
 */
async function reseed(): Promise<void> {
  const dirty = await Journal.listDirty();
  const pending = await buildBatch(dirty, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);

  await Journal.clearJournal();

  const first = await SyncClient.getChanges(0);
  await drainAndCommit({ changes: first.changes, nextSince: first.nextSince, head: first.head }, 0);

  // Re-apply the kept edits as fresh local edits — this also restores an
  // entity that only ever existed locally and was overwritten (or absent)
  // in the pull we just applied.
  for (const { change } of pending) {
    if (change.deleted) {
      // `markDeleted` already does exactly the right thing whether or not
      // the reseed pull found a version for this id: if it did (the
      // entity is live somewhere the server knows about), this tombstones
      // it for push; if it didn't (a pure local create+delete the server
      // never saw), the entry stays absent and nothing is pushed — the
      // same rule as an ordinary delete of a never-synced entity.
      await Journal.markDeleted(change.type, change.id);
    } else {
      const type = change.type as SyncType;
      const adapter = ENTITY_ADAPTERS[type];
      const fromWire = adapter.fromWire(change.id, change.data ?? {});
      // Must resolve blob fields, exactly as the pull path does. `fromWire`
      // alone leaves `photoUris`/`photoUri` empty by design (a local file
      // path never travels on the wire), so re-applying its bare output
      // over what the reseed pull just restored would blank out the photo
      // on every entity that happened to be dirty — the file still on
      // disk, the blob still on the server, but nothing referencing it.
      const data = adapter.resolveBlobFields
        ? (await adapter.resolveBlobFields(fromWire, change.data ?? {})).entity
        : fromWire;
      await adapter.applyRemote([{ id: change.id, deleted: false, data }]);
      // Preserves whatever version the reseed pull just recorded (if any)
      // while flagging the entity dirty again for push.
      await Journal.markDirty(change.type, change.id);
    }
  }
}

// ──────────────────────── Error handling ─────────────────────────

type CheckinOutcome =
  | { kind: 'response'; response: CheckinResponse }
  | { kind: 'reseed' }
  | { kind: 'backup-unavailable' }
  | { kind: 'retry-smaller' }
  | { kind: 'quarantined' }
  | { kind: 'backoff'; error: unknown };

async function checkinWithQuarantine(
  batch: BatchEntry[],
  meta: Journal.SyncMeta,
): Promise<CheckinOutcome> {
  try {
    const response = await SyncClient.checkin(
      meta.lastSyncedVersion,
      batch.map((b) => b.change),
      meta.deviceId,
    );
    return { kind: 'response', response };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;

    if (error.status === 403) return { kind: 'backup-unavailable' };
    if (error.code === 'RESEED_REQUIRED') return { kind: 'reseed' };
    if (error.status === 413) {
      if (batch.length > 1) return { kind: 'retry-smaller' };
      // A single entity is itself too large — nothing smaller to try.
      console.error(
        `[sync] quarantining ${batch[0].change.type}:${batch[0].change.id} — too large to push even alone`,
      );
      await Journal.clearDirty(batch[0].change.type, batch[0].change.id);
      return { kind: 'quarantined' };
    }
    if (error.status === 400) {
      if (batch.length > 1) return { kind: 'retry-smaller' };
      console.error(
        `[sync] quarantining ${batch[0].change.type}:${batch[0].change.id} after a 400 (${error.message}) — it will not be retried as-is`,
      );
      await Journal.clearDirty(batch[0].change.type, batch[0].change.id);
      return { kind: 'quarantined' };
    }
    if (error.isRetryable) return { kind: 'backoff', error };
    throw error;
  }
}

// ──────────────────────── Main loop ──────────────────────────────

async function runSync(options: SyncOptions): Promise<SyncOutcome> {
  if (!syncConfig.enabled) return { status: 'skipped', reason: 'disabled' };
  if (!isCognitoConfigured()) return { status: 'skipped', reason: 'signed-out' };
  if (!(await isSignedIn())) return { status: 'skipped', reason: 'signed-out' };

  if (options.force) await Journal.setMeta({ backupUnavailable: false });

  let meta = await Journal.getMeta();
  if (meta.backupUnavailable) return { status: 'skipped', reason: 'backup-unavailable' };

  // A pull that didn't finish committing last time takes priority over
  // anything else — the watermark hasn't moved, so this just resumes.
  if (meta.pendingPage) {
    const resumeSince = meta.pendingPage.since;
    const first = await SyncClient.getChanges(resumeSince);
    await drainAndCommit(
      { changes: first.changes, nextSince: first.nextSince, head: first.head },
      resumeSince,
    );
    meta = await Journal.getMeta();
  }

  // Learn the server's configured push cap once per run, so a batch is
  // sized correctly from the first attempt instead of discovering it by
  // trial-and-error via 413s — each wasted round trip is one iteration of
  // the bounded loop below that isn't spent making progress. `maxPushBytes`
  // is a fixed transaction-payload ceiling, not server-reported, so it is
  // left at its cached/default value.
  try {
    const state = await SyncClient.getSyncState();
    await Journal.setMeta({
      maxPushEntities: state.limits.maxPushEntities,
      pullPageSize: state.limits.pullPageSize,
    });
    meta = await Journal.getMeta();
  } catch {
    // Not fatal — keep whatever was cached (or the built-in defaults).
  }

  // Drive any queued photo uploads before the push loop, so a photo that
  // finishes uploading here is already referenced by `photoBlobIds` in
  // the very same sync() call rather than waiting for the next trigger.
  // A no-op (and cheap) when `blobStorageDisabled` or nothing is queued.
  notifyRemoteApplied(await processUploadQueue());

  let batchLimit = meta.maxPushEntities;
  let retryableFailures = 0;
  let lastError: unknown;
  // Only a loop that *finishes its work* may call itself synced. Every
  // other exit — running out of iterations, giving up on a failing
  // server — has to say so.
  let completed = false;

  for (let iteration = 0; iteration < MAX_LOOP_ITERATIONS; iteration++) {
    const dirty = await Journal.listDirty();
    const batch = await buildBatch(dirty, batchLimit, meta.maxPushBytes);

    // Always check in, even with an empty batch — a pull-only cycle (the
    // periodic trigger, or a device with nothing local to push) still
    // needs to ask what it's missing.
    const outcome = await checkinWithQuarantine(batch, meta);

    if (outcome.kind === 'backup-unavailable') {
      await Journal.setMeta({ backupUnavailable: true });
      return { status: 'skipped', reason: 'backup-unavailable' };
    }
    if (outcome.kind === 'reseed') {
      await reseed();
      meta = await Journal.getMeta();
      continue;
    }
    if (outcome.kind === 'retry-smaller') {
      batchLimit = Math.max(1, Math.floor(batch.length / 2));
      continue;
    }
    if (outcome.kind === 'quarantined') {
      continue; // one bad entity dropped; retry the rest next iteration
    }
    if (outcome.kind === 'backoff') {
      lastError = outcome.error;
      retryableFailures++;
      if (retryableFailures >= MAX_RETRYABLE_FAILURES) break;
      await delay(backoffFor(retryableFailures - 1));
      continue;
    }

    const response = outcome.response;

    if (response.pushApplied) {
      await applyPulledEntities(response.changes);
      for (const applied of response.applied) {
        const dirtySeqAtBuild = batch.find(
          (b) => b.change.type === applied.type && b.change.id === applied.id,
        )?.entry.dirtySeq ?? null;
        await Journal.recordAcked(applied.type, applied.id, applied.version, dirtySeqAtBuild);
      }
      await Journal.setMeta({
        lastSyncedVersion: response.head,
        lastSuccessAt: new Date().toISOString(),
      });
      meta = await Journal.getMeta();

      if ((await Journal.listDirty()).length === 0) {
        completed = true;
        break;
      }
      continue; // more dirty remains (this batch was chunked, or a new
                // edit landed mid-run) — loop again
    }

    // pushApplied: false — we were behind (or lost a race). Nothing in
    // `changes` acknowledges our push; page to the end, then retry it.
    await drainAndCommit(
      { changes: response.changes, nextSince: response.nextSince, head: response.head },
      meta.lastSyncedVersion,
    );
    meta = await Journal.getMeta();
    // loop again with the same (still dirty) batch, now against the
    // watermark we just caught up to
  }

  if (completed) return { status: 'synced' };
  const pending = (await Journal.listDirty()).length;
  return { status: 'incomplete', pending, ...(lastError !== undefined ? { lastError } : {}) };
}

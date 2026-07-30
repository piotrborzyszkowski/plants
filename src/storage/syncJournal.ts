/**
 * Sync journal — sidecar bookkeeping for `/v2/sync`.
 *
 * Every domain repository (`area`, `plant`, `location`, `reminder`) keeps its
 * own storage key untouched; this module tracks the *sync* state of each
 * entity in it — server version, dirty flag, tombstone — without the
 * repositories or their existing consumers ever needing to know sync exists.
 *
 * Entities are keyed by `(type, id)` in a **nested** map rather than a
 * `"type:id"` string, because entity ids may themselves contain colons
 * (`^[A-Za-z0-9_.:-]{1,128}$` — see the sync contract), which a flat key
 * cannot split back apart unambiguously. Wire `type` names cannot contain a
 * colon, so nesting by type first is unambiguous.
 */
import { getItem, removeItem, setItem } from './asyncStorageClient';
import { ensureCurrentSchema } from './schemaVersion';

const META_KEY = 'sync/meta';
const ENTITIES_KEY = 'sync/entities';
const SERVER_STATE_KEY = 'sync/serverState';
const BLOB_QUEUE_KEY = 'sync/blobs';

// ──────────────────────── Types ──────────────────────────────────

export interface SyncMeta {
  /** Server head this device last synced through. `0` before first sync. */
  lastSyncedVersion: number;
  /** ISO-8601 timestamp of the last sync that fully committed, or `null`. */
  lastSuccessAt: string | null;
  /** Stable per-install id sent as `deviceId` (diagnostics only, per the contract). */
  deviceId: string;
  /** Monotonic counter behind `dirtySeq` — never decreases, survives restarts. */
  dirtySeqCounter: number;
  /** `403` was seen: entitlement gate is enforced and this account lacks it. */
  backupUnavailable: boolean;
  /** `503 BLOB_STORAGE_DISABLED` was seen: no bucket in this environment. */
  blobStorageDisabled: boolean;
  /**
   * A pull page was applied but the watermark advance / cleanup did not
   * finish committing — set before applying a page, cleared after. If this
   * survives a crash, the pull must resume from `since` rather than being
   * assumed complete (a partial page must never look like "in sync").
   */
  pendingPage: { since: number } | null;
  /** Server-configured limits, cached from `GET /v2/sync/state`. */
  maxPushEntities: number;
  maxPushBytes: number;
  pullPageSize: number;
}

const DEFAULT_META: Omit<SyncMeta, 'deviceId'> = {
  lastSyncedVersion: 0,
  lastSuccessAt: null,
  dirtySeqCounter: 0,
  backupUnavailable: false,
  blobStorageDisabled: false,
  pendingPage: null,
  maxPushEntities: 99,
  maxPushBytes: 3 * 1024 * 1024,
  pullPageSize: 200,
};

/** One entity's sync state. Never holds the entity's `data` — the domain
 * repository owns that; this is purely bookkeeping. */
export interface JournalEntry {
  type: string;
  id: string;
  /** Server-assigned version, or `null` if never accepted by the server. */
  version: number | null;
  /** True if the last known state of this entity is a tombstone. */
  deleted: boolean;
  /** True if there is a local change not yet acknowledged by the server. */
  dirty: boolean;
  /** Local edit order. Set whenever `dirty` becomes true; `null` otherwise. */
  dirtySeq: number | null;
  /** The wire `schemaVersion` last pushed or pulled for this entity. */
  schemaVersion: number | null;
}

type TypeMap = Record<string, JournalEntry>; // keyed by id
type EntitiesMap = Record<string, TypeMap>; // keyed by type

// Same `{ type: { id: value } }` nesting as `EntitiesMap`, but for an
// arbitrary JSON value rather than a `JournalEntry` — used by the
// server-state sidecar below, which stores server-owned blobs, not
// journal bookkeeping.
type ValueByTypeAndId<V> = Record<string, Record<string, V>>;

// ──────────────────────── Low-level storage ──────────────────────

let deviceIdCache: string | null = null;

function newDeviceId(): string {
  // A device id is diagnostics-only per the contract, not an identity —
  // Math.random is fine, and keeps this module free of a Crypto import
  // that every repository would otherwise have to mock in tests.
  return `dev-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export async function getMeta(): Promise<SyncMeta> {
  // Must run before any read/write here, same as every domain repository:
  // a schema bump clears `sync/meta` and `sync/entities` alongside the
  // domain data they describe, and that clear must land before this
  // module's own writes or a fresh write can be wiped by a guard check
  // that only just got around to running.
  await ensureCurrentSchema();
  const stored = await getItem<Partial<SyncMeta>>(META_KEY);
  const deviceId = stored?.deviceId ?? deviceIdCache ?? newDeviceId();
  deviceIdCache = deviceId;
  const meta: SyncMeta = { ...DEFAULT_META, ...stored, deviceId };
  if (!stored?.deviceId) {
    // Persist the freshly minted id so it survives past this call.
    await setItem(META_KEY, meta);
  }
  return meta;
}

export async function setMeta(patch: Partial<SyncMeta>): Promise<SyncMeta> {
  const current = await getMeta();
  const next: SyncMeta = { ...current, ...patch };
  await setItem(META_KEY, next);
  return next;
}

async function readEntities(): Promise<EntitiesMap> {
  await ensureCurrentSchema();
  return (await getItem<EntitiesMap>(ENTITIES_KEY)) ?? {};
}

async function writeEntities(entities: EntitiesMap): Promise<void> {
  await setItem(ENTITIES_KEY, entities);
}

function blankEntry(type: string, id: string): JournalEntry {
  return { type, id, version: null, deleted: false, dirty: false, dirtySeq: null, schemaVersion: null };
}

// ──────────────────────── Entry access ───────────────────────────

export async function getEntry(type: string, id: string): Promise<JournalEntry | null> {
  const entities = await readEntities();
  return entities[type]?.[id] ?? null;
}

/** Every journal entry, any type. Order is not meaningful. */
export async function listAllEntries(): Promise<JournalEntry[]> {
  const entities = await readEntities();
  return Object.values(entities).flatMap((byId) => Object.values(byId));
}

/** Dirty entries across all types, oldest local edit first. */
export async function listDirty(): Promise<JournalEntry[]> {
  const all = await listAllEntries();
  return all
    .filter((e) => e.dirty)
    .sort((a, b) => (a.dirtySeq ?? 0) - (b.dirtySeq ?? 0));
}

async function putEntry(entry: JournalEntry): Promise<void> {
  const entities = await readEntities();
  entities[entry.type] = { ...entities[entry.type], [entry.id]: entry };
  await writeEntities(entities);
}

async function removeEntry(type: string, id: string): Promise<void> {
  const entities = await readEntities();
  if (!entities[type]?.[id]) return;
  const { [id]: _removed, ...rest } = entities[type];
  entities[type] = rest;
  await writeEntities(entities);
}

// ──────────────────────── Dirty tracking ─────────────────────────

/**
 * Mark an entity dirty after a local create/update. Bumps the durable
 * `dirtySeq` counter so push order matches local edit order even across
 * restarts.
 *
 * Called **before** the repository's own write commits (see the
 * repositories) — the two writes aren't transactional, and a crash between
 * them must land on the side of "one redundant push" rather than "an edit
 * that silently never reaches the server".
 */
export async function markDirty(type: string, id: string): Promise<void> {
  const meta = await getMeta();
  const nextSeq = meta.dirtySeqCounter + 1;
  await setMeta({ dirtySeqCounter: nextSeq });

  const existing = await getEntry(type, id);
  const entry: JournalEntry = {
    ...(existing ?? blankEntry(type, id)),
    dirty: true,
    deleted: false,
    dirtySeq: nextSeq,
  };
  await putEntry(entry);
}

/**
 * Mark an entity deleted after a local delete.
 *
 * An entity the server has never seen (no `version` yet) has nothing to
 * tombstone — the journal entry is simply dropped, so a local
 * create-then-delete before the first sync produces no network traffic at
 * all, rather than a create followed by a delete of something the server
 * never received.
 */
export async function markDeleted(type: string, id: string): Promise<void> {
  const existing = await getEntry(type, id);
  if (!existing || existing.version === null) {
    await removeEntry(type, id);
    return;
  }

  const meta = await getMeta();
  const nextSeq = meta.dirtySeqCounter + 1;
  await setMeta({ dirtySeqCounter: nextSeq });

  await putEntry({ ...existing, dirty: true, deleted: true, dirtySeq: nextSeq });
}

/** Clear the dirty flag unconditionally (remote-wins / identical-payload paths). */
export async function clearDirty(type: string, id: string): Promise<void> {
  const existing = await getEntry(type, id);
  if (!existing) return;
  await putEntry({ ...existing, dirty: false, dirtySeq: null });
}

/**
 * Record the server's acknowledgement of a pushed entity.
 *
 * The version is recorded unconditionally — it is genuinely what the
 * server now calls this entity, whether or not the local copy has since
 * moved on. The dirty flag is cleared **only if** `dirtySeq` still matches
 * what it was when the push was built: if a new local edit landed while the
 * push was in flight, the acknowledgement is for an older payload, and
 * clearing dirty here would silently drop that newer edit until the next
 * app restart happened to notice — the classic in-flight-edit race.
 */
export async function recordAcked(
  type: string,
  id: string,
  version: number,
  dirtySeqAtPush: number | null,
  schemaVersion?: number,
): Promise<void> {
  const existing = (await getEntry(type, id)) ?? blankEntry(type, id);
  const stillSameEdit = existing.dirtySeq === dirtySeqAtPush;
  await putEntry({
    ...existing,
    version,
    schemaVersion: schemaVersion ?? existing.schemaVersion,
    dirty: stillSameEdit ? false : existing.dirty,
    dirtySeq: stillSameEdit ? null : existing.dirtySeq,
  });
}

/**
 * Record what a pull told us about an entity's server state, without
 * touching the dirty flag — that decision belongs to the conflict resolver,
 * which has to see the entity's local `data` first.
 */
export async function recordPulled(
  type: string,
  id: string,
  version: number,
  deleted: boolean,
  schemaVersion?: number,
): Promise<void> {
  const existing = (await getEntry(type, id)) ?? blankEntry(type, id);
  await putEntry({ ...existing, version, deleted, schemaVersion: schemaVersion ?? existing.schemaVersion });
}

/** Forget an entity entirely — used once a tombstone's delete has been applied locally. */
export async function forgetEntry(type: string, id: string): Promise<void> {
  await removeEntry(type, id);
}

// ──────────────────────── Server state ───────────────────────────

/**
 * Server-owned data the client must display but never own (today: a
 * plant's AI analysis, under `serverState.state`). Kept beside the entity,
 * read-only, and never merged into its `data` — see the `plant` codec and
 * docs/SYNC_PLAN.md §2.1 rule 2. Not yet surfaced in any screen.
 */
async function readServerStateMap(): Promise<ValueByTypeAndId<Record<string, unknown>>> {
  await ensureCurrentSchema();
  return (await getItem<ValueByTypeAndId<Record<string, unknown>>>(SERVER_STATE_KEY)) ?? {};
}

export async function setServerState(
  type: string,
  id: string,
  serverState: Record<string, unknown>,
): Promise<void> {
  const map = await readServerStateMap();
  map[type] = { ...map[type], [id]: serverState };
  await setItem(SERVER_STATE_KEY, map);
}

export async function getServerState(
  type: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const map = await readServerStateMap();
  return map[type]?.[id] ?? null;
}

// ──────────────────────── Blob upload queue ───────────────────────

/**
 * A photo captured offline, waiting to be uploaded (handoff §9). Keyed by
 * the photo's own local URI, not by `blobId` — the id is server-assigned
 * and doesn't exist until a slot has been requested, so the local file is
 * the only stable handle available from the moment the photo is captured.
 */
export interface BlobQueueEntry {
  localUri: string;
  /** Assigned once a slot is granted; `null` while still pending. */
  blobId: string | null;
  state: 'pending' | 'uploading' | 'uploaded' | 'failed';
  attempts: number;
}

async function readBlobQueue(): Promise<Record<string, BlobQueueEntry>> {
  await ensureCurrentSchema();
  return (await getItem<Record<string, BlobQueueEntry>>(BLOB_QUEUE_KEY)) ?? {};
}

async function writeBlobQueue(queue: Record<string, BlobQueueEntry>): Promise<void> {
  await setItem(BLOB_QUEUE_KEY, queue);
}

/** Enqueue a captured photo for upload. A no-op if it's already queued or uploaded. */
export async function queueBlobUpload(localUri: string): Promise<void> {
  const queue = await readBlobQueue();
  if (queue[localUri]) return;
  queue[localUri] = { localUri, blobId: null, state: 'pending', attempts: 0 };
  await writeBlobQueue(queue);
}

/** Entries still needing an upload attempt — pending or previously failed. */
export async function listPendingBlobUploads(): Promise<BlobQueueEntry[]> {
  const queue = await readBlobQueue();
  return Object.values(queue).filter((e) => e.state === 'pending' || e.state === 'failed');
}

export async function markBlobUploading(localUri: string): Promise<void> {
  const queue = await readBlobQueue();
  const entry = queue[localUri];
  if (!entry) return;
  queue[localUri] = { ...entry, state: 'uploading', attempts: entry.attempts + 1 };
  await writeBlobQueue(queue);
}

/** Record a completed upload — the id other devices will reference this photo by. */
export async function recordBlobUploaded(localUri: string, blobId: string): Promise<void> {
  const queue = await readBlobQueue();
  const entry = queue[localUri];
  queue[localUri] = { ...(entry ?? { localUri, attempts: 0 }), blobId, state: 'uploaded' };
  await writeBlobQueue(queue);
}

export async function markBlobFailed(localUri: string): Promise<void> {
  const queue = await readBlobQueue();
  const entry = queue[localUri];
  if (!entry) return;
  queue[localUri] = { ...entry, state: 'failed' };
  await writeBlobQueue(queue);
}

/** Drop a queue entry — an abandoned upload costs nothing and is invisible to users. */
export async function forgetBlobUpload(localUri: string): Promise<void> {
  const queue = await readBlobQueue();
  if (!queue[localUri]) return;
  const { [localUri]: _removed, ...rest } = queue;
  await writeBlobQueue(rest);
}

/** The server-assigned id for a local photo, once uploaded — `null` if not yet. */
export async function getBlobIdForUri(localUri: string): Promise<string | null> {
  const queue = await readBlobQueue();
  const entry = queue[localUri];
  return entry?.state === 'uploaded' ? entry.blobId : null;
}

/**
 * The reverse of {@link getBlobIdForUri}: if *this device* is the one that
 * uploaded `blobId`, its own local file — not a re-download of the same
 * bytes it already has. Checked before ever hitting the network, which is
 * what stops a pull echoing this device's own push (a lost-response retry,
 * or simply another field changing on the same entity) from either
 * re-downloading a photo this device already has, or — worse — briefly
 * losing the reference to it because nothing has been *downloaded* for
 * this blobId yet.
 */
export async function getUriForBlobId(blobId: string): Promise<string | null> {
  const queue = await readBlobQueue();
  for (const entry of Object.values(queue)) {
    if (entry.state === 'uploaded' && entry.blobId === blobId) return entry.localUri;
  }
  return null;
}

// ──────────────────────── Test / reset seams ─────────────────────

/**
 * Wipe all sync state. Used by the reseed path and by tests.
 *
 * The blob upload queue is deliberately **not** cleared here — a reseed
 * discards this device's view of *entities*, but a photo waiting to
 * upload is still sitting on disk and still needs to go out; losing
 * track of it would leave an orphaned file with nothing to reference it.
 */
export async function clearJournal(): Promise<void> {
  await removeItem(META_KEY);
  await removeItem(ENTITIES_KEY);
  await removeItem(SERVER_STATE_KEY);
  deviceIdCache = null;
}

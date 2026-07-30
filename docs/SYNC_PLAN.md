# Cloud sync — mobile implementation plan

Implementation plan for the `/v2/sync` contract described in the backend
handoff, against **this** app as it stands today. Nothing here is built yet;
this document is the design and the order of work.

**Guiding rule:** the app stays local-first. Every screen keeps reading and
writing AsyncStorage synchronously through the existing repositories, and sync
is a background process that reconciles that store with the server. No screen
ever awaits the network to show or save data.

---

## 1. Where the app is today

| Fact | Consequence for sync |
|---|---|
| All domain data is local: `plants`, `areas`, `locations`, `reminders`, `reminder_occurrences` keys in AsyncStorage, one JSON array per key (`src/storage/*Repository.ts`) | Already offline-first. Sync bolts on; it does not replace the store |
| `src/api/areasClient.ts` / `plantsClient.ts` exist but **no screen imports them** — the CRUD write path is unused | Clean slate: `/v2/sync` can be the *only* server write path for garden data, which is what the handoff recommends (§12.2). No dual-write coherence problem to reason about |
| `DataContext` funnels every area/plant mutation through the repositories | One choke point to hook dirty-tracking into |
| `httpClient` handles auth, one refresh-and-replay on 401, and its own 502/network backoff — but **drops the `code` field** from error payloads | Sync branches on `code` (`RESEED_REQUIRED`, `PUSH_TOO_LARGE`, `BLOB_STORAGE_DISABLED`). `httpClient` needs a two-line change; sync calls must also opt out of the built-in retry so the engine owns backoff |
| No connectivity library — no `NetInfo`, no `expo-network` | "Sync when the network comes back" needs a new dependency |
| `AppState` foregrounding is already used in `RemindersContext` | Copy that pattern for the foreground trigger |
| `storage/schemaVersion.ts` **drops** all domain keys on a `SCHEMA_VERSION` bump | Landmine: dropping local rows while keeping a watermark makes those entities permanently invisible to this device. The guard must also reset sync state — see §7.1 |
| Photos are local file URIs (`photoUris`, `photoUri`); voice notes likewise | Photos need the blob pipeline. Voice notes **cannot** be synced — the blob endpoint only accepts `image/*` (§6.4) |
| Jest setup already provides in-memory AsyncStorage + SecureStore doubles and real UUIDs | The whole engine is testable against a fake server with no new harness work |

---

## 2. Entity mapping

The server names three types (`garden`, `area`, `plant`) whose `data` fields are
mirrored into the pre-sync CRUD tables. Anything outside those field names lives
only in `data` and round-trips verbatim. That gives a clean split.

| Local model | Wire `type` | Notes |
|---|---|---|
| `Area` | `area` | `name` → `name`, `description` → `description`. `photoBlobIds`, `conditions`, `locationId` are ours alone |
| `Plant` | `plant` | See mapping caveats below |
| `Location` (garden/home place) | `location` | Custom type, verbatim round-trip. **Not** `garden` — the server's `garden` carries mirrored fields we don't have, and our `Location` is a climate record, not a garden |
| `Reminder` | `reminder` | Custom type, verbatim |
| `ReminderOccurrence` | *(not synced in v1)* | Regenerated locally from reminders and bound to local notification ids. See §9 open question |
| active location, auth session, subscription, `ai/profileCache` | *(never synced)* | Device/session state |

### 2.1 Plant mapping caveats

Two fields collide with the server's mirrored vocabulary and must be translated
rather than passed through:

- **`status`.** Local `PlantStatus` is `PLANNED | EXISTING`; the mirrored field
  expects `planned | planted | removed`. Push `data.status` in the *server's*
  vocabulary (`PLANNED→planned`, `EXISTING→planted`) and translate back on read.
  A pulled `removed` — only reachable via `POST /v2/plants/:id/mark-*` — maps to
  `EXISTING` with a note logged.
- **`species`.** Ours is free text; the mirrored `speciesId` is a catalog FK the
  CRUD routes validate. **Never** put free text in `speciesId`. Local `species`
  goes in a private key (`speciesName`), and `name` → `nickname`, `notes` →
  `notes`.

Everything else (`care`, `identity`, `careOverrides`, `quantityMode`,
`quantity`, `plantedAt`) is ours. `plantedAt` happens to be a mirrored name and
is already ISO 8601, so it can be used as-is.

The codecs live in `src/sync/mapping/{area,plant,location,reminder}.ts`, each
exporting `toWire(local)` and `fromWire(data)`. Two rules they must obey:

1. **Preserve unknown keys.** `fromWire` keeps every key it doesn't recognise
   and `toWire` writes them back, or a newer build's fields get deleted for
   every device (handoff §13, mistake #7).
2. **Never echo `serverState`.** It is stored beside the entity, read-only, and
   never merged into `data` (mistake #6). Today only plants carry it (AI
   analysis) — surfaced later; v1 just persists it intact.

---

## 3. Local storage additions

Existing repositories keep their storage keys and their public API untouched.
Sync state goes into a **sidecar journal**, so no screen and no existing test
changes shape.

### `src/storage/syncJournal.ts` — new

```
@plantera/sync/meta      { lastSyncedVersion, lastSuccessAt, dirtySeq, deviceId,
                           backupUnavailable, blobStorageDisabled, pendingPage }
@plantera/sync/entities  { "<type>:<id>": { version, dirty, dirtySeq, deleted,
                                            schemaVersion, payloadHash } }
@plantera/sync/blobs     { "<blobId>": { localUri, state, attempts } }
@plantera/sync/serverState { "<type>:<id>": {...} }
```

API: `markDirty(type, id)`, `markDeleted(type, id)`, `listDirty()`,
`applyRemote(entries)`, `getMeta()` / `setMeta()`, `resetForReseed()`.

Tombstones live here rather than in the domain arrays: a local delete removes
the row from `plants`/`areas` as it does today, and the journal remembers that
`plant:<id>` must be pushed as `{ deleted: true }` until the server acknowledges
it. `payloadHash` is a cheap hash of the last-pushed `data`, used for the
"identical payload came back — clear dirty instead of re-pushing" optimisation
in handoff §3.4.

### Hooking the repositories

Each mutator in `areaRepository`, `plantRepository`, `locationRepository` and
`reminderRepository` calls `markDirty` / `markDeleted` **after** its successful
`writeAll`. That is roughly eight call sites, all one line. `copyPlant` marks
the copy dirty only. Repositories then emit a `localWrite` event (§5.2).

### Transactions

AsyncStorage has no transactions, and the handoff is explicit that a page must
apply atomically or not at all (§3.3). Mitigation, which is the fallback the
handoff itself sanctions:

1. Write `meta.pendingPage = { since }` **before** applying a pulled page.
2. Apply the page (multi-key writes), then advance `lastSyncedVersion`, then
   clear `pendingPage` — in that order.
3. On startup, a surviving `pendingPage` means re-pull from its `since`. Applying
   a page twice is harmless: the same versions land on the same entities.

**`lastSyncedVersion` is advanced only after the last page of a pull is applied
and committed** (mistake #1). **`dirty` is cleared only for entities that came
back in `applied`** (mistake #2).

---

## 4. The sync engine

### `src/api/syncClient.ts` — new

Typed wrappers over the five endpoints: `checkin`, `getChanges`, `getState`,
`createBlobSlot`, `getBlobUrl`. All call `httpClient` with `retries: 0` — the
engine owns backoff, so the transport must not silently retry a push whose
outcome matters.

Two supporting changes:
- `httpClient.requestOnce` reads `payload.code` into `ApiError` (currently
  dropped). Additive, no behaviour change for existing callers.
- `ApiError` gains `isOffline` (`status === 0 && !isTimeout`) for trigger logic.

### `src/sync/syncEngine.ts` — new

A direct transcription of the handoff's §3.2 pseudocode:

- **Single-flight**: a module-level promise; concurrent `sync()` calls return the
  in-flight one, and a request arriving mid-run sets a "run again after" flag so
  no trigger is dropped (mistake #4).
- **Bounded loop**: 5 iterations, then return and wait for the next trigger.
- **Push chunking**: `maxPushEntities` / `maxPushBytes` read from
  `/v2/sync/state` at first run, cached for the session, defaults 99 / 3 MB.
  `413` halves the batch and retries.
- **Ordering**: dirty entities pushed by ascending `dirtySeq`, so referential
  order (area before plant) survives into other devices' feeds. On create the
  parent is written first, so `dirtySeq` already encodes it — but `removeArea`
  must push the area's tombstone *and* its plants' re-pointing in the same batch
  (§5.6 — the server does no referential integrity).
- **Backoff**: 1/2/4/8/16 s with jitter on 5xx and network errors.

Outcome handling, per the handoff's error table:

| Response | Action |
|---|---|
| `200` + `pushApplied: true` | Record versions, clear those dirty flags, set watermark, loop if more dirty |
| `200` + `pushApplied: false` | **Not an acknowledgement.** Apply changes, page to the end, set watermark, retry the push (mistake #3) |
| `401` | One refresh-and-replay (already in `httpClient`), then surface to `AuthContext` |
| `403` | `backupUnavailable = true`, stop syncing, keep every local row and every dirty flag (mistake #9) |
| `409 RESEED_REQUIRED` | Re-seed per §8.3: keep the dirty set aside, pull `since=0`, replace the store, re-apply the dirty entities on top |
| `413` | Split the batch (or, for `ENTITY_TOO_LARGE`, quarantine the entity and report) |
| `400` | Client bug: quarantine the offending entity so it cannot wedge the queue, log loudly, never retry as-is |
| `503 BLOB_STORAGE_DISABLED` | Photo sync off for this environment; entity sync continues |
| `5xx` / network | Backoff, then give up until the next trigger |

### `src/sync/conflict.ts` — new

Default **remote wins**, per the handoff's recommendation: take the pulled data,
drop the dirty flag. Two carve-outs:

- **Identical payload** (hash match) → clear dirty silently; that's the lost-response
  case, not a conflict.
- **A tombstone always beats a local edit.** No undelete in v1.

The policy is a single injectable function so "local wins while the user has the
entity open on screen" can be added later without touching the engine.

---

## 5. Triggers

All three requested triggers, plus foregrounding, funnel into the same
single-flight `sync()`. `src/sync/triggers.ts` owns them; `SyncContext` mounts it.

Preconditions checked before every run: signed in, Cognito configured, sync flag
on, `backupUnavailable === false`.

### 5.1 Periodic — "check for new data about once a day"

- **Baseline (works everywhere, including Expo Go):** on every app foreground
  (`AppState` → `active`), run if `now - lastSuccessAt > SYNC_MIN_INTERVAL_MS`
  (default 24 h, env-configurable). Plus an in-app interval timer at the same
  period for sessions that stay foregrounded.
- **Phase 5 (optional, needs a dev build):** `expo-background-task` +
  `expo-task-manager` for a true daily `BGAppRefreshTask` / `WorkManager` job.
  Deliberately last: it changes the build profile and delivers a refinement of
  behaviour the foreground check already provides.

### 5.2 On save, when the network is available

Repositories emit a `localWrite` event after each successful mutation (a tiny
`src/sync/localWriteBus.ts` — no dependency). The trigger debounces **3 s** (the
handoff's 2–5 s window), which coalesces the burst a single screen produces
(create plant → attach photo → set care), then syncs if online.

Offline, nothing happens beyond the dirty flag already written — which is the
whole point.

### 5.3 When the network returns and writes are pending

Add **`expo-network`** (Expo-managed, no config plugin, `addNetworkStateListener`
+ `getNetworkStateAsync`). On an offline → online transition, if `listDirty()` is
non-empty, sync immediately; if it's empty, fall through to the periodic rule so
regaining Wi-Fi doesn't hammer the API.

Belt-and-braces: an `ApiError` with `status === 0` flips a local `online = false`
flag, so a device whose OS reports connectivity it doesn't have still recovers on
the next foreground.

### 5.4 Manual

Pull-to-refresh and a "Sync now" button on the account/debug screen.

---

## 6. Photos (blobs)

Phase 4, deliberately after entity sync works.

1. **Slot** — `POST /v2/sync/blobs { contentType, contentLength }` → `blobId`.
2. **Upload** — `PUT` the presigned URL with *exactly* `requiredHeaders`. On
   failure, request a **new** slot; a used or expired signature is dead.
3. **Reference** — only after the upload succeeds does `data.photoBlobIds` gain
   the id and the entity get marked dirty. This ordering is the rule that stops
   other devices pulling references to objects that don't exist (mistake #8).
4. **Display** — `GET /v2/sync/blobs/:id` → fetch → cache the **bytes** on disk
   keyed by `blobId` (extend `storage/photoStore.ts`, which already owns the
   document-directory copy). Never cache the URL; it lasts ~15 minutes.

Details:

- Downscale to a 2048 px box before upload, matching what the AI endpoints
  already do (`src/api/photo.ts` has the manipulator pipeline to reuse).
- `photoStore` keeps `localUri ↔ blobId` both ways, so a plant shows the local
  file on the capturing device and a downloaded copy elsewhere.
- **Voice notes are not synced.** `POST /v2/sync/blobs` accepts only
  `image/jpeg|png|webp|heic`. `voiceNoteUris` stays device-local, and the UI
  should say so. Raising it is a backend question (§9).
- `503 BLOB_STORAGE_DISABLED` → set `blobStorageDisabled`, hide photo-sync
  affordances, do not retry, keep syncing entities.

---

## 7. Migration and first run

### 7.1 Fix the schema guard first

`storage/schemaVersion.ts` drops all domain keys on a version bump. If it does
that while `lastSyncedVersion` survives, the device believes it holds entities it
just deleted and will never re-download them — silent, permanent data loss on
that device. Two changes, both in Phase 0:

1. Add `sync/entities`, `sync/blobs`, `sync/serverState` to `DOMAIN_KEYS`.
2. Reset `sync/meta.lastSyncedVersion` to `0` in the same sweep, forcing a full
   re-seed on the next run.

### 7.2 First run on an upgraded install

1. Journal is empty → seed it by marking **every** existing local entity dirty,
   in `createdAt` order (that becomes `dirtySeq`).
2. `lastSyncedVersion = 0` → the check-in pulls everything the server has.
   Existing accounts are adopted automatically (§12.1): areas and plants arrive
   with versions; **no gardens/locations**, since those never existed server-side.
3. Apply the pull (remote wins on any id collision), then push the still-dirty
   local set. Local-only data reaches the server; server-only data reaches the
   device.

### 7.3 Wire `schemaVersion`

Send the local `SCHEMA_VERSION` as the wire `schemaVersion` on every push. On
pull, **refuse to apply** an entity whose `schemaVersion` exceeds ours —
quarantine it and leave it untouched rather than downgrade-and-push, which would
delete the newer build's fields for everyone (§13).

---

## 8. Files

**New**

```
src/api/syncClient.ts             endpoint wrappers + wire types
src/sync/syncEngine.ts            the loop, single-flight, backoff
src/sync/conflict.ts              resolution policy
src/sync/blobQueue.ts             slot → PUT → reference (Phase 4)
src/sync/triggers.ts              foreground / debounce / connectivity / interval
src/sync/localWriteBus.ts         repo → trigger notification
src/sync/mapping/{area,plant,location,reminder}.ts
src/storage/syncJournal.ts        meta, dirty set, tombstones, blob queue
src/data/SyncContext.tsx          status for the UI + syncNow()
```

**Changed**

```
src/api/httpClient.ts             parse `code` into ApiError
src/api/errors.ts                 isOffline
src/storage/schemaVersion.ts      §7.1
src/storage/{area,plant,location,reminder}Repository.ts   markDirty/markDeleted + event
src/data/DataContext.tsx          expose sync status (screens unchanged otherwise)
src/config/environment.ts, .env.example                   new flags
App.tsx                           <SyncProvider> inside <AuthProvider>
package.json                      expo-network
```

**Config flags:** `EXPO_PUBLIC_SYNC_ENABLED` (default off until Phase 3 lands),
`EXPO_PUBLIC_SYNC_MIN_INTERVAL_MS` (default 86 400 000),
`EXPO_PUBLIC_SYNC_DEBOUNCE_MS` (default 3000).

---

## 9. Phasing

| Phase | Content | Ships behind flag? |
|---|---|---|
| **0** | `expo-network`; `httpClient` `code`; `ApiError.isOffline`; schema-guard fix (§7.1) | n/a — safe on its own |
| **1** | `syncJournal` + repository hooks + `localWriteBus`. No network. Unit tests prove dirty tracking and tombstones | Yes (inert) |
| **2** | `syncClient` + `syncEngine` + mapping codecs + conflict policy. Driven only by an explicit `syncNow()` in tests/debug | Yes |
| **3** | `SyncContext`, the three triggers, status UI, manual sync. **This is the point the feature works** | Flag on for dev |
| **4** | Blobs: photo upload queue, download cache, `503` handling | Yes |
| **5** | Background task (`expo-background-task`), telemetry counters, debug screen, conflict UX, reminder/location types if deferred | Yes |

---

## 10. Tests

`jest.setup.ts` already gives in-memory AsyncStorage/SecureStore and real UUIDs,
and `src/api/__tests__/httpClient.test.ts` shows the `fetch`-mock pattern — so
the plan is a **fake server**: `src/sync/__tests__/fakeSyncServer.ts` holding a
head counter, an entity map and page logic, wired to `global.fetch`. Two devices
in one test are two journals against one fake server.

Mirroring the handoff's §14 list:

1. Cold start, empty account → `head: 0`, nothing applied.
2. Cold start, existing account → areas and plants arrive, no gardens.
3. Offline burst → one check-in, contiguous versions in edit order.
4. Compaction → 5 edits to one entity push once.
5. Two devices, sequential.
6. Refused push (`pushApplied: false`) → merge, re-push, nothing lost.
7. Delete propagation, then restore.
8. Crash mid-pull → `pendingPage` survives, the pull repeats, nothing skipped.
9. Lost response → retry converges, no duplicate (hash short-circuit).
10. `409 RESEED_REQUIRED` → re-seed keeps unsynced local edits.
11. `413` → split and complete.
12. Blob round-trip (Phase 4).
13. `403` → local data and dirty flags survive.
14. Single-flight → 5 concurrent triggers, one run, one push.

Plus app-specific ones: the schema-bump case from §7.1 (bump `SCHEMA_VERSION`
mid-test and assert a full re-seed), plant `status`/`species` translation both
ways, and unknown-key preservation through `toWire`/`fromWire`.

---

## 11. Risks and open questions

**Risks**

- *AsyncStorage has no transactions.* Mitigated by the `pendingPage` marker and
  idempotent application (§3). If the entity count grows past a few thousand,
  the one-array-per-key layout becomes the bottleneck long before sync does; a
  move to SQLite is a separate, later job.
- *`SCHEMA_VERSION` currently drops data.* Once sync ships to real users, a bump
  costs a full re-download rather than data loss — acceptable, and strictly
  better than today. Worth revisiting the drop-don't-migrate policy at launch.
- *Last-writer-wins is whole-entity.* A user editing the same plant on two
  devices loses one edit silently. Emit the refused-push rate from day one
  (§16) so we know whether this hurts before deciding to build anything richer.
- *Entitlement gate.* `plants-backup` is inert today, so everything works. When
  it is enforced, unsubscribed users get `403` — handled as "park and prompt",
  never as data loss, but the upgrade path needs product design.

**Questions for the backend**

1. Can the blob endpoint accept `audio/*`? Without it voice notes can never sync.
2. Should `speciesId`/`areaId` be validated on sync push as they are on
   `POST /v2/plants`? We will keep the client honest either way.
3. Our `Location` (garden/home climate record) is pushed as a custom `location`
   type. Is a first-class `garden`/`location` server type coming, and would it
   collide?
4. Confirm which environments have `SYNC_BLOB_BUCKET` before Phase 4 starts.

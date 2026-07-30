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
| `ReminderOccurrence` | *(not synced in v1)* | Pending occurrences are regenerated locally from reminders and bound to local notification ids. But done/skipped status is user data and its absence is visible cross-device — see §2.2 for the designed fix, scheduled Phase 5 |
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

### 2.2 Reminder completions (designed now, built in Phase 5)

Syncing reminders without occurrence status leaves a visible inconsistency:
mark "watered ✓" on one phone and the other still shows it pending. Occurrence
rows can't sync as-is, though — each device generates its own occurrence ids
for the same dates, so pushing them would duplicate every occurrence once per
device.

The fix is a `reminder-completion` custom type with a **deterministic id**,
`<reminderId>:<date>`, carrying `{ status, timeOfDay }`. Both devices compute
the same id for the same occurrence, so last-writer-wins converges instead of
duplicating, and pending occurrences stay local and regenerable. On pull, a
completion is joined onto the locally generated occurrence for that date.

Scheduled Phase 5 because plants/areas/photos are the core deliverable — but
designed now so nothing in Phases 1–4 assumes occurrence data never leaves the
device.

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
`reminderRepository` calls `markDirty` / `markDeleted` **before** its
`writeAll`. That is roughly eight call sites, all one line. `copyPlant` marks
the copy dirty only. Repositories then emit a `localWrite` event (§5.2).

The order is deliberate. The two writes are not atomic, so a crash can land
between them, and the two failure modes are not symmetric: dirty-but-unchanged
produces one redundant push (which the payload-hash check in §4 collapses
anyway), while changed-but-not-dirty is an edit that silently never reaches the
server — exactly mistake #2. Mark first, write second.

Both journal writes are local AsyncStorage operations of a few milliseconds —
the save path never waits on anything network-shaped. The `localWrite` event is
fire-and-forget: the mutator resolves before any sync work starts.

### The remote-apply path must not re-mark dirty

The engine applies pulled changes through a separate `applyRemote(entities)`
entry point on each repository (not the public mutators): it writes the domain
array **without** bumping `updatedAt`, without `markDirty`, and without emitting
`localWrite`. Route a pull through the normal mutators and every applied change
re-dirties itself and re-emits the save trigger — the queue never drains and
the device pushes back everything it just received.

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
- **In-flight edit race**: the batch snapshots each entity's `dirtySeq` when it
  is built. An `applied` entry clears `dirty` **only if** the entity's
  `dirtySeq` still equals the snapshot — an edit made while the push was in
  flight would otherwise have its dirty flag wiped by the acknowledgement of
  the *older* payload and never sync. A re-dirtied entity keeps its flag and
  goes out on the next loop iteration.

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

### Keeping the UI current — without blocking or flickering it

The engine writes to AsyncStorage, but every screen renders from in-memory
context state (`DataContext`, `RemindersContext`, location state) loaded once at
mount. Without an explicit bridge, pulled changes are invisible until app
restart. The bridge:

- The engine emits `remoteApplied(types)` after each **committed** page. The
  contexts subscribe and re-read their repositories.
- That re-read must be a new **silent refresh** (`refreshSilently()`), not the
  existing `loadData()`/`refresh()` — those set `loading = true`, which would
  flash every screen's spinner on every background sync. Silent refresh swaps
  the arrays in place; `loading` never moves after initial mount.
- Emitting per committed page means a first sync of a large account renders
  progressively — the user watches plants appear page by page instead of
  staring at a spinner until the last of N pages lands.
- When `reminder` is among the applied types, the handler also calls
  `RemindersContext.refreshNotifications()` (it already exists) so a reminder
  created on another device actually schedules local notifications here — a
  synced reminder that never fires is worse than no sync.
- Screens keep local component state for in-progress form edits, so a
  background refresh never yanks text out from under the user's cursor; on
  save, that edit goes through the normal dirty path and the conflict policy
  above arbitrates.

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

Pull-to-refresh and a "Sync now" button on the account/debug screen. Both await
the engine's returned promise so the spinner stops when the sync actually
finishes — the one place a user explicitly asked and deserves real feedback.

### 5.5 What the user sees

Sync is infrastructure; the UX goal is that a single-device user never notices
it exists.

- **Quiet by default.** Routine syncs produce no toast, badge, modal or spinner.
  The only passive evidence is data being present on the next device.
- **Status has one home**: the Account screen shows "Last synced 5 min ago /
  Sync now / N changes waiting to upload", fed by `SyncContext`. Dev builds add
  error detail; release builds keep it to the three states.
- **Offline is a normal state, not an error.** Saving offline looks identical
  to saving online — no warning on save, no banner. At most, the Account
  screen's "waiting to upload" count is the tell.
- **`403` is an upgrade card, not a failure**: "Cloud backup needs Plantera
  Premium — your plants are safe on this device" with the subscribe path.
  Framing matters because it is literally true: nothing is lost, the dirty set
  is parked (§4).
- **Sync errors never interrupt.** Backoff and the next trigger are the
  recovery path; the user is only told when they explicitly ask (manual sync)
  and it fails — and then in one line, not a stack of alerts.
- **Conflicts are silent in v1** (remote wins), but counted. Whether an
  "Updated from another device" affordance is wanted is a Phase 5 product
  decision, informed by the telemetry in §11 of the handoff — not guessed now.

---

## 6. Photos (blobs) — implemented

Built after entity sync, as planned. What actually shipped, and two design
corrections the implementation forced:

1. **Slot** — `POST /v2/sync/blobs { contentType, contentLength }` → `blobId`
   (`api/syncClient.ts`, `sync/blobQueue.ts`).
2. **Upload** — `PUT` the presigned URL with *exactly* `requiredHeaders`. On
   failure, request a **new** slot; a used or expired signature is dead
   (`blobQueue.uploadOne`, retried by the next `processUploadQueue()` call).
3. **Reference** — only after the upload succeeds does the wire payload gain
   `photoBlobIds`, and only then does the owning entity get re-dirtied
   (`sync/blobs/photoFields.ts`, driven by `syncJournal`'s new upload queue —
   `queueBlobUpload` / `listPendingBlobUploads` / `recordBlobUploaded`). This
   ordering is the rule that stops other devices pulling references to
   objects that don't exist (mistake #8).
4. **Display** — `GET /v2/sync/blobs/:id` → fetch → cache the **bytes** on
   disk keyed by `blobId`, in a directory that is *not* a subdirectory of the
   device's own capture directory (`storage/photoStore.ts`'s
   `cacheBlobBytes`/`getCachedBlobUri`) — nesting it there would make a
   downloaded copy answer `true` to "is this one of my own captures" and
   become eligible for the same deletion path. Never caches the URL; it
   lasts ~15 minutes.

Two things the plan didn't anticipate, found while building this:

- **Local file paths never cross the wire.** The original codec design sent
  `photoUri`/`photoUris`/`voiceNoteUris` as private `data` fields, verbatim —
  harmless for entity fields, but a *local file path* is meaningless on any
  other device, and blindly applying it would hand every other device a
  broken reference (and, on a self-echo, could momentarily overwrite a valid
  local photo with nothing). `photoBlobIds` is now the *only* photo channel
  on the wire; `mapping/area.ts` and `mapping/plant.ts` never touch photo
  fields at all. `voiceNoteUris` simply isn't sent — the blob endpoint has no
  audio support, so there is nothing to reconcile.
- **The download reconciliation must not race the pull's own write.**
  `resolveBlobFields` reports *which* blobs still need downloading rather
  than starting the download itself; `syncEngine.applyPulledEntities` only
  triggers the actual fetch-and-patch (`reconcileBlobFields`) *after* its own
  write for that page has committed. Starting it earlier is a real bug, not
  a theoretical one — an in-memory test with instantly-resolving mocks
  caught it directly: the reconciliation's own write occasionally finished
  before the outer write, which then clobbered it. Real network latency
  hides this almost always; nothing in the original design actually
  prevented it.
- A device recognizes a blob it uploaded itself (`syncJournal.getUriForBlobId`)
  before ever asking the network for it — otherwise a device would
  re-download its own photo, or worse, briefly lose the reference to it, the
  moment any other field on the same entity changed on another device.
- **Voice notes are not synced.** `POST /v2/sync/blobs` accepts only
  `image/jpeg|png|webp|heic`. `voiceNoteUris` stays device-local; no UI
  currently says so explicitly. Raising it is a backend question (§11).
- `503 BLOB_STORAGE_DISABLED` → sets `blobStorageDisabled` in the journal;
  `blobQueue` stops calling the blob endpoints for the rest of that device's
  lifetime (matches the handoff: not a transient error). Entity sync is
  unaffected. No dedicated "photo sync disabled" UI affordance exists yet —
  a Phase 5 nicety, not required for correctness.

Tests: `sync/__tests__/blobQueue.test.ts` (upload/download unit behaviour,
including the 503 and "never leaves an entry stuck uploading" cases),
`storage/__tests__/photoStore.test.ts` (the blob cache functions),
`storage/__tests__/syncJournal.test.ts` (the upload queue), and
`sync/__tests__/blobSync.test.ts` (the full two-device round trip through the
engine, including the reconciliation-ordering fix and the "never re-download
my own upload" case).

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

**New** (all implemented; ✅ = Phase 4)

```
src/api/syncClient.ts             endpoint wrappers + wire types (+ blob slot/download, ✅)
src/sync/syncEngine.ts            the loop, single-flight, backoff, reconciliation ordering (✅)
src/sync/entityRegistry.ts        wire-type → repo/codec/blob-hook lookup the engine drives
src/sync/conflict.ts              resolution policy
src/sync/config.ts                EXPO_PUBLIC_SYNC_* flags (kept out of api/config.ts and config/environment.ts)
src/sync/blobQueue.ts             slot → PUT → record; GET → fetch → cache (✅)
src/sync/blobs/downscale.ts       downscale a photo to a file for upload (✅)
src/sync/blobs/photoFields.ts     photoBlobIds attach/resolve/reconcile hooks (✅)
src/sync/remoteAppliedBus.ts      pub-sub, split out of syncEngine so blob reconciliation can announce too
src/sync/triggers.ts              foreground / debounce / connectivity / interval
src/sync/localWriteBus.ts         repo → trigger notification
src/sync/mapping/{area,plant,location,reminder,shared}.ts
src/storage/syncJournal.ts        meta, dirty set, tombstones, blob upload queue (✅)
src/data/SyncContext.tsx          status for the UI + syncNow()
```

**Changed**

```
src/api/httpClient.ts             parse `code` into ApiError
src/api/errors.ts                 isOffline
src/storage/schemaVersion.ts      §7.1
src/storage/{area,plant,location,reminder}Repository.ts   markDirty/markDeleted (before write) + applyRemote + event
src/storage/photoStore.ts         blob download cache; persistPhoto() queues uploads (✅)
src/components/Icon.tsx           `cloud` icon for the Account screen's sync card
src/data/DataContext.tsx          refreshSilently() + remoteApplied subscription
src/data/RemindersContext.tsx     refreshSilently() + notification rescheduling on pull
src/data/ConditionsContext.tsx    remoteApplied subscription (load() was already silent)
src/screens/AccountScreen.tsx     sync status card / entitlement upgrade card
.env.example                      new flags
App.tsx                           <SyncProvider> inside <AuthProvider>
package.json                      expo-network
```

**Config flags:** `EXPO_PUBLIC_SYNC_ENABLED` (default off),
`EXPO_PUBLIC_SYNC_MIN_INTERVAL_MS` (default 86 400 000),
`EXPO_PUBLIC_SYNC_DEBOUNCE_MS` (default 3000) — all read from `src/sync/config.ts`.

---

## 9. Phasing

| Phase | Content | Ships behind flag? |
|---|---|---|
| **0** ✅ | `expo-network`; `httpClient` `code`; `ApiError.isOffline`; schema-guard fix (§7.1) | n/a — safe on its own |
| **1** ✅ | `syncJournal` + repository hooks + `localWriteBus`. No network. Unit tests prove dirty tracking and tombstones | Yes (inert) |
| **2** ✅ | `syncClient` + `syncEngine` + mapping codecs + conflict policy. Driven only by an explicit `syncNow()` in tests/debug | Yes |
| **3** ✅ | `SyncContext`, the three triggers, status UI, manual sync. **This is the point the feature works** | Flag on for dev |
| **4** ✅ | Blobs: photo upload queue, download cache, `503` handling | Yes |
| **5** | Background task (`expo-background-task`), telemetry counters, debug screen, conflict UX decision, `reminder-completion` type (§2.2) | Yes |

Phases 0–4 are implemented, tested, and behind `EXPO_PUBLIC_SYNC_ENABLED` (default off).
Phase 5 is the only remaining phase — see §6 and §11 for what Phase 4 actually
built and the one design change it required (the `photoBlobIds` reconciliation
ordering).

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
ways, unknown-key preservation through `toWire`/`fromWire`, and the two new
invariants from this plan's review pass — **edit during in-flight push keeps
its dirty flag** (the `dirtySeq` snapshot check), and **a pull applied through
`applyRemote` marks nothing dirty and emits no `localWrite`** (the queue must
drain to empty after a pull-only sync).

---

## 10b. What the post-implementation review changed

A review pass over the finished phases 0–4 found six defects that reading the
code had not. Five were found by *probing* the engine — driving it and printing
what came out — rather than by inspection, which is the main lesson: the bugs
lived in what the code reported and in orderings, not in any single expression.

1. **A failed sync reported success.** `runSync` returned `{status:'synced'}`
   unconditionally, including when every attempt 502'd and nothing was pushed.
   There is now an `incomplete` outcome carrying `pending` and `lastError`,
   and only a loop that finishes its work claims `synced`.
2. **A failing server held a manual sync for ~31 s.** The 1/2/4/8/16 backoff
   ran to exhaustion inside one run, behind the "Sync now" spinner. Capped at
   three retryable failures (~7 s worst case) — the dirty set is durable, so
   stopping early costs nothing. Jitter, which the plan asked for and the
   first implementation omitted, is now actually applied.
3. **A push-only cycle notified nobody**, so the Account screen kept claiming
   "N changes waiting to upload" after uploading them. `remoteApplied` fires
   only when a pull applies something; the status line needed a separate
   `syncStateChanged` signal, which is why `syncEvents.ts` now carries two.
4. **`backupUnavailable` was a permanent latch.** A `403` parked sync for
   good — a user who then subscribed could never get it back, because nothing
   in the app cleared the flag. An explicit "Sync now" now re-arms it.
5. **A reseed blanked photo references** on any entity that was dirty at the
   time: the pull restored them correctly, then re-applying the kept edits
   wrote back `fromWire`'s output, whose `photoUris` is empty by design.
6. **Dead code with tests attached** — `payloadsEqual` (redundant under
   remote-wins) and `isSyncing` (never used) — both removed.

Also cleaned up: `applyPulledEntities` now owns its own per-page notification
instead of every call site re-announcing an accumulating set, and a manual
sync that doesn't finish says so in one line on the Account screen rather than
failing silently.

All six have regression tests; the reseed one was verified to fail against the
pre-fix code.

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

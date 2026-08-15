# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Keeping this file current

**Update this file in the same commit as every meaningful change.** A
change is meaningful if it would make something below wrong or
incomplete — a new top-level directory or layer, a new context provider
or a change to their nesting, a new env var, a changed command, a
`SCHEMA_VERSION` bump, a new sync entity type, a new architectural rule
or the removal of one, or a change to what the `plants/` and `chores/`
snapshots are. Routine work inside an existing layer (one more screen,
component, service function or test) does not need an edit here.

When something described here stops being true, fix the line rather than
appending a correction — this file is a description of the code as it
stands, not a changelog. Verify commands before documenting them.

## What this is

Plantera — a React Native + Expo mobile plant companion. The user
records the areas of their garden and home, adds plants (identified from
a photo, suggested by the AI, or entered by hand), and gets a structured
care profile and reminder schedule.

Expo SDK 55, React Native 0.83, React 19, TypeScript in `strict` mode.
No linter or formatter is configured.

The app is **local-first**: every screen reads and writes AsyncStorage
through the repositories, never awaiting the network. Sync is a
background process that reconciles that store with the server.

## Commands

```bash
pnpm install --frozen-lockfile   # what CI uses; pnpm is pinned in packageManager
npm install                      # also works — see the typecheck caveat below

npx expo start                   # dev server (loads the committed .env.development)
npm run android / npm run ios / npm run web

npm test                         # jest — 45 suites, 793 tests, ~11s
npx jest src/sync/__tests__/syncEngine.test.ts    # a single file
npx jest -t "splits an oversized batch"           # a single test by name
npm run test:coverage
npm run typecheck                # tsc --noEmit
```

### The typecheck caveat

`npm run typecheck` covers the whole repo, including the `plants/` and
`chores/` backend snapshots, whose dependencies are not installed here.
**Around 50–60 errors from those two paths are expected and unrelated
to the app** (52 under npm, 58 under pnpm).
Filter them out:

```bash
npx tsc --noEmit 2>&1 | grep -v "^\(chores\|plants\)/"
```

That should print **nothing** — but only under `npm install`. Under
`pnpm install`, 11 extra errors appear in `src/` because pnpm's strict
`node_modules` layout does not hoist two packages the code relies on
without declaring them:

- `expo-constants` — imported by `src/api/config.ts`, not in
  `package.json` (it resolves transitively through `expo` under npm's
  flat layout);
- `@types/node` — several tests reference `global` / `Buffer`.

Jest passes either way. If you are typechecking under pnpm, expect those
11 and judge your change against them as the baseline; adding
`expo-constants` and `@types/node` to `package.json` would fix it
properly.

## Architecture

Layered, bottom to top. Each layer has a barrel `index.ts` and imports
only downward.

```
models  →  storage  →  api  →  sync  →  services  →  data  →  hooks/components/screens
```

- **`src/models/`** — domain types and `SCHEMA_VERSION` (currently `5`).
  Reuses the vocabulary in `src/api/aiTypes.ts` so a compass point or a
  care profile has one definition, not two that drift.
- **`src/storage/`** — AsyncStorage repositories, one JSON array per key
  under the `@plantera/` prefix. `asyncStorageClient.ts` is the **only**
  module that imports AsyncStorage.
- **`src/api/`** — the typed client for the Plants v2 API. **Nothing
  outside this folder calls `fetch` against that API.**
- **`src/sync/`** — the client half of `/v2/sync`.
- **`src/services/`** — domain logic sitting between the API and the UI
  (care plans, watering schedules, location resolution, AI suggestions).
- **`src/data/`** — React contexts; the app's only global state.
- **`src/hooks/`, `src/components/`, `src/screens/`, `src/navigation/`,
  `src/theme/`** — the UI.

### Two HTTP clients, two backends

This trips people up. They are not interchangeable:

| | Plants v2 API | Billing API |
|---|---|---|
| Client | `src/api/httpClient.ts` | `src/services/apiClient.ts` |
| Base URL | `EXPO_PUBLIC_API_BASE_URL` | `EXPO_PUBLIC_BILLING_API_BASE_URL` |
| Config | `src/api/config.ts` | `src/config/environment.ts` |
| Serves | auth, AI, CRUD, sync | subscribe / cancel / read a subscription |

Both attach the same Cognito access token. `src/api` pulls it from
`auth.getAccessToken()` itself; the billing client is handed that
function as a token provider by `AuthContext`. Entitlement is enforced
server-side by the Plants API's `403`, not by the billing service.

`httpClient` applies the contract's conventions in one place: bearer
auth, a client-side timeout (short by default, ≥60s for `/v2/ai/*`), the
`{ "error": ... }` envelope parsed into a typed `ApiError`, one
refresh-and-replay on an unexpected 401, and backoff retry on 502 /
network. Sync calls opt out with `retries: 0` — the engine owns its own
backoff.

### Context providers

`App.tsx` nests them in this order, and the order is load-bearing —
`SubscriptionContext` reads `useAuth()`, and `DataContext`,
`ConditionsContext` and `RemindersContext` all subscribe to
`onRemoteApplied` from the sync engine:

```
Theme → Auth → Sync → Subscription → Conditions → Data → ThinkingIndicator → Reminders → NavigationContainer
```

`DataContext` is the single choke point for every area and plant
mutation. When a background sync pulls in a remote change, the affected
contexts re-read storage *silently* — swapping the arrays without
touching `loading`, so no spinner flashes on a screen the user is
already looking at.

### Sync (`/v2/sync`)

Off by default (`EXPO_PUBLIC_SYNC_ENABLED`). Designed in
`docs/SYNC_PLAN.md`, which the code follows section by section and cites
in comments — read it before changing anything here.

- **Sidecar bookkeeping.** `storage/syncJournal.ts` tracks each entity's
  server version, dirty flag and tombstone keyed by `(type, id)` in a
  *nested* map — entity ids may contain colons, so a flat `"type:id"`
  key cannot be split back apart. The domain repositories keep their own
  storage keys untouched and never learn that sync exists.
- **Entity adapters.** `sync/entityRegistry.ts` defines how to list,
  apply and wire-encode each of the four synced types (`area`, `plant`,
  `location`, `reminder`). The engine never imports a repository or a
  codec directly — a fifth type is an adapter plus a mapping module.
- **Triggers** (`sync/triggers.ts`): foreground-if-due, debounced
  on-save via `localWriteBus`, and network-restored-if-dirty. All call
  the same single-flight `sync()`, so overlapping triggers coalesce.
- **Conflicts**: remote always wins, no field-level merge
  (`sync/conflict.ts`), kept injectable so a future policy is a second
  function rather than an engine rewrite.
- **Photos** are blobs: uploaded to a presigned slot *first*, and only
  then referenced from the owning entity's `data.photoBlobIds`.
  Downloads are reconciled strictly after the pull's own write commits.
  Voice notes cannot sync — the blob endpoint only accepts `image/*`.
- `sync/testSupport/fakeSyncServer.ts` is an in-memory `/v2/sync`
  implementing enough of the real transaction semantics (single head
  counter, compacted feed, paginated pulls) to drive the engine in tests.

### Rules the code holds itself to

These are decisions, not accidents — check `docs/` before reversing one.

- **Care is structured, not prose.** The API answers in enums and
  numbers, and that is how it is stored. `CareOverrides.note` is the one
  remaining free-text care field.
- **Schema bumps drop data; they do not migrate it.**
  `storage/schemaVersion.ts` clears every domain key when the stored
  version differs. The app has no released users, so the only casualty
  is a developer's test data, while migration code would be permanent.
  Anything added to the model layer must be added to that file's
  `DOMAIN_KEYS` — including sync's watermark, which describes those
  rows and must be dropped in the same sweep. This flips the day the app
  ships, and that file is where the flip happens.
- **Photos are copied before they are persisted.** Camera and picker
  URIs live in the OS cache directory, which either platform may purge;
  `storage/photoStore.ts` copies into the document directory and only
  the copy's URI is stored.
- **Locations resolve most-specific-first.** An area's own `locationId`,
  else the location whose kind matches its setting, else nothing —
  never somebody else's climate. All in `services/locations.ts`.
- **Native modules degrade rather than crash on import** — see the lazy
  `require` in `photoStore.ts` and the photo pipeline.

## Configuration

All config is Expo public env vars (`EXPO_PUBLIC_*`, inlined at build
time). `.env.example` documents every one; `.env.development` is
committed and points at a local API on `http://localhost:3002`. Personal
overrides go in `.env.local` / `.env.development.local` (gitignored).
EAS build profiles carry their own `env` in `eas.json`.

Every `EXPO_PUBLIC_*` read must be written out as
`process.env.EXPO_PUBLIC_NAME` verbatim — babel-preset-expo substitutes
nothing else, and a release bundle has no `process.env` left to read, so
an aliased, destructured or computed read comes back `undefined` from a
build that set the variable. `config/__tests__/envAccess.test.ts` scans
for those forms. The same trap has a second half the scan cannot see: a
name the module's local `env` object never declared is `undefined`
however it is read.

There is **no offline, dummy or simulated mode**, with one exception:
billing. Every AI and CRUD call goes to the configured API and accounts
are always real Cognito accounts, so a misconfigured build surfaces
explicit errors rather than fabricated plants.
`EXPO_PUBLIC_DEV_BEARER_TOKEN` (dev builds only) skips sign-in against a
local API.

`services/subscriptionApiMock.ts` stands in for the billing service —
the one backend a developer cannot stand up locally — so subscribe and
cancel can be walked before it exists. It is on by default in dev with
no `EXPO_PUBLIC_BILLING_API_BASE_URL`, off in any compiled build, and
`EXPO_PUBLIC_BILLING_MOCK` overrides either way; `eas.json` sets it for
the internal `preview` profile and not for `production`. It grants
premium in this app's UI only — the Plants API still answers 403 on
premium routes, since entitlement is server-side.

In dev builds, `localhost` in the base URL is rewritten at runtime to
the machine serving the Expo bundle, so a phone or emulator reaches the
dev machine's API without address fiddling (`src/api/config.ts`).

## Tests

Colocated in `__tests__/` next to what they cover. `jest.setup.ts`
provides in-memory doubles for AsyncStorage and SecureStore, plus real
distinct UUIDs from `expo-crypto` (the native module returns `undefined`
under Jest, which would silently give every record the same id). The
doubles keep their data on `globalThis` deliberately: suites use
`jest.resetModules()`, and storage inside a module factory would be
wiped along with it — the opposite of a real device across a restart.

So storage-backed modules are exercised for real — write, read back,
migrate — rather than mocked call-by-call. Prefer that over mocking a
repository.

`console.error` and `console.warn` are silenced globally; suites that
care assert on them explicitly.

## The `plants/` and `chores/` directories

Stale snapshots of two backend services, kept for reference only. **They
are not the contract and not what runs anywhere** — they disagree with
the deployed API on id generation, delete vs. archive, PATCH routes,
species auth and entitlement handling. `plants/README.md` lists the
known divergences.

The mobile client is built against `docs/MOBILE_API.md`, which tracks
the backend's handoff document. Where the snapshots disagree with it,
the handoff wins. Both directories are excluded from Jest and are the
source of the expected typecheck errors above.

## Documentation

`docs/` holds design documents written before the work and annotated
after it, with a "Notes from the build" section recording where the code
diverged from the plan.

- `MOBILE_API.md` — connection, auth, registration, endpoint and AI
  contracts. The authority for anything in `src/api/`.
- `SYNC_PLAN.md` — the sync design, section by section.
- `DESIGN_V4_UX.md` — structured care profiles on the plant, one-tap
  care reminders, structured area conditions.
- `DESIGN_NEXT.md` — compass rose, area photos and durable photo
  storage, real camera analysis.

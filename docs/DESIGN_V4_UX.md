# Closing the v4 loop

Three features, built together because they share one goal: the care
data the user was shown becomes the care the app actually gives.

**Status: implemented.** This document is the design as built; where the
code diverged from the plan, the notes below say so.

| # | Feature | Depends on |
|---|---|---|
| C | Persist the structured profile on the plant | — |
| A | One-tap care reminders from the profile | C |
| B | Structured conditions on the Area (`placement`) | — |

C ships first: A reads the profile off the plant, and C is also the
smallest. B is independent and can land in parallel.

Decisions locked in review, reflected throughout:

- **No review modal.** Care-plan acceptance is a single confirmation
  tap; the plan inserts directly and is edited afterwards through the
  existing reminder UI if needed.
- **No regenerate.** A plant gets one AI plan; after that, reminders are
  managed manually. This removes the need for reminder provenance
  (`source`/`plan_id`) entirely.
- **No migrations.** The app is not live. Schema version bumps 1 → 2;
  a store whose recorded version doesn't match is cleared on first read.
  No upgrade code, no back-compat branches.
- **No constraints, no refinement sheet.** The spot's facts live as
  structured data on the Area itself; `constraints` is out of scope.

---

## C. The structured profile lives on the plant

### Problem

The profile is fetched, rendered into prose sentences, and thrown away.
The plant keeps only the sentences. That loses exactly the fields that
make reminders correct (`winterFactor`, `establishmentWeeks`,
`rainfallSufficientWhenEstablished`, `pruning.seasons`) and leaves
nothing for the care-plan endpoint to chain from — the contract's
"pass the profile inside `plant`" is impossible if the profile is gone.

### Data model (schema v2)

```typescript
interface Plant {
  // ... existing fields unchanged, prose fields INCLUDED ...

  /** Verbatim v4 profile snapshot. Absent on manual plants. */
  care?: {
    schemaVersion: 4;
    profile: PlantProfile;
    fetchedAt: string;        // ISO
    /** plantProfileCacheKey at fetch time — staleness detection. */
    conditionsKey: string;
  };
  /** Lifted from the profile for future catalog/search use. */
  identity?: PlantIdentity;
}
```

Decisions and why:

- **The snapshot is a record, not a cache.** It never expires, unlike
  the 30-day profile cache. It documents what the app knew when the user
  accepted this plant, the same way `notes` documents what they typed.
  Refresh is explicit, never automatic.
- **Prose fields stay, and stay authoritative for display.** They are
  user-editable today and `derivePlantHealth` keys off them. Structured
  data is authoritative for *scheduling*; prose for *reading*. The two
  can diverge after a user edit — deliberately: editing your own notes
  must never silently rewrite your reminders, and refreshing care must
  never silently destroy your notes.
- **Versioning without migrations:** `SCHEMA_VERSION` bumps to 2. Each
  repository checks the stored version on first read; a mismatch clears
  that store and records the current version. A one-time cost paid only
  by dev installs — live users will start at v2.

### Write path

`AddPlantScreen` already holds the fetched profile when saving from the
AI flow — it attaches the snapshot to `CreatePlantInput`. Manual plants
and edit-mode saves are untouched.

### Read path — PlantDetail's care section, upgraded

When `plant.care` exists, the three prose rows become structured
sections. When it doesn't (manual plants), the current prose rows render
exactly as today — the fallback is the existing UI, so nothing
regresses.

Section order mirrors how often each is consulted:

1. **Watering card** — cadence headline (`Every 10 days`), amount +
   method line, `checkBeforeWatering` as a tip row. Then the qualifiers,
   which are the point of the whole exercise:
   - `winterFactor === 0` → a prominent line: *"Stop watering in
     winter"* — the single most consequential instruction in the data;
   - within the establishment window (see A) → *"Extra watering while it
     settles in — 3 weeks left"*, computed from `plantedAt`;
   - `rainfallSufficientWhenEstablished` outdoors → *"Once established,
     rain does the job."*
2. **Light / temperature / humidity** — one compact row each.
3. **Soil** — textures + preferred pH. The ericaceous case
   (`phTolerated === ['acidic']`) renders as a **warning banner**, not a
   detail row: those plants die in lime, they don't sulk.
4. **Safety** — rendered only when some flag is true (the contract
   guarantees `notes` is non-null exactly then). Warning-styled, names
   the flags: *"Toxic to cats and dogs."*
5. **Hardiness** — `null` renders **nothing at all** (contract: unknown,
   never "not hardy"). Present: hardy-to line; `borderline` → *"Hardy
   here, but protect to be safe"* with the `coverMethod`; not hardy →
   the overwintering instructions when `canOverwinterIndoors`.
6. **Seasons strip** — one four-chip row (spring–winter) with dots for
   flowering / pruning / planting / harvest. Communicates "when do I do
   things" at a glance; feeds nothing, purely display.
7. **Common problems** — plain list, 0–4 items.
8. **Provenance footer** — *"AI care profile · Jul 2026 · for USDA 7b"*
   with a **Refresh** action.

### Staleness

The snapshot stores `conditionsKey`. When `ConditionsContext`'s current
key differs (user moved, changed zone, switched indoor/outdoor),
PlantDetail shows one quiet banner: *"Your conditions changed since this
care profile was made — refresh it?"* Refresh goes through
`fetchPlantProfile` (cache-first, so often free), replaces the snapshot,
and asks — does not assume — before rewriting prose the user may have
edited: *"Update the care text too?"*

---

## A. One-tap care reminders

### What the recognition response does and doesn't contain

v4 splits the flow into three calls. Identify returns the candidate
list; plant-profile returns the full care data (fetched during the flow,
fills the form — this the user already has by save time); **care-plan**
turns the profile into a ready-made reminder plan and is a separate
call costing one shared daily AI check. Reminders therefore cannot ride
along with recognition — hence a confirmation tap, and nothing more.

### Principles

1. **One tap, then out of the way.** No review screen, no toggles. The
   confirmation is the only gate; the plan inserts whole. Individual
   reminders are edited or deleted afterwards through the existing
   reminder UI, which already does that job.
2. **Never blocking.** The call has a 60 s+ budget. The user is never
   parked on a spinner — the flow continues and the plan fills in where
   they'll see it land.
3. **Absence is explained.** A plan with no watering reminder must say
   why, or it reads as a bug.

### Entry points (two)

1. **Post-save** — saving an AI-flow plant (which now carries `care`)
   shows one dialog: *"Saved. Set up care reminders? · Uses 1 AI
   check"* — **Not now** / **Set up**. Either way the flow lands where
   it lands today; no extra screen.
2. **PlantDetail, empty reminders** — the empty state gains *"Generate
   care plan"* beside the existing *"Add reminder"*, shown only when
   `plant.care` exists. This is the catch-up path for a "Not now".

No regenerate. Once a plant has reminders, the section offers only the
manual *"Add reminder"*. Manual plants (no `care`) see only the manual
path.

### Flow

Tap **Set up** → navigate on as normal (PlantDetail) → the reminders
section shows inline progress: *"Planning care… this can take a
minute."* On success, the reminders appear in one atomic batch via
`RemindersContext` (notifications scheduled through the existing
pipeline) and a **dismissible summary banner** shows the contract's
`plan_summary` — the "review" content, demoted from gate to receipt.
On failure, the progress row becomes the mapped error (`aiErrors`) with
a **Retry**. Nothing is ever partially written.

`existingReminders` still goes up in the request (the contract uses it),
though both entry points imply the plant has none — new plant, or empty
state.

### Client-side augmentation of the server plan

The server plan is authoritative; the client adds the two things
month-day windows cannot express, both derived locally from the profile
via `buildWateringSchedule` — no extra AI cost:

- **Rainfall suppression made visible.** If the plan contains no
  routine watering because `rainfallSufficientWhenEstablished` applies
  (outdoor), the reminders section shows a persistent info row:
  *"No routine watering — rainfall covers it once established."*
  Sourced from `buildWateringSchedule().suppressedReason`. Absence
  explained.
- **Establishment phase** — `establishmentWeeks` is relative to
  `plantedAt`, a per-plant absolute date the `Reminder` model's
  month-day windows cannot encode as a generic rule; the client computes
  a **concrete window from `plantedAt`** (`plantedAt` → `plantedAt +
  weeks`, converted to month-day; year-wrap is already supported) with
  the cadence from `buildWateringSchedule().establishment`.
  - Plant already planted and inside the window at plan time → the
    establishment reminder is inserted with the batch, named *"While
    establishing"*.
  - Plant still `planned` → nothing yet. The **mark-planted** moment —
    the first time the date is actually known — asks with one tap:
    *"Water more often while it settles in?"* — **Skip** / **Add**.
    Built locally; no AI call, no waiting.

### Failure states

Straight through the existing `aiErrors` mapping: 429 renders the quota
state, timeout offers retry, offline disables the CTA with *"needs a
connection"*. No partial writes anywhere — insertion happens only on a
successful response, atomically.

---

## B. Structured conditions on the Area

### Principle

A spot's facts — sun hours, aspect, distance from the window — are
properties of the **place**, not of any one search. They are asked for
once, on the Area, and every suggestion request for that area sends them
automatically as v4 `placement`. No search-time refinement UI exists;
the free-text description stays for character and intent (*"cottage
feel, low effort"*), which is what free text is good at.

### Data model (Area, same schema bump)

```typescript
interface AreaConditions {
  setting: 'indoor' | 'outdoor';
  /** 0–24, both branches. */
  directSunHours?: number;
  // Outdoor branch
  sunDirection?: CompassPoint;
  wind?: 'sheltered' | 'normal' | 'windy';
  availableWidthCm?: number;
  availableHeightCm?: number;
  temperatureOffset?: { direction: 'warmer' | 'colder'; approxC?: number };
  // Indoor branch
  windowDistance?: 'windowsill' | 'within_1m' | '1_to_3m' | 'over_3m';
  windowDirection?: CompassPoint;
  humidityOverride?: HumidityReading;
}

interface Area {
  // ... existing fields, description included ...
  conditions?: AreaConditions;
}
```

`setting` is per-area — "Balcony" is outdoor and "Living room" is
indoor regardless of the user's global conditions. Everything else is
optional at save time: an area with just a name is still a valid area.

### Where the data is collected

1. **Area create/edit form** gains a "Conditions" section: a
   setting segmented control first, then the branch's fields —
   sun-hours stepper, 8-way direction row, wind chips (outdoor) or
   window-distance chips (indoor). Optional fields sit behind
   *"More…"*.
2. **AreaDetail** summarises as chips: *"Outdoor · 6 h sun · S-facing ·
   sheltered"*, tappable through to edit.
3. **SuggestPlantScreen, just-in-time backfill** — when the selected
   area is missing what the contract requires for its branch
   (`directSunHours` + `sunDirection` outdoors; `directSunHours` +
   `windowDistance` indoors), an inline card appears under the area row:
   *"Tell us about this spot"* with exactly those two or three inputs.
   Saving writes back to the Area — asked once, remembered. An area
   already filled in shows its chips instead. No area selected ("Any")
   → no placement is sent and the request works as today.

### Request assembly

Built where the suggest request is already assembled
(`aiSuggestions`): the selected area's `conditions` map onto the
matching `SuggestPlacement` branch. Contract rule §5.2: when the area's
setting differs from the stored global conditions' setting, the request
**omits `conditions`** and lets the placement branch define the setting
— a mismatched branch is a 400, not a silent ignore. A partially filled
area (missing a required-iff field) sends **no placement** rather than
an invalid branch; the backfill card exists precisely to close that
gap.

The capture flow's want-mode already carries `targetAreaId`, so it gets
placement for free — the assembly lives in the request builder, not in
any screen.

`constraints` is out of scope for this design.

---

## Notes from the build

- **The occurrence generator did not keep its own cadence.** It stepped
  `TIMES_PER_WEEK` by `floor(7/n)` days, so 4, 5 and 6 times a week all
  produced a *daily* reminder. Fixed at the source: the generator now
  places exactly `n` days inside each week, spread as evenly as seven
  days allow, and clamps a hand-edited value to the contract's 1–7.
  `cadenceToPattern` is therefore free to use the API's own vocabulary
  in full — a sub-weekly cadence becomes `7 / days` rounded to a whole
  frequency, halves falling **down** (five days is weekly, not
  twice-weekly), and anything longer becomes `EVERY_N_WEEKS`.
- **The landing-route effect had to be fixed.** `AppInner` navigated to
  the Reminders tab the first time `hasActiveReminders` turned true,
  not only at launch — so accepting a care plan teleported the user off
  the plant screen. The decision is now latched once the initial load
  resolves, either way.
- **Refreshing a profile never rewrites prose silently.** The snapshot
  is replaced outright; the watering/light/other-care sentences are
  *offered*, and the user's own notes are never touched.
- **`{someString && <JSX/>}` was rendering empty strings.** An empty
  string is falsy but still renders, and React Native cannot display a
  string outside a `<Text>` — on web that is a console warning, on
  native a crash. `TextField` hit it on every render (callers pass `''`
  for "no error"); the guards are now `!!`.

## Testing (per feature, the load-bearing cases)

- **C:** version-mismatch store clear (v1 data present → cleared once,
  v2 recorded); detail rendering of the null-heavy profiles (hardiness
  null → absent section; safety all-false → absent); staleness banner
  keyed off `conditionsKey`; refresh preserves edited prose until
  confirmed.
- **A:** post-save dialog only for plants with `care`; atomic insert
  (failure mid-batch writes nothing); `plantedAt + establishmentWeeks`
  → month-day window incl. year-wrap; mark-planted prompt appears only
  when the profile has `establishmentWeeks`; suppression info row
  appears exactly when `buildWateringSchedule` suppresses; empty-state
  CTA hidden once any reminder exists.
- **B:** request builder only ever emits contract-valid branches
  (partial conditions → no placement); setting conflict drops stored
  conditions from the request; backfill card writes back to the Area;
  want-mode capture with a target area sends the same placement.

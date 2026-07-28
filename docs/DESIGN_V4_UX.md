# Design: closing the v4 loop

Three features, designed together because they share one goal: the care
data the user was shown becomes the care the app actually gives. Design
only — nothing here is implemented yet.

| # | Feature | Depends on |
|---|---|---|
| C | Persist the structured profile on the plant | — |
| A | Care-plan chaining: profile → reminders | C |
| B | Collect `placement` and `constraints` for suggest | — |

C ships first: A reads the profile off the plant, and C is also the
smallest. B is independent and can land in parallel.

Both C and A touch the persisted schema, so they share **one**
`SCHEMA_VERSION` bump (1 → 2) and introduce the migration runner the
constant has been waiting for.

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

  /** Verbatim v4 profile snapshot. Absent on manual/pre-v2 plants. */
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
  must never silently rewrite your reminders, and regenerating care must
  never silently destroy your notes.
- **Migration runner:** `migrations: Array<(raw) => raw>` applied in the
  repositories on read, recording the version back. v1→v2 is additive
  (all new fields optional), so the first migration is a no-op that
  exists to prove the machinery — cheap now, essential the day a
  breaking change lands.

### Write path

`AddPlantScreen` already holds the fetched profile when saving from the
AI flow — it attaches the snapshot to `CreatePlantInput`. Manual plants
and edit-mode saves are untouched.

### Read path — PlantDetail's care section, upgraded

When `plant.care` exists, the three prose rows become structured
sections. When it doesn't (manual and legacy plants), the current prose
rows render exactly as today — the fallback is the existing UI, so
nothing regresses.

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

## A. Care-plan chaining: profile → reminders

### Principles

1. **Never automatic.** A care-plan call costs one shared daily AI
   check; the user triggers it. The CTA carries a quiet caption:
   *"Uses 1 AI check."*
2. **Review before insert.** The contract ships `plan_summary`
   specifically to show before accepting. Nothing writes until the user
   accepts.
3. **Absence is explained.** A plan with no watering reminder must say
   why, or it reads as a bug.

### Entry points (three, one destination)

1. **Post-save** — after saving an AI-flow plant (which now carries
   `care`), the confirmation moment offers *"Set up care reminders"* as
   the primary next action.
2. **PlantDetail, empty reminders** — the section's empty state gains
   *"Generate care plan"* beside the existing *"Add reminder"*.
3. **PlantDetail, existing reminders** — *"Regenerate care plan"* in the
   section's overflow, for after a refresh or a move.

All three require `plant.care`; a manual plant shows only the manual
path (optionally: "Identify this plant first" as a pointer).

### Flow

Tap → loading state (*"Planning care… this can take a minute"* — 60 s+
budget, same as other AI calls) → **CarePlanReviewScreen** (modal):

- `plan_summary` at the top, verbatim.
- One card per proposed reminder: category icon, `short_name`, a human
  cadence line — *"Every 2 weeks · Mar 1 – Oct 31 · 09:00"* —
  `description` collapsed behind a chevron. Toggle per card, all on by
  default. Time editable inline; everything else editable later through
  the existing `ReminderFormScreen` once accepted.
- **Accept** inserts the checked reminders in one batch via
  `RemindersContext`, schedules notifications through the existing
  pipeline, and returns to PlantDetail scrolled to the reminders
  section. **Cancel** writes nothing.

### Client-side augmentation of the server plan

The server plan is authoritative for what it contains; the client adds
legibility and the two things month-day windows cannot express:

- **Rainfall suppression made visible.** If
  `rainfallSufficientWhenEstablished` (outdoor) and the plan contains no
  routine watering, the review screen shows a non-toggleable info row:
  *"No routine watering — rainfall covers it once established."* Sourced
  from `buildWateringSchedule().suppressedReason`. Absence explained.
- **Establishment phase.** `establishmentWeeks` is relative to
  `plantedAt` — a per-plant absolute date the `Reminder` model's
  month-day windows cannot encode directly. Design: the client generates
  a supplemental establishment watering reminder with a **concrete
  window computed from `plantedAt`** (`plantedAt` → `plantedAt + weeks`,
  converted to month-day; year-wrap is already supported by the
  generator). Cadence from `buildWateringSchedule().establishment`.
  - Plant already planted and inside the window → the reminder appears
    in the review list, labelled *"While establishing"*.
  - Plant still `planned` → nothing yet; the existing **mark-planted**
    moment gains a one-tap prompt: *"Start establishment watering?"* —
    the date is only known then, so that is when to ask.
- **Winter-suspend lint.** If `suspendsInWinter(profile.watering)` and a
  proposed watering reminder's window covers deep winter, the card gets
  a caution tag — *"This plant usually needs no water in winter"* — but
  is **not** silently rewritten. The server owns the plan; the client
  surfaces contradictions rather than papering over them.
- **Duplicate softening.** `existingReminders` goes up in the request
  (the contract uses it), and any proposal that still overlaps an
  existing reminder's category + window defaults its toggle **off**,
  labelled *"similar to your '<name>'"*.

### Regenerate semantics

Reminders gain provenance (schema v2, shared bump):

```typescript
interface Reminder {
  // ...
  source?: 'ai' | 'manual';   // migration defaults existing rows to 'manual'
  plan_id?: string;           // one uuid per accepted generation
}
```

Regenerating shows the same review screen with a banner: *"This replaces
your current AI plan (4 reminders). Manual reminders are kept."* On
accept, prior `source: 'ai'` reminders for the plant are **deactivated**
(`active: false`), not deleted — their occurrence history (done/skipped)
is the user's record. Manual reminders are never touched.

### Failure states

Straight through the existing `aiErrors` mapping: 429 renders the quota
state, timeout offers retry, offline disables the CTA with *"needs a
connection"*. No partial writes anywhere — insertion happens only at
accept, atomically.

---

## B. Collecting `placement` and `constraints`

### Principles

1. **Free text stays primary.** The description box works today and
   suits the "I just want something nice" user. Refinement is
   progressive disclosure below it, never a form wall.
2. **Durable answers are asked once.** Pet ownership doesn't change per
   search; a spot's sun hours don't change per visit. Persist
   accordingly.
3. **Strictness is visible.** Hard filters shrink results server-side;
   the UI must show which promises are active, and the `no_matches`
   state must offer the way back.

### Where

A shared **`RefineSearchSheet`** component:

- `SuggestPlantScreen` — a collapsed *"Refine (optional)"* section under
  the description box, summarising active refinements as chips when
  collapsed (*"Pet-safe · ≤ 150 cm · full sun"*).
- Capture flow (want mode) — a compact *"Filters"* chip in the area row
  opening the same sheet, so the photo path gets the same power without
  redesigning that screen.

### Sheet structure — three groups

**1. The spot** (`placement`)

Header resolves the setting: *"Outdoor spot — from your conditions"*
with a link to flip it for this search. Flipping shows an inline note
(*"We'll use this spot's setting for this search"*) and — because a
mismatched branch is a 400, not a silent ignore — the request then
**omits the stored `conditions`** and lets the placement branch define
the setting, exactly as §5.2 allows. The sheet only ever emits a valid
branch: required-iff rules from the contract are enforced as UI
requirements (an indoor placement can't be saved without
`windowDistance`, an outdoor one without `sunDirection`).

- Outdoor: direct-sun-hours stepper (0–12, "12+" sends the real value),
  8-way sun direction row, wind override chips defaulting to *"same as
  garden"* (only a difference is sent — spot data overrides general),
  optional width/height cm, optional warmer/colder offset.
- Indoor: window-distance chips, direct-sun hours, window direction,
  humidity override.

**2. Must-haves** (hard constraints) — toggle rows whose subtitles state
the consequence, because these delete results: *"Pet-safe — excludes
anything toxic to cats or dogs"*, child-safe, evergreen, pot only, no
spreaders/runners, and *"Survives winter outside"* shown **only when the
spot is outdoor** (it is meaningless indoors). Max height / max spread
as steppers. A footer line sets expectations: *"Must-haves are strict —
fewer, better matches."*

**3. Nice-to-haves** (preferences) — effort chips, purpose multi-chips,
plant-type multi-chips behind *"More…"*. These shape the score, never
filter; the UI groups them apart from must-haves so that distinction is
felt, not documented.

### Persistence

- **Global** (`searchPrefsRepository`): pet-safe, child-safe, effort,
  purpose — durable facts about the household. Prefilled every search.
- **Per area** (optional `placement` on the local `Area`, same schema
  bump): a spot's sun and wind are properties of the spot. When an area
  is selected, its saved placement prefills the sheet; *"Remember for
  this area"* (default on) writes it back. No area selected → placement
  is per-search only.
- Per-search only: max height/spread, pot-only, winter-hardy — these
  describe the *plan*, not the household.

### Results tie-in

- Active hard constraints render as **removable chips** above the
  results list.
- `no_matches` names the blockers using those same chips: the server's
  `guidance` plus *"Blocking: Winter-hardy · ≤ 60 cm"*, each removable,
  with an explicit **"Search again"** button (a fresh search costs a
  quota unit — never re-run implicitly on chip removal).
- Promise verification already exists (`isPetSafe`, `isWinterHardy`);
  with `petSafeRequired` set, a candidate whose safety is *unknown*
  gains a caution chip — the contract keeps unknowns in the list, so
  the UI must not imply they were vetted.

### Request assembly

`CaptureData` stays capture-only. The refine object travels as its own
route param to `PlantSuggestions` and through `usePlantCandidates`
(constraints are already plumbed; `placement` gets the same treatment in
`aiSuggestions.fetchFromApi`).

---

## Testing (per feature, the load-bearing cases)

- **C:** migration v1→v2 round-trip; detail rendering of the null-heavy
  profiles (hardiness null → absent section; safety all-false → absent);
  staleness banner keyed off `conditionsKey`; refresh preserves edited
  prose until confirmed.
- **A:** `plantedAt + establishmentWeeks` → month-day window incl.
  year-wrap; regenerate deactivates only `source:'ai'` for that plant;
  duplicate-overlap default-off; suppression info row appears exactly
  when `buildWateringSchedule` suppresses; nothing written on cancel.
- **B:** sheet can only emit contract-valid branches; setting flip drops
  stored conditions from the request; global vs per-area persistence
  writes to the right stores; `no_matches` chip removal does not itself
  refetch.

## Open decisions

1. **Establishment at mark-planted:** designed as a one-tap prompt at
   the mark-planted moment (the date is only known then). Alternative —
   fully automatic insertion — saves a tap but violates "never
   automatic".
2. **Regenerate = deactivate, not delete.** History is kept; the
   reminders list shows only active ones, so no UI clutter. Delete would
   be simpler but destroys the done/skipped record.
3. **Capture-flow refine scope:** shipping the chip + shared sheet in
   B's first cut, or deferring the capture entry point to a follow-up.
   Designed in; cheap once the sheet exists.

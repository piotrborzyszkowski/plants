# Compass rose, photos everywhere, real analysis, and the unsent fields

Five features, planned together because three of them feed the fourth:
an area's photo and aspect are exactly the request fields the API was
not receiving.

**Status: implemented.** Notes from the build are at the end.

| # | Feature | Depends on |
|---|---|---|
| 1 | Compass rose direction picker | — |
| 2 | Photos on areas (and durable photo storage) | — |
| 3 | Analyze-with-camera wired to the AI | 2 (storage), 4 (request assembly) |
| 4 | Send everything the API consumes | 2 (area photo) |
| 5 | "Where is this for?" — area *or* a photo of the spot | 2, 4 |

---

## 1. Compass rose — "which way does it face?"

### What replaces what

The 8-chip row (`N NE E SE S SW W NW`) in `AreaConditionsForm` becomes a
**`CompassRose`** component, used for both `sunDirection` (outdoor) and
`windowDirection` (indoor). Chips answer the question but read like a
settings form; a rose reads like the actual question — "stand in the
spot, which way are you looking?"

### Visual design

A circular dial, ~200 px, drawn with `react-native-svg` (new dependency,
`npx expo install react-native-svg` — the Expo-blessed version):

- **Ring** in `colors.border`, soft `colors.surfaceVariant` fill.
- **Eight petals** — the classic star shape: long kite-shaped points for
  N/E/S/W, shorter ones for the diagonals, alternating fill tones the
  way a printed rose alternates. Unselected petals in muted greens
  (`primarySoft` / `surfaceVariant`); the **selected petal** filled
  `colors.primary` with its letter in white.
- **Letters** at the tips (N, NE, …), `typography.caption`; N slightly
  emphasised, as on a real compass.
- **Centre cap**: small circle showing the current selection ("SW"), or
  "?" when unset.
- Selection animates with a short spring on the petal scale — one
  `Animated.Value`, no library.

### Behaviour

- Tap a petal (or its letter) to select; tap the selected petal again to
  **clear** — aspect is optional in the contract, so "I don't know" must
  stay reachable. A "Not sure" text button below the dial does the same,
  discoverable for people who won't guess the toggle.
- Each petal is an `accessibilityRole="button"` with a full label
  ("South-west"), state `selected` — the SVG is decorative; the touch
  targets are real.
- The sun-path hint: for outdoor use, a small sun glyph sits outside the
  ring at the selected direction's arc position, reinforcing "this is
  where your light comes from". Omitted indoors.

### Where it lands

- `AreaConditionsForm` — replaces both direction chip rows. The
  `fields="required"` (just-in-time) variant keeps the rose too; it is
  no bigger than two rows of chips.
- Everything downstream (`areaToPlacement`, storage) is untouched — the
  value is still a `CompassPoint`.

---

## 2. Photos for areas — and photo storage done properly

### The latent bug this fixes first

`Area.photoUri` already exists and AreaDetail already renders it; no UI
sets it. But before adding one: **every photo in the app is stored as a
temporary URI.** Camera captures and gallery picks land in the OS cache
directory, and both platforms purge that cache — a plant's photo can
silently vanish weeks later. Adding area photos on the same foundation
would double the bug.

So the base layer is a small **`photoStore`** service
(`expo-file-system`, new dependency):

- `persistPhoto(tempUri) → permanentUri` — copies into
  `documentDirectory/photos/<uuid>.jpg` and returns the durable URI.
- `deletePhoto(uri)` — best-effort removal when a photo is replaced or
  its owner is deleted (plants on delete; areas on photo change).
- Every write path that stores a photo URI goes through it: the capture
  flow, the analysis flow, the new area CTA. Existing stored temp URIs
  are dev data; schema stays at 3 and nothing migrates.

### The area photo CTA

One shared **`PhotoPickerField`** component (camera + gallery via
`expo-image-picker`, which is already a dependency — using the picker's
own camera screen keeps this to one component with no permission
choreography of our own):

- **Add-area modal**: below the description field, a slim optional row —
  dashed-border thumbnail placeholder, "Add a photo" with camera and
  gallery icons. Skippable without a glance.
- **AreaDetail hero**: with no photo, the placeholder grid icon gains a
  centred "Add photo" button. With one, an edit affordance in the hero's
  corner (replace / remove).
- **AddPlant (manual path)**: the same field replaces the static
  photo-or-icon square, so a hand-added plant can get a photo without
  going through the capture flow. Capture-flow plants keep their photo
  as today, now persisted via `photoStore`.

The photo is worth more than decoration — see §4: an area's photo
becomes the `photoBase64` of its suggest requests.

---

## 3. Analyze with camera — the real thing

### What exists

`AnalysisScreen` already has the full flow shell — camera, preview,
processing, results — but the gallery button is a dead icon, and the
"analysis" is `generateMockAnalysis`, hardcoded sentences. The legacy
per-plant backend analyze endpoint is a stub, and v4 has **no health
diagnosis endpoint** — so the plan wires what the contract genuinely
offers, and names the gap honestly.

### The flow, rewired

1. **Capture parity with Home**: gallery button gets
   `launchImageLibraryAsync` (same pattern as `CameraCaptureScreen`);
   camera stays. Either path → preview → confirm.
2. **Gate like every AI flow**: `AuthGate` + subscription; the mock
   remains the `aiAnalysis=false` path, so local dev keeps working.
   *(Since superseded: the flag and every dummy path were removed — the
   app always calls the configured API.)*
3. **On confirm, call `identifyPlant`** with:
   - the new photo (via the existing `photoUriToPayload` pipeline);
   - a `textNote` naming what we believe it is — *"This is my
     Lavandula angustifolia 'Hidcote'; assess its condition from the
     photo"* — built from `plant.identity` when present, else
     name/species;
   - `conditions`, and the plant's area name/description (§4 assembly).
4. **Results screen renders real data**:
   - **Identity check.** If the top candidate agrees with the stored
     identity, a quiet confirmation with the certainty band. If it
     *disagrees*, that is the headline — "This looks like X, not Y" —
     with a CTA to accept the correction (updates `identity`, refetches
     the profile, keeps overrides). Misidentified plants get wrong care;
     this is the screen where that gets caught.
   - **Observations** = candidate `headline` + `disambiguation` +
     `guidance` (for `uncertain` / `no_plant_detected` outcomes, as
     200-states with the photo retake CTA, never an error).
   - **Suggestions** = the profile's `commonProblems` and the watering
     qualifiers (winter stop, establishment) — the things worth checking
     against a photo of the actual plant.
   - **No profile yet?** (plant added manually, then analyzed): offer
     "Get care details" — fetch the profile for the confirmed identity,
     store the snapshot, and the plant graduates into the full AI loop
     (care sections, care-plan offer).
5. **Accept** appends the photo (persisted via `photoStore`), updates
   notes with the dated summary line as today, and applies any accepted
   identity/profile change. Cancel writes nothing.
6. Quota (429), timeout and offline go through `describeSuggestionError`
   like every other AI call. The call costs 1 AI check and the confirm
   button says so.

### Named gap (backend ask)

True health assessment — "the leaf yellowing suggests overwatering" —
needs a diagnosis endpoint; identify can only say what the plant is and
how sure it is. The results screen is designed so a future
`/v2/ai/diagnose` drops into the Observations slot without reshaping the
screen. Worth raising with the backend team; the legacy stub suggests it
was always intended.

---

## 4. Send everything the API consumes

Inventory of fields the contract accepts that we never send, and what to
do with each:

| Field | Endpoint(s) | Today | Plan |
|---|---|---|---|
| `photoBase64` (area photo) | suggest | never sent | Attach a photo **of the spot** — one taken in the flow, else the selected area's stored photo. See §5 for which wins. Downsized through the existing pipeline. |
| `placement` | plant-profile | never sent | When the plant has an area with complete conditions, send `areaToPlacement(area.conditions)` — the profile then describes the plant *in that spot*. Cache key gains a placement signature (below). |
| `areaName` / `areaDescription` | identify only | capture + analyze | **Removed from suggest** — the endpoint no longer accepts them. The spot now travels as `placement` and a photo of the place. |
| `area` | care-plan | ✅ sent | Now carries `conditions` and (after §2) the photo URI — strip the local URI before sending; the API has no use for a `file://` path. |
| `soilPh`, `drainage`, `coastal` | conditions | only via interpret | Three optional chip rows on the manual conditions form ("Adjust details"). The describe-it path already fills them; the form shouldn't silently drop them on a manual edit — prefill from the interpreted result, as the zone already does. |
| `winterMinC` / `summerMaxC` | conditions | only via interpret | Display + edit on the confirm step; no new form row (interpret fills them, and a wrong manual value is worse than none). |
| `voiceTranscript` | identify / suggest | never — audio is recorded but not transcribed | **Deferred, explicitly.** The API takes transcripts only; on-device speech-to-text is a new capability (no Expo module in the project), not a request-assembly fix. The recorded note keeps being stored. |
| `constraints` | suggest | never | Still deferred by earlier decision — unchanged. |

### Profile cache key with placement

`plantProfileCacheKey` is `botanicalName|setting|zone`. A profile
fetched *with* a placement is more specific than that key, so two spots
in one garden would wrongly share it. The key gains a compact placement
signature when one is sent — `…|sw6` (aspect + sun hours), nothing when
not. A cache miss on a newly-detailed area is correct behaviour, not
waste: the answer genuinely differs.

### "Area location — or the whole garden?"

Both exist, and they are different fields:

- **Whole garden** = `conditions.regionName` — already collected (typed
  on the form, filled by interpret) and already sent on every call.
- **Per area** = `areaName` + `areaDescription` + `placement` — sent on
  suggest today; §3 and §4 extend them to identify-analyze and
  plant-profile.
- The backend `AreaItem.location` field belongs to the (unused) remote
  areas API, not the AI contract — nothing to do until the sync work.

**Multiple locations** (home + allotment) are now modelled: conditions
live on a `Location`, storage holds a list, `Area.locationId` says which
place a spot is in, and `services/locations.ts` resolves the climate an
AI call is answered against. No UI exposes a second location — that is
deliberately still a UI question — but the data no longer has to be
migrated to answer it.

---

## 5. "Where is this for?" — area *or* a photo of the spot

### The principle

For a suggestion, **the area is the best description of the place** — it
carries a name, a description, structured `placement` (sun hours,
aspect, shelter) and the plants already growing there. A photo is a
distant second: rich, but unstructured, and the model has to infer from
it what the area already states.

So the two are not equal options presented side by side. The area is the
recommended answer; the photo is the **fallback for a spot that isn't an
area yet** — a corner of the garden the user hasn't named, a friend's
balcony, a shop aisle. And it is *always* a photo of the **place**,
never of a plant. Every label, placeholder and empty state says "spot"
or "place"; the word "plant" does not appear near this control.

### The pattern: progressive disclosure with adaptive prominence

Market standard for an optional attachment is a collapsed row that opens
an action sheet — not a camera taking up the screen. That is the shape,
with one addition: **which channel is emphasised depends on how much the
app already knows**, because the emphasis should follow the information.

Both suggest entry points get the same block, `SpotPicker`:

```
Where is this for?
┌─────────────────────────────────────────┐
│ ⬛ South balcony                      ›  │   ← area select row
│    Outdoors · 6 h sun · SW-facing       │   ← its conditions, as proof
└─────────────────────────────────────────┘
  📷  Add a photo of the spot                ← collapsed, low emphasis
```

**State A — an area is selected (the good case).**
The area row shows the name plus its conditions chips, which is the
app quietly showing its work. The photo row stays **collapsed and
secondary**: one line, muted, `+ Add a photo of the spot`. Sub-label
only when the area has no stored photo: *"Optional — helps if this
corner differs from the rest."*

**State B — no area ("Any", or none created yet).**
The photo row is **expanded and promoted**: a dashed-border tile with a
camera glyph and *"Take a photo of the spot"*, plus the line *"No area
picked — a photo tells us what it looks like."* It is now the only
signal about the place, so it earns the space. Still skippable: the
description field alone is a valid request.

**Transition.** Selecting an area collapses the photo tile (animated
height, ~200 ms) rather than removing it — the control doesn't vanish
under the user's finger, and a photo already taken is *kept*, shown as a
thumbnail on the collapsed row. Clearing back to "Any" re-expands it.

### The action sheet

Tapping the photo row opens the standard three-option sheet — **Take
photo / Choose from library / Cancel** — via `expo-image-picker`, the
same component as §2 (`PhotoPickerField`). No bespoke camera screen for
this: it is an optional attachment, and the OS picker is what people
expect.

With a photo attached, the row becomes a thumbnail + filename-free
caption *"Photo of the spot"* with **Replace** and **Remove**.

### Offer to keep it

A photo taken for a *selected* area that has none is worth keeping. On
send, one unobtrusive checkbox on the row — *"Also save to South
balcony"*, **on by default** — persists it via `photoStore` (§2). No
modal, no second screen; a checkbox is the right weight for something
this small and this reversible.

For "Any", nothing is offered — there is no area to save it to.

### Which photo the request uses

Precedence, one rule: **a photo taken in this flow beats the area's
stored photo.** The user took it *now*, for *this* search; the stored
one is context. When neither exists, no `photoBase64` is sent and the
request is exactly what it is today.

### Where it lands

**`SuggestPlantScreen`** (the tab) — has an area picker and a
description box today, and *no way to attach a photo at all*. It gains
the `SpotPicker` block above the description field, absorbing the
existing area row. This is the bigger win of the two: the screen
currently cannot send a photo even though the endpoint accepts one.

**`CameraCaptureScreen`, want mode** — the inverse problem: the camera
viewfinder dominates, implying a photo is required, and the shared
helper still reads *"Show or describe your plant"* even in want mode
(the shutter caption correctly says "the place" — the two contradict
each other).

- Want mode leads with the **area row**, not the viewfinder.
- The viewfinder collapses to the same photo row; tapping opens the live
  camera as today (this screen has one, so it uses it rather than the
  OS picker).
- Copy fixed throughout: *"Take a photo of the place"*, and the mode tab
  keeps "Want plant" — that one is about intent, not subject. **The note
  heading is not "describe the spot"** — see the build note below; that
  row collects the wish, not the place.
- **Next stays enabled with no photo**, provided an area or a
  description exists. Today the screen is built around a capture; want
  mode must not require one.

### Accessibility and edge cases

- The photo row is one button with a clear label ("Add a photo of the
  spot"), and the collapsed/expanded state does not change what it does.
- Collapse is animated but the row is never removed from the tree, so
  focus order is stable for a screen reader.
- An undecodable photo does not sink the search: the existing
  `buildRequestContext` behaviour already drops a photo it cannot encode
  and proceeds, and that stays — with a quiet inline note rather than a
  silent drop.
- No area, no photo, no description → the search button stays disabled
  with the existing "describe what you're looking for" hint. Sending an
  empty request is allowed by the contract but produces generic results
  nobody wants.

---

## Sequencing

1. **§2 photoStore** first — smallest, fixes a real bug, and §2/§3 both
   sit on it.
2. **§1 compass rose** — independent, purely visual, no data changes.
3. **§4 request assembly** — placement-to-profile, area photo to
   suggest, conditions form additions.
4. **§5 spot picker** — needs §2's picker component and §4's request
   assembly, and is the highest-value UI change of the wave: the suggest
   tab currently cannot send a photo at all.
5. **§3 analysis** last — it consumes §2 (persist the photo) and §4 (the
   request context builder).

## Testing (the load-bearing cases)

- **photoStore**: persist copies out of cache and returns a
  `documentDirectory` URI; delete tolerates an already-missing file;
  replacing an area photo deletes the old one.
- **CompassRose**: selection round-trips the `CompassPoint` union; tap
  again clears to undefined; every petal has an accessibility label.
- **Analysis**: identity mismatch surfaces the correction CTA and
  accepting it refetches the profile; `no_plant_detected` renders
  guidance with retake, never an error; nothing is written on cancel.
  *(The `aiAnalysis=false` mock path referenced here has since been
  removed.)*
- **Spot picker**: a photo taken in the flow wins over the area's stored
  one; selecting an area collapses the tile without discarding an
  attached photo; "also save to area" writes through `photoStore` and is
  absent for "Any"; want-mode Next is enabled with an area and no photo.
- **Request assembly**: suggest with a target area attaches its photo;
  profile request carries placement iff the area's conditions are
  complete; cache key differs with vs. without placement; care-plan
  `area` payload contains no `file://` URI.

## Notes from the build

- **The gallery was unreachable when the camera was.** Denying camera
  access left the analyze screen with only "Try again" — no way to pick
  an existing photo, though the flow works just as well with one. The
  permission-denied state now leads with "Choose from library".
- **`expo install` cannot reach Expo's API through the proxy**, so
  `expo-file-system` and `react-native-svg` were added with pnpm at the
  versions matching SDK 55 (`~55.0.24` and `^15.15.5`).
- **The compass rose collided with itself.** A sun marker outside the
  ring landed on top of the selected point's letter. The sun now
  *replaces* that letter — the centre cap already states the value, so
  nothing is lost.
- **The results footer lied.** It claimed "no AI or backend calls" on a
  screen that now makes one; it reads the feature flag.
- **The rose asked the wrong question.** "Which way does it face? Stand
  in the spot — which way are you looking?" collects the *aspect*, and
  what the model needs is where the light comes from. They diverge
  wherever something tall stands in the way, and indoors the answer is
  the nearest window's direction, not the room's. Outdoors now asks
  "Where does its sun come from?", hinted with the test rather than a
  rule — *look up from the spot: which way is the sky most open?* Naming
  obstructions instead ("tall trees push the answer to east or west")
  read as an instruction to answer E or W whenever a tree exists
  anywhere, which is wrong: it depends entirely on where the tree stands
  and how far off it is, and only the person standing there can see
  that. Indoors asks for the nearest window. The stored `CompassPoint`
  and everything downstream are unchanged — only the question is.
- **The note row asked for the spot and sent it as a wish.** In want
  mode the heading over the mic and text box read *"Show or describe the
  spot"*, but that row feeds `textNote`, which the suggest contract
  defines as what the user *wants* — the spot travels as `placement` and
  a photo of the place. So the copy invited spot description into the
  wish channel, where the model can read it as contradicting the
  structured conditions. Want mode now asks **"What do you want to
  grow?"**, placeholdered with wishes (*evergreen, low watering, flowers
  in summer*), and the mic's label matches. Have mode is unchanged: the
  photo and the note are both about the plant there.
  - Still open: in want mode a recording never reaches the API. The app
    has no transcription, so `voiceTranscript` is never populated and
    `audioNote` is only read by AddPlantScreen — the "Say" button on the
    suggest path collects audio that is silently dropped.

## Open decisions

1. **Rose size vs. reachability** — 200 px centred is comfortable on a
   phone; confirm it doesn't crowd the just-in-time card on the suggest
   screen (fallback: slightly smaller rose there, same component).
2. **Identity-correction default** in §3: proposed as *ask* (CTA, not
   automatic) even at `very_high` certainty, consistent with "never
   automatic". Cheap to flip later.
3. **`react-native-svg` dependency** — assumed acceptable. If not, the
   rose can be built from rotated Views at some cost in prettiness.
4. **"Also save to area" default** — proposed **on**. It is what the
   user almost always wants, it is visible, and it is trivially undone
   from AreaDetail. Flip to off if silent-ish writes are unwelcome.

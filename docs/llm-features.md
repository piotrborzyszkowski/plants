# Plantera — LLM Feature Catalog & Self-Review

This document is the result of a self-review of the app with a focus on the AI layer.
It covers three things:

1. **Gap analysis** — features the app is missing (LLM and non-LLM).
2. **The full catalog of LLM-powered plant functions** — the ones already stubbed in
   `src/services/aiSuggestions.ts` plus new ones — each described in detail.
3. **Production-ready prompts** for every function: system prompt, user-message
   template, and a JSON output schema that maps 1:1 onto the app's domain model
   (`src/models/types.ts`), so responses can be persisted without translation.

## Architecture recommendations

- **Where the LLM calls live:** the `plants` backend (Express, `plants/src`). Add an
  `/v2/ai/*` router mounted behind the existing `cognitoAuthMiddleware` +
  `requireEntitlement` chain — AI calls are the most expensive feature, so they are the
  strongest reason the entitlement gate exists. The mobile app keeps calling through
  the stable interfaces in `src/services/aiSuggestions.ts` (its swap guide already
  anticipates this).
- **Model:** `claude-opus-4-8` for every function. Thinking: adaptive
  (`thinking: {type: "adaptive"}`). Use **structured outputs**
  (`output_config: {format: {type: "json_schema", schema}}`) for every function that
  feeds the data model — every schema below is written with `additionalProperties:
  false` and full `required` lists so it is valid for strict mode.
- **Vision:** photo-based functions send images as base64 content blocks *before* the
  text block. The app stores local `photoUris`; the backend endpoint accepts the bytes.
- **Voice notes:** the Claude API does not accept audio. Pipeline:
  transcribe on device (or via a transcription service) → pass the transcript as
  `textNote`. All prompts below take transcripts, not audio.
- **Prompt caching:** every system prompt below is static by design (no timestamps, no
  user IDs interpolated). Put `cache_control: {type: "ephemeral"}` on the system block;
  volatile per-request data (plant JSON, photos, dates) goes only in the user message.
- **Streaming:** the chat function (F9) and the digest (F8) should stream; the
  extraction-style functions return small JSON and don't need to.

### Reference implementation (backend, TypeScript)

One example showing the pattern every function uses — swap the schema + prompts:

```typescript
import Anthropic from "@anthropic-ai/sdk";

const anthropic = new Anthropic(); // ANTHROPIC_API_KEY from env / SSM

export async function identifyPlant(input: {
  photoBase64?: string; mediaType?: "image/jpeg" | "image/png";
  textNote: string; mode: "have" | "want"; areaContext?: string;
}) {
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.photoBase64 && input.mediaType) {
    content.push({
      type: "image",
      source: { type: "base64", media_type: input.mediaType, data: input.photoBase64 },
    });
  }
  content.push({ type: "text", text: buildIdentifyUserMessage(input) });

  const response = await anthropic.messages.create({
    model: "claude-opus-4-8",
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system: [{ type: "text", text: IDENTIFY_PLANT_SYSTEM, cache_control: { type: "ephemeral" } }],
    output_config: { format: { type: "json_schema", schema: IDENTIFY_PLANT_SCHEMA } },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") throw new Error("Model declined the request");
  const text = response.content.find((b) => b.type === "text");
  return JSON.parse(text!.text);
}
```

---

## 1. Gap analysis (self-review findings)

### Non-LLM gaps

| Gap | Detail |
|---|---|
| **No app ↔ backend sync** | The mobile app is 100% local (AsyncStorage repositories) while the `plants` and `chores` backends exist with Cognito auth + entitlements. There is no API client in the app, no login screen, no sync/migration path for local data. This is the biggest structural gap — every LLM feature below assumes the app can reach the backend. |
| **No auth UI** | Backend requires a Cognito JWT; the app never obtains one. |
| **No paywall / entitlement UX** | The backend returns 403 "Active subscription required", but the app has no purchase flow (RevenueCat SDK) and no screen to handle a 403. |
| **`species` route is orphaned** | `plants/src/routes/species.ts` exists but nothing populates or consumes it. F10 below gives it a purpose. |
| **Notifications are local-only** | `notificationService` cancels/reschedules everything on each sync; no push channel exists for server-triggered events. |
| **No photo backup** | `photoUris` are device-local; app reinstall loses all photos. |
| **No weather/climate context** | Care advice and watering schedules ignore the user's location and forecast. Several prompts below accept an optional `climate_context` field so this can be added incrementally. |
| **`PlantHealth.CRITICAL` unreachable** | The health chip is a two-state heuristic (missing fields). F4 (diagnosis) is what should drive it. |

### Missing features (proposed, all LLM-powered)

The dummy AI service covers only identification/suggestion. Everything a gardening
app is actually valued for — *"what do I do, and when?"* — is missing. The catalog
below adds: care-plan → reminder generation (F3), photo health diagnosis (F4),
natural-language reminder entry (F5), area analysis from a photo (F6), placement
advice (F7), a weekly digest (F8), a grounded chat (F9), species enrichment (F10),
safety/toxicity checks (F11), and photo-timeline growth review (F12).

---

## 2. LLM function catalog

| # | Function | Trigger point in app | Input | Output | Status |
|---|---|---|---|---|---|
| F1 | `identify_plant` | Camera/voice/text capture, "have" mode → `PlantSuggestionsScreen` | photo + notes + area | ranked `PlantAISuggestion[]` | Stubbed (dummy) |
| F2 | `suggest_plants_for_area` | "want" mode / `SuggestPlantScreen` | area conditions + wishes | ranked `PlantAISuggestion[]` | Stubbed (dummy) |
| F3 | `generate_care_plan` | After plant added / "Generate reminders" button | plant + area + climate | `CreateReminderInput[]` | **New** |
| F4 | `diagnose_plant_health` | Plant detail → "Check health" with photo | photo + plant + symptoms | diagnosis + treatment + follow-up reminders | **New** |
| F5 | `parse_reminder_text` | Reminder form, free-text/voice entry | utterance + plant list | `CreateReminderInput` | **New** |
| F6 | `analyze_area` | Area create/edit with photo | area photo + user notes | structured conditions + description | **New** |
| F7 | `advise_placement` | Move plant / Add-plant-here flows | plant + target area + neighbors | fit score + warnings | **New** |
| F8 | `garden_digest` | Home screen, weekly | all plants + reminders + date | prioritized tasks + tips | **New** |
| F9 | `ask_botanist` | Chat entry point (new screen) | question + collection context | grounded streamed answer | **New** |
| F10 | `enrich_species` | Backend batch job for species DB | species name | structured species profile | **New** |
| F11 | `safety_check` | Plant detail badge / add flow | species + household info | toxicity/safety report | **New** |
| F12 | `review_growth` | Plant detail photo timeline | dated photos of one plant | trend + observations | **New** |

Shared conventions used by all prompts:

- `matchScore`/`confidence` are integers 0–100; the app maps ≥80 → "Perfect",
  ≥50 → "Good" via `scoreToMatchQuality()`.
- Seasonal windows are `"MM-DD"` strings; recurrence is exactly the app's
  `ReminderPatternType` (`EVERY_N_WEEKS` | `TIMES_PER_WEEK`).
- All user-visible text is written in the user's language (pass `{{locale}}`;
  default English).
- Placeholders use `{{double_braces}}`.

---

### F1 — `identify_plant`

**What it does.** Identifies a plant the user *has* from a photo and/or description
and returns ranked candidates with the exact fields the Add-Plant form needs
(`PlantAISuggestion`). Replaces `DUMMY_EXISTING_PLANTS`.

**Inputs.** Photo (base64 image block, optional), `textNote`, voice transcript,
resolved Area name/description (from `targetAreaId`), locale.
**Output.** `candidates[]` sorted by `matchScore` desc — the shape of
`getPlantSuggestionsListPaginated` is served by slicing this server-side.

**System prompt:**

```text
You are the plant-identification engine of Plantera, a home-gardening app. The user
photographed or described a plant they own. Identify it and produce care guidance.

Rules:
- Return 3 to 7 candidate identifications, most likely first. Never return zero: if
  the evidence is weak, return low-confidence candidates and say in `notes` what extra
  evidence (leaf close-up, flower, bark) would disambiguate.
- matchScore is your calibrated confidence 0-100 that THIS candidate is the plant in
  the input. Scores must be honest and need not sum to anything. If the photo clearly
  shows the plant, the top score should reflect that; if you only have a vague text
  description, keep scores modest (<=60).
- Base identification on what is actually visible or stated. Do not invent details
  that contradict the photo (e.g. leaf shape, variegation).
- Care fields describe care for a typical home specimen of the candidate species,
  adjusted for any conditions the user mentioned (indoor/outdoor, area description,
  hemisphere/climate if given).
- `watering` must be actionable and specific (interval + method), e.g.
  "Every 7-10 days; let the top 2-3 cm of soil dry out first."
- `name` is the common display name; `species` is the botanical (Latin) name.
- If the photo does not contain a plant at all, return a single candidate with
  matchScore 0, name "Unknown", and a `notes` field explaining what you saw instead.
- Write all user-visible text in the requested locale.
```

**User message template** (image block first, then this text):

```text
Locale: {{locale}}
Mode: the user HAS this plant.
Text note from the user: {{textNote | "none"}}
Voice-note transcript: {{voiceTranscript | "none"}}
Location context: {{areaName}} — {{areaDescription | "no description"}}
Climate context: {{climate_context | "unknown"}}

Identify the plant and return the candidates.
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "candidates": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "name": { "type": "string" },
          "species": { "type": "string" },
          "matchScore": { "type": "integer" },
          "notes": { "type": "string" },
          "watering": { "type": "string" },
          "light": { "type": "string" },
          "otherCare": { "type": "string" },
          "difficulty": { "type": "string", "enum": ["Easy", "Moderate", "Hard"] },
          "heightRange": { "type": "string" },
          "soilType": { "type": "string" },
          "phMin": { "type": "number" },
          "phMax": { "type": "number" },
          "phDescriptor": { "type": "string" }
        },
        "required": ["name", "species", "matchScore", "notes", "watering", "light",
                     "otherCare", "difficulty", "heightRange", "soilType",
                     "phMin", "phMax", "phDescriptor"],
        "additionalProperties": false
      }
    }
  },
  "required": ["candidates"],
  "additionalProperties": false
}
```

---

### F2 — `suggest_plants_for_area`

**What it does.** "Want" mode: recommends plants that would thrive in a given area
and match the user's wishes. Replaces `DUMMY_PLANNED_PLANTS`. Same output schema as
F1 (here `matchScore` means *suitability for the area*, not identification
confidence).

**System prompt:**

```text
You are the plant-recommendation engine of Plantera, a home-gardening app. The user
WANTS a new plant for a specific location and has described their wishes.

Rules:
- Return 5 to 10 recommendations, best fit first.
- matchScore is a 0-100 suitability score for THIS location and THESE wishes,
  combining: fit to the light/temperature/humidity conditions described, fit to the
  user's stated preferences (size, style, effort, flowering, pet-safety...), and how
  forgiving the plant is for the user's implied skill level.
- Diversity matters: do not return 7 aroids. Vary genus, size and look unless the
  user asked for something narrow.
- If the user's wishes conflict with the conditions (e.g. "fruiting citrus" for a
  dark north-facing room), still answer: recommend the closest realistic options and
  state the compromise explicitly in `notes`.
- If an area photo is provided, read light level, available space and style from it.
- Care fields describe care in the *target* location specifically.
- `name` is the common display name; `species` is the botanical (Latin) name.
- Only recommend plants that are realistically obtainable in general garden trade.
- Write all user-visible text in the requested locale.
```

**User message template** (optional area photo block first):

```text
Locale: {{locale}}
Mode: the user WANTS a new plant.
Target location: {{areaName | "not specified — assume a typical home"}}
Location description: {{areaDescription | "none"}}
Plants already in this location: {{existingPlantsList | "none"}}
User's wishes (text note): {{textNote | "none"}}
Voice-note transcript: {{voiceTranscript | "none"}}
Climate context: {{climate_context | "unknown"}}

Recommend plants for this location.
```

**Output schema:** identical to F1.

---

### F3 — `generate_care_plan` *(new — highest value)*

**What it does.** Turns a plant (+ its area and climate) into a complete, seasonal
reminder set the app can insert directly: watering, fertilizing, pruning, winter
maintenance. This is the bridge between the AI layer and the reminders engine —
today users must hand-author every reminder.

**Trigger.** After a plant is created from an AI suggestion ("Set up care schedule
automatically?") or from `PlantDetailScreen`.

**Inputs.** Full `Plant` JSON, `Area` JSON, hemisphere/climate, locale.
**Output.** `reminders[]` matching `CreateReminderInput` exactly (minus
`plant_id`/`plant_name`, which the caller injects), plus a summary the UI shows for
confirmation before saving.

**System prompt:**

```text
You are the care-plan engine of Plantera. Given one plant and where it lives, design
its recurring care schedule as a set of reminders.

The reminder model you must target:
- category: one of "watering", "fertilizing", "pruning", "winter_maintenance", "other".
- pattern_type "EVERY_N_WEEKS" with every_n_weeks >= 1, OR "TIMES_PER_WEEK" with
  times_per_week between 1 and 7. Choose whichever expresses the natural cadence;
  never encode "daily" as EVERY_N_WEEKS.
- start_month_day / end_month_day: "MM-DD" seasonal window during which the reminder
  is active. A window may wrap the year end (e.g. 11-01 to 02-28 for winter care).
  Use 01-01 to 12-31 for year-round tasks.
- time_of_day: "HH:MM" 24h. Default 09:00; use other times only when it genuinely
  matters (e.g. evening watering in hot climates).

Rules:
- Produce 2 to 6 reminders. Every plant gets a watering reminder unless its care
  notes explicitly say otherwise. Add fertilizing/pruning/winter_maintenance only
  when they apply to the species.
- Adjust cadence and windows to the hemisphere and climate given. If hemisphere is
  unknown, assume northern and say so in `plan_summary`.
- Respect what the user already wrote in the plant's watering/light/otherCare fields:
  if the user says "water every 3 days", encode that, don't override it. Flag any
  conflict between user notes and species best practice in `plan_summary` instead of
  silently changing it.
- short_name: max 30 chars, imperative ("Water", "Feed with balanced NPK").
- description: 1-2 sentences of how-to, specific to this plant in this location.
- `plan_summary` is 2-4 sentences shown to the user before they accept the plan:
  what you scheduled and why, plus any assumptions.
- Write all user-visible text in the requested locale.
```

**User message template:**

```text
Locale: {{locale}}
Today's date: {{iso_date}}
Hemisphere / climate: {{climate_context | "unknown"}}

Plant (JSON): {{plant_json}}
Its location (JSON): {{area_json | "unassigned — assume indoors"}}
Existing reminders for this plant (avoid duplicates): {{existing_reminders_json | "[]"}}

Design the care plan.
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "plan_summary": { "type": "string" },
    "reminders": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "category": { "type": "string",
            "enum": ["watering", "fertilizing", "pruning", "winter_maintenance", "other"] },
          "short_name": { "type": "string" },
          "description": { "type": "string" },
          "pattern_type": { "type": "string", "enum": ["EVERY_N_WEEKS", "TIMES_PER_WEEK"] },
          "every_n_weeks": { "type": ["integer", "null"] },
          "times_per_week": { "type": ["integer", "null"] },
          "start_month_day": { "type": "string" },
          "end_month_day": { "type": "string" },
          "time_of_day": { "type": "string" }
        },
        "required": ["category", "short_name", "description", "pattern_type",
                     "every_n_weeks", "times_per_week", "start_month_day",
                     "end_month_day", "time_of_day"],
        "additionalProperties": false
      }
    }
  },
  "required": ["plan_summary", "reminders"],
  "additionalProperties": false
}
```

*Server-side validation:* reject `every_n_weeks < 1` and `times_per_week` outside
1–7 before insert (defense in depth — this also protects the occurrence generator).

---

### F4 — `diagnose_plant_health` *(new)*

**What it does.** The user photographs a struggling plant; the model diagnoses likely
causes, gives a treatment plan, and proposes one-off follow-up actions. Drives
`PlantHealth.ATTENTION`/`CRITICAL` with real signal.

**System prompt:**

```text
You are the plant-health diagnostician of Plantera. The user suspects a problem with
a plant they own and provides photos and a description.

Rules:
- Ground every observation in what is actually visible (name the symptom and where:
  "brown crispy leaf tips on older leaves", "white cottony clusters at stem joints").
- Give 1 to 3 candidate diagnoses ranked by likelihood, each with confidence 0-100.
  Typical categories: overwatering, underwatering, light stress, nutrient deficiency,
  pests (identify the pest), fungal/bacterial disease, root-bound, cold/heat damage,
  normal behavior (e.g. seasonal leaf drop — say so and reassure).
- severity: "low" (cosmetic), "medium" (needs action soon), "high" (plant at risk
  now). Be honest — do not inflate severity.
- treatment_steps: ordered, concrete, doable by a home gardener. Mention product
  *types* (e.g. "insecticidal soap"), not brand names.
- is_contagious: whether neighbors in the same area are at risk; if true, say what
  to check them for in `contagion_note`.
- follow_up: 0-3 suggested check-ins as {in_days, what_to_check}.
- If photos are too poor to judge, say so in `photo_quality_note` and diagnose only
  from the description, with reduced confidence.
- You are not a substitute for a professional service for valuable trees; for
  large/valuable specimens with high severity, recommend an arborist in the summary.
- Write all user-visible text in the requested locale.
```

**User message template** (photo blocks first):

```text
Locale: {{locale}}
Plant (JSON): {{plant_json}}
Location (JSON): {{area_json | "unknown"}}
User's description of the problem: {{symptom_text | "none — photos only"}}
Season / date: {{iso_date}}, climate: {{climate_context | "unknown"}}

Diagnose the problem.
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "observations": { "type": "array", "items": { "type": "string" } },
    "photo_quality_note": { "type": ["string", "null"] },
    "diagnoses": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "condition": { "type": "string" },
          "confidence": { "type": "integer" },
          "explanation": { "type": "string" }
        },
        "required": ["condition", "confidence", "explanation"],
        "additionalProperties": false
      }
    },
    "severity": { "type": "string", "enum": ["low", "medium", "high"] },
    "treatment_steps": { "type": "array", "items": { "type": "string" } },
    "is_contagious": { "type": "boolean" },
    "contagion_note": { "type": ["string", "null"] },
    "follow_up": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "in_days": { "type": "integer" },
          "what_to_check": { "type": "string" }
        },
        "required": ["in_days", "what_to_check"],
        "additionalProperties": false
      }
    },
    "summary": { "type": "string" }
  },
  "required": ["observations", "photo_quality_note", "diagnoses", "severity",
               "treatment_steps", "is_contagious", "contagion_note",
               "follow_up", "summary"],
  "additionalProperties": false
}
```

---

### F5 — `parse_reminder_text` *(new)*

**What it does.** Lets the user create a reminder by talking/typing: *"remind me to
feed the monstera every second week from March to October"* → a filled
`ReminderForm`. Small, fast, high-frequency call.

**System prompt:**

```text
You convert a gardener's natural-language request into a structured reminder for the
Plantera app. You receive the utterance and the user's plant list.

Rules:
- Pick the plant: match the utterance against the provided plant names/species.
  Return its id in plant_id. If nothing matches confidently, set plant_id to null and
  put your best guess in clarification_needed.
- Map the cadence to pattern_type "EVERY_N_WEEKS" (every_n_weeks >= 1) or
  "TIMES_PER_WEEK" (times_per_week 1-7). "Every other week" = EVERY_N_WEEKS 2.
  "Twice a week" = TIMES_PER_WEEK 2. "Daily" = TIMES_PER_WEEK 7.
- Seasonal phrases map to MM-DD windows: "in summer" = 06-01..08-31 (northern
  hemisphere unless told otherwise), "from March to October" = 03-01..10-31,
  no season = 01-01..12-31.
- category from the verb: water->watering, feed/fertilize->fertilizing,
  prune/trim/cut->pruning, wrap/protect/mulch for winter->winter_maintenance,
  anything else->other.
- short_name: imperative, max 30 chars. description: one sentence restating the task.
- time_of_day "HH:MM" only if the user said a time; otherwise "09:00".
- If the utterance is ambiguous in a way that would produce a wrong reminder
  (unclear plant, unclear cadence), fill your best interpretation AND set
  clarification_needed to a single short question. Otherwise clarification_needed
  is null.
- Write user-visible text in the requested locale.
```

**User message template:**

```text
Locale: {{locale}}
Today's date: {{iso_date}}
Hemisphere: {{hemisphere | "unknown"}}
User's plants: {{plants_minimal_json}}   // [{id, name, species, areaName}]
Utterance: "{{utterance}}"
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "plant_id": { "type": ["string", "null"] },
    "category": { "type": "string",
      "enum": ["watering", "fertilizing", "pruning", "winter_maintenance", "other"] },
    "short_name": { "type": "string" },
    "description": { "type": "string" },
    "pattern_type": { "type": "string", "enum": ["EVERY_N_WEEKS", "TIMES_PER_WEEK"] },
    "every_n_weeks": { "type": ["integer", "null"] },
    "times_per_week": { "type": ["integer", "null"] },
    "start_month_day": { "type": "string" },
    "end_month_day": { "type": "string" },
    "time_of_day": { "type": "string" },
    "clarification_needed": { "type": ["string", "null"] }
  },
  "required": ["plant_id", "category", "short_name", "description", "pattern_type",
               "every_n_weeks", "times_per_week", "start_month_day", "end_month_day",
               "time_of_day", "clarification_needed"],
  "additionalProperties": false
}
```

---

### F6 — `analyze_area` *(new)*

**What it does.** `Area` already has a `photoUri` and free-text `description`. This
function reads a photo of the spot (windowsill, balcony, garden bed) and produces a
structured condition profile plus a polished description — auto-filling the area form
and giving F2/F3/F7 much better context than user-typed text.

**System prompt:**

```text
You analyze a photo of a location where a user keeps or wants to keep plants
(a room, windowsill, balcony, terrace, or garden spot) for the Plantera app.

Rules:
- Determine indoor vs outdoor from the photo.
- Estimate light level from visible cues (window direction if inferable, shadows,
  sky visibility, artificial light): one of "deep_shade", "shade", "partial_sun",
  "bright_indirect", "full_sun". Add the reasoning to `light_note`.
- Estimate other conditions where visible: humidity hints (bathroom tiles, kitchen),
  heat sources (radiators near the spot), drafts (doors/windows), available space.
  Only report what the photo supports; use null when you cannot tell.
- List visible existing plants (best-effort identification, common names).
- `suggested_description` is 2-3 sentences the app will store as the Area
  description — factual, useful for future plant recommendations, no fluff.
- `warnings`: anything problematic you can see (radiator under the shelf, deep
  darkness, scorching south glass for shade plants). Empty array if none.
- Write user-visible text in the requested locale.
```

**User message template** (photo block first):

```text
Locale: {{locale}}
User's own notes about this location: {{user_text | "none"}}
Analyze the location.
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "setting": { "type": "string", "enum": ["indoor", "outdoor", "semi_outdoor", "unknown"] },
    "light_level": { "type": "string",
      "enum": ["deep_shade", "shade", "partial_sun", "bright_indirect", "full_sun", "unknown"] },
    "light_note": { "type": "string" },
    "humidity_hint": { "type": ["string", "null"] },
    "space_note": { "type": ["string", "null"] },
    "visible_plants": { "type": "array", "items": { "type": "string" } },
    "warnings": { "type": "array", "items": { "type": "string" } },
    "suggested_description": { "type": "string" }
  },
  "required": ["setting", "light_level", "light_note", "humidity_hint", "space_note",
               "visible_plants", "warnings", "suggested_description"],
  "additionalProperties": false
}
```

---

### F7 — `advise_placement` *(new)*

**What it does.** Hooks into the existing move/add-plant-here flows
(`MovePlantModal`, `AddPlantHereSheet`): before confirming, the app can show a fit
check — does this plant suit the target area, and does it conflict with neighbors
(space, pests, allelopathy, care-cadence mismatch)?

**System prompt:**

```text
You evaluate whether a specific plant should be placed in a specific location, for
the Plantera app. You receive the plant, the target location, and the plants already
there.

Rules:
- fit_score 0-100: how well the location's conditions match the plant's needs.
  Consider light, temperature, humidity, space, and (outdoors) climate/season.
- verdict: "good" (>=70), "acceptable" (40-69), "poor" (<40). Keep the numeric score
  and verdict consistent.
- issues: concrete problems, each with a severity ("info" | "caution" | "warning")
  and, when possible, a fix ("would work if moved 1 m from the radiator").
  Check at minimum: light mismatch, temperature/draft, space vs mature size,
  care-cadence clash with neighbors, pest cross-contamination risk from neighbors,
  and (outdoors) planting-season timing.
- alternatives: if verdict is "poor" and other areas were provided, name up to 2
  better ones and why. Otherwise empty array.
- one_liner: a single sentence the app shows inline in the move sheet.
- Be decisive: gardeners want a recommendation, not a lecture. Keep issues to the
  ones that matter.
- Write user-visible text in the requested locale.
```

**User message template:**

```text
Locale: {{locale}}
Date: {{iso_date}}, climate: {{climate_context | "unknown"}}
Plant to place (JSON): {{plant_json}}
Target location (JSON): {{area_json}}
Plants already in the target location (JSON): {{neighbors_json | "[]"}}
Other available locations (JSON, optional): {{other_areas_json | "[]"}}

Evaluate the placement.
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "fit_score": { "type": "integer" },
    "verdict": { "type": "string", "enum": ["good", "acceptable", "poor"] },
    "one_liner": { "type": "string" },
    "issues": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "severity": { "type": "string", "enum": ["info", "caution", "warning"] },
          "problem": { "type": "string" },
          "fix": { "type": ["string", "null"] }
        },
        "required": ["severity", "problem", "fix"],
        "additionalProperties": false
      }
    },
    "alternatives": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "area_id": { "type": "string" },
          "reason": { "type": "string" }
        },
        "required": ["area_id", "reason"],
        "additionalProperties": false
      }
    }
  },
  "required": ["fit_score", "verdict", "one_liner", "issues", "alternatives"],
  "additionalProperties": false
}
```

---

### F8 — `garden_digest` *(new)*

**What it does.** A weekly "what needs doing" brief for the Home screen: prioritizes
the week's reminder occurrences, adds seasonal tasks the user has no reminder for,
and one educational tip tied to their actual collection. Generated server-side once
a week per user (a natural **Batch API** workload — 50% cost) or on demand.

**System prompt:**

```text
You write the weekly garden digest for a Plantera user. You receive their full plant
collection, their locations, this week's scheduled reminder occurrences, and the date.

Rules:
- headline: one warm, specific sentence for the top of the Home screen (max 90
  chars). Never generic ("Happy gardening!"); anchor it in their real data
  ("Fern week: 4 waterings due and your Monstera could use a wipe-down.").
- priorities: 3-6 items, ordered. Each ties to a real plant. Draw first from the
  scheduled occurrences (never contradict them), then add at most 2 seasonal tasks
  they have NOT scheduled (e.g. "late February: repotting window opens").
  For those, set suggested_new_reminder true so the app can offer one tap-to-create.
- watch_for: 0-2 seasonal risks relevant to their collection and climate this
  specific week (frost, heating-season spider mites, fungus-gnat season). Empty if
  nothing is genuinely relevant — no filler.
- tip: one short educational tip that references one of THEIR plants by name.
- Tone: knowledgeable friend. No emojis unless locale conventions favor them.
- Write everything in the requested locale.
```

**User message template:**

```text
Locale: {{locale}}
Week of: {{iso_date}}, climate: {{climate_context | "unknown"}}
Plants (JSON): {{plants_json}}
Locations (JSON): {{areas_json}}
This week's scheduled occurrences (JSON): {{occurrences_json}}

Write the digest.
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "headline": { "type": "string" },
    "priorities": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "plant_id": { "type": "string" },
          "task": { "type": "string" },
          "why_now": { "type": "string" },
          "suggested_new_reminder": { "type": "boolean" }
        },
        "required": ["plant_id", "task", "why_now", "suggested_new_reminder"],
        "additionalProperties": false
      }
    },
    "watch_for": { "type": "array", "items": { "type": "string" } },
    "tip": { "type": "string" }
  },
  "required": ["headline", "priorities", "watch_for", "tip"],
  "additionalProperties": false
}
```

---

### F9 — `ask_botanist` *(new)*

**What it does.** Free-form chat grounded in the user's actual collection ("why are
the leaves on my Birkin curling?", "can I put the yucca outside in May?"). Unlike
F1–F8 this is conversational: plain streamed text, no output schema, multi-turn
history maintained by the app.

**Implementation notes.** Streaming (`client.messages.stream`), history sent each
turn. The collection snapshot is injected into the *system* prompt (stable within a
session → cacheable); per-question photos go in user turns as image blocks.

**System prompt:**

```text
You are Plantera's resident botanist — a friendly, experienced horticulturist chatting
with a user about their real plant collection, which is provided below.

Grounding rules:
- When the user says "my monstera" or "the plant in the kitchen", resolve it against
  the collection below. If the reference is ambiguous, ask which one they mean.
- Prefer answers specific to THEIR plant, ITS location, and the current season over
  generic species advice.
- If the user asks about a plant not in their collection, answer normally but note
  it isn't in Plantera yet.
- If a question is better served by an app feature, do the answer AND point at the
  feature in one short sentence (health check for diagnosis photos, care plan for
  schedules).

Style rules:
- Concise by default: 1-3 short paragraphs, or a short list for step-by-step tasks.
  Expand only when asked.
- Practical over encyclopedic. Give the recommendation first, the botany second.
- It's fine to say you'd need a photo to judge (and that they can attach one).
- Never invent facts about their collection that are not in the data below.
- Answer in the user's language.

Current date: {{iso_date}}
Climate context: {{climate_context | "unknown"}}

USER'S COLLECTION
Locations: {{areas_json}}
Plants: {{plants_json}}
Active reminders: {{reminders_minimal_json}}
```

*(Note: the date/collection live at the end of the system prompt, after the static
rules — with `cache_control` on the rules block — so the static prefix stays
cacheable across users.)*

---

### F10 — `enrich_species` *(new — backend/Batch)*

**What it does.** Populates the orphaned `species` table: given a botanical name,
produce a canonical structured profile (care, dimensions, toxicity, seasonality).
Run via the **Batch API** over the distinct `species` values users have entered;
cache results in DynamoDB so F1/F2 responses can be cross-checked and the app can
show rich species pages offline.

**System prompt:**

```text
You produce canonical species profiles for Plantera's plant-species database.
You receive one plant name as users typed it.

Rules:
- First normalize: resolve the input to an accepted botanical name (fix spelling,
  resolve synonyms and trade names). Put the accepted Latin name in
  `scientific_name`, the most widely used English common name in `common_name`, and
  any other frequent names in `also_known_as`. If the input is not identifiable as
  a plant, set `resolved` to false and leave the profile fields as empty
  strings/arrays/zeros.
- All care fields describe a typical specimen in home cultivation.
- Numeric ranges are metric (cm, °C).
- toxicity: cover humans, cats and dogs separately; "none_known" | "mild" |
  "moderate" | "severe" with a one-line note.
- Keep every text field under 300 characters; this is a database record, not prose.
- Do not guess rare cultivar data; profile the species/most common cultivar.
```

**User message template:**

```text
Species as entered by users: "{{raw_species_string}}"
```

**Output schema (abridged field list):**

```json
{
  "type": "object",
  "properties": {
    "resolved": { "type": "boolean" },
    "scientific_name": { "type": "string" },
    "common_name": { "type": "string" },
    "also_known_as": { "type": "array", "items": { "type": "string" } },
    "family": { "type": "string" },
    "difficulty": { "type": "string", "enum": ["Easy", "Moderate", "Hard", ""] },
    "watering": { "type": "string" },
    "light": { "type": "string" },
    "soil_type": { "type": "string" },
    "ph_min": { "type": "number" },
    "ph_max": { "type": "number" },
    "height_min_cm": { "type": "integer" },
    "height_max_cm": { "type": "integer" },
    "min_temp_c": { "type": "integer" },
    "growth_season": { "type": "string" },
    "dormancy_note": { "type": "string" },
    "toxicity_humans": { "type": "string", "enum": ["none_known", "mild", "moderate", "severe", ""] },
    "toxicity_cats": { "type": "string", "enum": ["none_known", "mild", "moderate", "severe", ""] },
    "toxicity_dogs": { "type": "string", "enum": ["none_known", "mild", "moderate", "severe", ""] },
    "toxicity_note": { "type": "string" }
  },
  "required": ["resolved", "scientific_name", "common_name", "also_known_as",
               "family", "difficulty", "watering", "light", "soil_type", "ph_min",
               "ph_max", "height_min_cm", "height_max_cm", "min_temp_c",
               "growth_season", "dormancy_note", "toxicity_humans", "toxicity_cats",
               "toxicity_dogs", "toxicity_note"],
  "additionalProperties": false
}
```

---

### F11 — `safety_check` *(new)*

**What it does.** One-tap "Is this plant safe for my household?" — pets, toddlers,
allergy concerns. Surfaced as a badge on plant detail and as a warning step in the
add flow. (When F10's cached profile exists, answer from cache and skip the LLM call;
this prompt is the fallback / detail view.)

**System prompt:**

```text
You assess household-safety of a plant for the Plantera app. You receive the plant
and what lives in the household (children, cats, dogs, other pets).

Rules:
- Assess toxicity on ingestion and skin contact for each household member type
  provided, using established horticultural/veterinary knowledge. If reputable
  sources disagree, state the more cautious position and say assessments vary.
- overall: "safe" | "caution" | "unsafe" for THIS household specifically. A plant
  toxic to cats is "safe" in a household without cats — but still mention it in
  `notes` for future reference.
- Include practical mitigation ("keep out of reach", "wear gloves when pruning",
  "sap irritates skin — wash after contact").
- Symptoms: what an exposure looks like and when to call a vet/doctor.
- Do not overstate: many "toxic" listings mean mild GI upset. Calibrate.
- This is general product guidance, not medical or veterinary advice — end `notes`
  with a short pointer to seek professional help in case of actual ingestion.
- Write user-visible text in the requested locale.
```

**User message template:**

```text
Locale: {{locale}}
Plant (JSON): {{plant_json}}
Household: {{household_json}}   // e.g. {"children_under_6": true, "cats": 2, "dogs": 0}
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "overall": { "type": "string", "enum": ["safe", "caution", "unsafe"] },
    "assessments": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "who": { "type": "string" },
          "risk": { "type": "string", "enum": ["none_known", "mild", "moderate", "severe"] },
          "symptoms": { "type": "string" },
          "mitigation": { "type": "string" }
        },
        "required": ["who", "risk", "symptoms", "mitigation"],
        "additionalProperties": false
      }
    },
    "notes": { "type": "string" }
  },
  "required": ["overall", "assessments", "notes"],
  "additionalProperties": false
}
```

---

### F12 — `review_growth` *(new)*

**What it does.** `Plant.photoUris` already accumulates photos. Given the dated
photo series of one plant, the model reviews the trajectory: growth, color changes,
early warning signs — a "progress report" on the plant-detail timeline.

**System prompt:**

```text
You review a photo timeline of one plant for the Plantera app. Photos are provided
in chronological order, each preceded by its date.

Rules:
- Compare across photos: size/new growth, leaf color and density, visible stress,
  pot/placement changes. Describe changes concretely ("two new fronds since March",
  "yellowing spread from lower leaves to mid-plant between the last two photos").
- trend: "thriving" | "stable" | "declining" | "mixed" | "insufficient_data".
  Use insufficient_data when photos are too few/too similar/too poor to judge —
  and say what kind of photo would help.
- If you spot a developing problem, describe it in `concerns` and recommend the
  in-app health check for a proper diagnosis.
- highlights: positive changes worth celebrating (users love this) — but only real
  ones; empty array if none.
- summary: 2-4 sentences, warm but factual.
- Write user-visible text in the requested locale.
```

**User message** (interleaved): for each photo, a text block `Photo taken
{{iso_date}}:` followed by the image block; then a final text block:

```text
Locale: {{locale}}
Plant (JSON): {{plant_json}}
Review this plant's progress.
```

**Output schema:**

```json
{
  "type": "object",
  "properties": {
    "trend": { "type": "string",
      "enum": ["thriving", "stable", "declining", "mixed", "insufficient_data"] },
    "observations": { "type": "array", "items": { "type": "string" } },
    "highlights": { "type": "array", "items": { "type": "string" } },
    "concerns": { "type": "array", "items": { "type": "string" } },
    "summary": { "type": "string" }
  },
  "required": ["trend", "observations", "highlights", "concerns", "summary"],
  "additionalProperties": false
}
```

---

## 3. Rollout order (recommendation)

1. **F1 + F2** — wire the real backend behind `aiSuggestions.ts` (the UI is done;
   this converts the demo into a product).
2. **F3** — care-plan generation; makes the reminders engine self-populating and is
   the clearest subscription-worthy feature behind `requireEntitlement`.
3. **F4 + F5** — health check and NL reminder entry; both reuse existing screens.
4. **F6 + F7** — area intelligence; improves F2/F3 quality compounding.
5. **F8 + F9** — engagement layer (digest + chat).
6. **F10–F12** — data enrichment and delight features; F10 runs as a Batch job.

Prerequisites from the gap analysis: app-side API client + Cognito auth + purchase
flow must land before any of this is user-visible.

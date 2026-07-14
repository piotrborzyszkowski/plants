# Plantera AI Backend — Handoff Spec

**Audience:** the backend engineer/agent building the AI API in the separate BE repo.
**Purpose:** a single self-contained spec. Everything needed to implement the AI
endpoints is here — domain models, HTTP contract, prompts, JSON schemas, model/SDK
config, security rules, and infra. No access to the mobile-app repo is required.

A working reference implementation of the first three functions (F1–F3) already
exists in the app-repo prototype (`plants/src/llm/` + `plants/src/routes/ai.ts`);
this document is the canonical version — port it, don't guess.

---

## 1. Context

Plantera is a home-gardening mobile app. Users track **Plants** placed in **Areas**
(locations) and get **Reminders** (recurring care tasks). The AI layer turns photos,
voice notes, and free text into structured data that drops directly into these
models. The mobile app calls these endpoints through a thin service layer; responses
must match the domain models in §3 field-for-field so the client persists them with
no translation.

**Scope of this handoff:** F1–F3 are fully specified with HTTP contracts and are the
build-first set. F4–F12 are specified with prompts + schemas for subsequent work.

---

## 2. Global conventions & configuration

- **Model:** `claude-opus-4-8` for every function. Never downgrade without product sign-off.
- **Thinking:** adaptive — `thinking: { type: "adaptive" }`.
- **Structured output:** every function that feeds the data model uses
  `output_config: { format: { type: "json_schema", schema } }`. All schemas below use
  `additionalProperties: false` and complete `required` lists (valid for strict mode).
- **max_tokens:** 16000 for the extraction-style functions (non-streaming). Stream F8
  and F9 with `max_tokens: 64000`.
- **Prompt caching:** system prompts are static by design (no timestamps/user IDs).
  Put `cache_control: { type: "ephemeral" }` on the system block. Volatile data
  (plant JSON, photos, dates) goes only in the user message.
- **Refusals:** always check `response.stop_reason === "refusal"` **before** reading
  content, and map it to a client-visible error (HTTP 422). Do not read
  `response.content[0]` unconditionally.
- **Vision:** photo functions send the image as a base64 `image` content block placed
  **before** the text block.
- **Voice notes:** the Claude API does not accept audio. Transcribe on the device or
  via a transcription service and pass the transcript as text. All prompts take
  transcripts, never audio.
- **Auth:** every AI endpoint sits behind the existing auth + entitlement chain
  (Cognito JWT → active-subscription check). AI is the most expensive feature and the
  primary justification for the entitlement gate. Return 401 for missing/invalid JWT,
  403 for no active subscription (handled by shared middleware, not per-route).
- **Locale:** every prompt takes a `locale` (default `"en"`); all user-visible text in
  the response must be written in that locale.
- **SDK:** official Anthropic SDK for your language (`@anthropic-ai/sdk` in the
  reference). API key from env `ANTHROPIC_API_KEY` (see §7 infra).

### Reference SDK call pattern (TypeScript)

```typescript
import Anthropic from "@anthropic-ai/sdk";

const anthropic = new Anthropic(); // ANTHROPIC_API_KEY from env

async function structuredCall<T>(
  system: string,
  schema: Record<string, unknown>,
  content: Anthropic.ContentBlockParam[],
): Promise<T> {
  const response = await anthropic.messages.create({
    model: "claude-opus-4-8",
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    output_config: { format: { type: "json_schema", schema } },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") {
    throw new AIRefusalError(); // -> HTTP 422 at the route layer
  }
  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock) throw new Error("AI response contained no text block");
  return JSON.parse(textBlock.text) as T;
}

// image block helper (place BEFORE the text block in `content`)
function imageBlock(dataB64: string, mediaType: string): Anthropic.ContentBlockParam {
  return { type: "image", source: { type: "base64", media_type: mediaType, data: dataB64 } };
}
```

### Error mapping (all endpoints)

| Condition | HTTP | Body |
|---|---|---|
| Missing/invalid JWT | 401 | `{ "error": "Unauthorized" }` (middleware) |
| No active subscription | 403 | `{ "error": "Active subscription required" }` (middleware) |
| Bad request body / validation | 400 | `{ "error": "<what's wrong>" }` |
| Model refusal (`stop_reason: "refusal"`) | 422 | `{ "error": "The AI could not process this request" }` |
| Upstream/model/network failure | 502 | `{ "error": "AI service unavailable" }` |

### Request limits

- Photos are sent as base64 in the JSON body. Cap `photoBase64` length at **10 MB**
  (reject 400 above that) and set the JSON body limit to **15 MB**.
- Whitelist `mediaType`: `image/jpeg`, `image/png`, `image/webp`, `image/gif`.

---

## 3. Domain models (responses must match these)

These are the app's TypeScript types. The AI responses are converted to / validated
against these on the client, so keep field names and enum values exact.

```typescript
// A plant suggestion (F1/F2 return an array of these under `candidates`)
interface PlantAISuggestion {
  name: string;               // common display name
  species: string;            // botanical (Latin) name
  matchScore: number;         // 0-100 integer; >=80 "Perfect", >=50 "Good", else "OK"
  notes: string;
  watering: string;           // actionable: interval + method
  light: string;
  otherCare: string;
  difficulty: "Easy" | "Moderate" | "Hard";
  heightRange: string;        // e.g. "30–60 cm"
  soilType: string;
  phMin: number;
  phMax: number;
  phDescriptor: string;       // e.g. "slightly acidic"
}

// Reminder categories & recurrence (F3/F5 target these)
type ReminderCategory =
  | "pruning" | "fertilizing" | "watering" | "winter_maintenance" | "other";
type ReminderPatternType = "EVERY_N_WEEKS" | "TIMES_PER_WEEK";

// F3 care-plan reminders map onto CreateReminderInput (client injects plant_id/plant_name)
interface CarePlanReminder {
  category: ReminderCategory;
  short_name: string;         // imperative, <= 30 chars
  description: string;
  pattern_type: ReminderPatternType;
  every_n_weeks: number | null;   // set when EVERY_N_WEEKS, >= 1
  times_per_week: number | null;  // set when TIMES_PER_WEEK, 1-7
  start_month_day: string;    // "MM-DD"
  end_month_day: string;      // "MM-DD" (may wrap year-end)
  time_of_day: string;        // "HH:MM" 24h, default "09:00"
}
```

> **CRITICAL cadence rule (data-integrity, not cosmetic).** The client generates
> reminder occurrences by advancing a date cursor by the interval. `every_n_weeks = 0`
> or `times_per_week > 7` produces a **0-day step → infinite loop that freezes the
> app**. The schema allows integers; the *server must clamp* after parsing:
> `every_n_weeks = max(1, floor(n))`, `times_per_week = min(7, max(1, floor(n)))`, and
> null out the field not used by the chosen `pattern_type`. Do this for F3 and F5.

---

## 4. F1 — `identify_plant`  →  `POST /v2/ai/identify`

Identify a plant the user **has** from a photo and/or description; return ranked
candidates in `PlantAISuggestion` shape.

**Request body:**
```jsonc
{
  "photoBase64": "<base64>",      // optional (no data: prefix, raw base64)
  "mediaType": "image/jpeg",      // required iff photoBase64 present; whitelist above
  "textNote": "string",           // optional
  "voiceTranscript": "string",    // optional
  "areaName": "string",           // optional (resolved from the plant's area)
  "areaDescription": "string",    // optional
  "climateContext": "string",     // optional (hemisphere/climate/forecast)
  "locale": "en"                  // optional, default "en"
}
```
**Validation:** require at least one of `photoBase64`, `textNote`, `voiceTranscript`
(else 400). Photo/media validation per §2.

**Response 200:** `{ "candidates": PlantAISuggestion[] }` sorted by `matchScore` desc.
The app may request a page; you can slice server-side if you add pagination later.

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

**User message** (image block first when present, then this text):
```text
Locale: {{locale}}
Mode: the user HAS this plant.
Text note from the user: {{textNote | "none"}}
Voice-note transcript: {{voiceTranscript | "none"}}
Location context: {{areaName | "unknown"}} — {{areaDescription | "no description"}}
Climate context: {{climateContext | "unknown"}}

Identify the plant and return the candidates.
```

**Output schema** (shared by F1 & F2):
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

## 5. F2 — `suggest_plants_for_area`  →  `POST /v2/ai/suggest`

"Want" mode: recommend plants that would thrive in an area and match the user's
wishes. Same output schema as F1; here `matchScore` = **suitability for the area**.

**Request body:**
```jsonc
{
  "photoBase64": "<base64>",      // optional (area photo)
  "mediaType": "image/jpeg",      // required iff photoBase64 present
  "areaName": "string",           // optional
  "areaDescription": "string",    // optional
  "existingPlants": ["string"],   // optional — names already in the area
  "textNote": "string",           // optional — the user's wishes
  "voiceTranscript": "string",    // optional
  "climateContext": "string",     // optional
  "locale": "en"                  // optional
}
```
**Response 200:** `{ "candidates": PlantAISuggestion[] }`, best fit first.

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

**User message** (optional area photo block first):
```text
Locale: {{locale}}
Mode: the user WANTS a new plant.
Target location: {{areaName | "not specified — assume a typical home"}}
Location description: {{areaDescription | "none"}}
Plants already in this location: {{existingPlants joined | "none"}}
User's wishes (text note): {{textNote | "none"}}
Voice-note transcript: {{voiceTranscript | "none"}}
Climate context: {{climateContext | "unknown"}}

Recommend plants for this location.
```

**Output schema:** identical to F1 (§4).

---

## 6. F3 — `generate_care_plan`  →  `POST /v2/ai/care-plan`

Turn a plant (+ its area + climate) into a ready-to-insert reminder schedule.

**Request body:**
```jsonc
{
  "plant": { /* the full plant object (JSON) */ },      // required
  "area": { /* the area object, or null */ },           // optional
  "existingReminders": [ /* reminder objects */ ],      // optional — avoid duplicates
  "climateContext": "string",                           // optional
  "locale": "en"                                        // optional
}
```
**Validation:** `plant` must be a non-null object (else 400).

**Response 200:**
```jsonc
{
  "plan_summary": "string",              // 2-4 sentences, shown before user accepts
  "reminders": CarePlanReminder[]        // 2-6 items, cadences clamped server-side
}
```
**Server post-processing (required):** after parsing, clamp each reminder per the
CRITICAL cadence rule in §3.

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

**User message:**
```text
Locale: {{locale}}
Today's date: {{iso_date}}
Hemisphere / climate: {{climateContext | "unknown"}}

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

---

## 7. Infrastructure & deployment notes

- **API key** lives in a secrets store (SSM Parameter Store in the prototype) and is
  injected as env var `ANTHROPIC_API_KEY` at container start — never in the task
  definition/image. Grant the execution role read access to that one parameter.
  Prototype path convention: `/{app}-{env}/anthropic-api-key`.
- **Egress:** the service must be able to reach `api.anthropic.com` (443). If the task
  runs in a locked-down subnet, allow that host.
- **Timeouts:** identify/suggest/care-plan are non-streaming and typically complete in
  a few seconds, but adaptive thinking can push longer — set the HTTP server + client
  request timeout to at least 60s. If you later add F8/F9, stream them.
- **Cost controls:** these calls are entitlement-gated (already the biggest cost
  lever). Consider per-user rate limits and caching F10 species profiles (below) so
  identify/suggest can reference them instead of re-deriving.

---

## 8. Remaining functions (F4–F12) — specs for later phases

Same conventions as §2 (model, adaptive thinking, structured output, cached static
system prompt, refusal handling, locale). Suggested build order after F1–F3:
F4 + F5, then F6 + F7, then F8 + F9, then F10–F12.

| # | Function | Endpoint (suggested) | Input | Output |
|---|---|---|---|---|
| F4 | diagnose_plant_health | `POST /v2/ai/diagnose` | photos + plant + symptoms | diagnosis + treatment + follow-ups |
| F5 | parse_reminder_text | `POST /v2/ai/parse-reminder` | utterance + plant list | one reminder (clamp cadence!) |
| F6 | analyze_area | `POST /v2/ai/analyze-area` | area photo + notes | structured conditions + description |
| F7 | advise_placement | `POST /v2/ai/placement` | plant + target area + neighbors | fit score + warnings |
| F8 | garden_digest | `POST /v2/ai/digest` | all plants + reminders + date | prioritized tasks + tip (stream) |
| F9 | ask_botanist | `POST /v2/ai/chat` | question + collection + history | grounded streamed answer |
| F10 | enrich_species | batch job | species name | canonical species profile |
| F11 | safety_check | `POST /v2/ai/safety` | species + household | toxicity report |
| F12 | review_growth | `POST /v2/ai/growth` | dated photos of one plant | trend + observations |

### F4 — diagnose_plant_health

System prompt:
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
User message (photos first): locale; plant JSON; area JSON; `symptom_text`; date +
climate; then "Diagnose the problem."

Output schema:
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

### F5 — parse_reminder_text

System prompt:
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
User message: locale; iso_date; hemisphere; `plants_minimal_json` (`[{id,name,species,areaName}]`); `Utterance: "..."`.
**Clamp cadence server-side per §3.**

Output schema:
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

### F6 — analyze_area

System prompt:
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
User message (photo first): locale; `user_text`; "Analyze the location."

Output schema:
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

### F7 — advise_placement

System prompt:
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
User message: locale; date + climate; plant JSON; target area JSON; `neighbors_json`;
`other_areas_json`; "Evaluate the placement."

Output schema:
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

### F8 — garden_digest (stream)

System prompt:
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
User message: locale; week-of date + climate; plants JSON; areas JSON;
`occurrences_json`; "Write the digest." Consider running via the **Batch API** (50%
cost) for the weekly cron.

Output schema:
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

### F9 — ask_botanist (stream, no schema)

Conversational; plain streamed text; multi-turn history sent by the app each turn.
Inject the collection snapshot at the **end** of the system prompt (after the static
rules block that carries `cache_control`) so the static prefix stays cacheable across
users. Per-question photos go in user turns as image blocks.

System prompt:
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
Climate context: {{climateContext | "unknown"}}

USER'S COLLECTION
Locations: {{areas_json}}
Plants: {{plants_json}}
Active reminders: {{reminders_minimal_json}}
```

### F10 — enrich_species (batch job, populates the species DB)

System prompt:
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
User message: `Species as entered by users: "{{raw_species_string}}"`

Output schema:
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

### F11 — safety_check

System prompt:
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
User message: locale; plant JSON; `household_json` (e.g. `{"children_under_6": true, "cats": 2, "dogs": 0}`).

Output schema:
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

### F12 — review_growth

System prompt:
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
User message (interleaved): for each photo, a text block `Photo taken {{iso_date}}:`
then the image block; finally locale + plant JSON + "Review this plant's progress."

Output schema:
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

## 9. Build checklist for the BE agent

- [ ] Add the Anthropic SDK; read `ANTHROPIC_API_KEY` from env/secrets.
- [ ] Implement the shared `structuredCall` helper (model, adaptive thinking, cached
      system block, structured output, refusal → 422).
- [ ] F1 `POST /v2/ai/identify` — behind auth+entitlement; photo/media validation;
      require photo|text|voice.
- [ ] F2 `POST /v2/ai/suggest`.
- [ ] F3 `POST /v2/ai/care-plan` — **clamp cadences after parsing**.
- [ ] Body limit 15 MB; photo base64 cap 10 MB; media-type whitelist.
- [ ] Consistent error envelope `{ "error": "..." }` with the status codes in §2.
- [ ] Then F4–F12 in the suggested order.

# Care profile enums — a handoff to the backend

**Status:** requested, none of it shipped.
**Contract:** AI endpoints v4, as described in `docs/MOBILE_API.md` §5.
**Client types:** `src/api/aiTypes.ts`.

---

## 1. Why this is a contract problem and not a client one

The app made a decision early and holds itself to it: **care is
structured, not prose.** The API answers in enums and numbers, that is
how the client stores it, and every care value on screen is a fixed
control — a chip you can select, an icon, a comparison — rather than a
sentence.

That only works while the API's domain and the client's controls are the
same size. Where the API answers on an open domain, there is no control
that can display it, and the field has exactly two fates:

- **Rendered as raw server text.** `humidity.preferred` is title-cased
  and dropped into the care sheet (`src/services/careSections.ts:196`).
  Whatever the model wrote is what the user reads.
- **Dropped on the floor.** `exposure.windTolerance` and
  `saltTolerance` are declared in the client types and consumed by
  nothing, anywhere. They have been dead since they were added, because
  a `string` cannot drive a chip, a filter, or a warning.

Both are the same bug wearing different clothes. This document asks for
the domains to be closed, in priority order, with the reason each one
is currently costing us something.

Everything here is about **response** shapes. No request shape changes.

---

## 2. The asks

### 2.1 `watering.everyNDays` — close the domain — **P1**

```ts
// src/api/aiTypes.ts:428
/** Integer 1–60, set iff `EVERY_N_DAYS`. */
everyNDays: number | null;
```

The client's interval picker offers ten values:

```
1, 2, 3, 4, 5, 7, 10, 14, 21, 30
```

The API may answer with any of sixty. **Fifty of them have no control.**
A profile that comes back "every 6 days" selects the *pattern* chip with
no *number* chip under it — a half-set field, which is what prompted
this document.

There is a patch in the client already
(`src/components/CareOverridesForm.tsx`, `dayOptions`): an off-list value
is folded into the row so it at least renders selected. It is a patch,
not a fix. The odd value is a one-way door — the moment the user taps
anything else, "every 6 days" is gone from the picker and cannot be
chosen again.

**Ask:** `everyNDays` is drawn from a documented closed set.

```
1, 2, 3, 4, 5, 7, 10, 14, 21, 30, 45, 60
```

Twelve values, the client's ten plus two for genuinely long intervals (a
dormant cactus, an established shrub). We will add chips for 45 and 60
on our side.

**On serialization — a recommendation, not a requirement.** "Enum" here
should mean *the domain is finite and documented*, not necessarily *the
wire format becomes a string*. We would rather it stayed an integer from
that fixed set than became `EVERY_6_DAYS`-style tokens, because the
value is arithmetic downstream, not a label:

```ts
// src/services/wateringSchedule.ts:101
everyNDays: Math.max(1, Math.round(baseDays * watering.winterFactor)),
```

String tokens would put a lookup table between the contract and the
scheduler, in both codebases, and the winter/establishment maths would
still be done in days. If you do prefer tokens, the mapping to days has
to ship *in the contract*, not in a comment — and note the derived
values (§2.3) will not land on tokens, so the table has to be total.

`timesPerWeek` (integer 1–7) is already closed and already fully
covered by the client's chips. **No change wanted there.**

---

### 2.2 `sun.indoor` — one missing band — **P1**

```ts
// src/api/aiTypes.ts:272
indoor: 'bright_indirect' | 'medium_light' | 'low_light' | null;
```

The indoor scale has three levels where the outdoor scale has four, and
the level it is missing is the top one: **sun actually landing on the
plant through glass.** A south-facing windowsill, and what a cactus, a
citrus or a succulent wants indoors.

Today the best the API can say about those is `bright_indirect`, which
does not merely *understate* the answer — it reads as "bright, but keep
direct sun off it", which is the opposite instruction. A user following
it puts their echeveria three feet back from the window.

**Ask:** add `bright_direct` to the indoor scale.

```
bright_direct | bright_indirect | medium_light | low_light
```

This one is **additive and non-breaking**, and the client is already
ahead of it: `LightBand` accepts `bright_direct`, the indoor chip row
offers it, and it is labelled "Direct sun". Until the API emits it, it
reaches a plant only as a user's manual override. Shipping it server-side
is a deploy, not a client release.

While you are in there: `minDirectHours` / `maxDirectHours` should stay
consistent with the new band — a `bright_direct` profile answering
`minDirectHours: 0` is a contradiction the client has no way to resolve.

---

### 2.3 `winterFactor` — enumerate it, and stop overloading zero — **P1**

```ts
// src/api/aiTypes.ts:437
/**
 * Multiplier on the **interval**, not the frequency: 1 unchanged,
 * 2 half as often, **0 = stop watering entirely** while dormant.
 * Treat 0 as *suspend the reminder*, never "every 0 days".
 */
winterFactor: number;
```

Two problems in one field.

**It is an unbounded float.** The client multiplies the base interval by
it and rounds (`wateringSchedule.ts:101`), so `1.37` is legal and
produces an interval no picker offers — the same defect as §2.1, one
step further downstream, and this one lands in a *reminder schedule*.

**Zero is not a multiplier.** `0` means "suspend", a different kind of
answer wearing a number's clothing. Every consumer has to special-case
it, and three of them do
(`wateringSchedule.ts:98`, `careSections.ts:138`, `plantAnalysis.ts:82`).
A missed check is not a caught error — it is a reminder firing every
zero days.

**Ask:** a closed set, with suspension said in words.

```
unchanged | slightly_less | half_as_often | quarter_as_often | suspend
```

Client-side mapping, for reference — interval multipliers of
`1 / 1.5 / 2 / 4`, and `suspend` meaning no winter phase at all. If you
would rather keep a numeric multiplier, then constrain it to
`{1, 1.5, 2, 4}` and **move suspension to its own boolean**
(`suspendInWinter`); either shape removes the overload, which is the part
that matters.

---

### 2.4 `humidity.preferred` — the enum already exists on the request side — **P2**

```ts
// src/api/aiTypes.ts:471
export interface HumiditySpec {
  preferred: string;
  toleratesDryAir: boolean;
  boost: string | null;
}
```

This is the most avoidable one. The contract **already has** the
vocabulary, on the request side:

```ts
// src/api/aiTypes.ts:71
export type HumidityLevel = 'dry' | 'average' | 'humid';
```

We send the user's conditions in that enum. The profile answers about the
same property in free text. The client cannot compare the two — which is
the one thing worth doing with them ("your flat is dry, this plant wants
humid") — so instead it title-cases whatever came back and prints it:

```ts
// src/services/careSections.ts:196
titleCase(profile.humidity.preferred)
```

**Ask:** `preferred: HumidityLevel`. Same three values, same names, one
definition. `boost` stays free text — it is advice ("stand it on a
pebble tray"), and that is genuinely prose.

---

### 2.5 `exposure.windTolerance` / `saltTolerance` — enumerate or delete — **P2**

```ts
// src/api/aiTypes.ts:478
export interface ExposureSpec {
  windTolerance: string;
  saltTolerance: string;
}
```

The client comment says the quiet part: *"The contract specifies these
blocks' shape but not their enum values, so they are typed as strings
rather than guessed at."* They have been strings ever since, and they are
**read by nothing in the app.** Two fields, generated on every profile
call, paid for in tokens and latency, rendered nowhere.

**Ask:** either give them a scale —

```
windTolerance:  sheltered_only | average | exposed | very_exposed
saltTolerance:  none | light | high
```

— or drop them from the response. Both are useful; a coastal or
roof-terrace area is exactly where a wind warning earns its place, and
that is a screen we would build. What we cannot do is build it on a
`string`.

---

### 2.6 The remaining open numerics — **P3**

Lower priority: none of these currently break a control, they just can't
drive one. Listed so the sweep is done once rather than three times.

| Field | Today | Suggested |
|---|---|---|
| `watering.establishmentWeeks` | `number \| null`, free | `2 \| 4 \| 6 \| 8 \| 12 \| null` |
| `container.repotEveryYears` | `number \| null`, free | `1 \| 2 \| 3 \| 5 \| null` |
| `container.minPot.{diameterCm,depthCm}` | free cm | nursery sizes: `9, 12, 15, 19, 23, 27, 30, 35, 40+` |
| `size.yearsToMature` | `number \| null`, free | band it: `fast \| few_years \| decade_plus` |
| `size.plantingSpacingCm` | `number \| null`, free | leave open — it is a real measurement |
| `flowering.colors` | `string[]` | a named colour set — this is a filter we want |
| `edible.parts` | `string[]` | `leaf \| fruit \| root \| seed \| flower \| stem` |

---

## 3. What we are explicitly *not* asking to change

Worth stating, so "enumerate everything" does not become the takeaway.
These are continuous quantities and should stay numbers:

- `sun.minDirectHours` / `maxDirectHours` — the contract's own note says
  to prefer these over the band when matching a real spot, and that is
  right. The band is the label; the hours are the measurement.
- `temperature.{idealMinC, idealMaxC, survivalMinC}` — real temperatures.
- `size.matureHeightCm` / `matureSpreadCm` ranges — real dimensions.
- `certainty.score` / `matchScore.score` — already paired with a
  server-derived band, which is the correct pattern and the one the rest
  of this document is asking for elsewhere.
- `commonProblems`, `soil.amendment`, `checkBeforeWatering`,
  `companionNotes`, `summary`, `humidity.boost` — genuinely prose, and
  the app treats them as such.

The test is not "is it a number" — it is **"is there a control that has
to render this."**

---

## 4. Contract mechanics

**Version.** §2.2 is additive and can ship on v4 whenever it is ready —
the client accepts the new band today. §2.1, §2.3, §2.4 and §2.5 change
the shape or narrow the domain of existing fields, so they want a
`schemaVersion` bump together. Note the AI contract version (v4) and the
client's local storage `SCHEMA_VERSION` (5, `src/models/`) are unrelated
counters; this is the former.

**Unknown values — please state the rule.** The client needs to know
what an enum it does not recognise means, because the two readings lead
to opposite code: a *new* value it should degrade around, or a *bad*
value it should reject. Our preference is that the API guarantees it
never emits outside the documented set for a given `schemaVersion`, so
an unknown value is a contract violation and we can treat it as one.
Whatever the answer, it belongs in `MOBILE_API.md`.

**Please do not enforce these only in the prompt.** These are hard
guarantees the scheduler depends on, so they want validation after the
model responds — the way `constraints` are already applied server-side
(`aiTypes.ts:191`: *"Hard filters are enforced after the model responds,
so they hold even when the prompt is ignored"*). A prompt asking for one
of twelve intervals will mostly get one of twelve intervals, and
"mostly" is what put the half-set chip on screen.

**Snapshots are stale.** `plants/` and `chores/` in this repo are
reference copies that already disagree with the deployed API. Do not
take shapes from them; `docs/MOBILE_API.md` tracks the handoff and wins.

---

## 5. Acceptance

- [ ] `watering.everyNDays` only ever one of the twelve documented values
- [ ] `watering.timesPerWeek` unchanged, still 1–7
- [ ] `sun.indoor` can answer `bright_direct`, and `minDirectHours`
      agrees with it
- [ ] `winterFactor` closed, with suspension no longer expressed as `0`
- [ ] `humidity.preferred` is `HumidityLevel`, same values as the
      request side
- [ ] `exposure.*` either enumerated or removed from the response
- [ ] domains enforced after the model responds, not only in the prompt
- [ ] `MOBILE_API.md` updated: the sets, the `schemaVersion`, and the
      unknown-value rule

# Plants mobile API — connection, auth, and registration

How the Plantera app talks to the Plants API: where to point it, how a
user gets an account, and what the endpoints expect.

This document tracks the backend's **Plantera Mobile — Backend Handoff**.
Where the `plants/` directory in this repo disagrees with it, the handoff
wins: that directory is an out-of-date snapshot of the service (see
[§7](#7-the-plants-and-chores-snapshots)).

The client code is in `src/api/`. Nothing outside that folder should call
`fetch` against the API directly.

---

## 1. Connecting

| Setting | Env var | Default |
| --- | --- | --- |
| Base URL | `EXPO_PUBLIC_API_BASE_URL` | `http://localhost:3002` |
| AI timeout | `EXPO_PUBLIC_API_TIMEOUT_MS` | 90 000 (floored at 60 000) |
| Default timeout | `EXPO_PUBLIC_API_TIMEOUT_DEFAULT_MS` | 15 000 |
| Locale | `EXPO_PUBLIC_API_LOCALE` | `en` |

Public traffic goes CloudFront → nginx → the `plants-api` container.
nginx routes by path prefix and **strips it** before proxying, so the
`/plants` prefix belongs in the base URL and nowhere else:

```
EXPO_PUBLIC_API_BASE_URL=https://api-dev.<domain>/plants   # gateway
EXPO_PUBLIC_API_BASE_URL=http://localhost:3002             # direct, no prefix
```

Confirm the exact host per environment with the backend team — it is
Terraform-configured, not fixed. In dev builds `localhost` is rewritten
at runtime to the machine serving the Expo bundle (`src/api/config.ts`),
so the same value works on a simulator and on a physical phone.

`src/api/httpClient.ts` applies the shared conventions in one place: the
`Authorization` header, the timeout, the `{ "error": "..." }` envelope →
typed `ApiError`, one refresh-and-replay on a 401, and
retry-with-backoff for 502s and network blips.

Two timeouts exist deliberately. AI calls need ≥ 60 s; auth and CRUD
calls do not, and making them wait 90 s to report a stalled connection
is a worse experience than failing fast.

`GET /health` (unauthenticated, outside `/v2`) is exposed as
`getHealth()` for connectivity checks. It does not check DynamoDB or the
AI provider, so a healthy response does not promise data calls will work.

### Body limits

The `/v2/ai` routes accept 15 MB (base64 photos); everything else uses
Express' 100 KB default. Over the limit →
`413 { "error": "Request body too large" }`, surfaced as
`ApiError.isPayloadTooLarge`.

---

## 2. Authentication

Accounts live in an **AWS Cognito user pool** — specifically
`plantera-<environment>`, *not* the `common-users-*` pool intended for
the future shared users service. There is no login endpoint on the API:
the app calls Cognito's public IdP API directly
(`src/api/cognitoClient.ts`), stores the resulting tokens, and sends the
**access token** on every request:

```
Authorization: Bearer <cognito-access-jwt>
```

The server verifies it with `aws-jwt-verify`, requiring
`token_use: "access"` and a matching client id, then treats the token's
`sub` as the record owner. **No request ever carries a user id.**

| Response | Cause |
| --- | --- |
| `401 { "error": "Missing or invalid Authorization header" }` | No header, or not `Bearer`-prefixed |
| `401 { "error": "Invalid or expired token" }` | Signature, expiry, `token_use` or client-id mismatch |

### Pool requirements

The app client **must** be a **public** client (no secret — otherwise
every call needs a `SECRET_HASH`, and a secret in a mobile bundle isn't
secret) with `USER_PASSWORD_AUTH` enabled. Pool settings the client
mirrors:

| Setting | Value |
| --- | --- |
| Sign-in identifier | email, case-insensitive |
| Password policy | ≥ 8 chars, ≥ 1 lowercase, ≥ 1 uppercase, ≥ 1 number; **symbols optional** |
| Access / ID token lifetime | 1 hour |
| Refresh token lifetime | 30 days |
| User-existence errors | suppressed |

`src/api/passwordPolicy.ts` mirrors that policy on-device so a missing
digit is caught before a round-trip. Keep the two in sync.

Because the pool suppresses user-existence errors, sign-in and
forgot-password deliberately do **not** reveal whether an email is
registered — `UserNotFoundException` and `NotAuthorizedException` map to
the same message. Do not add UI that claims "no account with that email".

> **`EXPO_PUBLIC_COGNITO_CLIENT_ID` is required.** Accounts are always
> the real pool. There is no simulated account backend to fall back on:
> without a client id, `cognitoRequest` fails every auth call with
> `401 NotConfigured` and the sign-in screen shows that.

### Token lifecycle

1. Tokens are stored in the platform secure store (Keychain / Keystore)
   via `src/api/tokenStore.ts`, one key per token — Expo's SecureStore
   caps values at 2048 bytes and three JWTs in one blob would sit on that
   edge. Sessions written by older builds are migrated off AsyncStorage
   on first read and the plaintext copy is erased.
2. The **access token** is the bearer on every call.
3. Refresh happens automatically about a minute before expiry, with
   concurrent refreshes de-duplicated. On an unexpected 401 the client
   forces one refresh and replays the request once.
4. `REFRESH_TOKEN_AUTH` returns a new access + ID token but **no** new
   refresh token; the original is kept until it expires at 30 days.
5. The normal sign-out button discards local tokens and revokes the
   refresh token, best-effort. Global sign-out (revoking every device)
   is not wired up.

### Dev escape hatch

```bash
EXPO_PUBLIC_DEV_BEARER_TOKEN=<cognito-access-jwt>   # .env.development.local
```

```bash
aws cognito-idp initiate-auth --auth-flow USER_PASSWORD_AUTH \
  --client-id <clientId> --auth-parameters USERNAME=...,PASSWORD=... \
  --query 'AuthenticationResult.AccessToken' --output text
```

Ignored in production builds.

---

## 3. Registration

```
signUp(email, password, name?)     → code emailed
confirmSignUp(email, code)         → account usable
signIn(email, password)            → tokens stored
```

and for a forgotten password:

```
forgotPassword(email)                            → code emailed
confirmForgotPassword(email, code, newPassword)  → then signIn
```

All of it is exposed through `useAuth()` (`src/data/AuthContext.tsx`),
which drives `src/screens/AuthScreen.tsx`:

```ts
const { signUp, confirmSignUp, pendingConfirmation } = useAuth();

await signUp('a@example.com', 'Hunter2xy', 'Ada');
// pendingConfirmation is now set → the screen shows the code step
await confirmSignUp('123456');
// signed in automatically, because the password is still in memory
```

Behaviours worth knowing:

- **Emails are lower-cased** before they reach Cognito, so `A@x.com` and
  `a@x.com` can't become two accounts.
- **Signing in to an unconfirmed account is not an error.** It resolves
  with `pendingConfirmation` set and a fresh code emailed, so an
  abandoned sign-up resumes where it left off.
- The sign-up password is held **in memory only** so confirming can sign
  the user straight in. Confirm on a later launch and they sign in
  normally.
- If the pool auto-confirms, `signUp` signs in directly with no code step.

### Error mapping

`ApiError.code` carries the raw Cognito exception name so callers branch
without matching on message text.

| Cognito exception | Status | Shown to the user |
| --- | --- | --- |
| `NotAuthorizedException`, `UserNotFoundException` | 401 | "Incorrect email or password." |
| `UserNotConfirmedException` | 403 | Resumes the confirmation step |
| `UsernameExistsException` | 409 | "An account with this email already exists." |
| `InvalidPasswordException` | 400 | Cognito's own text (it states the policy) |
| `CodeMismatchException` / `ExpiredCodeException` | 400 | Re-enter, offer resend |
| `LimitExceededException`, `TooManyRequestsException` | 429 | "Too many attempts." |

### The shared users-api is not live

A `users/` service exists in the backend repo wrapping all of the above
behind a REST API (`POST /v1/auth/register`, `/login`, …) on the
`common-users-*` pool. **It is not deployed** — no ECS container, no
nginx route. Build against Cognito directly, keep it behind the
`src/api/auth.ts` seam, and note that migrating means moving users
between two different pools, which is *not* transparent to the client.

---

## 4. Endpoint contracts

All `/v2` routes require a valid token. They also pass an entitlement
gate for the `plants` product, which reads the `custom:entitlements`
claim and is **inactive unless the server sets `ENFORCE_ENTITLEMENTS=true`**.
It is handled already: `403 { "error": "Not entitled to this product",
"required": "plants" }` surfaces as `ApiError.isNotEntitled` with
`.required`.

### Areas — `src/api/areasClient.ts`

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/v2/areas` | `name` required → 201 |
| `GET` | `/v2/areas` | the user's areas |
| `GET` | `/v2/areas/:areaId` | `?includePlants=true`, optional `&plantStatus=` |
| `PATCH` | `/v2/areas/:areaId` | partial, merged |
| `POST` | `/v2/areas/:areaId/archive` | soft delete |

There is **no hard delete**; archiving is the only removal path.

### Plants — `src/api/plantsClient.ts`

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/v2/plants` | `nickname` required → 201 |
| `GET` | `/v2/plants` | `?status=planned\|planted\|removed` |
| `GET` | `/v2/plants/:plantId` | returns **`{ plant, species }`** |
| `PATCH` | `/v2/plants/:plantId` | partial, merged |
| `POST` | `/v2/plants/:plantId/mark-planted` | idempotent; 400 if `removed` |

Note the asymmetry: list returns `PlantItem[]`, detail returns an
envelope. They are separate types (`PlantItem`, `PlantDetail`) on
purpose. `PlantState` is left opaque — the handoff does not specify it.

### Species — `src/api/speciesClient.ts`

`GET /v2/species` (`?search=`, `?limit=` max 100, `?cursor=`) and
`GET /v2/species/:speciesId` are **unauthenticated** — browsable before
the user has an account and safe to cache aggressively.

> **Open item.** The handoff specifies the item shape and query
> parameters but not the list envelope. The client expects
> `{ items, nextCursor }` and tolerates a bare array. Confirm and drop
> the tolerance.

---

## 5. AI endpoints (contract v4)

Five endpoints, consumed by `src/api/aiClient.ts` and typed in
`src/api/aiTypes.ts`. They are not served by the `plants/` snapshot in
this repo — they live in a separate deployment behind the same gateway
and the same auth.

| Endpoint | Purpose |
| --- | --- |
| `POST /v2/ai/identify` | Identify a plant the user has — scored by `certainty` |
| `POST /v2/ai/suggest` | Recommend plants for a spot — scored by `match` |
| `POST /v2/ai/plant-profile` | Full care data for one chosen plant |
| `POST /v2/ai/interpret-location` | Free text → structured `conditions` / `placement` |
| `POST /v2/ai/care-plan` | Reminder schedule for one plant |

### Conditions come from a sentence, not a form

`interpret-location` is why there is no climate-zone lookup in the app.
"Kaszuby" becomes a zone, a winter minimum, wind exposure and a soil
texture; "shady corner behind the shed" becomes a `placement`. A form
asking for those directly is the onboarding nobody finishes, and a zone
the user has to look up is one they will guess wrong.

Two properties the client depends on
(`src/services/locationInterpreter.ts`):

- **`resolved` is verified, not asserted.** The server runs the model's
  draft through the same validator it applies to a client-supplied
  `conditions`, so a resolved result goes straight to the other
  endpoints unchecked.
- **The call is stateless.** A refinement round must resend the original
  description alongside the answers; `continueInterpretation` owns that,
  and accumulates answers so an earlier one is never dropped and
  re-asked.

A question with `localized: false` is the server's English fallback;
`questionText` substitutes our own copy keyed on `targetField`, which is
what that field is for. The readback (`interpretation` + `assumptions`)
is always shown for confirmation — an inferred zone drives hardiness
advice, so a wrong guess is worth catching before it reaches a
recommendation.

### Locations: two on screen, a list in the model

Conditions belong to a `Location`, and the app stores a **list** of
them holding at most one per `kind` — `'garden'` (outdoors) and
`'home'` (indoors). Those two cover a house with a garden, which is
what almost everyone has; the list exists because the alternative is
discovering the need for an allotment after there is user data to
migrate, which is the contract's own advice. Admitting a third kind is
adding a value to the union plus a label, and deleting the
one-per-kind check.

The kind *is* the setting, named the way a person would name it. Two
invariants hold on every write, both because the API answers a
mismatch with a 400 rather than ignoring it: the conditions carry
exactly the branch their setting names, and that setting matches the
kind. A record that disagrees with itself is dropped on read.

`services/locations.ts` is the one door. Resolution runs most-specific
first: the area's own `locationId`, then the location whose kind
matches the area's `setting`, then nothing. The middle step is what
covers an area created before its place was described, and it is the
contract's own advice — hold profiles by setting, pick the one
matching the area. There is deliberately **no** fallback across kinds:
a windowsill answered against the garden's climate zone is worse than
one answered against nothing.

The rule itself is `resolveLocation`, a pure function over locations
already in hand, so React can apply it during render
(`useConditions().conditionsForArea`) while the async wrappers serve
callers that must read storage first. One rule, one implementation.

### Care is stored structured

`Plant` has no prose care fields. The profile is kept whole in
`plant.care`, and anything the user sets themselves goes in
`plant.careOverrides` — a cadence in the API's own `EVERY_N_DAYS` /
`TIMES_PER_WEEK` vocabulary, a light band from its enum, and one free
`note` for what enums cannot say.

Storing sentences instead lost exactly what a schedule is built from,
and forced a lossy round-trip back out. `services/plantCare.ts` is where
the two sources merge, per field, with the owner's answer winning — so
a corrected cadence also reaches the care-plan request, which the
contract treats as authoritative.

### The two-phase shape

```
identify / suggest → lean candidates → user picks one → plant-profile → full care
```

List endpoints return only what a card draws and what a filter needs.
**Watering cadence is not in a list response** — the card carries
`wateringNeed` for the icon, and the schedulable cadence comes from the
profile. All five share one daily quota (default 20/user/day), so a
profile per card would spend it on data nobody reads.

`fetchPlantProfile` (`src/services/plantProfile.ts`) is cache-first,
keyed on `botanicalName + setting + zone`: a profile depends on the plant
and the place, never on the user, so a hit is correct rather than merely
cheap. The backend has no profile cache yet, so this is the only one.

### What the client relies on

- **`outcome` is not an error.** `uncertain`, `no_plant_detected` and
  `no_matches` arrive as HTTP 200 with an empty list and a `guidance`
  string. `usePlantCandidates` exposes those separately from `error`, and
  the screen renders the guidance rather than a failure.
- **Bands come from the server**, derived there from the score, so a
  label can never contradict its number. The client bands nothing itself.
- **`hardiness: null` means unknown, never "not hardy."** Unknown values
  are not filtered server-side, so every promise made on screen
  ("pet-safe", "winter hardy") is re-checked locally — `isPetSafe` /
  `isWinterHardy`.
- **Photos are downsized to 2048 px on device** (`src/api/photo.ts`) —
  roughly 10 MB down to 1.2 MB for a stock phone photo. The server
  downsizes anyway; the saving is the user's upload time and data.
- **`conditions` is attached to every call**, resolved for the area in
  hand via `useConditions().conditionsForArea`. Without it the model
  cannot judge hardiness and returns `null` for it.

### Watering semantics

`src/services/wateringSchedule.ts` handles the three fields that change
what should actually be scheduled:

- `winterFactor` multiplies the **interval**, and `0` means *suspend* —
  never "every 0 days";
- `establishmentWeeks` gives a newly planted specimen a denser first
  season;
- `rainfallSufficientWhenEstablished` means an established outdoor plant
  needs no routine watering at all.

---

## 6. What's not done

1. **`constraints` are plumbed but not collected.** The client sends
   them when given; no screen gathers a "pet-safe only" filter yet.
   `placement` *is* collected — see `Area.conditions`.
2. **Areas/plants are not yet used by the app.** The typed clients exist
   and are tested; local storage is still the source of truth. Wiring
   them up needs the sync-strategy decision (remote-as-backup vs
   remote-first) — see the plan.
3. **Billing has no service yet.** `environment.api.baseUrl` comes from
   `EXPO_PUBLIC_BILLING_API_BASE_URL`, which no build sets, so subscribe
   / cancel fail with a "not configured" `ApiError`. Nothing is
   simulated on-device any more. Entitlement itself is server-owned
   (RevenueCat webhooks → the plants API's 403), so the gate is honest
   even while the purchase flow has nowhere to go.
4. **No OpenAPI spec**, so no codegen and no automated contract check.
5. **Several profile fields answer on an open domain**, where the client
   renders a fixed control — `watering.everyNDays` (1–60 against ten
   chips), `winterFactor` (unbounded float, `0` overloaded as
   "suspend"), `humidity.preferred` and `exposure.*` (untyped strings).
   The indoor sun scale is also missing its top band. Written up as an
   ask in `docs/API_ENUM_HANDOFF.md`; none of it has shipped.

---

## 7. The `plants/` and `chores/` snapshots

Those directories are **stale copies** of the backend services. They
disagree with the deployed contract in ways that have already misled
analysis: they show caller-supplied ids, no PATCH or archive routes, a
DynamoDB entitlement lookup returning `"Active subscription required"`,
and `/v2/species` behind auth. Treat the handoff and the backend repo as
authoritative, and do not derive client behaviour from these files.

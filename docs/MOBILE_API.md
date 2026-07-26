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

> **Setting `EXPO_PUBLIC_COGNITO_CLIENT_ID` is the switch.** With it, the
> app uses real accounts. Without it, it falls back to the simulated
> local-only accounts in `src/services/authApi.ts`, so the UI stays
> usable in Alpha1 builds.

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

## 5. AI endpoints (v3)

`POST /v2/ai/identify`, `/v2/ai/suggest`, `/v2/ai/care-plan`, consumed by
`src/api/aiClient.ts`. They share one daily quota (default 20/user/day);
`429` carries `used` / `limit`, and validation errors do not consume it.

> **The client is still on the v2 response shape.** The v3 contract adds
> a structured `care` block, `conditions` on requests, and
> `winter` / `container` / `winterFactor` semantics. Implementing it
> needs the current `AI_API.md`, which is not in this repo — see
> [§6](#6-whats-not-done).

---

## 6. What's not done

1. **AI v3 alignment.** Blocked on `AI_API.md`. The exact field names and
   enum values (`care.*`, `conditions.*`, where `winterFactor` sits) are
   not derivable from the handoff summary, and guessing them would
   produce a client that silently mis-parses real responses.
2. **Areas/plants are not yet used by the app.** The typed clients exist
   and are tested; local storage is still the source of truth. Wiring
   them up needs the sync-strategy decision (remote-as-backup vs
   remote-first) — see the plan.
3. **Billing.** `environment.api.baseUrl` is still the placeholder
   `https://api.plantera.example` and `backendSync` is `false`, so
   subscriptions are simulated on-device.
4. **No OpenAPI spec**, so no codegen and no automated contract check.

---

## 7. The `plants/` and `chores/` snapshots

Those directories are **stale copies** of the backend services. They
disagree with the deployed contract in ways that have already misled
analysis: they show caller-supplied ids, no PATCH or archive routes, a
DynamoDB entitlement lookup returning `"Active subscription required"`,
and `/v2/species` behind auth. Treat the handoff and the backend repo as
authoritative, and do not derive client behaviour from these files.

# Plants mobile API — connection, auth, and registration

How the Plantera app talks to the Plants API: where to point it, how a
user gets an account, and what the endpoints expect.

The client code is in `src/api/`. Nothing outside that folder should
call `fetch` against the API directly.

---

## 1. Connecting

| Setting | Env var | Notes |
| --- | --- | --- |
| Base URL | `EXPO_PUBLIC_API_BASE_URL` | No trailing slash |
| Timeout | `EXPO_PUBLIC_API_TIMEOUT_MS` | Default 90 000; the AI contract requires ≥ 60 000 |
| Locale | `EXPO_PUBLIC_API_LOCALE` | BCP-47-ish, default `en` |

Two ways to reach the service:

- **Through the public gateway** — it lives under a `/plants` prefix
  that is stripped before the request reaches the service, so
  `https://<api-host>/plants` + `/v2/plants` hits `/v2/plants` on the
  container:
  ```
  EXPO_PUBLIC_API_BASE_URL=https://<api-host>/plants
  ```
- **Directly (local dev)** — no prefix, port 3002 by default:
  ```
  EXPO_PUBLIC_API_BASE_URL=http://localhost:3002
  ```
  In dev builds `localhost` is rewritten at runtime to the machine
  serving the Expo bundle (`src/api/config.ts`), so the same value works
  on a simulator and on a physical phone.

Everything is JSON over HTTPS. `src/api/httpClient.ts` applies the
shared conventions in one place: the `Authorization` header, the
timeout, the `{ "error": "..." }` envelope → typed `ApiError`, and
retry-with-backoff for 502s and network blips.

### Turning the real API on

`EXPO_PUBLIC_AI_ANALYSIS=true` routes plant identification and
suggestions through the API. With it unset the app runs fully local on
on-device dummy data — useful, and the default.

---

## 2. Authentication

Accounts live in an **AWS Cognito user pool** — the same pool the API
verifies against. There is no custom login endpoint: the app calls
Cognito's public IdP API directly (`src/api/cognitoClient.ts`), stores
the resulting tokens, and sends the **access token** on every request:

```
Authorization: Bearer <cognito-access-jwt>
```

The server (`plants/src/middleware/cognitoAuth.ts`) verifies the RS256
signature against the pool's JWKS and takes the token's `sub` claim as
the user id that every row is stored against. Send the **access** token,
not the ID token — the ID token is kept client-side only, to read the
user's own email/name for display.

Tokens are persisted in AsyncStorage and refreshed automatically about a
minute before expiry, with concurrent refreshes de-duplicated. Callers
just await `getAccessToken()`; a signed-in user stays signed in until
the refresh token expires or they sign out.

### Pool requirements

The build's Cognito app client **must**:

- be a **public** client (no client secret — otherwise every call needs a
  `SECRET_HASH`, and a secret in a mobile bundle isn't secret anyway);
- have **`USER_PASSWORD_AUTH`** enabled (the sign-in flow);
- belong to a pool with **email as a sign-in alias** and an
  **auto-verified email attribute**, so Cognito emails the confirmation
  code.

Configure it with `EXPO_PUBLIC_COGNITO_REGION`,
`EXPO_PUBLIC_COGNITO_USER_POOL_ID` and `EXPO_PUBLIC_COGNITO_CLIENT_ID`.

> **Setting `EXPO_PUBLIC_COGNITO_CLIENT_ID` is the switch.** With it,
> the app uses real accounts. Without it, it falls back to the simulated
> local-only accounts in `src/services/authApi.ts` — a fake token, no
> network — so the UI stays usable in Alpha1 builds.

### Dev escape hatch

Before you have a pool, paste a token into `.env.development.local`
(gitignored) and skip sign-in entirely:

```bash
EXPO_PUBLIC_DEV_BEARER_TOKEN=<cognito-access-jwt>
```

```bash
aws cognito-idp initiate-auth --auth-flow USER_PASSWORD_AUTH \
  --client-id <clientId> --auth-parameters USERNAME=...,PASSWORD=... \
  --query 'AuthenticationResult.AccessToken' --output text
```

It is ignored in production builds.

---

## 3. Registration

Cognito emails a six-digit code that must be entered before the account
can sign in. The full lifecycle:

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
which drives the UI in `src/screens/AuthScreen.tsx`:

```ts
const { signUp, confirmSignUp, pendingConfirmation, signIn } = useAuth();

await signUp('a@example.com', 'hunter2!', 'Ada');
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
- If the pool auto-confirms users, `signUp` signs in directly and no
  code step appears.
- `signOut` revokes the refresh token server-side, best-effort — local
  sign-out succeeds even when offline.

---

## 4. Endpoint contracts

All `/v2` routes require **both** a valid token and an active
subscription (`plants/src/app.ts` mounts `cognitoAuthMiddleware` and
`requireEntitlement` on the whole prefix — including `/v2/species`).

### Implemented in this repo (`plants/`)

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| `GET` | `/v2/areas` | — | `[{ userId, id, name, createdAt }]` |
| `POST` | `/v2/areas` | `{ id, name }` | `201 { id, name }` |
| `DELETE` | `/v2/areas/:id` | — | `204` |
| `GET` | `/v2/plants` | — | `[{ userId, id, name, areaId, createdAt }]` |
| `POST` | `/v2/plants` | `{ id, name, areaId }` | `201 { id, name, areaId }` |
| `DELETE` | `/v2/plants/:id` | — | `204` |
| `GET` | `/v2/species` | — | full species table |

`POST /webhooks/revenuecat` is unauthenticated — it is verified by HMAC
signature inside the handler, and drives the entitlement records that
`requireEntitlement` reads.

Note the client ids are **caller-supplied** on create (`id` in the body),
which is what lets the app keep its local records and the server's in
sync.

### AI endpoints

`POST /v2/ai/identify`, `/v2/ai/suggest` and `/v2/ai/care-plan` are
consumed by `src/api/aiClient.ts` and specified in the backend's
`docs/AI_API.md`. They are **not** served by the `plants/` service in
this repo — they live in a separate deployment behind the same gateway
and the same auth.

They share one per-user daily quota (default 20 calls/day); photos go up
as raw base64 with a `mediaType` (`src/api/photo.ts`).

---

## 5. Errors

The API's envelope is always `{ "error": "..." }`, parsed into `ApiError`
(`src/api/errors.ts`), which exposes `status` plus intent-revealing
getters:

| Status | Getter | Meaning |
| --- | --- | --- |
| 401 | `isAuthError` | Missing/invalid token — re-authenticate |
| 403 | — | `Active subscription required` (entitlement gate) |
| 413 | `isPayloadTooLarge` | Body over 15 MB — shrink the photo |
| 422 | `isModelRefusal` | Model declined — try another photo/wording |
| 429 | `isQuotaExceeded` | Daily AI quota; carries `used` / `limit` |
| 502, 0 | `isRetryable` | Retried automatically with backoff |

Auth failures additionally carry `ApiError.code` — the raw Cognito
exception name, so callers can branch without matching on message text.
The mapping (`src/api/cognitoClient.ts`) turns Cognito's uniformly-400
responses into sensible statuses and user-safe copy:

| Cognito exception | Status | Shown to the user |
| --- | --- | --- |
| `NotAuthorizedException`, `UserNotFoundException` | 401 | "Incorrect email or password." |
| `UserNotConfirmedException` | 403 | Resumes the confirmation step |
| `UsernameExistsException` | 409 | "An account with this email already exists." |
| `InvalidPasswordException` | 400 | Cognito's own text (it states the policy) |
| `CodeMismatchException` | 400 | "That code isn't right." |
| `ExpiredCodeException` | 400 | "That code has expired." |
| `LimitExceededException`, `TooManyRequestsException` | 429 | "Too many attempts." |

"No such user" and "wrong password" deliberately collapse into one
message so the sign-in form can't be used to discover which addresses
have accounts.

---

## 6. Still missing

- **Billing is not wired.** `environment.api.baseUrl` is still the
  placeholder `https://api.plantera.example` and
  `environment.features.backendSync` is `false`, so subscriptions are
  simulated on-device. Since every `/v2` route demands an active
  entitlement, real API access needs this connected — via the RevenueCat
  webhook that populates the entitlements table.
- **No refresh-token rotation or MFA.** Cognito challenges
  (`NEW_PASSWORD_REQUIRED`, MFA) are surfaced as a clear error rather
  than handled.
- **No OpenAPI spec**, so there is no generated client to check the
  contracts above against.

# 🌿 Plantera

A mobile plant companion built with React Native + Expo. By default it
runs fully local (no backend); the Plants AI API can be enabled per
build via environment variables.

## Getting Started

```bash
npm install
npx expo start
```

## Tests

```bash
npm test              # jest
npm run test:coverage # with a coverage report
npm run typecheck     # tsc --noEmit
```

Note: `npm run typecheck` also sees the stale `plants/` and `chores/`
backend snapshots, whose dependencies are not installed here — errors
from those paths are expected and unrelated to the app.

## Connecting to the Plants API

The API client lives in `src/api/`. Full instructions — connection,
auth, registration and endpoint contracts — are in
[`docs/MOBILE_API.md`](docs/MOBILE_API.md); the highlights:

- **Base URL** — through the public gateway the service is served under a
  `/plants` prefix (`https://<api-host>/plants/v2/...`); locally, talk to
  the service directly (`http://localhost:3002/v2/...`).
- **Auth** — every v2 endpoint requires a Cognito **access token**
  (`Authorization: Bearer <jwt>`). `src/api/auth.ts` implements the whole
  account lifecycle against the same user pool as the plants v2 API —
  sign-up, emailed-code confirmation, sign-in, password reset and
  automatic token refresh; an external token source can be plugged in
  with `setTokenProvider`. Tokens live in the platform secure store
  (Keychain / Keystore).
- **Data endpoints** — typed clients for areas, plants and the public
  species catalog (`areasClient.ts`, `plantsClient.ts`,
  `speciesClient.ts`). The app still stores its data locally; these are
  the contract layer, not yet wired into the UI.
- **AI endpoints** — `identifyPlant`, `suggestPlantsForArea`, and
  `generateCarePlan` in `src/api/aiClient.ts` are typed 1:1 against the
  app's domain models. Photos are sent as raw base64 with a `mediaType`
  (see `src/api/photo.ts`); errors arrive as a typed `ApiError`
  (401 re-auth, 422 model refusal, 429 daily quota with `used`/`limit`,
  502 retried automatically with backoff).

### Local development

With the API running on your machine at `http://localhost:3002`, just
start the app — the committed `.env.development` already points at the
local API. When the app runs on a phone or emulator, `localhost` is
rewritten at runtime to the machine serving the Expo bundle, so no
address fiddling is needed.

Set `EXPO_PUBLIC_COGNITO_CLIENT_ID` (plus region and pool id) so the
sign-in screen can create and use accounts. There is no simulated
account mode: without a pool configured, sign-in fails with an explicit
"not available in this build" error.

To skip sign-in entirely against a local API that enforces Cognito auth,
put a token in `.env.development.local` (gitignored):

```bash
EXPO_PUBLIC_DEV_BEARER_TOKEN=<cognito-access-jwt>
```

### Other environments

Copy `.env.example` to `.env` and fill in the base URL and Cognito
pool/client ids. Every AI and CRUD call goes to that API — there is no
offline or dummy-data mode to fall back on, so a misconfigured build
surfaces errors instead of fabricated plants.

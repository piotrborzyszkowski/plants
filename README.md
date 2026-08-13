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
start the app — the committed `.env.development` already enables AI
analysis and points at the local API. When the app runs on a phone or
emulator, `localhost` is rewritten at runtime to the machine serving the
Expo bundle, so no address fiddling is needed.

Set `EXPO_PUBLIC_COGNITO_CLIENT_ID` (plus region and pool id) and the
app's sign-in screen creates and uses real accounts. Leave it unset and
the app falls back to simulated local-only accounts, so the UI still
works with no backend.

To skip sign-in entirely against a local API that enforces Cognito auth,
put a token in `.env.development.local` (gitignored):

```bash
EXPO_PUBLIC_DEV_BEARER_TOKEN=<cognito-access-jwt>
```

### Other environments

Copy `.env.example` to `.env`, fill in the base URL and Cognito
pool/client ids, and set `EXPO_PUBLIC_AI_ANALYSIS=true`. With the flag
off the app keeps using on-device dummy suggestion data.

### EAS builds

There is no `USE_MOCK` flag: the dummy data is the *default*, and
`EXPO_PUBLIC_AI_ANALYSIS=true` is what turns it off. The value must be
the literal string `true` or `1` (see `src/config/environment.ts`);
anything else — including an unset variable — means mocks.

`EXPO_PUBLIC_*` variables are inlined into the JS bundle **at build
time**, so they have to exist on the EAS build worker. Two things that
routinely trip this up:

- **`.env` and `.env.local` are gitignored**, and EAS uploads the
  project from git — those files never reach the build. Local
  `npx expo start` picking up the API proves nothing about a build.
- **`.env.development` is only loaded when `NODE_ENV=development`.**
  EAS release builds run in production mode, so the committed
  `.env.development` (which sets `EXPO_PUBLIC_AI_ANALYSIS=true`) is
  ignored there.

The build profiles in `eas.json` set the flag explicitly, and each
profile names an EAS environment (`development` / `preview` /
`production`) so the variables stored on the EAS server for that
environment are pulled into the build. Set the per-environment values
once:

```bash
eas env:create --environment production --name EXPO_PUBLIC_API_BASE_URL \
  --value https://<api-host>/plants --visibility plain
eas env:create --environment production --name EXPO_PUBLIC_COGNITO_REGION \
  --value us-east-1 --visibility plain
eas env:create --environment production --name EXPO_PUBLIC_COGNITO_USER_POOL_ID \
  --value <pool-id> --visibility plain
eas env:create --environment production --name EXPO_PUBLIC_COGNITO_CLIENT_ID \
  --value <app-client-id> --visibility plain

eas env:list --environment production   # verify before building
eas build --profile production --platform android
```

Use `plain` (or `sensitive`) visibility, not `secret`: secret values are
not available to the bundler, so an `EXPO_PUBLIC_` variable stored that
way is inlined as `undefined`. These end up in the app bundle either
way — never put an API key or the dev bearer token in an
`EXPO_PUBLIC_*` variable.

Three further requirements for a build that actually talks to the API:

- **`EXPO_PUBLIC_API_BASE_URL` must be a public `https://` URL.** The
  `localhost` → dev-machine rewrite in `src/api/config.ts` only runs
  under `__DEV__`, and Android blocks cleartext HTTP in release builds.
  Through the gateway the URL keeps the `/plants` prefix.
- **Cognito must be configured.** With `EXPO_PUBLIC_COGNITO_CLIENT_ID`
  empty the app silently falls back to simulated local accounts, and
  every v2 endpoint needs a real access token.
- **The account needs an active subscription.** `AnalysisScreen` and
  `AddPlantScreen` gate the AI paths behind `isAuthenticated &&
  isSubscribed`, so a signed-in but unsubscribed user sees the
  sign-in/paywall prompt rather than an API call.

`EXPO_PUBLIC_DEV_BEARER_TOKEN` is deliberately `__DEV__`-only and does
nothing in an EAS release build.

To build the local-only variant on purpose, use the `local-only`
profile, which pins the flag to `false`.

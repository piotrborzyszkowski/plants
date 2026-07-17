# 🌿 Plantera

A mobile plant companion built with React Native + Expo. By default it
runs fully local (no backend); the Plants AI API can be enabled per
build via environment variables.

## Getting Started

```bash
npm install
npx expo start
```

## Connecting to the Plants API

The API client lives in `src/api/` and follows the contract in the
backend's `docs/AI_API.md`:

- **Base URL** — through the public gateway the service is served under a
  `/plants` prefix (`https://<api-host>/plants/v2/...`); locally, talk to
  the service directly (`http://localhost:3002/v2/...`).
- **Auth** — every v2 endpoint requires a Cognito **access token**
  (`Authorization: Bearer <jwt>`). `src/api/auth.ts` implements
  username/password sign-in + automatic token refresh against the same
  user pool as the plants v2 API; an external token source can be plugged
  in with `setTokenProvider`.
- **AI endpoints** — `identifyPlant`, `suggestPlantsForArea`, and
  `generateCarePlan` in `src/api/aiClient.ts` are typed 1:1 against the
  app's domain models. Photos are sent as raw base64 with a `mediaType`
  (see `src/api/photo.ts`); errors arrive as a typed `ApiError`
  (401 re-auth, 422 model refusal, 429 daily quota with `used`/`limit`,
  502 retried automatically with backoff).

To enable it, copy `.env.example` to `.env`, fill in the base URL and
Cognito pool/client ids, and set `EXPO_PUBLIC_AI_ANALYSIS=true`. With the
flag off the app keeps using on-device dummy suggestion data.

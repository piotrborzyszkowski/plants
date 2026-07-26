/**
 * Connectivity probe.
 *
 * `GET /health` is unauthenticated and sits outside `/v2`, so it answers
 * whether the app can reach the service at all — useful for a settings
 * screen or a "can't connect" diagnostic. It does **not** check DynamoDB
 * or the AI provider, so a healthy response does not promise that data
 * calls will succeed.
 */

import { getJson } from './httpClient';

export interface HealthResponse {
  status: string;
  /** ISO 8601. */
  timestamp: string;
}

/** Probe the API. Rejects with `ApiError` when unreachable. */
export function getHealth(): Promise<HealthResponse> {
  // No retries: a probe should report the first answer it gets rather
  // than spending 7 s of backoff hiding the outage it exists to reveal.
  return getJson<HealthResponse>('/health', { skipAuth: true, retries: 0 });
}

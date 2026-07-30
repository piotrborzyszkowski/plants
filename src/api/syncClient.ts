/**
 * Typed wrappers over `/v2/sync`.
 *
 * Every call passes `retries: 0` — the sync engine owns backoff and
 * single-flight retry (docs/SYNC_PLAN.md §4), so the transport must not
 * silently retry a push whose outcome the engine needs to observe exactly
 * once per attempt.
 */
import { getJson, postJson } from './httpClient';

export interface WireChange {
  type: string;
  id: string;
  data?: Record<string, unknown>;
  deleted?: boolean;
  schemaVersion?: number;
}

export interface WireEntity {
  type: string;
  id: string;
  version: number;
  deleted: boolean;
  data?: Record<string, unknown>;
  schemaVersion?: number;
  serverState?: Record<string, unknown>;
  syncedAt: string;
}

export interface CheckinAppliedEntry {
  type: string;
  id: string;
  version: number;
}

export interface CheckinResponse {
  head: number;
  pushApplied: boolean;
  reason?: 'behind';
  applied: CheckinAppliedEntry[];
  changes: WireEntity[];
  nextSince?: number;
}

export interface ChangesResponse {
  head: number;
  changes: WireEntity[];
  nextSince?: number;
}

export interface SyncStateLimits {
  maxPushEntities: number;
  maxEntityBytes: number;
  pullPageSize: number;
}

export interface SyncStateResponse {
  head: number;
  oldestRetainedVersion: number;
  lastCheckinAt: string | null;
  limits: SyncStateLimits;
}

export interface BlobSlotResponse {
  blobId: string;
  url: string;
  requiredHeaders: Record<string, string>;
  expiresAt: string;
  maxBytes: number;
}

export interface BlobDownloadResponse {
  blobId: string;
  url: string;
  expiresAt: string;
  contentType: string;
  contentLength: number;
}

export function checkin(
  lastSyncedVersion: number,
  changes: WireChange[],
  deviceId?: string,
): Promise<CheckinResponse> {
  return postJson<CheckinResponse>(
    '/v2/sync/checkin',
    { lastSyncedVersion, deviceId, changes },
    { retries: 0 },
  );
}

export function getChanges(since: number, limit?: number): Promise<ChangesResponse> {
  const params = new URLSearchParams({ since: String(since) });
  if (limit !== undefined) params.set('limit', String(limit));
  return getJson<ChangesResponse>(`/v2/sync/changes?${params.toString()}`, { retries: 0 });
}

export function getSyncState(): Promise<SyncStateResponse> {
  return getJson<SyncStateResponse>('/v2/sync/state', { retries: 0 });
}

export function createBlobSlot(
  contentType: string,
  contentLength: number,
): Promise<BlobSlotResponse> {
  return postJson<BlobSlotResponse>(
    '/v2/sync/blobs',
    { contentType, contentLength },
    { retries: 0 },
  );
}

export function getBlobDownloadUrl(blobId: string): Promise<BlobDownloadResponse> {
  return getJson<BlobDownloadResponse>(`/v2/sync/blobs/${encodeURIComponent(blobId)}`, {
    retries: 0,
  });
}

/**
 * An in-memory stand-in for `/v2/sync`, implementing just enough of the
 * DynamoDB-transaction semantics (single head counter, compacted feed,
 * duplicate collapsing, paginated pulls) to drive the engine through the
 * handoff's test scenarios without a real server.
 */
import { ApiError } from '../../api/errors';
import type {
  CheckinResponse,
  ChangesResponse,
  SyncStateResponse,
  WireChange,
  WireEntity,
  BlobSlotResponse,
  BlobDownloadResponse,
} from '../../api/syncClient';

interface StoredEntity {
  type: string;
  id: string;
  version: number;
  deleted: boolean;
  data?: Record<string, unknown>;
  schemaVersion?: number;
  serverState?: Record<string, unknown>;
}

export class FakeSyncServer {
  head = 0;
  entities = new Map<string, StoredEntity>();
  pullPageSize = 200;
  maxPushEntities = 99;
  maxPushBytes = 3 * 1024 * 1024;
  oldestRetainedVersion = 0;
  /** `true` mimics an environment with no `SYNC_BLOB_BUCKET` — every blob call 503s. */
  blobStorageDisabled = false;
  private nextBlobId = 1;
  /** Every blob this fake server thinks was actually uploaded — the raw `PUT` is mocked separately in tests via `global.fetch`. */
  uploadedBlobIds = new Set<string>();

  private queuedErrors: Array<() => never> = [];
  private callCount = 0;
  private failOnCall: { at: number; build: () => never } | null = null;

  /** Make the *next* call (checkin or getChanges) throw once, then behave normally again. */
  queueError(build: () => never): void {
    this.queuedErrors.push(build);
  }

  /**
   * Fail specifically the Nth call to checkin/getChanges (1-indexed, across
   * both), then behave normally again — for simulating a failure partway
   * through a multi-call sequence (e.g. page 2 of a multi-page pull)
   * without disturbing the calls before it.
   */
  failOnCallNumber(at: number, build: () => never): void {
    this.failOnCall = { at, build };
  }

  /** Zero the checkin/getChanges call counter, so `failOnCallNumber` can be
   * expressed relative to "from here", not from server creation. */
  resetCallCount(): void {
    this.callCount = 0;
  }

  private maybeThrowQueued(): void {
    this.callCount += 1;
    if (this.failOnCall && this.callCount === this.failOnCall.at) {
      const build = this.failOnCall.build;
      this.failOnCall = null;
      build();
    }
    const next = this.queuedErrors.shift();
    if (next) next();
  }

  private allSorted(): StoredEntity[] {
    return Array.from(this.entities.values()).sort((a, b) => a.version - b.version);
  }

  private pageSince(since: number, limit?: number): { changes: WireEntity[]; nextSince?: number } {
    const pageSize = Math.max(1, Math.min(limit ?? this.pullPageSize, this.pullPageSize));
    const all = this.allSorted().filter((e) => e.version > since);
    const slice = all.slice(0, pageSize);
    const changes: WireEntity[] = slice.map((e) => ({
      type: e.type,
      id: e.id,
      version: e.version,
      deleted: e.deleted,
      data: e.deleted ? undefined : e.data,
      schemaVersion: e.schemaVersion,
      serverState: e.serverState,
      syncedAt: new Date().toISOString(),
    }));
    const hasMore = all.length > slice.length;
    const nextSince = hasMore ? slice[slice.length - 1].version : undefined;
    return { changes, nextSince };
  }

  async checkin(
    lastSyncedVersion: number,
    changes: WireChange[] = [],
    _deviceId?: string,
  ): Promise<CheckinResponse> {
    this.maybeThrowQueued();

    // since=0 always means "give me everything" and must always be
    // honoured — only a *stale nonzero* watermark can be too old.
    if (lastSyncedVersion > 0 && lastSyncedVersion < this.oldestRetainedVersion) {
      throw new ApiError(409, 'Your watermark is older than our retention floor', {
        code: 'RESEED_REQUIRED',
      });
    }

    if (lastSyncedVersion !== this.head) {
      const page = this.pageSince(lastSyncedVersion);
      return {
        head: this.head,
        pushApplied: false,
        reason: 'behind',
        applied: [],
        changes: page.changes,
        nextSince: page.nextSince,
      };
    }

    if (changes.length > this.maxPushEntities) {
      throw new ApiError(413, 'Too many entities in one push', { code: 'PUSH_TOO_LARGE' });
    }
    if (JSON.stringify(changes).length > this.maxPushBytes) {
      throw new ApiError(413, 'Push payload too large', { code: 'PUSH_TOO_LARGE' });
    }

    // Duplicate collapsing: keep the last value, at the position where the
    // id first appeared (handoff §11).
    const positionByKey = new Map<string, number>();
    const ordered: WireChange[] = [];
    for (const change of changes) {
      const key = `${change.type}:${change.id}`;
      if (positionByKey.has(key)) {
        ordered[positionByKey.get(key)!] = change;
      } else {
        positionByKey.set(key, ordered.length);
        ordered.push(change);
      }
    }

    for (const change of ordered) {
      if (!change.deleted && change.data === undefined) {
        throw new ApiError(400, `changes[].data is required unless deleted is true`);
      }
    }

    const applied: Array<{ type: string; id: string; version: number }> = [];
    for (const change of ordered) {
      this.head += 1;
      this.entities.set(`${change.type}:${change.id}`, {
        type: change.type,
        id: change.id,
        version: this.head,
        deleted: !!change.deleted,
        data: change.deleted ? undefined : change.data,
        schemaVersion: change.schemaVersion,
      });
      applied.push({ type: change.type, id: change.id, version: this.head });
    }

    return { head: this.head, pushApplied: true, applied, changes: [] };
  }

  async getChanges(since: number, limit?: number): Promise<ChangesResponse> {
    this.maybeThrowQueued();
    if (since > 0 && since < this.oldestRetainedVersion) {
      throw new ApiError(409, 'Your watermark is older than our retention floor', {
        code: 'RESEED_REQUIRED',
      });
    }
    const page = this.pageSince(since, limit);
    return { head: this.head, changes: page.changes, nextSince: page.nextSince };
  }

  async getSyncState(): Promise<SyncStateResponse> {
    return {
      head: this.head,
      oldestRetainedVersion: this.oldestRetainedVersion,
      lastCheckinAt: null,
      limits: {
        maxPushEntities: this.maxPushEntities,
        maxEntityBytes: 256 * 1024,
        pullPageSize: this.pullPageSize,
      },
    };
  }

  async createBlobSlot(contentType: string, contentLength: number): Promise<BlobSlotResponse> {
    if (this.blobStorageDisabled) {
      throw new ApiError(503, 'This environment has no blob bucket configured', {
        code: 'BLOB_STORAGE_DISABLED',
      });
    }
    const blobId = `blob-${this.nextBlobId++}`;
    return {
      blobId,
      url: `https://s3.example/upload/${blobId}`,
      requiredHeaders: {
        'Content-Type': contentType,
        'Content-Length': String(contentLength),
      },
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      maxBytes: 25 * 1024 * 1024,
    };
  }

  async getBlobDownloadUrl(blobId: string): Promise<BlobDownloadResponse> {
    if (this.blobStorageDisabled) {
      throw new ApiError(503, 'This environment has no blob bucket configured', {
        code: 'BLOB_STORAGE_DISABLED',
      });
    }
    if (!this.uploadedBlobIds.has(blobId)) {
      throw new ApiError(404, 'No such blob');
    }
    return {
      blobId,
      url: `https://s3.example/download/${blobId}`,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      contentType: 'image/jpeg',
      contentLength: 1000,
    };
  }

  /** Directly seed a server-side entity, bypassing checkin — for setting up "another device already pushed this" fixtures. */
  seed(type: string, id: string, data: Record<string, unknown>, deleted = false): number {
    this.head += 1;
    this.entities.set(`${type}:${id}`, { type, id, version: this.head, deleted, data: deleted ? undefined : data });
    return this.head;
  }
}

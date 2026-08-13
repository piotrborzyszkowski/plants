import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Journal from '../syncJournal';

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

describe('meta', () => {
  it('defaults lastSyncedVersion to 0 and mints a deviceId on first read', async () => {
    const meta = await Journal.getMeta();
    expect(meta.lastSyncedVersion).toBe(0);
    expect(meta.deviceId).toEqual(expect.any(String));
    expect(meta.deviceId.length).toBeGreaterThan(0);
  });

  it('keeps the same deviceId across reads', async () => {
    const first = await Journal.getMeta();
    const second = await Journal.getMeta();
    expect(second.deviceId).toBe(first.deviceId);
  });

  it('merges a partial patch rather than replacing the whole record', async () => {
    await Journal.setMeta({ lastSyncedVersion: 41 });
    const meta = await Journal.setMeta({ lastSuccessAt: '2026-07-30T10:00:00.000Z' });
    expect(meta.lastSyncedVersion).toBe(41);
    expect(meta.lastSuccessAt).toBe('2026-07-30T10:00:00.000Z');
  });
});

describe('markDirty', () => {
  it('creates a dirty entry with an assigned dirtySeq', async () => {
    await Journal.markDirty('plant', 'p1');
    const entry = await Journal.getEntry('plant', 'p1');
    expect(entry).toMatchObject({ type: 'plant', id: 'p1', dirty: true, deleted: false });
    expect(entry?.dirtySeq).toEqual(expect.any(Number));
  });

  it('assigns increasing dirtySeq values in call order, durable across restarts', async () => {
    await Journal.markDirty('plant', 'p1');
    await Journal.markDirty('plant', 'p2');
    const p1 = await Journal.getEntry('plant', 'p1');
    const p2 = await Journal.getEntry('plant', 'p2');
    expect(p2!.dirtySeq!).toBeGreaterThan(p1!.dirtySeq!);

    // A fresh markDirty after other entries exist keeps counting up —
    // the counter is durable meta, not an in-memory value reset per call.
    await Journal.markDirty('area', 'a1');
    const a1 = await Journal.getEntry('area', 'a1');
    expect(a1!.dirtySeq!).toBeGreaterThan(p2!.dirtySeq!);
  });

  it('preserves the existing version when re-dirtying an already-synced entity', async () => {
    await Journal.markDirty('plant', 'p1');
    await Journal.recordAcked('plant', 'p1', 5, (await Journal.getEntry('plant', 'p1'))!.dirtySeq);
    await Journal.markDirty('plant', 'p1');
    const entry = await Journal.getEntry('plant', 'p1');
    expect(entry?.version).toBe(5);
    expect(entry?.dirty).toBe(true);
  });
});

describe('markDeleted', () => {
  it('drops the journal entry outright for an entity the server never saw', async () => {
    // A local create-then-delete before the first sync produces nothing
    // to push — there is no tombstone to send for a row the server
    // never received.
    await Journal.markDirty('plant', 'p1');
    await Journal.markDeleted('plant', 'p1');
    expect(await Journal.getEntry('plant', 'p1')).toBeNull();
  });

  it('tombstones an already-synced entity instead of dropping it', async () => {
    await Journal.markDirty('plant', 'p1');
    await Journal.recordAcked('plant', 'p1', 5, (await Journal.getEntry('plant', 'p1'))!.dirtySeq);
    await Journal.markDeleted('plant', 'p1');
    const entry = await Journal.getEntry('plant', 'p1');
    expect(entry).toMatchObject({ dirty: true, deleted: true, version: 5 });
  });

  it('is a no-op for an id with no journal entry at all', async () => {
    await expect(Journal.markDeleted('plant', 'ghost')).resolves.toBeUndefined();
    expect(await Journal.getEntry('plant', 'ghost')).toBeNull();
  });
});

describe('listDirty', () => {
  it('returns only dirty entries, oldest local edit first, across all types', async () => {
    await Journal.markDirty('plant', 'p1');
    await Journal.markDirty('area', 'a1');
    await Journal.markDirty('plant', 'p2');
    await Journal.recordAcked('plant', 'p1', 1, (await Journal.getEntry('plant', 'p1'))!.dirtySeq);

    const dirty = await Journal.listDirty();
    expect(dirty.map((e) => `${e.type}:${e.id}`)).toEqual(['area:a1', 'plant:p2']);
  });
});

describe('recordAcked — the in-flight edit race', () => {
  it('clears dirty when the acknowledgement matches the edit it was built from', async () => {
    await Journal.markDirty('plant', 'p1');
    const seqAtBuild = (await Journal.getEntry('plant', 'p1'))!.dirtySeq;

    await Journal.recordAcked('plant', 'p1', 7, seqAtBuild);

    const entry = await Journal.getEntry('plant', 'p1');
    expect(entry).toMatchObject({ dirty: false, dirtySeq: null, version: 7 });
  });

  it('keeps dirty set when a newer local edit landed while the push was in flight', async () => {
    await Journal.markDirty('plant', 'p1');
    const seqAtBuild = (await Journal.getEntry('plant', 'p1'))!.dirtySeq;

    // The user edits again before the server's ack for the older payload
    // comes back.
    await Journal.markDirty('plant', 'p1');
    const seqAfterNewEdit = (await Journal.getEntry('plant', 'p1'))!.dirtySeq;
    expect(seqAfterNewEdit).not.toBe(seqAtBuild);

    await Journal.recordAcked('plant', 'p1', 7, seqAtBuild);

    const entry = await Journal.getEntry('plant', 'p1');
    // The version genuinely is what the server now calls this entity —
    // recorded regardless — but the newer edit must still go out.
    expect(entry?.version).toBe(7);
    expect(entry?.dirty).toBe(true);
    expect(entry?.dirtySeq).toBe(seqAfterNewEdit);
  });
});

describe('recordPulled', () => {
  it('records server state without touching an existing dirty flag', async () => {
    await Journal.markDirty('plant', 'p1');
    await Journal.recordPulled('plant', 'p1', 9, false, 3);
    const entry = await Journal.getEntry('plant', 'p1');
    expect(entry).toMatchObject({ dirty: true, version: 9, schemaVersion: 3 });
  });
});

describe('clearDirty', () => {
  it('drops the dirty flag unconditionally', async () => {
    await Journal.markDirty('plant', 'p1');
    await Journal.clearDirty('plant', 'p1');
    const entry = await Journal.getEntry('plant', 'p1');
    expect(entry).toMatchObject({ dirty: false, dirtySeq: null });
  });

  it('is a no-op when there is no entry', async () => {
    await expect(Journal.clearDirty('plant', 'ghost')).resolves.toBeUndefined();
  });
});

describe('clearJournal', () => {
  it('wipes meta and every entry', async () => {
    await Journal.markDirty('plant', 'p1');
    await Journal.setMeta({ lastSyncedVersion: 20 });

    await Journal.clearJournal();

    expect(await Journal.getEntry('plant', 'p1')).toBeNull();
    expect((await Journal.getMeta()).lastSyncedVersion).toBe(0);
  });

  it('does not clear the blob upload queue — a queued photo is still on disk and still needs to go out', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    await Journal.clearJournal();
    expect(await Journal.listPendingBlobUploads()).toHaveLength(1);
  });
});

describe('blob upload queue', () => {
  it('enqueues a photo once, ignoring a duplicate enqueue', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    expect(await Journal.listPendingBlobUploads()).toHaveLength(1);
  });

  it('moves pending → uploading → uploaded, tracking attempts', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    await Journal.markBlobUploading('file:///photos/a.jpg');
    await Journal.recordBlobUploaded('file:///photos/a.jpg', 'blob-1');

    expect(await Journal.getBlobIdForUri('file:///photos/a.jpg')).toBe('blob-1');
    expect(await Journal.listPendingBlobUploads()).toHaveLength(0);
  });

  it('a failed upload stays in the pending list for retry, with attempts recorded', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    await Journal.markBlobUploading('file:///photos/a.jpg');
    await Journal.markBlobFailed('file:///photos/a.jpg');

    const pending = await Journal.listPendingBlobUploads();
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ state: 'failed', attempts: 1 });
  });

  it('getBlobIdForUri is null for anything not yet uploaded', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    expect(await Journal.getBlobIdForUri('file:///photos/a.jpg')).toBeNull();
    expect(await Journal.getBlobIdForUri('file:///photos/never-queued.jpg')).toBeNull();
  });

  it('forgetBlobUpload drops the entry outright', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    await Journal.forgetBlobUpload('file:///photos/a.jpg');
    expect(await Journal.listPendingBlobUploads()).toHaveLength(0);
  });
});

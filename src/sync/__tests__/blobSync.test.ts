import { FakeSyncServer } from '../testSupport/fakeSyncServer';

const mockServerHolder: { current: FakeSyncServer } = { current: new FakeSyncServer() };

jest.mock('../../api/syncClient', () => ({
  __esModule: true,
  checkin: (...args: unknown[]) =>
    (mockServerHolder.current.checkin as (...a: unknown[]) => unknown)(...args),
  getChanges: (...args: unknown[]) =>
    (mockServerHolder.current.getChanges as (...a: unknown[]) => unknown)(...args),
  getSyncState: (...args: unknown[]) =>
    (mockServerHolder.current.getSyncState as (...a: unknown[]) => unknown)(...args),
  createBlobSlot: (...args: unknown[]) =>
    (mockServerHolder.current.createBlobSlot as (...a: unknown[]) => unknown)(...args),
  getBlobDownloadUrl: (...args: unknown[]) =>
    (mockServerHolder.current.getBlobDownloadUrl as (...a: unknown[]) => unknown)(...args),
}));

jest.mock('../../api', () => {
  const actual = jest.requireActual('../../api');
  return { ...actual, isCognitoConfigured: () => true, isSignedIn: async () => true };
});

jest.mock('../blobs/downscale', () => ({
  __esModule: true,
  downscaleForUpload: async () => null, // exercise the no-manipulator fallback path
}));

// A per-"device" local blob cache: blobId -> local file uri, standing in
// for what `photoStore`'s real (file-backed) cache does. Swapped in
// `switchToDevice` alongside the AsyncStorage store, since it is exactly
// as device-local as everything else photoStore owns.
let currentBlobCache: Map<string, string> = new Map();

const mockReadPhotoAsBlob = jest.fn(async (uri: string) => ({ size: 1000, sourceUri: uri }));
const mockCacheBlobBytes = jest.fn(async (blobId: string) => {
  const uri = `file:///documents/blobs/${blobId}.jpg`;
  currentBlobCache.set(blobId, uri);
  return uri;
});
const mockGetCachedBlobUri = jest.fn((blobId: string) => currentBlobCache.get(blobId) ?? null);

jest.mock('../../storage/photoStore', () => ({
  __esModule: true,
  readPhotoAsBlob: (...args: unknown[]) =>
    (mockReadPhotoAsBlob as (...a: unknown[]) => unknown)(...args),
  cacheBlobBytes: (...args: unknown[]) =>
    (mockCacheBlobBytes as (...a: unknown[]) => unknown)(...args),
  getCachedBlobUri: (...args: unknown[]) =>
    (mockGetCachedBlobUri as (...a: unknown[]) => unknown)(...args),
}));

import { sync } from '../syncEngine';
import { syncConfig } from '../config';
import * as Journal from '../../storage/syncJournal';
import { resetSchemaGuardForTests } from '../../storage/schemaVersion';
import { createPlant, getAllPlants, updatePlant } from '../../storage/plantRepository';
import { PlantStatus } from '../../models';

function switchToDevice(store: Record<string, string>, blobCache: Map<string, string>): void {
  (globalThis as unknown as { __asyncStore: Record<string, string> }).__asyncStore = store;
  currentBlobCache = blobCache;
  resetSchemaGuardForTests();
}

const PLANT_INPUT = {
  name: 'Basil',
  species: 'Ocimum basilicum',
  status: PlantStatus.EXISTING,
  areaId: null,
  notes: '',
  quantityMode: 'single' as const,
  quantity: null,
  plantedAt: null,
  voiceNoteUris: [] as string[],
};

/** Poll a purely-microtask-driven condition (no real timers involved anywhere in this chain). */
async function waitUntil(predicate: () => Promise<boolean> | boolean, maxTries = 50): Promise<void> {
  for (let i = 0; i < maxTries; i++) {
    if (await predicate()) return;
    await Promise.resolve();
  }
  throw new Error('Condition never became true');
}

const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
  if (init?.method === 'PUT') {
    const blobId = url.split('/').pop()!;
    mockServerHolder.current.uploadedBlobIds.add(blobId);
    return { ok: true, status: 200 };
  }
  const blobId = url.split('/').pop()!;
  return { ok: true, blob: async () => ({ downloadedBlobId: blobId }) };
});
global.fetch = fetchMock as unknown as typeof fetch;

beforeEach(() => {
  mockServerHolder.current = new FakeSyncServer();
  syncConfig.enabled = true;
  fetchMock.mockClear();
  mockReadPhotoAsBlob.mockClear();
  mockCacheBlobBytes.mockClear();
  switchToDevice({}, new Map());
});

afterAll(() => {
  syncConfig.enabled = false;
});

describe('photo blob round trip across two devices', () => {
  it('uploads on the capturing device, then downloads on demand on the other', async () => {
    const deviceA = { store: {}, blobs: new Map<string, string>() };
    const deviceB = { store: {}, blobs: new Map<string, string>() };

    switchToDevice(deviceA.store, deviceA.blobs);
    const plant = await createPlant({ ...PLANT_INPUT, photoUris: ['file:///deviceA/photo.jpg'] });
    // Simulates persistPhoto() having already queued the capture.
    await Journal.queueBlobUpload('file:///deviceA/photo.jpg');

    await sync();

    // The upload happened, and the plant's push referenced the result.
    expect(mockReadPhotoAsBlob).toHaveBeenCalledWith('file:///deviceA/photo.jpg');
    const stored = mockServerHolder.current.entities.get(`plant:${plant.id}`)!;
    expect(stored.data?.photoBlobIds).toEqual(['blob-1']);
    expect(await Journal.getBlobIdForUri('file:///deviceA/photo.jpg')).toBe('blob-1');

    switchToDevice(deviceB.store, deviceB.blobs);
    // sync() itself never awaits the download (it is a fire-and-forget
    // reconciliation) — the pull completing does not depend on network
    // latency for display bytes, whatever that latency turns out to be.
    // With these mocks resolving near-instantly, the reconciliation may
    // even finish before sync() returns; with a real network it normally
    // wouldn't. Either is correct, so the test polls rather than asserts
    // a specific point-in-time state.
    await sync();

    await waitUntil(async () => (await getAllPlants())[0]?.photoUris.length === 1);
    const [pulledAfterDownload] = await getAllPlants();
    expect(pulledAfterDownload.photoUris).toEqual(['file:///documents/blobs/blob-1.jpg']);
    expect(mockServerHolder.current.uploadedBlobIds.has('blob-1')).toBe(true);
  });

  it('never re-downloads a blob the same device already uploaded', async () => {
    switchToDevice({}, new Map());
    const plant = await createPlant({ ...PLANT_INPUT, photoUris: ['file:///deviceA/photo.jpg'] });
    await Journal.queueBlobUpload('file:///deviceA/photo.jpg');
    await sync(); // uploads and pushes

    // Force a "behind" pull-only round trip that echoes this same plant
    // back (e.g. another field changed on another device) — the most
    // realistic way this device would ever re-pull its own photo entity.
    mockServerHolder.current.seed('plant', 'other-plants-id', {
      nickname: 'Mint',
      notes: '',
      areaId: null,
      status: 'planted',
      speciesName: 'Mentha',
      quantityMode: 'single',
      quantity: null,
      plantedAt: null,
      careOverrides: null,
      care: null,
      identity: null,
      createdAt: 'x',
      updatedAt: 'x',
    });
    await Journal.markDirty('plant', plant.id); // force a re-push/pull cycle to touch this entity again
    fetchMock.mockClear();

    await sync();
    await waitUntil(() => true, 1); // let any stray microtasks settle

    // getCachedBlobUri (the download cache) was never consulted as a hit
    // and no GET was made for blob-1 — the reverse "did I upload this"
    // lookup in the journal answered it without any network call.
    const getCalls = fetchMock.mock.calls.filter(([, init]) => init?.method !== 'PUT');
    expect(getCalls).toHaveLength(0);
    const [ownPlant] = (await getAllPlants()).filter((p) => p.id === plant.id);
    expect(ownPlant.photoUris).toEqual(['file:///deviceA/photo.jpg']);
  });
});

describe('503 BLOB_STORAGE_DISABLED', () => {
  it('disables photo sync but entity sync keeps working', async () => {
    mockServerHolder.current.blobStorageDisabled = true;
    await createPlant({ ...PLANT_INPUT, photoUris: ['file:///deviceA/photo.jpg'] });
    await Journal.queueBlobUpload('file:///deviceA/photo.jpg');

    const outcome = await sync();

    expect(outcome).toEqual({ status: 'synced' });
    expect((await Journal.getMeta()).blobStorageDisabled).toBe(true);
    // The entity itself still synced — just without a photo reference.
    const [plant] = await getAllPlants();
    const stored = mockServerHolder.current.entities.get(`plant:${plant.id}`)!;
    expect(stored.data?.photoBlobIds).toBeUndefined();
  });
});

describe('reseed preserves photo references', () => {
  it('a dirty entity keeps its photo through a 409 reseed', async () => {
    // The reseed pull restores photoUris correctly via the blob queue —
    // but re-applying the kept dirty edits on top used to write back the
    // bare `fromWire` output, whose photoUris is empty by design (a local
    // path never travels on the wire). The photo vanished from the UI
    // while the file sat on disk and the blob sat on the server.
    const plant = await createPlant({ ...PLANT_INPUT, photoUris: ['file:///deviceA/photo.jpg'] });
    await Journal.queueBlobUpload('file:///deviceA/photo.jpg');
    await sync();
    expect((await getAllPlants())[0].photoUris).toEqual(['file:///deviceA/photo.jpg']);

    // Edit offline so the entity is dirty when the reseed hits, then make
    // this device's watermark unreadable to the server.
    await updatePlant(plant.id, { notes: 'edited offline' });
    mockServerHolder.current.oldestRetainedVersion = 99_999;

    await sync();

    const after = (await getAllPlants())[0];
    expect(after.notes).toBe('edited offline'); // the edit survived
    expect(after.photoUris).toEqual(['file:///deviceA/photo.jpg']); // and so did the photo
  });
});

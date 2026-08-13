import AsyncStorage from '@react-native-async-storage/async-storage';

const mockCreateBlobSlot = jest.fn();
const mockGetBlobDownloadUrl = jest.fn();
jest.mock('../../api/syncClient', () => ({
  __esModule: true,
  createBlobSlot: (...args: unknown[]) =>
    (mockCreateBlobSlot as (...a: unknown[]) => unknown)(...args),
  getBlobDownloadUrl: (...args: unknown[]) =>
    (mockGetBlobDownloadUrl as (...a: unknown[]) => unknown)(...args),
}));

const mockReadPhotoAsBlob = jest.fn();
const mockCacheBlobBytes = jest.fn();
const mockGetCachedBlobUri = jest.fn();
jest.mock('../../storage/photoStore', () => ({
  __esModule: true,
  readPhotoAsBlob: (...args: unknown[]) =>
    (mockReadPhotoAsBlob as (...a: unknown[]) => unknown)(...args),
  cacheBlobBytes: (...args: unknown[]) =>
    (mockCacheBlobBytes as (...a: unknown[]) => unknown)(...args),
  getCachedBlobUri: (...args: unknown[]) =>
    (mockGetCachedBlobUri as (...a: unknown[]) => unknown)(...args),
}));

const mockDownscaleForUpload = jest.fn();
jest.mock('../blobs/downscale', () => ({
  __esModule: true,
  downscaleForUpload: (...args: unknown[]) =>
    (mockDownscaleForUpload as (...a: unknown[]) => unknown)(...args),
}));

import { processUploadQueue, ensureBlobDownloaded } from '../blobQueue';
import * as Journal from '../../storage/syncJournal';
import { ApiError } from '../../api/errors';
import { resetSchemaGuardForTests } from '../../storage/schemaVersion';
import { createArea } from '../../storage/areaRepository';
import { createPlant } from '../../storage/plantRepository';
import { PlantStatus } from '../../models';

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

const PLANT_INPUT = {
  name: 'Basil',
  species: 'Ocimum basilicum',
  status: PlantStatus.EXISTING,
  areaId: null,
  notes: '',
  quantityMode: 'single' as const,
  quantity: null,
  plantedAt: null,
  photoUris: [] as string[],
  voiceNoteUris: [],
};

function fakeBlob(size: number): Blob {
  return { size } as unknown as Blob;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  resetSchemaGuardForTests();
  mockDownscaleForUpload.mockResolvedValue(null); // exercise the no-manipulator fallback by default
  mockReadPhotoAsBlob.mockResolvedValue(fakeBlob(1000));
  mockGetCachedBlobUri.mockReturnValue(null);
});

describe('processUploadQueue', () => {
  it('does nothing when the queue is empty', async () => {
    const dirtied = await processUploadQueue();
    expect(dirtied.size).toBe(0);
    expect(mockCreateBlobSlot).not.toHaveBeenCalled();
  });

  it('requests a slot, PUTs exactly the required headers, and records the blobId', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    mockCreateBlobSlot.mockResolvedValue({
      blobId: 'blob-1',
      url: 'https://s3.example/upload',
      requiredHeaders: { 'Content-Type': 'image/jpeg', 'Content-Length': '1000' },
      expiresAt: '2026-01-01T00:00:00.000Z',
      maxBytes: 25 * 1024 * 1024,
    });
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    await processUploadQueue();

    expect(mockCreateBlobSlot).toHaveBeenCalledWith('image/jpeg', 1000);
    expect(fetchMock).toHaveBeenCalledWith('https://s3.example/upload', {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg', 'Content-Length': '1000' },
      body: expect.anything(),
    });
    expect(await Journal.getBlobIdForUri('file:///photos/a.jpg')).toBe('blob-1');
    expect(await Journal.listPendingBlobUploads()).toHaveLength(0);
  });

  it('guesses HEIC content type from the extension when no downscaler is available', async () => {
    await Journal.queueBlobUpload('file:///photos/a.HEIC');
    mockCreateBlobSlot.mockResolvedValue({
      blobId: 'blob-1',
      url: 'https://s3.example/upload',
      requiredHeaders: {},
      expiresAt: 'x',
      maxBytes: 1,
    });
    fetchMock.mockResolvedValue({ ok: true });

    await processUploadQueue();

    expect(mockCreateBlobSlot).toHaveBeenCalledWith('image/heic', 1000);
  });

  it('uses the downscaled file and its content type when a manipulator is available', async () => {
    mockDownscaleForUpload.mockResolvedValue({ uri: 'file:///tmp/resized.jpg', contentType: 'image/jpeg' });
    await Journal.queueBlobUpload('file:///photos/a.heic');
    mockCreateBlobSlot.mockResolvedValue({
      blobId: 'blob-1',
      url: 'https://s3.example/upload',
      requiredHeaders: {},
      expiresAt: 'x',
      maxBytes: 1,
    });
    fetchMock.mockResolvedValue({ ok: true });

    await processUploadQueue();

    expect(mockReadPhotoAsBlob).toHaveBeenCalledWith('file:///tmp/resized.jpg');
    expect(mockCreateBlobSlot).toHaveBeenCalledWith('image/jpeg', 1000);
  });

  it('marks failed (and does not dirty anything) when the PUT itself fails', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    mockCreateBlobSlot.mockResolvedValue({
      blobId: 'blob-1',
      url: 'https://s3.example/upload',
      requiredHeaders: {},
      expiresAt: 'x',
      maxBytes: 1,
    });
    fetchMock.mockResolvedValue({ ok: false, status: 500 });

    const dirtied = await processUploadQueue();

    expect(dirtied.size).toBe(0);
    const pending = await Journal.listPendingBlobUploads();
    expect(pending).toEqual([
      expect.objectContaining({ localUri: 'file:///photos/a.jpg', state: 'failed', attempts: 1 }),
    ]);
    expect(await Journal.getBlobIdForUri('file:///photos/a.jpg')).toBeNull();
  });

  it('never leaves an entry stuck in "uploading" — a slot failure lands on "failed"', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    mockCreateBlobSlot.mockRejectedValue(new ApiError(500, 'server error'));

    await processUploadQueue();

    const pending = await Journal.listPendingBlobUploads();
    expect(pending).toHaveLength(1);
    expect(pending[0].state).toBe('failed');
  });

  it('sets blobStorageDisabled on a 503 and stops — the entry still lands on "failed", not stuck uploading', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    mockCreateBlobSlot.mockRejectedValue(
      new ApiError(503, 'no bucket configured', { code: 'BLOB_STORAGE_DISABLED' }),
    );

    await processUploadQueue();

    expect((await Journal.getMeta()).blobStorageDisabled).toBe(true);
    const pending = await Journal.listPendingBlobUploads();
    expect(pending[0].state).toBe('failed');
  });

  it('does nothing at all once blobStorageDisabled is set', async () => {
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    await Journal.setMeta({ blobStorageDisabled: true });

    const dirtied = await processUploadQueue();

    expect(dirtied.size).toBe(0);
    expect(mockCreateBlobSlot).not.toHaveBeenCalled();
  });

  it('re-dirties every local entity that references the uploaded photo', async () => {
    const plant = await createPlant({ ...PLANT_INPUT, photoUris: ['file:///photos/a.jpg'] });
    const area = await createArea({ name: 'Balcony', description: '', photoUri: 'file:///photos/a.jpg' });
    await Journal.queueBlobUpload('file:///photos/a.jpg');
    mockCreateBlobSlot.mockResolvedValue({
      blobId: 'blob-1',
      url: 'https://s3.example/upload',
      requiredHeaders: {},
      expiresAt: 'x',
      maxBytes: 1,
    });
    fetchMock.mockResolvedValue({ ok: true });

    const dirtied = await processUploadQueue();

    expect(Array.from(dirtied).sort()).toEqual(['area', 'plant']);
    expect(await Journal.getEntry('plant', plant.id)).toMatchObject({ dirty: true });
    expect(await Journal.getEntry('area', area.id)).toMatchObject({ dirty: true });
  });

  it('dirties nothing when no local entity references the uploaded photo', async () => {
    await Journal.queueBlobUpload('file:///photos/orphaned.jpg');
    mockCreateBlobSlot.mockResolvedValue({
      blobId: 'blob-1',
      url: 'https://s3.example/upload',
      requiredHeaders: {},
      expiresAt: 'x',
      maxBytes: 1,
    });
    fetchMock.mockResolvedValue({ ok: true });

    const dirtied = await processUploadQueue();

    expect(dirtied.size).toBe(0);
  });
});

describe('ensureBlobDownloaded', () => {
  it('returns the cached copy without hitting the network', async () => {
    mockGetCachedBlobUri.mockReturnValue('file:///documents/blobs/blob-1.jpg');

    const uri = await ensureBlobDownloaded('blob-1');

    expect(uri).toBe('file:///documents/blobs/blob-1.jpg');
    expect(mockGetBlobDownloadUrl).not.toHaveBeenCalled();
  });

  it('fetches, caches, and returns the bytes on a cache miss', async () => {
    mockGetBlobDownloadUrl.mockResolvedValue({
      blobId: 'blob-1',
      url: 'https://s3.example/download',
      expiresAt: 'x',
      contentType: 'image/jpeg',
      contentLength: 100,
    });
    const blob = fakeBlob(100);
    fetchMock.mockResolvedValue({ ok: true, blob: async () => blob });
    mockCacheBlobBytes.mockResolvedValue('file:///documents/blobs/blob-1.jpg');

    const uri = await ensureBlobDownloaded('blob-1');

    expect(fetchMock).toHaveBeenCalledWith('https://s3.example/download');
    expect(mockCacheBlobBytes).toHaveBeenCalledWith('blob-1', blob);
    expect(uri).toBe('file:///documents/blobs/blob-1.jpg');
  });

  it('returns null when the download itself fails', async () => {
    mockGetBlobDownloadUrl.mockResolvedValue({
      blobId: 'blob-1',
      url: 'https://s3.example/download',
      expiresAt: 'x',
      contentType: 'image/jpeg',
      contentLength: 100,
    });
    fetchMock.mockResolvedValue({ ok: false, status: 404 });

    expect(await ensureBlobDownloaded('blob-1')).toBeNull();
    expect(mockCacheBlobBytes).not.toHaveBeenCalled();
  });

  it('sets blobStorageDisabled and returns null on a 503, without ever touching fetch', async () => {
    mockGetBlobDownloadUrl.mockRejectedValue(
      new ApiError(503, 'no bucket configured', { code: 'BLOB_STORAGE_DISABLED' }),
    );

    expect(await ensureBlobDownloaded('blob-1')).toBeNull();
    expect((await Journal.getMeta()).blobStorageDisabled).toBe(true);
  });

  it('short-circuits to null once blobStorageDisabled is already set, skipping the network entirely', async () => {
    await Journal.setMeta({ blobStorageDisabled: true });

    expect(await ensureBlobDownloaded('blob-1')).toBeNull();
    expect(mockGetBlobDownloadUrl).not.toHaveBeenCalled();
  });
});

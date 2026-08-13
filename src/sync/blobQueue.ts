/**
 * Photo blobs (handoff §9) — the upload queue's worker, and on-demand
 * download for display.
 *
 * Binary data never travels inside `data`; a blob is uploaded to its own
 * presigned slot first, and only once that succeeds does the owning
 * entity's `data.photoBlobIds` get to reference it (mistake #8: reference
 * a blob before uploading it → broken images on other devices).
 */
import { ApiError } from '../api/errors';
import * as SyncClient from '../api/syncClient';
import * as Journal from '../storage/syncJournal';
import type { BlobQueueEntry } from '../storage/syncJournal';
import { getAllAreas } from '../storage/areaRepository';
import { getAllPlants } from '../storage/plantRepository';
import { readPhotoAsBlob, cacheBlobBytes, getCachedBlobUri } from '../storage/photoStore';
import { downscaleForUpload } from './blobs/downscale';
import type { SyncType } from './entityRegistry';

function isBlobStorageDisabled(error: unknown): boolean {
  return error instanceof ApiError && error.status === 503 && error.code === 'BLOB_STORAGE_DISABLED';
}

/** `.heic` from `file:///…/IMG_1234.HEIC?x=1`, defaulting to jpeg — matches the blob endpoint's whitelist. */
function guessContentType(uri: string): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/heic' {
  const match = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(uri);
  switch (match?.[1]?.toLowerCase()) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'heic':
    case 'heif':
      return 'image/heic';
    default:
      return 'image/jpeg';
  }
}

async function putBlob(url: string, headers: Record<string, string>, blob: Blob): Promise<void> {
  const response = await fetch(url, { method: 'PUT', headers, body: blob });
  if (!response.ok) {
    throw new ApiError(response.status, `Blob upload failed with status ${response.status}`);
  }
}

/** Every local (type, id) whose stored photo(s) include this URI. */
async function findOwningEntities(uri: string): Promise<Array<{ type: SyncType; id: string }>> {
  const owners: Array<{ type: SyncType; id: string }> = [];
  const areas = await getAllAreas();
  for (const area of areas) {
    if (area.photoUri === uri) owners.push({ type: 'area', id: area.id });
  }
  const plants = await getAllPlants();
  for (const plant of plants) {
    if (plant.photoUris.includes(uri)) owners.push({ type: 'plant', id: plant.id });
  }
  return owners;
}

/**
 * Upload one queued photo: a fresh slot, downscale, `PUT`, then record the
 * id. A failed `PUT` never reuses the slot — handoff §9: "a used or
 * expired signature is not reusable" — so a retry always starts here
 * again and requests a new one.
 */
async function uploadOne(entry: BlobQueueEntry): Promise<boolean> {
  await Journal.markBlobUploading(entry.localUri);
  try {
    const downscaled = await downscaleForUpload(entry.localUri);
    const sourceUri = downscaled?.uri ?? entry.localUri;
    const contentType = downscaled?.contentType ?? guessContentType(entry.localUri);

    const blob = await readPhotoAsBlob(sourceUri);
    const slot = await SyncClient.createBlobSlot(contentType, blob.size);
    await putBlob(slot.url, slot.requiredHeaders, blob);

    await Journal.recordBlobUploaded(entry.localUri, slot.blobId);
    return true;
  } catch (error) {
    // Either way the entry must land on `failed`, not stay on
    // `uploading` — `markBlobUploading` above already moved it off
    // `pending`, and `uploading` isn't a state `listPendingBlobUploads`
    // ever looks at again. Leaving it there would orphan the entry:
    // never retried, never inspectable, forever.
    await Journal.markBlobFailed(entry.localUri);
    if (isBlobStorageDisabled(error)) {
      await Journal.setMeta({ blobStorageDisabled: true });
      return false;
    }
    console.warn(`[sync] Photo upload failed for ${entry.localUri}:`, error);
    return false;
  }
}

/**
 * Drive every pending upload once. Returns the entity types that gained a
 * newly-uploaded photo reference and so need re-pushing — the caller (the
 * sync engine) marks nothing dirty itself; that happens here, at the
 * moment the reference is actually safe to make.
 */
export async function processUploadQueue(): Promise<Set<SyncType>> {
  const dirtiedTypes = new Set<SyncType>();

  const meta = await Journal.getMeta();
  if (meta.blobStorageDisabled) return dirtiedTypes;

  const pending = await Journal.listPendingBlobUploads();
  for (const entry of pending) {
    const uploaded = await uploadOne(entry);
    if (!uploaded) continue;

    const owners = await findOwningEntities(entry.localUri);
    for (const owner of owners) {
      await Journal.markDirty(owner.type, owner.id);
      dirtiedTypes.add(owner.type);
    }
  }
  return dirtiedTypes;
}

/**
 * Fetch and cache a blob's bytes for display, if not already cached.
 * Never caches the presigned URL itself — it lasts ~15 minutes; only the
 * decoded bytes are kept, on disk, keyed by `blobId`.
 */
export async function ensureBlobDownloaded(blobId: string): Promise<string | null> {
  const cached = getCachedBlobUri(blobId);
  if (cached) return cached;

  const meta = await Journal.getMeta();
  if (meta.blobStorageDisabled) return null;

  try {
    const download = await SyncClient.getBlobDownloadUrl(blobId);
    const response = await fetch(download.url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await cacheBlobBytes(blobId, blob);
  } catch (error) {
    if (isBlobStorageDisabled(error)) {
      await Journal.setMeta({ blobStorageDisabled: true });
    }
    console.warn(`[sync] Could not download blob ${blobId}:`, error);
    return null;
  }
}

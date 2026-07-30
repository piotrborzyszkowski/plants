/**
 * Durable storage for photos the user keeps.
 *
 * Both the camera and the image picker hand back a URI in the OS
 * **cache** directory, which either platform may purge whenever it
 * wants space. Storing that URI on a plant or an area means the photo
 * works today and is a grey box in three weeks — a data-loss bug that
 * only shows up long after the code that caused it.
 *
 * So anything worth keeping is copied into the app's document
 * directory first, and only the copy's URI is persisted.
 */

import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { queueBlobUpload } from './syncJournal';

type FileSystemModule = typeof import('expo-file-system');

let fileSystem: FileSystemModule | null | undefined;

/**
 * Load expo-file-system lazily.
 *
 * The same pattern the photo pipeline uses for the image manipulator: a
 * missing native module must degrade rather than crash on import. On
 * web the module exists but every operation is a no-op warning, so it
 * is treated as absent — browser blob URIs have no cache-eviction
 * problem to solve in the first place.
 */
function loadFileSystem(): FileSystemModule | null {
  if (fileSystem === undefined) {
    if (Platform.OS === 'web') {
      fileSystem = null;
    } else {
      try {
        fileSystem = require('expo-file-system') as FileSystemModule;
      } catch {
        fileSystem = null;
      }
    }
  }
  return fileSystem;
}

/** Reset the cached module lookup. Test seam. */
export function resetPhotoStoreForTests(): void {
  fileSystem = undefined;
}

/** Where our copies live, relative to the document directory. */
const PHOTO_DIR = 'photos';

/** `.jpg` from `file:///…/IMG_1234.jpg?x=1`, defaulting to `.jpg`. */
function extensionOf(uri: string): string {
  const match = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(uri);
  return match ? `.${match[1].toLowerCase()}` : '.jpg';
}

/**
 * Copy a freshly captured or picked photo somewhere it will survive.
 *
 * Best-effort by design: if the copy fails, the original URI is
 * returned rather than losing the photo outright. A temporary URI that
 * works now beats no photo at all — the failure mode is the old
 * behaviour, not a worse one.
 *
 * @returns the URI to persist, which may be the input unchanged.
 */
export async function persistPhoto(uri: string): Promise<string> {
  const fs = loadFileSystem();
  if (!fs || !uri) return uri;

  try {
    const directory = new fs.Directory(fs.Paths.document, PHOTO_DIR);
    directory.create({ intermediates: true, idempotent: true });

    // Already ours — re-copying on every save would litter the
    // directory with duplicates of the same photo. Still worth queueing:
    // this may be the first time persistPhoto ran since sync existed
    // (an upgraded install), and queueing is a no-op if it's already
    // queued or uploaded.
    if (uri.startsWith(directory.uri)) {
      await enqueueForUpload(uri);
      return uri;
    }

    const destination = new fs.File(directory, `${Crypto.randomUUID()}${extensionOf(uri)}`);
    new fs.File(uri).copy(destination);
    await enqueueForUpload(destination.uri);
    return destination.uri;
  } catch (error) {
    console.warn('[photoStore] Could not persist photo, keeping the original:', error);
    return uri;
  }
}

/**
 * Queue a durably-stored photo for blob upload (handoff §9). Best-effort —
 * a queueing hiccup should never be the reason a photo save fails; the
 * photo is safe on this device either way, just not yet known to sync.
 */
async function enqueueForUpload(uri: string): Promise<void> {
  try {
    await queueBlobUpload(uri);
  } catch (error) {
    console.warn('[photoStore] Could not queue photo for upload:', error);
  }
}

/** Persist several photos, keeping their order. */
export async function persistPhotos(uris: string[]): Promise<string[]> {
  return Promise.all(uris.map(persistPhoto));
}

/**
 * Delete a photo this app copied.
 *
 * **Only ever deletes our own copies.** A URI from the camera roll
 * points at the user's own library, and removing a photo from someone's
 * gallery because they changed their mind about an area's picture would
 * be indefensible — so anything outside our directory is left alone.
 */
export async function deletePhoto(uri: string): Promise<void> {
  const fs = loadFileSystem();
  if (!fs || !uri) return;

  try {
    const directory = new fs.Directory(fs.Paths.document, PHOTO_DIR);
    if (!uri.startsWith(directory.uri)) return;

    const file = new fs.File(uri);
    if (file.exists) file.delete();
  } catch (error) {
    // A photo that cannot be deleted is wasted space, never a failure
    // the user should hear about.
    console.warn('[photoStore] Could not delete photo:', error);
  }
}

/** True when this URI is one of our durable copies. */
export function isStoredPhoto(uri: string): boolean {
  const fs = loadFileSystem();
  if (!fs || !uri) return false;
  try {
    return uri.startsWith(new fs.Directory(fs.Paths.document, PHOTO_DIR).uri);
  } catch {
    return false;
  }
}

// ──────────────────────── Blob cache (sync) ──────────────────────
//
// Downloaded blob bytes are cached here, in a directory that is
// deliberately **not** a subdirectory of `PHOTO_DIR`: a blob is another
// device's photo, not one this device captured, and `isStoredPhoto` /
// `deletePhoto` above answer for `PHOTO_DIR` specifically — nesting the
// blob cache under it would make a downloaded copy look like one of our
// own captures, and eligible for the same deletion path. Never cache the
// presigned URL — it lasts ~15 minutes; only the bytes.

const BLOB_CACHE_DIR = 'blobs';

/** Read a local photo file as a `Blob`, for handing to `fetch` as a PUT body. */
export async function readPhotoAsBlob(uri: string): Promise<Blob> {
  const response = await fetch(uri);
  return response.blob();
}

/** Write downloaded blob bytes to durable storage, keyed by `blobId`. Returns the local URI. */
export async function cacheBlobBytes(blobId: string, blob: Blob): Promise<string | null> {
  const fs = loadFileSystem();
  if (!fs) return null;

  try {
    const directory = new fs.Directory(fs.Paths.document, BLOB_CACHE_DIR);
    directory.create({ intermediates: true, idempotent: true });
    const file = new fs.File(directory, `${blobId}.jpg`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    file.write(bytes);
    return file.uri;
  } catch (error) {
    console.warn('[photoStore] Could not cache a downloaded blob:', error);
    return null;
  }
}

/** The local cached copy of a downloaded blob, or `null` if it hasn't been fetched yet. */
export function getCachedBlobUri(blobId: string): string | null {
  const fs = loadFileSystem();
  if (!fs) return null;
  try {
    const directory = new fs.Directory(fs.Paths.document, BLOB_CACHE_DIR);
    const file = new fs.File(directory, `${blobId}.jpg`);
    return file.exists ? file.uri : null;
  } catch {
    return null;
  }
}

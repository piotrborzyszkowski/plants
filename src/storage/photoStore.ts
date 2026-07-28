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
    // directory with duplicates of the same photo.
    if (uri.startsWith(directory.uri)) return uri;

    const destination = new fs.File(directory, `${Crypto.randomUUID()}${extensionOf(uri)}`);
    new fs.File(uri).copy(destination);
    return destination.uri;
  } catch (error) {
    console.warn('[photoStore] Could not persist photo, keeping the original:', error);
    return uri;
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

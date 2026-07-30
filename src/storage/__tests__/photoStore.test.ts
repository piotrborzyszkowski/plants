jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

jest.mock(
  'expo-file-system',
  () => {
    /** Files that "exist", by URI. */
    const files = new Set<string>();
    const created: string[] = [];
    const deleted: string[] = [];

    const DOCUMENT = 'file:///documents/';

    class Directory {
      uri: string;
      constructor(...parts: Array<{ uri: string } | string>) {
        this.uri =
          parts
            .map((p) => (typeof p === 'string' ? p : p.uri))
            .join('')
            .replace(/\/?$/, '/') ;
      }
      create() {
        created.push(this.uri);
      }
    }

    const writtenBytes = new Map<string, Uint8Array>();

    class File {
      uri: string;
      constructor(...parts: Array<{ uri: string } | string>) {
        this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('');
      }
      get exists() {
        return files.has(this.uri);
      }
      copy(destination: File) {
        if ((globalThis as Record<string, unknown>).__copyFails) {
          throw new Error('copy failed');
        }
        files.add(destination.uri);
      }
      write(bytes: Uint8Array) {
        writtenBytes.set(this.uri, bytes);
        files.add(this.uri);
      }
      delete() {
        files.delete(this.uri);
        deleted.push(this.uri);
      }
    }

    return {
      __esModule: true,
      Directory,
      File,
      Paths: { document: { uri: DOCUMENT } },
      __state: { files, created, deleted, writtenBytes },
    };
  },
  { virtual: true },
);

jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));

import {
  deletePhoto,
  isStoredPhoto,
  persistPhoto,
  persistPhotos,
  resetPhotoStoreForTests,
  cacheBlobBytes,
  getCachedBlobUri,
  readPhotoAsBlob,
} from '../photoStore';
import * as FileSystem from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Journal from '../syncJournal';

const state = (FileSystem as unknown as {
  __state: { files: Set<string>; created: string[]; deleted: string[]; writtenBytes: Map<string, Uint8Array> };
}).__state;

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

beforeEach(async () => {
  state.files.clear();
  state.created.length = 0;
  state.deleted.length = 0;
  state.writtenBytes.clear();
  delete (globalThis as Record<string, unknown>).__copyFails;
  resetPhotoStoreForTests();
  fetchMock.mockReset();
  await AsyncStorage.clear();
});

describe('persisting', () => {
  it('copies a cache photo into the document directory', async () => {
    const uri = await persistPhoto('file:///cache/IMG_1.jpg');
    // The whole point: what gets stored must survive a cache purge.
    expect(uri).toBe('file:///documents/photos/uuid-1.jpg');
    expect(state.files.has(uri)).toBe(true);
  });

  it('keeps the original extension', async () => {
    expect(await persistPhoto('file:///cache/IMG_1.PNG')).toMatch(/\.png$/);
  });

  it('defaults to .jpg when the URI has no extension', async () => {
    expect(await persistPhoto('file:///cache/abcdef')).toMatch(/\.jpg$/);
  });

  it('leaves a photo it already owns alone', async () => {
    // Re-copying on every save would fill the directory with
    // duplicates of the same image.
    const stored = 'file:///documents/photos/uuid-1.jpg';
    expect(await persistPhoto(stored)).toBe(stored);
  });

  it('returns the original rather than losing the photo when the copy fails', async () => {
    (globalThis as Record<string, unknown>).__copyFails = true;
    expect(await persistPhoto('file:///cache/IMG_1.jpg')).toBe('file:///cache/IMG_1.jpg');
  });

  it('keeps order when persisting several', async () => {
    const uris = await persistPhotos(['file:///cache/a.jpg', 'file:///cache/b.png']);
    expect(uris).toHaveLength(2);
    expect(uris[1]).toMatch(/\.png$/);
  });

  it('queues every persisted photo for blob upload', async () => {
    const uri = await persistPhoto('file:///cache/IMG_1.jpg');
    const pending = await Journal.listPendingBlobUploads();
    expect(pending.map((e) => e.localUri)).toEqual([uri]);
  });

  it('queues an already-owned photo too, idempotently', async () => {
    const stored = 'file:///documents/photos/uuid-1.jpg';
    await persistPhoto(stored);
    await persistPhoto(stored);
    const pending = await Journal.listPendingBlobUploads();
    expect(pending).toHaveLength(1);
  });
});

describe('deleting', () => {
  it('deletes a copy this app made', async () => {
    const uri = await persistPhoto('file:///cache/IMG_1.jpg');
    await deletePhoto(uri);
    expect(state.deleted).toEqual([uri]);
  });

  it("never touches a photo in the user's own library", async () => {
    // Removing an area's picture must not delete the original from
    // someone's camera roll.
    state.files.add('file:///camera-roll/IMG_9.jpg');
    await deletePhoto('file:///camera-roll/IMG_9.jpg');
    expect(state.deleted).toEqual([]);
    expect(state.files.has('file:///camera-roll/IMG_9.jpg')).toBe(true);
  });

  it('is untroubled by a file that is already gone', async () => {
    await expect(deletePhoto('file:///documents/photos/missing.jpg')).resolves.toBeUndefined();
  });
});

describe('ownership', () => {
  it('recognises its own copies', async () => {
    expect(isStoredPhoto('file:///documents/photos/uuid-1.jpg')).toBe(true);
    expect(isStoredPhoto('file:///cache/IMG_1.jpg')).toBe(false);
  });
});

describe('blob cache (sync)', () => {
  function fakeBlob(bytes: number[]): Blob {
    return {
      arrayBuffer: async () => new Uint8Array(bytes).buffer,
    } as unknown as Blob;
  }

  it('has nothing cached for a blob that was never downloaded', () => {
    expect(getCachedBlobUri('blob-1')).toBeNull();
  });

  it('writes downloaded bytes to durable storage, keyed by blobId', async () => {
    const uri = await cacheBlobBytes('blob-1', fakeBlob([1, 2, 3]));

    expect(uri).not.toBeNull();
    expect(state.writtenBytes.get(uri!)).toEqual(new Uint8Array([1, 2, 3]));
    expect(getCachedBlobUri('blob-1')).toBe(uri);
  });

  it('keeps blob downloads separate from this device’s own photo directory', async () => {
    const uri = await cacheBlobBytes('blob-1', fakeBlob([1]));
    expect(uri).toMatch(/blobs\//);
    expect(isStoredPhoto(uri!)).toBe(false);
  });

  it('reads a local photo file as a Blob for a raw PUT body', async () => {
    const fakeResponse = { blob: async () => ({ type: 'image/jpeg' }) };
    fetchMock.mockResolvedValue(fakeResponse);

    const blob = await readPhotoAsBlob('file:///documents/photos/uuid-1.jpg');

    expect(fetchMock).toHaveBeenCalledWith('file:///documents/photos/uuid-1.jpg');
    expect(blob).toEqual({ type: 'image/jpeg' });
  });
});

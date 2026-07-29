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
      __state: { files, created, deleted },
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
} from '../photoStore';
import * as FileSystem from 'expo-file-system';

const state = (FileSystem as unknown as {
  __state: { files: Set<string>; created: string[]; deleted: string[] };
}).__state;

beforeEach(() => {
  state.files.clear();
  state.created.length = 0;
  state.deleted.length = 0;
  delete (globalThis as Record<string, unknown>).__copyFails;
  resetPhotoStoreForTests();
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

jest.mock(
  'expo-image-manipulator',
  () => {
    // Dimensions the fake decoder reports; tests vary them.
    const state = { width: 1000, height: 800 };

    const saveAsync = jest.fn(async () => ({
      base64: 'CONVERTED',
      uri: 'file:///out.jpg',
    }));
    const renderAsync = jest.fn(async () => ({
      width: state.width,
      height: state.height,
      saveAsync,
    }));
    const context: Record<string, unknown> = { renderAsync };
    const resize = jest.fn(() => context);
    context.resize = resize;
    const manipulate = jest.fn(() => context);

    return {
      __esModule: true,
      ImageManipulator: { manipulate },
      SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
      __state: state,
      __mocks: { manipulate, renderAsync, saveAsync, resize },
    };
  },
  { virtual: true },
);

import { photoUriToPayload, resetPhotoModuleForTests } from '../photo';
import { ApiError } from '../errors';
import * as ImageManipulator from 'expo-image-manipulator';

const mod = ImageManipulator as unknown as {
  __state: { width: number; height: number };
  __mocks: {
    manipulate: jest.Mock;
    renderAsync: jest.Mock;
    saveAsync: jest.Mock;
    resize: jest.Mock;
  };
};
const m = mod.__mocks;

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

/** Minimal FileReader double — only used on the no-converter fallback. */
class FakeFileReader {
  result: string | null = null;
  error: unknown = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  static dataUrl = 'data:image/jpeg;base64,QUJD';
  static shouldFail = false;

  readAsDataURL(): void {
    setTimeout(() => {
      if (FakeFileReader.shouldFail) {
        this.error = new Error('read failed');
        this.onerror?.();
        return;
      }
      this.result = FakeFileReader.dataUrl;
      this.onload?.();
    }, 0);
  }
}
(global as unknown as { FileReader: unknown }).FileReader = FakeFileReader;

function mockBlob(type: string) {
  fetchMock.mockResolvedValue({ blob: async () => ({ type }) } as unknown as Response);
}

/** Simulate the native module being absent, forcing the fallback path. */
function withoutManipulator() {
  m.manipulate.mockImplementation(() => {
    throw new Error('native module missing');
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetPhotoModuleForTests();
  FakeFileReader.dataUrl = 'data:image/jpeg;base64,QUJD';
  FakeFileReader.shouldFail = false;
  mockBlob('image/jpeg');

  mod.__state.width = 1000;
  mod.__state.height = 800;
  m.saveAsync.mockResolvedValue({ base64: 'CONVERTED', uri: 'file:///out.jpg' });
  const context: Record<string, unknown> = { renderAsync: m.renderAsync };
  context.resize = m.resize;
  m.resize.mockReturnValue(context);
  m.manipulate.mockReturnValue(context);
  m.renderAsync.mockImplementation(async () => ({
    width: mod.__state.width,
    height: mod.__state.height,
    saveAsync: m.saveAsync,
  }));
});

describe('format handling', () => {
  it('converts HEIC — the iPhone default — instead of rejecting it', async () => {
    mockBlob('image/heic');

    await expect(photoUriToPayload('file:///IMG_0001.HEIC')).resolves.toEqual({
      photoBase64: 'CONVERTED',
      mediaType: 'image/jpeg',
    });
    expect(m.saveAsync).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'jpeg', base64: true }),
    );
  });

  it('re-encodes even a format the API accepts, so the size cap applies', async () => {
    // A stock phone JPEG is far over 2048 px; skipping the pipeline for
    // "already valid" formats would upload megabytes the server discards.
    mockBlob('image/jpeg');
    await photoUriToPayload('file:///photo.jpg');
    expect(m.manipulate).toHaveBeenCalledWith('file:///photo.jpg');
  });

  it('always sends JPEG, whatever went in', async () => {
    mockBlob('image/png');
    await expect(photoUriToPayload('file:///photo.png')).resolves.toMatchObject({
      mediaType: 'image/jpeg',
    });
  });
});

describe('downsizing', () => {
  it('shrinks a landscape photo by its width', async () => {
    mod.__state.width = 4032;
    mod.__state.height = 3024;

    await photoUriToPayload('file:///big.jpg');

    expect(m.resize).toHaveBeenCalledWith({ width: 2048 });
  });

  it('shrinks a portrait photo by its height', async () => {
    mod.__state.width = 3024;
    mod.__state.height = 4032;

    await photoUriToPayload('file:///tall.jpg');

    expect(m.resize).toHaveBeenCalledWith({ height: 2048 });
  });

  it('leaves a photo already within the limit alone', async () => {
    mod.__state.width = 1600;
    mod.__state.height = 1200;

    await photoUriToPayload('file:///small.jpg');

    // Upscaling would add bytes without adding detail.
    expect(m.resize).not.toHaveBeenCalled();
  });

  it('does not resize a photo exactly at the limit', async () => {
    mod.__state.width = 2048;
    mod.__state.height = 1536;

    await photoUriToPayload('file:///exact.jpg');

    expect(m.resize).not.toHaveBeenCalled();
  });

  it('decodes only once when resizing', async () => {
    mod.__state.width = 4032;
    mod.__state.height = 3024;

    await photoUriToPayload('file:///big.jpg');

    expect(m.manipulate).toHaveBeenCalledTimes(1);
  });
});

describe('failures', () => {
  it('reports a readable error when the image cannot be decoded', async () => {
    mockBlob('image/heic');
    m.renderAsync.mockRejectedValue(new Error('cannot decode'));
    withoutManipulatorFallbackBlob('image/heic');

    const error = (await photoUriToPayload('file:///photo.heic').catch(
      (e) => e,
    )) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('UnreadablePhoto');
    expect(error.message).toMatch(/Couldn't read this photo/);
  });

  it('reports a readable error when the converter returns no data', async () => {
    mockBlob('image/heic');
    m.saveAsync.mockResolvedValue({ uri: 'file:///out.jpg' });

    const error = (await photoUriToPayload('file:///photo.heic').catch(
      (e) => e,
    )) as ApiError;
    expect(error.code).toBe('UnreadablePhoto');
  });

  it('rejects a converted photo that is still over the 10 MB limit', async () => {
    m.saveAsync.mockResolvedValue({
      base64: 'A'.repeat(10 * 1024 * 1024 + 1),
      uri: 'file:///out.jpg',
    });

    const error = (await photoUriToPayload('file:///huge.jpg').catch(
      (e) => e,
    )) as ApiError;
    expect(error.code).toBe('PhotoTooLarge');
    expect(error.message).toMatch(/too large/i);
  });
});

/** Force the fallback path and give the blob a type. */
function withoutManipulatorFallbackBlob(type: string) {
  withoutManipulator();
  resetPhotoModuleForTests();
  mockBlob(type);
}

describe('fallback when the native module is missing', () => {
  beforeEach(() => {
    withoutManipulatorFallbackBlob('image/jpeg');
  });

  it('sends an accepted format as-is', async () => {
    await expect(photoUriToPayload('file:///photo.jpg')).resolves.toEqual({
      photoBase64: 'QUJD',
      mediaType: 'image/jpeg',
    });
  });

  it.each([
    ['file:///photo.jpg', 'image/jpeg'],
    ['file:///photo.PNG', 'image/png'],
    ['file:///photo.webp', 'image/webp'],
    ['file:///photo.gif', 'image/gif'],
  ])('falls back to the extension of %s', async (uri, expected) => {
    withoutManipulatorFallbackBlob('application/octet-stream');
    const payload = await photoUriToPayload(uri);
    expect(payload.mediaType).toBe(expected);
  });

  it('cannot rescue a HEIC without the converter', async () => {
    withoutManipulatorFallbackBlob('image/heic');
    const error = (await photoUriToPayload('file:///photo.heic').catch(
      (e) => e,
    )) as ApiError;
    expect(error.code).toBe('UnreadablePhoto');
  });

  it('enforces the size limit on the fallback path too', async () => {
    FakeFileReader.dataUrl = `data:image/jpeg;base64,${'A'.repeat(10 * 1024 * 1024 + 1)}`;
    const error = (await photoUriToPayload('file:///big.jpg').catch(
      (e) => e,
    )) as ApiError;
    expect(error.code).toBe('PhotoTooLarge');
  });

  it('propagates a read failure', async () => {
    FakeFileReader.shouldFail = true;
    await expect(photoUriToPayload('file:///photo.jpg')).rejects.toThrow('read failed');
  });
});

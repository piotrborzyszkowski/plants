jest.mock(
  'expo-image-manipulator',
  () => {
    const saveAsync = jest.fn(async () => ({ base64: 'CONVERTED', uri: 'file:///out.jpg' }));
    const renderAsync = jest.fn(async () => ({ saveAsync }));
    const manipulate = jest.fn(() => ({ renderAsync }));
    return {
      __esModule: true,
      ImageManipulator: { manipulate },
      SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
      __mocks: { manipulate, renderAsync, saveAsync },
    };
  },
  { virtual: true },
);

import { photoUriToPayload, resetPhotoModuleForTests } from '../photo';
import { ApiError } from '../errors';
import * as ImageManipulator from 'expo-image-manipulator';

const manipulatorMocks = (ImageManipulator as unknown as {
  __mocks: { manipulate: jest.Mock; renderAsync: jest.Mock; saveAsync: jest.Mock };
}).__mocks;

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

/** Minimal FileReader double — `readAsDataURL` is all photo.ts uses. */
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

/** Make `fetch(uri).blob()` yield a blob of the given type. */
function mockBlob(type: string) {
  fetchMock.mockResolvedValue({ blob: async () => ({ type }) } as unknown as Response);
}

beforeEach(() => {
  jest.clearAllMocks();
  FakeFileReader.dataUrl = 'data:image/jpeg;base64,QUJD';
  FakeFileReader.shouldFail = false;
  mockBlob('image/jpeg');
  resetPhotoModuleForTests();
  manipulatorMocks.saveAsync.mockResolvedValue({
    base64: 'CONVERTED',
    uri: 'file:///out.jpg',
  });
  manipulatorMocks.renderAsync.mockResolvedValue({
    saveAsync: manipulatorMocks.saveAsync,
  });
  manipulatorMocks.manipulate.mockReturnValue({
    renderAsync: manipulatorMocks.renderAsync,
  });
});

describe('photoUriToPayload', () => {
  it('returns raw base64 with no data: prefix', async () => {
    await expect(photoUriToPayload('file:///photo.jpg')).resolves.toEqual({
      photoBase64: 'QUJD',
      mediaType: 'image/jpeg',
    });
  });

  it.each(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])(
    'accepts %s from the blob',
    async (type) => {
      mockBlob(type);
      const payload = await photoUriToPayload('file:///photo');
      expect(payload.mediaType).toBe(type);
    },
  );

  it.each([
    ['file:///photo.jpg', 'image/jpeg'],
    ['file:///photo.jpeg', 'image/jpeg'],
    ['file:///photo.PNG', 'image/png'],
    ['file:///photo.webp', 'image/webp'],
    ['file:///photo.gif', 'image/gif'],
  ])('falls back to the extension of %s when the blob type is unusable', async (uri, expected) => {
    mockBlob('application/octet-stream');
    const payload = await photoUriToPayload(uri);
    expect(payload.mediaType).toBe(expected);
  });

  it('handles a query string on the URI', async () => {
    mockBlob('');
    const payload = await photoUriToPayload('https://host/photo.png?token=abc');
    expect(payload.mediaType).toBe('image/png');
  });

  it('converts HEIC — the iPhone default — instead of rejecting it', async () => {
    mockBlob('image/heic');

    await expect(photoUriToPayload('file:///IMG_0001.HEIC')).resolves.toEqual({
      photoBase64: 'CONVERTED',
      mediaType: 'image/jpeg',
    });
    expect(manipulatorMocks.manipulate).toHaveBeenCalledWith('file:///IMG_0001.HEIC');
    expect(manipulatorMocks.saveAsync).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'jpeg', base64: true }),
    );
  });

  it('converts anything else the API will not take', async () => {
    mockBlob('image/heif');
    await expect(photoUriToPayload('file:///photo.heif')).resolves.toMatchObject({
      mediaType: 'image/jpeg',
    });
  });

  it('does not re-encode a format the API already accepts', async () => {
    mockBlob('image/jpeg');
    await photoUriToPayload('file:///photo.jpg');
    expect(manipulatorMocks.manipulate).not.toHaveBeenCalled();
  });

  it('reports a readable error when conversion is impossible', async () => {
    mockBlob('image/heic');
    manipulatorMocks.renderAsync.mockRejectedValue(new Error('cannot decode'));

    const error = (await photoUriToPayload('file:///photo.heic').catch(
      (e) => e,
    )) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('UnreadablePhoto');
    // No jargon about whitelists — something the user can act on.
    expect(error.message).toMatch(/Couldn't read this photo/);
    expect(error.message).toMatch(/take a new photo/);
  });

  it('reports a readable error when the converter returns no data', async () => {
    mockBlob('image/heic');
    manipulatorMocks.saveAsync.mockResolvedValue({ uri: 'file:///out.jpg' });

    const error = (await photoUriToPayload('file:///photo.heic').catch(
      (e) => e,
    )) as ApiError;
    expect(error.code).toBe('UnreadablePhoto');
  });

  it('names the format as unknown when there is nothing to go on', async () => {
    mockBlob('');
    manipulatorMocks.renderAsync.mockRejectedValue(new Error('cannot decode'));
    const error = (await photoUriToPayload('file:///photo').catch((e) => e)) as ApiError;
    expect(error.message).toMatch(/unknown format/);
  });

  it('rejects a photo over the 10 MB encoded limit', async () => {
    const oversized = 'A'.repeat(10 * 1024 * 1024 + 1);
    FakeFileReader.dataUrl = `data:image/jpeg;base64,${oversized}`;

    const error = (await photoUriToPayload('file:///big.jpg').catch(
      (e) => e,
    )) as ApiError;
    expect(error.status).toBe(400);
    expect(error.code).toBe('PhotoTooLarge');
    expect(error.message).toMatch(/too large/i);
  });

  it('propagates a read failure', async () => {
    FakeFileReader.shouldFail = true;
    await expect(photoUriToPayload('file:///photo.jpg')).rejects.toThrow('read failed');
  });
});

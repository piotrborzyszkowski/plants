import { photoUriToPayload } from '../photo';
import { ApiError } from '../errors';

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

  it('rejects an image type the API will not accept', async () => {
    mockBlob('image/heic');
    const error = (await photoUriToPayload('file:///photo.heic').catch(
      (e) => e,
    )) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.message).toMatch(/Unsupported image type "image\/heic"/);
  });

  it('names the type as unknown when there is nothing to go on', async () => {
    mockBlob('');
    const error = (await photoUriToPayload('file:///photo').catch((e) => e)) as ApiError;
    expect(error.message).toMatch(/"unknown"/);
  });

  it('rejects a photo over the 10 MB encoded limit', async () => {
    const oversized = 'A'.repeat(10 * 1024 * 1024 + 1);
    FakeFileReader.dataUrl = `data:image/jpeg;base64,${oversized}`;

    const error = (await photoUriToPayload('file:///big.jpg').catch(
      (e) => e,
    )) as ApiError;
    expect(error.status).toBe(400);
    expect(error.message).toMatch(/too large/i);
  });

  it('propagates a read failure', async () => {
    FakeFileReader.shouldFail = true;
    await expect(photoUriToPayload('file:///photo.jpg')).rejects.toThrow('read failed');
  });
});

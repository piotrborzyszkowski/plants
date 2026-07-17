/**
 * Photo helpers for the AI endpoints.
 *
 * The API takes photos as **raw base64** in the JSON body (`photoBase64`,
 * no `data:` prefix) together with a `mediaType` from a fixed whitelist.
 * `photoBase64` may be at most 10 MB (the full request body at most 15 MB).
 */

import { ApiError } from './errors';

export type PhotoMediaType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif';

const MEDIA_TYPE_WHITELIST: PhotoMediaType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

/** Server limit on the base64 string length (10 MB). */
const MAX_PHOTO_BASE64_BYTES = 10 * 1024 * 1024;

export interface PhotoPayload {
  /** Raw base64 (no `data:` prefix). */
  photoBase64: string;
  mediaType: PhotoMediaType;
}

function mediaTypeFromUri(uri: string): PhotoMediaType | null {
  const match = /\.(\w+)(\?.*)?$/.exec(uri);
  switch (match?.[1]?.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    default:
      return null;
  }
}

/**
 * Read a local photo URI (camera / image picker) into the payload shape
 * the AI endpoints expect.
 *
 * @throws ApiError(400) when the encoded photo exceeds the 10 MB limit or
 *   the image type is not accepted by the API.
 */
export async function photoUriToPayload(uri: string): Promise<PhotoPayload> {
  const blobResponse = await fetch(uri);
  const blob = await blobResponse.blob();

  const blobType = blob.type as PhotoMediaType;
  const mediaType = MEDIA_TYPE_WHITELIST.includes(blobType)
    ? blobType
    : mediaTypeFromUri(uri);
  if (!mediaType) {
    throw new ApiError(
      400,
      `Unsupported image type "${blob.type || 'unknown'}" — use JPEG, PNG, WebP or GIF`,
    );
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read photo'));
    reader.readAsDataURL(blob);
  });

  // readAsDataURL yields "data:<mime>;base64,<payload>" — the API wants
  // only the payload.
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);

  if (base64.length > MAX_PHOTO_BASE64_BYTES) {
    throw new ApiError(400, 'Photo is too large (over 10 MB encoded) — resize it first');
  }

  return { photoBase64: base64, mediaType };
}

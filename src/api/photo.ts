/**
 * Photo helpers for the AI endpoints.
 *
 * The API takes photos as **raw base64** in the JSON body (`photoBase64`,
 * no `data:` prefix) together with a `mediaType` from a fixed whitelist.
 * `photoBase64` may be at most 10 MB (the full request body at most 15 MB).
 *
 * iPhones shoot HEIC by default and the whitelist has no room for it, so
 * anything the API won't take is re-encoded to JPEG on the device before
 * being given up on — see `transcodeToJpeg`.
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
 * JPEG quality used when re-encoding. Matches the capture screen's own
 * setting, so a converted photo is no softer than a captured one.
 */
const TRANSCODE_QUALITY = 0.8;

type ImageManipulatorModule = typeof import('expo-image-manipulator');

let manipulatorModule: ImageManipulatorModule | null | undefined;

/**
 * Load expo-image-manipulator lazily.
 *
 * Resolved on demand and cached, following the same pattern the capture
 * screen uses for expo-camera: the native module can be absent from a
 * host app that predates this dependency, and a missing converter should
 * degrade to the old "unsupported type" error rather than crash on
 * import.
 */
function loadManipulator(): ImageManipulatorModule | null {
  if (manipulatorModule === undefined) {
    try {
      manipulatorModule = require('expo-image-manipulator') as ImageManipulatorModule;
    } catch {
      manipulatorModule = null;
    }
  }
  return manipulatorModule;
}

/** Reset the cached module lookup. Test seam. */
export function resetPhotoModuleForTests(): void {
  manipulatorModule = undefined;
}

/**
 * Re-encode an image the API won't accept into JPEG, which it will.
 *
 * The platform decoder handles HEIC/HEIF (and anything else it knows),
 * so this covers the default iPhone camera format without asking the
 * user to change a system setting.
 *
 * @returns the JPEG payload, or `null` when conversion isn't possible —
 *   the caller then reports the original unsupported-type error.
 */
async function transcodeToJpeg(uri: string): Promise<PhotoPayload | null> {
  const manipulator = loadManipulator();
  if (!manipulator) return null;

  try {
    const rendered = await manipulator.ImageManipulator.manipulate(uri).renderAsync();
    const result = await rendered.saveAsync({
      format: manipulator.SaveFormat.JPEG,
      compress: TRANSCODE_QUALITY,
      base64: true,
    });
    return result.base64
      ? { photoBase64: result.base64, mediaType: 'image/jpeg' }
      : null;
  } catch {
    // Undecodable, out of memory, or a native module that isn't really
    // there. Either way there is no JPEG to send.
    return null;
  }
}

/**
 * Read a local photo URI (camera / image picker) into the payload shape
 * the AI endpoints expect. Formats the API doesn't accept — notably
 * HEIC — are converted to JPEG first.
 *
 * @throws ApiError(400) when the encoded photo exceeds the 10 MB limit or
 *   the image cannot be converted into a type the API accepts.
 */
export async function photoUriToPayload(uri: string): Promise<PhotoPayload> {
  const blobResponse = await fetch(uri);
  const blob = await blobResponse.blob();

  const blobType = blob.type as PhotoMediaType;
  const mediaType = MEDIA_TYPE_WHITELIST.includes(blobType)
    ? blobType
    : mediaTypeFromUri(uri);
  if (!mediaType) {
    // Not a format the API takes — HEIC from an iPhone, most often.
    // Convert rather than reject: the photo itself is perfectly good.
    const converted = await transcodeToJpeg(uri);
    if (converted) return converted;

    throw new ApiError(
      400,
      `Couldn't read this photo (${blob.type || 'unknown format'}). ` +
        'Try a different one, or take a new photo.',
      { code: 'UnreadablePhoto' },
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
    throw new ApiError(
      400,
      'That photo is too large. Try taking a new one, or pick a smaller file.',
      { code: 'PhotoTooLarge' },
    );
  }

  return { photoBase64: base64, mediaType };
}

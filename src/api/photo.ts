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

/**
 * Longest edge sent to the API.
 *
 * The server downsizes to 2048 anyway, so anything larger is pure upload
 * cost: a 4032x3024 phone photo is roughly 10 MB against 1.2 MB at this
 * size, and that difference is the user's time and mobile data. Also
 * keeps almost everything under the 10 MB encoded limit.
 */
const MAX_EDGE_PX = 2048;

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
 * Decode an image and re-encode it as a JPEG the API will accept, no
 * larger than {@link MAX_EDGE_PX} on its longest edge.
 *
 * This is both the format fix and the size fix. The platform decoder
 * handles HEIC/HEIF (the default iPhone camera format) along with
 * anything else it knows, so the user never has to change a system
 * setting; and downsizing here is what keeps uploads small.
 *
 * Only shrinks — a photo already within the limit keeps its dimensions,
 * since upscaling would add bytes without adding detail.
 *
 * @returns the JPEG payload, or `null` when conversion isn't possible —
 *   the caller then reports an unreadable-photo error.
 */
async function transcodeToJpeg(uri: string): Promise<PhotoPayload | null> {
  const manipulator = loadManipulator();
  if (!manipulator) return null;

  try {
    const context = manipulator.ImageManipulator.manipulate(uri);
    // Dimensions are only known once decoded, so resizing is a second
    // pass over the same context rather than a blind guess — and reusing
    // the context avoids decoding the image twice.
    const decoded = await context.renderAsync();
    const longestEdge = Math.max(decoded.width, decoded.height);

    const rendered =
      longestEdge > MAX_EDGE_PX
        ? await context
            // Constrain the longer edge and let the other follow, so the
            // aspect ratio is preserved either way round.
            .resize(
              decoded.width >= decoded.height
                ? { width: MAX_EDGE_PX }
                : { height: MAX_EDGE_PX },
            )
            .renderAsync()
        : decoded;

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
function ensureWithinLimit(payload: PhotoPayload): PhotoPayload {
  if (payload.photoBase64.length > MAX_PHOTO_BASE64_BYTES) {
    throw new ApiError(
      400,
      'That photo is too large. Try taking a new one, or pick a smaller file.',
      { code: 'PhotoTooLarge' },
    );
  }
  return payload;
}

export async function photoUriToPayload(uri: string): Promise<PhotoPayload> {
  // Preferred path for every photo, not just the ones the API would
  // reject: one decode fixes the format (HEIC) and enforces the size cap
  // together. A stock phone photo is well over 2048 px, so skipping this
  // for already-accepted formats would upload several megabytes the
  // server only throws away.
  const converted = await transcodeToJpeg(uri);
  if (converted) return ensureWithinLimit(converted);

  // No converter on this platform. Fall back to sending the file as it
  // is, which only works when it is already a format the API accepts.
  const blobResponse = await fetch(uri);
  const blob = await blobResponse.blob();

  const blobType = blob.type as PhotoMediaType;
  const mediaType = MEDIA_TYPE_WHITELIST.includes(blobType)
    ? blobType
    : mediaTypeFromUri(uri);
  if (!mediaType) {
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

  return ensureWithinLimit({ photoBase64: base64, mediaType });
}

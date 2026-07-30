/**
 * Downscale a local photo to a file ready for `PUT`ing to a blob slot.
 *
 * A sibling of `src/api/photo.ts`'s `transcodeToJpeg`, not a reuse of it:
 * that one exists for the AI endpoints, which take raw base64 in a JSON
 * body; this one needs a **file** to hand `photoStore.readPhotoAsBlob` for
 * a binary `PUT`, and re-encoding to base64 first would only throw away
 * bytes decoding it back.
 */

export interface DownscaledPhoto {
  /** Local file URI of the downscaled JPEG. */
  uri: string;
  contentType: 'image/jpeg';
}

/**
 * Longest edge sent to the blob endpoint.
 *
 * Matches the AI endpoints' own downscale box (handoff §9: "the AI
 * endpoints already downscale to a 2048 px box, so matching that is
 * reasonable") — one size the rest of the app already assumes photos
 * arrive at.
 */
const MAX_EDGE_PX = 2048;
const JPEG_QUALITY = 0.8;

type ImageManipulatorModule = typeof import('expo-image-manipulator');

let manipulatorModule: ImageManipulatorModule | null | undefined;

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
export function resetDownscaleModuleForTests(): void {
  manipulatorModule = undefined;
}

/**
 * Downscale (never upscale) a photo to a JPEG file no larger than
 * {@link MAX_EDGE_PX} on its longest edge.
 *
 * @returns the downscaled file, or `null` when no manipulator is
 *   available (web, or a host app missing the native module) — the
 *   caller then falls back to uploading the original file as-is.
 */
export async function downscaleForUpload(uri: string): Promise<DownscaledPhoto | null> {
  const manipulator = loadManipulator();
  if (!manipulator) return null;

  try {
    const context = manipulator.ImageManipulator.manipulate(uri);
    const decoded = await context.renderAsync();
    const longestEdge = Math.max(decoded.width, decoded.height);

    const rendered =
      longestEdge > MAX_EDGE_PX
        ? await context
            .resize(
              decoded.width >= decoded.height
                ? { width: MAX_EDGE_PX }
                : { height: MAX_EDGE_PX },
            )
            .renderAsync()
        : decoded;

    const result = await rendered.saveAsync({
      format: manipulator.SaveFormat.JPEG,
      compress: JPEG_QUALITY,
    });
    return { uri: result.uri, contentType: 'image/jpeg' };
  } catch (error) {
    console.warn('[sync] Could not downscale a photo for upload:', error);
    return null;
  }
}

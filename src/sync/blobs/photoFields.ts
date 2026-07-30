/**
 * `photoBlobIds` — the wire-only field that lets a plant or area reference
 * uploaded photos (handoff §9). It never lives on the local `Area`/`Plant`
 * model; it is computed from the upload queue on the way out, and
 * resolved to a locally-cached file (downloading it if necessary) on the
 * way in. Kept out of `mapping/area.ts` and `mapping/plant.ts` because
 * those codecs are plain, synchronous field mapping — resolving a blob
 * needs storage reads and, on a miss, a network fetch.
 *
 * `resolve*PhotoBlobIds` is deliberately side-effect-free: it returns
 * which blobIds still need downloading rather than kicking the download
 * off itself. The engine (`applyPulledEntities`) starts the actual
 * background reconciliation only *after* its own write for this pull has
 * committed — starting it any earlier would race the two writes: nothing
 * stops a (mocked, or simply fast) download from finishing and patching
 * the entity before the pull's own outer write lands, which would then
 * clobber the fix with the pre-resolution snapshot the instant it caught
 * up. Real network latency usually makes that window enormous, but nothing
 * about the architecture guaranteed it, so the two writes are ordered
 * explicitly instead.
 */
import type { Area, Plant } from '../../models';
import * as Journal from '../../storage/syncJournal';
import { getCachedBlobUri } from '../../storage/photoStore';
import { applyRemoteAreas, getAllAreas } from '../../storage/areaRepository';
import { applyRemotePlants, getAllPlants } from '../../storage/plantRepository';
import { ensureBlobDownloaded } from '../blobQueue';
import { notifyRemoteApplied } from '../remoteAppliedBus';

export interface Resolved<T> {
  entity: T;
  /** blobIds that resolved to nothing locally yet and still need downloading. */
  pendingBlobIds: string[];
}

/**
 * Resolve one blobId to a local file, without ever downloading a photo
 * this device already has. Checked in order:
 *  1. **This device uploaded it** — its own file, from the upload queue.
 *     Otherwise a pull that merely echoes this device's own push (a
 *     lost-response retry, or another field changing on the same entity)
 *     would either re-download bytes already on disk, or — worse —
 *     briefly lose the photo reference entirely, since nothing would be
 *     in the *download* cache for a blob this device only ever uploaded.
 *  2. **Already downloaded** — the display cache.
 *  3. **Neither** — report it as pending; the caller decides what to show
 *     meanwhile and when to actually fetch it.
 */
async function resolveLocalUri(blobId: string): Promise<string | null> {
  const own = await Journal.getUriForBlobId(blobId);
  if (own) return own;
  return getCachedBlobUri(blobId);
}

// ──────────────────────── Area ───────────────────────────────────

export async function attachAreaPhotoBlobIds(
  wireData: Record<string, unknown>,
  area: Area,
): Promise<Record<string, unknown>> {
  if (!area.photoUri) return wireData;
  const blobId = await Journal.getBlobIdForUri(area.photoUri);
  // Not yet uploaded — never reference a blob before it exists remotely.
  if (!blobId) return wireData;
  return { ...wireData, photoBlobIds: [blobId] };
}

export async function resolveAreaPhotoBlobIds(
  area: Area,
  wireData: Record<string, unknown>,
): Promise<Resolved<Area>> {
  const blobIds = wireData.photoBlobIds as string[] | undefined;
  if (!blobIds?.length) return { entity: area, pendingBlobIds: [] };

  const local = await resolveLocalUri(blobIds[0]);
  if (local) return { entity: { ...area, photoUri: local }, pendingBlobIds: [] };
  return { entity: area, pendingBlobIds: [blobIds[0]] };
}

/** Download a pending area photo and patch it in, once the pull that found it has already committed. */
export async function reconcileAreaPhoto(areaId: string, blobId: string): Promise<void> {
  const uri = await ensureBlobDownloaded(blobId);
  if (!uri) return;
  const current = (await getAllAreas()).find((a) => a.id === areaId);
  if (!current) return; // deleted locally in the meantime
  await applyRemoteAreas([{ id: areaId, deleted: false, data: { ...current, photoUri: uri } }]);
  notifyRemoteApplied(['area']);
}

// ──────────────────────── Plant ──────────────────────────────────

export async function attachPlantPhotoBlobIds(
  wireData: Record<string, unknown>,
  plant: Plant,
): Promise<Record<string, unknown>> {
  if (plant.photoUris.length === 0) return wireData;
  const blobIds: string[] = [];
  for (const uri of plant.photoUris) {
    const blobId = await Journal.getBlobIdForUri(uri);
    if (blobId) blobIds.push(blobId);
  }
  if (blobIds.length === 0) return wireData;
  return { ...wireData, photoBlobIds: blobIds };
}

export async function resolvePlantPhotoBlobIds(
  plant: Plant,
  wireData: Record<string, unknown>,
): Promise<Resolved<Plant>> {
  const blobIds = wireData.photoBlobIds as string[] | undefined;
  if (!blobIds?.length) return { entity: plant, pendingBlobIds: [] };

  const resolvedUris: string[] = [];
  const pendingBlobIds: string[] = [];
  for (const blobId of blobIds) {
    const local = await resolveLocalUri(blobId);
    if (local) resolvedUris.push(local);
    else pendingBlobIds.push(blobId);
  }

  const entity = resolvedUris.length > 0 ? { ...plant, photoUris: resolvedUris } : plant;
  return { entity, pendingBlobIds };
}

/** Download pending plant photos and patch them in, once the pull that found them has already committed. */
export async function reconcilePlantPhotos(plantId: string, blobIds: string[]): Promise<void> {
  const downloaded = await Promise.all(blobIds.map((id) => ensureBlobDownloaded(id)));
  const newlyCached = downloaded.filter((uri): uri is string => uri !== null);
  if (newlyCached.length === 0) return;
  const current = (await getAllPlants()).find((p) => p.id === plantId);
  if (!current) return; // deleted locally in the meantime
  await applyRemotePlants([
    { id: plantId, deleted: false, data: { ...current, photoUris: [...current.photoUris, ...newlyCached] } },
  ]);
  notifyRemoteApplied(['plant']);
}

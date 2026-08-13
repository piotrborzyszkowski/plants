/**
 * `Plant` ↔ wire `plant`.
 *
 * Two local fields collide with the server's mirrored vocabulary and must
 * be translated rather than passed through (docs/SYNC_PLAN.md §2.1):
 *
 * - `status`: local `PLANNED | EXISTING` ↔ wire `planned | planted | removed`.
 *   A pulled `removed` (only reachable via `POST /v2/plants/:id/mark-*`)
 *   maps to `EXISTING` — Alpha1 has no local "removed" status.
 * - `species`: free text, kept under the private key `speciesName`.
 *   The mirrored `speciesId` is a catalog FK the CRUD routes validate —
 *   this codec never writes to it. If a real catalog id ever lands there
 *   (via the CRUD API), it survives untouched in the unknown-fields bag
 *   rather than being overwritten with our free text or with null.
 *
 * **`photoUris` deliberately never appears here** — a local file path is
 * meaningful only on the device that captured it, so sending it over the
 * wire would just hand every other device a broken reference. The wire's
 * photo channel is `photoBlobIds`, attached and resolved by
 * `sync/blobs/photoFields.ts`, which runs after this codec on both sides.
 *
 * **`voiceNoteUris` never appears here either, for a different reason**:
 * the blob endpoint only accepts `image/*` (handoff §9), so voice notes
 * cannot sync at all in any form yet. They stay device-local; a plant
 * pulled from another device simply has none.
 */
import type { Plant } from '../../models';
import { PlantStatus } from '../../models';
import { attachUnknownFields, readUnknownFields, splitWireData } from './shared';

const KNOWN_KEYS = [
  'nickname',
  'notes',
  'areaId',
  'status',
  'plantedAt',
  'speciesName',
  'quantityMode',
  'quantity',
  'careOverrides',
  'care',
  'identity',
  'createdAt',
  'updatedAt',
] as const;

function statusToWire(status: PlantStatus): string {
  return status === PlantStatus.PLANNED ? 'planned' : 'planted';
}

function statusFromWire(status: unknown): PlantStatus {
  if (status === 'planned') return PlantStatus.PLANNED;
  if (status === 'removed') {
    // Alpha1 has no local "removed" status — logged so a translation gap
    // is visible rather than silently collapsed.
    console.warn('[sync] plant pulled with wire status "removed"; mapping to EXISTING');
  }
  return PlantStatus.EXISTING;
}

export function plantToWire(plant: Plant): Record<string, unknown> {
  return {
    ...readUnknownFields(plant),
    nickname: plant.name,
    notes: plant.notes,
    areaId: plant.areaId,
    status: statusToWire(plant.status),
    plantedAt: plant.plantedAt,
    speciesName: plant.species,
    quantityMode: plant.quantityMode,
    quantity: plant.quantity,
    careOverrides: plant.careOverrides ?? null,
    care: plant.care ?? null,
    identity: plant.identity ?? null,
    createdAt: plant.createdAt,
    updatedAt: plant.updatedAt,
  };
}

export function plantFromWire(id: string, data: Record<string, unknown>): Plant {
  const { known, rest } = splitWireData(data, KNOWN_KEYS);
  const plant: Plant = {
    id,
    name: (known.nickname as string) ?? '',
    species: (known.speciesName as string) ?? '',
    status: statusFromWire(known.status),
    areaId: (known.areaId as string | null) ?? null,
    notes: (known.notes as string) ?? '',
    quantityMode: (known.quantityMode as Plant['quantityMode']) ?? 'single',
    quantity: (known.quantity as number | null) ?? null,
    plantedAt: (known.plantedAt as string | null) ?? null,
    // Never carried over the wire — see the module doc. `photoUris` is
    // set by `resolvePlantPhotoBlobIds` when `photoBlobIds` resolves to
    // cached local files; `voiceNoteUris` stays empty everywhere but the
    // device that recorded them.
    photoUris: [],
    voiceNoteUris: [],
    createdAt: (known.createdAt as string) ?? new Date().toISOString(),
    updatedAt: (known.updatedAt as string) ?? new Date().toISOString(),
    ...(known.careOverrides ? { careOverrides: known.careOverrides as Plant['careOverrides'] } : {}),
    ...(known.care ? { care: known.care as Plant['care'] } : {}),
    ...(known.identity ? { identity: known.identity as Plant['identity'] } : {}),
  };
  return attachUnknownFields(plant, rest);
}

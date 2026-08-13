/**
 * `Area` ↔ wire `area`.
 *
 * `name` and `description` are the fields the sync contract mirrors onto
 * `/v2/areas`. `locationId` / `conditions` / timestamps are ours alone and
 * travel as plain `data` keys the CRUD routes never look at. The server's
 * own mirrored `soilType` / `phMin` / `phMax` / `lightCondition` /
 * `isArchived` — fields our local model has no concept of — fall into the
 * unknown-fields bag automatically and round-trip untouched rather than
 * being silently dropped.
 *
 * **`photoUri` deliberately never appears here.** It's a local file path —
 * meaningful on this device's filesystem and nowhere else — so sending it
 * over the wire would just hand every other device a broken reference.
 * The wire's photo channel is `photoBlobIds`, attached and resolved by
 * `sync/blobs/photoFields.ts`, which runs after this codec on both sides.
 */
import type { Area } from '../../models';
import { attachUnknownFields, readUnknownFields, splitWireData } from './shared';

const KNOWN_KEYS = ['name', 'description', 'locationId', 'conditions', 'createdAt', 'updatedAt'] as const;

export function areaToWire(area: Area): Record<string, unknown> {
  return {
    ...readUnknownFields(area),
    name: area.name,
    description: area.description,
    locationId: area.locationId ?? null,
    conditions: area.conditions ?? null,
    createdAt: area.createdAt,
    updatedAt: area.updatedAt,
  };
}

export function areaFromWire(id: string, data: Record<string, unknown>): Area {
  const { known, rest } = splitWireData(data, KNOWN_KEYS);
  const area: Area = {
    id,
    name: (known.name as string) ?? '',
    description: (known.description as string) ?? '',
    // Never carried over the wire — see the module doc. Set by
    // `resolveAreaPhotoBlobIds` when `photoBlobIds` resolves to a cached
    // local file; otherwise this device has no photo for this area yet.
    photoUri: null,
    createdAt: (known.createdAt as string) ?? new Date().toISOString(),
    updatedAt: (known.updatedAt as string) ?? new Date().toISOString(),
    ...(known.locationId ? { locationId: known.locationId as string } : {}),
    ...(known.conditions ? { conditions: known.conditions as Area['conditions'] } : {}),
  };
  return attachUnknownFields(area, rest);
}

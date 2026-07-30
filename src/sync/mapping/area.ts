/**
 * `Area` ↔ wire `area`.
 *
 * `name` and `description` are the fields the sync contract mirrors onto
 * `/v2/areas`. Everything else our local `Area` carries (`locationId`,
 * `photoUri`, `conditions`, timestamps) is ours alone and travels as plain
 * `data` keys the CRUD routes never look at. The server's own mirrored
 * `soilType` / `phMin` / `phMax` / `lightCondition` / `isArchived` — fields
 * our local model has no concept of — fall into the unknown-fields bag
 * automatically and round-trip untouched rather than being silently
 * dropped.
 */
import type { Area } from '../../models';
import { attachUnknownFields, readUnknownFields, splitWireData } from './shared';

const KNOWN_KEYS = [
  'name',
  'description',
  'locationId',
  'photoUri',
  'conditions',
  'createdAt',
  'updatedAt',
] as const;

export function areaToWire(area: Area): Record<string, unknown> {
  return {
    ...readUnknownFields(area),
    name: area.name,
    description: area.description,
    locationId: area.locationId ?? null,
    photoUri: area.photoUri,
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
    photoUri: (known.photoUri as string | null) ?? null,
    createdAt: (known.createdAt as string) ?? new Date().toISOString(),
    updatedAt: (known.updatedAt as string) ?? new Date().toISOString(),
    ...(known.locationId ? { locationId: known.locationId as string } : {}),
    ...(known.conditions ? { conditions: known.conditions as Area['conditions'] } : {}),
  };
  return attachUnknownFields(area, rest);
}

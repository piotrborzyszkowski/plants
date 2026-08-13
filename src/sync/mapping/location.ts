/**
 * `Location` ↔ wire `location`.
 *
 * A custom type outside the server's mirrored vocabulary (garden/area/plant),
 * so per the contract it round-trips verbatim — no field is ours alone vs.
 * shared, so a plain spread both ways is the whole codec, and unknown-key
 * preservation falls out for free: any key this build doesn't declare on
 * `Location` still travels along as an extra own-property.
 */
import type { Location } from '../../models';

export function locationToWire(location: Location): Record<string, unknown> {
  const { id: _id, ...rest } = location;
  return { ...rest };
}

export function locationFromWire(id: string, data: Record<string, unknown>): Location {
  return { id, ...data } as Location;
}

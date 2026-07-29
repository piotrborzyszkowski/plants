/**
 * An area's own conditions, as the suggest endpoint's `placement`.
 *
 * A spot's facts — how much sun it gets, which direction that sun comes
 * from, how far it is from the window — belong to the *place*, so they
 * are asked once on the area and sent with every suggestion for it. Free
 * text still says what the user wants; this says what the spot is.
 *
 * Two contract rules shape everything here (AI contract §5.2):
 *
 * - **A branch is required-iff.** An indoor placement without
 *   `windowDistance`, or an outdoor one without `sunDirection`, is a 400
 *   — not a field the server quietly ignores. A half-filled area
 *   therefore sends **no** placement rather than an invalid one.
 * - **Setting conflicts are fatal, not merged.** If the area is indoor
 *   while the user's stored conditions are outdoor, sending both is a
 *   400. The placement wins, because it describes the actual spot, and
 *   the stored conditions are dropped from that request.
 */

import type { AreaConditions } from '../models';
import type { LocalConditions, SuggestPlacement } from '../api';

/**
 * Fields the contract requires before a branch can be sent.
 *
 * Direction is **not** among them: `sunDirection` is optional, because
 * plenty of people can't say where their light comes from and the sun
 * hours carry most of the signal anyway. It is still worth asking for —
 * it just must not block a request.
 */
const REQUIRED_FIELDS: Record<AreaConditions['setting'], Array<keyof AreaConditions>> = {
  outdoor: ['directSunHours'],
  indoor: ['directSunHours', 'windowDistance'],
};

/** Short labels for the fields, for prompting the user. */
export const PLACEMENT_FIELD_LABEL: Record<string, string> = {
  directSunHours: 'hours of direct sun',
  sunDirection: 'which direction its sun comes from',
  windowDistance: 'distance from the window',
};

/**
 * Which required fields this area is still missing.
 *
 * Empty means a placement can be built. Used to ask for exactly the
 * missing answers, rather than presenting the whole form again.
 */
export function missingPlacementFields(
  conditions?: AreaConditions | null,
): Array<keyof AreaConditions> {
  if (!conditions) return [];
  return REQUIRED_FIELDS[conditions.setting].filter((field) => {
    // 0 hours of sun is an answer — a deep-shade corner — so emptiness
    // has to be tested rather than truthiness.
    return conditions[field] == null;
  });
}

/** True when the area has enough filled in to describe itself to the API. */
export function hasCompletePlacement(conditions?: AreaConditions | null): boolean {
  return !!conditions && missingPlacementFields(conditions).length === 0;
}

/**
 * The area's conditions as a `placement`, or `null` when they are absent
 * or incomplete.
 */
export function areaToPlacement(
  conditions?: AreaConditions | null,
): SuggestPlacement | null {
  if (!hasCompletePlacement(conditions) || !conditions) return null;

  if (conditions.setting === 'indoor') {
    return {
      indoor: {
        windowDistance: conditions.windowDistance!,
        directSunHours: conditions.directSunHours!,
        ...(conditions.windowDirection
          ? { windowDirection: conditions.windowDirection }
          : {}),
      },
    };
  }

  return {
    outdoor: {
      directSunHours: conditions.directSunHours!,
      ...(conditions.sunDirection ? { sunDirection: conditions.sunDirection } : {}),
      ...(conditions.wind ? { windOverride: conditions.wind } : {}),
      ...(conditions.availableWidthCm
        ? { availableWidthCm: conditions.availableWidthCm }
        : {}),
      ...(conditions.availableHeightCm
        ? { availableHeightCm: conditions.availableHeightCm }
        : {}),
    },
  };
}

/**
 * A placement the API worked out, as the area stores it.
 *
 * The inverse of {@link areaToPlacement}, for the describe-this-spot
 * flow: `interpret-location` answers in the contract's shape, and the
 * area keeps its own. Fields the placement doesn't carry are left out
 * rather than defaulted — an absent direction is unknown, not north.
 */
export function placementToAreaConditions(
  placement: SuggestPlacement,
): AreaConditions | null {
  if (placement.outdoor) {
    const { outdoor } = placement;
    return {
      setting: 'outdoor',
      directSunHours: outdoor.directSunHours,
      ...(outdoor.sunDirection ? { sunDirection: outdoor.sunDirection } : {}),
      ...(outdoor.windOverride ? { wind: outdoor.windOverride } : {}),
      ...(outdoor.availableWidthCm
        ? { availableWidthCm: outdoor.availableWidthCm }
        : {}),
      ...(outdoor.availableHeightCm
        ? { availableHeightCm: outdoor.availableHeightCm }
        : {}),
    };
  }

  if (placement.indoor) {
    const { indoor } = placement;
    return {
      setting: 'indoor',
      directSunHours: indoor.directSunHours,
      windowDistance: indoor.windowDistance,
      ...(indoor.windowDirection ? { windowDirection: indoor.windowDirection } : {}),
    };
  }

  return null;
}

/**
 * Whether the area's setting contradicts the user's stored conditions.
 *
 * A balcony is outdoor even for someone whose general conditions are
 * indoor. Sending both branches is a 400, so the caller drops the
 * stored conditions for that request.
 */
export function settingsConflict(
  areaConditions?: AreaConditions | null,
  localConditions?: LocalConditions | null,
): boolean {
  if (!areaConditions || !localConditions) return false;
  return areaConditions.setting !== localConditions.setting;
}

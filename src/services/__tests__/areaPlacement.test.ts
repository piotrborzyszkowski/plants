import {
  areaToPlacement,
  hasCompletePlacement,
  missingPlacementFields,
  placementToAreaConditions,
  settingsConflict,
} from '../areaPlacement';
import type { AreaConditions } from '../../models';
import type { LocalConditions } from '../../api';

const OUTDOOR_COMPLETE: AreaConditions = {
  setting: 'outdoor',
  directSunHours: 6,
  sunDirection: 'SW',
};

const INDOOR_COMPLETE: AreaConditions = {
  setting: 'indoor',
  directSunHours: 2,
  windowDistance: 'within_1m',
};

describe('completeness', () => {
  it('names the fields an outdoor spot is still missing', () => {
    // Sun direction is not required — the contract made it optional,
    // and plenty of people cannot say where their light comes from.
    expect(missingPlacementFields({ setting: 'outdoor' })).toEqual(['directSunHours']);
  });

  it('does not hold a request back for a missing sun direction', () => {
    expect(hasCompletePlacement({ setting: 'outdoor', directSunHours: 6 })).toBe(true);
  });

  it('names the fields an indoor spot is still missing', () => {
    expect(missingPlacementFields({ setting: 'indoor' })).toEqual([
      'directSunHours',
      'windowDistance',
    ]);
  });

  it('treats zero hours of sun as an answer, not a blank', () => {
    // A deep-shade corner is a real spot, and the plants that suit it
    // are exactly the ones this question exists to find.
    expect(
      missingPlacementFields({ ...OUTDOOR_COMPLETE, directSunHours: 0 }),
    ).toEqual([]);
  });

  it.each([
    ['outdoor', OUTDOOR_COMPLETE],
    ['indoor', INDOOR_COMPLETE],
  ])('accepts a complete %s spot', (_label, conditions) => {
    expect(hasCompletePlacement(conditions)).toBe(true);
  });
});

describe('areaToPlacement', () => {
  it('sends nothing for an area with no conditions at all', () => {
    expect(areaToPlacement(null)).toBeNull();
    expect(areaToPlacement(undefined)).toBeNull();
  });

  it('sends nothing rather than a branch the API would reject', () => {
    // A required-iff field missing is a 400, not a field the server
    // quietly ignores — so a half-filled area contributes nothing.
    expect(areaToPlacement({ setting: 'outdoor' })).toBeNull();
    expect(areaToPlacement({ setting: 'indoor', directSunHours: 2 })).toBeNull();
  });

  it('omits an unknown sun direction rather than withholding the placement', () => {
    expect(areaToPlacement({ setting: 'outdoor', directSunHours: 6 })).toEqual({
      outdoor: { directSunHours: 6 },
    });
  });

  it('emits exactly one branch, never both', () => {
    const outdoor = areaToPlacement(OUTDOOR_COMPLETE)!;
    expect(outdoor.outdoor).toBeDefined();
    expect(outdoor.indoor).toBeUndefined();

    const indoor = areaToPlacement(INDOOR_COMPLETE)!;
    expect(indoor.indoor).toBeDefined();
    expect(indoor.outdoor).toBeUndefined();
  });

  it('carries the optional outdoor detail when it is set', () => {
    expect(
      areaToPlacement({
        ...OUTDOOR_COMPLETE,
        wind: 'windy',
        availableWidthCm: 120,
        availableHeightCm: 200,
      }),
    ).toEqual({
      outdoor: {
        directSunHours: 6,
        sunDirection: 'SW',
        windOverride: 'windy',
        availableWidthCm: 120,
        availableHeightCm: 200,
      },
    });
  });

  it('omits optional fields rather than sending undefined', () => {
    expect(areaToPlacement(OUTDOOR_COMPLETE)).toEqual({
      outdoor: { directSunHours: 6, sunDirection: 'SW' },
    });
  });

  it('carries the window direction indoors when it is known', () => {
    expect(
      areaToPlacement({ ...INDOOR_COMPLETE, windowDirection: 'E' }),
    ).toEqual({
      indoor: { windowDistance: 'within_1m', directSunHours: 2, windowDirection: 'E' },
    });
  });
});

describe('setting conflicts', () => {
  const localOutdoor: LocalConditions = {
    setting: 'outdoor',
    outdoor: { climateZone: { system: 'USDA', zone: '7b' }, windExposure: 'normal' },
  };
  const localIndoor: LocalConditions = {
    setting: 'indoor',
    indoor: { humidity: { level: 'average' } },
  };

  it('spots a balcony belonging to an indoor-conditions user', () => {
    // Sending both branches is a 400, so the caller has to drop one.
    expect(settingsConflict(OUTDOOR_COMPLETE, localIndoor)).toBe(true);
  });

  it('is content when the two agree', () => {
    expect(settingsConflict(OUTDOOR_COMPLETE, localOutdoor)).toBe(false);
  });

  it('has no conflict to report when either side is absent', () => {
    expect(settingsConflict(null, localOutdoor)).toBe(false);
    expect(settingsConflict(OUTDOOR_COMPLETE, null)).toBe(false);
  });
});

describe('placementToAreaConditions', () => {
  it('round-trips an outdoor spot', () => {
    const full: AreaConditions = {
      setting: 'outdoor',
      directSunHours: 6,
      sunDirection: 'SW',
      wind: 'sheltered',
    };
    expect(placementToAreaConditions(areaToPlacement(full)!)).toEqual(full);
  });

  it('round-trips an indoor spot', () => {
    const full: AreaConditions = {
      setting: 'indoor',
      directSunHours: 2,
      windowDistance: 'within_1m',
      windowDirection: 'E',
    };
    expect(placementToAreaConditions(areaToPlacement(full)!)).toEqual(full);
  });

  it('leaves an absent sun direction absent rather than defaulting it', () => {
    // An unknown direction is unknown — inventing "N" would be a fact the
    // user never gave us, driving suggestions from then on.
    expect(
      placementToAreaConditions({ outdoor: { directSunHours: 4 } }),
    ).toEqual({ setting: 'outdoor', directSunHours: 4 });
  });

  it('keeps zero hours of sun, which is a real answer', () => {
    expect(placementToAreaConditions({ outdoor: { directSunHours: 0 } })).toEqual({
      setting: 'outdoor',
      directSunHours: 0,
    });
  });

  it('has nothing to store for an empty placement', () => {
    expect(placementToAreaConditions({})).toBeNull();
  });
});

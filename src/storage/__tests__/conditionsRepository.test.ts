import { isValidConditions } from '../conditionsRepository';
import type { LocalConditions } from '../../api';

const INDOOR: LocalConditions = {
  setting: 'indoor',
  indoor: { humidity: { level: 'average' } },
};

const OUTDOOR: LocalConditions = {
  setting: 'outdoor',
  outdoor: {
    climateZone: { system: 'USDA', zone: '7b' },
    windExposure: 'windy',
    soilTexture: 'clay',
  },
};

describe('isValidConditions', () => {
  it('accepts each setting with its matching branch', () => {
    expect(isValidConditions(INDOOR)).toBe(true);
    expect(isValidConditions(OUTDOOR)).toBe(true);
  });

  it('rejects a branch that contradicts the setting', () => {
    // The API answers 400 rather than ignoring the stray branch, so this
    // must never reach it.
    expect(isValidConditions({ ...INDOOR, outdoor: OUTDOOR.outdoor })).toBe(false);
    expect(isValidConditions({ ...OUTDOOR, indoor: INDOOR.indoor })).toBe(false);
  });

  it('rejects a missing branch', () => {
    expect(isValidConditions({ setting: 'indoor' })).toBe(false);
    expect(isValidConditions({ setting: 'outdoor' })).toBe(false);
  });

  it('rejects an empty climate zone, which the API also refuses', () => {
    expect(
      isValidConditions({
        setting: 'outdoor',
        outdoor: {
          climateZone: { system: 'USDA', zone: '' },
          windExposure: 'normal',
        },
      }),
    ).toBe(false);
  });

  it('rejects non-objects and unknown settings', () => {
    expect(isValidConditions(null)).toBe(false);
    expect(isValidConditions('outdoor')).toBe(false);
    expect(isValidConditions({ setting: 'greenhouse' })).toBe(false);
  });
});

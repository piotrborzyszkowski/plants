import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getStoredConditions,
  saveConditions,
  clearConditions,
  isValidConditions,
} from '../conditionsRepository';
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

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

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

describe('persistence', () => {
  it('round-trips indoor conditions', async () => {
    await saveConditions(INDOOR);
    await expect(getStoredConditions()).resolves.toEqual(INDOOR);
  });

  it('round-trips outdoor conditions with their optional fields', async () => {
    await saveConditions(OUTDOOR);
    await expect(getStoredConditions()).resolves.toEqual(OUTDOOR);
  });

  it('is null when nothing has been set', async () => {
    await expect(getStoredConditions()).resolves.toBeNull();
  });

  it('refuses to store a mismatched branch', async () => {
    await expect(
      saveConditions({ ...INDOOR, outdoor: OUTDOOR.outdoor } as LocalConditions),
    ).rejects.toThrow(/branch/i);
    await expect(getStoredConditions()).resolves.toBeNull();
  });

  it('ignores a stored value that has since become invalid', async () => {
    // e.g. written by an older build, or a half-finished edit.
    await AsyncStorage.setItem(
      '@plantera/conditions/local',
      JSON.stringify({ setting: 'outdoor' }),
    );
    await expect(getStoredConditions()).resolves.toBeNull();
  });

  it('forgets the conditions on clear', async () => {
    await saveConditions(OUTDOOR);
    await clearConditions();
    await expect(getStoredConditions()).resolves.toBeNull();
  });
});

jest.mock('../config', () => ({
  apiConfig: {
    baseUrl: 'https://api.test/plants',
    cognito: { region: 'eu-north-1', userPoolId: 'p', clientId: 'c' },
    timeoutMs: 15_000,
    aiTimeoutMs: 90_000,
    locale: 'en',
    devBearerToken: null,
  },
}));

jest.mock('../httpClient', () => ({
  getJson: jest.fn(),
  postJson: jest.fn(),
  patchJson: jest.fn(),
}));

import {
  identifyPlant,
  suggestPlantsForArea,
  getPlantProfile,
  generateCarePlan,
  plantProfileCacheKey,
  candidateBand,
  isPetSafe,
  isWinterHardy,
  describeSize,
  describeSun,
} from '../aiClient';
import { postJson } from '../httpClient';
import type { CandidateSummary, LocalConditions, SizeSpec, SunSpec } from '../aiTypes';

const postJsonMock = postJson as jest.Mock;

const OUTDOOR: LocalConditions = {
  setting: 'outdoor',
  outdoor: {
    climateZone: { system: 'USDA', zone: '7b' },
    windExposure: 'normal',
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  postJsonMock.mockResolvedValue({ schemaVersion: 4, outcome: 'ok', candidates: [] });
});

describe('endpoints', () => {
  it.each([
    ['identify', () => identifyPlant({ textNote: 'x' }), '/v2/ai/identify'],
    ['suggest', () => suggestPlantsForArea({}), '/v2/ai/suggest'],
    [
      'plant-profile',
      () => getPlantProfile({ botanicalName: 'Lavandula angustifolia' }),
      '/v2/ai/plant-profile',
    ],
    ['care-plan', () => generateCarePlan({ plant: {} }), '/v2/ai/care-plan'],
  ])('%s posts to %s with the long AI timeout', async (_label, call, path) => {
    await call();
    expect(postJsonMock.mock.calls[0][0]).toBe(path);
    expect(postJsonMock.mock.calls[0][2]).toEqual({ timeoutMs: 90_000 });
  });

  it('sends conditions through on every endpoint that accepts them', async () => {
    await identifyPlant({ textNote: 'x', conditions: OUTDOOR });
    expect(postJsonMock.mock.calls[0][1].conditions).toEqual(OUTDOOR);

    postJsonMock.mockClear();
    await suggestPlantsForArea({ conditions: OUTDOOR });
    expect(postJsonMock.mock.calls[0][1].conditions).toEqual(OUTDOOR);

    postJsonMock.mockClear();
    await getPlantProfile({ botanicalName: 'X', conditions: OUTDOOR });
    expect(postJsonMock.mock.calls[0][1].conditions).toEqual(OUTDOOR);
  });

  it('passes suggest constraints and placement verbatim', async () => {
    await suggestPlantsForArea({
      constraints: { petSafeRequired: true, maxHeightCm: 150 },
      placement: { outdoor: { directSunHours: 6, sunDirection: 'SW' } },
    });
    expect(postJsonMock.mock.calls[0][1]).toMatchObject({
      constraints: { petSafeRequired: true, maxHeightCm: 150 },
      placement: { outdoor: { directSunHours: 6, sunDirection: 'SW' } },
    });
  });

  it('passes the botanical name for a profile, since a common name can differ', async () => {
    await getPlantProfile({
      botanicalName: 'Lavandula angustifolia',
      commonName: 'English lavender',
      cultivar: "'Hidcote'",
    });
    expect(postJsonMock.mock.calls[0][1]).toMatchObject({
      botanicalName: 'Lavandula angustifolia',
      commonName: 'English lavender',
      cultivar: "'Hidcote'",
    });
  });

  it('returns the outcome and guidance untouched', async () => {
    postJsonMock.mockResolvedValue({
      schemaVersion: 4,
      outcome: 'uncertain',
      candidates: [],
      guidance: 'A closer photo of the leaf would help.',
    });
    await expect(identifyPlant({ textNote: 'blur' })).resolves.toMatchObject({
      outcome: 'uncertain',
      guidance: 'A closer photo of the leaf would help.',
    });
  });
});

describe('plantProfileCacheKey', () => {
  it('keys on plant, setting, zone and spot — never on the user', () => {
    expect(plantProfileCacheKey('Lavandula angustifolia', OUTDOOR)).toBe(
      'lavandula angustifolia|outdoor|7b|any',
    );
  });

  it('is stable across casing and whitespace', () => {
    expect(plantProfileCacheKey('  Lavandula Angustifolia ', OUTDOOR)).toBe(
      plantProfileCacheKey('lavandula angustifolia', OUTDOOR),
    );
  });

  it('distinguishes indoor from outdoor for the same plant', () => {
    const indoor: LocalConditions = {
      setting: 'indoor',
      indoor: { humidity: { level: 'average' } },
    };
    expect(plantProfileCacheKey('Ficus', indoor)).not.toBe(
      plantProfileCacheKey('Ficus', OUTDOOR),
    );
  });

  it('distinguishes zones, because hardiness depends on them', () => {
    const colder: LocalConditions = {
      setting: 'outdoor',
      outdoor: { climateZone: { system: 'USDA', zone: '4a' }, windExposure: 'normal' },
    };
    expect(plantProfileCacheKey('Lavandula', colder)).not.toBe(
      plantProfileCacheKey('Lavandula', OUTDOOR),
    );
  });

  it('still produces a key with no conditions at all', () => {
    expect(plantProfileCacheKey('Ficus')).toBe('ficus|unknown|none|any');
  });
});

describe('candidateBand', () => {
  it('reads certainty on an identify result', () => {
    expect(
      candidateBand({ certainty: { score: 92, band: 'very_high' }, match: null }),
    ).toEqual({ kind: 'certainty', band: 'very_high', score: 92 });
  });

  it('reads match on a suggest result', () => {
    expect(
      candidateBand({ certainty: null, match: { score: 88, band: 'excellent' } }),
    ).toEqual({ kind: 'match', band: 'excellent', score: 88 });
  });

  it('is null when neither is populated', () => {
    expect(candidateBand({ certainty: null, match: null })).toBeNull();
  });
});

describe('promises the UI can safely make', () => {
  const safety = (overrides: Partial<CandidateSummary['safety']> = {}) => ({
    safety: {
      toxicToCats: false,
      toxicToDogs: false,
      toxicToHumans: false,
      thorny: false,
      notes: null,
      ...overrides,
    },
  });

  it('is pet-safe only when neither cats nor dogs are at risk', () => {
    expect(isPetSafe(safety())).toBe(true);
    expect(isPetSafe(safety({ toxicToCats: true }))).toBe(false);
    expect(isPetSafe(safety({ toxicToDogs: true }))).toBe(false);
  });

  it('ignores human toxicity for the pet badge', () => {
    expect(isPetSafe(safety({ toxicToHumans: true }))).toBe(true);
  });

  it('treats unknown hardiness as not-provably-hardy, never as "not hardy"', () => {
    // An unknown value survives the server-side filter, so the badge has
    // to re-check rather than trust that filtering happened.
    expect(isWinterHardy({ hardiness: null })).toBe(false);
    expect(
      isWinterHardy({
        hardiness: { survivesWinterOutdoors: false, hardyToZone: null, borderline: false },
      }),
    ).toBe(false);
    expect(
      isWinterHardy({
        hardiness: { survivesWinterOutdoors: true, hardyToZone: '5a', borderline: false },
      }),
    ).toBe(true);
  });
});

describe('describeSize', () => {
  const size = (overrides: Partial<SizeSpec> = {}): SizeSpec => ({
    matureHeightCm: { min: 40, max: 60 },
    matureSpreadCm: { min: 40, max: 60 },
    spreadIndefinite: false,
    yearsToMature: 3,
    supportRequired: false,
    plantingSpacingCm: null,
    ...overrides,
  });

  it('renders both ranges', () => {
    expect(describeSize(size())).toBe('40–60 cm tall, 40–60 cm wide');
  });

  it('refuses to give a number for unbounded spread', () => {
    // A creeping groundcover has no lifetime cap; printing "45–90 cm"
    // would be a promise the plant does not keep.
    expect(describeSize(size({ spreadIndefinite: true }))).toBe(
      '40–60 cm tall, spreads indefinitely',
    );
  });
});

describe('describeSun', () => {
  const sun = (overrides: Partial<SunSpec> = {}): SunSpec => ({
    outdoor: null,
    indoor: null,
    minDirectHours: 0,
    maxDirectHours: null,
    toleratesMiddaySun: false,
    note: null,
    ...overrides,
  });

  it('reads whichever scale the server filled', () => {
    expect(describeSun(sun({ outdoor: 'full_sun' }))).toBe('full sun');
    expect(describeSun(sun({ indoor: 'bright_indirect' }))).toBe('bright indirect');
  });

  it('is null when neither scale applies', () => {
    expect(describeSun(sun())).toBeNull();
  });
});

describe('profile cache key', () => {
  it('separates two spots in the same garden', () => {
    // A profile answered for a south-facing bed is not the answer for
    // a shaded corner, so they must not share a cache entry.
    const sunny = plantProfileCacheKey('Lavandula angustifolia', OUTDOOR, {
      outdoor: { directSunHours: 8, sunDirection: 'S' },
    });
    const shady = plantProfileCacheKey('Lavandula angustifolia', OUTDOOR, {
      outdoor: { directSunHours: 2, sunDirection: 'N' },
    });
    expect(sunny).not.toBe(shady);
  });

  it('is stable for the same spot', () => {
    const placement = { outdoor: { directSunHours: 6, sunDirection: 'SW' as const } };
    expect(plantProfileCacheKey('Lavandula angustifolia', OUTDOOR, placement)).toBe(
      plantProfileCacheKey('Lavandula angustifolia', OUTDOOR, placement),
    );
  });

  it('distinguishes a request with a placement from one without', () => {
    // The one with a placement got a more specific answer.
    expect(plantProfileCacheKey('Lavandula angustifolia', OUTDOOR)).not.toBe(
      plantProfileCacheKey('Lavandula angustifolia', OUTDOOR, {
        outdoor: { directSunHours: 6 },
      }),
    );
  });

  it('ignores detail that does not change the care advice', () => {
    // Available space matters to what you plant, not to how it is
    // watered — keying on it would just cost cache hits.
    expect(
      plantProfileCacheKey('Lavandula angustifolia', OUTDOOR, {
        outdoor: { directSunHours: 6, sunDirection: 'SW', availableWidthCm: 100 },
      }),
    ).toBe(
      plantProfileCacheKey('Lavandula angustifolia', OUTDOOR, {
        outdoor: { directSunHours: 6, sunDirection: 'SW', availableWidthCm: 300 },
      }),
    );
  });
});

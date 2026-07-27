import {
  describeCadence,
  describeWatering,
  describeLight,
  describeOtherCare,
  candidateToFormValues,
  profileToFormValues,
} from '../profileToPlant';
import type { CandidateSummary, PlantProfile, SunSpec, WateringSpec } from '../../api';

function watering(overrides: Partial<WateringSpec> = {}): WateringSpec {
  return {
    need: 'moderate',
    patternType: 'EVERY_N_DAYS',
    everyNDays: 10,
    timesPerWeek: null,
    winterFactor: 1,
    amount: 'moderate',
    method: 'soak_and_dry',
    checkBeforeWatering: 'Let the top 2–3 cm dry out',
    establishmentWeeks: null,
    rainfallSufficientWhenEstablished: false,
    ...overrides,
  };
}

function sun(overrides: Partial<SunSpec> = {}): SunSpec {
  return {
    outdoor: null,
    indoor: null,
    minDirectHours: 0,
    maxDirectHours: null,
    toleratesMiddaySun: false,
    note: null,
    ...overrides,
  };
}

function profile(overrides: Partial<PlantProfile> = {}): PlantProfile {
  return {
    identity: {
      commonName: 'Lavender',
      alsoKnownAs: [],
      botanicalName: 'Lavandula angustifolia',
      genus: 'Lavandula',
      family: 'Lamiaceae',
      cultivar: null,
    },
    summary: 'A tough sun-lover.',
    difficulty: 'Easy',
    plantType: 'shrub',
    lifecycle: 'perennial',
    foliageRetention: 'evergreen',
    growthRate: 'moderate',
    spreadHabit: 'clumping',
    size: {
      matureHeightCm: { min: 40, max: 60 },
      matureSpreadCm: { min: 40, max: 60 },
      spreadIndefinite: false,
      yearsToMature: 3,
      supportRequired: false,
      plantingSpacingCm: 45,
    },
    sun: sun({ outdoor: 'full_sun' }),
    soil: {
      texturesTolerated: ['chalky', 'sandy'],
      drainageTolerated: ['free_draining'],
      phTolerated: ['neutral', 'alkaline'],
      phPreferred: 'alkaline',
      moisturePreferred: 'dry',
      waterloggingTolerance: 'none',
      phRange: null,
      pottingMix: 'standard',
      amendment: null,
    },
    watering: watering(),
    humidity: { preferred: 'average', toleratesDryAir: true, boost: null },
    temperature: { idealMinC: 5, idealMaxC: 30, survivalMinC: -15 },
    safety: {
      toxicToCats: false,
      toxicToDogs: false,
      toxicToHumans: false,
      thorny: false,
      notes: null,
    },
    exposure: { windTolerance: 'high', saltTolerance: 'moderate' },
    container: {
      potSuitable: true,
      minPot: { diameterCm: 30, depthCm: 30, volumeL: 15 },
      frostProofPotNeeded: false,
      repotEveryYears: 3,
      notes: null,
    },
    hardiness: null,
    flowering: null,
    pruning: null,
    plantingSeasons: ['spring'],
    edible: null,
    wildlifeValue: [],
    companionNotes: null,
    commonProblems: [],
    ...overrides,
  };
}

describe('describeCadence', () => {
  it('renders an interval', () => {
    expect(describeCadence(watering({ everyNDays: 10 }))).toBe('Every 10 days');
  });

  it('says "daily" rather than "every 1 days"', () => {
    expect(describeCadence(watering({ everyNDays: 1 }))).toBe('Daily');
  });

  it('renders a weekly frequency', () => {
    expect(
      describeCadence(
        watering({ patternType: 'TIMES_PER_WEEK', everyNDays: null, timesPerWeek: 3 }),
      ),
    ).toBe('3 times a week');
  });

  it('says "once a week" rather than "1 times a week"', () => {
    expect(
      describeCadence(
        watering({ patternType: 'TIMES_PER_WEEK', everyNDays: null, timesPerWeek: 1 }),
      ),
    ).toBe('Once a week');
  });
});

describe('describeWatering', () => {
  it('says to stop entirely when winterFactor is 0', () => {
    expect(describeWatering(watering({ winterFactor: 0 }))).toMatch(
      /Stop watering entirely while dormant/,
    );
  });

  it('describes a reduced winter cadence when the factor is above 1', () => {
    expect(describeWatering(watering({ winterFactor: 2 }))).toMatch(
      /2× less often in winter/,
    );
  });

  it('says nothing about winter at a factor of 1', () => {
    const text = describeWatering(watering({ winterFactor: 1 }));
    expect(text).not.toMatch(/winter/i);
  });

  it('mentions that rainfall covers an established plant', () => {
    expect(
      describeWatering(watering({ rainfallSufficientWhenEstablished: true })),
    ).toMatch(/rainfall is usually enough/i);
  });

  it('mentions the establishment period', () => {
    expect(describeWatering(watering({ establishmentWeeks: 12 }))).toMatch(
      /first 12 weeks/,
    );
  });

  it('includes the check-first advice', () => {
    expect(describeWatering(watering())).toMatch(/top 2–3 cm dry out/);
  });
});

describe('describeLight', () => {
  it('expands an outdoor band into hours', () => {
    expect(describeLight(sun({ outdoor: 'full_sun' }))).toBe('Full sun (6 h+ direct)');
  });

  it('uses the indoor scale when that is the one populated', () => {
    expect(describeLight(sun({ indoor: 'low_light' }))).toBe('Low light');
  });

  it('appends the note when there is one', () => {
    expect(
      describeLight(sun({ outdoor: 'full_sun', note: 'Needs 6 h+ to flower.' })),
    ).toMatch(/Needs 6 h\+ to flower\./);
  });

  it('says the light needs are unknown rather than inventing a band', () => {
    expect(describeLight(sun())).toBe('Light needs unknown');
  });
});

describe('describeOtherCare', () => {
  it('warns hard about an acid-only plant', () => {
    // Ericaceous plants die of lime-induced chlorosis rather than sulk,
    // so this is a warning, not a preference.
    const text = describeOtherCare(
      profile({
        soil: { ...profile().soil, phTolerated: ['acidic'], phPreferred: 'acidic' },
      }),
    );
    expect(text).toMatch(/will not survive in lime/i);
  });

  it('does not warn when the plant tolerates more than acid', () => {
    expect(describeOtherCare(profile())).not.toMatch(/ericaceous/i);
  });

  it('says nothing about hardiness when it is unknown', () => {
    // null means unknown — claiming "will not survive" would be a lie.
    const text = describeOtherCare(profile({ hardiness: null }));
    expect(text).not.toMatch(/survive winter/i);
    expect(text).not.toMatch(/protect over winter/i);
  });

  it('warns when the plant genuinely will not survive winter', () => {
    expect(
      describeOtherCare(
        profile({
          hardiness: {
            survivesWinterOutdoors: false,
            hardyToZone: null,
            borderline: false,
            needsCover: null,
            coverMethod: null,
            canOverwinterIndoors: true,
            overwintering: null,
          },
        }),
      ),
    ).toMatch(/not survive winter outdoors/i);
  });

  it('names the covering method when one is needed', () => {
    expect(
      describeOtherCare(
        profile({
          hardiness: {
            survivesWinterOutdoors: true,
            hardyToZone: '6a',
            borderline: true,
            needsCover: true,
            coverMethod: 'fleece_wrap',
            canOverwinterIndoors: null,
            overwintering: null,
          },
        }),
      ),
    ).toMatch(/fleece wrap/);
  });

  it('includes pruning, pot size and problems when present', () => {
    const text = describeOtherCare(
      profile({
        pruning: { seasons: ['spring'], note: 'Not into old wood.' },
        commonProblems: ['Root rot'],
      }),
    );
    expect(text).toMatch(/Prune in spring/);
    expect(text).toMatch(/at least 30 cm across/);
    expect(text).toMatch(/Watch for: Root rot/);
  });

  it('mentions a frost-proof pot only when required', () => {
    expect(describeOtherCare(profile())).not.toMatch(/frost-proof/i);
    expect(
      describeOtherCare(
        profile({ container: { ...profile().container, frostProofPotNeeded: true } }),
      ),
    ).toMatch(/frost-proof/i);
  });
});

describe('form values', () => {
  const candidate = {
    identity: profile().identity,
    headline: 'Aromatic silver foliage.',
    sun: sun({ outdoor: 'full_sun' }),
  } as unknown as CandidateSummary;

  it('fills name, species and headline from the lean candidate', () => {
    expect(candidateToFormValues(candidate)).toEqual({
      name: 'Lavender',
      species: 'Lavandula angustifolia',
      notes: 'Aromatic silver foliage.',
      light: 'Full sun (6 h+ direct)',
    });
  });

  it('fills the care fields from the profile', () => {
    const values = profileToFormValues(profile());
    expect(values.watering).toMatch(/Every 10 days/);
    expect(values.light).toBe('Full sun (6 h+ direct)');
    expect(values.notes).toBe('A tough sun-lover.');
    expect(values.otherCare.length).toBeGreaterThan(0);
  });

  it('never leaves the care fields blank, which would read as "needs attention"', () => {
    // derivePlantHealth flags an empty watering/light as ATTENTION, so a
    // profile must always produce something.
    const values = profileToFormValues(profile());
    expect(values.watering.trim()).not.toBe('');
    expect(values.light.trim()).not.toBe('');
  });
});

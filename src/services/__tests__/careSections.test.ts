import {
  buildCareSections,
  buildSeasonStrip,
  establishmentWeeksLeft,
} from '../careSections';
import type { CareSection } from '../careSections';
import type { PlantProfile, WateringSpec } from '../../api';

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
    sun: {
      outdoor: 'full_sun',
      indoor: null,
      minDirectHours: 6,
      maxDirectHours: null,
      toleratesMiddaySun: true,
      note: null,
    },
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

const OUTDOORS = { outdoors: true };

function sectionText(sections: CareSection[], key: string): string {
  const section = sections.find((s) => s.key === key);
  if (!section) return '';
  return section.lines.map((l) => `${l.label ?? ''} ${l.text}`).join(' | ');
}

function keys(sections: CareSection[]): string[] {
  return sections.map((s) => s.key);
}

describe('watering', () => {
  it('leads with the cadence', () => {
    const sections = buildCareSections(profile(), OUTDOORS);
    expect(sections[0].key).toBe('watering');
    expect(sections[0].lines[0]).toMatchObject({
      text: 'Every 10 days',
      tone: 'highlight',
    });
  });

  it('warns, rather than mentions, when winter watering must stop', () => {
    // Watering a dormant plant on the summer schedule rots it — this is
    // the most consequential line in the whole profile.
    const sections = buildCareSections(
      profile({ watering: watering({ winterFactor: 0 }) }),
      OUTDOORS,
    );
    const line = sections[0].lines.find((l) => /winter/i.test(l.text));
    expect(line?.tone).toBe('warning');
  });

  it('describes a reduced winter cadence without alarm', () => {
    const sections = buildCareSections(
      profile({ watering: watering({ winterFactor: 2 }) }),
      OUTDOORS,
    );
    const line = sections[0].lines.find((l) => /winter/i.test(l.text));
    expect(line?.text).toMatch(/2× less often/);
    expect(line?.tone).toBeUndefined();
  });

  it('says nothing about winter at a factor of 1', () => {
    expect(sectionText(buildCareSections(profile(), OUTDOORS), 'watering')).not.toMatch(
      /winter/i,
    );
  });

  it('explains why there is no routine watering outdoors', () => {
    const sections = buildCareSections(
      profile({ watering: watering({ rainfallSufficientWhenEstablished: true }) }),
      OUTDOORS,
    );
    expect(sectionText(sections, 'watering')).toMatch(/rain does the job/i);
  });

  it('does not claim rain covers an indoor plant', () => {
    const sections = buildCareSections(
      profile({ watering: watering({ rainfallSufficientWhenEstablished: true }) }),
      { outdoors: false },
    );
    expect(sectionText(sections, 'watering')).not.toMatch(/rain/i);
  });
});

describe('establishment countdown', () => {
  const planted = '2026-06-01T00:00:00.000Z';
  const spec = watering({ establishmentWeeks: 12 });

  it('counts the weeks left from the planting date', () => {
    // 4 weeks in of 12.
    expect(establishmentWeeksLeft(spec, planted, new Date('2026-06-29T00:00:00Z'))).toBe(8);
  });

  it('is over once the period has passed', () => {
    expect(establishmentWeeksLeft(spec, planted, new Date('2026-09-01T00:00:00Z'))).toBeNull();
  });

  it('rounds the last few days up rather than dropping a week early', () => {
    // Two days left is still "in the window".
    expect(establishmentWeeksLeft(spec, planted, new Date('2026-08-22T00:00:00Z'))).toBe(1);
  });

  it('has nothing to count for a plant that was never planted', () => {
    expect(establishmentWeeksLeft(spec, null)).toBeNull();
  });

  it('has nothing to count when the profile gives no period', () => {
    expect(establishmentWeeksLeft(watering(), planted)).toBeNull();
  });

  it('shows the countdown on a planted plant inside the window', () => {
    const sections = buildCareSections(profile({ watering: spec }), {
      outdoors: true,
      plantedAt: planted,
      now: new Date('2026-06-29T00:00:00Z'),
    });
    expect(sectionText(sections, 'watering')).toMatch(/about 8 weeks to go/);
  });

  it('phrases it as future work for a plant not yet in the ground', () => {
    const sections = buildCareSections(profile({ watering: spec }), {
      outdoors: true,
      plantedAt: null,
    });
    expect(sectionText(sections, 'watering')).toMatch(/first 12 weeks once planted/);
  });
});

describe('sections that must not appear', () => {
  it('omits hardiness entirely when it is unknown', () => {
    // null means "could not judge", and rendering that as "not hardy"
    // is a lie the user would act on.
    expect(keys(buildCareSections(profile({ hardiness: null }), OUTDOORS))).not.toContain(
      'hardiness',
    );
  });

  it('omits safety when nothing is toxic or thorny', () => {
    expect(keys(buildCareSections(profile(), OUTDOORS))).not.toContain('safety');
  });

  it('omits the problems section when there are none', () => {
    expect(keys(buildCareSections(profile(), OUTDOORS))).not.toContain('problems');
  });

  it('omits the seasonal jobs section when there is nothing to do', () => {
    expect(keys(buildCareSections(profile(), OUTDOORS))).not.toContain('jobs');
  });
});

describe('warnings', () => {
  it('warns that an acid-only plant dies in lime', () => {
    const sections = buildCareSections(
      profile({
        soil: { ...profile().soil, phTolerated: ['acidic'], phPreferred: 'acidic' },
      }),
      OUTDOORS,
    );
    const soil = sections.find((s) => s.key === 'soil');
    expect(soil?.lines[0]).toMatchObject({ tone: 'warning' });
    expect(soil?.lines[0].text).toMatch(/will not survive in lime/i);
  });

  it('names who a toxic plant is toxic to', () => {
    const sections = buildCareSections(
      profile({
        safety: {
          toxicToCats: true,
          toxicToDogs: true,
          toxicToHumans: false,
          thorny: false,
          notes: 'Keep cuttings away from pets.',
        },
      }),
      OUTDOORS,
    );
    expect(sectionText(sections, 'safety')).toMatch(/Toxic to cats and dogs/);
  });

  it('flags a borderline-hardy plant as worth protecting', () => {
    const sections = buildCareSections(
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
      OUTDOORS,
    );
    const text = sectionText(sections, 'hardiness');
    expect(text).toMatch(/zone 6a/);
    expect(text).toMatch(/fleece wrap/);
  });

  it('gives the overwintering instructions for a tender plant', () => {
    const sections = buildCareSections(
      profile({
        hardiness: {
          survivesWinterOutdoors: false,
          hardyToZone: null,
          borderline: false,
          needsCover: null,
          coverMethod: null,
          canOverwinterIndoors: true,
          overwintering: {
            minTempC: 5,
            maxTempC: 12,
            light: 'dark_ok',
            notes: 'A garage is fine.',
          },
        },
      }),
      OUTDOORS,
    );
    const text = sectionText(sections, 'hardiness');
    expect(text).toMatch(/not survive winter outdoors/i);
    expect(text).toMatch(/between 5° and 12°C/);
    expect(text).toMatch(/light not needed/);
  });
});

describe('season strip', () => {
  it('places each job in its season', () => {
    const strip = buildSeasonStrip(
      profile({
        plantingSeasons: ['autumn'],
        flowering: { seasons: ['summer'], colors: ['purple'], fragrant: true },
        pruning: { seasons: ['spring'], note: 'Not into old wood.' },
      }),
    );
    expect(strip.map((s) => s.season)).toEqual(['spring', 'summer', 'autumn', 'winter']);
    expect(strip[0].events).toEqual(['Prune']);
    expect(strip[1].events).toEqual(['Flowers']);
    expect(strip[2].events).toEqual(['Plant']);
    expect(strip[3].events).toEqual([]);
  });
});

jest.mock('../../api', () => ({
  __esModule: true,
  ...jest.requireActual('../../api'),
  generateCarePlan: jest.fn(),
}));

jest.mock('../../config', () => ({
  __esModule: true,
  environment: { features: { aiAnalysis: true } },
}));

import {
  buildCarePlan,
  buildEstablishmentReminder,
  cadenceToPattern,
  describePattern,
} from '../carePlan';
import { generateCarePlan } from '../../api';
import type { CarePlanResponse, PlantProfile, WateringSpec } from '../../api';
import type { Plant } from '../../models';

const generateCarePlanMock = generateCarePlan as jest.Mock;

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
    identity: { botanicalName: 'Lavandula angustifolia', commonName: 'Lavender' },
    watering: watering(),
    pruning: null,
    ...overrides,
  } as unknown as PlantProfile;
}

function plant(overrides: Partial<Plant> = {}): Plant {
  return {
    id: 'p1',
    name: 'Lavender',
    plantedAt: null,
    care: {
      schemaVersion: 4,
      profile: profile(),
      fetchedAt: '2026-07-01T00:00:00.000Z',
      conditionsKey: 'lavandula angustifolia|outdoor|7b',
    },
    ...overrides,
  } as unknown as Plant;
}

const EMPTY_RESPONSE: CarePlanResponse = { plan_summary: 'A light schedule.', reminders: [] };

beforeEach(() => {
  jest.clearAllMocks();
  generateCarePlanMock.mockResolvedValue(EMPTY_RESPONSE);
});

describe('cadenceToPattern', () => {
  it.each([
    [1, { pattern_type: 'TIMES_PER_WEEK', times_per_week: 7 }],
    [2, { pattern_type: 'TIMES_PER_WEEK', times_per_week: 3 }],
    [3, { pattern_type: 'TIMES_PER_WEEK', times_per_week: 2 }],
    [7, { pattern_type: 'TIMES_PER_WEEK', times_per_week: 1 }],
    [14, { pattern_type: 'EVERY_N_WEEKS', every_n_weeks: 2 }],
    [30, { pattern_type: 'EVERY_N_WEEKS', every_n_weeks: 4 }],
  ])('maps a %s-day cadence onto the API pattern for it', (days, expected) => {
    expect(cadenceToPattern(days)).toMatchObject(expected);
  });

  it('stays inside the range the contract allows', () => {
    for (let days = 1; days <= 60; days += 1) {
      const pattern = cadenceToPattern(days);
      if (pattern.times_per_week != null) {
        expect(pattern.times_per_week).toBeGreaterThanOrEqual(1);
        expect(pattern.times_per_week).toBeLessThanOrEqual(7);
      }
      if (pattern.every_n_weeks != null) {
        expect(pattern.every_n_weeks).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('sets exactly one of the two cadence fields', () => {
    // The unused one must be absent — the contract pairs each pattern
    // type with its own field and nulls the other.
    for (const days of [1, 4, 7, 8, 21]) {
      const pattern = cadenceToPattern(days);
      const set = [pattern.times_per_week, pattern.every_n_weeks].filter(
        (v) => v != null,
      );
      expect(set).toHaveLength(1);
    }
  });

  it('rounds a half-step down, towards watering less often', () => {
    // 5 days is 1.4 times a week. Rounding up would water a plant that
    // wants it every 5 days every 3½ — and root rot is harder to undo
    // than a day of thirst.
    expect(cadenceToPattern(5)).toMatchObject({
      pattern_type: 'TIMES_PER_WEEK',
      times_per_week: 1,
    });
  });
});

describe('establishment reminder', () => {
  const spec = watering({ everyNDays: 10, establishmentWeeks: 12 });
  const planted = '2026-06-01T00:00:00.000Z';

  it('runs from the planting date, not from a season', () => {
    const reminder = buildEstablishmentReminder(
      { id: 'p1', name: 'Lavender', plantedAt: planted },
      profile({ watering: spec }),
      true,
      new Date('2026-06-10T00:00:00Z'),
    );
    expect(reminder).toMatchObject({
      category: 'watering',
      start_month_day: '06-01',
      // 12 weeks after 1 June.
      end_month_day: '08-24',
    });
  });

  it('waters at roughly half the settled interval', () => {
    const reminder = buildEstablishmentReminder(
      { id: 'p1', name: 'Lavender', plantedAt: planted },
      profile({ watering: spec }),
      true,
      new Date('2026-06-10T00:00:00Z'),
    );
    // 10 days settled → 5 days while establishing.
    expect(reminder).toMatchObject(cadenceToPattern(5));
  });

  it('describes the cadence it will actually keep', () => {
    // 5 days rounds to weekly, so the description must say "once a
    // week" — promising every 5 days and firing every 7 is the same
    // lie the cadence mapping exists to prevent.
    const reminder = buildEstablishmentReminder(
      { id: 'p1', name: 'Lavender', plantedAt: planted },
      profile({ watering: spec }),
      true,
      new Date('2026-06-10T00:00:00Z'),
    );
    expect(reminder!.description).toMatch(/once a week/);
    expect(reminder!.description).not.toMatch(/every 5 days/);
  });

  it('wraps a window that crosses year-end', () => {
    const reminder = buildEstablishmentReminder(
      { id: 'p1', name: 'Lavender', plantedAt: '2026-11-15T00:00:00.000Z' },
      profile({ watering: watering({ establishmentWeeks: 10 }) }),
      true,
      new Date('2026-11-20T00:00:00Z'),
    );
    expect(reminder).toMatchObject({ start_month_day: '11-15', end_month_day: '01-24' });
  });

  it('is absent for a plant that is not in the ground yet', () => {
    expect(
      buildEstablishmentReminder(
        { id: 'p1', name: 'Lavender', plantedAt: null },
        profile({ watering: spec }),
        true,
      ),
    ).toBeNull();
  });

  it('is absent once the window has passed', () => {
    expect(
      buildEstablishmentReminder(
        { id: 'p1', name: 'Lavender', plantedAt: planted },
        profile({ watering: spec }),
        true,
        new Date('2027-01-01T00:00:00Z'),
      ),
    ).toBeNull();
  });

  it('is absent when the profile gives no establishment period', () => {
    expect(
      buildEstablishmentReminder(
        { id: 'p1', name: 'Lavender', plantedAt: planted },
        profile(),
        true,
      ),
    ).toBeNull();
  });

  it('still applies to a plant that rainfall will later cover', () => {
    // Rain does not water a plant whose roots have not spread yet, so
    // suppressing the routine schedule must not suppress this one.
    const reminder = buildEstablishmentReminder(
      { id: 'p1', name: 'Lavender', plantedAt: planted },
      profile({
        watering: watering({
          establishmentWeeks: 12,
          rainfallSufficientWhenEstablished: true,
        }),
      }),
      true,
      new Date('2026-06-10T00:00:00Z'),
    );
    expect(reminder).not.toBeNull();
  });
});

describe('buildCarePlan', () => {
  it('sends the profile up inside the plant, as the contract requires', async () => {
    const subject = plant();
    await buildCarePlan({ plant: subject, conditions: null });

    expect(generateCarePlanMock.mock.calls[0][0].plant).toMatchObject({
      id: 'p1',
      profile: subject.care!.profile,
    });
  });

  it('refuses a plant with no stored profile rather than guessing', async () => {
    await expect(
      buildCarePlan({ plant: plant({ care: undefined }), conditions: null }),
    ).rejects.toThrow(/care profile/);
  });

  it('passes existing reminders so the model can avoid duplicating them', async () => {
    const existing = [{ id: 'r1', short_name: 'Water' }] as never;
    await buildCarePlan({ plant: plant(), existingReminders: existing, conditions: null });
    expect(generateCarePlanMock.mock.calls[0][0].existingReminders).toBe(existing);
  });

  it('maps the server reminders onto this plant', async () => {
    generateCarePlanMock.mockResolvedValue({
      plan_summary: 'Water and prune.',
      reminders: [
        {
          category: 'watering',
          short_name: 'Water',
          description: 'Check the soil first.',
          pattern_type: 'TIMES_PER_WEEK',
          every_n_weeks: null,
          times_per_week: 1,
          start_month_day: '03-01',
          end_month_day: '10-31',
          time_of_day: '09:00',
        },
      ],
    });

    const result = await buildCarePlan({ plant: plant(), conditions: null });
    expect(result.summary).toBe('Water and prune.');
    expect(result.reminders).toHaveLength(1);
    expect(result.reminders[0]).toMatchObject({ plant_id: 'p1', plant_name: 'Lavender' });
  });

  it('adds the establishment reminder the server cannot date', async () => {
    const result = await buildCarePlan({
      plant: plant({
        plantedAt: '2026-06-01T00:00:00.000Z',
        care: {
          schemaVersion: 4,
          profile: profile({ watering: watering({ establishmentWeeks: 12 }) }),
          fetchedAt: '2026-07-01T00:00:00.000Z',
          conditionsKey: 'k',
        },
      }),
      conditions: { setting: 'outdoor' } as never,
      now: new Date('2026-06-10T00:00:00Z'),
    });

    expect(result.reminders).toHaveLength(1);
    expect(result.reminders[0].short_name).toBe('Water while establishing');
  });

  it('explains an absent watering reminder rather than leaving a hole', async () => {
    const result = await buildCarePlan({
      plant: plant({
        care: {
          schemaVersion: 4,
          profile: profile({
            watering: watering({ rainfallSufficientWhenEstablished: true }),
          }),
          fetchedAt: '2026-07-01T00:00:00.000Z',
          conditionsKey: 'k',
        },
      }),
      conditions: { setting: 'outdoor' } as never,
    });

    expect(result.suppressedReason).toMatch(/rainfall is enough/i);
  });

  it('says nothing about suppression when watering was scheduled', async () => {
    generateCarePlanMock.mockResolvedValue({
      plan_summary: 'Water through summer.',
      reminders: [
        {
          category: 'watering',
          short_name: 'Water',
          description: '',
          pattern_type: 'TIMES_PER_WEEK',
          every_n_weeks: null,
          times_per_week: 1,
          start_month_day: '03-01',
          end_month_day: '10-31',
          time_of_day: '09:00',
        },
      ],
    });

    const result = await buildCarePlan({
      plant: plant({
        care: {
          schemaVersion: 4,
          profile: profile({
            watering: watering({ rainfallSufficientWhenEstablished: true }),
          }),
          fetchedAt: '2026-07-01T00:00:00.000Z',
          conditionsKey: 'k',
        },
      }),
      conditions: { setting: 'outdoor' } as never,
    });

    expect(result.suppressedReason).toBeNull();
  });

  it('does not claim rain covers an indoor plant', async () => {
    const result = await buildCarePlan({
      plant: plant({
        care: {
          schemaVersion: 4,
          profile: profile({
            watering: watering({ rainfallSufficientWhenEstablished: true }),
          }),
          fetchedAt: '2026-07-01T00:00:00.000Z',
          conditionsKey: 'k',
        },
      }),
      conditions: { setting: 'indoor' } as never,
    });

    expect(result.suppressedReason).toBeNull();
  });
});

describe('describePattern', () => {
  it.each([
    [{ pattern_type: 'TIMES_PER_WEEK' as const, times_per_week: 1 }, 'once a week'],
    [{ pattern_type: 'TIMES_PER_WEEK' as const, times_per_week: 4 }, '4 times a week'],
    [{ pattern_type: 'TIMES_PER_WEEK' as const, times_per_week: 7 }, 'every day'],
    [{ pattern_type: 'EVERY_N_WEEKS' as const, every_n_weeks: 1 }, 'every week'],
    [{ pattern_type: 'EVERY_N_WEEKS' as const, every_n_weeks: 3 }, 'every 3 weeks'],
  ])('reads %j as "%s"', (pattern, expected) => {
    expect(describePattern(pattern)).toBe(expected);
  });

  it('describes every cadence the mapping can produce', () => {
    // Whatever cadenceToPattern emits must have a sentence for it —
    // otherwise a reminder ends up described as "undefined".
    for (let days = 1; days <= 60; days += 1) {
      expect(describePattern(cadenceToPattern(days))).toMatch(/week|day/);
    }
  });
});

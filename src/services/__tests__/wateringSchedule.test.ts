import {
  buildWateringSchedule,
  isOutdoors,
  suspendsInWinter,
} from '../wateringSchedule';
import type { WateringSpec } from '../../api';

function watering(overrides: Partial<WateringSpec> = {}): WateringSpec {
  return {
    need: 'moderate',
    patternType: 'EVERY_N_DAYS',
    everyNDays: 10,
    timesPerWeek: null,
    winterFactor: 1,
    amount: 'moderate',
    method: 'soak_and_dry',
    checkBeforeWatering: 'Let the top 2–3 cm dry out.',
    establishmentWeeks: null,
    rainfallSufficientWhenEstablished: false,
    ...overrides,
  };
}

describe('cadence', () => {
  it('uses the interval directly', () => {
    expect(buildWateringSchedule(watering(), false).routine).toEqual({
      everyNDays: 10,
      reason: 'routine',
    });
  });

  it('converts times-per-week into a whole-day interval', () => {
    const schedule = buildWateringSchedule(
      watering({ patternType: 'TIMES_PER_WEEK', everyNDays: null, timesPerWeek: 2 }),
      false,
    );
    expect(schedule.routine?.everyNDays).toBe(3);
  });

  it('never produces a zero-length step from the busiest cadence', () => {
    // 7 times a week floors to 1, not 0 — the occurrence generator would
    // spin forever on a zero step.
    const schedule = buildWateringSchedule(
      watering({ patternType: 'TIMES_PER_WEEK', everyNDays: null, timesPerWeek: 7 }),
      false,
    );
    expect(schedule.routine?.everyNDays).toBe(1);
  });

  it('falls back rather than scheduling nonsense if both fields are null', () => {
    // The contract guarantees one is set; this is belt-and-braces so a
    // server bug degrades to a weekly reminder, not a crash.
    const schedule = buildWateringSchedule(
      watering({ everyNDays: null, timesPerWeek: null }),
      false,
    );
    expect(schedule.routine?.everyNDays).toBeGreaterThan(0);
  });
});

describe('winterFactor', () => {
  it('multiplies the interval, so a higher factor waters less often', () => {
    const schedule = buildWateringSchedule(watering({ winterFactor: 2 }), false);
    expect(schedule.winter).toEqual({ everyNDays: 20, reason: 'winter' });
  });

  it('leaves the interval alone at 1', () => {
    expect(buildWateringSchedule(watering({ winterFactor: 1 }), false).winter)
      .toEqual({ everyNDays: 10, reason: 'winter' });
  });

  it('suspends watering entirely at 0', () => {
    // The one case that must never be read as "every 0 days": a dormant
    // plant watered on the summer schedule rots.
    const schedule = buildWateringSchedule(watering({ winterFactor: 0 }), false);
    expect(schedule.winter).toBeNull();
    expect(schedule.routine).not.toBeNull();
  });

  it('exposes the suspend case on its own', () => {
    expect(suspendsInWinter(watering({ winterFactor: 0 }))).toBe(true);
    expect(suspendsInWinter(watering({ winterFactor: 2 }))).toBe(false);
  });

  it('rounds a fractional factor to a whole day', () => {
    const schedule = buildWateringSchedule(watering({ winterFactor: 1.5 }), false);
    expect(schedule.winter?.everyNDays).toBe(15);
  });
});

describe('establishmentWeeks', () => {
  it('adds a denser first-season phase', () => {
    const schedule = buildWateringSchedule(
      watering({ everyNDays: 10, establishmentWeeks: 12 }),
      true,
    );
    expect(schedule.establishment).toEqual({
      everyNDays: 5,
      reason: 'establishment',
      weeks: 12,
    });
  });

  it('is absent when the profile gives no establishment period', () => {
    expect(buildWateringSchedule(watering(), true).establishment).toBeNull();
  });

  it('still applies when rainfall covers the established plant', () => {
    // A new shrub needs water even where an established one does not.
    const schedule = buildWateringSchedule(
      watering({ establishmentWeeks: 8, rainfallSufficientWhenEstablished: true }),
      true,
    );
    expect(schedule.establishment).not.toBeNull();
    expect(schedule.routine).toBeNull();
  });

  it('never drops below a daily interval', () => {
    const schedule = buildWateringSchedule(
      watering({ everyNDays: 1, establishmentWeeks: 4 }),
      false,
    );
    expect(schedule.establishment?.everyNDays).toBe(1);
  });
});

describe('rainfallSufficientWhenEstablished', () => {
  it('schedules no routine watering outdoors, and says why', () => {
    const schedule = buildWateringSchedule(
      watering({ rainfallSufficientWhenEstablished: true }),
      true,
    );
    expect(schedule.routine).toBeNull();
    expect(schedule.winter).toBeNull();
    expect(schedule.suppressedReason).toMatch(/Rainfall/);
  });

  it('is ignored indoors, where there is no rain', () => {
    const schedule = buildWateringSchedule(
      watering({ rainfallSufficientWhenEstablished: true }),
      false,
    );
    expect(schedule.routine).toEqual({ everyNDays: 10, reason: 'routine' });
    expect(schedule.suppressedReason).toBeNull();
  });
});

describe('isOutdoors', () => {
  it('reads the setting from the stored conditions', () => {
    expect(isOutdoors({ setting: 'outdoor', outdoor: {} as never })).toBe(true);
    expect(isOutdoors({ setting: 'indoor', indoor: {} as never })).toBe(false);
    expect(isOutdoors(null)).toBe(false);
    expect(isOutdoors(undefined)).toBe(false);
  });
});

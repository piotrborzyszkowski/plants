import { generateOccurrencesForReminders } from '../reminderService';
import type { Reminder } from '../../models';

function reminder(overrides: Partial<Reminder> = {}): Reminder {
  return {
    id: 'r1',
    plant_id: 'p1',
    plant_name: 'Lavender',
    category: 'watering',
    short_name: 'Water',
    description: '',
    pattern_type: 'TIMES_PER_WEEK',
    times_per_week: 1,
    start_month_day: '01-01',
    end_month_day: '12-31',
    time_of_day: '09:00',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Occurrences in the first seven days, which is one full cycle. */
function firstWeek(occurrences: Array<{ date: string }>): string[] {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const endIso = end.toISOString().slice(0, 10);
  return occurrences.filter((o) => o.date < endIso).map((o) => o.date);
}

describe('TIMES_PER_WEEK', () => {
  it.each([1, 2, 3, 4, 5, 6, 7])(
    'generates exactly %s occurrences in a week',
    (timesPerWeek) => {
      // The whole point of the field: a reminder must keep the cadence
      // its own label claims. Stepping by floor(7/n) used to collapse 4,
      // 5 and 6 into a daily reminder.
      const occurrences = generateOccurrencesForReminders(
        [reminder({ times_per_week: timesPerWeek })],
        70,
      );
      expect(firstWeek(occurrences)).toHaveLength(timesPerWeek);
    },
  );

  it('spreads them through the week rather than bunching them up front', () => {
    const occurrences = generateOccurrencesForReminders(
      [reminder({ times_per_week: 3 })],
      7,
    );
    const days = firstWeek(occurrences).map((date) =>
      Math.round(
        (new Date(date).getTime() - new Date(firstWeek(occurrences)[0]).getTime()) /
          86400000,
      ),
    );
    expect(days).toEqual([0, 2, 5]);
  });

  it('keeps the cadence going week after week', () => {
    const occurrences = generateOccurrencesForReminders(
      [reminder({ times_per_week: 2 })],
      28,
    );
    // Four weeks at twice a week, give or take the horizon boundary.
    expect(occurrences.length).toBeGreaterThanOrEqual(8);
  });

  it('clamps a hand-edited frequency to the range the contract allows', () => {
    // A stored reminder can be edited; 0 must not stall the loop and 99
    // must not generate ninety-nine reminders in a week.
    expect(
      firstWeek(generateOccurrencesForReminders([reminder({ times_per_week: 0 })], 7)),
    ).toHaveLength(1);
    expect(
      firstWeek(generateOccurrencesForReminders([reminder({ times_per_week: 99 })], 7)),
    ).toHaveLength(7);
  });

  it('never generates two occurrences for the same day', () => {
    const occurrences = generateOccurrencesForReminders(
      [reminder({ times_per_week: 7 })],
      21,
    );
    const dates = occurrences.map((o) => o.date);
    expect(new Set(dates).size).toBe(dates.length);
  });
});

describe('seasonal windows', () => {
  it('generates nothing outside the reminder window', () => {
    // A window that cannot contain today, whatever today is: one day
    // long, and set to a date at least a month away either side.
    const now = new Date();
    const far = new Date(now);
    far.setMonth(far.getMonth() + 5);
    const monthDay = `${`${far.getMonth() + 1}`.padStart(2, '0')}-15`;

    const occurrences = generateOccurrencesForReminders(
      [reminder({ start_month_day: monthDay, end_month_day: monthDay })],
      30,
    );
    expect(occurrences).toEqual([]);
  });

  it('skips reminders that are switched off', () => {
    expect(
      generateOccurrencesForReminders([reminder({ active: false })], 30),
    ).toEqual([]);
  });
});

describe('EVERY_N_WEEKS', () => {
  it('steps by whole weeks', () => {
    const occurrences = generateOccurrencesForReminders(
      [reminder({ pattern_type: 'EVERY_N_WEEKS', every_n_weeks: 2, times_per_week: undefined })],
      28,
    );
    const gaps = occurrences
      .slice(1)
      .map(
        (o, i) =>
          (new Date(o.date).getTime() - new Date(occurrences[i].date).getTime()) /
          86400000,
      );
    expect(gaps.every((gap) => gap === 14)).toBe(true);
  });

  it('reads a stored zero as weekly, not daily', () => {
    // Clamping the interval in days rather than the weeks turned
    // "every 0 weeks" into a reminder that fired every morning.
    const occurrences = generateOccurrencesForReminders(
      [reminder({ pattern_type: 'EVERY_N_WEEKS', every_n_weeks: 0 })],
      14,
    );
    expect(occurrences).toHaveLength(3);
  });
});

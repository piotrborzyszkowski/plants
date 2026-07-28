import {
  cadenceFromSpec,
  candidateToFormValues,
  describeCadence,
  effectiveCadence,
  effectiveLight,
  profileWithOverrides,
} from '../plantCare';
import type { PlantCareSnapshot, Plant } from '../../models';
import type { CandidateSummary, WateringSpec } from '../../api';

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

function snapshot(profileOverrides: Record<string, unknown> = {}): PlantCareSnapshot {
  return {
    schemaVersion: 4,
    profile: {
      identity: { botanicalName: 'Lavandula angustifolia', commonName: 'Lavender' },
      watering: watering(),
      sun: { outdoor: 'full_sun', indoor: null },
      ...profileOverrides,
    },
    fetchedAt: '2026-07-01T00:00:00.000Z',
    conditionsKey: 'k',
  } as unknown as PlantCareSnapshot;
}

function plant(overrides: Partial<Plant> = {}): Plant {
  return { id: 'p1', name: 'Lavender', ...overrides } as unknown as Plant;
}

describe('effective cadence', () => {
  it('reads the profile when the user has set nothing', () => {
    expect(effectiveCadence(plant({ care: snapshot() }))).toEqual({
      patternType: 'EVERY_N_DAYS',
      everyNDays: 10,
    });
  });

  it("prefers the owner's own schedule over the model's", () => {
    expect(
      effectiveCadence(
        plant({
          care: snapshot(),
          careOverrides: { watering: { patternType: 'TIMES_PER_WEEK', timesPerWeek: 2 } },
        }),
      ),
    ).toEqual({ patternType: 'TIMES_PER_WEEK', timesPerWeek: 2 });
  });

  it('works for a hand-added plant with no profile at all', () => {
    expect(
      effectiveCadence(
        plant({ careOverrides: { watering: { patternType: 'EVERY_N_DAYS', everyNDays: 3 } } }),
      ),
    ).toEqual({ patternType: 'EVERY_N_DAYS', everyNDays: 3 });
  });

  it('is null when nothing is known', () => {
    expect(effectiveCadence(plant())).toBeNull();
  });

  it('translates a TIMES_PER_WEEK profile without inventing days', () => {
    expect(
      cadenceFromSpec(
        watering({ patternType: 'TIMES_PER_WEEK', everyNDays: null, timesPerWeek: 3 }),
      ),
    ).toEqual({ patternType: 'TIMES_PER_WEEK', timesPerWeek: 3 });
  });
});

describe('effective light', () => {
  it('takes whichever sun scale the profile filled', () => {
    expect(effectiveLight(plant({ care: snapshot() }))).toBe('full_sun');
    expect(
      effectiveLight(
        plant({ care: snapshot({ sun: { outdoor: null, indoor: 'low_light' } }) }),
      ),
    ).toBe('low_light');
  });

  it("prefers the owner's answer", () => {
    expect(
      effectiveLight(plant({ care: snapshot(), careOverrides: { light: 'full_shade' } })),
    ).toBe('full_shade');
  });

  it('is null when nothing is known', () => {
    expect(effectiveLight(plant())).toBeNull();
  });
});

describe('profileWithOverrides', () => {
  it('leaves the profile alone when nothing was overridden', () => {
    const snap = snapshot();
    expect(profileWithOverrides(snap, {})).toBe(snap.profile);
    expect(profileWithOverrides(snap, undefined)).toBe(snap.profile);
  });

  it("sends the owner's cadence, since the prompt treats it as authoritative", () => {
    // Otherwise the user corrects the schedule, regenerates the plan,
    // and is handed the model's cadence straight back.
    const result = profileWithOverrides(snapshot(), {
      watering: { patternType: 'TIMES_PER_WEEK', timesPerWeek: 3 },
    });
    expect(result.watering).toMatchObject({
      patternType: 'TIMES_PER_WEEK',
      timesPerWeek: 3,
      everyNDays: null,
    });
  });

  it('nulls the unused cadence field, as the contract requires', () => {
    const result = profileWithOverrides(snapshot(), {
      watering: { patternType: 'EVERY_N_DAYS', everyNDays: 4 },
    });
    expect(result.watering.everyNDays).toBe(4);
    expect(result.watering.timesPerWeek).toBeNull();
  });

  it('keeps every other part of the profile', () => {
    // A corrected cadence must not cost the soil, hardiness or pruning
    // advice that came with it.
    const snap = snapshot();
    const result = profileWithOverrides(snap, {
      watering: { patternType: 'EVERY_N_DAYS', everyNDays: 4 },
    });
    expect(result.identity).toBe(snap.profile.identity);
    expect(result.watering.checkBeforeWatering).toBe(
      snap.profile.watering.checkBeforeWatering,
    );
  });
});

describe('describeCadence', () => {
  it.each([
    [{ patternType: 'EVERY_N_DAYS' as const, everyNDays: 10 }, 'Every 10 days'],
    [{ patternType: 'EVERY_N_DAYS' as const, everyNDays: 1 }, 'Daily'],
    [{ patternType: 'TIMES_PER_WEEK' as const, timesPerWeek: 3 }, '3 times a week'],
    [{ patternType: 'TIMES_PER_WEEK' as const, timesPerWeek: 1 }, 'Once a week'],
  ])('reads %j as "%s"', (cadence, expected) => {
    expect(describeCadence(cadence)).toBe(expected);
  });

  it('does not claim a cadence it was given no number for', () => {
    expect(describeCadence({ patternType: 'EVERY_N_DAYS' })).toBe('As needed');
  });
});

describe('candidateToFormValues', () => {
  it('fills identity only — care arrives structured, from the profile', () => {
    const candidate = {
      identity: { commonName: 'Lavender', botanicalName: 'Lavandula angustifolia' },
      headline: 'Aromatic silver foliage.',
    } as unknown as CandidateSummary;

    expect(candidateToFormValues(candidate)).toEqual({
      name: 'Lavender',
      species: 'Lavandula angustifolia',
      notes: 'Aromatic silver foliage.',
    });
  });
});

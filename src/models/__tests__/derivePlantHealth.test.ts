import { derivePlantHealth, PlantHealth } from '../index';
import type { Plant } from '../index';

function plant(overrides: Partial<Plant> = {}): Plant {
  return { id: 'p1', name: 'Fern', ...overrides } as unknown as Plant;
}

const snapshot = { schemaVersion: 4, profile: {}, fetchedAt: '', conditionsKey: '' } as never;

it('flags a plant nothing is known about', () => {
  expect(derivePlantHealth(plant())).toBe(PlantHealth.ATTENTION);
});

it('accepts a fetched profile as knowing how to care for it', () => {
  expect(derivePlantHealth(plant({ care: snapshot }))).toBe(PlantHealth.HEALTHY);
});

it("accepts the owner's own answers just as readily", () => {
  // Where the answer came from is not the question — whether the app
  // knows how to look after the plant is.
  expect(
    derivePlantHealth(
      plant({
        careOverrides: {
          watering: { patternType: 'EVERY_N_DAYS', everyNDays: 7 },
          light: 'low_light',
        },
      }),
    ),
  ).toBe(PlantHealth.HEALTHY);
});

it('still flags a plant with only half the answer', () => {
  expect(
    derivePlantHealth(
      plant({ careOverrides: { watering: { patternType: 'EVERY_N_DAYS', everyNDays: 7 } } }),
    ),
  ).toBe(PlantHealth.ATTENTION);
});

it('does not count a bare note as knowing anything', () => {
  expect(derivePlantHealth(plant({ careOverrides: { note: 'pretty' } }))).toBe(
    PlantHealth.ATTENTION,
  );
});

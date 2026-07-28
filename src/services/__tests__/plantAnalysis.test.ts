jest.mock('../../api', () => ({
  __esModule: true,
  ...jest.requireActual('../../api'),
  identifyPlant: jest.fn(),
  photoUriToPayload: jest.fn(async () => ({
    photoBase64: 'AAA',
    mediaType: 'image/jpeg',
  })),
}));

jest.mock('../../config', () => ({
  __esModule: true,
  environment: { features: { aiAnalysis: true } },
}));

import { analyzePlant } from '../plantAnalysis';
import { identifyPlant } from '../../api';
import type { CandidateSummary, IdentifyResponse } from '../../api';
import type { Plant } from '../../models';

const identifyPlantMock = identifyPlant as jest.Mock;

function candidate(botanicalName: string, commonName = 'Lavender'): CandidateSummary {
  return {
    identity: { botanicalName, commonName, alsoKnownAs: [], genus: '', family: '', cultivar: null },
    certainty: { score: 90, band: 'very_high' },
    match: null,
    headline: 'Aromatic silver foliage.',
    disambiguation: null,
  } as unknown as CandidateSummary;
}

function response(overrides: Partial<IdentifyResponse> = {}): IdentifyResponse {
  return {
    schemaVersion: 4,
    outcome: 'identified',
    candidates: [candidate('Lavandula angustifolia')],
    guidance: null,
    ...overrides,
  } as IdentifyResponse;
}

function plant(overrides: Partial<Plant> = {}): Plant {
  return {
    id: 'p1',
    name: 'Lavender',
    species: 'Lavandula angustifolia',
    notes: '',
    ...overrides,
  } as unknown as Plant;
}

beforeEach(() => {
  jest.clearAllMocks();
  identifyPlantMock.mockResolvedValue(response());
});

describe('the request', () => {
  it('tells the model what we think it is looking at', async () => {
    await analyzePlant({
      plant: plant({
        identity: {
          botanicalName: 'Lavandula angustifolia',
          commonName: 'Lavender',
        } as never,
      }),
      photoUri: 'file:///photo.jpg',
    });

    const sent = identifyPlantMock.mock.calls[0][0];
    expect(sent.textNote).toMatch(/Lavandula angustifolia/);
    expect(sent.photoBase64).toBe('AAA');
  });

  it('passes the area context, which shapes the answer', async () => {
    await analyzePlant({
      plant: plant(),
      photoUri: null,
      area: { name: 'South balcony', description: 'Windy' } as never,
    });
    expect(identifyPlantMock.mock.calls[0][0]).toMatchObject({
      areaName: 'South balcony',
      areaDescription: 'Windy',
    });
  });

  it('works without a photo — a check can be text-only', async () => {
    await analyzePlant({ plant: plant(), photoUri: null });
    expect(identifyPlantMock.mock.calls[0][0].photoBase64).toBeUndefined();
  });
});

describe('identity comparison', () => {
  it('agrees when the botanical names match', async () => {
    const result = await analyzePlant({ plant: plant(), photoUri: null });
    expect(result.identityAgrees).toBe(true);
  });

  it('ignores casing and stray whitespace', async () => {
    const result = await analyzePlant({
      plant: plant({ species: '  lavandula ANGUSTIFOLIA ' }),
      photoUri: null,
    });
    expect(result.identityAgrees).toBe(true);
  });

  it('disagrees when the model names something else', async () => {
    // The finding that matters: wrong identity means wrong care from
    // here on.
    identifyPlantMock.mockResolvedValue(
      response({ candidates: [candidate('Rosmarinus officinalis', 'Rosemary')] }),
    );
    const result = await analyzePlant({ plant: plant(), photoUri: null });
    expect(result.identityAgrees).toBe(false);
    expect(result.candidate?.identity.commonName).toBe('Rosemary');
  });

  it('has no opinion about a plant with no identity of its own', async () => {
    // Nothing to compare is not the same as a mismatch, and must not
    // render as "this looks like something else".
    const result = await analyzePlant({
      plant: plant({ species: '', identity: undefined }),
      photoUri: null,
    });
    expect(result.identityAgrees).toBeNull();
  });

  it('has no opinion when nothing was identified', async () => {
    identifyPlantMock.mockResolvedValue(
      response({ outcome: 'uncertain', candidates: [], guidance: 'Try a closer photo.' }),
    );
    const result = await analyzePlant({ plant: plant(), photoUri: null });
    expect(result.identityAgrees).toBeNull();
    expect(result.candidate).toBeNull();
  });
});

describe('empty outcomes', () => {
  it('passes the guidance through rather than failing', async () => {
    // These arrive as HTTP 200 and must render as advice, not an error.
    identifyPlantMock.mockResolvedValue(
      response({
        outcome: 'no_plant_detected',
        candidates: [],
        guidance: 'That looks like a mug.',
      }),
    );
    const result = await analyzePlant({ plant: plant(), photoUri: null });
    expect(result.outcome).toBe('no_plant_detected');
    expect(result.guidance).toBe('That looks like a mug.');
  });
});

describe('suggestions', () => {
  it('reads the schedule the plant actually has', async () => {
    const result = await analyzePlant({
      plant: plant({
        careOverrides: { watering: { patternType: 'EVERY_N_DAYS', everyNDays: 10 } },
      }),
      photoUri: null,
    });
    expect(result.suggestions[0]).toMatch(/every 10 days/i);
  });

  it('says so when there is no schedule yet', async () => {
    const result = await analyzePlant({ plant: plant(), photoUri: null });
    expect(result.suggestions[0]).toMatch(/no watering schedule/i);
  });

  it('surfaces the profile\'s own problems to look for', async () => {
    const result = await analyzePlant({
      plant: plant({
        care: {
          schemaVersion: 4,
          fetchedAt: '',
          conditionsKey: '',
          profile: {
            watering: { patternType: 'EVERY_N_DAYS', everyNDays: 7, winterFactor: 0 },
            commonProblems: ['Root rot in wet soil'],
          },
        } as never,
      }),
      photoUri: null,
    });
    expect(result.suggestions.join(' ')).toMatch(/root rot in wet soil/i);
    expect(result.suggestions.join(' ')).toMatch(/no water at all once dormant/i);
  });
});

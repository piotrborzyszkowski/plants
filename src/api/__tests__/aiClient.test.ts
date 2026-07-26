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
  generateCarePlan,
  carePlanReminderToInput,
  type CarePlanReminder,
} from '../aiClient';
import { postJson } from '../httpClient';

const postJsonMock = postJson as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  postJsonMock.mockResolvedValue({ candidates: [] });
});

describe('endpoints', () => {
  it.each([
    ['identify', () => identifyPlant({ textNote: 'green thing' }), '/v2/ai/identify'],
    ['suggest', () => suggestPlantsForArea({ areaName: 'Balcony' }), '/v2/ai/suggest'],
    [
      'care-plan',
      () => generateCarePlan({ plant: { id: 'p1' } }),
      '/v2/ai/care-plan',
    ],
  ])('%s posts to %s', async (_label, call, path) => {
    await call();
    expect(postJsonMock.mock.calls[0][0]).toBe(path);
  });

  it.each([
    ['identify', () => identifyPlant({ textNote: 'x' })],
    ['suggest', () => suggestPlantsForArea({})],
    ['care-plan', () => generateCarePlan({ plant: {} })],
  ])('%s uses the long AI timeout, not the short default', async (_label, call) => {
    await call();
    expect(postJsonMock.mock.calls[0][2]).toEqual({ timeoutMs: 90_000 });
  });
});

describe('request bodies', () => {
  it('injects the configured locale', async () => {
    await identifyPlant({ textNote: 'green thing' });
    expect(postJsonMock.mock.calls[0][1]).toEqual({
      locale: 'en',
      textNote: 'green thing',
    });
  });

  it('lets an explicit locale win over the configured one', async () => {
    await identifyPlant({ textNote: 'x', locale: 'pl' });
    expect(postJsonMock.mock.calls[0][1].locale).toBe('pl');
  });

  it('passes the photo fields through', async () => {
    await identifyPlant({ photoBase64: 'AAAA', mediaType: 'image/jpeg' });
    expect(postJsonMock.mock.calls[0][1]).toMatchObject({
      photoBase64: 'AAAA',
      mediaType: 'image/jpeg',
    });
  });

  it('sends the area context for suggestions', async () => {
    await suggestPlantsForArea({
      areaName: 'Balcony',
      existingPlants: ['Fern'],
      climateContext: 'zone 7',
    });
    expect(postJsonMock.mock.calls[0][1]).toMatchObject({
      areaName: 'Balcony',
      existingPlants: ['Fern'],
      climateContext: 'zone 7',
    });
  });

  it('sends plant, area and existing reminders for a care plan', async () => {
    await generateCarePlan({
      plant: { id: 'p1' },
      area: { id: 'a1' },
      existingReminders: [],
    });
    expect(postJsonMock.mock.calls[0][1]).toMatchObject({
      plant: { id: 'p1' },
      area: { id: 'a1' },
      existingReminders: [],
    });
  });
});

describe('responses', () => {
  it('returns the candidate list', async () => {
    const candidates = [{ name: 'Fern', matchScore: 90 }];
    postJsonMock.mockResolvedValue({ candidates });
    await expect(identifyPlant({ textNote: 'x' })).resolves.toEqual({ candidates });
  });

  it('passes an empty candidate list straight through', async () => {
    // Over-constrained suggest requests legitimately return nothing;
    // that is an empty state, not an error.
    postJsonMock.mockResolvedValue({ candidates: [] });
    await expect(suggestPlantsForArea({})).resolves.toEqual({ candidates: [] });
  });
});

describe('carePlanReminderToInput', () => {
  const base: CarePlanReminder = {
    category: 'watering' as CarePlanReminder['category'],
    short_name: 'Water me',
    description: 'Give it a drink',
    pattern_type: 'interval' as CarePlanReminder['pattern_type'],
    every_n_weeks: 2,
    times_per_week: null,
    start_month_day: '03-01',
    end_month_day: '10-31',
    time_of_day: '09:00',
  };

  it('injects the plant id and name, as the contract requires', () => {
    const input = carePlanReminderToInput(base, { id: 'p1', name: 'Ferny' });
    expect(input).toMatchObject({ plant_id: 'p1', plant_name: 'Ferny', active: true });
  });

  it('carries the cadence across', () => {
    const input = carePlanReminderToInput(base, { id: 'p1', name: 'Ferny' });
    expect(input.every_n_weeks).toBe(2);
    expect(input.times_per_week).toBeUndefined();
  });

  it('maps the other cadence shape', () => {
    const input = carePlanReminderToInput(
      { ...base, every_n_weeks: null, times_per_week: 3 },
      { id: 'p1', name: 'Ferny' },
    );
    expect(input.every_n_weeks).toBeUndefined();
    expect(input.times_per_week).toBe(3);
  });

  it('preserves the seasonal window and time of day', () => {
    const input = carePlanReminderToInput(base, { id: 'p1', name: 'Ferny' });
    expect(input).toMatchObject({
      start_month_day: '03-01',
      end_month_day: '10-31',
      time_of_day: '09:00',
    });
  });
});

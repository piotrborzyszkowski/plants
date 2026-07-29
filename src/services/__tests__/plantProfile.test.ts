jest.mock('../../config', () => ({
  environment: { features: { aiAnalysis: true } },
}));

jest.mock('../../api', () => ({
  getPlantProfile: jest.fn(),
  plantProfileCacheKey: jest.requireActual('../../api/aiClient').plantProfileCacheKey,
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchPlantProfile } from '../plantProfile';
import { getPlantProfile } from '../../api';
import type { CandidateSummary, LocalConditions, PlantProfile } from '../../api';

const getPlantProfileMock = getPlantProfile as jest.Mock;

const CANDIDATE: Pick<CandidateSummary, 'identity'> = {
  identity: {
    commonName: 'Lavender',
    alsoKnownAs: [],
    botanicalName: 'Lavandula angustifolia',
    genus: 'Lavandula',
    family: 'Lamiaceae',
    cultivar: "'Hidcote'",
  },
};

const OUTDOOR: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '7b' }, windExposure: 'normal' },
};

function profileFor(name: string): PlantProfile {
  return { identity: { botanicalName: name } } as unknown as PlantProfile;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  getPlantProfileMock.mockResolvedValue({
    schemaVersion: 4,
    profile: profileFor('Lavandula angustifolia'),
  });
});

describe('fetchPlantProfile', () => {
  it('fetches with the botanical name, not just the common one', async () => {
    await fetchPlantProfile(CANDIDATE, OUTDOOR);

    expect(getPlantProfileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        botanicalName: 'Lavandula angustifolia',
        commonName: 'Lavender',
        cultivar: "'Hidcote'",
        conditions: OUTDOOR,
      }),
    );
  });

  it('reports a first fetch as not cached', async () => {
    await expect(fetchPlantProfile(CANDIDATE, OUTDOOR)).resolves.toMatchObject({
      fromCache: false,
    });
  });

  it('serves the second call from cache, spending no quota', async () => {
    await fetchPlantProfile(CANDIDATE, OUTDOOR);
    getPlantProfileMock.mockClear();

    const second = await fetchPlantProfile(CANDIDATE, OUTDOOR);

    expect(second.fromCache).toBe(true);
    expect(getPlantProfileMock).not.toHaveBeenCalled();
  });

  it('does not reuse a profile from different conditions', async () => {
    // A profile is only valid for the place it was fetched for —
    // hardiness in zone 7b says nothing about zone 4a.
    await fetchPlantProfile(CANDIDATE, OUTDOOR);
    getPlantProfileMock.mockClear();

    const colder: LocalConditions = {
      setting: 'outdoor',
      outdoor: { climateZone: { system: 'USDA', zone: '4a' }, windExposure: 'normal' },
    };
    await fetchPlantProfile(CANDIDATE, colder);

    expect(getPlantProfileMock).toHaveBeenCalledTimes(1);
  });

  it('does not reuse an outdoor profile indoors', async () => {
    await fetchPlantProfile(CANDIDATE, OUTDOOR);
    getPlantProfileMock.mockClear();

    await fetchPlantProfile(CANDIDATE, {
      setting: 'indoor',
      indoor: { humidity: { level: 'average' } },
    });

    expect(getPlantProfileMock).toHaveBeenCalledTimes(1);
  });

  it('propagates a fetch failure rather than caching it', async () => {
    getPlantProfileMock.mockRejectedValue(new Error('quota'));
    await expect(fetchPlantProfile(CANDIDATE, OUTDOOR)).rejects.toThrow('quota');

    getPlantProfileMock.mockResolvedValue({
      schemaVersion: 4,
      profile: profileFor('Lavandula angustifolia'),
    });
    await expect(fetchPlantProfile(CANDIDATE, OUTDOOR)).resolves.toMatchObject({
      fromCache: false,
    });
  });

  it('still returns the profile when the cache write fails', async () => {
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('disk full'));
    await expect(fetchPlantProfile(CANDIDATE, OUTDOOR)).resolves.toMatchObject({
      fromCache: false,
    });
  });

  it('works with no conditions at all', async () => {
    await expect(fetchPlantProfile(CANDIDATE)).resolves.toMatchObject({
      fromCache: false,
    });
  });
});

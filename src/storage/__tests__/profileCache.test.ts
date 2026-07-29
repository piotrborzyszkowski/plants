import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getCachedProfile,
  putCachedProfile,
  clearProfileCache,
} from '../profileCache';
import type { PlantProfile } from '../../api';

function profile(botanicalName: string): PlantProfile {
  return { identity: { botanicalName } } as unknown as PlantProfile;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.useRealTimers();
});

describe('profile cache', () => {
  it('round-trips a profile by key', async () => {
    await putCachedProfile('lavandula|outdoor|7b', profile('Lavandula angustifolia'));

    const cached = await getCachedProfile('lavandula|outdoor|7b');
    expect(cached?.identity.botanicalName).toBe('Lavandula angustifolia');
  });

  it('misses on an unknown key', async () => {
    await expect(getCachedProfile('nothing|indoor|none')).resolves.toBeNull();
  });

  it('keeps entries for different keys apart', async () => {
    await putCachedProfile('ficus|indoor|none', profile('Ficus lyrata'));
    await putCachedProfile('ficus|outdoor|9a', profile('Ficus carica'));

    await expect(getCachedProfile('ficus|indoor|none')).resolves.toMatchObject({
      identity: { botanicalName: 'Ficus lyrata' },
    });
    await expect(getCachedProfile('ficus|outdoor|9a')).resolves.toMatchObject({
      identity: { botanicalName: 'Ficus carica' },
    });
  });

  it('overwrites an existing key', async () => {
    await putCachedProfile('k', profile('Old'));
    await putCachedProfile('k', profile('New'));
    await expect(getCachedProfile('k')).resolves.toMatchObject({
      identity: { botanicalName: 'New' },
    });
  });

  it('expires an entry past its TTL, and drops it', async () => {
    await putCachedProfile('k', profile('Stale'));

    // 31 days — past the 30-day TTL.
    const later = Date.now() + 31 * 24 * 60 * 60 * 1000;
    const spy = jest.spyOn(Date, 'now').mockReturnValue(later);

    await expect(getCachedProfile('k')).resolves.toBeNull();
    spy.mockRestore();

    // Evicted rather than re-checked on every read.
    const raw = await AsyncStorage.getItem('@plantera/ai/profileCache');
    expect(raw).not.toContain('Stale');
  });

  it('keeps an entry that is still within the TTL', async () => {
    await putCachedProfile('k', profile('Fresh'));

    const later = Date.now() + 29 * 24 * 60 * 60 * 1000;
    const spy = jest.spyOn(Date, 'now').mockReturnValue(later);
    await expect(getCachedProfile('k')).resolves.not.toBeNull();
    spy.mockRestore();
  });

  it('evicts the oldest entries once it is full', async () => {
    let now = Date.now();
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => (now += 1000));

    for (let i = 0; i < 55; i++) {
      await putCachedProfile(`key-${i}`, profile(`Plant ${i}`));
    }
    spy.mockRestore();

    // The first few are gone; the most recent survive.
    await expect(getCachedProfile('key-0')).resolves.toBeNull();
    await expect(getCachedProfile('key-54')).resolves.not.toBeNull();
  });

  it('empties on clear', async () => {
    await putCachedProfile('k', profile('X'));
    await clearProfileCache();
    await expect(getCachedProfile('k')).resolves.toBeNull();
  });
});

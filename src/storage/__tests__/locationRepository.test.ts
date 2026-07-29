import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearLocations,
  createLocation,
  deleteLocation,
  getActiveLocationId,
  getAllLocations,
  getDefaultLocation,
  getLocationById,
  getLocationByKind,
  setActiveLocationId,
  updateLocation,
} from '../locationRepository';
import { resetSchemaGuardForTests } from '../schemaVersion';
import type { LocalConditions } from '../../api';

const GARDEN: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '7b' }, windExposure: 'normal' },
};

const WINDIER_GARDEN: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '6a' }, windExposure: 'windy' },
};

const HOME: LocalConditions = {
  setting: 'indoor',
  indoor: { humidity: { level: 'dry' }, temperatureRegime: 'heated' },
};

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  resetSchemaGuardForTests();
});

describe('storing the user’s places', () => {
  it('keeps a garden and a home side by side, each with its own climate', async () => {
    await createLocation({ kind: 'garden', conditions: GARDEN });
    await createLocation({ kind: 'home', conditions: HOME });

    const all = await getAllLocations();
    expect(all.map((l) => l.kind)).toEqual(['garden', 'home']);
    expect((await getLocationByKind('garden'))?.conditions).toEqual(GARDEN);
    expect((await getLocationByKind('home'))?.conditions).toEqual(HOME);
  });

  it('refuses conditions the API would reject', async () => {
    await expect(
      createLocation({
        kind: 'home',
        conditions: { setting: 'indoor', outdoor: GARDEN.outdoor } as LocalConditions,
      }),
    ).rejects.toThrow();
  });

  it('refuses conditions that do not belong to the kind', async () => {
    // A garden holding indoor humidity would send every outdoor answer
    // looking for a climate zone that is not there.
    await expect(
      createLocation({ kind: 'garden', conditions: HOME }),
    ).rejects.toThrow(/outdoor/i);
    await expect(
      createLocation({ kind: 'home', conditions: GARDEN }),
    ).rejects.toThrow(/indoor/i);
  });

  it('refuses a second place of the same kind', async () => {
    await createLocation({ kind: 'garden', conditions: GARDEN });
    await expect(
      createLocation({ kind: 'garden', conditions: WINDIER_GARDEN }),
    ).rejects.toThrow(/already exists/i);
  });

  it('keeps what the describe-it flow produced, for re-editing', async () => {
    const garden = await createLocation({
      kind: 'garden',
      conditions: GARDEN,
      description: 'coastal California',
      interpretation: 'A mild coastal garden.',
      assumptions: ['Assumed loam soil.'],
      confidence: 'high',
    });

    const stored = await getLocationById(garden.id);
    expect(stored?.description).toBe('coastal California');
    expect(stored?.confidence).toBe('high');
  });

  it('drops a stored location whose conditions have become invalid', async () => {
    // Written by an older build, or a half-finished edit — it cannot be
    // sent, so it is not a usable location.
    await AsyncStorage.setItem(
      '@plantera/schema/version',
      JSON.stringify(require('../../models').SCHEMA_VERSION),
    );
    await AsyncStorage.setItem(
      '@plantera/locations',
      JSON.stringify([{ id: 'x', kind: 'garden', conditions: { setting: 'outdoor' } }]),
    );
    expect(await getAllLocations()).toEqual([]);
  });

  it('drops a stored location whose conditions belong to the other kind', async () => {
    await AsyncStorage.setItem(
      '@plantera/schema/version',
      JSON.stringify(require('../../models').SCHEMA_VERSION),
    );
    await AsyncStorage.setItem(
      '@plantera/locations',
      JSON.stringify([{ id: 'x', kind: 'garden', conditions: HOME }]),
    );
    expect(await getAllLocations()).toEqual([]);
  });

  it('updates one without touching the other', async () => {
    const garden = await createLocation({ kind: 'garden', conditions: GARDEN });
    const home = await createLocation({ kind: 'home', conditions: HOME });

    await updateLocation(garden.id, { conditions: WINDIER_GARDEN });

    expect((await getLocationById(garden.id))?.conditions).toEqual(WINDIER_GARDEN);
    expect((await getLocationById(home.id))?.conditions).toEqual(HOME);
  });

  it('refuses an update that breaks the kind/setting pairing', async () => {
    const garden = await createLocation({ kind: 'garden', conditions: GARDEN });
    await expect(
      updateLocation(garden.id, { conditions: HOME }),
    ).rejects.toThrow(/outdoor/i);
    // And the stored value is untouched.
    expect((await getLocationById(garden.id))?.conditions).toEqual(GARDEN);
  });

  it('deletes one and reports whether it existed', async () => {
    const garden = await createLocation({ kind: 'garden', conditions: GARDEN });
    expect(await deleteLocation(garden.id)).toBe(true);
    expect(await deleteLocation(garden.id)).toBe(false);
  });

  it('is nothing at all for a kind never set up', async () => {
    expect(await getLocationByKind('home')).toBeNull();
  });
});

describe('the default location', () => {
  it('is nothing at all before anything is stored', async () => {
    expect(await getDefaultLocation()).toBeNull();
  });

  it('is the first when none has been chosen', async () => {
    await createLocation({ kind: 'garden', conditions: GARDEN });
    await createLocation({ kind: 'home', conditions: HOME });
    expect((await getDefaultLocation())?.kind).toBe('garden');
  });

  it('is the chosen one once there is a choice', async () => {
    await createLocation({ kind: 'garden', conditions: GARDEN });
    const home = await createLocation({ kind: 'home', conditions: HOME });

    await setActiveLocationId(home.id);
    expect((await getDefaultLocation())?.kind).toBe('home');
  });

  it('falls back to the first when the chosen one is gone', async () => {
    const garden = await createLocation({ kind: 'garden', conditions: GARDEN });
    const home = await createLocation({ kind: 'home', conditions: HOME });

    await setActiveLocationId(home.id);
    await deleteLocation(home.id);

    expect((await getDefaultLocation())?.id).toBe(garden.id);
    expect(await getActiveLocationId()).toBeNull();
  });
});

describe('clearing', () => {
  it('forgets the locations and the choice', async () => {
    const garden = await createLocation({ kind: 'garden', conditions: GARDEN });
    await setActiveLocationId(garden.id);

    await clearLocations();

    expect(await getAllLocations()).toEqual([]);
    expect(await getActiveLocationId()).toBeNull();
  });
});

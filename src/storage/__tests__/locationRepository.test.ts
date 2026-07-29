import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearLocations,
  createLocation,
  deleteLocation,
  getActiveLocationId,
  getAllLocations,
  getDefaultLocation,
  getLocationById,
  setActiveLocationId,
  updateLocation,
} from '../locationRepository';
import { resetSchemaGuardForTests } from '../schemaVersion';
import type { LocalConditions } from '../../api';

const HOME: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '7b' }, windExposure: 'normal' },
};

const ALLOTMENT: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '6a' }, windExposure: 'windy' },
};

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  resetSchemaGuardForTests();
});

describe('storing several places', () => {
  it('keeps more than one, each with its own climate', async () => {
    // The whole reason for a list: an allotment is not the home.
    await createLocation({ name: 'Home', conditions: HOME });
    await createLocation({ name: 'Allotment', conditions: ALLOTMENT });

    const all = await getAllLocations();
    expect(all.map((l) => l.name)).toEqual(['Home', 'Allotment']);
    expect(all[1].conditions.outdoor?.climateZone.zone).toBe('6a');
  });

  it('refuses conditions the API would reject', async () => {
    await expect(
      createLocation({
        name: 'Broken',
        conditions: { setting: 'indoor', outdoor: HOME.outdoor } as LocalConditions,
      }),
    ).rejects.toThrow(/branch/i);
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
      JSON.stringify([{ id: 'x', name: 'Half', conditions: { setting: 'outdoor' } }]),
    );
    expect(await getAllLocations()).toEqual([]);
  });

  it('updates one without touching the others', async () => {
    const home = await createLocation({ name: 'Home', conditions: HOME });
    const allotment = await createLocation({ name: 'Allotment', conditions: ALLOTMENT });

    await updateLocation(home.id, { conditions: ALLOTMENT });

    expect((await getLocationById(home.id))?.conditions).toEqual(ALLOTMENT);
    expect((await getLocationById(allotment.id))?.name).toBe('Allotment');
  });

  it('deletes one and reports whether it existed', async () => {
    const home = await createLocation({ name: 'Home', conditions: HOME });
    expect(await deleteLocation(home.id)).toBe(true);
    expect(await deleteLocation(home.id)).toBe(false);
  });
});

describe('the default location', () => {
  it('is nothing at all before anything is stored', async () => {
    expect(await getDefaultLocation()).toBeNull();
  });

  it('is the first when none has been chosen', async () => {
    await createLocation({ name: 'Home', conditions: HOME });
    await createLocation({ name: 'Allotment', conditions: ALLOTMENT });
    expect((await getDefaultLocation())?.name).toBe('Home');
  });

  it('is the chosen one once there is a choice', async () => {
    await createLocation({ name: 'Home', conditions: HOME });
    const allotment = await createLocation({ name: 'Allotment', conditions: ALLOTMENT });

    await setActiveLocationId(allotment.id);
    expect((await getDefaultLocation())?.name).toBe('Allotment');
  });

  it('falls back to the first when the chosen one is gone', async () => {
    const home = await createLocation({ name: 'Home', conditions: HOME });
    const allotment = await createLocation({ name: 'Allotment', conditions: ALLOTMENT });

    await setActiveLocationId(allotment.id);
    await deleteLocation(allotment.id);

    expect((await getDefaultLocation())?.id).toBe(home.id);
    expect(await getActiveLocationId()).toBeNull();
  });
});

describe('clearing', () => {
  it('forgets the locations and the choice', async () => {
    const home = await createLocation({ name: 'Home', conditions: HOME });
    await setActiveLocationId(home.id);

    await clearLocations();

    expect(await getAllLocations()).toEqual([]);
    expect(await getActiveLocationId()).toBeNull();
  });
});

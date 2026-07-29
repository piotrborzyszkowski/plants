import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  conditionsForArea,
  defaultConditions,
  listLocations,
  saveConditionsForLocation,
} from '../locations';
import { createLocation, setActiveLocationId } from '../../storage/locationRepository';
import { resetSchemaGuardForTests } from '../../storage/schemaVersion';
import type { LocalConditions } from '../../api';
import type { Area } from '../../models';

const HOME: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '7b' }, windExposure: 'normal' },
};

const ALLOTMENT: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '6a' }, windExposure: 'windy' },
};

function area(locationId?: string): Pick<Area, 'locationId'> {
  return { locationId };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  resetSchemaGuardForTests();
});

describe('conditions for an area', () => {
  it('uses the climate of the location the area belongs to', async () => {
    // The point of the whole model: a bed at the allotment must not be
    // judged against the home's zone, or its hardiness verdict is wrong.
    await createLocation({ name: 'Home', conditions: HOME });
    const allotment = await createLocation({ name: 'Allotment', conditions: ALLOTMENT });

    const resolved = await conditionsForArea(area(allotment.id));
    expect(resolved?.outdoor?.climateZone.zone).toBe('6a');
  });

  it('falls back to the default for an area that names no location', async () => {
    // Every area today, since the UI creates only one location.
    await createLocation({ name: 'Home', conditions: HOME });
    expect((await conditionsForArea(area()))?.outdoor?.climateZone.zone).toBe('7b');
  });

  it('falls back to the default when the named location is gone', async () => {
    await createLocation({ name: 'Home', conditions: HOME });
    expect((await conditionsForArea(area('deleted')))?.outdoor?.climateZone.zone).toBe(
      '7b',
    );
  });

  it('is null when nothing has been set up at all', async () => {
    expect(await conditionsForArea(area())).toBeNull();
    expect(await defaultConditions()).toBeNull();
  });

  it('follows the active location for an unqualified question', async () => {
    await createLocation({ name: 'Home', conditions: HOME });
    const allotment = await createLocation({ name: 'Allotment', conditions: ALLOTMENT });
    await setActiveLocationId(allotment.id);

    expect((await defaultConditions())?.outdoor?.climateZone.zone).toBe('6a');
  });
});

describe('saving conditions', () => {
  it('creates the first location when there is none', async () => {
    await saveConditionsForLocation(HOME);
    const all = await listLocations();
    expect(all).toHaveLength(1);
    expect(all[0].name).toBe('Home');
  });

  it('updates the existing one rather than piling up duplicates', async () => {
    await saveConditionsForLocation(HOME);
    await saveConditionsForLocation(ALLOTMENT);

    const all = await listLocations();
    expect(all).toHaveLength(1);
    expect(all[0].conditions.outdoor?.climateZone.zone).toBe('6a');
  });

  it('writes to the named location when one is given', async () => {
    const home = await createLocation({ name: 'Home', conditions: HOME });
    const allotment = await createLocation({ name: 'Allotment', conditions: ALLOTMENT });

    await saveConditionsForLocation(HOME, allotment.id);

    const all = await listLocations();
    expect(all.find((l) => l.id === allotment.id)?.conditions).toEqual(HOME);
    expect(all.find((l) => l.id === home.id)?.conditions).toEqual(HOME);
  });

  it('refuses conditions the API would reject', async () => {
    await expect(
      saveConditionsForLocation({
        setting: 'outdoor',
        indoor: { humidity: { level: 'dry' } },
      } as LocalConditions),
    ).rejects.toThrow(/branch/i);
  });
});

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  conditionsForArea,
  defaultConditions,
  kindForSetting,
  listLocations,
  resolveLocation,
  saveConditionsForKind,
} from '../locations';
import { createLocation, setActiveLocationId } from '../../storage/locationRepository';
import { resetSchemaGuardForTests } from '../../storage/schemaVersion';
import type { LocalConditions } from '../../api';
import type { Area, Location } from '../../models';

const GARDEN: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '7b' }, windExposure: 'normal' },
};

const HOME: LocalConditions = {
  setting: 'indoor',
  indoor: { humidity: { level: 'dry' } },
};

type AreaRef = Pick<Area, 'locationId' | 'conditions'>;

function outdoorArea(locationId?: string): AreaRef {
  return { locationId, conditions: { setting: 'outdoor' } };
}

function indoorArea(locationId?: string): AreaRef {
  return { locationId, conditions: { setting: 'indoor' } };
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  resetSchemaGuardForTests();
});

describe('conditions for an area', () => {
  it('uses the location the area was created against', async () => {
    await createLocation({ kind: 'home', conditions: HOME });
    const garden = await createLocation({ kind: 'garden', conditions: GARDEN });

    const resolved = await conditionsForArea(outdoorArea(garden.id));
    expect(resolved?.outdoor?.climateZone.zone).toBe('7b');
  });

  it('matches an area with no location by its setting', async () => {
    // The case that matters: a balcony belongs to the garden and a
    // windowsill to the home, whichever was set up first.
    await createLocation({ kind: 'garden', conditions: GARDEN });
    await createLocation({ kind: 'home', conditions: HOME });

    expect((await conditionsForArea(outdoorArea()))?.setting).toBe('outdoor');
    expect((await conditionsForArea(indoorArea()))?.setting).toBe('indoor');
  });

  it('falls back to the setting match when the named location is gone', async () => {
    await createLocation({ kind: 'garden', conditions: GARDEN });
    const resolved = await conditionsForArea(outdoorArea('deleted'));
    expect(resolved?.outdoor?.climateZone.zone).toBe('7b');
  });

  it('answers with nothing rather than the wrong place', async () => {
    // A windowsill judged against the garden's climate zone is worse
    // than one judged against nothing at all.
    await createLocation({ kind: 'garden', conditions: GARDEN });
    expect(await conditionsForArea(indoorArea())).toBeNull();
  });

  it('is null when nothing has been set up at all', async () => {
    expect(await conditionsForArea(outdoorArea())).toBeNull();
    expect(await defaultConditions()).toBeNull();
  });

  it('follows the active location for an unqualified question', async () => {
    await createLocation({ kind: 'garden', conditions: GARDEN });
    const home = await createLocation({ kind: 'home', conditions: HOME });
    await setActiveLocationId(home.id);

    expect((await defaultConditions())?.setting).toBe('indoor');
  });
});

describe('the resolution rule, applied in render', () => {
  const locations: Location[] = [
    {
      id: 'g',
      kind: 'garden',
      conditions: GARDEN,
      createdAt: '',
      updatedAt: '',
    },
    { id: 'h', kind: 'home', conditions: HOME, createdAt: '', updatedAt: '' },
  ];

  it('agrees with the async path', () => {
    expect(resolveLocation(locations, outdoorArea())?.id).toBe('g');
    expect(resolveLocation(locations, indoorArea())?.id).toBe('h');
    expect(resolveLocation(locations, indoorArea('g'))?.id).toBe('g');
    expect(resolveLocation(locations, { locationId: undefined })?.id).toBe('g');
    expect(resolveLocation([], outdoorArea())).toBeNull();
  });

  it('maps a setting to the place it belongs to', () => {
    expect(kindForSetting('outdoor')).toBe('garden');
    expect(kindForSetting('indoor')).toBe('home');
  });
});

describe('saving conditions', () => {
  it('creates the place the first time it is described', async () => {
    await saveConditionsForKind('garden', GARDEN);
    const all = await listLocations();
    expect(all).toHaveLength(1);
    expect(all[0].kind).toBe('garden');
  });

  it('updates the existing one rather than piling up duplicates', async () => {
    await saveConditionsForKind('garden', GARDEN);
    await saveConditionsForKind('garden', {
      setting: 'outdoor',
      outdoor: { climateZone: { system: 'USDA', zone: '6a' }, windExposure: 'windy' },
    });

    const all = await listLocations();
    expect(all).toHaveLength(1);
    expect(all[0].conditions.outdoor?.climateZone.zone).toBe('6a');
  });

  it('keeps the two places independent', async () => {
    await saveConditionsForKind('garden', GARDEN);
    await saveConditionsForKind('home', HOME);

    const all = await listLocations();
    expect(all).toHaveLength(2);
    expect(all.find((l) => l.kind === 'garden')?.conditions).toEqual(GARDEN);
    expect(all.find((l) => l.kind === 'home')?.conditions).toEqual(HOME);
  });

  it('stores the interpretation alongside, for re-editing', async () => {
    await saveConditionsForKind('garden', GARDEN, {
      description: 'coastal California',
      interpretation: 'A mild coastal garden.',
      assumptions: ['Assumed loam soil.'],
      confidence: 'medium',
    });

    const [stored] = await listLocations();
    expect(stored.description).toBe('coastal California');
    expect(stored.assumptions).toEqual(['Assumed loam soil.']);
  });

  it('refuses conditions that belong to the other place', async () => {
    await expect(saveConditionsForKind('garden', HOME)).rejects.toThrow(/outdoor/i);
    await expect(saveConditionsForKind('home', GARDEN)).rejects.toThrow(/indoor/i);
  });

  it('refuses conditions the API would reject', async () => {
    await expect(
      saveConditionsForKind('garden', {
        setting: 'outdoor',
        indoor: { humidity: { level: 'dry' } },
      } as LocalConditions),
    ).rejects.toThrow();
  });
});

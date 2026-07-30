import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ConditionsProvider, useConditions } from '../ConditionsContext';
import { resetSchemaGuardForTests } from '../../storage/schemaVersion';
import { applyRemoteLocations } from '../../storage/locationRepository';
import { emitRemoteAppliedForTests } from '../../sync/syncEngine';
import type { LocalConditions } from '../../api';

const GARDEN: LocalConditions = {
  setting: 'outdoor',
  outdoor: { climateZone: { system: 'USDA', zone: '7b' }, windExposure: 'normal' },
  regionName: 'coastal California',
};

const HOME: LocalConditions = {
  setting: 'indoor',
  indoor: { humidity: { level: 'dry' }, temperatureRegime: 'heated' },
};

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ConditionsProvider>{children}</ConditionsProvider>
);

async function mounted() {
  const view = renderHook(() => useConditions(), { wrapper });
  await waitFor(() => expect(view.result.current.isLoading).toBe(false));
  return view;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  resetSchemaGuardForTests();
});

describe('the two places', () => {
  it('starts with neither, and prompts for onboarding', async () => {
    const { result } = await mounted();

    expect(result.current.hasConditions).toBe(false);
    expect(result.current.locationFor('garden')).toBeNull();
    expect(result.current.locationFor('home')).toBeNull();
  });

  it('keeps them independent', async () => {
    const { result } = await mounted();

    await act(async () => {
      await result.current.setConditionsFor('garden', GARDEN);
    });
    // One place described is enough to stop prompting, and says nothing
    // about the other.
    expect(result.current.hasConditions).toBe(true);
    expect(result.current.locationFor('home')).toBeNull();

    await act(async () => {
      await result.current.setConditionsFor('home', HOME);
    });

    expect(result.current.locations).toHaveLength(2);
    expect(result.current.locationFor('garden')?.conditions).toEqual(GARDEN);
    expect(result.current.locationFor('home')?.conditions).toEqual(HOME);
  });

  it('updates a place rather than adding a second of its kind', async () => {
    const { result } = await mounted();

    await act(async () => {
      await result.current.setConditionsFor('garden', GARDEN);
      await result.current.setConditionsFor('garden', {
        ...GARDEN,
        outdoor: { ...GARDEN.outdoor!, windExposure: 'windy' },
      });
    });

    expect(result.current.locations).toHaveLength(1);
    expect(result.current.locationFor('garden')?.conditions.outdoor?.windExposure).toBe(
      'windy',
    );
  });

  it('keeps the description so re-editing can re-run the interpreter', async () => {
    const { result } = await mounted();

    await act(async () => {
      await result.current.setConditionsFor('garden', GARDEN, {
        description: 'coastal California, south-facing slope',
        interpretation: 'A mild coastal garden.',
        assumptions: ['Assumed loam soil.'],
        confidence: 'high',
      });
    });

    expect(result.current.locationFor('garden')?.description).toBe(
      'coastal California, south-facing slope',
    );
  });

  it('forgets everything on clear, so the prompt returns', async () => {
    const { result } = await mounted();

    await act(async () => {
      await result.current.setConditionsFor('garden', GARDEN);
    });
    await act(async () => {
      await result.current.clearConditions();
    });

    expect(result.current.hasConditions).toBe(false);
  });
});

describe('resolving an area during render', () => {
  it('sends each area to the place its setting belongs to', async () => {
    const { result } = await mounted();

    await act(async () => {
      await result.current.setConditionsFor('garden', GARDEN);
      await result.current.setConditionsFor('home', HOME);
    });

    const balcony = { conditions: { setting: 'outdoor' as const } };
    const windowsill = { conditions: { setting: 'indoor' as const } };

    expect(result.current.conditionsForArea(balcony)?.setting).toBe('outdoor');
    expect(result.current.conditionsForArea(windowsill)?.setting).toBe('indoor');
  });

  it('answers with nothing rather than the other place', async () => {
    const { result } = await mounted();

    await act(async () => {
      await result.current.setConditionsFor('garden', GARDEN);
    });

    const windowsill = { conditions: { setting: 'indoor' as const } };
    expect(result.current.conditionsForArea(windowsill)).toBeNull();
  });

  it('prefers the area’s own location over the setting match', async () => {
    const { result } = await mounted();

    await act(async () => {
      await result.current.setConditionsFor('garden', GARDEN);
      await result.current.setConditionsFor('home', HOME);
    });

    const gardenId = result.current.locationFor('garden')!.id;
    const oddity = {
      locationId: gardenId,
      conditions: { setting: 'indoor' as const },
    };

    expect(result.current.conditionsForArea(oddity)?.setting).toBe('outdoor');
  });
});

describe('a background sync pulling in a location', () => {
  it('shows up without ever setting isLoading back to true', async () => {
    const { result } = await mounted();
    expect(result.current.locations).toHaveLength(0);

    // Simulate what the sync engine does after applying a pulled page:
    // write the entity via the sync-only path, then announce it.
    await applyRemoteLocations([
      {
        id: 'remote-garden',
        deleted: false,
        data: {
          id: 'remote-garden',
          kind: 'garden',
          conditions: GARDEN,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    ]);

    let sawLoadingDuringRefresh = false;
    await act(async () => {
      emitRemoteAppliedForTests(['location']);
      // isLoading must never flip true for this — assert immediately and
      // again after the microtask queue drains.
      sawLoadingDuringRefresh = result.current.isLoading;
      await Promise.resolve();
    });

    expect(sawLoadingDuringRefresh).toBe(false);
    await waitFor(() => expect(result.current.locations).toHaveLength(1));
    expect(result.current.isLoading).toBe(false);
  });

  it('ignores remoteApplied events for other entity types', async () => {
    const { result } = await mounted();

    await applyRemoteLocations([
      {
        id: 'remote-home',
        deleted: false,
        data: {
          id: 'remote-home',
          kind: 'home',
          conditions: HOME,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    ]);

    await act(async () => {
      emitRemoteAppliedForTests(['plant']);
      await Promise.resolve();
    });

    // No re-read was triggered, so the freshly-written location doesn't
    // show up yet — proving the filter, not just that refresh works.
    expect(result.current.locations).toHaveLength(0);
  });
});

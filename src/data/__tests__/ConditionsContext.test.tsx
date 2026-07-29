import React from 'react';
import { renderHook, waitFor, act } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ConditionsProvider, useConditions } from '../ConditionsContext';
import { resetSchemaGuardForTests } from '../../storage/schemaVersion';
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

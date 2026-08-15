/**
 * The care form against a fetched profile.
 *
 * The form used to open blank on top of a plant that already had a full
 * care profile, so "Times a week" sat there unselected and without a
 * number — the answer existed, the form just never showed it. The chips
 * now start on the profile's answers.
 *
 * The half that is easy to break is what that costs: showing a
 * suggestion must not *store* one. `careOverrides` staying empty is what
 * makes "left blank means use the profile" true, and a form that seeded
 * itself would freeze a copy of an answer meant to be refetchable.
 */

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { ThemeProvider } from '../../theme';
import { CareOverridesForm } from '../CareOverridesForm';
import type { CareCadence, CareOverrides, LightBand } from '../../models';

const SUGGESTED: { watering: CareCadence; light: LightBand } = {
  watering: { patternType: 'TIMES_PER_WEEK', timesPerWeek: 2 },
  light: 'bright_indirect',
};

/**
 * Renders the form and reports what it last asked to store. `value` is
 * held flat rather than in state — every assertion here is about one
 * tap, and a controlled re-render would only hide which one wrote what.
 */
const setup = (
  props: Partial<React.ComponentProps<typeof CareOverridesForm>> = {},
) => {
  const onChange = jest.fn();
  const tree = render(
    <ThemeProvider>
      <CareOverridesForm value={{}} onChange={onChange} {...props} />
    </ThemeProvider>,
  );
  const stored = (): CareOverrides | undefined =>
    onChange.mock.calls.length
      ? onChange.mock.calls[onChange.mock.calls.length - 1][0]
      : undefined;
  return { tree, onChange, stored };
};

describe('CareOverridesForm with a suggestion', () => {
  it('shows the number the profile gave, not a bare pattern', () => {
    const { tree } = setup({ suggested: SUGGESTED });

    // The count row renders only for a selected pattern, so its
    // presence is the selection.
    expect(tree.getByText('2×')).toBeTruthy();
    expect(tree.getByText('Times a week')).toBeTruthy();
  });

  it('preselects the light band on the offered scale', () => {
    const { tree } = setup({ suggested: SUGGESTED, setting: 'indoor' });

    const chip = tree.getByText('Bright indirect');
    expect(chip.props.style.color).toBe('#3D8B37');
  });

  it('leaves an outdoor band unselected on the indoor scale', () => {
    // Nothing to land on beats landing on the wrong thing.
    const { tree } = setup({
      suggested: { light: 'full_sun' },
      setting: 'indoor',
    });

    expect(tree.queryByText('Full sun')).toBeNull();
    expect(tree.getByText('Bright indirect').props.style.color).not.toBe(
      '#3D8B37',
    );
  });

  it('offers an interval the shortlist does not carry', () => {
    // The contract allows any 1–60; the chips are a shortlist.
    const { tree } = setup({
      suggested: { watering: { patternType: 'EVERY_N_DAYS', everyNDays: 6 } },
    });

    expect(tree.getByText('6 days').props.style.color).toBe('#3D8B37');
  });

  it('stores nothing when the user re-picks what the profile said', () => {
    const { tree, stored } = setup({ suggested: SUGGESTED });

    fireEvent.press(tree.getByText('2×'));

    // Agreement is not an override.
    expect(stored()?.watering).toBeUndefined();
  });

  it('stores an override when the user picks a different number', () => {
    const { tree, stored } = setup({ suggested: SUGGESTED });

    fireEvent.press(tree.getByText('4×'));

    expect(stored()?.watering).toEqual({
      patternType: 'TIMES_PER_WEEK',
      timesPerWeek: 4,
    });
  });

  it('ignores a tap on the pattern already showing', () => {
    const { tree, onChange } = setup({ suggested: SUGGESTED });

    fireEvent.press(tree.getByText('Times a week'));

    // There is nothing to select and nothing to clear.
    expect(onChange).not.toHaveBeenCalled();
  });

  it('drops the user’s own choice back to the suggestion', () => {
    const own: CareCadence = { patternType: 'EVERY_N_DAYS', everyNDays: 3 };
    const { tree, stored } = setup({
      value: { watering: own },
      suggested: SUGGESTED,
    });

    fireEvent.press(tree.getByText('Every few days'));

    expect(stored()?.watering).toBeUndefined();
  });

  it('returns to the profile’s answer when switching back to its pattern', () => {
    const { tree, stored } = setup({
      value: { watering: { patternType: 'EVERY_N_DAYS', everyNDays: 3 } },
      suggested: SUGGESTED,
    });

    fireEvent.press(tree.getByText('Times a week'));

    // Not the 2× default by luck — a stray tap must not silently
    // rewrite the schedule the profile asked for.
    expect(stored()?.watering).toBeUndefined();
  });

  it('clears a light override rather than duplicating the suggestion', () => {
    const { tree, stored } = setup({
      value: { light: 'low_light' },
      suggested: SUGGESTED,
    });

    fireEvent.press(tree.getByText('Bright indirect'));

    expect(stored()?.light).toBeUndefined();
  });
});

describe('CareOverridesForm without a suggestion', () => {
  it('opens blank', () => {
    const { tree } = setup();

    expect(tree.getByText('Leave it blank if you are not sure yet.')).toBeTruthy();
    expect(tree.queryByText('2×')).toBeNull();
  });

  it('picks a starting cadence for a pattern with nothing to inherit', () => {
    const { tree, stored } = setup();

    fireEvent.press(tree.getByText('Times a week'));

    expect(stored()?.watering).toEqual({
      patternType: 'TIMES_PER_WEEK',
      timesPerWeek: 2,
    });
  });

  it('toggles a pattern back off', () => {
    const { tree, stored } = setup({
      value: { watering: { patternType: 'TIMES_PER_WEEK', timesPerWeek: 2 } },
    });

    fireEvent.press(tree.getByText('Times a week'));

    expect(stored()?.watering).toBeUndefined();
  });
});

/**
 * Chip casing.
 *
 * Roughly half the chips in the app are labelled by hand and the rest
 * are handed an enum value the server sent — `sun.indoor`, a certainty
 * band, a humidity level. Those arrived lower-case and rendered that
 * way, so "bright indirect" sat on a card next to "Easy" and
 * "Evergreen" looking like a different class of thing.
 *
 * The rule is applied in the component, so it holds for call sites that
 * do not exist yet.
 */

import React from 'react';
import { render } from '@testing-library/react-native';
import { ThemeProvider } from '../../theme';
import { Chip } from '../Chip';

const renderChip = (label: string) =>
  render(
    <ThemeProvider>
      <Chip label={label} />
    </ThemeProvider>,
  );

describe('Chip', () => {
  it('capitalises a server enum turned into words', () => {
    const tree = renderChip('bright indirect');

    expect(tree.getByText('Bright indirect')).toBeTruthy();
  });

  it('leaves a hand-written label alone', () => {
    const tree = renderChip('Every few days');

    expect(tree.getByText('Every few days')).toBeTruthy();
  });

  it('passes a leading digit through untouched', () => {
    // The count chips — "3×", "12+", "2 days".
    expect(renderChip('3×').getByText('3×')).toBeTruthy();
    expect(renderChip('12+').getByText('12+')).toBeTruthy();
  });

  it('does not lower-case the rest of the label', () => {
    // Botanical and place names keep their own capitals.
    const tree = renderChip('zone 8a, Ficus elastica');

    expect(tree.getByText('Zone 8a, Ficus elastica')).toBeTruthy();
  });
});

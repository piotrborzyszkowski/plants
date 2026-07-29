/**
 * The top bar and the status bar.
 *
 * A screen's title and back chevron used to land on top of the clock
 * whenever the screen around the bar did not happen to pad for the
 * status bar itself. The bar now owns that inset, which only holds if
 * containers stop adding one of their own — both halves are checked
 * here.
 */

import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Metrics } from 'react-native-safe-area-context';
import { ThemeProvider } from '../../theme';
import { AppBar } from '../AppBar';
import { Screen } from '../Screen';

/** A notched phone: 47pt of status bar, 34pt of home indicator. */
const METRICS: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

const STATUS_BAR = METRICS.insets.top;
/** `spacing.ms` — the bar's own vertical padding. */
const BAR_PADDING = 12;

const renderWithProviders = (ui: React.ReactElement) =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );

/**
 * Style of the rendered component's own outermost view — one level in,
 * since the `SafeAreaProvider` wrapping it is the root of the tree.
 */
const rootStyle = (tree: ReturnType<typeof render>) =>
  StyleSheet.flatten(
    (tree.toJSON() as any).children[0].props.style,
  ) as Record<string, number>;

describe('AppBar', () => {
  it('clears the status bar', () => {
    const tree = renderWithProviders(<AppBar title="Suggest Plant" />);

    expect(rootStyle(tree).paddingTop).toBe(STATUS_BAR + BAR_PADDING);
  });

  it('keeps its own padding below the title, not the inset', () => {
    const tree = renderWithProviders(<AppBar title="Suggest Plant" />);

    expect(rootStyle(tree).paddingBottom).toBe(BAR_PADDING);
  });

  it('renders the title and the back button it was given', () => {
    const tree = renderWithProviders(
      <AppBar title="Suggest Plant" onBack={() => {}} />,
    );

    expect(tree.getByText('Suggest Plant')).toBeTruthy();
    expect(tree.getByLabelText('Go back')).toBeTruthy();
  });
});

describe('Screen', () => {
  it('leaves the status bar to the bar it contains', () => {
    const tree = renderWithProviders(
      <Screen>
        <AppBar title="Reminders" />
      </Screen>,
    );

    // Padding here as well would push the bar down twice over.
    expect(rootStyle(tree).paddingTop).toBe(0);
  });

  it('pads the status bar for screens that have no bar of their own', () => {
    const tree = renderWithProviders(
      <Screen statusBarInset>
        <View />
      </Screen>,
    );

    expect(rootStyle(tree).paddingTop).toBe(STATUS_BAR);
  });

  it('pins a header above the scroll area', () => {
    const tree = renderWithProviders(
      <Screen scroll header={<AppBar title="Plantera" />}>
        <View testID="body" />
      </Screen>,
    );

    // Inside the ScrollView the bar would scroll away with the content.
    const scrollViews = tree.UNSAFE_getAllByType(ScrollView);
    expect(scrollViews).toHaveLength(1);
    expect(
      scrollViews[0].findAllByProps({ accessibilityLabel: 'Go back' }),
    ).toHaveLength(0);
    expect(tree.getByText('Plantera')).toBeTruthy();
    expect(tree.getByTestId('body')).toBeTruthy();
  });
});

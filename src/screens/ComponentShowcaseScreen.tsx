import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { useTheme } from '../theme';
import {
  Screen,
  AppBar,
  Button,
  Card,
  Chip,
  Tabs,
  TextField,
  Icon,
} from '../components';
import type { RootStackScreenProps } from '../navigation/types';

type Props = RootStackScreenProps<'ComponentShowcase'>;

export const ComponentShowcaseScreen: React.FC<Props> = ({ navigation }) => {
  const { colors, typography, spacing } = useTheme();

  // Tabs state
  const [mainTab, setMainTab] = useState('plants');
  const [statusTab, setStatusTab] = useState('planned');

  // TextField state
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');

  return (
    <Screen
      scroll
      header={
        <AppBar
          title="Component Showcase"
          onBack={() => navigation.goBack()}
          rightAction={<Button variant="icon" icon="settings" size="sm" />}
        />
      }
    >
      {/* ── Section: Buttons ── */}
      <View style={{ marginTop: spacing.lg }}>
        <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.md }]}>
          Buttons
        </Text>

        <Button variant="primary" label="Primary Button" />
        <View style={{ height: spacing.sm }} />
        <Button variant="secondary" label="Secondary Button" />
        <View style={{ height: spacing.sm }} />
        <Button variant="text" label="Text Button" />
        <View style={{ height: spacing.sm }} />

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button variant="icon" icon="camera" accessibilityLabel="Take photo" />
          <Button variant="icon" icon="voice" accessibilityLabel="Voice input" />
          <Button variant="icon" icon="plus" accessibilityLabel="Add" />
        </View>

        <View style={{ height: spacing.sm }} />
        <Text style={[typography.caption, { color: colors.textMuted, marginBottom: spacing.xs }]}>
          Disabled states
        </Text>
        <Button variant="primary" label="Disabled Primary" disabled />
        <View style={{ height: spacing.sm }} />
        <Button variant="secondary" label="Disabled Secondary" disabled />
      </View>

      {/* ── Section: Tabs ── */}
      <View style={{ marginTop: spacing.xl }}>
        <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.md }]}>
          Tabs
        </Text>

        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginBottom: spacing.sm }]}>
          Plants / Areas
        </Text>
        <Tabs
          tabs={[
            { key: 'plants', label: 'Plants' },
            { key: 'areas', label: 'Areas' },
          ]}
          activeKey={mainTab}
          onChange={setMainTab}
        />

        <View style={{ height: spacing.md }} />

        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginBottom: spacing.sm }]}>
          Planned / Existing
        </Text>
        <Tabs
          tabs={[
            { key: 'planned', label: 'Planned' },
            { key: 'existing', label: 'Existing' },
          ]}
          activeKey={statusTab}
          onChange={setStatusTab}
        />
      </View>

      {/* ── Section: Chips ── */}
      <View style={{ marginTop: spacing.xl }}>
        <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.md }]}>
          Chips
        </Text>

        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginBottom: spacing.sm }]}>
          Status types
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Chip label="Planned" variant="planned" />
          <Chip label="Existing" variant="existing" icon="check" />
        </View>

        <View style={{ height: spacing.md }} />

        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginBottom: spacing.sm }]}>
          Health status
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Chip label="Healthy" variant="ok" icon="leaf" />
          <Chip label="Needs attention" variant="warn" icon="alert" />
          <Chip label="Problem" variant="error" icon="alert" />
        </View>

        <View style={{ height: spacing.md }} />

        <Text style={[typography.bodySmall, { color: colors.textSecondary, marginBottom: spacing.sm }]}>
          General
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          <Chip label="Default" variant="default" />
          <Chip label="Selected" variant="default" selected />
          <Chip label="Primary" variant="primary" icon="plant" />
        </View>
      </View>

      {/* ── Section: Cards ── */}
      <View style={{ marginTop: spacing.xl }}>
        <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.md }]}>
          Cards
        </Text>

        <Card>
          <Text style={[typography.h3, { color: colors.text }]}>Basic Card</Text>
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginTop: spacing.xs },
            ]}
          >
            A generic surface container with radius and shadow, driven entirely
            by theme tokens.
          </Text>
        </Card>

        <View style={{ height: spacing.md }} />

        <Card onPress={() => {}}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.h3, { color: colors.text }]}>
                Tappable Card
              </Text>
              <Text
                style={[
                  typography.caption,
                  { color: colors.textMuted, marginTop: spacing.xs },
                ]}
              >
                Press me — I have an onPress handler
              </Text>
            </View>
            <Icon name="chevronRight" size={24} color={colors.textMuted} />
          </View>
        </Card>

        <View style={{ height: spacing.md }} />

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[typography.h3, { color: colors.text }]}>Monstera</Text>
            <Chip label="Healthy" variant="ok" icon="leaf" />
          </View>
          <Text
            style={[
              typography.bodySmall,
              { color: colors.textSecondary, marginTop: spacing.sm },
            ]}
          >
            Living Room · Last watered 2 days ago
          </Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.ms }}>
            <Button variant="secondary" label="Details" size="sm" />
            <Button variant="text" label="Water" size="sm" icon="water" />
          </View>
        </Card>
      </View>

      {/* ── Section: Text Fields ── */}
      <View style={{ marginTop: spacing.xl }}>
        <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.md }]}>
          Text Fields
        </Text>

        <TextField
          label="Plant name"
          placeholder="e.g. Monstera Deliciosa"
          value={name}
          onChangeText={setName}
        />

        <View style={{ height: spacing.md }} />

        <TextField
          label="Notes"
          placeholder="Add care notes…"
          value={notes}
          onChangeText={setNotes}
          multiline
          numberOfLines={3}
        />

        <View style={{ height: spacing.md }} />

        <TextField
          label="With error"
          placeholder="Required field"
          value=""
          error="This field is required"
        />
      </View>

      {/* ── Section: Icons ── */}
      <View style={{ marginTop: spacing.xl, marginBottom: spacing.xxl }}>
        <Text style={[typography.h2, { color: colors.text, marginBottom: spacing.md }]}>
          Icons
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {(
            [
              'camera',
              'plant',
              'area',
              'voice',
              'settings',
              'back',
              'plus',
              'search',
              'close',
              'check',
              'leaf',
              'sun',
              'water',
              'alert',
            ] as const
          ).map((iconName) => (
            <View key={iconName} style={{ alignItems: 'center', width: 56 }}>
              <Icon name={iconName} size={24} color={colors.primary} />
              <Text
                style={[
                  typography.caption,
                  { color: colors.textMuted, marginTop: spacing.xs },
                ]}
              >
                {iconName}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </Screen>
  );
};


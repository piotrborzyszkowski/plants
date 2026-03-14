/**
 * Alpha1 Design Tokens — Light Theme
 *
 * Central theme object consumed by all screens and components.
 * Values are intentionally placeholder-friendly so they can be
 * swapped in once the final design-token spec lands.
 */

// ──────────────────────────── Colors ────────────────────────────

export const colors = {
  /** Main app background */
  bg: '#F5F7F2',
  /** Card / elevated surface background */
  surface: '#FFFFFF',
  /** Primary text */
  text: '#1B2618',
  /** Secondary / muted text */
  textSecondary: '#6B7C6B',
  /** Brand primary – plant green */
  primary: '#3D8B37',
  /** Lighter tint of primary for backgrounds */
  primaryLight: '#E8F5E3',
  /** Status – success */
  statusSuccess: '#2E7D32',
  /** Status – warning */
  statusWarning: '#ED6C02',
  /** Status – error / danger */
  statusError: '#D32F2F',
  /** Status – informational */
  statusInfo: '#0288D1',
  /** Borders & dividers */
  border: '#DCE4D8',
  /** Transparent overlay */
  overlay: 'rgba(0,0,0,0.4)',
} as const;

export type Colors = typeof colors;

// ──────────────────────────── Typography ─────────────────────────

export const typography = {
  h1: { fontSize: 28, fontWeight: '700' as const, lineHeight: 34 },
  h2: { fontSize: 22, fontWeight: '600' as const, lineHeight: 28 },
  h3: { fontSize: 18, fontWeight: '600' as const, lineHeight: 24 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  bodySmall: { fontSize: 14, fontWeight: '400' as const, lineHeight: 20 },
  caption: { fontSize: 12, fontWeight: '400' as const, lineHeight: 16 },
  button: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22 },
} as const;

export type Typography = typeof typography;

// ──────────────────────────── Spacing ────────────────────────────

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export type Spacing = typeof spacing;

// ──────────────────────────── Radii ─────────────────────────────

export const radii = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
} as const;

export type Radii = typeof radii;

// ──────────────────────────── Shadows ───────────────────────────

export const shadows = {
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
  },
} as const;

export type Shadows = typeof shadows;

// ──────────────────────────── Combined Theme ────────────────────

export interface Theme {
  colors: Colors;
  typography: Typography;
  spacing: Spacing;
  radii: Radii;
  shadows: Shadows;
}

export const lightTheme: Theme = {
  colors,
  typography,
  spacing,
  radii,
  shadows,
};


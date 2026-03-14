/**
 * Alpha1 Design Tokens — Light Theme (Calm Greenhouse Minimalism)
 *
 * Central theme object consumed by all screens and components.
 * Structured so a future dark theme can plug in without reworking layouts.
 */

// ──────────────────────────── Colors ────────────────────────────

export const colors = {
  /** Main app / page background */
  bg: '#F5F7F2',
  /** Card / elevated surface background */
  surface: '#FFFFFF',
  /** Slightly tinted surface for grouped sections */
  surfaceVariant: '#F0F3EC',

  /** Brand primary – plant green */
  primary: '#3D8B37',
  /** Soft / muted tint of primary for backgrounds, chips, tab highlights */
  primarySoft: '#E8F5E3',

  /** Primary text – headings & body */
  text: '#1B2618',
  /** Secondary text – subtitles, descriptions */
  textSecondary: '#6B7C6B',
  /** Muted text – placeholders, captions */
  textMuted: '#9CA89C',
  /** Inverted text – on primary / dark surfaces */
  textOnPrimary: '#FFFFFF',

  /** Status – OK / healthy */
  statusOk: '#2E7D32',
  /** Status – warning / attention needed */
  statusWarn: '#ED6C02',
  /** Status – error / problem */
  statusError: '#D32F2F',

  /** Soft tints for status chip backgrounds */
  statusOkSoft: '#E8F5E9',
  statusWarnSoft: '#FFF3E0',
  statusErrorSoft: '#FFEBEE',

  /** Borders & dividers */
  border: '#DCE4D8',
  /** Focused / active border */
  borderFocused: '#3D8B37',

  /** Transparent overlay for modals */
  overlay: 'rgba(0,0,0,0.4)',
  /** Disabled elements */
  disabled: '#C5CEC2',
  disabledBg: '#EAEFE7',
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
  buttonSmall: { fontSize: 14, fontWeight: '600' as const, lineHeight: 20 },
} as const;

export type Typography = typeof typography;

// ──────────────────────────── Spacing ────────────────────────────

export const spacing = {
  /** 4 */
  xs: 4,
  /** 8 */
  sm: 8,
  /** 12 */
  ms: 12,
  /** 16 – base unit */
  md: 16,
  /** 24 */
  lg: 24,
  /** 32 */
  xl: 32,
  /** 48 */
  xxl: 48,

  /** Semantic aliases */
  screenPadding: 24,
  cardPadding: 16,
} as const;

export type Spacing = typeof spacing;

// ──────────────────────────── Radii ─────────────────────────────

export const radii = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  /** Card default */
  card: 16,
  /** Pill shape for buttons, chips, tabs */
  pill: 9999,
  /** Fully round (for circular icon buttons) */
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
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
  },
} as const;

export type Shadows = typeof shadows;

// ──────────────────────────── Icon Sizes ────────────────────────

export const iconSizes = {
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
} as const;

export type IconSizes = typeof iconSizes;

// ──────────────────────────── Combined Theme ────────────────────

export interface Theme {
  colors: Colors;
  typography: Typography;
  spacing: Spacing;
  radii: Radii;
  shadows: Shadows;
  iconSizes: IconSizes;
}

export const lightTheme: Theme = {
  colors,
  typography,
  spacing,
  radii,
  shadows,
  iconSizes,
};


import { Platform, TextStyle } from 'react-native';

export type ColorScheme = 'light' | 'dark';

export interface Palette {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  textOnPrimary: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  accent: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  overlay: string;
}

const light: Palette = {
  background: '#F7F5F2',
  surface: '#FFFFFF',
  surfaceMuted: '#F0ECE7',
  border: '#E4DED6',
  text: '#1E1B18',
  textMuted: '#6B645C',
  textOnPrimary: '#FFFFFF',
  primary: '#2F6B5F',
  primaryPressed: '#24564C',
  primarySoft: '#E1EEEA',
  accent: '#C07A4F',
  success: '#2E7D4F',
  successSoft: '#E3F2E8',
  danger: '#B3412E',
  dangerSoft: '#F8E4E0',
  warning: '#9A6A12',
  warningSoft: '#FBF0D9',
  overlay: 'rgba(20, 18, 16, 0.45)',
};

const dark: Palette = {
  background: '#121413',
  surface: '#1B1E1D',
  surfaceMuted: '#232726',
  border: '#2F3533',
  text: '#F2EFEB',
  textMuted: '#A8A29A',
  textOnPrimary: '#0E1412',
  primary: '#7CC2B2',
  primaryPressed: '#67AD9D',
  primarySoft: '#1F3430',
  accent: '#E0A27A',
  success: '#7BC79A',
  successSoft: '#1D3326',
  danger: '#F08F7D',
  dangerSoft: '#3A2220',
  warning: '#E5BE6A',
  warningSoft: '#3A3020',
  overlay: 'rgba(0, 0, 0, 0.6)',
};

export const palettes: Record<ColorScheme, Palette> = { light, dark };

/** 4-point spacing scale. */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

const fontFamily = Platform.select({
  web: 'Inter, "Segoe UI", Roboto, system-ui, sans-serif',
  default: undefined,
});

type Variant = 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'caption' | 'label';

export const typography: Record<Variant, TextStyle> = {
  display: { fontFamily, fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.4 },
  title: { fontFamily, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.2 },
  heading: { fontFamily, fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '400' },
  bodyStrong: { fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  caption: { fontFamily, fontSize: 13, lineHeight: 18, fontWeight: '400' },
  label: { fontFamily, fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.4 },
};

export type TypographyVariant = Variant;

/** Minimum touch target recommended by both platform guidelines. */
export const MIN_TOUCH = 44;

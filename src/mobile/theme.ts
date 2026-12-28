import { Platform, TextStyle } from 'react-native';

// Holst blues, with a more saturated action color for focus and selection.
export const colors = {
  navy: '#223A5E',
  ink: '#142D4D',
  slate: '#355982',
  primary: '#1761DC',
  primaryPressed: '#114BB8',
  blue: '#4D79A8',
  sky: '#6E9ECC',
  lightBlue: '#9FC0E3',
  tint: '#E7F1FF',
  border: '#D0E1F2',
  hairline: '#E4EDF7',
  background: '#F3F8FD',
  surface: '#FFFFFF',
  text: '#142D4D',
  muted: '#526B86',
  subtle: '#6A829C',
  onPrimary: '#FFFFFF',
  success: '#08705F',
  successTint: '#E2F7F1',
  danger: '#C12F51',
  dangerTint: '#FFF0F3',
  warning: '#88500A',
  warningTint: '#FFF5DE',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, full: 999 };

const family = Platform.select({ ios: 'System', default: undefined });

export const type = {
  hero: { fontFamily: family, fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -1.2, color: colors.ink },
  title: { fontFamily: family, fontSize: 29, lineHeight: 36, fontWeight: '800', letterSpacing: -1, color: colors.ink },
  heading: { fontFamily: family, fontSize: 19, lineHeight: 25, fontWeight: '700', letterSpacing: -0.45, color: colors.ink },
  body: { fontFamily: family, fontSize: 16, lineHeight: 23, color: colors.text },
  // Native single-line placeholders and typed text share the same font metrics.
  field: { fontFamily: family, fontSize: 16, color: colors.text, paddingHorizontal: 0, paddingVertical: 10,
    minWidth: 0, textAlignVertical: 'center', includeFontPadding: false },
  bodyMuted: { fontFamily: family, fontSize: 15, lineHeight: 22, color: colors.muted },
  small: { fontFamily: family, fontSize: 13, lineHeight: 18, color: colors.muted },
  label: { fontFamily: family, fontSize: 14, lineHeight: 19, fontWeight: '600', color: colors.ink },
  overline: { fontFamily: family, fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.slate },
  button: { fontFamily: family, fontSize: 16, lineHeight: 20, fontWeight: '700' },
} satisfies Record<string, TextStyle>;

export const shadow = Platform.select({
  ios: { shadowColor: colors.navy, shadowOpacity: 0.05, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 1 },
  default: { boxShadow: '0 6px 16px rgba(27,47,77,0.07)' },
}) as object;

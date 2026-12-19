import { Platform, TextStyle } from 'react-native';

/** Holst blue palette. Contrast of `text` on `background` ≈ 11:1, `muted` on `surface` ≈ 5.9:1 (WCAG AA). */
export const colors = {
  navy: '#1B2F4D',
  primary: '#2F5583',
  primaryPressed: '#24456C',
  blue: '#4D79A8',
  sky: '#6E9ECC',
  lightBlue: '#9FC0E3',
  tint: '#E6F0FA',
  border: '#D6E4F2',
  hairline: '#E3ECF6',
  background: '#F5F9FD',
  surface: '#FFFFFF',
  text: '#1B2F4D',
  muted: '#566B82',
  subtle: '#8397AD',
  onPrimary: '#FFFFFF',
  success: '#2E7D5B',
  successTint: '#E5F4EC',
  danger: '#B03A32',
  dangerTint: '#FBECEA',
  warning: '#9A6212',
  warningTint: '#FDF3E2',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, full: 999 };

const family = Platform.select({ ios: 'System', default: undefined });

export const type = {
  hero: { fontFamily: family, fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -1.2, color: colors.navy },
  title: { fontFamily: family, fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.6, color: colors.navy },
  heading: { fontFamily: family, fontSize: 19, lineHeight: 25, fontWeight: '700', letterSpacing: -0.2, color: colors.navy },
  body: { fontFamily: family, fontSize: 16, lineHeight: 23, color: colors.text },
  bodyMuted: { fontFamily: family, fontSize: 15, lineHeight: 22, color: colors.muted },
  small: { fontFamily: family, fontSize: 13, lineHeight: 18, color: colors.muted },
  label: { fontFamily: family, fontSize: 13, lineHeight: 17, fontWeight: '600', color: colors.navy },
  overline: { fontFamily: family, fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase', color: colors.subtle },
  button: { fontFamily: family, fontSize: 16, lineHeight: 20, fontWeight: '700' },
} satisfies Record<string, TextStyle>;

export const shadow = Platform.select({
  ios: { shadowColor: '#1B2F4D', shadowOpacity: 0.07, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  android: { elevation: 2 },
  default: { boxShadow: '0 6px 16px rgba(27,47,77,0.07)' },
}) as object;

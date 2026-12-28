import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput,
  TextInputProps, View, ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, radius, shadow, spacing, type } from './theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Brand({ size = 'large' }: { size?: 'large' | 'small' }) {
  const small = size === 'small';
  return (
    <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="Kampy">
      <Svg width={small ? 31 : 41} height={small ? 31 : 41} viewBox="0 0 40 40">
        <Path fill={colors.primary} d="M2 17Q0 15 4 14L36 3Q40 2 38 7L27 37Q26 40 23 37L15 25 33 8 11 21Z" />
        <Path fill={colors.sky} d="M11 21L33 8 15 25 13 34Z" />
        <Path fill={colors.navy} d="M13 34L15 25 18 30Z" />
      </Svg>
      <Text style={[styles.wordmark, small && styles.brandSmall]} allowFontScaling={false}>kampy</Text>
    </View>
  );
}

/** Scrollable page that keeps the keyboard out of the way, centred and width-limited on tablets and web. */
export function Screen({ children, onBack, backLabel = 'Geri', footer, centered }: {
  children: ReactNode; onBack?: () => void; backLabel?: string; footer?: ReactNode; centered?: boolean;
}) {
  useEffect(() => {
    if (!onBack) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => subscription.remove();
  }, [onBack]);
  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {onBack && <View style={styles.topBar}><BackButton onPress={onBack} label={backLabel} /></View>}
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.screen, centered && styles.screenCentered, !onBack && styles.screenNoBar]}>
        {children}
      </ScrollView>
      {footer && <View style={styles.footer}>{footer}</View>}
    </KeyboardAvoidingView>
  );
}

export function BackButton({ onPress, label = 'Geri' }: { onPress: () => void; label?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
      <Ionicons name="chevron-back" size={24} color={colors.navy} />
    </Pressable>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ label, onPress, loading, disabled, variant = 'primary', icon, style }: {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean; variant?: ButtonVariant; icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const inactive = Boolean(loading || disabled);
  const tone = buttonTones[variant];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive} onPress={onPress}
      style={({ pressed }) => [styles.button, tone.box, pressed && tone.pressed, disabled && !loading && styles.disabled, style]}>
      {loading ? <ActivityIndicator color={tone.text.color} /> : <>
        {icon && <Ionicons name={icon} size={19} color={tone.text.color} />}
        <Text style={[type.button, styles.buttonText, tone.text]}>{label}</Text>
      </>}
    </Pressable>
  );
}

const buttonTones: Record<ButtonVariant, { box: ViewStyle; pressed: ViewStyle; text: { color: string } }> = {
  primary: { box: { backgroundColor: colors.primary, boxShadow: '0px 5px 13px rgba(23,97,220,0.16)' }, pressed: { backgroundColor: colors.primaryPressed }, text: { color: colors.onPrimary } },
  secondary: { box: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, pressed: { backgroundColor: colors.tint }, text: { color: colors.primary } },
  ghost: { box: { backgroundColor: 'transparent', minHeight: 44 }, pressed: { backgroundColor: colors.tint }, text: { color: colors.primary } },
  danger: { box: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.dangerTint }, pressed: { backgroundColor: colors.dangerTint }, text: { color: colors.danger } },
};

export function TextField({ label, labelAction, icon, error, hint, password, right, style, ...props }: TextInputProps & {
  label: string; labelAction?: ReactNode; icon?: IconName; error?: string | null; hint?: string; password?: boolean; right?: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.field}>
      <View style={styles.labelRow}><Text style={type.label}>{label}</Text>{labelAction}</View>
      <View style={[styles.inputBox, focused && styles.inputFocused, Boolean(error) && styles.inputError, props.editable === false && styles.inputDisabled]}>
        {icon && <Ionicons name={icon} size={19} color={focused ? colors.primary : colors.subtle} />}
        <TextInput {...props} accessibilityLabel={label} placeholderTextColor={colors.subtle} selectionColor={colors.primary}
          secureTextEntry={password ? !visible : props.secureTextEntry}
          onFocus={event => { setFocused(true); props.onFocus?.(event); }}
          onBlur={event => { setFocused(false); props.onBlur?.(event); }}
          style={[styles.input, props.multiline && styles.inputMultiline, style]} />
        {password && <Pressable onPress={() => setVisible(v => !v)} hitSlop={10} accessibilityRole="button"
          accessibilityLabel={visible ? 'Şifreyi gizle' : 'Şifreyi göster'}>
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.subtle} />
        </Pressable>}
        {right}
      </View>
      {error ? <Text style={styles.fieldError} accessibilityRole="alert">{error}</Text>
        : hint ? <Text style={type.small}>{hint}</Text> : null}
    </View>
  );
}

/**
 * Six-box one-time-code entry. One real TextInput sits under the boxes, so paste and
 * the iOS/Android SMS-mail code suggestion fill all six digits at once.
 */
export function CodeInput({ value, onChange, onComplete, disabled, error }: {
  value: string; onChange: (value: string) => void; onComplete?: (code: string) => void; disabled?: boolean; error?: boolean;
}) {
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => { const t = setTimeout(() => input.current?.focus(), 250); return () => clearTimeout(t); }, []);
  return (
    <Pressable onPress={() => input.current?.focus()} style={styles.codeRow} accessibilityLabel="Altı haneli kod" disabled={disabled}>
      {Array.from({ length: 6 }, (_, index) => {
        const active = focused && index === Math.min(value.length, 5);
        return (
          <View key={index} style={[styles.codeBox, value[index] !== undefined && styles.codeBoxFilled, active && styles.codeBoxActive, error && styles.codeBoxError]}>
            <Text style={styles.codeDigit}>{value[index] ?? ''}</Text>
          </View>
        );
      })}
      <TextInput ref={input} value={value} editable={!disabled} maxLength={6} caretHidden
        keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" inputMode="numeric"
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        onChangeText={text => {
          const digits = text.replace(/[^0-9]/g, '').slice(0, 6);
          onChange(digits);
          if (digits.length === 6) onComplete?.(digits);
        }}
        style={styles.codeHidden} />
    </Pressable>
  );
}

/** Counts down from `seconds`; `restart(n)` starts a new countdown. */
export function useCountdown(initial = 0) {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    if (left <= 0) return;
    const timer = setTimeout(() => setLeft(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return { left, restart: (seconds: number) => setLeft(Math.max(0, Math.ceil(seconds))) };
}

export function ResendLink({ secondsLeft, busy, onPress, label = 'Kodu tekrar gönder' }: {
  secondsLeft: number; busy?: boolean; onPress: () => void; label?: string;
}) {
  const waiting = secondsLeft > 0;
  return (
    <Pressable onPress={onPress} disabled={waiting || busy} accessibilityRole="button" style={styles.resend}
      accessibilityState={{ disabled: waiting || busy }}>
      {busy ? <ActivityIndicator color={colors.primary} size="small" />
        : <Text style={[styles.resendText, waiting && styles.resendWaiting]}>
          {waiting ? `Yeni kod ${formatSeconds(secondsLeft)} sonra` : label}
        </Text>}
    </Pressable>
  );
}

function formatSeconds(total: number) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${s} sn`;
}

type Tone = 'info' | 'success' | 'error' | 'warning';
const toneStyle: Record<Tone, { bg: string; fg: string; icon: IconName }> = {
  info: { bg: colors.tint, fg: colors.primary, icon: 'information-circle' },
  success: { bg: colors.successTint, fg: colors.success, icon: 'checkmark-circle' },
  error: { bg: colors.dangerTint, fg: colors.danger, icon: 'alert-circle' },
  warning: { bg: colors.warningTint, fg: colors.warning, icon: 'warning' },
};

export function Notice({ tone = 'info', children, icon }: { tone?: Tone; children: ReactNode; icon?: IconName }) {
  const t = toneStyle[tone];
  return (
    <View style={[styles.notice, { backgroundColor: t.bg }]} accessibilityRole={tone === 'error' ? 'alert' : undefined}>
      <Ionicons name={icon ?? t.icon} size={19} color={t.fg} />
      <Text style={[styles.noticeText, { color: t.fg }]}>{children}</Text>
    </View>
  );
}

export function ErrorMessage({ message }: { message: string | null }) {
  return message ? <Notice tone="error">{message}</Notice> : null;
}

export function Hero({ icon, title, description, children }: { icon: IconName; title: string; description?: ReactNode; children?: ReactNode }) {
  return (
    <View style={styles.hero}>
      <View style={styles.heroIcon}><Ionicons name={icon} size={30} color={colors.primary} /></View>
      <Text style={[type.title, styles.center]} accessibilityRole="header">{title}</Text>
      {description ? <Text style={[type.bodyMuted, styles.center]}>{description}</Text> : null}
      {children}
    </View>
  );
}

export function SectionLabel({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionLabel}>
      <Text style={type.overline}>{children}</Text>
      {action}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  if (onPress) {
    return <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed, style]}>{children}</Pressable>;
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Avatar({ name, size = 42 }: { name: string; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toLocaleUpperCase('tr-TR') ?? '').join('');
  const hue = [colors.primary, colors.slate, colors.blue, colors.navy][name.length % 4];
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: hue }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.38 }]}>{initials || '?'}</Text>
    </View>
  );
}

export function Chip({ icon, label, tone = 'info' }: { icon?: IconName; label: string; tone?: Tone }) {
  const t = toneStyle[tone];
  return (
    <View style={[styles.chip, { backgroundColor: t.bg }]}>
      {icon && <Ionicons name={icon} size={14} color={t.fg} />}
      <Text style={[styles.chipText, { color: t.fg }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

export function EmptyState({ icon, title, description, children }: { icon: IconName; title: string; description?: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}><Ionicons name={icon} color={colors.primary} size={28} /></View>
      <Text style={[type.heading, styles.center]}>{title}</Text>
      {description ? <Text style={[type.bodyMuted, styles.center]}>{description}</Text> : null}
      {children}
    </View>
  );
}

export function ListRow({ icon, title, value, onPress, tone }: { icon: IconName; title: string; value?: string; onPress?: () => void; tone?: 'danger' }) {
  const color = tone === 'danger' ? colors.danger : colors.navy;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [styles.listRow, pressed && styles.cardPressed]}>
      <View style={[styles.listIcon, tone === 'danger' && { backgroundColor: colors.dangerTint }]}>
        <Ionicons name={icon} size={18} color={tone === 'danger' ? colors.danger : colors.primary} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.listTitle, { color }]}>{title}</Text>
        {value ? <Text style={type.small} numberOfLines={1}>{value}</Text> : null}
      </View>
      {onPress && tone !== 'danger' && <Ionicons name="chevron-forward" size={18} color={colors.subtle} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
  brand: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  wordmark: { fontSize: 41, letterSpacing: -2.1, fontWeight: '900', color: colors.ink, lineHeight: 50, paddingRight: 3 },
  brandSmall: { fontSize: 30, letterSpacing: -1.5, lineHeight: 38 },
  topBar: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, width: '100%', maxWidth: 520, alignSelf: 'center' },
  screen: { flexGrow: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.xl, width: '100%', maxWidth: 520, alignSelf: 'center' },
  screenNoBar: { paddingTop: spacing.xxxl },
  screenCentered: { justifyContent: 'center' },
  footer: { paddingHorizontal: spacing.xl, paddingVertical: spacing.lg, width: '100%', maxWidth: 520, alignSelf: 'center' },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 54, borderRadius: 17, flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl },
  buttonText: { flexShrink: 1, textAlign: 'center' },
  disabled: { opacity: 0.45 },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 },
  field: { gap: spacing.sm },
  inputBox: { minHeight: 55, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  inputFocused: { borderColor: colors.primary, backgroundColor: colors.surface },
  inputError: { borderColor: colors.danger },
  inputDisabled: { backgroundColor: colors.background },
  input: { flex: 1, minHeight: 50, fontSize: 16, color: colors.text, paddingVertical: 0 },
  inputMultiline: { minHeight: 150, paddingVertical: spacing.md, textAlignVertical: 'top' },
  fieldError: { color: colors.danger, fontSize: 13, lineHeight: 18 },
  codeRow: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
  codeBox: { flex: 1, maxWidth: 56, height: 62, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  codeBoxFilled: { borderColor: colors.lightBlue, backgroundColor: colors.tint },
  codeBoxActive: { borderColor: colors.primary, borderWidth: 2 },
  codeBoxError: { borderColor: colors.danger, backgroundColor: colors.dangerTint },
  codeDigit: { fontSize: 26, fontWeight: '800', color: colors.navy },
  codeHidden: { position: 'absolute', opacity: 0.011, width: '100%', height: '100%', color: 'transparent' },
  resend: { alignSelf: 'center', minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.md },
  resendText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  resendWaiting: { color: colors.subtle, fontWeight: '600' },
  notice: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, borderRadius: radius.md, alignItems: 'flex-start' },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  hero: { alignItems: 'center', gap: spacing.md },
  heroIcon: { width: 64, height: 64, borderRadius: 21, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  sectionLabel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg + 2, gap: spacing.md, borderWidth: 1, borderColor: colors.hairline, ...shadow },
  cardPressed: { backgroundColor: colors.tint },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.onPrimary, fontWeight: '800' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, alignSelf: 'flex-start', maxWidth: '100%' },
  chipText: { fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.xl, gap: spacing.md },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.tint, justifyContent: 'center', alignItems: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, minHeight: 60 },
  listIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  listTitle: { fontSize: 15, fontWeight: '600' },
});

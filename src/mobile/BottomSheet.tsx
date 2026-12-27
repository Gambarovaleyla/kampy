import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audience } from './api';
import { colors, type } from './theme';

/**
 * A menu at the bottom of a transparent modal that the caller brings. Callers with a second step swap the panel
 * for a full page inside the same modal: iOS may not open a second modal while the first one is still closing.
 */
export function MenuPanel({ title, close, children }: { title?: string; close: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View style={s.screen}>
    <Pressable style={[StyleSheet.absoluteFill, s.shade]} onPress={close} accessibilityRole="button" accessibilityLabel="Menüyü kapat" />
    <View style={s.panel} accessibilityViewIsModal>
      <View style={s.handle} />
      <ScrollView bounces={false} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}>
        {title && <Text style={s.title} accessibilityRole="header">{title}</Text>}
        {children}
      </ScrollView>
    </View>
  </View>;
}

export function MenuModal({ close, children }: { close: () => void; children: ReactNode }) {
  return <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={close}>{children}</Modal>;
}

export function Option({ icon, label, note, disabled = false, danger = false, onPress }: {
  icon: React.ComponentProps<typeof Ionicons>['name']; label: string; note?: string; disabled?: boolean; danger?: boolean; onPress: () => void;
}) {
  const color = disabled ? colors.subtle : danger ? colors.danger : colors.navy;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.option, pressed && s.pressed]}>
    <Ionicons name={icon} size={23} color={color} />
    <View style={s.main}>
      <Text style={[s.label, { color }]}>{label}</Text>
      {note && <Text style={type.small}>{note}</Text>}
    </View>
  </Pressable>;
}

export const audienceLabels: Record<Audience, string> = {
  everyone: 'Herkes', following: 'Takip ettiklerim', followers: 'Takipçilerim', mentioned: 'Etiketlediklerim', closed: 'Hiç kimse',
};

/** Picking an audience is the whole step, so there is no separate save button. */
export function AudienceOptions<T extends string>({ options, value, labels = audienceLabels, disabled = false, onChange }: {
  options: readonly T[]; value?: string; labels?: Partial<Record<string, string>>; disabled?: boolean; onChange: (value: T) => void;
}) {
  return <>{options.map(option => {
    const checked = option === value;
    return <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked, disabled }} disabled={disabled}
      onPress={() => onChange(option)} style={({ pressed }) => [s.option, pressed && s.pressed]}>
      <Text style={[s.label, s.main]}>{labels[option]}</Text>
      <Ionicons name={checked ? 'radio-button-on' : 'radio-button-off'} size={22} color={checked ? colors.primary : colors.muted} />
    </Pressable>;
  })}</>;
}

const s = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end' },
  shade: { backgroundColor: '#07142380' },
  panel: { width: '100%', maxWidth: 680, maxHeight: '85%', alignSelf: 'center', backgroundColor: colors.surface,
    borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 8, paddingHorizontal: 8 },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 8 },
  title: { ...type.label, fontSize: 16, lineHeight: 22, fontWeight: '700', paddingHorizontal: 14, paddingVertical: 8 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 52, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  pressed: { backgroundColor: colors.tint },
  main: { flex: 1 },
  label: { ...type.label, fontSize: 16, lineHeight: 21, fontWeight: '500' },
});

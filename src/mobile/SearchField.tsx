import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, type } from './theme';

/** In a page header the parent keeps the text, so that it survives a visit to a profile. */
export function SearchField({ value, onChange, label = 'Kampüste ara', placeholder = 'Kişi, gönderi veya etiket ara', maxLength = 64 }: {
  value: string; onChange: (text: string) => void; label?: string; placeholder?: string; maxLength?: number;
}) {
  return <View style={s.field}>
    <Ionicons name="search" color={colors.subtle} size={18} />
    <TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={colors.subtle}
      value={value} onChangeText={onChange} maxLength={maxLength} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
      selectionColor={colors.primary} style={s.input} />
    {!!value && <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle" hitSlop={12} onPress={() => onChange('')}>
      <Ionicons name="close-circle" size={18} color={colors.subtle} />
    </Pressable>}
  </View>;
}

const s = StyleSheet.create({
  field: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.background },
  input: { ...type.body, lineHeight: undefined, flex: 1, minWidth: 0, paddingVertical: 8 },
});

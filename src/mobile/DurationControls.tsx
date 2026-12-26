import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, Post, serverNow } from './api';
import { MenuModal, MenuPanel } from './BottomSheet';
import { ChoiceRow } from './CategoryControls';
import { timeLeft } from './expiry';
import { colors, type } from './theme';

export function TimeLeft({ post }: { post: Post }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!post.expires_at) return;
    const timer = setInterval(() => tick(value => value + 1), 20000);
    return () => clearInterval(timer);
  }, [post.expires_at]);
  const left = timeLeft(post, serverNow());
  if (!left) return null;
  const color = left.soon ? colors.warning : colors.muted;
  return <Text style={[s.left, { color }]} numberOfLines={1}><Ionicons name="time-outline" size={13} color={color} /> {left.text}</Text>;
}

export function DurationSheet({ value, onChange, close }: { value?: number; onChange: (hours?: number) => void; close: () => void }) {
  function choose(hours?: number) {
    onChange(hours);
    close();
  }
  return <MenuModal close={close}>
    <MenuPanel title="Gönderin ne kadar görünsün?" close={close}>
      <ChoiceRow icon="infinite-outline" label="Kalıcı" selected={!value} onPress={() => choose()} />
      {api.durations().map(hours => <ChoiceRow key={hours} icon="time-outline" label={hours + ' saat'} selected={value === hours} onPress={() => choose(hours)} />)}
      <Text style={s.hint}>Süre dolunca gönderi herkesten gizlenir ve arşivine taşınır.</Text>
    </MenuPanel>
  </MenuModal>;
}

/** The chosen limit in the composer. */
export function DurationLine({ value, disabled, onPress, onClear }: { value: number; disabled: boolean; onPress: () => void; onClear: () => void }) {
  return <View style={s.line}>
    <Ionicons name="time-outline" size={18} color={colors.primary} />
    <Pressable accessibilityRole="button" accessibilityHint="Süreyi değiştirir" disabled={disabled} onPress={onPress} style={s.text}>
      <Text style={type.body}>{value} saat sonra kaybolur</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Süreyi kaldır" hitSlop={12} disabled={disabled} onPress={onClear}>
      <Ionicons name="close-circle" size={20} color={colors.subtle} />
    </Pressable>
  </View>;
}

const s = StyleSheet.create({
  left: { ...type.small, fontWeight: '600' },
  hint: { ...type.small, paddingHorizontal: 14, paddingTop: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 52 },
  text: { flex: 1, minHeight: 44, justifyContent: 'center' },
});

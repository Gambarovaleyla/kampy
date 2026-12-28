import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { User } from './api';
import { IconName } from './components';
import { barBottom, barHeight, Tab } from './navigation';
import { Photo } from './Photos';
import { colors } from './theme';

const tabs: { id: Tab; label: string; name: string; icon: IconName; active: IconName }[] = [
  { id: 'home', label: 'Kampüs', name: 'Kampüs akışı', icon: 'home-outline', active: 'home' },
  { id: 'activities', label: 'Etkinlikler', name: 'Etkinlikler', icon: 'calendar-outline', active: 'calendar' },
  { id: 'create', label: '', name: 'Paylaş', icon: 'add', active: 'add' },
  { id: 'messages', label: 'Mesajlar', name: 'Mesajlar', icon: 'chatbubbles-outline', active: 'chatbubbles' },
  { id: 'profile', label: 'Profil', name: 'Profil', icon: 'person-outline', active: 'person' },
];

/** Floats over the page. The pages leave room below their last row with `pageSpace`. */
export function TabBar({ tab, onSelect, safeBottom, user, unread }: {
  /** Chats with something new. */
  unread: number; tab: Tab; onSelect: (tab: Tab) => void; safeBottom: number; user: User;
}) {
  return <View style={[s.place, { bottom: barBottom(safeBottom) }]} pointerEvents="box-none"><View style={s.bar} accessibilityRole="tablist">
    {tabs.map(item => {
      const selected = item.id === tab;
      return <Pressable key={item.id} accessibilityRole={item.id === 'create' ? 'button' : 'tab'}
        accessibilityLabel={item.id === 'messages' && unread ? `${item.name}, ${unread} okunmamış sohbet` : item.name}
        accessibilityState={item.id === 'create' ? undefined : { selected }} onPress={() => onSelect(item.id)}
        style={({ pressed }) => [s.item, pressed && s.pressed]}>
        {item.id === 'create' ? <View style={s.create}><Ionicons name="add" size={27} color={colors.onPrimary} /></View> : <>
          {item.id === 'profile' ? <View style={[s.ring, selected && s.selectedRing]}>
            <Photo name={user.display_name} imageKey={user.avatar_key} size={22} />
          </View> : <View>
            <Ionicons name={selected ? item.active : item.icon} color={selected ? colors.primary : colors.muted} size={24} />
            {item.id === 'messages' && unread > 0 && <View style={s.badge}><Text style={s.badgeText} allowFontScaling={false}>{unread > 99 ? '99+' : unread}</Text></View>}
          </View>}
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={[s.label, selected && s.selected]}>{item.label}</Text>
        </>}
      </Pressable>;
    })}
  </View></View>;
}

const s = StyleSheet.create({
  place: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bar: { flexDirection: 'row', width: '100%', maxWidth: 480, height: barHeight, paddingHorizontal: 8, borderRadius: barHeight / 2,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline,
    elevation: 10, shadowColor: colors.navy, shadowOpacity: 0.18, shadowRadius: 14, shadowOffset: { width: 0, height: 6 } },
  item: { flex: 1, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', gap: 3 },
  pressed: { opacity: 0.6 },
  label: { fontSize: 11, lineHeight: 14, fontWeight: '500', color: colors.muted },
  selected: { color: colors.primary, fontWeight: '700' },
  create: { width: 46, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  ring: { width: 26, height: 26, margin: -1, borderWidth: 2, borderColor: 'transparent', borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -5, left: 14, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.surface },
  badgeText: { fontSize: 10, lineHeight: 13, fontWeight: '700', color: colors.onPrimary },
  selectedRing: { borderColor: colors.primary },
});

import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';
import { User } from './api';
import { IconName } from './components';
import { dockHeight, Tab } from './navigation';
import { Photo } from './Photos';
import { colors } from './theme';

const tabs: { id: Tab; label: string; icon: IconName; active: IconName }[] = [
  { id: 'home', label: 'Akış', icon: 'home-outline', active: 'home' },
  { id: 'explore', label: 'Keşfet', icon: 'compass-outline', active: 'compass' },
  { id: 'create', label: 'Paylaş', icon: 'add', active: 'add' },
  { id: 'activities', label: 'Etkinlikler', icon: 'calendar-outline', active: 'calendar' },
  { id: 'profile', label: 'Profil', icon: 'person-outline', active: 'person' },
];

export function FloatingTabs({ tab, onSelect, bottom, user }: {
  tab: Tab; onSelect: (tab: Tab) => void; bottom: number; user: User;
}) {
  const [reducedMotion, setReducedMotion] = useState(true);
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => subscription.remove();
  }, []);
  const step = width / tabs.length;
  useEffect(() => {
    const toValue = step * tabs.findIndex(item => item.id === tab);
    if (reducedMotion) { x.setValue(toValue); return; }
    const animation = Animated.spring(x, { toValue, damping: 24, stiffness: 260, mass: 0.8, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [tab, step, reducedMotion, x]);

  return <View style={[s.dock, { bottom }]} accessibilityRole="tablist">
    <View style={s.row} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && <Animated.View pointerEvents="none" style={[s.selection, {
        width: step, transform: [{ translateX: x }],
      }]}><View style={s.disc} /></Animated.View>}
      {tabs.map(item => {
        const selected = item.id === tab;
        return <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label}
          accessibilityState={{ selected }} onPress={() => onSelect(item.id)}
          style={({ pressed }) => [s.item, pressed && s.pressed]}>
          {item.id === 'create' ? <View style={s.create}><Ionicons name="add" size={30} color={colors.onPrimary} /></View>
            : item.id === 'profile' ? <View style={[s.ring, selected && s.selectedRing]}>
                <Photo name={user.display_name} imageKey={user.avatar_key} size={28} />
              </View>
            : <Ionicons name={selected ? item.active : item.icon} color={selected ? colors.primary : colors.slate} size={25} />}
        </Pressable>;
      })}
    </View>
  </View>;
}

const s = StyleSheet.create({
  dock: { position: 'absolute', alignSelf: 'center', width: '88%', maxWidth: 420, height: dockHeight,
    paddingHorizontal: 9, borderRadius: dockHeight / 2, justifyContent: 'center',
    backgroundColor: colors.surface, borderColor: colors.hairline, borderWidth: 1,
    boxShadow: '0px 8px 22px rgba(25,56,103,0.18), 0px 2px 6px rgba(25,56,103,0.07)' },
  row: { flexDirection: 'row', alignItems: 'center' },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 56 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.92 }] },
  selection: { position: 'absolute', left: 0, top: 5, alignItems: 'center' },
  disc: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.tint },
  create: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.primary, boxShadow: '0px 4px 10px rgba(23,97,220,0.24)' },
  ring: { padding: 2, borderWidth: 2, borderColor: 'transparent', borderRadius: 20 },
  selectedRing: { borderColor: colors.primary },
});

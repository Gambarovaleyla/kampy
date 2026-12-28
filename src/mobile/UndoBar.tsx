import { Ionicons } from '@expo/vector-icons';
import React, { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, type } from './theme';
import { closeUndo, currentUndo, takeUndo, watchUndo } from './undo';

/** Stands above the page for a few seconds. Each full-screen page has its own, because it would cover the one behind it. */
export function UndoBar({ bottom = 12 }: { bottom?: number }) {
  const offer = useSyncExternalStore(watchUndo, currentUndo);
  if (!offer) return null;
  return <View style={[s.place, { bottom }]} pointerEvents="box-none">
    <View style={s.bar} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={s.text} numberOfLines={2}>{offer.text}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Geri al" onPress={takeUndo} style={({ pressed }) => [s.undo, pressed && s.pressed]}>
        <Text style={s.undoText}>Geri al</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Kapat" onPress={closeUndo} style={({ pressed }) => [s.close, pressed && s.pressed]}>
        <Ionicons name="close" size={20} color={colors.onPrimary} />
      </Pressable>
    </View>
  </View>;
}

const s = StyleSheet.create({
  place: { position: 'absolute', left: 16, right: 16, zIndex: 2, alignItems: 'center' },
  bar: { width: '100%', maxWidth: 520, minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4, borderRadius: 16, backgroundColor: colors.ink },
  text: { ...type.small, flex: 1, color: colors.onPrimary },
  undo: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  undoText: { ...type.label, color: colors.onPrimary, fontWeight: '700' },
  close: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
});

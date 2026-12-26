import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { connection } from './api';
import { colors, type } from './theme';

export function useOnline() {
  return useSyncExternalStore(connection.subscribe, connection.isOnline);
}

/** Runs when the connection is back, so that a screen that failed to load repairs itself. */
export function useReconnect(run: () => void) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => connection.subscribe(() => { if (connection.isOnline()) latest.current(); }), []);
}

export function ConnectionBar() {
  if (useOnline()) return null;
  return <View style={s.bar} accessibilityRole="alert">
    <Ionicons name="cloud-offline-outline" size={16} color={colors.onPrimary} />
    <Text style={s.text}>Bağlantı yok</Text>
  </View>;
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 6, backgroundColor: colors.slate },
  text: { ...type.small, color: colors.onPrimary, fontWeight: '600' },
});

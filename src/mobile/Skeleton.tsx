import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, DimensionValue, StyleSheet, View } from 'react-native';
import { colors } from './theme';

function Bar({ width, height = 12 }: { width: DimensionValue; height?: number }) {
  return <View style={[s.bar, { width, height }]} />;
}

/** Grey shapes where the content will appear. They stay still when the phone is set to reduce motion. */
function Pulse({ children }: { children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let active = true;
    const loop = Animated.loop(Animated.sequence([0.45, 1].map(toValue =>
      Animated.timing(opacity, { toValue, duration: 700, useNativeDriver: true }))));
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => { if (active && !reduce) loop.start(); }).catch(() => {});
    return () => { active = false; loop.stop(); };
  }, []);
  return <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel="Yükleniyor" style={{ opacity }}>{children}</Animated.View>;
}

export function PostSkeleton({ profile = false }: { profile?: boolean }) {
  return <Pulse>
    {profile && <>
      <View style={s.cover} />
      <View style={s.profile}><View style={s.photo} /><Bar width="45%" height={18} /><Bar width="65%" /></View>
    </>}
    {[0, 1, 2, 3].map(row => <View key={row} style={s.row}>
      <View style={s.avatar} />
      <View style={s.lines}>
        <Bar width="40%" /><Bar width="95%" /><Bar width="70%" />
        {row === 1 && <View style={s.picture} />}
      </View>
    </View>)}
  </Pulse>;
}

export function ListSkeleton() {
  return <Pulse>{[0, 1, 2, 3, 4, 5].map(row => <View key={row} style={s.row}>
    <View style={s.avatar} />
    <View style={[s.lines, s.middle]}><Bar width="45%" /><Bar width="75%" /></View>
  </View>)}</Pulse>;
}

const s = StyleSheet.create({
  bar: { borderRadius: 6, backgroundColor: colors.hairline },
  row: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.hairline },
  lines: { flex: 1, gap: 9, paddingTop: 4 },
  middle: { justifyContent: 'center', paddingTop: 0 },
  picture: { width: '100%', aspectRatio: 1.35, borderRadius: 18, backgroundColor: colors.hairline },
  cover: { width: '100%', aspectRatio: 3, maxHeight: 170, backgroundColor: colors.hairline },
  profile: { paddingHorizontal: 16, paddingBottom: 14, gap: 10 },
  photo: { width: 84, height: 84, borderRadius: 42, marginTop: -30, borderWidth: 4, borderColor: colors.surface, backgroundColor: colors.hairline },
});

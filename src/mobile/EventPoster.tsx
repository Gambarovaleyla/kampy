import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { eventLook } from './campusLife';

export const clock = (time: string | Date) => new Date(time).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

/** The coloured background of an event, drawn from its category. */
export function Poster({ category, style, small = false, children }: { category: string; style?: StyleProp<ViewStyle>; small?: boolean; children?: ReactNode }) {
  const look = eventLook(category);
  return <View style={[s.poster, { backgroundColor: look.to }, style]}>
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs><LinearGradient id={'event-' + look.icon} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor={look.from} /><Stop offset="1" stopColor={look.to} />
      </LinearGradient></Defs>
      <Rect width="100%" height="100%" fill={`url(#event-${look.icon})`} />
      {!small && <>
        <Circle cx="88%" cy="30%" r="92" fill="none" stroke="#FFFFFF" strokeOpacity={0.16} strokeWidth={1.5} />
        <Circle cx="88%" cy="30%" r="132" fill="none" stroke="#FFFFFF" strokeOpacity={0.1} strokeWidth={1.5} />
      </>}
    </Svg>
    {!small && <View pointerEvents="none" style={s.motif}><Ionicons name={look.icon} size={92} color="#FFFFFF38" /></View>}
    {children}
  </View>;
}

const s = StyleSheet.create({
  poster: { overflow: 'hidden', borderRadius: 20 },
  motif: { position: 'absolute', right: 14, top: 12, transform: [{ rotate: '-12deg' }] },
});

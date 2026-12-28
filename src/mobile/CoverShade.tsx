import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** Stays with the header while the cover scrolls below it, so that its text can be read on any photo. */
export function CoverShade({ color }: { color: string }) {
  return <View style={s.shade} pointerEvents="none"><Svg width="100%" height="100%">
    <Defs><LinearGradient id="shade" x1="0%" y1="0%" x2="0%" y2="100%">
      <Stop offset="0%" stopColor={color} stopOpacity={0.62} />
      <Stop offset="75%" stopColor={color} stopOpacity={0.55} />
      <Stop offset="100%" stopColor={color} stopOpacity={0} />
    </LinearGradient></Defs>
    <Rect width="100%" height="100%" fill="url(#shade)" />
  </Svg></View>;
}

const s = StyleSheet.create({ shade: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -24 } });

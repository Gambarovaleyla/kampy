import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { GestureResponderEvent, Image, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DOUBLE_TAP_MS, zoomTransform } from './profileTools';
import { colors, type } from './theme';

export function useTap(single?: () => void, double?: () => void) {
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (pending.current) clearTimeout(pending.current); }, []);
  return () => {
    if (!double) return single?.();
    if (pending.current) {
      clearTimeout(pending.current);
      pending.current = null;
      double();
      return;
    }
    pending.current = setTimeout(() => {
      pending.current = null;
      single?.();
    }, DOUBLE_TAP_MS);
  };
}

function points(event: GestureResponderEvent) {
  const [a, b = a] = event.nativeEvent.touches;
  return {
    x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2,
    distance: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
  };
}

const initial = { scale: 1, x: 0, y: 0 };
export function ZoomPhoto({ uri, close }: { uri: string; close: () => void }) {
  const { width, height } = useWindowDimensions();
  const [view, setView] = useState(initial);
  const [aspect, setAspect] = useState<number>();
  useEffect(() => setView(initial), [width, height]);
  const start = useRef({ ...initial, point: { x: 0, y: 0, distance: 0 } });
  function begin(event: GestureResponderEvent) {
    if (event.nativeEvent.touches.length) start.current = { ...view, point: points(event) };
  }
  function move(event: GestureResponderEvent) {
    if (!event.nativeEvent.touches.length) return;
    const base = start.current;
    const now = points(event);
    if (!!now.distance !== !!base.point.distance) return begin(event);
    const scale = Math.min(5, Math.max(1, base.scale * (base.point.distance ? now.distance / base.point.distance : 1)));
    const ratio = scale / base.scale;
    setView(zoomTransform(scale,
      now.x - width / 2 - ratio * (base.point.x - width / 2 - base.x),
      now.y - height / 2 - ratio * (base.point.y - height / 2 - base.y), width, height, aspect));
  }
  function step(delta: number) {
    setView(zoomTransform(view.scale + delta, view.x, view.y, width, height, aspect));
  }
  return <Modal visible onRequestClose={close} animationType="fade" statusBarTranslucent>
    <View style={{ flex: 1, backgroundColor: '#071423' }}>
      <View style={StyleSheet.absoluteFill} onStartShouldSetResponder={() => true}
        onResponderStart={begin} onResponderMove={move} onResponderEnd={begin}>
        <Image source={{ uri }} resizeMode="contain" onLoad={({ nativeEvent: { source } }) => {
          if (source.width && source.height) setAspect(source.width / source.height);
        }} style={[StyleSheet.absoluteFill, {
          transform: [{ translateX: view.x }, { translateY: view.y }, { scale: view.scale }],
        }]} />
      </View>
      <SafeAreaView style={s.overlay} pointerEvents="box-none">
        <Pressable style={s.button} onPress={close} accessibilityRole="button" accessibilityLabel="Fotoğrafı kapat">
          <Ionicons name="close" size={26} color="white" />
        </Pressable>
        <View style={s.controls}>
          <Pressable style={s.button} accessibilityRole="button" accessibilityLabel="Uzaklaştır" onPress={() => step(-1)}>
            <Ionicons name="remove" size={24} color="white" />
          </Pressable>
          <Pressable style={s.button} onPress={() => setView(initial)} accessibilityRole="button" accessibilityLabel="Yakınlaştırmayı sıfırla">
            <Text style={[type.label, { color: colors.surface }]}>{view.scale.toFixed(1)}×</Text>
          </Pressable>
          <Pressable style={s.button} accessibilityRole="button" accessibilityLabel="Yakınlaştır" onPress={() => step(1)}>
            <Ionicons name="add" size={24} color="white" />
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'flex-end', justifyContent: 'space-between', margin: 16 },
  controls: { alignSelf: 'center', flexDirection: 'row', gap: 6, borderRadius: 28, backgroundColor: '#142D4DCC' },
  button: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: '#142D4DAA' },
});

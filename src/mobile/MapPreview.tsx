import { Ionicons } from '@expo/vector-icons';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import React, { ReactNode, useRef, useState } from 'react';
import { Image, Platform, StyleSheet, Text, TurboModuleRegistry, View } from 'react-native';
import type { MapPlace, OnAppleMap } from './api';
import { regionOf } from './campusPlaces';
import { colors, radius, type } from './theme';

type Maps = typeof import('react-native-maps');
let maps: Maps | null | undefined;

/** Android needs a Google key in the app itself, and an app built before maps were added has no map at all. */
function nativeMaps() {
  if (maps === undefined) {
    const ready = Platform.OS === 'ios' || (Platform.OS === 'android'
      && (Constants.executionEnvironment === ExecutionEnvironment.StoreClient || !!Constants.expoConfig?.extra?.androidMaps));
    maps = ready && TurboModuleRegistry.get('RNMapsAirModule') ? require('react-native-maps') as Maps : null;
  }
  return maps;
}

/** A still map around a building. `children` stands on the spot. */
export function MapPreview({ latitude, longitude, map_id, map_image, height = 190, children }: OnAppleMap & {
  latitude: number; longitude: number; height?: number; children: ReactNode;
}) {
  const MapView = nativeMaps()?.default;
  const [failed, setFailed] = useState<string>();
  const map = useRef<InstanceType<Maps['default']>>(null);
  const region = { latitude, longitude, latitudeDelta: 0.007, longitudeDelta: 0.007 };
  if (needsPicture() && map_image && map_image !== failed) return <View style={[s.box, s.picture]} accessibilityRole="image" accessibilityLabel="Harita">
    <Image source={{ uri: map_image }} style={StyleSheet.absoluteFill} onError={() => setFailed(map_image)} />
    <MapPin>{children}</MapPin>
  </View>;
  // What Apple found may not be shown on another map.
  if (map_id && Platform.OS !== 'ios') return <NoMap text="Harita şu an gösterilemiyor." />;
  if (!MapView) return <NoMap text="Harita bu sürümde burada gösterilemiyor." />;
  return <View pointerEvents="none" style={[s.box, { height }]} accessibilityRole="image" accessibilityLabel="Harita">
    {/* An iPhone gets the region before the map has a size and then shows half the country, so it is told again. */}
    <MapView key={latitude + ',' + longitude} ref={map} style={StyleSheet.absoluteFill} initialRegion={region} liteMode
      onMapReady={Platform.OS === 'ios' ? () => map.current?.animateToRegion(region, 0) : undefined}
      scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} toolbarEnabled={false} showsUserLocation={false} />
    <MapPin>{children}</MapPin>
  </View>;
}

/** Only iPhones can draw Apple's map. The others get a picture of it from our server. */
export const needsPicture = () => Platform.OS !== 'ios' || !nativeMaps();

/** All the results of a search. Apple wants them to be shown together with its map. */
export function ResultsMap({ places, map_image }: { places: MapPlace[]; map_image?: string | null }) {
  const Maps = nativeMaps();
  if (needsPicture()) return map_image ? <View style={[s.box, s.results]} accessibilityRole="image" accessibilityLabel="Sonuçların haritası">
    <Image source={{ uri: map_image }} style={StyleSheet.absoluteFill} />
  </View> : null;
  if (!Maps) return null;
  const region = regionOf(places);
  return <View pointerEvents="none" style={[s.box, s.results]} accessibilityRole="image" accessibilityLabel="Sonuçların haritası">
    <Maps.default key={JSON.stringify(region)} style={StyleSheet.absoluteFill} initialRegion={region} scrollEnabled={false} zoomEnabled={false} rotateEnabled={false} pitchEnabled={false} showsUserLocation={false}>
      {places.map(place => <Maps.Marker key={place.token} coordinate={{ latitude: place.latitude, longitude: place.longitude }} pinColor={colors.navy} />)}
    </Maps.default>
  </View>;
}

export function MapPin({ children }: { children: ReactNode }) {
  return <View style={s.pinArea}>
    <View style={s.pin}>{children}</View>
    <View style={s.tail} />
  </View>;
}

export function NoMap({ text }: { text: string }) {
  return <View style={[s.box, s.none]}>
    <Ionicons name="map-outline" size={24} color={colors.subtle} />
    <Text style={[type.small, s.center]}>{text}</Text>
  </View>;
}

const s = StyleSheet.create({
  box: { width: '100%', borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  // The shapes of the pictures, so that nothing of them is cut off, not even Apple's name.
  picture: { aspectRatio: 2 },
  results: { aspectRatio: 8 / 3 },
  none: { minHeight: 110, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
  center: { textAlign: 'center' },
  // The tip of the pin, not its middle, is on the building.
  pinArea: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingBottom: 64 },
  pin: { width: 52, height: 56, borderRadius: 12, borderWidth: 3, borderColor: colors.surface, backgroundColor: colors.background, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  tail: { width: 14, height: 14, marginTop: -9, borderRadius: 2, backgroundColor: colors.surface, transform: [{ rotate: '45deg' }] },
});

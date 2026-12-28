import { Ionicons } from '@expo/vector-icons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, PixelRatio, ScrollView, Pressable, StyleProp, StyleSheet, Text, useWindowDimensions, View, ViewStyle } from 'react-native';
import { api, currentSessionVersion } from './api';
import { Avatar } from './components';
import { useOnline } from './ConnectionBar';
import { photos } from './device';
import { colors, type } from './theme';

import { CampusArt } from './CampusArt';
import { ZoomPhoto, useTap } from './ZoomPhoto';
import { COVER_RATIO, MAX_PHOTOS, photoLayout, photoSize, PhotoSize, PhotoSlot } from './profileTools';

function usePhoto(key: string | null | undefined, size: PhotoSize) {
  const name = key ? `${key}-${size}.jpg` : undefined;
  const [photo, setPhoto] = useState<{ name: string; uri: string }>();
  // A photo that could not be loaded is tried again when the connection is back.
  const online = useOnline();
  useEffect(() => {
    if (!key || !name) return;
    let active = true;
    photos.load(currentSessionVersion(), name, () => api.photo(key, size))
      .then(uri => { if (active) setPhoto({ name, uri }); })
      .catch(() => { if (active) setPhoto(undefined); });
    return () => { active = false; };
  }, [name, online]);
  if (photo && photo.name === name) return photo.uri;
  // A photo seen before appears in the first frame.
  return name ? photos.peek(currentSessionVersion(), name) : undefined;
}

export function Photo({ imageKey, preview, name, size = 42, width, style, label, zoom = false, onDoubleTap, onLongPress }: {
  /** Lets an avatar open in full size. Other photos always do. */
  zoom?: boolean;
  onDoubleTap?: () => void; onLongPress?: () => void;
  imageKey?: string | null; preview?: string | null; name?: string; size?: number;
  /** How wide it is shown, when that is less than the screen. Avatars use `size`. */
  width?: number;
  style?: StyleProp<ViewStyle>; label?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const tap = useTap(() => setExpanded(true), onDoubleTap);
  const screen = useWindowDimensions();
  const avatar = name !== undefined;
  const key = preview === undefined ? imageKey : null;
  const loaded = usePhoto(key, photoSize(avatar ? size : width ?? Math.min(screen.width, 680), PixelRatio.get(), avatar));
  const full = usePhoto(expanded ? key : null, 'large');
  const uri = preview ? 'data:image/jpeg;base64,' + preview : loaded;
  if (avatar && !uri) return <Avatar name={name} size={size} />;
  return <View style={[{ overflow: 'hidden', backgroundColor: colors.tint },
    avatar && { width: size, height: size, borderRadius: size / 2 }, style]}>
    {uri && avatar && !zoom && <Image accessibilityLabel={name} source={{ uri }} style={StyleSheet.absoluteFill} />}
    {uri && (!avatar || zoom) && <>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={(label ?? name + ' profil fotoğrafı') + ' görüntüle'}
        onPress={tap} onLongPress={onLongPress} delayLongPress={300}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} />
      </Pressable>
      {expanded && <ZoomPhoto uri={full ?? uri} close={() => setExpanded(false)} />}
    </>}
  </View>;
}

/** A small picture beside a text. It is part of the row and does not open by itself. */
export function Thumbnail({ imageKey, size = 46 }: { imageKey: string; size?: number }) {
  const uri = usePhoto(imageKey, 'small');
  return <View style={{ width: size, height: size, borderRadius: 8, overflow: 'hidden', backgroundColor: colors.tint }}>
    {uri && <Image source={{ uri }} style={StyleSheet.absoluteFill} />}
  </View>;
}

async function choose(slot: Exclude<PhotoSlot, 'post'>) {
  const result = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: slot === 'avatar',
    aspect: [1, 1], quality: 1 });
  if (result.canceled) return;
  return preparePhoto(slot, result.assets[0].uri);
}

async function preparePhoto(slot: PhotoSlot, uri: string) {
  const ctx = ImageManipulator.manipulate(uri);
  try {
    const original = await ctx.renderAsync();
    const { crop, resize } = photoLayout(slot, original.width, original.height);
    if (slot !== 'post') ctx.crop(crop);
    if (resize) ctx.resize(resize);
    const rendered = await ctx.renderAsync();
    const file = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.78, base64: true });
    if (!file.base64 || file.base64.length > 1400000) throw new Error();
    return file.base64;
  } finally { ctx.release(); }
}

export function PhotoPicker({ slot, imageKey, fallback, value, onChange, name, disabled, style, title = slot === 'avatar' ? 'Profil fotoğrafı' : 'Kapak fotoğrafı' }: {
  title?: string; style?: StyleProp<ViewStyle>;
  slot: Exclude<PhotoSlot, 'post'>; imageKey?: string | null; /** Shown while there is no photo of its own, so it cannot be removed here. */ fallback?: string | null; value?: string | null;
  onChange: (value: string | null) => void; name?: string; disabled: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const hasPhoto = value === undefined ? !!imageKey : !!value;
  async function pick() {
    setBusy(true);
    try {
      const selected = await choose(slot);
      if (selected) onChange(selected);
    } catch { Alert.alert('Fotoğraf açılamadı', 'Galeri erişimini kontrol et veya başka bir fotoğraf seç.'); }
    finally { setBusy(false); }
  }
  const inactive = disabled || busy;
  function change() {
    if (!hasPhoto) { void pick(); return; }
    Alert.alert(title, undefined, [
      { text: 'Değiştir', onPress: () => void pick() },
      { text: 'Kaldır', style: 'destructive', onPress: () => onChange(null) },
      { text: 'Vazgeç', style: 'cancel' },
    ]);
  }

  const avatar = slot === 'avatar';
  return <View style={[avatar ? styles.avatar : styles.cover, style]}>
    {avatar ? <Photo imageKey={imageKey ?? fallback} preview={value} name={name ?? ''} size={94} />
      : hasPhoto ? <Photo imageKey={imageKey} preview={value} label={title} style={StyleSheet.absoluteFill} />
      : <CampusArt />}
    <Pressable style={[styles.camera, avatar ? styles.avatarCamera : styles.coverCamera]}
      accessibilityRole="button" accessibilityLabel={title + (hasPhoto ? ' seçenekleri' : ' ekle')}
      hitSlop={5} disabled={inactive} onPress={change}>
      {busy ? <ActivityIndicator color={colors.surface} /> : <Ionicons name="camera" size={19} color={colors.surface} />}
      {!avatar && <Text style={styles.cameraLabel}>{hasPhoto ? 'Kapağı düzenle' : 'Kapak ekle'}</Text>}
    </Pressable>
  </View>;
}

/** Returns the old photos with the chosen ones behind them, or nothing when none was chosen. */
export async function pickPhotos(value: string[], limit = MAX_PHOTOS) {
  const remaining = limit - value.length;
  if (remaining <= 0) return;
  try {
    const result = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true,
      orderedSelection: true, selectionLimit: remaining, quality: 1 });
    if (result.canceled) return;
    const images = [...value];
    for (const asset of result.assets.slice(0, remaining)) images.push(await preparePhoto('post', asset.uri));
    return images;
  } catch { Alert.alert('Fotoğraflar eklenemedi', 'Galeri erişimini kontrol et veya daha küçük fotoğraflar seç.'); }
}

export function PhotoPreviews({ value, onChange, disabled, large = false }: { value: string[]; onChange: (images: string[]) => void; disabled: boolean; large?: boolean }) {
  if (!value.length) return null;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
    {value.map((photo, index) => <View key={index}>
      <Photo preview={photo} label={index + 1 + '. fotoğraf'} style={large ? styles.largePreview : styles.preview} />
      <Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={index + 1 + '. fotoğrafı kaldır'}
        style={styles.remove} hitSlop={5} onPress={() => onChange(value.filter((_, i) => i !== index))}>
        <Ionicons name="close" color="white" size={20} />
      </Pressable>
    </View>)}
  </ScrollView>;
}

export function Gallery({ images, onDoubleTap }: { images: string[]; onDoubleTap?: () => void }) {
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  return <View style={styles.post} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
    {width > 0 && <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
      contentOffset={{ x: width * page, y: 0 }}
      onMomentumScrollEnd={e => setPage(Math.max(0, Math.min(images.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}>
      {images.map((key, i) => <View key={key} style={{ width }}>
        {Math.abs(page - i) <= 1 && <Photo imageKey={key} label={'Gönderi fotoğrafı ' + (i + 1)}
          style={StyleSheet.absoluteFill} onDoubleTap={onDoubleTap} />}
      </View>)}
    </ScrollView>}
    {images.length > 1 && <View pointerEvents="none" style={{ position: 'absolute', bottom: 10, alignSelf: 'center', flexDirection: 'row', gap: 5 }}>
      {images.map((key, i) => <View key={key} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: page === i ? '#fff' : '#ffffff66' }} />)}
    </View>}
    {images.length > 1 && <View style={styles.badge} pointerEvents="none">
      <Text style={styles.cameraLabel}>{page + 1} / {images.length}</Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  cover: { width: '100%', aspectRatio: COVER_RATIO, backgroundColor: colors.tint, overflow: 'hidden' },
  avatar: { marginTop: -44, backgroundColor: colors.surface, borderRadius: 52, padding: 4, marginLeft: 18 },
  camera: { position: 'absolute', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 },
  avatarCamera: { right: -2, bottom: 0, width: 40, height: 40, borderRadius: 20, borderColor: colors.surface,
    borderWidth: 3, backgroundColor: colors.primary },
  coverCamera: { top: 14, right: 14, paddingHorizontal: 15, minHeight: 44, borderRadius: 22, backgroundColor: '#142D4DBB' },
  cameraLabel: { ...type.label, color: colors.surface },
  post: { width: '100%', aspectRatio: 1.35, borderRadius: 18, overflow: 'hidden', backgroundColor: colors.tint },
  preview: { width: 148, height: 165, borderRadius: 16 },
  largePreview: { width: 186, height: 248, borderRadius: 18 },
  remove: { position: 'absolute', right: 6, top: 6, backgroundColor: '#142D4DBB', padding: 7, borderRadius: 20 },
  badge: { position: 'absolute', right: 10, top: 10, backgroundColor: '#142D4DBB', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16 },
});

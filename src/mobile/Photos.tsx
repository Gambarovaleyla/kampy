import { Ionicons } from '@expo/vector-icons';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { api, currentSessionVersion } from './api';
import { Avatar } from './components';
import { colors, type } from './theme';

import { CampusArt } from './CampusArt';
import { COVER_RATIO, photoLayout, PhotoSlot } from './profileTools';

// Share simultaneous reads without keeping private photos in a persistent cache.
const pending = new Map<string, Promise<string>>();
function usePhoto(key?: string | null) {
  const [photo, setPhoto] = useState<{ key: string; uri: string }>();
  useEffect(() => {
    if (!key) return;
    let active = true;
    const requestKey = currentSessionVersion() + ':' + key;
    const task = pending.get(requestKey) ?? api.image(key).finally(() => pending.delete(requestKey));
    pending.set(requestKey, task);
    task.then(jpeg => {
      if (active) setPhoto({ key, uri: 'data:image/jpeg;base64,' + jpeg });
    }).catch(() => { if (active) setPhoto(undefined); });
    return () => { active = false; };
  }, [key]);
  return photo && photo.key === key ? photo.uri : undefined;
}

export function Photo({ imageKey, preview, name, size = 42, style, label }: {
  imageKey?: string | null; preview?: string | null; name?: string; size?: number;
  style?: StyleProp<ViewStyle>; label?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const loaded = usePhoto(preview === undefined ? imageKey : null);
  const uri = preview ? 'data:image/jpeg;base64,' + preview : loaded;
  if (name !== undefined && !uri) return <Avatar name={name} size={size} />;
  return <View style={[{ overflow: 'hidden', backgroundColor: colors.tint },
    name !== undefined && { width: size, height: size, borderRadius: size / 2 }, style]}>
    {uri && name !== undefined && <Image accessibilityLabel={name} source={{ uri }} style={StyleSheet.absoluteFill} />}
    {uri && name === undefined && <>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={label + ' görüntüle'}
        onPress={() => setExpanded(true)}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} />
      </Pressable>
      {expanded && <Modal visible onRequestClose={() => setExpanded(false)} animationType="fade">
        <Pressable style={{ flex: 1, backgroundColor: colors.navy }} onPress={() => setExpanded(false)}
          accessibilityLabel="Fotoğrafı kapat" accessibilityRole="button">
          <Image source={{ uri }} resizeMode="contain" style={StyleSheet.absoluteFill} />
          <Ionicons name="close-circle" size={34} color="white" style={{ position: 'absolute', top: 54, right: 18 }} />
        </Pressable>
      </Modal>}
    </>}
  </View>;
}

async function choose(slot: PhotoSlot) {
  const result = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: slot === 'avatar',
    aspect: [1, 1], quality: 1 });
  if (result.canceled) return;
  const ctx = ImageManipulator.manipulate(result.assets[0].uri);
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

export function PhotoPicker({ slot, imageKey, value, onChange, name, disabled }: {
  slot: PhotoSlot; imageKey?: string | null; value?: string | null;
  onChange: (value: string | null) => void; name?: string; disabled: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const hasPhoto = value === undefined ? !!imageKey : !!value;
  const title = slot === 'avatar' ? 'Profil fotoğrafı' : slot === 'cover' ? 'Kapak fotoğrafı' : 'Fotoğraf';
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

  if (slot !== 'post') {
    const avatar = slot === 'avatar';
    return <View style={avatar ? styles.avatar : styles.cover}>
      {avatar ? <Photo imageKey={imageKey} preview={value} name={name ?? ''} size={94} />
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

  return <View style={styles.picker}>
    {hasPhoto && <Photo preview={value} label={title} style={styles.post} />}
    <View style={styles.actions}>
      <Pressable accessibilityRole="button" style={styles.choose} disabled={inactive} onPress={pick}>
        {busy ? <ActivityIndicator /> : <Ionicons name="images-outline" size={21} color={colors.primary} />}
        <Text style={[type.label, { color: colors.primary }]}>Fotoğraf {hasPhoto ? 'değiştir' : 'ekle'}</Text>
      </Pressable>
      {hasPhoto && <Pressable disabled={inactive} accessibilityRole="button" accessibilityLabel="Fotoğrafı kaldır"
        onPress={() => onChange(null)} style={styles.choose}><Text style={[type.label, { color: colors.danger }]}>Kaldır</Text></Pressable>}
    </View>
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
  post: { width: '100%', aspectRatio: 1.35, borderRadius: 18 },
  picker: { width: '100%', gap: 8 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderColor: colors.hairline, paddingTop: 8 },
  choose: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
});

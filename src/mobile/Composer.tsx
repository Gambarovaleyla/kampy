import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, Audience, User } from './api';
import { AudienceOptions, MenuModal, MenuPanel } from './BottomSheet';
import { CategoryButton } from './CategoryControls';
import type { Category, ItemStatus } from './categories';
import { DurationLine, DurationSheet } from './DurationControls';
import { ErrorMessage, IconName } from './components';
import { PlacePicker } from './PlacePicker';
import { Photo, PhotoPreviews, pickPhotos } from './Photos';
import { PostInput, StartToken } from './PostText';
import { MAX_PHOTOS } from './profileTools';
import { colors, type } from './theme';

export type Draft = { body: string; photos: string[]; location: string; /** Missing when `location` is only text. */ place_id?: string; audience?: Audience; category?: Category; item_status?: ItemStatus; /** Hours. */ expires_in?: number };
export const emptyDraft: Draft = { body: '', photos: [], location: '' };

export const MAX_POST = 2000;
const audiences = ['everyone', 'followers', 'following', 'mentioned', 'closed'] as const;
const summaries: Record<Audience, string> = {
  everyone: 'Herkes yorum yapabilir', followers: 'Takipçilerin yorum yapabilir', following: 'Takip ettiklerin yorum yapabilir',
  mentioned: 'Etiketlediklerin yorum yapabilir', closed: 'Yorumlar kapalı',
};

/** The parent owns the draft, so it survives a visit to another tab. `usual` is the audience from the settings. */
export function Composer({ user, draft, usual, error, disabled, busy, setBusy, bottomSpace, onChange }: {
  user: User; draft: Draft; usual?: Audience; error: string | null; disabled: boolean;
  busy: boolean; setBusy: (busy: boolean) => void; bottomSpace: number; onChange: (change: Partial<Draft>) => void;
}) {
  const [placing, setPlacing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [timing, setTiming] = useState(false);
  const places = api.hasPlaces();
  const question = draft.category === 'question';
  const start = useRef<StartToken>(null);
  const audience = draft.audience ?? usual;
  const left = MAX_POST - draft.body.length;
  const full = draft.photos.length >= MAX_PHOTOS;

  async function addPhotos() {
    if (busy) return;
    setBusy(true);
    const photos = await pickPhotos(draft.photos);
    if (photos) onChange({ photos });
    setBusy(false);
  }

  return <View style={s.page}>
    {choosing && <MenuModal close={() => setChoosing(false)}>
      <MenuPanel title="Kimler yorum yapabilir?" close={() => setChoosing(false)}>
        <AudienceOptions options={audiences} value={audience} onChange={value => { onChange({ audience: value }); setChoosing(false); }} />
      </MenuPanel>
    </MenuModal>}
    {timing && <DurationSheet value={draft.expires_in} onChange={expires_in => onChange({ expires_in })} close={() => setTiming(false)} />}
    {placing && places && <PlacePicker value={draft.place_id} photo={draft.photos[0]} close={() => setPlacing(false)} onChange={({ location, place_id }) => onChange({ location, place_id })} />}
    <ScrollView style={s.page} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <View style={s.columns}>
        <Photo imageKey={user.avatar_key} name={user.display_name} size={40} />
        <View style={s.page}>
          <PostInput value={draft.body} onChangeText={body => onChange({ body })} startRef={start} multiline maxLength={MAX_POST} scrollEnabled={false}
            placeholder="Kampüsünde neler oluyor?" placeholderTextColor={colors.subtle} style={s.input}
            editable={!disabled} accessibilityLabel="Gönderi metni" selectionColor={colors.primary} autoFocus />
        </View>
      </View>
      <PhotoPreviews value={draft.photos} disabled={disabled || busy} onChange={photos => onChange({ photos })} />
      {((placing && !places) || !!draft.location) && <View style={s.place}>
        <Ionicons name="location-outline" size={18} color={colors.primary} />
        {places ? <Pressable accessibilityRole="button" accessibilityHint="Yeri değiştirir" disabled={disabled} style={s.chosen} onPress={() => { Keyboard.dismiss(); setPlacing(true); }}>
          <Text style={type.body} numberOfLines={1}>{draft.location}</Text>
        </Pressable> : <TextInput value={draft.location} onChangeText={location => onChange({ location, place_id: undefined })} maxLength={80} editable={!disabled} autoFocus={placing}
          style={s.placeInput} placeholderTextColor={colors.subtle} placeholder="Yer adı" accessibilityLabel="Yer adı" />}
        <Pressable accessibilityRole="button" accessibilityLabel="Yeri kaldır" hitSlop={12} disabled={disabled}
          onPress={() => { onChange({ location: '', place_id: undefined }); setPlacing(false); }}>
          <Ionicons name="close-circle" size={20} color={colors.subtle} />
        </Pressable>
      </View>}
      {!!draft.expires_in && api.durations().length > 0 && <DurationLine value={draft.expires_in} disabled={disabled} onPress={() => { Keyboard.dismiss(); setTiming(true); }}
        onClear={() => onChange({ expires_in: undefined })} />}
      <ErrorMessage message={error} />
    </ScrollView>
    <View style={[s.dock, { paddingBottom: bottomSpace }]}>
      <View style={s.settings}>
        {api.hasCategories() && <CategoryButton value={draft.category} status={draft.item_status} disabled={disabled}
          onChange={(category, item_status) => onChange({ category: category === 'general' ? undefined : category, item_status,
            // Answers to a question should stay.
            ...(category === 'question' ? { expires_in: undefined } : {}) })} />}
        <Pressable accessibilityRole="button" accessibilityHint="Kimlerin yorum yapabileceğini değiştirir" disabled={disabled} style={s.audience}
          onPress={() => { Keyboard.dismiss(); setChoosing(true); }}>
          <Ionicons name="chatbubble-outline" size={16} color={colors.primary} />
          <Text style={s.audienceText}>{audience ? summaries[audience] : 'Kimler yorum yapabilir?'}</Text>
        </Pressable>
      </View>
      <View style={s.tools}>
        <Tool icon="image-outline" label={full ? 'Fotoğraf sınırına ulaştın' : 'Fotoğraf ekle'} busy={busy} disabled={disabled || busy || full} onPress={() => void addPhotos()} />
        <Tool icon="location-outline" label="Yer ekle" disabled={disabled} onPress={() => { if (places) Keyboard.dismiss(); setPlacing(true); }} />
        <Tool icon="at" label="Kişi etiketle" disabled={disabled} onPress={() => start.current?.('@')} />
        <Tool text="#" label="Konu etiketi ekle" disabled={disabled} onPress={() => start.current?.('#')} />
        {api.durations().length > 0 && <Tool icon="time-outline" label={question ? 'Sorular süreli olamaz' : 'Süre ekle'} disabled={disabled || question}
          onPress={() => { Keyboard.dismiss(); setTiming(true); }} />}
        <View style={s.page} />
        {draft.photos.length > 0 && <Text style={type.small}>{draft.photos.length}/{MAX_PHOTOS} fotoğraf</Text>}
        {left <= 200 && <Text style={[type.small, left <= 50 && s.low]} accessibilityLabel={left + ' karakter kaldı'}>{left}</Text>}
      </View>
    </View>
  </View>;
}

function Tool({ icon, text, label, busy = false, disabled, onPress }: {
  icon?: IconName; text?: string; label: string; busy?: boolean; disabled: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, busy }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.tool, (pressed || disabled) && s.faded]}>
    {busy ? <ActivityIndicator color={colors.primary} /> : icon ? <Ionicons name={icon} size={24} color={colors.primary} />
      : <Text style={s.mark} allowFontScaling={false}>{text}</Text>}
  </Pressable>;
}

const s = StyleSheet.create({
  page: { flex: 1 },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 20 },
  columns: { flexDirection: 'row', gap: 12 },
  input: { minHeight: 96, paddingTop: 8, paddingBottom: 8, fontSize: 18, lineHeight: 26, color: colors.text, textAlignVertical: 'top' },
  place: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 52 },
  placeInput: { ...type.body, flex: 1, minHeight: 44, paddingVertical: 0, lineHeight: undefined },
  chosen: { flex: 1, minHeight: 44, justifyContent: 'center' },
  dock: { width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  settings: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, paddingHorizontal: 16 },
  audience: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  audienceText: { ...type.small, color: colors.primary, fontWeight: '600' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 6, paddingRight: 16, paddingVertical: 2, borderTopWidth: 1, borderTopColor: colors.hairline },
  tool: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  faded: { opacity: 0.4 },
  mark: { fontSize: 25, lineHeight: 30, fontWeight: '500', color: colors.primary },
  low: { color: colors.warning, fontWeight: '700' },
});

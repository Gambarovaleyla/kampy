import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, Audience, Club, User, Visibility } from './api';
import { AudienceOptions, MenuModal, MenuPanel } from './BottomSheet';
import { CategoryButton, ChoiceRow } from './CategoryControls';
import type { Category, ItemStatus } from './categories';
import { ClubAudienceOptions } from './ClubAudience';
import { DurationLine, DurationPanel } from './DurationControls';
import { Button, ErrorMessage, IconName, ListRow } from './components';
import { PlacePicker } from './PlacePicker';
import { Photo, PhotoPreviews, pickPhotos } from './Photos';
import { PostInput, StartToken } from './PostText';
import { MAX_PHOTOS } from './profileTools';
import { colors, type } from './theme';
import { announcementSummary, clubAudiences, commentSummaries, optionsSummary, visibilities, visibilityKeys } from './visibility';

export type Draft = { body: string; photos: string[]; location: string; /** Missing when `location` is only text. */ place_id?: string; audience?: Audience; category?: Category; item_status?: ItemStatus; /** Hours. */ expires_in?: number;
  /** Everyone when it is missing. */ visible_to?: Visibility; /** Only for the announcement of a club. */ members_only?: boolean };
export const emptyDraft: Draft = { body: '', photos: [], location: '' };

export const MAX_POST = 2000;
const audiences = ['everyone', 'followers', 'following', 'mentioned', 'closed'] as const;

/** The parent owns the draft, so it survives a visit to another tab. `usual` is the audience from the settings. */
export function Composer({ user, club, draft, usual, error, disabled, ready, busy, setBusy, bottomSpace, onChange, onPublish }: {
  user: User; /** The club it is announced for. */ club?: Club; draft: Draft; usual?: Audience; error: string | null; /** While it is being published. */ disabled: boolean; ready: boolean;
  busy: boolean; setBusy: (busy: boolean) => void; bottomSpace: number; onChange: (change: Partial<Draft>) => void; onPublish: () => void;
}) {
  const [placing, setPlacing] = useState(false);
  const [sheet, setSheet] = useState<'options' | 'visible' | 'comments' | 'time'>();
  // The clock beside the text opens its list without the options around it.
  const [direct, setDirect] = useState(false);
  const places = api.hasPlaces();
  const timed = api.durations().length > 0;
  // Announcements are for everyone or for the members of the club.
  const limits = !club && api.hasVisibility();
  const memberships = club?.membership !== undefined;
  const byStudent = club && club.role !== 'president';
  const question = draft.category === 'question';
  const start = useRef<StartToken>(null);
  const audience = draft.audience ?? usual;
  const visible = draft.visible_to ?? 'everyone';
  const summary = club ? announcementSummary(draft.members_only, audience) : optionsSummary(limits ? visible : undefined, audience);
  const left = MAX_POST - draft.body.length;
  const full = draft.photos.length >= MAX_PHOTOS;

  async function addPhotos() {
    if (busy) return;
    setBusy(true);
    const photos = await pickPhotos(draft.photos);
    if (photos) onChange({ photos });
    setBusy(false);
  }

  function openSheet(next: 'options' | 'time') {
    Keyboard.dismiss();
    setDirect(next === 'time');
    setSheet(next);
  }
  const close = () => setSheet(undefined);
  function choose(change: Partial<Draft>) {
    onChange(change);
    setSheet(direct ? undefined : 'options');
  }

  return <View style={s.page}>
    {sheet && <MenuModal close={close}>
      {sheet === 'options' ? <MenuPanel key="options" title={club ? 'Duyuru seçenekleri' : 'Gönderi seçenekleri'} close={close}>
        <View style={s.rows}>
          {limits && <ListRow icon={visibilities[visible].icon} title="Gönderimi kimler görsün?" value={visibilities[visible].label} onPress={() => setSheet('visible')} />}
          {memberships && <ListRow icon={draft.members_only ? 'lock-closed-outline' : 'earth-outline'} title="Duyuruyu kimler görsün?" value={draft.members_only ? 'Sadece kulüp üyeleri' : 'Herkes'} onPress={() => setSheet('visible')} />}
          {visible !== 'me' && <ListRow icon="chatbubble-outline" title="Kimler yorum yapabilir?" value={audience && commentSummaries[audience]} onPress={() => setSheet('comments')} />}
          {timed && <ListRow icon="time-outline" title="Ne kadar görünsün?" value={question ? 'Sorular süreli olamaz' : draft.expires_in ? draft.expires_in + ' saat' : 'Kalıcı'}
            onPress={question ? undefined : () => setSheet('time')} />}
        </View>
      </MenuPanel>
      : sheet === 'visible' && club ? <MenuPanel key="members" title="Duyuruyu kimler görsün?" close={close}>
        <ClubAudienceOptions membersOnly={!!draft.members_only} onChange={members_only => choose({ members_only })} />
      </MenuPanel>
      : sheet === 'visible' ? <MenuPanel key="visible" title="Gönderimi kimler görsün?" close={close}>
        {visibilityKeys.map(key => <ChoiceRow key={key} icon={visibilities[key].icon} label={visibilities[key].label} note={visibilities[key].note} selected={visible === key}
          onPress={() => choose({ visible_to: key === 'everyone' ? undefined : key })} />)}
      </MenuPanel>
      : sheet === 'comments' ? <MenuPanel key="comments" title="Kimler yorum yapabilir?" close={close}>
        <AudienceOptions options={club ? clubAudiences : audiences} value={audience} onChange={value => choose({ audience: value })} />
      </MenuPanel>
      : <DurationPanel key="time" value={draft.expires_in} onChange={expires_in => choose({ expires_in })} close={close} />}
    </MenuModal>}
    {placing && places && <PlacePicker value={draft.place_id} photo={draft.photos[0]} close={() => setPlacing(false)} onChange={({ location, place_id }) => onChange({ location, place_id })} />}
    <ScrollView style={s.page} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <View style={s.columns}>
        <View style={s.side}>
          <Photo imageKey={club && byStudent ? club.logo_key : user.avatar_key} name={club?.name ?? user.display_name} size={42} />
          <View style={s.line} />
        </View>
        <View style={s.main}>
          <View style={s.byline}>
            <Text style={s.name} numberOfLines={byStudent ? 2 : 1}>{club?.name ?? user.display_name}{byStudent && <><Text style={s.joint}> ve </Text>{user.display_name}</>}</Text>
            {!club && api.hasCategories() && <CategoryButton inline value={draft.category} status={draft.item_status} disabled={disabled}
              onChange={(category, item_status) => onChange({ category: category === 'general' ? undefined : category, item_status,
                // Answers to a question should stay.
                ...(category === 'question' ? { expires_in: undefined } : {}) })} />}
          </View>
          <PostInput value={draft.body} onChangeText={body => onChange({ body })} startRef={start} multiline maxLength={MAX_POST} scrollEnabled={false}
            placeholder={club ? 'Ne duyurmak istiyorsun?' : 'Kampüsünde neler oluyor?'} placeholderTextColor={colors.subtle} style={s.input}
            editable={!disabled} accessibilityLabel={club ? 'Duyuru metni' : 'Gönderi metni'} selectionColor={colors.primary} autoFocus />
          {draft.photos.length > 0 && <View style={s.photos}><PhotoPreviews large value={draft.photos} disabled={disabled || busy} onChange={photos => onChange({ photos })} /></View>}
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
          {!!draft.expires_in && timed && <DurationLine value={draft.expires_in} disabled={disabled} onPress={() => openSheet('time')}
            onClear={() => onChange({ expires_in: undefined })} />}
          <View style={s.tools}>
            <Tool icon="image-outline" label={full ? 'Fotoğraf sınırına ulaştın' : 'Fotoğraf ekle'} busy={busy} disabled={disabled || busy || full} onPress={() => void addPhotos()} />
            <Tool icon="location-outline" label="Yer ekle" disabled={disabled} onPress={() => { if (places) Keyboard.dismiss(); setPlacing(true); }} />
            <Tool icon="at" label="Kişi etiketle" disabled={disabled} onPress={() => start.current?.('@')} />
            <Tool text="#" label="Konu etiketi ekle" disabled={disabled} onPress={() => start.current?.('#')} />
            {timed && <Tool icon="time-outline" label={question ? 'Sorular süreli olamaz' : 'Süre ekle'} disabled={disabled || question} onPress={() => openSheet('time')} />}
            <View style={s.page} />
            {draft.photos.length > 0 && <Text accessibilityLabel={draft.photos.length + ' fotoğraf'} style={type.small}>{draft.photos.length}/{MAX_PHOTOS}</Text>}
          </View>
        </View>
      </View>
      <ErrorMessage message={error} />
    </ScrollView>
    <View style={[s.dock, { paddingBottom: bottomSpace + 8 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={(club ? 'Duyuru seçenekleri' : 'Gönderi seçenekleri') + (summary && ', ' + summary)} disabled={disabled} onPress={() => openSheet('options')}
        style={({ pressed }) => [s.options, pressed && s.faded]}>
        <Ionicons name="options-outline" size={24} color={colors.muted} />
        <View style={s.page}>
          <Text style={s.optionsText} numberOfLines={1}>{club ? 'Duyuru seçenekleri' : 'Gönderi seçenekleri'}</Text>
          {!!summary && <Text style={type.small} numberOfLines={1}>{summary}</Text>}
        </View>
      </Pressable>
      {left <= 200 && <Text style={[type.small, left <= 50 && s.low]} accessibilityLabel={left + ' karakter kaldı'}>{left}</Text>}
      <Button label="Paylaş" style={s.publish} onPress={onPublish} loading={disabled} disabled={busy || !ready} />
    </View>
  </View>;
}

function Tool({ icon, text, label, busy = false, disabled, onPress }: {
  icon?: IconName; text?: string; label: string; busy?: boolean; disabled: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, busy }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [s.tool, (pressed || disabled) && s.faded]}>
    {busy ? <ActivityIndicator color={colors.muted} /> : icon ? <Ionicons name={icon} size={25} color={colors.muted} />
      : <Text style={s.mark} allowFontScaling={false}>{text}</Text>}
  </Pressable>;
}

const s = StyleSheet.create({
  page: { flex: 1 },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 20 },
  columns: { flexDirection: 'row', gap: 12 },
  side: { alignItems: 'center', gap: 8 },
  line: { flex: 1, width: 2, borderRadius: 1, backgroundColor: colors.border },
  main: { flex: 1 },
  byline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...type.label, fontSize: 16, lineHeight: 21, fontWeight: '700', flexShrink: 1 },
  joint: { fontWeight: '400' },
  input: { minHeight: 40, paddingTop: 2, paddingBottom: 10, paddingHorizontal: 0, fontSize: 17, lineHeight: 24, color: colors.text, textAlignVertical: 'top' },
  // Lets the row of photos run to the edge of the screen.
  photos: { marginRight: -16, paddingBottom: 6 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  placeInput: { ...type.field, flex: 1, minHeight: 44 },
  chosen: { flex: 1, minHeight: 44, justifyContent: 'center' },
  rows: { paddingHorizontal: 8 },
  // The first icon stands exactly below the text.
  tools: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: -10 },
  tool: { width: 46, flexShrink: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  faded: { opacity: 0.4 },
  mark: { fontSize: 25, lineHeight: 30, fontWeight: '500', color: colors.muted },
  dock: { width: '100%', maxWidth: 680, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, backgroundColor: colors.surface },
  options: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  optionsText: { ...type.label, fontSize: 15, lineHeight: 20, color: colors.muted },
  publish: { minHeight: 48, borderRadius: 24, paddingHorizontal: 24 },
  low: { color: colors.warning, fontWeight: '700' },
});

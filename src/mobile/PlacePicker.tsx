import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, CampusPlace, errorMessage, FoundPlaces, MapPlace, MapResults } from './api';
import { MenuPanel } from './BottomSheet';
import { distanceText, kindOf, placeLabel, samePlace } from './campusPlaces';
import { Button, EmptyState, ErrorMessage, IconName } from './components';
import { MapPreview, needsPicture, NoMap, ResultsMap } from './MapPreview';
import { Photo } from './Photos';
import { SearchField } from './SearchField';
import { ListSkeleton } from './Skeleton';
import { colors, type } from './theme';

/** `place_id` is missing for a name that is only text. */
export type ChosenPlace = { location: string; place_id?: string };

/** Places that were chosen on the map before, then the map itself. Every place is shown on the map before it is added to the post. */
export function PlacePicker({ value, photo, event = false, onChange, close }: {
  /** For the meeting point of an event, which may also be a link. */ event?: boolean;
  value?: string; /** Stands on the map in the preview. */ photo?: string; onChange: (place: ChosenPlace) => void; close: () => void;
}) {
  const [query, setQuery] = useState('');
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<FoundPlaces>();
  const [error, setError] = useState<string | null>(null);
  const [onMap, setOnMap] = useState<MapResults & { term: string; error?: string }>();
  const [preview, setPreview] = useState<CampusPlace | MapPlace>();
  const request = useRef(0);
  const typed = query.trim().replace(/\s+/g, ' ');
  // A link, or a text longer than the search takes, can only be kept as text.
  const wanted = typed.length <= 64 && !/^https?:/i.test(typed);

  useEffect(() => {
    if (!wanted) return;
    const timer = setTimeout(() => setTerm(typed), typed ? 350 : 0);
    return () => clearTimeout(timer);
  }, [typed]);

  // The map answers later than the campus list, and one can fail without the other.
  async function load() {
    const id = ++request.current;
    const current = () => id === request.current;
    setError(null);
    if (term.length >= 2) {
      void api.mapPlaces(term, needsPicture()).then(results => { if (current()) setOnMap({ term, ...results }); },
        e => { if (current()) setOnMap({ term, places: [], error: errorMessage(e, 'Harita araması yapılamadı.') }); });
    }
    try {
      const result = await api.places(term, needsPicture());
      if (current()) setFound(result);
    } catch (e) { if (current()) setError(errorMessage(e, 'Mekânlar yüklenemedi.')); }
  }
  useEffect(() => {
    void load();
    return () => { request.current++; };
  }, [term]);

  function choose(place: CampusPlace) {
    onChange({ location: placeLabel(place), place_id: place.id });
    close();
  }
  function show(place: CampusPlace | MapPlace) {
    Keyboard.dismiss();
    setPreview(place);
  }

  const recent = wanted ? found?.recent ?? [] : [];
  const campus = (wanted ? found?.places ?? [] : []).filter(place => !recent.some(used => used.id === place.id));
  const mapped = wanted && typed && onMap ? onMap.places.filter(place => !campus.some(other => samePlace(other, place))) : [];
  const waiting = wanted && typed.length >= 2 && onMap?.term !== typed;
  const row = (place: CampusPlace) => <PlaceRow key={place.id} place={place} selected={place.id === value} onPress={() => show(place)} />;
  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => preview ? setPreview(undefined) : close()}>
    <Page title="Konumlar" close={close}>
      <View style={s.intro}>
        <Text style={[type.label, s.center]}>Etiketlemek istediğin konumu seç</Text>
        <Text style={[type.small, s.center]}>{event ? 'Etkinliği görenler' : 'Gönderini görenler'} bu yeri haritada da görebilir. Kendi konumun paylaşılmaz.</Text>
      </View>
      <View style={s.search}><SearchField value={query} onChange={setQuery} label="Konum ara" placeholder={event ? 'Yer ara veya bağlantı yaz' : 'Kampüs, fakülte, kafe ara'} maxLength={event ? 255 : 64} /></View>
      <ScrollView style={s.main} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={s.list}>
        {error ? <View style={s.pad}><ErrorMessage message={error} /><Button label="Yenile" variant="secondary" onPress={() => void load()} /></View>
          : !found ? <ListSkeleton /> : <>
            {recent.length > 0 && <Heading>Son kullandıkların</Heading>}
            {recent.map(row)}
            {campus.length > 0 && <Heading>{typed ? 'Kampüsünde kullanılanlar' : 'Popüler konumlar'}</Heading>}
            {campus.map(row)}
            {!typed && !recent.length && !campus.length && <EmptyState icon="location-outline" title="Bir yer ara" description="Kampüsündeki ve şehrindeki yerler burada çıkar." />}
          </>}
        {mapped.length > 0 && <Heading>Haritadan</Heading>}
        {mapped.length > 0 && onMap?.source === 'apple' && <View style={s.pad}><ResultsMap places={onMap.places} map_image={onMap.map_image} /></View>}
        {mapped.map(place => <Row key={place.token} label={place.name} note={[place.distance === null ? '' : distanceText(place.distance), place.address].filter(Boolean).join(' · ')}
          onPress={() => show(place)} />)}
        {waiting ? <ActivityIndicator style={s.pad} color={colors.primary} />
          : wanted && !!typed && !!onMap?.error && <View style={s.pad}><ErrorMessage message={onMap.error} /></View>}
        {!!typed && !waiting && (!!found || !!error) && <>
          {!error && !campus.length && !mapped.length && !onMap?.error && wanted && typed.length >= 2 && <Text style={[type.bodyMuted, s.pad]}>Bu adla bir yer bulunamadı.</Text>}
          <Row icon="text-outline" label="Yalnızca yazı olarak ekle" note="Haritada görünmez." onPress={() => { onChange({ location: typed }); close(); }} />
        </>}
        {mapped.length > 0 && <Text style={[type.small, s.pad]}>Uzaklıklar kampüsüne göredir. {onMap?.source === 'apple' ? 'Yerler Apple Haritalar’dan gelir.' : 'Harita verisi © OpenStreetMap katkıda bulunanlar'}</Text>}
      </ScrollView>
    </Page>
    {preview && <View style={StyleSheet.absoluteFill}>
      <Preview place={preview} photo={photo} event={event} onAdded={choose} close={() => setPreview(undefined)} />
    </View>}
  </Modal>;
}

/** The place on the map, before it is added. */
function Preview({ place, photo, event, onAdded, close }: { place: CampusPlace | MapPlace; photo?: string; event: boolean; onAdded: (place: CampusPlace) => void; close: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function add() {
    if (busy) return;
    if ('id' in place) { onAdded(place); return; }
    setBusy(true);
    setError(null);
    try {
      const added = await api.addMapPlace(place.token);
      if (active.current) onAdded(added);
    } catch (e) {
      if (!active.current) return;
      setError(errorMessage(e, 'Konum eklenemedi.'));
      setBusy(false);
    }
  }
  const { latitude, longitude } = place;
  return <MenuPanel close={close}>
    <View style={s.previewHead}>
      <Pressable accessibilityRole="button" onPress={close} hitSlop={8} style={s.cancel}><Text style={type.body}>İptal</Text></Pressable>
      <Text style={[type.heading, s.center, s.main]} accessibilityRole="header" numberOfLines={1}>Haritada önizleme</Text>
      <View style={s.cancel} />
    </View>
    <View style={s.preview}>
      <View>
        <Text style={[type.bodyMuted, s.center]}>{event ? 'Etkinliğin' : 'Gönderin'} burada görünecek</Text>
        <Text style={[type.body, s.center, s.strong]}>{'id' in place ? placeLabel(place) : place.name}</Text>
        {!!place.address && <Text style={[type.small, s.center]}>{place.address}</Text>}
      </View>
      {latitude !== null && longitude !== null ? <MapPreview latitude={latitude} longitude={longitude} map_id={place.map_id} map_image={place.map_image}>
        {photo ? <Photo preview={photo} label="Gönderinin fotoğrafı" style={s.photo} /> : <Ionicons name={kindOf(place.kind)[1]} size={24} color={colors.navy} />}
      </MapPreview> : <NoMap text="Bu mekânın haritadaki yeri henüz eklenmedi." />}
      <ErrorMessage message={error} />
      <Button label="Ekle" loading={busy} onPress={() => void add()} />
    </View>
  </MenuPanel>;
}

function Page({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const button = <Pressable accessibilityRole="button" accessibilityLabel="Kapat" onPress={close} style={({ pressed }) => [s.round, pressed && s.pressed]}>
    <Ionicons name="close" size={24} color={colors.navy} />
  </Pressable>;
  // On iOS this is a card below the status bar; elsewhere it fills the screen.
  return <KeyboardAvoidingView style={[s.page, { paddingTop: Platform.OS === 'ios' ? 0 : insets.top, paddingBottom: insets.bottom }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    {Platform.OS === 'ios' && <View style={s.handle} />}
    <View style={s.head}>
      <View style={s.side} />
      <Text style={[type.heading, s.center, s.main]} accessibilityRole="header">{title}</Text>
      <View style={s.side}>{button}</View>
    </View>
    {children}
  </KeyboardAvoidingView>;
}

function Heading({ children }: { children: string }) {
  return <Text style={s.title} accessibilityRole="header">{children}</Text>;
}

function PlaceRow({ place, selected, onPress }: { place: CampusPlace; selected: boolean; onPress: () => void }) {
  const [label, icon] = kindOf(place.kind);
  return <Row icon={icon} label={placeLabel(place)} selected={selected} onPress={onPress}
    note={place.address ?? (label !== place.name ? label : undefined)} />;
}

function Row({ icon = 'location-outline', label, note, selected = false, onPress }: {
  icon?: IconName; label: string; note?: string; selected?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [s.row, pressed && s.pressed]}>
    <Ionicons name={icon} size={22} color={colors.muted} />
    <View style={s.main}>
      <Text style={type.body} numberOfLines={2}>{label}</Text>
      {!!note && <Text style={type.small} numberOfLines={1}>{note}</Text>}
    </View>
    {selected && <Ionicons name="checkmark" size={21} color={colors.primary} />}
  </Pressable>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: 'center', marginTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  side: { width: 44, height: 44 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  intro: { paddingHorizontal: 28, paddingBottom: 10, gap: 3 },
  center: { textAlign: 'center' },
  search: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 6, flexDirection: 'row' },
  list: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingBottom: 24 },
  pad: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  title: { ...type.label, color: colors.muted, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 8 },
  pressed: { backgroundColor: colors.tint },
  main: { flex: 1 },
  strong: { fontWeight: '700', color: colors.ink },
  previewHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 6 },
  cancel: { width: 60, minHeight: 44, justifyContent: 'center' },
  preview: { paddingHorizontal: 8, gap: 16 },
  photo: { width: '100%', height: '100%' },
});

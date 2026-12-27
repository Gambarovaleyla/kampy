import { Ionicons } from '@expo/vector-icons';
import React, { ReactElement, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { Activity, api, Club, errorMessage, Listing, Person } from './api';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { byDay, eventCategories, EventFilter, eventLook, eventTimes, matchesFilter, priceInKurus, roleLabels } from './campusLife';
import { ClubAudience } from './ClubAudience';
import { CategoryPicker, ChoiceRow } from './CategoryControls';
import { ClubInvite } from './ClubApplication';
import { Button, EmptyState, ErrorMessage, IconName } from './components';
import { useReconnect } from './ConnectionBar';
import { EventCard } from './EventCard';
import { EventCreate, EventForm } from './EventCreate';
import { Photo, PhotoPreviews, pickPhotos } from './Photos';
import { Sheet } from './ProfileLists';
import { colors, type } from './theme';
import { publish } from './timeline';

export { EventCard };

export const sections = { events: 'Etkinlikler', clubs: 'Kulüpler', market: 'İkinci el', study: 'Ders arkadaşı', lost_found: 'Kayıp eşya' };
export type Section = keyof typeof sections;
/** Everything but the events, which have their own button on the campus page. */
export type Shortcut = Exclude<Section, 'events'>;
/** `action` and `note` stand in the menu of the plus button in the tab bar. */
export const shortcuts: { id: Shortcut; icon: IconName; back: string; ink: string; action: string; note: string }[] = [
  { id: 'market', icon: 'bag-handle', back: '#FFE9E0', ink: '#BF3F0C', action: 'İkinci el ilanı', note: 'Kullanmadığın eşyayı sat' },
  { id: 'study', icon: 'book', back: '#DDF6EA', ink: '#0B7A52', action: 'Ders arkadaşı ara', note: 'Birlikte çalışacak birini bul' },
  { id: 'lost_found', icon: 'key', back: '#FFF0C9', ink: '#8A5A00', action: 'Kayıp eşya', note: 'Kaybettiğini veya bulduğunu paylaş' },
  { id: 'clubs', icon: 'people', back: '#F1E8FF', ink: '#6D28D9', action: 'Kulüp aç', note: 'Kulübün için bir hesap aç' },
];
const empty: Record<Section, [IconName, string, string]> = {
  events: ['calendar-clear-outline', 'Yaklaşan etkinlik yok', 'Sol üstteki + ile ilk etkinliği sen oluşturabilirsin.'],
  clubs: ['people-outline', 'Henüz kulüp yok', 'Kulübünü açmak için alttaki + düğmesinden Kulüp aç’ı seç.'],
  market: ['bag-handle-outline', 'Henüz ilan yok', 'Kullanmadığın bir şeyi alttaki + ile satışa koy.'],
  study: ['book-outline', 'Henüz ilan yok', 'Aynı derse çalışan birini alttaki + ile ara.'],
  lost_found: ['key-outline', 'Kayıp eşya yok', 'Bir şey kaybettiysen veya bulduysan alttaki + ile paylaş.'],
};
const noFilter: EventFilter = { time: 'all', mine: false };

type Run = (action: () => Promise<unknown>) => void;
type Load = { events: Activity[]; clubs: Club[]; items: Listing[] };

/** Opens with the events of the whole campus. The header, with the plus button, belongs to the app around it. */
export function CampusBoard({ me, university, section, onSection, adding, closeAdding, revision, refreshing, onRefresh, finish, onError, message, openClub, bottomSpace }: {
  me: string; university: string; section: Section; onSection: (section: Section) => void; adding: boolean; closeAdding: () => void; bottomSpace: number;
  revision: number; refreshing: boolean; onRefresh: () => void; finish: (refresh: boolean) => void;
  openClub: (club: { id: string; name: string }) => void; onError: (err: unknown) => void; message: (person: Person) => void;
}) {
  const [data, setData] = useState<Load & { section: Section }>();
  const [filter, setFilter] = useState(noFilter);
  const [filtering, setFiltering] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, search] = useState('');
  const [detail, setDetail] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [refresh, reload] = useState(0);
  // The rows of another section are never shown under this title.
  const shown = data?.section === section ? data : undefined;

  useEffect(() => { search(''); setSearching(false); setDetail(undefined); }, [section]);
  useEffect(() => { if (adding) setFormError(null); }, [adding]);
  useEffect(() => {
    let active = true;
    setFailure(null);
    async function load(): Promise<Load> {
      if (section === 'events' || section === 'clubs') {
        const life = await api.campusLife();
        return { events: life.activities, clubs: life.clubs ?? [], items: [] };
      }
      return { events: [], clubs: [], items: (await api.board(section)).items };
    }
    load().then(next => { if (active) setData({ ...next, section }); })
      .catch(err => { if (active) { setFailure(errorMessage(err, 'Liste yüklenemedi.')); onError(err); } })
      .finally(() => { if (active) finish(false); });
    return () => { active = false; };
  }, [section, revision, refresh]);
  useReconnect(() => { if (failure) reload(old => old + 1); });

  /** `form` keeps the message inside the page that is open. */
  async function work(action: () => Promise<unknown>, form = false) {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      await action();
      if (form) closeAdding();
      reload(old => old + 1);
    } catch (err) {
      const text = err instanceof Error ? err.message : 'İşlem tamamlanamadı.';
      if (form) setFormError(text);
      else Alert.alert('İşlem tamamlanamadı', text);
      onError(err);
    } finally { setBusy(false); }
  }
  const run: Run = action => void work(action);
  const submit: Run = action => void work(action, true);

  const matches = (...texts: (string | null | undefined)[]) => texts.join(' ').toLocaleLowerCase('tr-TR').includes(query.trim().toLocaleLowerCase('tr-TR'));
  const clubs = shown?.clubs ?? [];
  const refreshControl = <RefreshControl refreshing={refreshing} tintColor={colors.primary} onRefresh={onRefresh} />;
  const problem = failure && <View style={s.pad}><ErrorMessage message={failure} /><Button label="Yenile" variant="secondary" onPress={() => reload(old => old + 1)} /></View>;
  const waiting = !shown && !failure && <ActivityIndicator color={colors.primary} style={s.pad} />;
  const nothing = shown && <EmptyState icon={query ? 'search-outline' : empty[section][0]} title={query ? 'Sonuç yok' : empty[section][1]}
    description={query ? 'Farklı bir kelime dene.' : empty[section][2]} />;

  if (section === 'events') {
    const all = shown?.events ?? [];
    const rows = all.filter(event => matchesFilter(event, filter) && matches(event.title, event.category, event.description, event.location, event.organizer));
    const chosen = [filter.time !== 'all' && eventTimes[filter.time], filter.mine && 'Katıldıklarım', filter.category].filter(Boolean).join(' · ');
    return <>
      {adding && <EventCreate clubs={clubs.filter(club => club.mine)} busy={busy} error={formError} run={submit} close={closeAdding} />}
      {filtering && <FilterSheet value={filter} categories={[...new Set([...Object.values(eventCategories), ...all.map(event => event.category)])]} onChange={setFilter}
        onSection={id => { setFiltering(false); onSection(id); }} close={() => setFiltering(false)} />}
      <SectionList style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace }} sections={byDay(rows)} keyExtractor={event => event.id} stickySectionHeadersEnabled={false}
        refreshControl={refreshControl} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        ListHeaderComponent={<>
          <View style={s.bar}>
            <View style={s.flex}>
              <Text style={s.barTitle} accessibilityRole="header">Etkinlikler</Text>
              <Text style={type.small} numberOfLines={1}>{university}</Text>
            </View>
            <Tool icon="search-outline" label="Etkinliklerde ara" on={searching} onPress={() => { if (searching) search(''); setSearching(!searching); }} />
            <Tool icon="options-outline" label="Filtrele, diğer bölümleri aç" on={!!chosen} onPress={() => setFiltering(true)} />
          </View>
          {searching && <View style={s.searchLine}><Search value={query} onChange={search} label="Etkinlik, yer veya düzenleyen ara" focus /></View>}
          {!!chosen && <View style={s.chosen}>
            <Text style={[type.label, s.flex]} numberOfLines={1}>{chosen}</Text>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setFilter(noFilter)}><Text style={s.link}>Temizle</Text></Pressable>
          </View>}
          {problem}
        </>}
        renderSectionHeader={({ section: day }) => <Text style={s.day} accessibilityRole="header">{day.title}</Text>}
        renderItem={({ item }) => <EventCard event={item} featured={item === rows[0]} busy={busy} openClub={openClub} changed={() => reload(old => old + 1)} toggle={join => run(() => api.participate(item.id, join))} />}
        ListEmptyComponent={waiting || (failure ? undefined : all.length && !query ? <EmptyState icon="options-outline" title="Bu filtreye uyan etkinlik yok" description="Başka bir gün veya kategori dene.">
          <Button label="Tümünü göster" variant="secondary" onPress={() => setFilter(noFilter)} /></EmptyState> : nothing) || undefined} />
    </>;
  }

  const items = (shown?.items ?? []).filter(item => matches(item.title, item.description, item.course_code, item.display_name));
  const opened = shown?.items.find(item => item.id === detail);
  let content: ReactElement | ReactElement[] | false | undefined;
  if (section === 'clubs') {
    content = clubs.filter(club => matches(club.name, club.description)).map(club => <View key={club.id} style={s.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={club.name + ' sayfası'} disabled={club.role === undefined} onPress={() => openClub(club)}
        style={({ pressed }) => [s.rowMain, pressed && s.faded]}>
        <Photo name={club.name} imageKey={club.logo_key} size={54} />
        <View style={s.flex}>
          <Text style={s.name} numberOfLines={1}>{club.name}</Text>
          <Text style={type.small} numberOfLines={1}>{club.description}</Text>
          <Text style={type.small}>{club.followers} takipçi{club.role ? ' · ' + roleLabels[club.role] : ''}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={club.name + (club.following ? ' takibini bırak' : ' kulübünü takip et')} disabled={busy} hitSlop={4}
        onPress={() => run(async () => { await api.followClub(club.id, !club.following); publish({ type: 'stale' }); })}
        style={({ pressed }) => [s.pill, club.following && s.quiet, (pressed || busy) && s.faded]}>
        <Text style={[type.label, !club.following && { color: colors.onPrimary }]}>{club.following ? 'Takipte' : 'Takip et'}</Text>
      </Pressable>
    </View>);
  } else if (section === 'market') {
    content = items.length > 0 && <View style={s.grid}>{items.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => setDetail(item.id)}
      style={({ pressed }) => [s.product, pressed && s.faded]}>
      <Picture item={item} style={s.productPhoto} />
      <Text style={s.name}>{price(item)}</Text>
      <Text style={type.body} numberOfLines={1}>{item.title}</Text>
      <Text style={type.small} numberOfLines={1}>{item.item_condition}</Text>
    </Pressable>)}</View>;
  } else {
    content = items.map(item => <Pressable key={item.id} accessibilityRole="button" onPress={() => setDetail(item.id)} style={({ pressed }) => [s.row, s.top, pressed && s.faded]}>
      <Photo name={item.display_name} imageKey={item.avatar_key} size={44} />
      <View style={s.flex}>
        <Text style={type.small} numberOfLines={1}>{item.display_name} · {kindOf(item)}</Text>
        {!!item.title && <Text style={s.name} numberOfLines={1}>{item.title}</Text>}
        <Text style={type.body} numberOfLines={2}>{item.description}</Text>
      </View>
      {!!item.image_key && <View pointerEvents="none"><Picture item={item} style={s.thumb} /></View>}
    </Pressable>);
  }
  return <>
    {opened && <ListingDetail item={opened} section={section} mine={opened.author_id === me} busy={busy} close={() => setDetail(undefined)}
      finish={() => run(() => section === 'lost_found' ? api.setItemStatus(opened.id, 'returned') : api.closeListing(opened.id))}
      message={() => {
        setDetail(undefined);
        // iOS may not open the chat while this page is still closing.
        setTimeout(() => message({ id: opened.author_id, display_name: opened.display_name, username: opened.username, avatar_key: opened.avatar_key }), 400);
      }} />}
    <ScrollView style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace }} refreshControl={refreshControl} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <View style={s.searchLine}><Search value={query} onChange={search} label={sections[section] + ' içinde ara'} /></View>
      {problem}{waiting}
      {content && (!Array.isArray(content) || content.length > 0) ? content : !failure && nothing}
      {section === 'market' && shown && <Text style={s.safety}>Kampüste kalabalık bir yerde buluş, ön ödeme yapma. Silah, ilaç, tütün, alkol ve sahte ürün ilanları yasaktır.</Text>}
    </ScrollView>
  </>;
}

const price = (item: Listing) => ((item.price_kurus ?? 0) / 100).toLocaleString('tr-TR', { minimumFractionDigits: (item.price_kurus ?? 0) % 100 ? 2 : 0 }) + ' ₺';
const kindOf = (item: Listing) => item.course_code ?? item.item_condition ?? (item.item_status === 'lost' ? 'Kaybetti' : 'Buldu');

function Picture({ item, style }: { item: Listing; style: object }) {
  return item.image_key ? <View pointerEvents="none"><Photo imageKey={item.image_key} label="İlan fotoğrafı" width={220} style={style} /></View>
    : <View style={[style, s.noPhoto]}><Ionicons name="bag-handle-outline" size={34} color={colors.subtle} /></View>;
}

function Tool({ icon, label, on, onPress }: { icon: IconName; label: string; on: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={({ pressed }) => [s.tool, pressed && s.faded]}>
    <Ionicons name={icon} size={23} color={on ? colors.primary : colors.navy} />
  </Pressable>;
}

function Search({ value, onChange, label, focus = false }: { value: string; onChange: (value: string) => void; label: string; focus?: boolean }) {
  return <View style={s.search}>
    <Ionicons name="search" size={18} color={colors.subtle} />
    <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={colors.subtle} value={value} onChangeText={onChange} autoFocus={focus} returnKeyType="search" style={s.searchInput} />
    {!!value && <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle" hitSlop={10} onPress={() => onChange('')}><Ionicons name="close-circle" size={19} color={colors.subtle} /></Pressable>}
  </View>;
}

/** Opens from the plus button in the tab bar, so nobody has to find a section first to add something to it. */
export function CreateMenu({ onPost, onSection, close }: { onPost: () => void; onSection: (section: Shortcut) => void; close: () => void }) {
  const row = (icon: IconName, back: string, ink: string, label: string, note: string, onPress: () => void) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint={note} onPress={onPress} style={({ pressed }) => [s.create, pressed && s.faded]}>
    <View style={[s.createIcon, { backgroundColor: back }]}><Ionicons name={icon} size={22} color={ink} /></View>
    <View style={s.flex}><Text style={s.name}>{label}</Text><Text style={type.small}>{note}</Text></View>
  </Pressable>;
  return <MenuModal close={close}><MenuPanel title="Ne paylaşmak istiyorsun?" close={close}>
    {row('create', colors.hairline, colors.navy, 'Gönderi', 'Akışta kampüsünle paylaş', onPost)}
    {shortcuts.map(item => row(item.icon, item.back, item.ink, item.action, item.note, () => onSection(item.id)))}
  </MenuPanel></MenuModal>;
}

/** The form that the menu leads to. It lies over the page where the button was pressed. */
export function CreateSheet({ section, close, done, onError }: { section: Shortcut; close: () => void; done: () => void; onError: (err: unknown) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function publishIt(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      done();
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'İşlem tamamlanamadı.');
      onError(err);
    }
  }
  if (section === 'clubs') return <ClubInvite close={close} />;
  return <Sheet title={shortcuts.find(item => item.id === section)!.action} close={() => { if (!busy) close(); }}>
    <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
      <Publish section={section} clubs={[]} busy={busy} run={action => void publishIt(action)} /><ErrorMessage message={error} />
    </ScrollView>
  </Sheet>;
}

/** Narrows the list of events. The other sections of the campus stand among the categories, and lead to their own list. */
function FilterSheet({ value, categories, onChange, onSection, close }: {
  value: EventFilter; categories: string[]; onChange: (value: EventFilter) => void; onSection: (section: Section) => void; close: () => void;
}) {
  const icons: Record<keyof typeof eventTimes, IconName> = { all: 'infinite-outline', today: 'today-outline', week: 'calendar-outline', weekend: 'sunny-outline' };
  return <MenuModal close={close}><MenuPanel title="Filtrele" close={close}>
    <CategoryPicker chosen={value.category} rows={[...shortcuts.map(({ id, icon }) => ({ key: id, icon, label: sections[id], onPress: () => onSection(id) })),
      ...categories.map(category => ({ key: category, icon: eventLook(category).icon, label: category, selected: value.category === category,
        onPress: () => onChange({ ...value, category: value.category === category ? undefined : category }) }))]} />
    <View style={s.split} />
    {(Object.keys(eventTimes) as (keyof typeof eventTimes)[]).map(time => <ChoiceRow key={time} icon={icons[time]} label={eventTimes[time]} selected={value.time === time} onPress={() => onChange({ ...value, time })} />)}
    <View style={s.split} />
    <ChoiceRow icon="checkmark-circle-outline" label="Katıldıklarım" selected={value.mine} onPress={() => onChange({ ...value, mine: !value.mine })} />
    <View style={s.filterEnd}><Button label="Sonuçları göster" onPress={close} /></View>
  </MenuPanel></MenuModal>;
}

function ListingDetail({ item, section, mine, busy, close, finish, message }: {
  item: Listing; section: Section; mine: boolean; busy: boolean; close: () => void; finish: () => void; message: () => void;
}) {
  const done = section === 'market' ? 'Satıldı' : section === 'study' ? 'İlanı kapat' : 'Sahibine ulaştı';
  return <Sheet title={sections[section]} close={close}>
    <ScrollView contentContainerStyle={s.form}>
      {!!item.image_key && <Photo imageKey={item.image_key} label="İlan fotoğrafı" style={s.photo} />}
      <View style={s.words}>
        {!!item.price_kurus && <Text style={type.title}>{price(item)}</Text>}
        {!!item.title && <Text style={type.heading}>{item.title}</Text>}
        <Text style={type.small}>{kindOf(item)}</Text>
      </View>
      <Text style={type.body}>{item.description}</Text>
      <View style={s.rowMain}><Photo name={item.display_name} imageKey={item.avatar_key} size={44} /><View style={s.flex}>
        <Text style={type.label}>{item.display_name}</Text>{!!item.username && <Text style={type.small}>@{item.username}</Text>}
      </View></View>
    </ScrollView>
    <View style={s.dock}>{mine ? <Button variant="secondary" label={done} loading={busy} onPress={() => Alert.alert(done + '?', 'Bu paylaşım listeden kalkacak.', [
      { text: 'Vazgeç', style: 'cancel' }, { text: 'Onayla', onPress: finish },
    ])} /> : <Button label="Mesaj gönder" icon="chatbubble-outline" onPress={message} />}</View>
  </Sheet>;
}

/** Two or three short answers side by side. */
function Segments({ labels, value, disabled, onChange }: { labels: Record<string, string>; value: string; disabled: boolean; onChange: (key: string) => void }) {
  return <View style={s.segments} accessibilityRole="radiogroup">{Object.entries(labels).map(([key, label]) => <Pressable key={key} accessibilityRole="radio"
    accessibilityState={{ checked: key === value, disabled }} disabled={disabled} onPress={() => onChange(key)} style={[s.segment, key === value && s.segmentOn]}>
    <Text style={[type.label, key !== value && { color: colors.muted, fontWeight: '500' }]} numberOfLines={1}>{label}</Text>
  </Pressable>)}</View>;
}

/** The form of a section. `only` publishes for the one club given, from its own page. */
export function Publish({ section, clubs, only = false, busy, run }: { section: Section; clubs: Club[]; only?: boolean; busy: boolean; run: Run }) {
  return section === 'events' ? <EventForm clubs={clubs} only={only} busy={busy} run={run} /> : <ListingForm section={section} club={clubs[0]} busy={busy} run={run} />;
}

function ListingForm({ section, club, busy, run }: { section: Section; club?: Club; busy: boolean; run: Run }) {
  const [fields, set] = useState<Record<string, string>>({});
  const [condition, setCondition] = useState('Yeni');
  const [status, setStatus] = useState('lost');
  const [images, setImages] = useState<string[]>([]);
  const [membersOnly, setMembersOnly] = useState(false);
  const limit = section === 'clubs' ? 4 : 1;
  const field = (key: string, label: string, max: number, keyboardType: 'default' | 'decimal-pad' = 'default') =>
    <TextInput style={[s.input, key === 'description' && s.long]} accessibilityLabel={label} placeholder={label} placeholderTextColor={colors.subtle} value={fields[key] ?? ''}
      maxLength={max} editable={!busy} keyboardType={keyboardType} multiline={key === 'description'} onChangeText={value => set(old => ({ ...old, [key]: value }))} />;
  async function submit() {
    const title = fields.title?.trim() ?? '';
    const description = fields.description?.trim() ?? '';
    if (section === 'clubs') return api.createPost(description, images, { club_id: club?.id, members_only: membersOnly || undefined });
    if (section === 'lost_found') return api.createPost(description, images, { category: 'lost_found', item_status: status === 'lost' ? 'lost' : 'found' });
    if (section === 'study') return api.publishListing({ kind: section, title, description, course_code: fields.course });
    if (section !== 'market') return;
    const price_kurus = priceInKurus(fields.price ?? '');
    if (!price_kurus) throw new Error('Geçerli bir fiyat gir.');
    return api.publishListing({ kind: section, title, description, price_kurus, item_condition: condition, image: images[0] });
  }
  return <View style={s.fields}>
    {section === 'clubs' && <Text style={type.bodyMuted}>{club?.name} adına</Text>}
    {section === 'lost_found' && <Segments labels={{ lost: 'Kaybettim', found: 'Buldum' }} value={status} disabled={busy} onChange={setStatus} />}
    {section !== 'study' && <>
      <PhotoPreviews value={images} disabled={busy} onChange={setImages} />
      {images.length < limit && <Pressable accessibilityRole="button" disabled={busy} style={({ pressed }) => [s.addPhoto, pressed && s.faded]}
        onPress={async () => { const found = await pickPhotos(images, limit); if (found) setImages(found); }}>
        <Ionicons name="camera-outline" size={26} color={colors.primary} /><Text style={s.link}>Fotoğraf ekle</Text>
      </Pressable>}
    </>}
    {section === 'study' && field('course', 'Ders kodu', 32)}
    {(section === 'market' || section === 'study') && field('title', section === 'market' ? 'Ne satıyorsun?' : 'Başlık', 140)}
    {section === 'market' && <>
      {field('price', 'Fiyat (₺)', 11, 'decimal-pad')}
      <Segments labels={{ Yeni: 'Yeni', 'Az kullanılmış': 'Az kullanılmış', Kullanılmış: 'Kullanılmış' }} value={condition} disabled={busy} onChange={setCondition} />
    </>}
    {field('description', section === 'study' ? 'Çalışma amacı ve uygun saatler' : section === 'clubs' ? 'Ne duyurmak istiyorsun?' : 'Açıklama', section === 'clubs' ? 2000 : 1000)}
    {section === 'market' && <Text style={type.small}>İlan 30 gün sonra kendiliğinden kapanır.</Text>}
    {section === 'lost_found' && status === 'found' && <Text style={type.small}>Ayırt edici bir özelliği paylaşma, sahibine sor.</Text>}
    {section === 'clubs' && club?.membership !== undefined && <View style={s.framed}><ClubAudience membersOnly={membersOnly} disabled={busy} onChange={setMembersOnly} /></View>}
    <Button label="Yayınla" loading={busy} onPress={() => run(submit)} />
  </View>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  faded: { opacity: 0.6 },
  pad: { padding: 16, gap: 10 },
  link: { ...type.label, color: colors.primary },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  create: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 14 },
  createIcon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingTop: 4 },
  barTitle: { ...type.title, fontSize: 24, lineHeight: 30 },
  tool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  searchLine: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, paddingHorizontal: 13, borderRadius: 14, backgroundColor: colors.background },
  searchInput: { ...type.body, flex: 1, minHeight: 44, padding: 0 },
  chosen: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 6 },
  day: { ...type.heading, fontSize: 17, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  split: { height: 1, backgroundColor: colors.hairline, marginVertical: 6, marginHorizontal: 14 },
  filterEnd: { paddingHorizontal: 8, paddingTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  top: { alignItems: 'flex-start' },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { ...type.label, fontSize: 16, lineHeight: 21, fontWeight: '700', letterSpacing: -0.2 },
  pill: { minHeight: 36, paddingHorizontal: 15, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  quiet: { backgroundColor: colors.hairline },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 16, rowGap: 18, paddingTop: 6 },
  product: { width: '48.5%' },
  productPhoto: { width: '100%', aspectRatio: 1, borderRadius: 18, marginBottom: 7 },
  noPhoto: { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 64, height: 64, borderRadius: 14 },
  safety: { ...type.small, paddingHorizontal: 16, paddingTop: 22 },
  form: { padding: 16, paddingTop: 6, paddingBottom: 32, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' },
  fields: { gap: 14 },
  words: { gap: 2 },
  photo: { width: '100%', aspectRatio: 1.1, borderRadius: 22 },
  dock: { padding: 16, borderTopWidth: 1, borderTopColor: colors.hairline, width: '100%', maxWidth: 680, alignSelf: 'center' },
  input: { ...type.body, backgroundColor: colors.background, paddingHorizontal: 16, paddingVertical: 13, borderRadius: 16, minHeight: 52 },
  long: { minHeight: 120, textAlignVertical: 'top' },
  addPhoto: { minHeight: 104, borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border, alignItems: 'center', justifyContent: 'center', gap: 5 },
  framed: { borderRadius: 20, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  segments: { flexDirection: 'row', padding: 4, borderRadius: 15, backgroundColor: colors.hairline },
  segment: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 11, paddingHorizontal: 4 },
  segmentOn: { backgroundColor: colors.surface },
});

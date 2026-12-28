import { Ionicons } from '@expo/vector-icons';
import React, { ReactElement, ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { Activity, api, Club, errorMessage, Listing, Person, User } from './api';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { byDay, eventCategories, EventFilter, eventLook, eventTimes, matchesFilter, ownEvents, priceInKurus, roleLabels } from './campusLife';
import { ClubAudience } from './ClubAudience';
import { CategoryPicker, ChoiceRow } from './CategoryControls';
import { ClubInvite } from './ClubApplication';
import { Button, EmptyState, ErrorMessage, IconName } from './components';
import { useReconnect } from './ConnectionBar';
import { EventCard, EventDetail } from './EventCard';
import { EventCreate, EventForm } from './EventCreate';
import { OfferHead, tones } from './OfferParts';
import { Photo, PhotoPreviews, pickPhotos } from './Photos';
import { ReportForm, Sheet } from './ProfileLists';
import { relativeTime } from './profileTools';
import { colors, type } from './theme';
import { publish, subscribe } from './timeline';

export { EventCard };

export const sections = { events: 'Etkinlikler', clubs: 'Kulüpler', market: 'İkinci el', study: 'Ders arkadaşı', lost_found: 'Kayıp eşya' };
export type Section = keyof typeof sections;
/** Everything but the events, which also have a page of their own. */
export type Shortcut = Exclude<Section, 'events'>;
/** `action` and `note` stand in the menu of the plus button in the tab bar. */
export const shortcuts: { id: Shortcut; icon: IconName; back: string; ink: string; action: string; note: string }[] = [
  { id: 'market', ...tones.market, action: 'İkinci el ilanı', note: 'Kullanmadığın eşyayı sat' },
  { id: 'study', ...tones.study, action: 'Ders arkadaşı ara', note: 'Birlikte çalışacak birini bul' },
  { id: 'lost_found', ...tones.lost_found, action: 'Kayıp eşya', note: 'Kaybettiğini veya bulduğunu paylaş' },
  { id: 'clubs', icon: 'people', back: '#F1E8FF', ink: '#6D28D9', action: 'Kulüp aç', note: 'Kulübün için bir hesap aç' },
];
/** Lost items are posts, so the categories of the feed already have them. */
export type FeedSectionId = Exclude<Section, 'lost_found'>;
export const feedSections: { id: FeedSectionId; label: string; icon: IconName }[] = (['events', 'market', 'study', 'clubs'] as const).map(id =>
  ({ id, label: sections[id], icon: shortcuts.find(item => item.id === id)?.icon ?? 'calendar' }));
const empty: Record<FeedSectionId, [IconName, string, string]> = {
  events: ['calendar-clear-outline', 'Yaklaşan etkinlik yok', 'Alttaki + ile ilk etkinliği sen oluşturabilirsin.'],
  clubs: ['people-outline', 'Henüz kulüp yok', 'Kulübünü açmak için alttaki + düğmesinden Kulüp aç’ı seç.'],
  market: ['bag-handle-outline', 'Henüz ilan yok', 'Kullanmadığın bir şeyi alttaki + ile satışa koy.'],
  study: ['book-outline', 'Henüz ilan yok', 'Aynı derse çalışan birini alttaki + ile ara.'],
};
const noFilter: EventFilter = { time: 'all' };

type OpenClub = (club: { id: string; name: string }) => void;
type Run = (action: () => Promise<unknown>) => void;
type Load = { events: Activity[]; clubs: Club[]; items: Listing[] };

/** Loads one section of the campus and renews it after every change, also after one that was made somewhere else. */
function useCampus(section: FeedSectionId, onError: (err: unknown) => void, revision = 0, mine = false) {
  const [data, setData] = useState<Load & { section: Section }>();
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [refresh, reload] = useState(0);
  // The rows of another section are never shown under this title.
  const shown = data?.section === section ? data : undefined;
  const again = () => reload(old => old + 1);

  useEffect(() => {
    let active = true;
    setFailure(null);
    async function load(): Promise<Load> {
      if (section === 'events' || section === 'clubs') {
        const life = await api.campusLife(mine);
        return { events: life.activities, clubs: life.clubs ?? [], items: [] };
      }
      return { events: [], clubs: [], items: (await api.board(section)).items };
    }
    load().then(next => { if (active) setData({ ...next, section }); })
      .catch(err => { if (active) { setFailure(errorMessage(err, 'Liste yüklenemedi.')); onError(err); } })
      .finally(() => { if (active) setRefreshing(false); });
    return () => { active = false; };
  }, [section, revision, refresh]);
  useEffect(() => subscribe(event => { if (event.type === 'new') again(); }), []);
  useReconnect(() => { if (failure) again(); });

  /** The feed and the page of the events show the same things. */
  const changed = () => publish({ type: 'new' });
  async function work(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      changed();
    } catch (err) {
      Alert.alert('İşlem tamamlanamadı', errorMessage(err, 'Tekrar dene.'));
      onError(err);
    } finally { setBusy(false); }
  }
  const run: Run = action => void work(action);
  return { shown, busy, run, changed, failed: !!failure,
    refreshControl: <RefreshControl refreshing={refreshing} tintColor={colors.primary} onRefresh={() => { setRefreshing(true); again(); }} />,
    problem: failure && <View style={s.pad}><ErrorMessage message={failure} /><Button label="Yenile" variant="secondary" onPress={again} /></View>,
    waiting: !shown && !failure && <ActivityIndicator color={colors.primary} style={s.pad} /> };
}

const finder = (query: string) => (...texts: (string | null | undefined)[]) =>
  texts.join(' ').toLocaleLowerCase('tr-TR').includes(query.trim().toLocaleLowerCase('tr-TR'));

function Nothing({ section, query }: { section: FeedSectionId; query: string }) {
  const [icon, title, description] = empty[section];
  return <EmptyState icon={query ? 'search-outline' : icon} title={query ? 'Sonuç yok' : title} description={query ? 'Farklı bir kelime dene.' : description} />;
}

type EventsProps = { user: User; bottomSpace: number; openClub: OpenClub; onProfile: (id: string) => void; onError: (err: unknown) => void };
/** The event and the comment that a notification leads to. */
export type EventTalk = { id: string; comment?: string };

/** The events of the whole campus, and beside them one's own. */
export function EventsPage(props: EventsProps & { revision: number; talk?: EventTalk; endTalk: () => void }) {
  const [mine, setMine] = useState(false);
  useEffect(() => { if (props.talk) setMine(false); }, [props.talk]);
  return <>
    <View accessibilityRole="tablist" style={s.tabs}>{['Genel', 'Etkinliklerim'].map((label, i) => {
      const active = mine === Boolean(i);
      return <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }} style={s.tab} onPress={() => setMine(Boolean(i))}>
        <Text style={[s.tabLabel, active && s.tabActive]}>{label}</Text>
        {active && <View style={s.underline} />}
      </Pressable>;
    })}</View>
    {/* The filter and the place in the list are kept while the own events are open. */}
    <View style={mine ? s.away : s.flex}><AllEvents {...props} /></View>
    {mine && <MyEvents {...props} />}
  </>;
}

/** Every event of the campus under its day, with its own filter. New ones are made with the plus button in the tab bar. */
function AllEvents({ user, revision, talk, endTalk, onError, openClub, onProfile, bottomSpace }: React.ComponentProps<typeof EventsPage>) {
  const { shown, busy, run, changed, failed, refreshControl, problem, waiting } = useCampus('events', onError, revision);
  const [filter, setFilter] = useState(noFilter);
  const [filtering, setFiltering] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, search] = useState('');
  const matches = finder(query);
  const all = shown?.events ?? [];
  const asked = talk && all.find(event => event.id === talk.id);
  const rows = all.filter(event => matchesFilter(event, filter) && matches(event.title, event.category, event.description, event.location, event.organizer));
  const chosen = [filter.time !== 'all' && eventTimes[filter.time], filter.category].filter(Boolean).join(' · ');
  return <>
    {asked && <EventDetail key={asked.id + ':' + talk.comment} user={user} event={asked} focus={talk.comment} busy={busy} changed={changed} close={endTalk}
      onProfile={id => { endTalk(); onProfile(id); }} toggle={join => run(() => api.participate(asked.id, join))} />}
    {filtering && <FilterSheet value={filter} categories={[...new Set([...Object.values(eventCategories), ...all.map(event => event.category)])]} onChange={setFilter}
      close={() => setFiltering(false)} />}
    <SectionList style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace }} sections={byDay(rows)} keyExtractor={event => event.id} stickySectionHeadersEnabled={false}
      refreshControl={refreshControl} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      ListHeaderComponent={<>
        <View style={s.bar}>
          <Text style={[type.small, s.flex]} numberOfLines={1}>{user.university_name}</Text>
          <Tool icon="search-outline" label="Etkinliklerde ara" on={searching} onPress={() => { if (searching) search(''); setSearching(!searching); }} />
          <Tool icon="options-outline" label="Etkinlikleri filtrele" on={!!chosen} onPress={() => setFiltering(true)} />
        </View>
        {searching && <View style={s.searchLine}><Search value={query} onChange={search} label="Etkinlik, yer veya düzenleyen ara" focus /></View>}
        {!!chosen && <View style={s.chosen}>
          <Text style={[type.label, s.flex]} numberOfLines={1}>{chosen}</Text>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setFilter(noFilter)}><Text style={s.link}>Temizle</Text></Pressable>
        </View>}
        {problem}
      </>}
      renderSectionHeader={({ section: day }) => <Text style={s.day} accessibilityRole="header">{day.title}</Text>}
      renderItem={({ item }) => <EventCard user={user} event={item} featured={item === rows[0]} busy={busy} openClub={openClub} onProfile={onProfile} changed={changed} toggle={join => run(() => api.participate(item.id, join))} />}
      ListEmptyComponent={waiting || (failed ? undefined : all.length && !query ? <EmptyState icon="options-outline" title="Bu filtreye uyan etkinlik yok" description="Başka bir gün veya kategori dene.">
        <Button label="Tümünü göster" variant="secondary" onPress={() => setFilter(noFilter)} /></EmptyState> : shown && <Nothing section="events" query={query} />) || undefined} />
  </>;
}

/** The coming events the student takes part in or manages. */
function MyEvents({ user, revision, onError, openClub, onProfile, bottomSpace }: EventsProps & { revision: number }) {
  const { shown, busy, run, changed, failed, refreshControl, problem, waiting } = useCampus('events', onError, revision, true);
  return <SectionList style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace }} sections={ownEvents(shown?.events ?? [])} keyExtractor={event => event.id}
    stickySectionHeadersEnabled={false} refreshControl={refreshControl} ListHeaderComponent={<>{problem}</>}
    renderSectionHeader={({ section: part }) => <Text style={s.day} accessibilityRole="header">{part.title}</Text>}
    renderItem={({ item }) => <EventCard user={user} featured event={item} busy={busy} openClub={openClub} onProfile={onProfile} changed={changed} toggle={join => run(() => api.participate(item.id, join))} />}
    ListEmptyComponent={waiting || (!failed && <EmptyState icon="calendar-clear-outline" title="Yaklaşan etkinliğin yok" description="Katıldığın ve düzenlediğin etkinlikler burada görünür." />) || undefined} />;
}

/** One section of the campus inside the feed, whose filter opens it. `header` is the top of the feed. */
export function FeedSection({ user, section, header, onError, message, openClub, onProfile, bottomSpace }: {
  user: User; section: FeedSectionId; header: ReactNode; bottomSpace: number; onError: (err: unknown) => void;
  openClub: OpenClub; onProfile: (id: string) => void; /** Missing for clubs, which do not write to students. */ message?: (person: Person) => void;
}) {
  const { shown, busy, run, changed, failed, refreshControl, problem, waiting } = useCampus(section, onError);
  const [query, search] = useState('');
  const [detail, setDetail] = useState<string>();
  const matches = finder(query);
  const clubs = shown?.clubs ?? [];
  const events = (shown?.events ?? []).filter(event => matches(event.title, event.category, event.description, event.location, event.organizer));
  const items = (shown?.items ?? []).filter(item => matches(item.title, item.description, item.course_code, item.display_name));
  const opened = shown?.items.find(item => item.id === detail);
  let content: ReactElement | ReactElement[] | false | undefined;
  if (section === 'events') {
    content = events.map(event => <View key={event.id} style={s.event}>
      <EventCard user={user} featured event={event} busy={busy} openClub={openClub} onProfile={onProfile} changed={changed} toggle={join => run(() => api.participate(event.id, join))} />
    </View>);
  } else if (section === 'clubs') {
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
  } else {
    content = items.map(item => <ListingRow key={item.id} item={item} onPress={() => setDetail(item.id)} />);
  }
  return <>
    {opened && <ListingDetail item={opened} mine={opened.author_id === user.id} busy={busy} close={() => setDetail(undefined)}
      finish={() => run(() => api.closeListing(opened.id))}
      message={message && (() => { setDetail(undefined); writeTo(opened, message); })} />}
    <ScrollView style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace }} refreshControl={refreshControl} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      {header}
      <View style={s.searchLine}><Search value={query} onChange={search} label={sections[section] + ' içinde ara'} /></View>
      {problem}{waiting}
      {content && (!Array.isArray(content) || content.length > 0) ? content : !failed && shown && <Nothing section={section} query={query} />}
      {section === 'market' && shown && <Text style={s.safety}>Kampüste kalabalık bir yerde buluş, ön ödeme yapma. Silah, ilaç, tütün, alkol ve sahte ürün ilanları yasaktır.</Text>}
    </ScrollView>
  </>;
}

// iOS may not open the chat while the page of the offer is still closing.
const writeTo = (item: Listing, message: (person: Person) => void) => setTimeout(() => message({ id: item.author_id, display_name: item.display_name,
  username: item.username, avatar_key: item.avatar_key }), 400);

function ListingRow({ item, onPress }: { item: Listing; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.feedRow, s.row, s.top, pressed && s.faded]}>
    <Photo name={item.display_name} imageKey={item.avatar_key} size={40} />
    <View style={[s.flex, s.offer]}>
      <View style={s.offerer}>
        <Text style={[s.byline, s.shrink]} numberOfLines={1}>{item.display_name}</Text>
        {!!item.created_at && <Text style={type.small}>{relativeTime(item.created_at)}</Text>}
      </View>
      <OfferHead item={item} lines={2} />
      <Text style={type.body} numberOfLines={3}>{item.description}</Text>
      {/* Below the words, as in a post. A tap on it opens the offer too. */}
      {!!item.image_key && <View pointerEvents="none"><Photo imageKey={item.image_key} label="İlan fotoğrafı" style={s.listingPhoto} /></View>}
    </View>
  </Pressable>;
}

/** An offer between the posts of the feed. `closed` takes it out of there. */
export function FeedListing({ item, me, closed, message, onError }: {
  item: Listing; me: string; closed: () => void; /** Missing for clubs, which do not write to students. */ message?: (person: Person) => void; onError: (err: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function finish() {
    if (busy) return;
    setBusy(true);
    try {
      await api.closeListing(item.id);
      setOpen(false);
      closed();
    } catch (err) {
      setBusy(false);
      Alert.alert('İşlem tamamlanamadı', errorMessage(err, 'Tekrar dene.'));
      onError(err);
    }
  }
  return <>
    {open && <ListingDetail item={item} mine={item.author_id === me} busy={busy} close={() => setOpen(false)} finish={() => void finish()}
      message={message && (() => { setOpen(false); writeTo(item, message); })} />}
    <ListingRow item={item} onPress={() => setOpen(true)} />
  </>;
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
export function CreateMenu({ onPost, onSection, close }: { onPost: () => void; onSection: (section: Section) => void; close: () => void }) {
  const row = (icon: IconName, back: string, ink: string, label: string, note: string, onPress: () => void) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint={note} onPress={onPress} style={({ pressed }) => [s.create, pressed && s.faded]}>
    <View style={[s.createIcon, { backgroundColor: back }]}><Ionicons name={icon} size={22} color={ink} /></View>
    <View style={s.flex}><Text style={s.name}>{label}</Text><Text style={type.small}>{note}</Text></View>
  </Pressable>;
  return <MenuModal close={close}><MenuPanel title="Ne paylaşmak istiyorsun?" close={close}>
    {row('create', colors.hairline, colors.navy, 'Gönderi', 'Kampüsünle paylaş', onPost)}
    {row('calendar', '#E3EEFF', '#1D4FA8', 'Etkinlik oluştur', 'Kampüsünü bir araya getir', () => onSection('events'))}
    {shortcuts.map(item => row(item.icon, item.back, item.ink, item.action, item.note, () => onSection(item.id)))}
  </MenuPanel></MenuModal>;
}

/** The form that the menu leads to. It lies over the page where the button was pressed. */
export function CreateSheet({ section, close, done, onError }: { section: Section; close: () => void; done: () => void; onError: (err: unknown) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Someone who helps a club can also publish the event in its name.
  const [clubs, setClubs] = useState<Club[]>([]);
  useEffect(() => {
    if (section !== 'events') return;
    let active = true;
    api.campusLife().then(life => { if (active) setClubs((life.clubs ?? []).filter(club => club.mine)); }, () => { /* The event can still be one's own. */ });
    return () => { active = false; };
  }, [section]);
  async function publishIt(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      publish({ type: 'new' });
      done();
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : 'İşlem tamamlanamadı.');
      onError(err);
    }
  }
  if (section === 'clubs') return <ClubInvite close={close} />;
  if (section === 'events') return <EventCreate clubs={clubs} busy={busy} error={error} run={action => void publishIt(action)} close={close} />;
  return <Sheet title={shortcuts.find(item => item.id === section)!.action} close={() => { if (!busy) close(); }}>
    <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
      <Publish section={section} clubs={[]} busy={busy} run={action => void publishIt(action)} /><ErrorMessage message={error} />
    </ScrollView>
  </Sheet>;
}

/** Narrows the list of events by its own categories and by time. */
function FilterSheet({ value, categories, onChange, close }: {
  value: EventFilter; categories: string[]; onChange: (value: EventFilter) => void; close: () => void;
}) {
  const icons: Record<keyof typeof eventTimes, IconName> = { all: 'infinite-outline', today: 'today-outline', week: 'calendar-outline', weekend: 'sunny-outline' };
  return <MenuModal close={close}><MenuPanel title="Filtrele" close={close}>
    <CategoryPicker chosen={value.category} rows={categories.map(category => ({ key: category, icon: eventLook(category).icon, label: category, selected: value.category === category,
        onPress: () => onChange({ ...value, category: value.category === category ? undefined : category }) }))} />
    <View style={s.split} />
    {(Object.keys(eventTimes) as (keyof typeof eventTimes)[]).map(time => <ChoiceRow key={time} icon={icons[time]} label={eventTimes[time]} selected={value.time === time} onPress={() => onChange({ ...value, time })} />)}
    <View style={s.filterEnd}><Button label="Sonuçları göster" onPress={close} /></View>
  </MenuPanel></MenuModal>;
}

function ListingDetail({ item, mine, busy, close, finish, message }: {
  item: Listing; mine: boolean; busy: boolean; close: () => void; finish: () => void; message?: () => void;
}) {
  const section = item.price_kurus ? 'market' : 'study';
  const done = section === 'market' ? 'Satıldı' : 'İlanı kapat';
  const [reporting, setReporting] = useState(false);
  return <Sheet title={sections[section]} close={close}>
    {reporting && <Sheet title="İlanı şikâyet et" close={() => setReporting(false)}><ReportForm kind="listing" id={item.id} close={() => setReporting(false)} /></Sheet>}
    <ScrollView contentContainerStyle={s.form}>
      <OfferHead item={item} />
      <Text style={type.body}>{item.description}</Text>
      {!!item.image_key && <Photo imageKey={item.image_key} label="İlan fotoğrafı" style={s.photo} />}
      <View style={s.rowMain}><Photo name={item.display_name} imageKey={item.avatar_key} size={44} /><View style={s.flex}>
        <Text style={type.label}>{item.display_name}</Text>{!!item.username && <Text style={type.small}>@{item.username}</Text>}
      </View></View>
      {!mine && <Button variant="ghost" icon="flag-outline" label="İlanı şikâyet et" onPress={() => setReporting(true)} />}
    </ScrollView>
    {(mine || message) && <View style={s.dock}>{mine ? <Button variant="secondary" label={done} loading={busy} onPress={() => Alert.alert(done + '?', 'Bu paylaşım listeden kalkacak.', [
      { text: 'Vazgeç', style: 'cancel' }, { text: 'Onayla', onPress: finish },
    ])} /> : message && <Button label="Mesaj gönder" icon="chatbubble-outline" onPress={message} />}</View>}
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
  event: { paddingTop: 8 },
  away: { display: 'none' },
  tabs: { flexDirection: 'row', paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  tabLabel: { paddingVertical: 13, color: colors.muted, fontSize: 15, fontWeight: '600' },
  tabActive: { color: colors.ink, fontWeight: '700' },
  underline: { position: 'absolute', bottom: 0, width: 44, height: 3, borderRadius: 2, backgroundColor: colors.primary },
  feedRow: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { ...type.label, fontSize: 16, lineHeight: 21, fontWeight: '700', letterSpacing: -0.2 },
  pill: { minHeight: 36, paddingHorizontal: 15, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  quiet: { backgroundColor: colors.hairline },
  offer: { gap: 8 },
  offerer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  byline: { ...type.label, fontSize: 15, lineHeight: 20, fontWeight: '700', letterSpacing: -0.2 },
  shrink: { flexShrink: 1 },
  listingPhoto: { width: '100%', aspectRatio: 1.35, borderRadius: 18 },
  safety: { ...type.small, paddingHorizontal: 16, paddingTop: 22 },
  form: { padding: 16, paddingTop: 6, paddingBottom: 32, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' },
  fields: { gap: 14 },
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

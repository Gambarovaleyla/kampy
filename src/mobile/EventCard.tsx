import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Activity, api, errorMessage, Person, PlacePage, User } from './api';
import { dayTitle, eventLook, hasBegun, participationAction } from './campusLife';
import { kindOf } from './campusPlaces';
import { Button, IconName } from './components';
import { EventCreate } from './EventCreate';
import { clock, Poster } from './EventPoster';
import { Photo } from './Photos';
import { MapPreview, needsPicture } from './MapPreview';
import { openMap } from './openMap';
import { People, Replies, ReportForm, Sheet } from './ProfileLists';
import { SendSheet } from './SendSheet';
import { colors, type } from './theme';
import { participate, withPendingSeat } from './postStore';
import { applyActivities, publish, subscribe, tracked } from './timeline';

type Props = {
  user: User; event: Activity; toggle: (join: boolean) => void; /** Loads the events again after the organizer changed this one. */ changed: () => void; openClub?: (club: { id: string; name: string }) => void;
  /** Opens the profile of someone who comes. */
  onProfile: (id: string) => void;
  /** The large card, for the next event of the campus. */
  featured?: boolean;
};

export function EventCard({ user, event, toggle, changed, openClub, onProfile, featured = false }: Props) {
  const [open, setOpen] = useState(false);
  const look = eventLook(event.category);
  const time = new Date(event.starts_at);
  const detail = open && <EventDetail user={user} event={event} toggle={toggle} changed={changed} close={() => setOpen(false)}
    onProfile={id => { setOpen(false); onProfile(id); }} />;
  const label = `${event.title}, ${dayTitle(time)} ${clock(time)}, ayrıntıları aç`;
  const club = event.club_id;
  const organizer = club && openClub ? <Text style={s.link} accessibilityRole="link" onPress={() => openClub({ id: club, name: event.organizer })}>{event.organizer}</Text> : event.organizer;

  if (featured) return <View style={s.card}>
    {detail}
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)} style={({ pressed }) => pressed && s.pressed}>
      <Poster category={event.category} style={s.hero}>
        <View style={s.tags}><View style={s.tag}><Text style={s.tagText}>{event.category}</Text></View><Members event={event} /></View>
        <View>
          <Text style={s.when}>{dayTitle(time)} · {clock(time)}</Text>
          <Text style={s.heroTitle} numberOfLines={2}>{event.title}</Text>
        </View>
      </Poster>
    </Pressable>
    <View style={s.foot}>
      <View style={s.flex}>
        <Text style={type.label} numberOfLines={1}>{event.location}</Text>
        <Text style={type.small} numberOfLines={1}>{organizer} · {seats(event)}</Text>
      </View>
      <Join event={event} toggle={toggle} />
    </View>
  </View>;

  return <View style={s.row}>
    {detail}
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setOpen(true)}>
      <Poster small category={event.category} style={s.tile}>
        <Ionicons name={look.icon} size={22} color={colors.onPrimary} />
        <Text style={s.tileTime} maxFontSizeMultiplier={1.2}>{clock(time)}</Text>
      </Poster>
    </Pressable>
    <Pressable style={s.flex} onPress={() => setOpen(true)} accessible={false}>
      <Text style={s.title} numberOfLines={2}>{event.members_only && <Ionicons name="lock-closed" size={14} color={colors.muted} accessibilityLabel="Üyelere özel" />}{event.members_only && ' '}{event.title}</Text>
      <Text style={type.small} numberOfLines={1}>{event.location}</Text>
      <Text style={type.small} numberOfLines={1}>{organizer} · {seats(event)}</Text>
    </Pressable>
    <Join event={event} toggle={toggle} />
  </View>;
}

function Members({ event }: { event: Activity }) {
  return event.members_only ? <View style={[s.tag, s.members]}><Ionicons name="lock-closed" size={12} color={colors.onPrimary} /><Text style={s.tagText}>Üyelere özel</Text></View> : null;
}

function seats(event: Activity) {
  const { participant_count, capacity } = event;
  if (hasBegun(event)) return 'Başladı';
  if (capacity === null) return participant_count + ' kişi';
  return participant_count >= capacity ? 'Dolu' : participant_count + '/' + capacity + ' kişi';
}

/** The short button in lists. Leaving is asked for on the event's own page, where it cannot be hit by accident. */
function Join({ event, toggle }: Pick<Props, 'event' | 'toggle'>) {
  if (event.participation === 'joined' || event.participation === 'waitlisted') {
    const joined = event.participation === 'joined';
    return <View style={s.state} accessibilityLabel={joined ? 'Katılıyorsun' : 'Bekleme listesindesin'}>
      <Ionicons name={joined ? 'checkmark-circle' : 'time'} size={16} color={joined ? colors.success : colors.warning} />
      <Text style={[type.small, s.strong, { color: joined ? colors.success : colors.warning }]}>{joined ? 'Gidiyorsun' : 'Sırada'}</Text>
    </View>;
  }
  if (event.join_mode === 'closed' && event.can_edit) return <Text style={type.small}>Düzenliyorsun</Text>;
  if (event.join_mode !== 'open' || hasBegun(event)) return null;
  const full = event.capacity !== null && event.participant_count >= event.capacity;
  return <Pressable accessibilityRole="button" accessibilityLabel={participationAction(event).label + ': ' + event.title} hitSlop={6}
    onPress={() => toggle(true)} style={({ pressed }) => [s.join, full && s.queue, pressed && s.pressed]}>
    <Text style={[type.label, { color: full ? colors.primary : colors.onPrimary }]}>{full ? 'Sıraya gir' : 'Katıl'}</Text>
  </Pressable>;
}

/** `focus` opens the comments right away, with the one a notification is about on top. */
export function EventDetail({ user, event, toggle, changed, onProfile, focus, close }: Props & { focus?: string; close: () => void }) {
  const [editing, setEditing] = useState(false);
  const [coming, setComing] = useState(false);
  const [sending, setSending] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [talking, setTalking] = useState(!!focus && event.comment_count !== undefined);
  // The list with the number of comments is loaded again once, when the comments close.
  const written = useRef(false);
  function endTalk() {
    setTalking(false);
    if (written.current) changed();
    written.current = false;
  }
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(action: () => Promise<unknown>) {
    if (working) return;
    setWorking(true);
    setError(null);
    try {
      await action();
      setEditing(false);
      changed();
    } catch (e) { setError(errorMessage(e, 'Etkinlik kaydedilemedi.')); }
    finally { setWorking(false); }
  }
  async function cancel() {
    setWorking(true);
    try {
      await api.cancelActivity(event.id);
      close();
      changed();
    } catch (e) {
      setWorking(false);
      Alert.alert('Etkinlik iptal edilemedi', errorMessage(e, 'Tekrar dene.'));
    }
  }
  function askCancel() {
    Alert.alert('Etkinliği iptal et?', 'Etkinlik listeden kalkar, katılanlara ve bekleyenlere haber verilir. Bu geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' }, { text: 'İptal et', style: 'destructive', onPress: () => void cancel() },
    ]);
  }
  const time = new Date(event.starts_at);
  const action = participationAction(event);
  const begun = hasBegun(event);
  const known = event.following_count;
  const part = event.capacity ? Math.min(1, event.participant_count / event.capacity) : 0;
  return <Sheet title="Etkinlik" close={close}>
    {editing && <EventCreate event={event} clubs={[]} busy={working} error={error} run={action => void save(action)} close={() => setEditing(false)} />}
    {coming && <Sheet title="Kimler gidiyor" close={() => setComing(false)}>
      <People event={event.id} empty="Henüz katılan yok." onProfile={onProfile} />
    </Sheet>}
    {sending && <Modal visible animationType="slide" onRequestClose={() => setSending(false)}>
      <SendSheet shared={{ activity_id: event.id }} me={user} close={() => setSending(false)} />
    </Modal>}
    {reporting && <Sheet title="Etkinliği şikâyet et" close={() => setReporting(false)}><ReportForm kind="activity" id={event.id} close={() => setReporting(false)} /></Sheet>}
    {talking && <Sheet title="Yorumlar" close={endTalk}>
      <Replies me={user} event={event} target={{ activity_id: event.id }} focus={focus} onProfile={id => { if (written.current) changed(); onProfile(id); }}
        onCountChange={() => { written.current = true; }} />
    </Sheet>}
    <ScrollView contentContainerStyle={s.page}>
      <Poster category={event.category} style={s.cover}>
        <View style={s.tags}><View style={s.tag}><Text style={s.tagText}>{event.category}</Text></View><Members event={event} /></View>
        <Text style={s.coverTitle}>{event.title}</Text>
      </Poster>
      <View>
        <Fact icon="calendar-outline" title={dayTitle(time)} note={'Saat ' + clock(time) + (begun ? ' · Başladı' : '')} />
        <Fact icon="location-outline" title={event.location ?? 'Yer belirtilmedi'} />
        <Fact icon="person-circle-outline" title={event.organizer} note="Düzenleyen" />
        <Fact icon="people-outline" title={event.participant_count + ' kişi katılıyor'} note={[!!known && 'Takip ettiğin ' + known + ' kişi gidiyor', event.capacity ? 'Kontenjan ' + event.capacity : 'Kontenjan sınırı yok'].filter(Boolean).join(' · ')} />
        {event.comment_count !== undefined && <Fact icon="chatbubble-outline" title={event.comment_count ? event.comment_count + ' yorum' : 'Yorumlar'} note="Soru sor veya yorum yaz" onPress={() => setTalking(true)} />}
        {event.can_send && <Fact icon="paper-plane-outline" title="Mesajla gönder" note="Kampüsünden birine gönder" onPress={() => setSending(true)} />}
        {!event.can_edit && <Fact icon="flag-outline" title="Etkinliği şikâyet et" onPress={() => setReporting(true)} />}
      </View>
      {known !== undefined && <Coming event={event} me={user} onProfile={onProfile} all={() => setComing(true)} />}
      {!!event.place_id && <EventMap key={event.place_id} id={event.place_id} />}
      {!!event.capacity && <View style={s.track}><View style={[s.fill, { width: `${part * 100}%`, backgroundColor: eventLook(event.category).from }]} /></View>}
      {!!event.description && <Text style={type.body}>{event.description}</Text>}
      {event.can_edit && <View style={s.manage}>
        <Button variant="secondary" label="Düzenle" disabled={working} onPress={() => { setError(null); setEditing(true); }} />
        <Pressable accessibilityRole="button" disabled={working} onPress={askCancel} style={({ pressed }) => [s.cancel, (pressed || working) && s.pressed]}>
          <Text style={[type.label, { color: colors.danger }]}>Etkinliği iptal et</Text>
        </Pressable>
      </View>}
    </ScrollView>
    {event.join_mode === 'open' && !(begun && action.join) && <View style={s.dock}>
      {event.participation === 'joined' && !begun && <Text style={[type.small, s.reminder]}>Bir gün ve bir saat önce hatırlatırız.</Text>}
      {action.join && known !== undefined && <Text style={[type.small, s.reminder]}>Katılırsan adın katılanlar listesinde görünür.</Text>}
      <Button variant={action.join ? 'primary' : 'secondary'} label={action.label} onPress={() => toggle(action.join)} />
    </View>}
  </Sheet>;
}

/** Opens an event that is not in a list here, such as one in a message. Nothing is shown until it is loaded. */
export function EventById({ id, user, close, onProfile, onError }: { id: string; user: User; close: () => void; onProfile: (id: string) => void; onError: (err: unknown) => void }) {
  const [event, setEvent] = useState<Activity>();
  const active = useRef(true);
  async function load() {
    try {
      const found = await tracked(async () => { const next = await api.activity(id); return next && withPendingSeat(next); },
        (value, change) => value && applyActivities([value], change)[0]);
      if (!active.current) return;
      setEvent(found);
      if (!found) {
        close();
        Alert.alert('Bu etkinlik artık görüntülenemiyor');
      }
    } catch (e) {
      if (!active.current) return;
      // What is on screen stays there when only the renewal failed.
      if (!event) {
        close();
        Alert.alert('Etkinlik açılamadı', errorMessage(e, 'Tekrar dene.'));
      }
      onError(e);
    }
  }
  useEffect(() => {
    active.current = true;
    void load();
    return () => { active.current = false; };
  }, [id]);
  const changed = () => { publish({ type: 'new' }); void load(); };
  useEffect(() => subscribe(change => setEvent(old => old && applyActivities([old], change)[0])), []);
  return event ? <EventDetail user={user} event={event} toggle={join => participate(id, join, onError)} changed={changed} close={close} onProfile={onProfile} /> : null;
}

const FIRST_PEOPLE = 5;

/** The first people who come, those the reader follows on top. The rest are one tap away. */
function Coming({ event, me, onProfile, all }: { event: Activity; me: User; onProfile: (id: string) => void; all: () => void }) {
  const [loaded, setPeople] = useState<Person[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const count = event.participant_count;
  useEffect(() => {
    let active = true;
    setFailed(false);
    if (!count) setPeople([]);
    else api.participants(event.id).then(page => { if (active) setPeople(page.people); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [event.id, count, event.participation, retry]);
  // The own name follows the button at once, whatever the server knew when the list was loaded.
  const joined = event.participation === 'joined';
  const people = loaded && (!joined ? loaded.filter(person => person.id !== me.id) : loaded.some(person => person.id === me.id) ? loaded : [me, ...loaded]);
  return <View style={s.coming}>
    <View style={s.comingHead}>
      <Text style={[type.heading, s.flex]} accessibilityRole="header">Katılanlar{count ? ` (${count})` : ''}</Text>
      {count > FIRST_PEOPLE && <Pressable accessibilityRole="button" accessibilityLabel="Bütün katılanları gör" hitSlop={10} onPress={all}><Text style={[type.label, s.link]}>Tümünü gör</Text></Pressable>}
    </View>
    {!count ? <Text style={type.bodyMuted}>Henüz katılan yok.</Text>
      : people ? people.slice(0, FIRST_PEOPLE).map(person => <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={person.display_name + ' profili'}
        onPress={() => onProfile(person.id)} style={({ pressed }) => [s.comer, pressed && s.pressed]}>
        <Photo name={person.display_name} imageKey={person.avatar_key} size={40} />
        <View style={s.flex}>
          <Text style={type.label} numberOfLines={1}>{person.display_name}</Text>
          {!!person.username && <Text style={type.small} numberOfLines={1}>@{person.username}</Text>}
        </View>
      </Pressable>)
      : failed ? <Pressable accessibilityRole="button" onPress={() => setRetry(value => value + 1)}><Text style={type.bodyMuted}>Liste yüklenemedi. <Text style={s.link}>Tekrar dene</Text></Text></Pressable>
      : <ActivityIndicator color={colors.primary} />}
  </View>;
}

/** Where the event is, on the map. Nothing is shown while the place is unknown; its name stands above. */
function EventMap({ id }: { id: string }) {
  const [place, setPlace] = useState<PlacePage>();
  useEffect(() => {
    let active = true;
    api.place(id, needsPicture()).then(next => { if (active) setPlace(next); }, () => { /* The name is enough to find it. */ });
    return () => { active = false; };
  }, [id]);
  if (!place || place.latitude === null || place.longitude === null) return null;
  return <Pressable accessibilityRole="button" accessibilityLabel={place.name + ', haritada aç'} onPress={() => void openMap(place, '')} style={({ pressed }) => pressed && s.pressed}>
    <MapPreview latitude={place.latitude} longitude={place.longitude} map_id={place.map_id} map_image={place.map_image} height={150}>
      <Ionicons name={kindOf(place.kind)[1]} size={24} color={colors.navy} />
    </MapPreview>
  </Pressable>;
}

function Fact({ icon, title, note, onPress }: { icon: IconName; title: string; note?: string; onPress?: () => void }) {
  return <Pressable disabled={!onPress} accessible={!!onPress} accessibilityRole={onPress && 'button'} onPress={onPress} style={({ pressed }) => [s.fact, pressed && s.pressed]}>
    <Ionicons name={icon} size={22} color={colors.slate} />
    <View style={s.flex}>
      <Text style={type.label}>{title}</Text>
      {!!note && <Text style={type.small}>{note}</Text>}
    </View>
    {onPress && <Ionicons name="chevron-forward" size={18} color={colors.subtle} />}
  </Pressable>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  strong: { fontWeight: '700' },
  link: { color: colors.primary },
  card: { marginHorizontal: 16, marginBottom: 8, borderRadius: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  hero: { minHeight: 196, padding: 16, justifyContent: 'space-between', gap: 40 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14, backgroundColor: '#FFFFFF2E' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  members: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tagText: { ...type.small, fontWeight: '700', color: colors.onPrimary },
  when: { ...type.label, color: colors.onPrimary },
  heroTitle: { ...type.title, fontSize: 27, lineHeight: 32, color: colors.onPrimary, marginTop: 2 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  tile: { width: 66, minHeight: 72, borderRadius: 18, alignItems: 'center', justifyContent: 'center', gap: 5 },
  tileTime: { ...type.small, fontWeight: '800', color: colors.onPrimary },
  title: { ...type.label, fontSize: 16, lineHeight: 21, fontWeight: '700', letterSpacing: -0.2 },
  join: { minHeight: 36, paddingHorizontal: 17, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  queue: { backgroundColor: colors.tint, paddingHorizontal: 13 },
  state: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  page: { padding: 16, paddingTop: 6, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' },
  cover: { minHeight: 236, borderRadius: 26, padding: 20, justifyContent: 'space-between', gap: 60 },
  coverTitle: { ...type.hero, fontSize: 32, lineHeight: 37, color: colors.onPrimary },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, paddingHorizontal: 4 },
  coming: { gap: 8 },
  comingHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  comer: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.hairline, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  manage: { gap: 4 },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  dock: { padding: 16, gap: 8, borderTopWidth: 1, borderTopColor: colors.hairline, width: '100%', maxWidth: 680, alignSelf: 'center' },
  reminder: { textAlign: 'center' },
});

import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Activity, api, errorMessage } from './api';
import { dayTitle, eventLook, participationAction } from './campusLife';
import { Button, IconName } from './components';
import { EventCreate } from './EventCreate';
import { clock, Poster } from './EventPoster';
import { Sheet } from './ProfileLists';
import { colors, type } from './theme';

type Props = {
  event: Activity; busy: boolean; toggle: (join: boolean) => void; /** Loads the events again after the organizer changed this one. */ changed: () => void; openClub?: (club: { id: string; name: string }) => void;
  /** The large card, for the next event of the campus. */
  featured?: boolean;
};

export function EventCard({ event, busy, toggle, changed, openClub, featured = false }: Props) {
  const [open, setOpen] = useState(false);
  const look = eventLook(event.category);
  const time = new Date(event.starts_at);
  const detail = open && <EventDetail event={event} busy={busy} toggle={toggle} changed={changed} close={() => setOpen(false)} />;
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
      <Join event={event} busy={busy} toggle={toggle} />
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
    <Join event={event} busy={busy} toggle={toggle} />
  </View>;
}

function Members({ event }: { event: Activity }) {
  return event.members_only ? <View style={[s.tag, s.members]}><Ionicons name="lock-closed" size={12} color={colors.onPrimary} /><Text style={s.tagText}>Üyelere özel</Text></View> : null;
}

function seats({ participant_count, capacity }: Activity) {
  if (capacity === null) return participant_count + ' kişi';
  return participant_count >= capacity ? 'Dolu' : participant_count + '/' + capacity + ' kişi';
}

/** The short button in lists. Leaving is asked for on the event's own page, where it cannot be hit by accident. */
function Join({ event, busy, toggle }: Pick<Props, 'event' | 'busy' | 'toggle'>) {
  if (event.participation === 'joined' || event.participation === 'waitlisted') {
    const joined = event.participation === 'joined';
    return <View style={s.state} accessibilityLabel={joined ? 'Katılıyorsun' : 'Bekleme listesindesin'}>
      <Ionicons name={joined ? 'checkmark-circle' : 'time'} size={16} color={joined ? colors.success : colors.warning} />
      <Text style={[type.small, s.strong, { color: joined ? colors.success : colors.warning }]}>{joined ? 'Gidiyorsun' : 'Sırada'}</Text>
    </View>;
  }
  if (event.join_mode !== 'open') return null;
  const full = event.capacity !== null && event.participant_count >= event.capacity;
  return <Pressable accessibilityRole="button" accessibilityLabel={participationAction(event).label + ': ' + event.title} disabled={busy} hitSlop={6}
    onPress={() => toggle(true)} style={({ pressed }) => [s.join, full && s.queue, (pressed || busy) && s.pressed]}>
    <Text style={[type.label, { color: full ? colors.primary : colors.onPrimary }]}>{full ? 'Sıraya gir' : 'Katıl'}</Text>
  </Pressable>;
}

function EventDetail({ event, busy, toggle, changed, close }: Props & { close: () => void }) {
  const [editing, setEditing] = useState(false);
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
  const part = event.capacity ? Math.min(1, event.participant_count / event.capacity) : 0;
  return <Sheet title="Etkinlik" close={close}>
    {editing && <EventCreate event={event} clubs={[]} busy={working} error={error} run={action => void save(action)} close={() => setEditing(false)} />}
    <ScrollView contentContainerStyle={s.page}>
      <Poster category={event.category} style={s.cover}>
        <View style={s.tags}><View style={s.tag}><Text style={s.tagText}>{event.category}</Text></View><Members event={event} /></View>
        <Text style={s.coverTitle}>{event.title}</Text>
      </Poster>
      <View>
        <Fact icon="calendar-outline" title={dayTitle(time)} note={'Saat ' + clock(time)} />
        <Fact icon="location-outline" title={event.location ?? 'Yer belirtilmedi'} />
        <Fact icon="person-circle-outline" title={event.organizer} note="Düzenleyen" />
        <Fact icon="people-outline" title={event.participant_count + ' kişi katılıyor'} note={event.capacity ? 'Kontenjan ' + event.capacity : 'Kontenjan sınırı yok'} />
      </View>
      {!!event.capacity && <View style={s.track}><View style={[s.fill, { width: `${part * 100}%`, backgroundColor: eventLook(event.category).from }]} /></View>}
      {!!event.description && <Text style={type.body}>{event.description}</Text>}
      {event.can_edit && <View style={s.manage}>
        <Button variant="secondary" label="Düzenle" disabled={working} onPress={() => { setError(null); setEditing(true); }} />
        <Pressable accessibilityRole="button" disabled={working} onPress={askCancel} style={({ pressed }) => [s.cancel, (pressed || working) && s.pressed]}>
          <Text style={[type.label, { color: colors.danger }]}>Etkinliği iptal et</Text>
        </Pressable>
      </View>}
    </ScrollView>
    {event.join_mode === 'open' && <View style={s.dock}>
      {event.participation === 'joined' && <Text style={[type.small, s.reminder]}>Bir gün ve bir saat önce hatırlatırız.</Text>}
      <Button variant={action.join ? 'primary' : 'secondary'} label={action.label} loading={busy} onPress={() => toggle(action.join)} />
    </View>}
  </Sheet>;
}

function Fact({ icon, title, note }: { icon: IconName; title: string; note?: string }) {
  return <View style={s.fact}>
    <Ionicons name={icon} size={22} color={colors.slate} />
    <View style={s.flex}>
      <Text style={type.label}>{title}</Text>
      {!!note && <Text style={type.small}>{note}</Text>}
    </View>
  </View>;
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
  track: { height: 6, borderRadius: 3, backgroundColor: colors.hairline, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  manage: { gap: 4 },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  dock: { padding: 16, gap: 8, borderTopWidth: 1, borderTopColor: colors.hairline, width: '100%', maxWidth: 680, alignSelf: 'center' },
  reminder: { textAlign: 'center' },
});

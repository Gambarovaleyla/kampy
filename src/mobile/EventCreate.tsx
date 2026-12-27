import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Activity, api, CampusPlace, Club } from './api';
import { MenuModal, MenuPanel } from './BottomSheet';
import { dayTitle, eventCategories, eventLook, monthDays } from './campusLife';
import { kindOf } from './campusPlaces';
import { ClubAudience } from './ClubAudience';
import { ChoiceRow } from './CategoryControls';
import { Button, ErrorMessage, IconName } from './components';
import { clock, Poster } from './EventPoster';
import { Sheet } from './ProfileLists';
import { colors, type } from './theme';

type Run = (action: () => Promise<unknown>) => void;

/** Events have their own page; the button in the middle of the tab bar stays for posts. With `event` it changes that one. */
export function EventCreate({ event, clubs, busy, error, run, close }: { event?: Activity; clubs: Club[]; busy: boolean; error: string | null; run: Run; close: () => void }) {
  const started = useRef(false);
  function leave() {
    if (busy) return;
    if (!started.current) { close(); return; }
    Alert.alert(event ? 'Değişikliklerden vazgeç?' : 'Etkinlikten vazgeç?', event ? 'Etkinlik eski hâliyle kalır.' : 'Yazdıkların silinir.', [
      { text: 'Düzenlemeye dön', style: 'cancel' }, { text: 'Vazgeç', style: 'destructive', onPress: close },
    ]);
  }
  return <Sheet title={event ? 'Etkinliği düzenle' : 'Etkinlik oluştur'} close={leave}>
    <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled">
      <EventForm event={event} clubs={clubs} busy={busy} run={run} error={error} onStart={() => { started.current = true; }} />
    </ScrollView>
  </Sheet>;
}

/** `only` publishes for the one club given, from its own page. */
export function EventForm({ event, clubs, only = false, busy, error = null, run, onStart }: {
  event?: Activity;  clubs: Club[]; only?: boolean; busy: boolean; error?: string | null; run: Run; onStart?: () => void;
}) {
  const [title, setTitle] = useState(event?.title ?? '');
  const [category, setCategory] = useState(() => Object.entries(eventCategories).find(([, label]) => label === event?.category)?.[0] ?? 'social');
  const [start, setStart] = useState(() => event && new Date(event.starts_at));
  const [location, setLocation] = useState(event?.location ?? '');
  const [limited, setLimited] = useState(!!event?.capacity);
  const [capacity, setCapacity] = useState(event?.capacity ? String(event.capacity) : '');
  const [description, setDescription] = useState(event?.description ?? '');
  const [club, setClub] = useState(only ? clubs[0]?.id : undefined);
  const [membersOnly, setMembersOnly] = useState(false);
  const [asking, setAsking] = useState<'category' | 'time' | 'club'>();
  const name = eventCategories[category as keyof typeof eventCategories];
  const speaker = clubs.find(item => item.id === club);
  const host = speaker?.name;
  // Servers from before the memberships would show the event to everyone.
  const limitable = speaker?.membership !== undefined;

  function ask(what: typeof asking) {
    Keyboard.dismiss();
    setAsking(what);
  }
  async function submit() {
    if (!title.trim()) throw new Error('Etkinliğine bir ad ver.');
    if (!start) throw new Error('Tarih ve saat seç.');
    if (start <= new Date()) throw new Error('Gelecekte bir tarih ve saat seç.');
    if (!location.trim()) throw new Error('Nerede buluşacağınızı yaz.');
    if (limited && !(Number(capacity) >= 1 && Number(capacity) <= 65535)) throw new Error('Kontenjanı yaz veya sınırı kapat.');
    const draft = { title: title.trim(), category, description: description.trim(), location: location.trim(),
      starts_at: start.toISOString().replace(/\.\d{3}Z$/, 'Z'), capacity: limited ? Number(capacity) : null };
    if (event) await api.editActivity(event.id, draft);
    else await api.createActivity({ ...draft, club_id: club, members_only: limitable && membersOnly ? true : undefined });
  }

  return <View style={s.form}>
    {asking === 'category' && <MenuModal close={() => setAsking(undefined)}><MenuPanel title="Ne tür bir etkinlik?" close={() => setAsking(undefined)}>
      {Object.entries(eventCategories).map(([key, label]) => <ChoiceRow key={key} icon={eventLook(key).icon} label={label} selected={key === category}
        onPress={() => { onStart?.(); setCategory(key); setAsking(undefined); }} />)}
    </MenuPanel></MenuModal>}
    {asking === 'club' && <MenuModal close={() => setAsking(undefined)}><MenuPanel title="Kim düzenliyor?" close={() => setAsking(undefined)}>
      <ChoiceRow icon="person-outline" label="Ben" selected={!club} onPress={() => { setClub(undefined); setAsking(undefined); }} />
      {clubs.map(item => <ChoiceRow key={item.id} icon="people-outline" label={item.name} selected={item.id === club} onPress={() => { setClub(item.id); setAsking(undefined); }} />)}
    </MenuPanel></MenuModal>}
    {asking === 'time' && <TimeSheet value={start} close={() => setAsking(undefined)} onChange={value => { onStart?.(); setStart(value); setAsking(undefined); }} />}

    <Poster category={category} style={s.poster}>
      <Pressable accessibilityRole="button" accessibilityLabel={'Kategori: ' + name} accessibilityHint="Kategoriyi ve afişin rengini değiştirir" disabled={busy}
        hitSlop={8} onPress={() => ask('category')} style={({ pressed }) => [s.category, pressed && s.pressed]}>
        <Text style={s.categoryText}>{name}</Text><Ionicons name="chevron-down" size={15} color={colors.onPrimary} />
      </Pressable>
      <View><TextInput accessibilityLabel="Etkinliğin adı" placeholder="Etkinliğin adı" placeholderTextColor="#FFFFFFB8" value={title} maxLength={140} multiline
        editable={!busy} selectionColor={colors.onPrimary} style={s.title} onChangeText={text => { onStart?.(); setTitle(text.replace(/\n/g, ' ')); }} /></View>
    </Poster>

    <View style={s.group}>
      <Row icon="calendar-outline" label="Zaman" value={start ? dayTitle(start) + ', ' + clock(start) : 'Seç'} empty={!start} disabled={busy} onPress={() => ask('time')} />
      <View style={s.divider} />
      <Where value={location} disabled={busy} onChange={value => { onStart?.(); setLocation(value); }} />
      <View style={s.divider} />
      <View style={s.row}>
        <Ionicons name="people-outline" size={22} color={colors.slate} />
        <Text style={[s.label, s.flex]}>Kontenjan</Text>
        {limited && <TextInput accessibilityLabel="Kontenjan" placeholder="Kaç kişi?" placeholderTextColor={colors.subtle} value={capacity} maxLength={5} keyboardType="number-pad"
          editable={!busy} autoFocus={!event} style={s.number} onChangeText={text => { onStart?.(); setCapacity(text.replace(/\D/g, '')); }} />}
        <Switch accessibilityLabel="Kontenjan sınırı" value={limited} disabled={busy} onValueChange={value => { onStart?.(); setLimited(value); }} trackColor={{ true: colors.primary }} />
      </View>
      {!only && clubs.length > 0 && <>
        <View style={s.divider} />
        <Row icon="flag-outline" label="Düzenleyen" value={host ?? 'Ben'} disabled={busy} onPress={() => ask('club')} />
      </>}
      {limitable && <>
        <View style={s.divider} />
        <ClubAudience membersOnly={membersOnly} disabled={busy} onChange={setMembersOnly} />
      </>}
    </View>

    <TextInput accessibilityLabel="Açıklama" placeholder="Katılacaklar ne bilmeli?" placeholderTextColor={colors.subtle} value={description} maxLength={2000} multiline
      editable={!busy} style={s.description} onChangeText={text => { onStart?.(); setDescription(text); }} />
    <ErrorMessage message={error} />
    <Button label={event ? 'Değişiklikleri kaydet' : 'Etkinliği yayınla'} loading={busy} onPress={() => run(submit)} />
    <Text style={[type.small, s.note]}>{event ? (limited && Number(capacity) < event.participant_count ? 'Kontenjanı düşürsen de katılmış kimse çıkarılmaz. ' : '')
      + 'Zaman veya yer değişirse katılanlara ve bekleyenlere haber verilir.'
      : (only ? clubs[0]?.name + ' adına yayınlanır. ' : '') + 'Katılanlara bir gün ve bir saat önce hatırlatma gider.'}</Text>
  </View>;
}

function Row({ icon, label, value, empty = false, disabled, onPress }: { icon: IconName; label: string; value: string; empty?: boolean; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label + ' ' + value} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.row, pressed && s.pressed]}>
    <Ionicons name={icon} size={22} color={colors.slate} />
    <Text style={s.label}>{label}</Text>
    <Text style={[s.value, empty && { color: colors.primary }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Ionicons name="chevron-forward" size={17} color={colors.subtle} />
  </Pressable>;
}

/** An event keeps its place as plain text. Names that come from Apple may not be kept, so only our own places are offered. */
function Where({ value, disabled, onChange }: { value: string; disabled: boolean; onChange: (value: string) => void }) {
  const [found, setFound] = useState<CampusPlace[]>([]);
  const [writing, setWriting] = useState(false);
  const term = value.trim();
  useEffect(() => {
    setFound([]);
    if (!writing || term.length < 2 || term.length > 64 || /^https?:/i.test(term) || !api.hasPlaces()) return;
    let active = true;
    const timer = setTimeout(() => void api.places(term, false).then(({ places }) => {
      if (active) setFound(places.filter(place => !place.map_id && place.name !== term).slice(0, 4));
    }).catch(() => { /* Suggestions are only a help; the text itself is enough. */ }), 300);
    return () => { active = false; clearTimeout(timer); };
  }, [term, writing]);
  return <View>
    <View style={s.row}>
      <Ionicons name="location-outline" size={22} color={colors.slate} />
      <TextInput accessibilityLabel="Yer" placeholder="Nerede? Yer adı veya bağlantı" placeholderTextColor={colors.subtle} value={value} maxLength={255} editable={!disabled}
        style={[s.label, s.where]} onChangeText={text => { setWriting(true); onChange(text); }} />
    </View>
    {found.map(place => <Pressable key={place.id} accessibilityRole="button" onPress={() => { setWriting(false); onChange(place.name); Keyboard.dismiss(); }}
      style={({ pressed }) => [s.found, pressed && s.pressed]}>
      <Ionicons name={kindOf(place.kind)[1]} size={17} color={colors.muted} /><Text style={type.body} numberOfLines={1}>{place.name}</Text>
    </Pressable>)}
  </View>;
}

const weekdays = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];

function TimeSheet({ value, onChange, close }: { value?: Date; onChange: (value: Date) => void; close: () => void }) {
  const now = new Date();
  const [chosen, setChosen] = useState(() => value ?? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 19, 0));
  const [month, setMonth] = useState(() => new Date(chosen.getFullYear(), chosen.getMonth(), 1));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const first = month <= today;
  const last = month.getTime() >= new Date(now.getFullYear() + 1, now.getMonth(), 1).getTime();
  const cells = monthDays(month.getFullYear(), month.getMonth());
  const move = (step: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1));
  function pick(day: number) {
    setChosen(new Date(month.getFullYear(), month.getMonth(), day, chosen.getHours(), chosen.getMinutes()));
  }
  // The clock turns around without changing the day.
  function turn(hours: number, minutes: number) {
    const total = (chosen.getHours() * 60 + chosen.getMinutes() + hours * 60 + minutes + 1440) % 1440;
    setChosen(new Date(chosen.getFullYear(), chosen.getMonth(), chosen.getDate(), Math.floor(total / 60), total % 60));
  }
  const past = chosen <= now;
  return <MenuModal close={close}><MenuPanel close={close}>
    <View style={s.calendar}>
      <View style={s.month}>
        <Text style={[type.heading, s.flex]}>{month.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' })}</Text>
        <Arrow icon="chevron-back" label="Önceki ay" disabled={first} onPress={() => move(-1)} />
        <Arrow icon="chevron-forward" label="Sonraki ay" disabled={last} onPress={() => move(1)} />
      </View>
      <View style={s.week}>{weekdays.map(day => <Text key={day} style={s.weekday}>{day}</Text>)}</View>
      {Array.from({ length: cells.length / 7 }, (_, line) => <View key={line} style={s.week}>{cells.slice(line * 7, line * 7 + 7).map((day, i) => {
        if (day === null) return <View key={i} style={s.cell} />;
        const date = new Date(month.getFullYear(), month.getMonth(), day);
        const selected = date.toDateString() === chosen.toDateString();
        const gone = date < today;
        return <Pressable key={i} style={s.cell} accessibilityRole="button" accessibilityLabel={date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' })}
          accessibilityState={{ selected, disabled: gone }} disabled={gone} onPress={() => pick(day)}>
          <View style={[s.day, selected && s.selected]}>
            <Text style={[type.label, date.getTime() === today.getTime() && s.today, gone && s.gone, selected && { color: colors.onPrimary }]}>{day}</Text>
          </View>
        </Pressable>;
      })}</View>)}
      <View style={s.clock}>
        <Text style={[type.label, s.flex]}>Saat</Text>
        <Turn label="Saat" value={String(chosen.getHours()).padStart(2, '0')} turn={step => turn(step, 0)} />
        <Text style={type.heading}>:</Text>
        <Turn label="Dakika" value={String(chosen.getMinutes()).padStart(2, '0')} turn={step => turn(0, step * 5)} />
      </View>
      {past && <Text style={[type.small, { color: colors.danger }]}>Bu saat geçti, daha ileri bir saat seç.</Text>}
      <Button label={dayTitle(chosen) + ', ' + clock(chosen)} disabled={past} onPress={() => onChange(chosen)} />
    </View>
  </MenuPanel></MenuModal>;
}

function Arrow({ icon, label, disabled = false, onPress }: { icon: IconName; label: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} hitSlop={4} onPress={onPress}
    style={({ pressed }) => [s.arrow, (pressed || disabled) && s.pressed]}><Ionicons name={icon} size={20} color={disabled ? colors.subtle : colors.navy} /></Pressable>;
}

function Turn({ label, value, turn }: { label: string; value: string; turn: (step: number) => void }) {
  return <View style={s.turn}>
    <Arrow icon="remove" label={label + ' azalt'} onPress={() => turn(-1)} />
    <Text style={s.digits} accessibilityLabel={label + ' ' + value}>{value}</Text>
    <Arrow icon="add" label={label + ' artır'} onPress={() => turn(1)} />
  </View>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.55 },
  page: { padding: 16, paddingTop: 6, paddingBottom: 32, width: '100%', maxWidth: 680, alignSelf: 'center' },
  form: { gap: 16 },
  poster: { minHeight: 212, borderRadius: 26, padding: 18, justifyContent: 'space-between', gap: 44 },
  category: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 13, paddingRight: 10, minHeight: 34, borderRadius: 17, backgroundColor: '#FFFFFF2E' },
  categoryText: { ...type.label, fontWeight: '700', color: colors.onPrimary },
  title: { ...type.hero, fontSize: 30, lineHeight: 36, color: colors.onPrimary, padding: 0, textAlignVertical: 'bottom' },
  group: { borderRadius: 20, borderWidth: 1, borderColor: colors.hairline, backgroundColor: colors.surface, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: colors.hairline, marginLeft: 50 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 16 },
  label: { ...type.body, fontWeight: '500', color: colors.ink },
  value: { ...type.body, flex: 1, textAlign: 'right', color: colors.muted },
  where: { flex: 1, minHeight: 56, padding: 0 },
  found: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingLeft: 50, paddingRight: 16 },
  number: { ...type.body, minWidth: 84, textAlign: 'right', padding: 0, minHeight: 44 },
  description: { ...type.body, minHeight: 116, textAlignVertical: 'top', borderRadius: 20, padding: 16, backgroundColor: colors.background },
  note: { textAlign: 'center' },
  calendar: { paddingHorizontal: 12, gap: 6 },
  month: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, marginBottom: 4 },
  arrow: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  week: { flexDirection: 'row' },
  weekday: { ...type.small, flex: 1, textAlign: 'center', color: colors.subtle },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: colors.primary },
  today: { fontWeight: '800', textDecorationLine: 'underline' },
  gone: { color: colors.border },
  clock: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingLeft: 6, borderTopWidth: 1, borderTopColor: colors.hairline },
  turn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  digits: { ...type.heading, width: 34, textAlign: 'center' },
});

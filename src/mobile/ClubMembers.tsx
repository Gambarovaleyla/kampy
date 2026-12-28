import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ClubPage, errorMessage, Person } from './api';
import { Button, EmptyState, ErrorMessage } from './components';
import { Photo } from './Photos';
import { colors, type } from './theme';

type List = { people: Person[]; has_more: boolean };

/** Those who ask to become a member come first, because they wait for an answer. */
export function ClubMembers({ club, changed }: { club: ClubPage; changed: (club: ClubPage) => void }) {
  const [lists, setLists] = useState<{ pending: List; member: List }>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [again, retry] = useState(0);
  const active = useRef(true);
  // Only the newest answer has the right numbers for the club.
  const latest = useRef(0);

  async function load() {
    const [pending, member] = await Promise.all([api.clubMembers(club.id, 'pending'), api.clubMembers(club.id, 'member')]);
    if (active.current) setLists({ pending, member });
  }
  useEffect(() => {
    active.current = true;
    setError(null);
    load().catch(e => { if (active.current) setError(errorMessage(e, 'Üyeler yüklenemedi.')); });
    return () => { active.current = false; };
  }, [club.id, again]);

  async function run(id: string, work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(id);
    setError(null);
    try { await work(); }
    catch (e) { if (active.current) setError(errorMessage(e, 'İşlem tamamlanamadı.')); }
    finally { if (active.current) setBusy(undefined); }
  }
  /** The person moves at once. When the server refuses it, the lists are loaded again. */
  async function answer(person: Person, member: boolean) {
    setError(null);
    setLists(old => old && {
      pending: { ...old.pending, people: old.pending.people.filter(row => row.id !== person.id) },
      member: { ...old.member, people: member ? [person, ...old.member.people] : old.member.people.filter(row => row.id !== person.id) },
    });
    const current = ++latest.current;
    try {
      const next = await api.setClubMember(club.id, person.id, member);
      if (current === latest.current) changed(next);
    } catch (e) {
      if (!active.current) return;
      setError(errorMessage(e, 'İşlem tamamlanamadı.'));
      load().catch(() => { /* The error above is already shown. */ });
    }
  }
  const more = (status: 'pending' | 'member') => void run(status, async () => {
    const old = lists![status];
    const next = await api.clubMembers(club.id, status, old.people[old.people.length - 1]?.id);
    if (active.current) setLists(now => now && { ...now, [status]: { people: [...now[status].people, ...next.people.filter(row => !now[status].people.some(known => known.id === row.id))], has_more: next.has_more } });
  });
  function remove(person: Person) {
    Alert.alert('Üyelikten çıkar?', person.display_name + ' üyelere özel paylaşımları artık göremez.', [
      { text: 'Vazgeç', style: 'cancel' }, { text: 'Çıkar', style: 'destructive', onPress: () => void answer(person, false) },
    ]);
  }

  if (!lists) return error ? <View style={s.pad}><ErrorMessage message={error} /><Button label="Yenile" variant="secondary" onPress={() => retry(old => old + 1)} /></View>
    : <ActivityIndicator color={colors.primary} style={s.pad} />;
  const { pending, member } = lists;
  return <>
    {error && <View style={s.pad}><ErrorMessage message={error} /></View>}
    {pending.people.length > 0 && <Text style={s.title} accessibilityRole="header">Üye olmak isteyenler</Text>}
    {pending.people.map(person => <Line key={person.id} person={person}>
      <Small label="Reddet" name={person.display_name + ' isteğini reddet'} onPress={() => void answer(person, false)} />
      <Small label="Onayla" name={person.display_name + ' isteğini onayla'} primary onPress={() => void answer(person, true)} />
    </Line>)}
    {pending.has_more && <View style={s.pad}><Button label="Daha fazla istek" variant="secondary" loading={busy === 'pending'} onPress={() => more('pending')} /></View>}
    {member.people.length > 0 && <Text style={s.title} accessibilityRole="header">Üyeler</Text>}
    {member.people.map(person => <Line key={person.id} person={person}>
      <Small label="Çıkar" name={person.display_name + ' kişisini üyelikten çıkar'} onPress={() => remove(person)} />
    </Line>)}
    {member.has_more && <View style={s.pad}><Button label="Daha fazla üye" variant="secondary" loading={busy === 'member'} onPress={() => more('member')} /></View>}
    {!pending.people.length && !member.people.length && <EmptyState icon="people-outline" title="Henüz üye yok" description="Öğrenciler kulüp sayfasındaki Üye ol düğmesiyle istek gönderir." />}
  </>;
}

function Line({ person, children }: { person: Person; children: React.ReactNode }) {
  return <View style={s.line}>
    <Photo name={person.display_name} imageKey={person.avatar_key} />
    <View style={s.main}>
      <Text style={type.label} numberOfLines={1}>{person.display_name}</Text>
      {!!person.username && <Text style={type.small} numberOfLines={1}>@{person.username}</Text>}
    </View>
    {children}
  </View>;
}

function Small({ label, name, primary = false, onPress }: { label: string; name: string; primary?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={name} hitSlop={4} onPress={onPress}
    style={({ pressed }) => [s.small, primary && s.primary, pressed && s.faded]}>
    <Text style={[type.label, primary && { color: colors.onPrimary }]}>{label}</Text>
  </Pressable>;
}

const s = StyleSheet.create({
  pad: { padding: 18, gap: 12 },
  title: { ...type.heading, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 8, minHeight: 62 },
  main: { flex: 1, marginLeft: 4 },
  small: { minHeight: 36, paddingHorizontal: 13, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.hairline },
  primary: { backgroundColor: colors.primary },
  faded: { opacity: 0.55 },
});

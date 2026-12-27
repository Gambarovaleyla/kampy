import React, { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, ClubPage, ClubRole, errorMessage, Person } from './api';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { managesPage, roleLabels, roleNotes } from './campusLife';
import { Publish } from './CampusBoard';
import { ClubMembers } from './ClubMembers';
import { Button, ErrorMessage, ListRow, TextField } from './components';
import { Photo, PhotoPicker } from './Photos';
import { SheetPage } from './ProfileLists';
import { colors, type } from './theme';

type Step = 'menu' | 'post' | 'event' | 'edit' | 'team' | 'add' | 'members';
const titles: Record<Step, string> = { menu: 'Yönet', post: 'Duyuru paylaş', event: 'Etkinlik oluştur', edit: 'Sayfayı düzenle', team: 'Ekip', add: 'Ekibe ekle', members: 'Üyeler' };

/** What the team of a club does with its page. Every step opens inside the same modal. */
export function ClubManage({ club, me, close, changed, published, left }: {
  club: ClubPage; me: string; close: () => void; changed: (club: ClubPage) => void; published: (what: 'post' | 'event') => void; left: () => void;
}) {
  const [step, setStep] = useState<Step>('menu');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = () => {
    if (busy) return;
    setError(null);
    if (step === 'menu') close();
    else setStep(step === 'add' ? 'team' : 'menu');
  };
  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await work(); }
    catch (e) { setError(e instanceof Error ? e.message : 'İşlem tamamlanamadı.'); }
    finally { setBusy(false); }
  }
  async function setRole(person: string, role: ClubRole | null) {
    changed(await api.setClubRole(club.id, person, role));
    setStep('team');
  }
  function leave() {
    Alert.alert('Ekipten ayrıl?', club.name + ' adına artık paylaşım yapamazsın.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Ayrıl', style: 'destructive', onPress: () => void run(async () => { await api.setClubRole(club.id, me, null); left(); }) },
    ]);
  }

  const team = club.team ?? [];
  return <SheetPage title={titles[step]} close={back}>
    {step === 'add' ? <AddMember team={team} busy={busy} error={error} add={(person, role) => void run(() => setRole(person.id, role))} />
    : <ScrollView contentContainerStyle={[s.page, (step === 'menu' || step === 'team' || step === 'members') && s.rows]} keyboardShouldPersistTaps="handled">
      {step === 'menu' && <>
        <ListRow icon="megaphone-outline" title="Duyuru paylaş" value="Takipçilerine veya yalnızca üyelerine" onPress={() => setStep('post')} />
        <ListRow icon="calendar-outline" title="Etkinlik oluştur" onPress={() => setStep('event')} />
        {managesPage(club.role) && <ListRow icon="create-outline" title="Sayfayı düzenle" value="Logo ve tanıtım" onPress={() => setStep('edit')} />}
        {managesPage(club.role) && club.membership !== undefined && <ListRow icon="id-card-outline" title="Üyeler" onPress={() => setStep('members')}
          value={(club.members ?? 0) + ' üye' + (club.requests ? ' · ' + club.requests + ' yeni istek' : '')} />}
        <ListRow icon="people-outline" title="Ekip" value={team.length + ' kişi'} onPress={() => setStep('team')} />
        {club.role !== 'president' && <ListRow icon="exit-outline" title="Ekipten ayrıl" tone="danger" onPress={busy ? undefined : leave} />}
      </>}
      {(step === 'post' || step === 'event') && <Publish section={step === 'post' ? 'clubs' : 'events'} clubs={[club]} only busy={busy}
        run={action => void run(async () => { await action(); published(step); })} />}
      {step === 'edit' && <EditPage club={club} busy={busy} save={change => void run(async () => { changed(await api.editClub(club.id, change)); setStep('menu'); })} />}
      {step === 'members' && <ClubMembers club={club} changed={changed} />}
      {step === 'team' && <Team team={team} me={me} president={club.role === 'president'} busy={busy} add={() => setStep('add')}
        change={(person, role) => void run(() => setRole(person, role))} />}
      {error && <View style={s.pad}><ErrorMessage message={error} /></View>}
    </ScrollView>}
  </SheetPage>;
}

function EditPage({ club, busy, save }: { club: ClubPage; busy: boolean; save: (change: { description: string; logo?: string | null }) => void }) {
  const [description, setDescription] = useState(club.description);
  const [logo, setLogo] = useState<string | null>();
  return <>
    <PhotoPicker slot="avatar" title="Kulüp logosu" style={s.logo} imageKey={club.logo_key} value={logo} onChange={setLogo} name={club.name} disabled={busy} />
    <View>
      <Text style={type.heading}>{club.name}</Text>
      <Text style={type.small}>Adı değiştirmek için Yardım bölümünden bize yaz.</Text>
    </View>
    <TextField label="Tanıtım" value={description} onChangeText={setDescription} maxLength={1000} editable={!busy} multiline />
    <Button label="Kaydet" loading={busy} disabled={!description.trim() || (description.trim() === club.description && logo === undefined)}
      onPress={() => save({ description: description.trim(), ...(logo === undefined ? {} : { logo }) })} />
  </>;
}

type Member = NonNullable<ClubPage['team']>[number];

function Team({ team, me, president, busy, add, change }: {
  team: Member[]; me: string; president: boolean; busy: boolean; add: () => void; change: (id: string, role: ClubRole | null) => void;
}) {
  const [chosen, choose] = useState<Member>();
  function pick(role: ClubRole | null) {
    const person = chosen!;
    choose(undefined);
    if (role) { change(person.id, role); return; }
    Alert.alert('Ekipten çıkar?', person.display_name + ' kulüp adına artık paylaşım yapamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Çıkar', style: 'destructive', onPress: () => change(person.id, null) },
    ]);
  }
  return <>
    {chosen && <MenuModal close={() => choose(undefined)}>
      <MenuPanel title={chosen.display_name} close={() => choose(undefined)}>
        {chosen.role === 'editor' ? <Option icon="arrow-up-circle-outline" label="Yönetici yap" note={roleNotes.manager} onPress={() => pick('manager')} />
          : <Option icon="arrow-down-circle-outline" label="Editör yap" note={roleNotes.editor} onPress={() => pick('editor')} />}
        <Option icon="person-remove-outline" label="Ekipten çıkar" danger onPress={() => pick(null)} />
      </MenuPanel>
    </MenuModal>}
    {team.map(person => {
      const editable = president && person.id !== me;
      return <PersonLine key={person.id} person={person} note={roleLabels[person.role] + (person.id === me ? ' · Sen' : '')} disabled={!editable || busy}
        icon={editable} onPress={() => choose(person)} />;
    })}
    {president && <View style={s.pad}><Button label="Ekibe ekle" icon="person-add-outline" variant="secondary" disabled={busy} onPress={add} /></View>}
  </>;
}

function PersonLine({ person, note, disabled, icon, onPress }: { person: Person; note?: string; disabled: boolean; icon?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [s.person, pressed && s.pressed]}>
    <Photo name={person.display_name} imageKey={person.avatar_key} />
    <View style={s.main}>
      <Text style={type.label} numberOfLines={1}>{person.display_name}</Text>
      {!!(note ?? person.username) && <Text style={type.small} numberOfLines={1}>{note ?? '@' + person.username}</Text>}
    </View>
    {icon && <Text style={s.more}>Değiştir</Text>}
  </Pressable>;
}

function AddMember({ team, busy, error, add }: { team: Member[]; busy: boolean; error: string | null; add: (person: Person, role: 'manager' | 'editor') => void }) {
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [chosen, choose] = useState<Person>();
  const [failure, setFailure] = useState<string | null>(null);
  const [searched, setSearched] = useState('');
  const request = useRef(0);
  const term = query.trim();
  useEffect(() => {
    const id = ++request.current;
    if (term.length < 2) { setPeople([]); setSearched(''); return; }
    const timer = setTimeout(() => {
      api.search(term).then(found => {
        if (request.current !== id) return;
        setPeople(found.people);
        setSearched(term);
        setFailure(null);
      }).catch(e => { if (request.current === id) setFailure(errorMessage(e, 'Arama yapılamadı.')); });
    }, 300);
    return () => clearTimeout(timer);
  }, [term]);
  const rows = people.filter(person => !team.some(member => member.id === person.id));
  function pick(role: 'manager' | 'editor') {
    const person = chosen!;
    choose(undefined);
    add(person, role);
  }
  return <>
    {chosen && <MenuModal close={() => choose(undefined)}>
      <MenuPanel title={chosen.display_name} close={() => choose(undefined)}>
        <Option icon="megaphone-outline" label="Editör olarak ekle" note={roleNotes.editor} onPress={() => pick('editor')} />
        <Option icon="settings-outline" label="Yönetici olarak ekle" note={roleNotes.manager} onPress={() => pick('manager')} />
      </MenuPanel>
    </MenuModal>}
    <FlatList style={s.list} data={rows} keyExtractor={person => person.id} keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={s.pad}>
        <TextField label="Öğrenci ara" icon="search-outline" value={query} onChangeText={setQuery} maxLength={64} autoFocus autoCorrect={false} placeholder="Ad veya kullanıcı adı" />
        <ErrorMessage message={error ?? failure} />
      </View>}
      renderItem={({ item }) => <PersonLine person={item} disabled={busy} onPress={() => choose(item)} />}
      ListEmptyComponent={searched && searched === term && !failure ? <Text style={[type.bodyMuted, s.pad]}>Eklenebilecek biri bulunamadı.</Text> : undefined} />
  </>;
}

const s = StyleSheet.create({
  page: { padding: 18, gap: 16, width: '100%', maxWidth: 680, alignSelf: 'center' },
  rows: { padding: 0, paddingTop: 6, gap: 0 },
  pad: { padding: 18, gap: 12 },
  logo: { marginTop: 0, marginLeft: 0, alignSelf: 'flex-start' },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10, minHeight: 62 },
  pressed: { backgroundColor: colors.tint },
  main: { flex: 1 },
  more: { ...type.label, color: colors.primary },
});

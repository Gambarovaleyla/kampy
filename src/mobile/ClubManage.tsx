import React, { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, ClubChange, ClubPage, ClubRole, errorMessage, Person, User } from './api';
import { Announce } from './Announce';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { managesPage, roleLabels, roleNotes } from './campusLife';
import { Publish } from './CampusBoard';
import { ClubMembers } from './ClubMembers';
import { Button, Card, ErrorMessage, ListRow, TextField } from './components';
import { Photo, PhotoPicker } from './Photos';
import { Sheet } from './ProfileLists';
import { colors, type } from './theme';

type Step = 'menu' | 'event' | 'edit' | 'team' | 'add' | 'members' | 'requests';
const titles: Record<Step, string> = { menu: 'Kulübü yönet', event: 'Etkinlik oluştur', edit: 'Sayfayı düzenle', team: 'Ekip', add: 'Ekibe ekle', members: 'Üyeler', requests: 'Üyelik başvuruları' };

/** What the team of a club does with its page. Every step opens inside the same modal. */
export function ClubManage({ club, user, close, changed, published, left, group }: {
  /** The group chat of the club, which opens above this sheet. */
  group: (close: () => void) => React.ReactElement | null;
  club: ClubPage; user: User; close: () => void; changed: (club: ClubPage) => void; published: (what: 'post' | 'event') => void; left: () => void;
}) {
  const [step, setStep] = useState<Step>('menu');
  const me = user.id;
  const [chat, setChat] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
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
  const manageMembers = managesPage(club.role) && club.membership !== undefined;
  return <Sheet title={titles[step]} close={back}>
    {chat && group(() => setChat(false))}
    {announcing && <Announce club={club} user={user} close={() => setAnnouncing(false)} done={() => published('post')} />}
    {step === 'add' ? <AddMember team={team} busy={busy} error={error} add={(person, role) => void run(() => setRole(person.id, role))} />
    : step === 'requests' || step === 'members' ? <ClubMembers club={club} changed={changed} status={step === 'requests' ? 'pending' : 'member'} />
    : <ScrollView key={step} contentContainerStyle={[s.page, (step === 'menu' || step === 'team') && s.rows]} keyboardShouldPersistTaps="handled">
      {step === 'menu' && <>
        <Text style={s.section}>Topluluk</Text>
        {manageMembers && <View style={club.requests ? s.highlight : undefined}>
          <ListRow icon="person-add-outline" title="Üyelik başvuruları" onPress={() => setStep('requests')}
            value={club.requests ? club.requests + ' başvuru bekliyor' : 'Bekleyen başvuru yok'} />
        </View>}
        {manageMembers && <ListRow icon="id-card-outline" title="Üyeler" onPress={() => setStep('members')} value={(club.members ?? 0) + ' üye'} />}
        <ListRow icon="chatbubbles-outline" title="Kulüp grubu" value="Üyeler ve kulüp ekibi" onPress={() => setChat(true)} />
        <Text style={s.section}>Paylaşımlar</Text>
        <ListRow icon="megaphone-outline" title="Duyuru paylaş" value="Takipçilerine veya yalnızca üyelerine" onPress={() => setAnnouncing(true)} />
        <ListRow icon="calendar-outline" title="Etkinlik oluştur" onPress={() => setStep('event')} />
        <Text style={s.section}>Kulüp ayarları</Text>
        {managesPage(club.role) && <ListRow icon="create-outline" title="Sayfayı düzenle" value="Kapak, logo ve tanıtım" onPress={() => setStep('edit')} />}
        <ListRow icon="people-outline" title="Ekip" value={team.length + ' kişi'} onPress={() => setStep('team')} />
        {club.role !== 'president' && <ListRow icon="exit-outline" title="Ekipten ayrıl" tone="danger" onPress={busy ? undefined : leave} />}
      </>}
      {step === 'event' && <Publish section="events" clubs={[club]} only busy={busy}
        run={action => void run(async () => { await action(); published(step); })} />}
      {step === 'edit' && <EditPage club={club} busy={busy} save={change => void run(async () => { changed(await api.editClub(club.id, change)); setStep('menu'); })} />}
      {step === 'team' && <Team team={team} me={me} president={club.role === 'president'} busy={busy} add={() => setStep('add')}
        change={(person, role) => void run(() => setRole(person, role))} />}
      {error && <View style={s.pad}><ErrorMessage message={error} /></View>}
    </ScrollView>}
  </Sheet>;
}

function EditPage({ club, busy, save }: { club: ClubPage; busy: boolean; save: (change: ClubChange) => void }) {
  const [description, setDescription] = useState(club.description);
  const [logo, setLogo] = useState<string | null>();
  const [cover, setCover] = useState<string | null>();
  // Older servers know no cover.
  const covers = club.cover_key !== undefined;
  return <>
    <Card style={s.card}>
      {covers && <PhotoPicker slot="cover" imageKey={club.cover_key} value={cover} onChange={setCover} disabled={busy} />}
      <PhotoPicker slot="avatar" title="Kulüp logosu" style={!covers && s.logo} imageKey={club.logo_key} value={logo} onChange={setLogo} name={club.name} disabled={busy} />
      <View style={s.identity}>
        <Text style={type.heading}>{club.name}</Text>
        <Text style={type.small}>Adı değiştirmek için Yardım bölümünden bize yaz.</Text>
      </View>
    </Card>
    <TextField label="Tanıtım" value={description} onChangeText={setDescription} maxLength={1000} editable={!busy} multiline />
    <Button label="Kaydet" loading={busy} disabled={!description.trim() || (description.trim() === club.description && logo === undefined && cover === undefined)}
      onPress={() => save({ description: description.trim(), ...(logo === undefined ? {} : { logo }), ...(cover === undefined ? {} : { cover }) })} />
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
  rows: { padding: 0, paddingBottom: 20, gap: 0 },
  section: { ...type.overline, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6, backgroundColor: colors.background },
  highlight: { backgroundColor: colors.tint },
  pad: { padding: 18, gap: 12 },
  card: { padding: 0, gap: 0, alignItems: 'flex-start', overflow: 'hidden' },
  logo: { marginTop: 14 },
  identity: { gap: 4, padding: 18, paddingTop: 8 },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 10, minHeight: 62 },
  pressed: { backgroundColor: colors.tint },
  main: { flex: 1 },
  more: { ...type.label, color: colors.primary },
});

import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, ApiError, errorMessage, Found, FoundPerson, FoundTag, User } from './api';
import { Button, EmptyState, ErrorMessage } from './components';
import { applyFound, searchTerm } from './search';
import { Photo } from './Photos';
import { OpenPost, Posts } from './SocialScreen';
import { colors, type } from './theme';
import { publish, subscribe, tracked } from './timeline';

type Tab = 'people' | 'posts' | 'tags';
const tabs = { people: 'Kişiler', posts: 'Gönderiler', tags: 'Etiketler' } as const;

/** Sits in the page header; the parent keeps the text so that it survives a visit to a profile. */
export function SearchField({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  return <View style={s.field}>
    <Ionicons name="search" color={colors.subtle} size={18} />
    <TextInput accessibilityLabel="Kampüste ara" placeholder="Kişi, gönderi veya etiket ara" placeholderTextColor={colors.subtle}
      value={value} onChangeText={onChange} maxLength={64} autoCapitalize="none" autoCorrect={false} returnKeyType="search"
      selectionColor={colors.primary} style={s.input} />
    {!!value && <Pressable accessibilityRole="button" accessibilityLabel="Aramayı temizle" hitSlop={12} onPress={() => onChange('')}>
      <Ionicons name="close-circle" size={18} color={colors.subtle} />
    </Pressable>}
  </View>;
}

export function Explore({ visible, query, onQuery, user, bottomSpace, onPost, onProfile, onCreate, onSessionChanged }: {
  /** Stays mounted behind a profile, so that coming back finds the same results. */
  visible: boolean; query: string; onQuery: (text: string) => void; user: User; bottomSpace: number;
  onPost: OpenPost; onProfile: (id: string) => void; onCreate: () => void; onSessionChanged: () => void;
}) {
  const typed = searchTerm(query);
  const [term, setTerm] = useState(typed);
  const [tab, setTab] = useState<Tab>('people');
  const [home, setHome] = useState<Found>();
  const [found, setFound] = useState<Found>();
  // The search whose posts were opened; they stay mounted while the reader looks at the other tabs.
  const [opened, setOpened] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [following, setFollowing] = useState<string>();
  const request = useRef(0);

  useEffect(() => {
    if (!typed) { setTerm(''); setFound(undefined); setTab('people'); return; }
    const timer = setTimeout(() => setTerm(typed), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  async function load(refresh = false) {
    const id = ++request.current;
    setRefreshing(refresh);
    setError(null);
    try {
      const result = await tracked(() => api.search(term), applyFound);
      if (id === request.current) (term ? setFound : setHome)(result);
    } catch (e) {
      if (id !== request.current) return;
      if (e instanceof ApiError && (e.status === 401 || e.code === 'student_verification_required' || e.code === 'email_verification_required')) onSessionChanged();
      setError(e instanceof ApiError && e.code === 'not_found' ? 'Keşfet sunucuda henüz açılmadı.' : errorMessage(e, 'Arama yapılamadı.'));
    } finally { if (id === request.current) setRefreshing(false); }
  }
  useEffect(() => {
    void load();
    return () => { request.current++; };
  }, [term]);
  useEffect(() => subscribe(event => {
    setHome(old => old && applyFound(old, event));
    setFound(old => old && applyFound(old, event));
  }), []);
  useEffect(() => { if (tab === 'posts') setOpened(term); }, [tab, term]);

  async function follow(person: FoundPerson) {
    if (following) return;
    setFollowing(person.id);
    try {
      const updated = await api.follow(person.id, !person.following);
      publish({ type: 'follow', id: person.id, following: updated.following });
    } catch (e) { Alert.alert('İşlem tamamlanamadı', errorMessage(e, 'Tekrar dene.')); }
    finally { setFollowing(undefined); }
  }

  function openTag(tag: string) {
    onQuery('#' + tag);
    setTab('posts');
  }

  const data = term ? found : home;
  const failed = error ? <View style={s.pad}><ErrorMessage message={error} />
    <Button label="Yenile" variant="secondary" onPress={() => void load()} /></View> : undefined;
  const shared = { style: s.list, contentContainerStyle: { paddingBottom: bottomSpace, flexGrow: 1 }, keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'on-drag',
    refreshing, onRefresh: () => void load(true) } as const;
  const waiting = error ? undefined : <ActivityIndicator color={colors.primary} style={s.pad} />;
  const inPosts = <Button label="Gönderilerde ara" variant="secondary" onPress={() => setTab('posts')} />;
  const person = ({ item }: { item: FoundPerson }) => <PersonRow person={item} own={item.id === user.id} busy={following === item.id}
    onOpen={() => onProfile(item.id)} onFollow={() => void follow(item)} />;

  if (!term) return <FlatList {...shared} data={data?.people ?? []} keyExtractor={item => item.id} renderItem={person}
    ListHeaderComponent={<>
      {failed}
      {!!data?.tags.length && <View style={s.section}>
        <Text style={type.heading}>Popüler etiketler</Text>
        <View style={s.chips}>{data.tags.map(({ tag, post_count }) => <Pressable key={tag} accessibilityRole="button" accessibilityLabel={`#${tag}, ${post_count} gönderi`}
          onPress={() => openTag(tag)} style={({ pressed }) => [s.chip, pressed && s.pressed]}>
          <Text style={s.chipText} numberOfLines={1}>#{tag}</Text>
        </Pressable>)}</View>
      </View>}
      {!!data?.people.length && <Text style={[type.heading, s.title]}>Kampüsünden kişiler</Text>}
    </>}
    ListEmptyComponent={!data ? waiting : data.tags.length ? undefined
      : <EmptyState icon="search-outline" title="Kampüsünde ara" description="İsim, bölüm, etiket veya gönderide geçen bir kelime yazabilirsin." />} />;

  const showPosts = tab === 'posts' || opened === term;
  return <View style={s.page}>
    <View style={s.tabs} accessibilityRole="tablist">{(Object.keys(tabs) as Tab[]).map(key => <Pressable key={key} style={s.tab} accessibilityRole="tab"
      accessibilityState={{ selected: tab === key }} onPress={() => setTab(key)}>
      <Text style={[s.tabText, tab === key && s.active]}>{tabs[key]}</Text>
      {tab === key && <View style={s.underline} />}
    </Pressable>)}</View>
    <View style={s.page}>
      {showPosts && <View style={[StyleSheet.absoluteFill, tab !== 'posts' && s.hidden]} pointerEvents={tab === 'posts' ? 'auto' : 'none'}
        accessibilityElementsHidden={tab !== 'posts'} importantForAccessibility={tab === 'posts' ? 'auto' : 'no-hide-descendants'}>
        <Posts key={term} find={term} visible={visible && tab === 'posts'} view="posts" user={user} following={false} header={null} bottomSpace={bottomSpace}
          onLoaded={() => {}} onPost={onPost} onFilter={() => {}} onCreate={onCreate} visit={onProfile} onSessionChanged={onSessionChanged} />
      </View>}
      {tab === 'people' && <FlatList {...shared} data={data?.people ?? []} keyExtractor={item => item.id} renderItem={person} ListHeaderComponent={failed}
        ListEmptyComponent={data ? <EmptyState icon="people-outline" title="Kişi bulunamadı" description="Adın, kullanıcı adının veya bölümün başını yazmayı dene.">{inPosts}</EmptyState> : waiting} />}
      {tab === 'tags' && <FlatList {...shared} data={data?.tags ?? []} keyExtractor={item => item.tag} renderItem={({ item }) => <TagRow item={item} onOpen={() => openTag(item.tag)} />}
        ListHeaderComponent={failed} ListEmptyComponent={data ? <EmptyState icon="pricetag-outline" title="Etiket bulunamadı"
          description="Etiketin başını yazmayı dene.">{inPosts}</EmptyState> : waiting} />}
    </View>
  </View>;
}

function PersonRow({ person, own, busy, onOpen, onFollow }: { person: FoundPerson; own: boolean; busy: boolean; onOpen: () => void; onFollow: () => void }) {
  const label = person.following ? 'Takibi bırak' : 'Takip et';
  return <View style={s.row}>
    <Pressable accessibilityRole="button" accessibilityLabel={person.display_name + ' profili'} onPress={onOpen} style={({ pressed }) => [s.person, pressed && s.faded]}>
      <Photo name={person.display_name} imageKey={person.avatar_key} size={46} />
      <View style={s.page}>
        <Text style={s.name} numberOfLines={1}>{person.display_name}</Text>
        {(person.username || person.department_name) && <Text style={type.small} numberOfLines={1}>
          {[person.username && '@' + person.username, person.department_name].filter(Boolean).join(' · ')}</Text>}
      </View>
    </Pressable>
    {!own && <Pressable accessibilityRole="button" accessibilityLabel={`${person.display_name}: ${label}`} accessibilityState={{ disabled: busy }} disabled={busy}
      hitSlop={6} onPress={onFollow} style={({ pressed }) => [s.follow, !person.following && s.primary, (pressed || busy) && s.faded]}>
      <Text style={[type.label, !person.following && s.onPrimary]} numberOfLines={1}>{label}</Text>
    </Pressable>}
  </View>;
}

function TagRow({ item, onOpen }: { item: FoundTag; onOpen: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onOpen} style={({ pressed }) => [s.row, pressed && s.pressed]}>
    <View style={s.mark}><Text style={s.markText}>#</Text></View>
    <View style={s.page}>
      <Text style={s.name} numberOfLines={1}>{item.tag}</Text>
      <Text style={type.small}>{item.post_count} gönderi</Text>
    </View>
  </Pressable>;
}

const s = StyleSheet.create({
  page: { flex: 1 },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  pad: { padding: 18, gap: 12 },
  hidden: { opacity: 0 },
  field: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 22, backgroundColor: colors.background },
  input: { ...type.body, lineHeight: undefined, flex: 1, minWidth: 0, paddingVertical: 8 },
  section: { padding: 16, gap: 10 },
  title: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { maxWidth: '100%', minHeight: 38, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: colors.border },
  chipText: { ...type.label, color: colors.primary },
  pressed: { backgroundColor: colors.tint },
  faded: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 9 },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { ...type.label, fontSize: 15, lineHeight: 20 },
  follow: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  onPrimary: { color: colors.onPrimary },
  mark: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  markText: { ...type.heading, color: colors.slate },
  tabs: { flexDirection: 'row', width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 10, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  tab: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  tabText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  active: { color: colors.ink, fontWeight: '700' },
  underline: { position: 'absolute', bottom: 0, width: 44, height: 3, borderRadius: 2, backgroundColor: colors.primary },
});

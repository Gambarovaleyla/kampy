import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, Collection, errorMessage } from './api';
import { Button, ErrorMessage } from './components';
import { Thumbnail } from './Photos';
import { Sheet, SheetPage } from './ProfileLists';
import { colors, type } from './theme';
import { createToggle, publish, subscribe } from './timeline';

function Cover({ item, size }: { item?: Collection; size: number }) {
  return item?.image_key ? <Thumbnail imageKey={item.image_key} size={size} />
    : <View style={[s.cover, { width: size, height: size }]}><Ionicons name={item ? 'bookmark-outline' : 'albums-outline'} size={size / 2.4} color={colors.slate} /></View>;
}

/** Above the saved posts: all of them, or one collection. Nothing is shown on a server without collections. */
export function CollectionShelf({ rows, value, onRows, onChange }: {
  rows?: Collection[]; value?: string; onRows: (rows: Collection[]) => void; onChange: (id?: string) => void;
}) {
  const [editing, setEditing] = useState<'new' | Collection>();
  const active = useRef(true);
  const load = () => api.collections().then(next => { if (active.current) onRows(next); }, () => { /* The saved posts are there without it. */ });
  useEffect(() => {
    active.current = true;
    void load();
    const stop = subscribe(event => { if (event.type === 'collections') void load(); });
    return () => { active.current = false; stop(); };
  }, []);
  if (!rows) return null;
  const chosen = rows.find(row => row.id === value);
  const tile = (key: string, label: string, selected: boolean, cover: React.ReactNode, onPress: () => void) => <Pressable key={key} accessibilityRole="button"
    accessibilityState={{ selected }} onPress={onPress} style={({ pressed }) => [s.tile, pressed && s.faded]}>
    <View style={[s.frame, selected && s.chosen]}>{cover}</View>
    <Text style={[type.small, selected && s.strong]} numberOfLines={1}>{label}</Text>
  </Pressable>;
  return <View style={s.shelf}>
    {editing && <CollectionForm item={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)}
      removed={() => { setEditing(undefined); onChange(undefined); }} />}
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tiles}>
      {tile('all', 'Tümü', !chosen, <Cover size={64} />, () => onChange(undefined))}
      {rows.map(row => tile(row.id, row.name, row.id === value, <Cover item={row} size={64} />, () => onChange(row.id)))}
      {tile('new', 'Yeni', false, <View style={[s.cover, s.add]}><Ionicons name="add" size={26} color={colors.primary} /></View>, () => setEditing('new'))}
    </ScrollView>
    {chosen && <View style={s.title}>
      <Text style={[type.heading, s.main]} numberOfLines={1}>{chosen.name}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Koleksiyonu düzenle" hitSlop={8} onPress={() => setEditing(chosen)} style={s.edit}>
        <Ionicons name="ellipsis-horizontal" size={21} color={colors.muted} />
      </Pressable>
    </View>}
  </View>;
}

function CollectionForm({ item, close, removed }: { item?: Collection; close: () => void; removed: () => void }) {
  const [name, setName] = useState(item?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(work: () => Promise<unknown>, done: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
      publish({ type: 'collections' });
      done();
    } catch (e) {
      setError(errorMessage(e, 'Koleksiyon kaydedilemedi.'));
      setBusy(false);
    }
  }
  return <Sheet title={item ? 'Koleksiyonu düzenle' : 'Yeni koleksiyon'} close={close}>
    <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
      <TextInput style={s.input} value={name} onChangeText={setName} maxLength={40} autoFocus editable={!busy} accessibilityLabel="Koleksiyon adı"
        placeholder="Koleksiyon adı" placeholderTextColor={colors.subtle} />
      <ErrorMessage message={error} />
      <Button label="Kaydet" loading={busy} disabled={!name.trim() || name.trim() === item?.name} onPress={() => void run(() => api.saveCollection(name.trim(), item?.id), close)} />
      {item && <Pressable accessibilityRole="button" disabled={busy} style={s.remove} onPress={() => Alert.alert('Koleksiyon silinsin mi?', 'Gönderiler kaydedilenlerde kalır.', [
        { text: 'Vazgeç', style: 'cancel' }, { text: 'Sil', style: 'destructive', onPress: () => void run(() => api.deleteCollection(item.id), removed) },
      ])}><Text style={[type.label, { color: colors.danger }]}>Koleksiyonu sil</Text></Pressable>}
    </ScrollView>
  </Sheet>;
}

/** Chooses the collections of one post. It is the inside of a modal that the caller brings. */
export function CollectionPicker({ post, close }: { post: string; close: () => void }) {
  const [rows, setRows] = useState<Collection[]>();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    api.collections(post).then(next => { if (active.current) setRows(next); }, e => { if (active.current) setError(errorMessage(e, 'Koleksiyonlar yüklenemedi.')); });
    return () => { active.current = false; };
  }, [post]);

  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await work(); }
    catch (e) { if (active.current) setError(errorMessage(e, 'Koleksiyon kaydedilemedi.')); }
    finally {
      publish({ type: 'collections' });
      if (active.current) setBusy(false);
    }
  }
  const picks = useRef(createToggle((id, added) => api.collect(id, post, added),
    (id, added) => setRows(old => old?.map(row => row.id === id ? { ...row, added } : row)))).current;
  /** The tick changes at once. */
  async function put(id: string, added: boolean) {
    if (await picks.set(id, added)) publish({ type: 'patch', id: post, change: old => ({ ...old, saved: true }) });
  }
  function pick(row: Collection) {
    setError(null);
    put(row.id, !row.added).catch(e => {
      if (active.current) setError(errorMessage(e, 'Koleksiyon kaydedilemedi.'));
      else Alert.alert('Koleksiyon kaydedilemedi', errorMessage(e, 'Tekrar dene.'));
    }).finally(() => publish({ type: 'collections' }));
  }
  async function create() {
    const made = await api.saveCollection(name.trim());
    setName('');
    setRows((old = []) => [{ ...made, image_key: null, added: false }, ...old]);
    await put(made.id, true);
  }

  return <SheetPage title="Koleksiyona ekle" close={close}>
    <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
      <View style={s.line}>
        <TextInput style={[s.input, s.main]} value={name} onChangeText={setName} maxLength={40} editable={!busy && !!rows} accessibilityLabel="Yeni koleksiyonun adı"
          placeholder="Yeni koleksiyon" placeholderTextColor={colors.subtle} />
        <Button label="Ekle" disabled={!name.trim() || busy || !rows} onPress={() => void run(create)} />
      </View>
      <ErrorMessage message={error} />
      {!rows && !error && <ActivityIndicator color={colors.primary} />}
      {rows?.length === 0 && <Text style={type.bodyMuted}>Kaydettiğin gönderileri gruplamak için ilk koleksiyonuna bir ad ver.</Text>}
      {rows?.map(row => <Pressable key={row.id} accessibilityRole="checkbox" accessibilityState={{ checked: row.added }} accessibilityLabel={row.name}
        onPress={() => pick(row)} style={({ pressed }) => [s.line, pressed && s.faded]}>
        <Cover item={row} size={46} />
        <Text style={[type.label, s.main]} numberOfLines={1}>{row.name}</Text>
        <Ionicons name={row.added ? 'checkmark-circle' : 'ellipse-outline'} size={25} color={row.added ? colors.primary : colors.subtle} />
      </Pressable>)}
    </ScrollView>
  </SheetPage>;
}

const s = StyleSheet.create({
  main: { flex: 1 },
  faded: { opacity: 0.6 },
  strong: { fontWeight: '700', color: colors.ink },
  shelf: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  tiles: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12, gap: 10 },
  tile: { width: 72, alignItems: 'center', gap: 5 },
  frame: { padding: 2, borderRadius: 12, borderWidth: 2, borderColor: 'transparent' },
  chosen: { borderColor: colors.primary },
  cover: { borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  add: { width: 64, height: 64 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  edit: { width: 40, height: 32, alignItems: 'flex-end', justifyContent: 'center' },
  form: { padding: 16, gap: 14, width: '100%', maxWidth: 680, alignSelf: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50 },
  input: { ...type.field, backgroundColor: colors.background, paddingHorizontal: 16, borderRadius: 16, minHeight: 52 },
  remove: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});

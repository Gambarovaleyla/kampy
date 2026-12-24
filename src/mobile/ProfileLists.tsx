import React, { ReactElement, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, errorMessage, PeopleList, Person, Reply } from './api';
import { BackButton, Button, ErrorMessage } from './components';
import { Photo } from './Photos';
import { colors, type } from './theme';

export function Sheet({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return <Modal visible animationType="slide" onRequestClose={close}>
    <SafeAreaView style={s.flex}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.row}><BackButton onPress={close} /><Text style={type.heading}>{title}</Text></View>
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

function Pages<T extends { id: string }>({ fetchPage, render, empty, header, bottomSpace = 20, revision = 0 }: {
  fetchPage: (before?: string) => Promise<{ rows: T[]; has_more: boolean }>;
  render: (row: T) => ReactElement; empty: string; header?: ReactElement; bottomSpace?: number; revision?: number;
}) {
  const [rows, setRows] = useState<T[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  async function load(append = false) {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const page = await fetchPage(append ? rows[rows.length - 1]?.id : undefined);
      if (request.current !== id) return;
      setRows(append ? [...rows, ...page.rows] : page.rows);
      setMore(page.has_more);
    } catch (e) {
      if (request.current === id) setError(errorMessage(e, 'Liste yüklenemedi.'));
    } finally { if (request.current === id) setLoading(false); }
  }
  useEffect(() => { void load(); }, [revision]);
  return <FlatList style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace }} data={rows} keyExtractor={item => item.id} ListHeaderComponent={header}
    refreshing={loading && !!rows.length} onRefresh={() => void load()}
    renderItem={({ item }) => render(item)} keyboardShouldPersistTaps="handled"
    ListEmptyComponent={loading ? <ActivityIndicator color={colors.primary} style={s.pad} /> :
      <Text style={[type.bodyMuted, s.pad]}>{error ? '' : empty}</Text>}
    ListFooterComponent={error ? <View style={s.pad}><ErrorMessage message={error} />
      <Button label="Yenile" onPress={() => void load()} /></View> :
      more ? <Button variant="ghost" label="Daha fazla göster" loading={loading} onPress={() => void load(true)} /> : undefined} />;
}

export function People({ author, list, onProfile, bottomSpace }: { author: string; bottomSpace?: number; list: PeopleList; onProfile: (id: string) => void }) {
  const [revision, setRevision] = useState(0);
  const blocked = list === 'blocked';
  async function unblock(id: string) {
    try { await api.block(id, false); setRevision(v => v + 1); }
    catch (err) { Alert.alert('Engel kaldırılamadı', errorMessage(err, 'Tekrar dene.')); }
  }
  return <Pages<Person> bottomSpace={bottomSpace} revision={revision} empty={blocked ? 'Engellediğin hesap yok.' : 'Bu liste henüz boş.'}
    fetchPage={async before => {
      const result = await api.people(author, list, before);
      return { rows: result.people, has_more: result.has_more };
    }}
    render={item => <Pressable style={s.row} disabled={blocked} onPress={() => onProfile(item.id)}>
      <Photo name={item.display_name} imageKey={blocked ? null : item.avatar_key} />
      <View style={s.flex}>
        <Text style={type.label}>{item.display_name}</Text>
        {item.username && <Text style={type.small}>@{item.username}</Text>}
      </View>
      {blocked && <Button variant="secondary" label="Engeli kaldır" onPress={() => void unblock(item.id)} />}
    </Pressable>} />;
}

export function Replies({ target, header, onProfile, onThread, bottomSpace }: {
  target: { author: string } | { post_id: string }; header?: ReactElement; bottomSpace?: number;
  onProfile: (id: string) => void; onThread?: (id: string, text: string) => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  async function send() {
    if (!('post_id' in target) || busy || !text.trim()) return;
    setBusy(true);
    try {
      await api.reply(target.post_id, text.trim());
      setText('');
      setRevision(v => v + 1);
    } catch (err) { Alert.alert('Yanıt gönderilemedi', errorMessage(err, 'Tekrar dene.')); }
    finally { setBusy(false); }
  }
  return <>
    <Pages<Reply> bottomSpace={bottomSpace} header={header} revision={revision} empty="Henüz yanıt yok."
      fetchPage={async before => {
        const result = await api.replies(target, before);
        return { rows: result.replies, has_more: result.has_more };
      }}
      render={item => <View style={s.row}>
        <Pressable onPress={() => onProfile(item.author_id)}><Photo name={item.display_name} imageKey={item.avatar_key} /></Pressable>
        <View style={s.flex}>
          {onThread && <Pressable onPress={() => onThread(item.post_id, item.original)} style={s.quote}>
            <Text style={type.small} numberOfLines={2}>{item.original}</Text>
            <Text style={type.label}>Konuşmayı aç ›</Text>
          </Pressable>}
          <Text style={type.label} onPress={() => onProfile(item.author_id)}>{item.display_name}
            <Text style={type.small}> · {new Date(item.created_at).toLocaleDateString('tr-TR')}</Text>
          </Text>
          <Text style={type.body}>{item.body}</Text>
        </View>
      </View>} />
    {'post_id' in target && <View style={s.row}>
      <TextInput style={[type.body, s.reply]} placeholderTextColor={colors.subtle} placeholder="Yanıt yaz…" accessibilityLabel="Yanıt"
        editable={!busy} multiline maxLength={1000} value={text} onChangeText={setText} />
      <Button label="Gönder" loading={busy} disabled={!text.trim()} onPress={() => void send()} />
    </View>}
  </>;
}

export function Report({ id, close }: { id: string; close: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try { await api.report(id, reason.trim()); close(); Alert.alert('Şikâyetin alındı'); }
    catch (e) { Alert.alert('Şikâyet gönderilemedi', errorMessage(e, 'Tekrar dene.')); }
    finally { setBusy(false); }
  }
  return <Sheet title="Hesabı şikâyet et" close={close}>
    <View style={s.pad}>
      <Text style={type.label}>Bu hesabı neden şikâyet ediyorsun?</Text>
      <TextInput multiline maxLength={500} value={reason} onChangeText={setReason} style={[type.body, s.input]}
        placeholder="Ne olduğunu kısaca anlat…" accessibilityLabel="Şikâyet nedeni" />
      <Button label="Şikâyeti gönder" disabled={reason.trim().length < 3} loading={busy} onPress={() => void send()} />
    </View>
  </Sheet>;
}

const s = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.surface },
  list: { flex: 1, backgroundColor: colors.surface, width: '100%', maxWidth: 680, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomColor: colors.hairline, borderBottomWidth: 1 },
  pad: { padding: 18, gap: 12 },
  quote: { borderRadius: 12, padding: 14, backgroundColor: colors.background, borderLeftWidth: 3, borderLeftColor: colors.primary, marginBottom: 8 },
  reply: { flex: 1, minHeight: 48, maxHeight: 110, borderRadius: 16, backgroundColor: colors.background, padding: 12 },
  input: { borderRadius: 16, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, padding: 12, height: 130, textAlignVertical: 'top' },
});

import React, { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, errorMessage, Person, Shared, User } from './api';
import { Button, ErrorMessage } from './components';
import { Photo } from './Photos';
import { Pages, SheetPage } from './ProfileLists';
import { colors, type } from './theme';

/** Sends a post or an event to people of the campus: the latest chats first, then everyone the student follows. */
export function SendSheet({ shared, me, close }: { shared: Shared; me: User; close: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string>();
  const [sent, setSent] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const working = useRef(false);

  async function fetchPage(before?: string) {
    const [chats, following] = await Promise.all([before ? undefined : api.conversations(), api.people(me.id, 'following', before)]);
    const recent = chats?.conversations.map(chat => chat.person) ?? [];
    return { rows: [...recent, ...following.people.filter(person => !recent.some(row => row.id === person.id))],
      has_more: following.has_more, cursor: following.people[following.people.length - 1]?.id };
  }
  async function send(person: Person) {
    if (working.current) return;
    working.current = true;
    setBusy(person.id);
    setError(null);
    try {
      await api.sendMessage(person.id, note.trim(), shared);
      setSent(old => [...old, person.id]);
    } catch (e) { setError(errorMessage(e, 'Gönderilemedi. Tekrar dene.')); }
    finally { working.current = false; setBusy(undefined); }
  }

  return <SheetPage title="Mesajla gönder" close={close}>
    <View style={s.top}>
      <TextInput accessibilityLabel="Not" placeholder="Not ekle (isteğe bağlı)" placeholderTextColor={colors.subtle} selectionColor={colors.primary} value={note} maxLength={2000}
        onChangeText={setNote} style={[type.body, s.note]} />
      <ErrorMessage message={error} />
    </View>
    <Pages<Person> fetchPage={fetchPage} empty="Sohbetlerin ve takip ettiğin kişiler burada görünür." render={person => <View style={s.row}>
      <Photo name={person.display_name} imageKey={person.avatar_key} />
      <View style={s.main}>
        <Text style={type.label} numberOfLines={1}>{person.display_name}</Text>
        {!!person.username && <Text style={type.small} numberOfLines={1}>@{person.username}</Text>}
      </View>
      {busy === person.id ? <ActivityIndicator color={colors.primary} style={s.wait} />
        : sent.includes(person.id) ? <Text style={type.small}>Gönderildi</Text>
        : <Button label="Gönder" variant="secondary" disabled={!!busy} onPress={() => void send(person)} />}
    </View>} />
  </SheetPage>;
}

const s = StyleSheet.create({
  main: { flex: 1 },
  top: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  note: { minHeight: 46, borderRadius: 23, paddingHorizontal: 18, backgroundColor: colors.background },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  wait: { width: 60 },
});

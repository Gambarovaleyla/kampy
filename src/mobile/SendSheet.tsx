import React, { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, ChatWith, errorMessage, Person, Shared, User } from './api';
import { isClub } from './campusLife';
import { chatKey, chatTo } from './chat';
import { Button, ErrorMessage } from './components';
import { Photo } from './Photos';
import { Pages, SheetPage } from './ProfileLists';
import { colors, type } from './theme';

type Row = { id: string; chat: ChatWith };
const personRow = (person: Person): Row => ({ id: person.id, chat: { person } });

/** Sends a post or an event to the groups of the reader's clubs and to people of the campus: the latest chats first, then everyone the student follows. A club has its group only. */
export function SendSheet({ shared, me, close }: { shared: Shared; me: User; close: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string>();
  const [sent, setSent] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const working = useRef(false);

  async function fetchPage(before?: string) {
    const [chats, following] = await Promise.all([before ? undefined : api.conversations(), isClub(me) ? { people: [], has_more: false } : api.people(me.id, 'following', before)]);
    const groups = (chats?.groups ?? []).map(({ club }): Row => ({ id: chatKey({ club }), chat: { club } }));
    const recent = isClub(me) ? [] : chats?.conversations.map(chat => personRow(chat.person)) ?? [];
    return { rows: [...groups, ...recent, ...following.people.filter(person => !recent.some(row => row.id === person.id)).map(personRow)],
      has_more: following.has_more, cursor: following.people[following.people.length - 1]?.id };
  }
  async function send({ id, chat }: Row) {
    if (working.current) return;
    working.current = true;
    setBusy(id);
    setError(null);
    try {
      await api.sendMessage(chatTo(chat), note.trim(), shared);
      setSent(old => [...old, id]);
    } catch (e) { setError(errorMessage(e, 'Gönderilemedi. Tekrar dene.')); }
    finally { working.current = false; setBusy(undefined); }
  }

  return <SheetPage title="Mesajla gönder" close={close}>
    <View style={s.top}>
      <TextInput accessibilityLabel="Not" placeholder="Not ekle (isteğe bağlı)" placeholderTextColor={colors.subtle} selectionColor={colors.primary} value={note} maxLength={2000}
        onChangeText={setNote} style={s.note} />
      <ErrorMessage message={error} />
    </View>
    <Pages<Row> fetchPage={fetchPage} empty={isClub(me) ? 'Kulübünün grubu burada görünür.' : 'Sohbetlerin ve takip ettiğin kişiler burada görünür.'} render={row => <View style={s.row}>
      <Photo name={row.chat.club ? row.chat.club.name : row.chat.person.display_name} imageKey={row.chat.club ? row.chat.club.image_key : row.chat.person.avatar_key} />
      <View style={s.main}>
        <Text style={type.label} numberOfLines={1}>{row.chat.club ? row.chat.club.name : row.chat.person.display_name}</Text>
        {row.chat.club ? <Text style={type.small}>Kulüp grubu</Text> : !!row.chat.person.username && <Text style={type.small} numberOfLines={1}>@{row.chat.person.username}</Text>}
      </View>
      {busy === row.id ? <ActivityIndicator color={colors.primary} style={s.wait} />
        : sent.includes(row.id) ? <Text style={type.small}>Gönderildi</Text>
        : <Button label="Gönder" variant="secondary" disabled={!!busy} onPress={() => void send(row)} />}
    </View>} />
  </SheetPage>;
}

const s = StyleSheet.create({
  main: { flex: 1 },
  top: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  note: { ...type.field, minHeight: 46, borderRadius: 23, paddingHorizontal: 18, backgroundColor: colors.background },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  wait: { width: 60 },
});

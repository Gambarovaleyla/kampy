import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, ApiError, Conversation, errorMessage, Message, Person, User } from './api';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { dayLabel, endsGroup, mergeChats, mergeMessages, pollDelay } from './chat';
import { BackButton, Button, EmptyState, ErrorMessage } from './components';
import { Photo } from './Photos';
import { People, ReportForm, SheetPage } from './ProfileLists';
import { openChat } from './push';
import { dismissChatNotifications } from './pushNotifications';
import { relativeTime } from './profileTools';
import { colors, type } from './theme';

function sessionLost(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.code === 'student_verification_required' || error.code === 'email_verification_required');
}

function chatError(error: unknown, fallback: string) {
  return error instanceof ApiError && error.code === 'not_found' ? 'Mesajlaşma sunucuda henüz açılmadı.' : errorMessage(error, fallback);
}

/** The parent keeps the rows, so coming back to the tab shows them at once. */
export function Conversations({ rows, onRows, revision, bottomSpace, onOpen, onNew, onSessionChanged }: {
  rows?: Conversation[]; onRows: (change: (old?: Conversation[]) => Conversation[]) => void; revision: number; bottomSpace: number;
  onOpen: (person: Person) => void; onNew: () => void; onSessionChanged: () => void;
}) {
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<'refresh' | 'more'>();
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  async function load(kind?: 'refresh' | 'more') {
    const id = ++request.current;
    setBusy(kind);
    try {
      const page = await api.conversations(kind === 'more' ? rows?.[rows.length - 1]?.last.id : undefined);
      if (id !== request.current) return;
      onRows((old = []) => kind === 'more'
        ? [...old, ...page.conversations.filter(row => !old.some(item => item.person.id === row.person.id))]
        : mergeChats(old, page.conversations, page.has_more));
      // A silent refresh of the first page says nothing about the chats further down.
      if (kind === 'more' || !page.has_more || !rows || rows.length <= page.conversations.length) setMore(page.has_more);
      setError(null);
    } catch (e) {
      if (id !== request.current) return;
      if (sessionLost(e)) onSessionChanged();
      setError(chatError(e, 'Mesajlar yüklenemedi.'));
    } finally { if (id === request.current) setBusy(undefined); }
  }
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    void latest.current();
    const timer = setInterval(() => { if (AppState.currentState === 'active') void latest.current(); }, 15000);
    return () => { clearInterval(timer); request.current++; };
  }, [revision]);

  return <FlatList style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace, flexGrow: 1 }} data={rows ?? []} keyExtractor={item => item.person.id}
    refreshing={busy === 'refresh'} onRefresh={() => void load('refresh')}
    ListHeaderComponent={error ? <View style={s.pad}><ErrorMessage message={error} />
      <Button label="Yenile" variant="secondary" onPress={() => void load('refresh')} /></View> : undefined}
    ListEmptyComponent={rows ? <EmptyState icon="chatbubbles-outline" title="Henüz mesajın yok" description="Kampüsünden birine yazarak başlayabilirsin.">
      <Button label="Yeni mesaj" onPress={onNew} />
    </EmptyState> : error ? undefined : <ActivityIndicator color={colors.primary} style={s.pad} />}
    ListFooterComponent={more ? <Button variant="ghost" label="Daha fazla göster" loading={busy === 'more'} onPress={() => void load('more')} /> : undefined}
    renderItem={({ item: { person, last, unread_count } }) => {
      const text = (last.mine ? 'Sen: ' : '') + (last.removed ? 'Mesaj silindi' : last.body);
      const unread = unread_count > 0;
      return <Pressable accessibilityRole="button" onPress={() => onOpen(person)} style={({ pressed }) => [s.chat, pressed && s.pressed]}
        accessibilityLabel={`${person.display_name}, ${text}, ${relativeTime(last.created_at)}${unread ? `, ${unread_count} okunmamış` : ''}`}>
        <Photo name={person.display_name} imageKey={person.avatar_key} size={50} />
        <View style={s.main}>
          <View style={s.line}>
            <Text style={[type.label, s.name]} numberOfLines={1}>{person.display_name}</Text>
            <Text style={type.small}>{relativeTime(last.created_at)}</Text>
          </View>
          <View style={s.line}>
            <Text style={[type.bodyMuted, s.main, unread && s.fresh]} numberOfLines={1}>{text}</Text>
            {unread && <View style={s.count}><Text style={s.countText} maxFontSizeMultiplier={1.2}>{unread_count > 99 ? '99+' : unread_count}</Text></View>}
          </View>
        </View>
      </Pressable>;
    }} />;
}

type ChatProps = {
  user: User; close: () => void; onProfile: (id: string) => void; onUnread: (count: number) => void; onBlocked: () => void; onSessionChanged: () => void;
};

/** One modal holds the list of people and the chat: iOS may not open a second modal while the first one is still closing. */
export function MessageSheet({ start, ...props }: ChatProps & { start?: Person }) {
  const [person, setPerson] = useState(start);
  // A tapped notification can ask for another chat while this one is open.
  useEffect(() => { if (start) setPerson(start); }, [start]);
  return <Modal visible animationType="slide" onRequestClose={props.close}>
    {person ? <Chat key={person.id} person={person} {...props} /> : <SheetPage title="Yeni mesaj" close={props.close}>
      <People author={props.user.id} list="following" onProfile={(_, picked) => setPerson(picked)}
        empty="Takip ettiğin kişiler burada görünür. Başka birine yazmak için profilindeki Mesaj düğmesini kullan." />
    </SheetPage>}
  </Modal>;
}

function Chat({ person, close, onProfile, onUnread, onBlocked, onSessionChanged }: ChatProps & { person: Person }) {
  const [rows, setRows] = useState<Message[]>();
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState<string>();
  const [older, setOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<'chat' | Message>();
  const [report, setReport] = useState<{ message?: string }>();
  const mounted = useRef(true);
  const activity = useRef(Date.now());
  const shown = useRef<Message[]>([]);

  function show(next: Message[]) {
    if (next[0]?.id !== shown.current[0]?.id) activity.current = Date.now();
    shown.current = next;
    setRows(next);
  }

  function failed(e: unknown, fallback: string) {
    if (!mounted.current) return;
    if (sessionLost(e)) onSessionChanged();
    setError(chatError(e, fallback));
  }

  async function load() {
    try {
      const page = await api.messages(person.id);
      if (!mounted.current) return;
      const next = mergeMessages(shown.current, page.messages, page.has_more);
      if (next.length <= page.messages.length) setMore(page.has_more);
      show(next);
      setOpen(page.can_message);
      setError(null);
    } catch (e) { failed(e, 'Mesajlar yüklenemedi.'); }
  }

  async function loadOlder() {
    const last = shown.current[shown.current.length - 1];
    if (!more || older || !last) return;
    setOlder(true);
    try {
      const page = await api.messages(person.id, last.id);
      if (!mounted.current) return;
      show([...shown.current, ...page.messages.filter(row => !shown.current.some(item => item.id === row.id))]);
      setMore(page.has_more);
    } catch (e) { failed(e, 'Eski mesajlar yüklenemedi.'); }
    finally { if (mounted.current) setOlder(false); }
  }

  useEffect(() => {
    mounted.current = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (AppState.currentState === 'active') await load();
      if (mounted.current) timer = setTimeout(() => void poll(), pollDelay(Date.now() - activity.current));
    }
    void poll();
    openChat.id = person.id;
    return () => {
      mounted.current = false;
      clearTimeout(timer);
      if (openChat.id === person.id) openChat.id = undefined;
    };
  }, [person.id]);

  const received = rows?.find(row => !row.mine)?.id;
  useEffect(() => {
    if (!received) return;
    void api.readMessages(person.id, received).then(onUnread).catch(() => { /* Stays unread and is tried again next time. */ });
    void dismissChatNotifications(person.id);
  }, [received]);

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(body);
    setText('');
    setError(null);
    try {
      const message = await api.sendMessage(person.id, body);
      if (mounted.current) show(mergeMessages(shown.current, [message], false));
    } catch (e) {
      if (!mounted.current) return;
      // After a timeout the message may have arrived, so the list is read again before the text is offered once more.
      if (e instanceof ApiError && e.code === 'request_timeout') await load();
      setText(typed => typed ? body + '\n' + typed : body);
      failed(e, 'Mesaj gönderilemedi.');
    } finally { if (mounted.current) setSending(undefined); }
  }

  async function remove(message: Message) {
    try {
      await api.deleteMessage(message.id);
      show(shown.current.map(row => row.id === message.id ? { ...row, body: null, removed: true } : row));
    } catch (e) { failed(e, 'Mesaj silinemedi.'); }
  }

  function confirm(title: string, detail: string, label: string, action: () => void) {
    Alert.alert(title, detail, [{ text: 'Vazgeç', style: 'cancel' }, { text: label, style: 'destructive', onPress: action }]);
  }

  async function clear() {
    try { onUnread(await api.clearChat(person.id)); close(); }
    catch (e) { failed(e, 'Sohbet silinemedi.'); }
  }

  async function block() {
    try { await api.block(person.id, true); onBlocked(); }
    catch (e) { failed(e, 'Hesap engellenemedi.'); }
  }

  const dismiss = () => { setMenu(undefined); setReport(undefined); };
  const chosen = menu === 'chat' ? undefined : menu;
  return <SafeAreaView style={s.page}>
    {(menu || report) && <MenuModal close={dismiss}>
      {report ? <SheetPage title={report.message ? 'Mesajı şikâyet et' : 'Hesabı şikâyet et'} close={dismiss}>
        <ReportForm id={report.message ?? person.id} message={!!report.message} close={dismiss} />
      </SheetPage> : <MenuPanel close={dismiss}>
        {chosen ? <>
          <Option icon="copy-outline" label="Kopyala" onPress={() => { dismiss(); void Clipboard.setStringAsync(chosen.body ?? '').catch(() => Alert.alert('Mesaj kopyalanamadı')); }} />
          {chosen.mine ? <Option icon="trash-outline" label="Mesajı sil" note="İkinizin sohbetinden de kaldırılır." danger
            onPress={() => { dismiss(); void remove(chosen); }} />
            : <Option icon="flag-outline" label="Mesajı şikâyet et" danger onPress={() => setReport({ message: chosen.id })} />}
        </> : <>
          <Option icon="person-outline" label="Profili gör" onPress={() => onProfile(person.id)} />
          <Option icon="trash-outline" label="Sohbeti sil" onPress={() => confirm('Sohbet silinsin mi?',
            'Mesajlar yalnızca senin listenden kaldırılır. Karşıdaki kişi görmeye devam eder.', 'Sil', () => void clear())} />
          <Option icon="flag-outline" label="Hesabı şikâyet et" danger onPress={() => setReport({})} />
          <Option icon="ban-outline" label="Engelle" danger onPress={() => confirm('Hesabı engelle?',
            'Birbirinize yazamayacak ve paylaşımlarınızı göremeyeceksiniz. Karşılıklı takipler kaldırılacak.', 'Engelle', () => void block())} />
        </>}
      </MenuPanel>}
    </MenuModal>}
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.header}>
        <BackButton onPress={close} />
        <Pressable accessibilityRole="button" accessibilityLabel={person.display_name + ' profili'} style={s.person} onPress={() => onProfile(person.id)}>
          <Photo name={person.display_name} imageKey={person.avatar_key} size={36} />
          <View style={s.main}>
            <Text style={[type.label, s.name]} numberOfLines={1}>{person.display_name}</Text>
            {person.username && <Text style={type.small} numberOfLines={1}>@{person.username}</Text>}
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Sohbet seçenekleri" style={s.more} onPress={() => setMenu('chat')}>
          <Ionicons name="ellipsis-horizontal" size={22} color={colors.navy} />
        </Pressable>
      </View>
      {rows?.length || sending ? <FlatList inverted style={s.page} contentContainerStyle={s.rows} data={rows ?? []} keyExtractor={item => item.id}
        keyboardShouldPersistTaps="handled" onEndReached={() => void loadOlder()} onEndReachedThreshold={0.4}
        ListHeaderComponent={sending ? <View style={[s.bubble, s.mine, s.pending]}><Text style={type.body}>{sending}</Text></View> : undefined}
        ListFooterComponent={older ? <ActivityIndicator color={colors.primary} style={s.pad} /> : undefined}
        renderItem={({ item, index }) => {
          const previous = rows?.[index + 1];
          const day = dayLabel(item.created_at);
          const time = new Date(item.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
          return <View>
            {(previous ? dayLabel(previous.created_at) !== day : !more) && <Text style={s.day}>{day}</Text>}
            <Pressable disabled={item.removed} onLongPress={() => setMenu(item)} delayLongPress={300}
              accessibilityLabel={`${item.mine ? 'Sen' : person.display_name}: ${item.removed ? 'Mesaj silindi' : item.body}, ${time}`}
              accessibilityHint={item.removed ? undefined : 'Seçenekler için basılı tut'} accessibilityActions={item.removed ? undefined : [{ name: 'longpress', label: 'Seçenekler' }]}
              onAccessibilityAction={() => setMenu(item)}
              style={({ pressed }) => [s.bubble, item.mine ? s.mine : s.theirs, pressed && s.pending]}>
              <Text style={item.removed ? [type.bodyMuted, s.removed] : type.body}>{item.removed ? 'Mesaj silindi' : item.body}</Text>
            </Pressable>
            {endsGroup(item, rows?.[index - 1]) && <Text style={[type.small, s.time, item.mine && s.timeMine]}>{time}</Text>}
          </View>;
        }} /> : <View style={[s.page, s.empty]}>
        {rows ? <>
          <Photo name={person.display_name} imageKey={person.avatar_key} size={76} />
          <Text style={type.heading}>{person.display_name}</Text>
          {open && <Text style={type.bodyMuted}>İlk mesajı sen yaz.</Text>}
        </> : !error && <ActivityIndicator color={colors.primary} />}
      </View>}
      {error && <View style={s.error}><ErrorMessage message={error} /></View>}
      {open ? <View style={s.write}>
        <TextInput value={text} onChangeText={setText} multiline maxLength={2000} editable={!!rows} style={[type.body, s.input]}
          placeholder="Mesaj yaz" placeholderTextColor={colors.subtle} accessibilityLabel="Mesaj" selectionColor={colors.primary} />
        <Pressable accessibilityRole="button" accessibilityLabel="Gönder" accessibilityState={{ disabled: !text.trim() || !!sending }}
          disabled={!text.trim() || !!sending} onPress={() => void send()} style={[s.send, (!text.trim() || !!sending) && s.idle]}>
          <Ionicons name="arrow-up" size={22} color={colors.onPrimary} />
        </Pressable>
      </View> : <Text style={[type.bodyMuted, s.closed]}>Bu kişi mesaj almayı sınırlandırmış.</Text>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  pad: { padding: 18, gap: 12 },
  main: { flex: 1 },
  chat: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  pressed: { backgroundColor: colors.tint },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 16, lineHeight: 21 },
  fresh: { color: colors.ink, fontWeight: '600' },
  count: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: colors.onPrimary },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  rows: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 12 },
  day: { ...type.small, textAlign: 'center', marginVertical: 12 },
  bubble: { maxWidth: '80%', marginTop: 3, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.tint, borderBottomRightRadius: 6 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 6 },
  pending: { opacity: 0.6 },
  removed: { fontStyle: 'italic' },
  time: { marginTop: 3, marginBottom: 8, marginHorizontal: 6 },
  timeMine: { textAlign: 'right' },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 },
  error: { paddingHorizontal: 14, paddingTop: 8 },
  write: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.hairline },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, backgroundColor: colors.background, paddingHorizontal: 16, paddingVertical: 10 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  idle: { opacity: 0.4 },
  closed: { textAlign: 'center', padding: 18, borderTopWidth: 1, borderTopColor: colors.hairline },
});

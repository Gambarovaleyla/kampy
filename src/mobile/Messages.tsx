import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, ApiError, ChatWith, ClubGroup, Conversation, errorMessage, GroupChat, GroupPage, Message, MuteHours, Person, User } from './api';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { dayTitle, eventLook } from './campusLife';
import { chatKey, chatRows, chatTo, dayLabel, endsGroup, mergeChats, mergeMessages, pollDelay, seen, startsGroup, summary, withRemoved, withRestored } from './chat';
import { GroupInfo } from './GroupInfo';
import { BackButton, Button, EmptyState, ErrorMessage } from './components';
import { useReconnect } from './ConnectionBar';
import { EventById } from './EventCard';
import { clock, Poster } from './EventPoster';
import { Photo, PhotoPreviews, pickPhotos, Thumbnail } from './Photos';
import { People, ReportForm, SheetPage } from './ProfileLists';
import { openChat } from './push';
import { dismissChatNotifications } from './pushNotifications';
import { relativeTime } from './profileTools';
import { ListSkeleton } from './Skeleton';
import { OpenPost, PostDetail } from './SocialScreen';
import { colors, type } from './theme';

function sessionLost(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.code === 'student_verification_required' || error.code === 'email_verification_required');
}

function chatError(error: unknown, fallback: string) {
  return error instanceof ApiError && error.code === 'not_found' ? 'Mesajlaşma sunucuda henüz açılmadı.' : errorMessage(error, fallback);
}

type ListProps = {
  rows?: Conversation[]; onRows: (change: (old?: Conversation[]) => Conversation[]) => void; revision: number; bottomSpace: number;
  /** The clubs of the reader stand between the chats. */
  groups?: GroupChat[]; onGroups?: (groups: GroupChat[]) => void;
  /** Missing for a club, which only writes in its group. */
  onNew?: () => void; onOpen: (chat: ChatWith) => void; onSessionChanged: () => void;
};

/** The parent keeps the rows, so coming back to the tab shows them at once. The requests of strangers have a list of their own. */
export function Conversations(props: ListProps) {
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState<Conversation[]>();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!asking) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setAsking(false); return true; });
    return () => back.remove();
  }, [asking]);
  if (asking) return <ChatList key="requests" {...props} groups={undefined} onGroups={undefined} requests rows={asked} onRows={setAsked} onCount={setCount} top={<View>
    <View style={s.header}><BackButton onPress={() => setAsking(false)} /><Text style={type.heading} accessibilityRole="header">Mesaj istekleri</Text></View>
    <Text style={[type.small, s.pad]}>Takip etmediğin kişilerin ilk mesajları burada bekler. Kabul edene kadar okuduğunu göremezler.</Text>
  </View>} />;
  return <ChatList key="chats" {...props} onCount={setCount} top={count > 0 ? <Pressable accessibilityRole="button" onPress={() => setAsking(true)}
    accessibilityLabel={'Mesaj istekleri, ' + count} style={({ pressed }) => [s.chat, pressed && s.pressed]}>
    <View style={s.requests}><Ionicons name="mail-unread-outline" size={23} color={colors.primary} /></View>
    <View style={s.main}>
      <Text style={[type.label, s.title]}>Mesaj istekleri</Text>
      <Text style={type.bodyMuted}>{count} kişi sana yazmak istiyor</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
  </Pressable> : undefined} />;
}

function ChatList({ rows, onRows, groups, onGroups, revision, bottomSpace, onOpen, onNew, onSessionChanged, requests = false, top, onCount }: ListProps & {
  requests?: boolean; top?: React.ReactElement; onCount: (count: number) => void;
}) {
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<'refresh' | 'more'>();
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  async function load(kind?: 'refresh' | 'more') {
    const id = ++request.current;
    setBusy(kind);
    try {
      const page = await api.conversations(kind === 'more' ? rows?.[rows.length - 1]?.last.id : undefined, requests);
      if (id !== request.current) return;
      onCount(page.requests ?? 0);
      if (kind !== 'more') onGroups?.(page.groups ?? []);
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
  useReconnect(() => void load());
  useEffect(() => {
    void latest.current();
    const timer = setInterval(() => { if (AppState.currentState === 'active') void latest.current(); }, 15000);
    return () => { clearInterval(timer); request.current++; };
  }, [revision]);

  return <FlatList style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace, flexGrow: 1 }} data={rows ? chatRows(groups ?? [], rows) : []} keyExtractor={item => item.key}
    refreshing={busy === 'refresh'} onRefresh={() => void load('refresh')}
    ListHeaderComponent={<>{top}{error && <View style={s.pad}><ErrorMessage message={error} />
      <Button label="Yenile" variant="secondary" onPress={() => void load('refresh')} /></View>}</>}
    ListEmptyComponent={rows ? requests ? <EmptyState icon="mail-open-outline" title="Bekleyen istek yok" /> : <EmptyState icon="chatbubbles-outline" title="Henüz mesajın yok" description={onNew ? 'Kampüsünden birine yazarak başlayabilirsin.' : 'Kulübünün grubu burada görünür.'}>
      {onNew && <Button label="Yeni mesaj" onPress={onNew} />}
    </EmptyState> : error ? undefined : <ListSkeleton />}
    ListFooterComponent={more ? <Button variant="ghost" label="Daha fazla göster" loading={busy === 'more'} onPress={() => void load('more')} /> : undefined}
    renderItem={({ item: { with: chat, name, imageKey, text, at, unread: unread_count, muted } }) => {
      const unread = unread_count > 0;
      return <Pressable accessibilityRole="button" onPress={() => onOpen(chat)} style={({ pressed }) => [s.chat, pressed && s.pressed]}
        accessibilityLabel={`${name}${chat.club ? ', kulüp grubu' : ''}, ${text}, ${relativeTime(at)}${unread ? `, ${unread_count} okunmamış` : ''}${muted ? ', sessizde' : ''}`}>
        <Photo name={name} imageKey={imageKey} size={50} />
        <View style={s.main}>
          <View style={s.line}>
            <Text style={[type.label, s.name]} numberOfLines={1}>{name}</Text>
            {muted && <Ionicons name="notifications-off-outline" size={15} color={colors.subtle} />}
            <Text style={type.small}>{relativeTime(at)}</Text>
          </View>
          <View style={s.line}>
            <Text style={[type.bodyMuted, s.main, unread && s.fresh]} numberOfLines={1}>{text}</Text>
            {unread && <View style={[s.count, muted && s.quiet]}><Text style={s.countText} maxFontSizeMultiplier={1.2}>{unread_count > 99 ? '99+' : unread_count}</Text></View>}
          </View>
        </View>
      </Pressable>;
    }} />;
}

type ChatProps = {
  user: User; close: () => void; onProfile: (id: string) => void; onUnread: (count: number) => void; onBlocked: () => void; onSessionChanged: () => void;
  /** Opens the page of the club from its group. */
  onClub: (club: ClubGroup) => void;
};

/** One modal holds the list of people and the chat: iOS may not open a second modal while the first one is still closing. */
export function MessageSheet({ start, ...props }: ChatProps & { start?: ChatWith }) {
  const [chat, setChat] = useState(start);
  // A tapped notification can ask for another chat while this one is open.
  useEffect(() => { if (start) setChat(start); }, [start]);
  return <Modal visible animationType="slide" onRequestClose={props.close}>
    {chat ? <Chat key={chatKey(chat)} chat={chat} {...props} /> : <SheetPage title="Yeni mesaj" close={props.close}>
      <People author={props.user.id} list="following" onProfile={(_, person) => setChat({ person })}
        empty="Takip ettiğin kişiler burada görünür. Başka birine yazmak için profilindeki Mesaj düğmesini kullan." />
    </SheetPage>}
  </Modal>;
}

type Draft = { body: string; images: string[]; answer?: Message };

function Chat({ user, chat, close, onProfile, onClub, onUnread, onBlocked, onSessionChanged }: ChatProps & { chat: ChatWith }) {
  const { person, club } = chat;
  const key = chatKey(chat);
  const to = chatTo(chat);
  /** The group as the server last described it: its photo may have changed since the list was loaded. */
  const [group, setGroup] = useState<Pick<GroupPage['group'], 'image_key' | 'members'>>();
  const [info, setInfo] = useState(false);
  const name = club ? club.name : person.display_name;
  const imageKey = club ? (group ?? club).image_key : person.avatar_key;
  const members = group?.members;
  const [rows, setRows] = useState<Message[]>();
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(true);
  const [text, setText] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [answer, setAnswer] = useState<Message>();
  const [picking, setPicking] = useState(false);
  /** Undefined until the server says that it knows more than text. */
  const [readId, setReadId] = useState<string>();
  const [detail, setDetail] = useState<{ id: string } & Parameters<OpenPost>[1]>();
  const openPost: OpenPost = (id, options) => setDetail({ id, ...options });
  const [event, setEvent] = useState<string>();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [sending, setSending] = useState<Draft>();
  const [older, setOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<'chat' | 'mute' | Message>();
  /** This reader has not accepted the chat, or the other one has not. Undefined on servers without requests. */
  const [request, setRequest] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [muted, setMuted] = useState<boolean>();
  // While a choice is being sent, the regular load does not know it yet.
  const choosing = useRef(0);
  const choices = useRef(0);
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
    // Someone who left the club, or was taken out, sees nothing of it any more.
    if (e instanceof ApiError && e.code === 'club_chat_denied') {
      show([]);
      setMore(false);
      setOpen(false);
    }
    setError(chatError(e, fallback));
  }

  async function load() {
    const chosenBefore = choices.current;
    try {
      const page = await api.messages(to);
      if (!mounted.current) return;
      const next = mergeMessages(shown.current, page.messages, page.has_more);
      if (next.length <= page.messages.length) setMore(page.has_more);
      show(next);
      setOpen(page.can_message);
      setGroup(page.group);
      setReadId(page.read_id);
      if (!choosing.current && chosenBefore === choices.current) {
        setRequest(!!page.request);
        setMuted(page.muted);
      }
      setWaiting(!!page.waiting);
      setError(null);
    } catch (e) { failed(e, 'Mesajlar yüklenemedi.'); }
  }

  async function loadOlder() {
    const last = shown.current[shown.current.length - 1];
    if (!more || older || !last) return;
    setOlder(true);
    try {
      const page = await api.messages(to, last.id);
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
    openChat.id = key;
    return () => {
      mounted.current = false;
      clearTimeout(timer);
      if (openChat.id === key) openChat.id = undefined;
    };
  }, [key]);

  useReconnect(() => void load());

  const received = rows?.find(row => !row.mine)?.id;
  useEffect(() => {
    if (!received) return;
    void api.readMessages(to, received).then(onUnread).catch(() => { /* Stays unread and is tried again next time. */ });
    void dismissChatNotifications(key);
  }, [received]);

  async function send() {
    const body = text.trim();
    if ((!body && !images.length) || sending) return;
    const draft = { body, images, answer };
    setSending(draft);
    setText('');
    setImages([]);
    setAnswer(undefined);
    setError(null);
    try {
      const message = await api.sendMessage(to, body, readId === undefined ? undefined : { image: images[0], reply_to: answer?.id });
      if (mounted.current) show(mergeMessages(shown.current, [message], false));
    } catch (e) {
      if (!mounted.current) return;
      // After a timeout the message may have arrived, so the list is read again before the text is offered once more.
      if (e instanceof ApiError && e.code === 'request_timeout') await load();
      setText(typed => typed && body ? body + '\n' + typed : typed || body);
      setImages(chosen => chosen.length ? chosen : draft.images);
      setAnswer(chosen => chosen ?? draft.answer);
      failed(e, 'Mesaj gönderilemedi.');
    } finally { if (mounted.current) setSending(undefined); }
  }

  async function remove(message: Message) {
    const before = shown.current;
    show(withRemoved(before, message.id));
    setAnswer(chosen => chosen?.id === message.id ? undefined : chosen);
    try { await api.deleteMessage(message.id); }
    catch (e) {
      if (mounted.current) show(withRestored(shown.current, before, message.id));
      failed(e, 'Mesaj silinemedi.');
    }
  }

  function confirm(title: string, detail: string, label: string, action: () => void) {
    Alert.alert(title, detail, [{ text: 'Vazgeç', style: 'cancel' }, { text: label, style: 'destructive', onPress: action }]);
  }

  async function clear() {
    try { onUnread(await api.clearChat(to)); close(); }
    catch (e) { failed(e, 'Sohbet silinemedi.'); }
  }

  /** Shows a choice about this chat at once and takes it back when it could not be saved. */
  async function choose(show: () => void, send: () => Promise<number>, back: () => void, fallback: string) {
    choosing.current++;
    choices.current++;
    show();
    try { onUnread(await send()); }
    catch (e) {
      if (mounted.current) back();
      failed(e, fallback);
    } finally { choosing.current--; }
  }
  const accept = () => person && choose(() => setRequest(false), () => api.acceptChat(person.id), () => setRequest(true), 'İstek kabul edilemedi.');

  async function mute(hours: MuteHours) {
    dismiss();
    await choose(() => setMuted(hours !== 0), async () => (await api.muteChat(to, hours)).unread_messages, () => setMuted(muted), 'Bildirim ayarı kaydedilemedi.');
  }

  const askBlock = () => confirm('Hesabı engelle?',
    'Birbirinize yazamayacak ve paylaşımlarınızı göremeyeceksiniz. Karşılıklı takipler kaldırılacak.', 'Engelle', () => void block());
  const askClear = () => request ? confirm('İstek silinsin mi?', 'Bu kişiye haber verilmez. Yeniden yazarsa isteği tekrar görünür.', 'Sil', () => void clear())
    : club ? confirm('Mesajlar temizlensin mi?', 'Mesajlar yalnızca senin için kaldırılır. Grupta kalmaya devam edersin.', 'Temizle', () => void clear())
    : confirm('Sohbet silinsin mi?', 'Mesajlar yalnızca senin listenden kaldırılır. Karşıdaki kişi görmeye devam eder.', 'Sil', () => void clear());

  async function block() {
    if (!person) return;
    try { await api.block(person.id, true); onBlocked(); }
    catch (e) { failed(e, 'Hesap engellenemedi.'); }
  }

  async function pick() {
    setPicking(true);
    const found = await pickPhotos([], 1);
    if (!mounted.current) return;
    setPicking(false);
    if (found) setImages(found);
  }

  function openInfo() {
    dismiss();
    // iOS may not open the page while the menu is still closing.
    setTimeout(() => { if (mounted.current) setInfo(true); }, 400);
  }

  function reply(message: Message) {
    dismiss();
    setAnswer(message);
    // The keyboard cannot open while the menu is still closing.
    setTimeout(() => input.current?.focus(), 400);
  }

  const author = (row: Pick<Message, 'mine' | 'sender'>) => row.mine ? 'Sen' : row.sender?.display_name ?? name;
  const empty = !text.trim() && !images.length;
  const dismiss = () => { setMenu(undefined); setReport(undefined); };
  const chosen = typeof menu === 'object' ? menu : undefined;
  return <SafeAreaView style={s.page}>
    {detail && <PostDetail key={detail.id} open={openPost} id={detail.id} initial={detail.post} write={detail.write} answer={detail.answer} focus={detail.focus} user={user}
      close={() => setDetail(undefined)} onProfile={onProfile} onSessionChanged={onSessionChanged} />}
    {info && club && <GroupInfo club={club} me={user.id} members={members} close={() => setInfo(false)} changed={setGroup}
      onClub={() => { setInfo(false); onClub(club); }} onProfile={id => { setInfo(false); onProfile(id); }} />}
    {event && <EventById id={event} user={user} close={() => setEvent(undefined)} onProfile={onProfile} onError={e => { if (sessionLost(e)) onSessionChanged(); }} />}
    {(menu || report) && <MenuModal close={dismiss}>
      {report ? <SheetPage title={report.message ? 'Mesajı şikâyet et' : 'Hesabı şikâyet et'} close={dismiss}>
        <ReportForm kind={report.message ? 'message' : 'user'} id={report.message ?? person?.id ?? ''} close={dismiss} />
      </SheetPage> : menu === 'mute' ? <MenuPanel key="mute" title="Ne kadar sessiz kalsın?" close={dismiss}>
        <Option icon="time-outline" label="8 saat" onPress={() => void mute(8)} />
        <Option icon="calendar-outline" label="1 hafta" onPress={() => void mute(168)} />
        <Option icon="infinite-outline" label="Ben açana kadar" onPress={() => void mute(null)} />
      </MenuPanel> : <MenuPanel key="menu" close={dismiss}>
        {chosen ? <>
          {open && !request && readId !== undefined && <Option icon="arrow-undo-outline" label="Yanıtla" onPress={() => reply(chosen)} />}
          {!!chosen.body && <Option icon="copy-outline" label="Kopyala" onPress={() => { dismiss(); void Clipboard.setStringAsync(chosen.body ?? '').catch(() => Alert.alert('Mesaj kopyalanamadı')); }} />}
          {!chosen.mine && chosen.sender && <Option icon="person-outline" label={chosen.sender.display_name + ' profilini gör'} onPress={() => onProfile(chosen.sender!.id)} />}
          {chosen.mine ? <Option icon="trash-outline" label="Mesajı sil" note={club ? 'Gruptaki herkes için kaldırılır.' : 'İkinizin sohbetinden de kaldırılır.'} danger
            onPress={() => { dismiss(); void remove(chosen); }} />
            : <Option icon="flag-outline" label="Mesajı şikâyet et" danger onPress={() => setReport({ message: chosen.id })} />}
        </> : <>
          {club ? <Option icon="people-outline" label="Grup bilgisi" note="Üyeler ve grup fotoğrafı" onPress={openInfo} />
            : <Option icon="person-outline" label="Profili gör" onPress={() => onProfile(person.id)} />}
          {muted !== undefined && !request && (club || !!rows?.length) && <Option icon={muted ? 'notifications-outline' : 'notifications-off-outline'} label={muted ? 'Sessizden çıkar' : 'Sessize al'}
            note={muted ? undefined : club ? 'Bildirim gelmez. Gruptakilere söylenmez.' : 'Bildirim gelmez. Karşıdaki kişiye söylenmez.'} onPress={() => muted ? void mute(0) : setMenu('mute')} />}
          <Option icon="trash-outline" label={request ? 'İsteği sil' : club ? 'Mesajları temizle' : 'Sohbeti sil'} onPress={() => { if (club) dismiss(); askClear(); }} />
          {!club && <Option icon="flag-outline" label="Hesabı şikâyet et" danger onPress={() => setReport({})} />}
          {!club && <Option icon="ban-outline" label="Engelle" danger onPress={askBlock} />}
        </>}
      </MenuPanel>}
    </MenuModal>}
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.header}>
        <BackButton onPress={close} />
        <Pressable accessibilityRole="button" accessibilityLabel={name + (club ? ' grup bilgisi' : ' profili')} style={s.person} onPress={() => club ? setInfo(true) : onProfile(person.id)}>
          <Photo name={name} imageKey={imageKey} size={36} />
          <View style={s.main}>
            <Text style={[type.label, s.name]} numberOfLines={1}>{name}{muted && ' '}{muted && <Ionicons name="notifications-off-outline" size={14} color={colors.subtle} accessibilityLabel="Sessizde" />}</Text>
            {club ? <Text style={type.small} numberOfLines={1}>{members === undefined ? 'Kulüp grubu' : 'Kulüp grubu · ' + members + ' kişi'}</Text>
              : person.username && <Text style={type.small} numberOfLines={1}>@{person.username}</Text>}
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Sohbet seçenekleri" style={s.more} onPress={() => setMenu('chat')}>
          <Ionicons name="ellipsis-horizontal" size={22} color={colors.navy} />
        </Pressable>
      </View>
      {rows?.length || sending ? <FlatList inverted style={s.page} contentContainerStyle={s.rows} data={rows ?? []} keyExtractor={item => item.id}
        keyboardShouldPersistTaps="handled" onEndReached={() => void loadOlder()} onEndReachedThreshold={0.4}
        ListHeaderComponent={sending ? <View style={[s.bubble, s.mine, s.pending]}>
          {sending.answer && <Quoted name={author(sending.answer)} text={summary(sending.answer)} />}
          {sending.images[0] && <Photo preview={sending.images[0]} label="Gönderilen fotoğraf" style={s.photo} />}
          {!!sending.body && <Text style={type.body}>{sending.body}</Text>}
        </View> : undefined}
        ListFooterComponent={older ? <ActivityIndicator color={colors.primary} style={s.pad} /> : undefined}
        renderItem={({ item, index }) => {
          const previous = rows?.[index + 1];
          const day = dayLabel(item.created_at);
          const time = new Date(item.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
          const ends = endsGroup(item, rows?.[index - 1]);
          const writer = item.mine ? undefined : item.sender;
          return <View>
            {(previous ? dayLabel(previous.created_at) !== day : !more) && <Text style={s.day}>{day}</Text>}
            {writer && startsGroup(item, previous) && <Text style={[type.small, s.strong, s.writer]} numberOfLines={1}>{writer.display_name}</Text>}
            <View style={writer && s.sender}>
            {writer && (ends ? <Pressable accessibilityRole="button" accessibilityLabel={writer.display_name + ' profili'} hitSlop={6} onPress={() => onProfile(writer.id)}>
              <Photo name={writer.display_name} imageKey={writer.avatar_key} size={avatar} />
            </Pressable> : <View style={s.gap} />)}
            <Pressable disabled={item.removed} onLongPress={() => setMenu(item)} delayLongPress={300}
              accessibilityLabel={`${author(item)}: ${summary(item)}, ${time}${item.reply_to ? `, yanıtlanan: ${summary(item.reply_to)}` : ''}`}
              accessibilityHint={item.removed ? undefined : 'Seçenekler için basılı tut'} accessibilityActions={item.removed ? undefined : [{ name: 'longpress', label: 'Seçenekler' }]}
              onAccessibilityAction={() => setMenu(item)}
              style={({ pressed }) => [s.bubble, item.mine ? s.mine : s.theirs, pressed && s.pending]}>
              {item.reply_to && <Quoted name={author(item.reply_to)} text={summary(item.reply_to)} imageKey={item.reply_to.image_key} />}
              {item.image_key && <Photo imageKey={item.image_key} label="Mesajdaki fotoğraf" width={220} style={s.photo} onLongPress={() => setMenu(item)} />}
              {item.post ? <SharedPost post={item.post} onPress={() => openPost(item.post!.id)} onLongPress={() => setMenu(item)} />
                : item.post_id && <Text style={[type.bodyMuted, s.removed]}>Bu gönderi artık görüntülenemiyor</Text>}
              {item.event ? <SharedEvent event={item.event} onPress={() => setEvent(item.event!.id)} onLongPress={() => setMenu(item)} />
                : item.activity_id && <Text style={[type.bodyMuted, s.removed]}>Bu etkinlik artık görüntülenemiyor</Text>}
              {(item.removed || !!item.body) && <Text style={item.removed ? [type.bodyMuted, s.removed] : type.body}>{item.removed ? 'Mesaj silindi' : item.body}</Text>}
            </Pressable>
            </View>
            {ends && <Text style={[type.small, s.time, item.mine && s.timeMine, writer && s.timeWriter]}>{time}{index === 0 && seen(rows ?? [], readId) ? ' · Görüldü' : ''}</Text>}
          </View>;
        }} /> : <View style={[s.page, s.empty]}>
        {rows ? <>
          <Photo name={name} imageKey={imageKey} size={76} />
          <Text style={type.heading}>{name}</Text>
          {open && <Text style={type.bodyMuted}>İlk mesajı sen yaz.</Text>}
        </> : !error && <ActivityIndicator color={colors.primary} />}
      </View>}
      {error && <View style={s.error}><ErrorMessage message={error} /></View>}
      {open && (answer || images.length > 0) && <View style={s.extras}>
        {answer && <View style={s.answer}>
          <View style={s.main}><Quoted name={author(answer) + ' yanıtlanıyor'} text={summary(answer)} imageKey={answer.image_key} /></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Yanıtlamaktan vazgeç" style={s.more} onPress={() => setAnswer(undefined)}>
            <Ionicons name="close" size={21} color={colors.muted} />
          </Pressable>
        </View>}
        <PhotoPreviews value={images} onChange={setImages} disabled={!!sending} />
      </View>}
      {open && !request && waiting && !!rows?.length && <Text style={[type.small, s.hint]}>Mesaj isteğin gönderildi. Kabul edilince fotoğraf da gönderebilirsin.</Text>}
      {request ? <View style={s.request}>
        <Text style={type.label}>{name} sana yazmak istiyor</Text>
        <Text style={type.small}>Kabul edene kadar mesajını okuduğunu göremez.</Text>
        <View style={s.choices}>
          <View style={s.main}><Button variant="secondary" label="Sil" onPress={askClear} /></View>
          <View style={s.main}><Button label="Kabul et" onPress={() => void accept()} /></View>
        </View>
        <Pressable accessibilityRole="button" onPress={askBlock} style={s.block}><Text style={[type.label, { color: colors.danger }]}>Engelle</Text></Pressable>
      </View> : open ? <View style={s.write}>
        {readId !== undefined && !waiting && <Pressable accessibilityRole="button" accessibilityLabel="Fotoğraf seç" disabled={picking || !!sending} onPress={() => void pick()} style={s.pick}>
          {picking ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="image-outline" size={25} color={colors.primary} />}
        </Pressable>}
        <TextInput ref={input} value={text} onChangeText={setText} multiline maxLength={2000} editable={!!rows} style={[type.body, s.input]}
          placeholder="Mesaj yaz" placeholderTextColor={colors.subtle} accessibilityLabel="Mesaj" selectionColor={colors.primary} />
        <Pressable accessibilityRole="button" accessibilityLabel="Gönder" accessibilityState={{ disabled: empty || !!sending }}
          disabled={empty || !!sending} onPress={() => void send()} style={[s.send, (empty || !!sending) && s.idle]}>
          <Ionicons name="arrow-up" size={22} color={colors.onPrimary} />
        </Pressable>
      </View> : <Text style={[type.bodyMuted, s.closed]}>{club ? 'Bu grup yalnızca kulübün üyelerine açık.' : 'Bu kişi mesaj almayı sınırlandırmış.'}</Text>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

/** The message that is answered, above the answer. */
function Quoted({ name, text, imageKey }: { name: string; text: string; imageKey?: string | null }) {
  return <View style={s.quoted}>
    <View style={s.quotedText}>
      <Text style={[type.small, s.strong]} numberOfLines={1}>{name}</Text>
      <Text style={type.small} numberOfLines={2}>{text}</Text>
    </View>
    {!!imageKey && <Thumbnail imageKey={imageKey} size={38} />}
  </View>;
}

function SharedPost({ post, onPress, onLongPress }: { post: NonNullable<Message['post']>; onPress: () => void; onLongPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={post.display_name + ' gönderisini aç'} onPress={onPress} onLongPress={onLongPress} delayLongPress={300}
    style={({ pressed }) => [s.post, pressed && s.pending]}>
    <View style={s.quotedText}>
      <Text style={type.label} numberOfLines={1}>{post.display_name}</Text>
      <Text style={type.small} numberOfLines={3}>{post.body || 'Fotoğraf'}</Text>
    </View>
    {!!post.image_key && <Thumbnail imageKey={post.image_key} size={58} />}
  </Pressable>;
}

function SharedEvent({ event, onPress, onLongPress }: { event: NonNullable<Message['event']>; onPress: () => void; onLongPress: () => void }) {
  const time = new Date(event.starts_at);
  return <Pressable accessibilityRole="button" accessibilityLabel={event.title + ' etkinliğini aç'} onPress={onPress} onLongPress={onLongPress} delayLongPress={300}
    style={({ pressed }) => [s.post, pressed && s.pending]}>
    <Poster small category={event.category} style={s.poster}><Ionicons name={eventLook(event.category).icon} size={22} color={colors.onPrimary} /></Poster>
    <View style={s.quotedText}>
      <Text style={type.label} numberOfLines={2}>{event.title}</Text>
      <Text style={type.small} numberOfLines={1}>{dayTitle(time)} · {clock(time)}</Text>
      <Text style={type.small} numberOfLines={1}>{event.organizer}</Text>
    </View>
  </Pressable>;
}

/** Of the writers in a group. */
const avatar = 28;

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  pad: { padding: 18, gap: 12 },
  main: { flex: 1 },
  chat: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  pressed: { backgroundColor: colors.tint },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 16, lineHeight: 21 },
  title: { fontSize: 16, lineHeight: 21 },
  requests: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint },
  quiet: { backgroundColor: colors.subtle },
  hint: { textAlign: 'center', paddingHorizontal: 20, paddingTop: 8 },
  request: { padding: 16, gap: 4, borderTopWidth: 1, borderTopColor: colors.hairline, width: '100%', maxWidth: 680, alignSelf: 'center' },
  choices: { flexDirection: 'row', gap: 10, paddingTop: 12 },
  block: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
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
  strong: { fontWeight: '700', color: colors.navy },
  quoted: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 10, marginBottom: 6, borderLeftWidth: 3, borderLeftColor: colors.border },
  quotedText: { flexShrink: 1, flexGrow: 1 },
  photo: { width: 220, height: 220, maxWidth: '100%', borderRadius: 12, marginVertical: 3 },
  post: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 250, maxWidth: '100%', padding: 11, marginVertical: 3, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  poster: { width: 52, height: 58, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  extras: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 14, paddingTop: 10, gap: 8, borderTopWidth: 1, borderTopColor: colors.hairline },
  answer: { flexDirection: 'row', alignItems: 'center' },
  pick: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  sender: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  gap: { width: avatar },
  writer: { marginTop: 6, marginLeft: avatar + 14 },
  timeWriter: { marginLeft: avatar + 14 },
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

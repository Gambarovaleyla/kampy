import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { commentActions, deleteButtons, relativeTime } from './profileTools';
import React, { ReactElement, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Activity, api, CommentTarget, errorMessage, LikeTarget, PeopleList, Person, Post, Reply, ReportKind, User } from './api';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { BackButton, Button, ErrorMessage } from './components';
import { useReconnect } from './ConnectionBar';
import { Photo } from './Photos';
import { PostBody, PostInput } from './PostText';
import { reportKinds } from './reports';
import { colors, type } from './theme';
import { applyReplies, PostEvent, publish, subscribe, tracked } from './timeline';
import { hideReported, likeComment, withPendingLike } from './postStore';
import { UndoBar } from './UndoBar';
import { Place, useListPlace } from './place';

export function Sheet({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return <Modal visible animationType="slide" onRequestClose={close}>
    <SheetPage title={title} close={close}>{children}</SheetPage>
  </Modal>;
}

/** The inside of a full-screen modal, for callers that bring their own modal. */
export function SheetPage({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  return <SafeAreaView style={s.flex}>
    {/* The page may open over a cover photo, where the clock is white. */}
    <StatusBar style="dark" />
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.row, s.header]}><BackButton onPress={close} /><Text accessibilityRole="header" numberOfLines={2} style={[type.heading, s.content]}>{title}</Text></View>
      {children}
      <UndoBar />
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function Pages<T extends { id: string }>({ lead, apply, place: given, visible = true, added = [], fetchPage, onRefresh, render, empty, header, bottomSpace = 20, revision = 0 }: {
  /** The row someone came for. It stays first and is scrolled into view. */
  lead?: T;
  /** Rows made here, shown first until the server returns them. A new one is scrolled into view. */
  added?: T[];
  /** Keeps the rows up to date with changes made elsewhere in the app. */
  apply?: (rows: T[], event: PostEvent) => T[];
  place?: Place; visible?: boolean;
  onRefresh?: () => void; fetchPage: (before?: string) => Promise<{ rows: T[]; has_more: boolean; cursor?: string | null }>;
  render: (row: T) => ReactElement; empty: string; header?: ReactElement; bottomSpace?: number; revision?: number;
}) {
  const [rows, setRows] = useState<T[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const cursor = useRef<string | undefined>(undefined);
  async function load(append = false) {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const page = await tracked(async () => {
        const result = await fetchPage(append ? cursor.current : undefined);
        return { ...result, next: result.cursor ?? result.rows[result.rows.length - 1]?.id };
      }, (value, event) => apply ? { ...value, rows: apply(value.rows, event) } : value);
      if (request.current !== id) return;
      cursor.current = page.next;
      setRows(old => append ? [...old, ...page.rows.filter(row => !old.some(item => item.id === row.id))] : page.rows);
      setMore(page.has_more);
    } catch (e) {
      if (request.current === id) setError(errorMessage(e, 'Liste yüklenemedi.'));
    } finally { if (request.current === id) setLoading(false); }
  }
  useEffect(() => { void load(); }, [revision]);
  useReconnect(() => {
    if (!error) return;
    // Rows that are already shown keep their place; the button for more of them returns.
    if (rows.length) setError(null);
    else void load();
  });
  const list = useRef<FlatList<T>>(null);
  const { place, minHeight, onHeader, props } = useListPlace(given, list);
  const change = useRef(apply);
  change.current = apply;
  useEffect(() => subscribe(event => setRows(old => change.current?.(old, event) ?? old)), []);
  const count = useRef(0);
  useEffect(() => {
    if (added.length > count.current) list.current?.scrollToOffset({ offset: Math.max(0, place.header - 90), animated: true });
    count.current = added.length;
  }, [added.length]);
  useEffect(() => {
    if (lead) list.current?.scrollToOffset({ offset: Math.max(0, place.header - 90), animated: true });
  }, [lead?.id]);
  return <FlatList ref={list} {...props} scrollsToTop={visible} style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace, minHeight }}
    data={[...lead ? [lead] : [], ...[...added.filter(item => !rows.some(row => row.id === item.id)), ...rows].filter(row => row.id !== lead?.id)]} keyExtractor={item => item.id}
    ListHeaderComponent={header && <View onLayout={onHeader}>{header}</View>}
    refreshing={loading && !!rows.length} onRefresh={() => { onRefresh?.(); void load(); }}
    renderItem={({ item }) => render(item)} keyboardShouldPersistTaps="handled"
    ListEmptyComponent={loading ? <ActivityIndicator color={colors.primary} style={s.pad} /> :
      <Text style={[type.bodyMuted, s.pad]}>{error ? '' : empty}</Text>}
    ListFooterComponent={error ? <View style={s.pad}><ErrorMessage message={error} />
      <Button label="Yenile" onPress={() => void load()} /></View> :
      more ? <Button variant="ghost" label="Daha fazla göster" loading={loading} onPress={() => void load(true)} /> : undefined} />;
}

export function Likers({ target, close, onProfile }: {
  target: LikeTarget; close: () => void; onProfile: (id: string) => void;
}) {
  return <Sheet title="Beğenenler" close={close}>
    <People target={target} onProfile={id => { close(); onProfile(id); }} />
  </Sheet>;
}

export function TagSheet({ tag, close, open }: { tag: string; close: () => void; open: (id: string) => void }) {
  return <Sheet title={'#' + tag} close={close}>
    <Pages<Post> empty="Bu etikette gönderi yok." fetchPage={async before => {
      const page = await api.feed(undefined, false, before, 'posts', tag);
      return { rows: page.posts, has_more: page.has_more };
    }} render={item => <Pressable style={s.tagged} onPress={() => { close(); open(item.id); }}>
      <Text style={type.label}>{item.display_name} · {relativeTime(item.created_at)}</Text>
      <Text style={type.body}>{item.body}</Text>
    </Pressable>} />
  </Sheet>;
}

type PeopleSource = { author: string; list: PeopleList; target?: never; event?: never } | { target: LikeTarget; author?: never; list?: never; event?: never }
  | { /** Who comes to this event. */ event: string; target?: never; author?: never; list?: never };

export function People({ author, list, onProfile, bottomSpace, target, event, empty = 'Bu liste henüz boş.' }: PeopleSource & {
  bottomSpace?: number; empty?: string; onProfile: (id: string, person: Person) => void;
}) {
  const [revision, setRevision] = useState(0);
  const blocked = list === 'blocked';
  // The button goes away at once, the row with the next load.
  const [freed, setFreed] = useState<string[]>([]);
  async function unblock(id: string) {
    setFreed(old => [...old, id]);
    try {
      await api.block(id, false);
      publish({ type: 'stale' });
      setRevision(v => v + 1);
    }
    catch (err) { setFreed(old => old.filter(row => row !== id)); Alert.alert('Engel kaldırılamadı', errorMessage(err, 'Tekrar dene.')); }
  }
  return <Pages<Person> bottomSpace={bottomSpace} revision={revision} empty={blocked ? 'Engellediğin hesap yok.' : empty}
    fetchPage={async before => {
      const result = event !== undefined ? await api.participants(event, before) : target ? await api.likers(target, before) : await api.people(author, list, before);
      return { rows: result.people, has_more: result.has_more };
    }}
    render={item => <Pressable style={s.row} disabled={blocked} onPress={() => onProfile(item.id, item)}>
      <Photo name={item.display_name} imageKey={blocked ? null : item.avatar_key} />
      <View style={s.flex}>
        <Text style={type.label}>{item.display_name}</Text>
        {item.username && <Text style={type.small}>@{item.username}</Text>}
      </View>
      {blocked && !freed.includes(item.id) && <Button variant="secondary" label="Engeli kaldır" onPress={() => void unblock(item.id)} />}
    </Pressable>} />;
}

type CommentChange = 'accept' | 'edit' | 'delete' | 'pin';

/** The label changes at once in every list; which comment was chosen before comes with the next load. */
async function acceptAnswer(item: Reply) {
  const accepted = !item.accepted;
  const show = (value: boolean) => {
    publish({ type: 'comment', id: item.id, change: reply => ({ ...reply, accepted: value }) });
    publish({ type: 'patch', id: item.post_id, change: post => ({ ...post, solved: value }) });
  };
  show(accepted);
  try { await api.acceptComment(item.id, accepted); }
  catch (e) { show(!accepted); throw e; }
}

function CommentMenu({ item, own, owner, question, event, close, changed, renew }: {
  item: Reply; own: boolean; owner: boolean; question: boolean; event: boolean; close: () => void; changed: (action: CommentChange) => void;
  /** Loads the comments again after a change that the server refused. */ renew: () => void;
}) {
  const [mode, setMode] = useState<'menu' | 'edit' | 'report'>('menu');
  const [body, setBody] = useState(item.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const labels = {
    edit: 'Yorumu düzenle', report: 'Yorumu şikâyet et', delete: 'Yorumu sil',
    accept: item.accepted ? 'Doğru cevap seçimini kaldır' : 'Doğru cevap seç',
    pin: item.pinned ? 'Sabitlemeyi kaldır' : 'Yorumu sabitle',
  };
  /** Closes the menu and shows the change at once. */
  async function quick(action: 'accept' | 'pin' | 'delete') {
    close();
    try {
      if (action === 'accept') await acceptAnswer(item);
      else {
        publish({ type: 'comment', id: item.id, change: reply => action === 'delete' ? undefined : { ...reply, pinned: !item.pinned } });
        await (action === 'pin' ? api.pinComment(item.id, !item.pinned) : api.deleteComment(item.id));
      }
      changed(action);
    } catch (e) {
      renew();
      Alert.alert('İşlem tamamlanamadı', errorMessage(e, 'Tekrar dene.'));
    }
  }
  async function saveEdit() {
    setBusy(true);
    setError(null);
    try {
      await api.editComment(item.id, body.trim());
      const edited_at = new Date().toISOString();
      publish({ type: 'comment', id: item.id, change: reply => ({ ...reply, body: body.trim(), edited_at }) });
      close();
      changed('edit');
    } catch (e) { setError(errorMessage(e, 'İşlem tamamlanamadı.')); }
    finally { setBusy(false); }
  }
  const dismiss = () => { if (!busy) close(); };
  if (mode === 'menu') return <MenuModal close={dismiss}>
    <MenuPanel close={dismiss}>
      {commentActions(own, owner, question, event).map(action => <Option key={action} icon={commentIcons[action]} label={labels[action]} disabled={busy}
        danger={action === 'delete' || action === 'report'} onPress={() => {
          if (action === 'delete') Alert.alert('Yorumu sil?', 'Yorum kaldırılacak. Altındaki yanıtlar kalacak.',
            deleteButtons(() => void quick('delete')));
          else if (action === 'pin' || action === 'accept') void quick(action);
          else setMode(action);
        }} />)}
      <ErrorMessage message={error} />
    </MenuPanel>
  </MenuModal>;
  return <MenuModal close={dismiss}>
    <SheetPage title={labels[mode]} close={dismiss}>
      {mode === 'report' ? <ReportForm kind="comment" id={item.id} close={close} /> : <View style={s.pad}>
        <TextInput accessibilityLabel="Yorum metni" multiline autoFocus editable={!busy} maxLength={1000}
          value={body} onChangeText={setBody} style={[type.body, s.input]} />
        <Button label="Değişiklikleri kaydet" loading={busy} disabled={!body.trim() || body.trim() === item.body}
          onPress={() => void saveEdit()} />
        <ErrorMessage message={error} />
      </View>}
    </SheetPage>
  </MenuModal>;
}

const commentIcons = { accept: 'checkmark-circle-outline', edit: 'create-outline', pin: 'pin-outline', report: 'flag-outline', delete: 'trash-outline' } as const;

const SENDING = 'sending';

/** The opened answers of one comment. */
type Thread = { rows: Reply[]; more: boolean; loading: boolean };

export function Replies({ target, post, event, me, write = false, answer, focus, onAnswer, place, visible = true, onOpen, onCountChange, onRefresh, header, onProfile, onThread, bottomSpace }: {
  onCountChange?: () => void; onRefresh?: () => void; post?: Post; me?: User; target: CommentTarget;
  /** The event whose comments these are. */
  event?: Activity;
  header?: ReactElement; bottomSpace?: number; onProfile: (id: string) => void; onThread?: (id: string) => void;
  /** The comment to answer: `answer` is where the field starts, `onAnswer` is for lists without a field. */
  answer?: Reply; onAnswer?: (reply: Reply) => void; place?: Place; visible?: boolean;
  /** Opens the keyboard as soon as the comment field is there. */
  write?: boolean; /** Opens a post found under a tag. */ onOpen?: (id: string) => void;
  /** The comment a notification is about, shown above the others. */
  focus?: string;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [threads, setThreads] = useState<Record<string, Thread>>({});
  // Every comment that came as the top of a thread, to know where an answer belongs.
  const tops = useRef(new Set<string>()).current;
  const [likers, setLikers] = useState<string>();
  const [parent, setParent] = useState(answer);
  const [menu, setMenu] = useState<Reply>();
  const [tag, setTag] = useState<string>();
  const [added, setAdded] = useState<Reply[]>([]);
  const [focused, setFocused] = useState<Reply | 'gone'>();
  const author = 'author' in target ? target.author : undefined;
  useEffect(() => {
    if (!focus || !(post || event)) return;
    let active = true;
    // Without the comment the thread is still useful, so a failed request is not reported.
    api.comment(target, focus).then(found => {
      if (!active) return;
      if (found?.root_id === null) tops.add(found.id);
      setFocused(found ? withPendingLike(found) : 'gone');
    }).catch(() => {});
    return () => { active = false; };
  }, [focus, post?.id, event?.id]);
  useEffect(() => subscribe(change => {
    setFocused(old => old && old !== 'gone' ? applyReplies([old], change)[0] : old);
    setAdded(old => old.length ? applyReplies(old, change) : old);
    if (change.type === 'comment') setThreads(old => Object.fromEntries(Object.entries(old).map(([id, thread]) => [id, { ...thread, rows: applyReplies(thread.rows, change) }])));
    if (author && change.type === 'stale') setRevision(v => v + 1);
  }), [author]);
  useEffect(() => {
    if (visible) return;
    setTag(undefined);
    setMenu(undefined);
    setLikers(undefined);
  }, [visible]);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const writable = post ? !post.archived && (post.can_reply ?? !post.comments_closed) : !!event;
  useEffect(() => {
    if (!write || !writable) return;
    // Android ignores the focus while the sheet is still sliding in.
    const timer = setTimeout(() => input.current?.focus(), 350);
    return () => clearTimeout(timer);
  }, [write, writable]);

  /** Loads the answers under a comment, or the next page of them. */
  async function openThread(top: string, append = false) {
    const old = threads[top]?.rows ?? [];
    setThreads(all => ({ ...all, [top]: { rows: all[top]?.rows ?? [], more: false, loading: true } }));
    try {
      const page = await api.replies(target, append ? old[old.length - 1]?.id : undefined, top);
      const rows = page.replies.map(withPendingLike);
      // Closed in the meantime, it stays closed.
      setThreads(all => all[top] ? { ...all, [top]: { rows: append ? [...all[top].rows, ...rows.filter(row => !all[top].rows.some(item => item.id === row.id))] : rows,
        more: page.has_more, loading: false } } : all);
    } catch (err) {
      setThreads(all => {
        const { [top]: failed, ...rest } = all;
        return failed?.rows.length ? { ...rest, [top]: { ...failed, more: true, loading: false } } : rest;
      });
      Alert.alert('Yanıtlar yüklenemedi', errorMessage(err, 'Tekrar dene.'));
    }
  }
  function closeThread(top: string) {
    setThreads(({ [top]: _, ...rest }) => rest);
  }

  function reload() {
    onCountChange?.();
    setAdded([]);
    setRevision(v => v + 1);
    for (const top of Object.keys(threads)) void openThread(top);
  }

  async function accept(item: Reply) {
    if (busy) return;
    setBusy(true);
    try { await acceptAnswer(item); reload(); }
    catch (err) { Alert.alert('Cevap seçilemedi', errorMessage(err, 'Tekrar dene.')); }
    finally { setBusy(false); }
  }
  const choosing = post?.category === 'question' && !post.solved && !post.archived && me?.id === post.author_id;

  async function send() {
    const body = text.trim();
    if (!me || !writable || busy || !body) return;
    const answered = parent;
    const root = answered?.root_id !== undefined ? answered.root_id ?? answered.id : undefined;
    // The answer goes into its thread when that one is in the list, otherwise on top, with the words it answers.
    const under = root && tops.has(root) ? root : undefined;
    setBusy(true);
    setText('');
    setParent(undefined);
    const draft: Reply = {
      id: SENDING, post_id: post?.id ?? '', root_id: under ?? null, author_id: me.id, display_name: me.display_name, username: me.username, avatar_key: me.avatar_key,
      body, original: post?.body ?? '', created_at: new Date().toISOString(), edited_at: null, is_post_author: post ? !post.club && post.author_id === me.id : !!event?.can_edit && (!event.club_id || me.account_type === 'club'),
      pinned: false, liked: false, like_count: 0,
      parent: answered ? { id: answered.id, display_name: answered.display_name, body: answered.body } : null,
      ...post && { post_author: { id: post.author_id, display_name: post.display_name, username: post.username } },
    };
    if (under && !threads[under]) void openThread(under);
    setAdded(old => [draft, ...old]);
    try {
      const { id } = await api.reply(target, body, answered?.id);
      setAdded(old => old.map(item => item.id === SENDING ? { ...item, id } : item));
      if (post) publish({ type: 'commented', reply: { ...draft, id } });
      if (under) publish({ type: 'comment', id: under, change: reply => ({ ...reply, reply_count: (reply.reply_count ?? 0) + 1 }) });
      onCountChange?.();
    } catch (err) {
      setAdded(old => old.filter(item => item.id !== SENDING));
      setText(now => now.trim() ? body + '\n' + now : body);
      setParent(now => now ?? answered);
      Alert.alert('Yorum gönderilemedi', errorMessage(err, 'Tekrar dene.'));
      onRefresh?.();
    } finally { setBusy(false); }
  }

  const top = post ? <>
    {header}
    <View style={s.pad}>
      <Text style={type.heading}>Yorumlar · {post.comment_count ?? 0}</Text>
      {!post.comments_closed && post.can_reply === false && <Text style={type.bodyMuted}>
        {post.audience === 'followers' ? 'Yalnızca takipçiler yorum yapabilir.'
          : post.audience === 'following' ? 'Yalnızca gönderi sahibinin takip ettiği kişiler yorum yapabilir.'
          : 'Yalnızca etiketlenen kişiler yorum yapabilir.'}
      </Text>}
      {post.comments_closed && <Text style={type.bodyMuted}>Bu gönderi yeni yorumlara kapalı.</Text>}
      {focused === 'gone' && <Text style={type.bodyMuted}>Bildirimdeki yorum artık görüntülenemiyor.</Text>}
    </View>
  </> : header;

  function comment(item: Reply, thread?: string): ReactElement {
    const sending = item.id === SENDING;
    const locked = sending || !!post?.archived;
    const mine = !!me && item.post_author?.id === me.id;
    const opened = thread ? undefined : threads[item.id];
    const fresh = thread ? [] : added.filter(row => row.root_id === item.id && !opened?.rows.some(known => known.id === row.id));
    const answers = [...opened?.rows ?? [], ...fresh];
    const count = Math.max(item.reply_count ?? 0, answers.length);
    return <View key={item.id} style={[s.row, { alignItems: 'flex-start' }, !!thread && s.nested, sending && { opacity: 0.6 }, item.id === focus && s.focused]}>
      <Pressable onPress={() => onProfile(item.author_id)}><Photo name={item.display_name} imageKey={item.avatar_key} size={thread ? 30 : undefined} /></Pressable>
      <View style={s.content}>
        {onThread && <Pressable accessibilityRole="button" accessibilityHint="Gönderiyi açar" onPress={() => onThread(item.post_id)} style={s.quote}>
          {item.post_author && <Text style={[type.small, s.blue]} numberOfLines={1}>
            {mine ? 'Senin gönderin' : item.post_author.display_name + (item.post_author.username ? ' @' + item.post_author.username : '')}
          </Text>}
          <Text style={type.small} numberOfLines={2}>{item.original || 'Fotoğraflı gönderi'}</Text>
        </Pressable>}
        {item.accepted && <Text style={[type.small, s.accepted]}><Ionicons name="checkmark-circle" /> Doğru cevap</Text>}
        {item.pinned && <Text style={[type.small, s.blue]}><Ionicons name="pin" /> Sabitlenmiş yorum</Text>}
        <View style={s.head}>
          <Pressable style={s.content} onPress={() => onProfile(item.author_id)}>
            <Text style={type.label}>{item.display_name}
              <Text style={[type.small, s.plain]}>  {sending ? 'Gönderiliyor…' : relativeTime(item.created_at)}{item.edited_at ? ' · düzenlendi' : ''}</Text>
            </Text>
            {item.is_post_author && !onThread && <Text style={[type.small, s.blue]}>{event ? 'Düzenleyen' : 'Gönderi sahibi'}</Text>}
          </Pressable>
          {!locked && <Pressable accessibilityRole="button" accessibilityLabel="Yorum seçenekleri"
            style={s.more} hitSlop={8} disabled={busy} onPress={() => setMenu(item)}>
            <Ionicons name="ellipsis-horizontal" size={19} color={colors.muted} />
          </Pressable>}
        </View>
        {thread ? item.parent && item.parent.id !== thread && <Text style={[type.small, s.blue]} numberOfLines={1}>{item.parent.display_name} için yanıt</Text>
          : item.parent && <View style={[s.quote, s.answered]}>
          <Text style={[type.small, s.blue]} numberOfLines={1}>{item.parent.display_name} için yanıt</Text>
          <Text style={type.small} numberOfLines={2}>{item.parent.body}</Text>
        </View>}
        <PostBody post={item} visit={onProfile} search={onOpen && setTag} />
        {!sending && <View style={s.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel={item.liked ? 'Yorum beğenisini kaldır' : 'Yorumu beğen'}
            accessibilityState={{ selected: item.liked }} style={s.like} hitSlop={8} disabled={locked}
            onPress={() => likeComment(item)}>
            <Ionicons name={item.liked ? 'heart' : 'heart-outline'} color={item.liked ? colors.danger : colors.muted} size={18} />
          </Pressable>
          {item.like_count > 0 && <Pressable style={s.tool} disabled={locked} accessibilityRole="button"
            accessibilityLabel="Yorumu beğenenler" onPress={() => setLikers(item.id)}>
            <Text style={type.small}>{item.like_count} beğeni</Text>
          </Pressable>}
          {(writable || onAnswer) && <Pressable style={s.tool} disabled={busy} accessibilityRole="button" onPress={() => {
            if (onAnswer) { onAnswer(item); return; }
            setParent(item);
            input.current?.focus();
          }}><Text style={[type.small, s.answer]}>Yanıtla</Text></Pressable>}
          {choosing && <Pressable style={s.tool} disabled={busy} accessibilityRole="button" onPress={() => void accept(item)}>
            <Text style={[type.small, s.blue]}>Doğru cevap seç</Text>
          </Pressable>}
        </View>}
        {!thread && !sending && count > 0 && <>
          <Pressable style={s.answers} accessibilityRole="button" accessibilityState={{ expanded: !!opened }} disabled={opened?.loading}
            onPress={() => { if (opened) closeThread(item.id); else void openThread(item.id); }}>
            <View style={s.dash} />
            <Text style={[type.small, s.answer]}>{opened ? 'Yanıtları gizle' : count === 1 ? '1 yanıtı gör' : count + ' yanıtı gör'}</Text>
          </Pressable>
          {opened && answers.map(row => comment(row, item.id))}
          {opened?.loading && <ActivityIndicator color={colors.primary} />}
          {opened?.more && <Pressable style={s.answers} accessibilityRole="button" onPress={() => void openThread(item.id, true)}>
            <Text style={[type.small, s.answer]}>Diğer yanıtları göster</Text>
          </Pressable>}
        </>}
      </View>
    </View>;
  }

  return <>
    {tag && onOpen && <TagSheet tag={tag} close={() => setTag(undefined)} open={onOpen} />}
    {likers && <Likers target={{ comment_id: likers }} close={() => setLikers(undefined)} onProfile={onProfile} />}
    {menu && <CommentMenu item={menu} own={me?.id === menu.author_id} owner={event ? !!event.can_edit : !!me && me.id === (post?.author_id ?? menu.post_author?.id)} event={!!event}
      question={post?.category === 'question'} close={() => setMenu(undefined)} renew={reload} changed={action => {
        if (!post && !event) {
          // Everything on screen is already updated, so the list keeps its place.
          if (action === 'delete') publish({ type: 'patch', id: menu.post_id,
            change: old => ({ ...old, comment_count: Math.max(0, old.comment_count - 1), solved: menu.accepted ? false : old.solved }) });
          return;
        }
        if (action === 'delete' && parent?.id === menu.id) setParent(undefined);
        reload();
      }} />}
    <Pages<Reply> lead={focused === 'gone' ? undefined : focused} added={added.filter(item => !item.root_id)} onRefresh={() => { setThreads({}); onRefresh?.(); }} bottomSpace={bottomSpace} header={top} revision={revision} place={place} visible={visible}
      apply={(rows, event) => applyReplies(rows, event, author)}
      empty={event ? 'Henüz yorum yok. İlk soruyu sen sorabilirsin.' : !author ? 'Henüz yorum yok.' : author === me?.id ? 'Yazdığın yorumlar burada görünür.' : 'Bu öğrenci henüz yorum yapmadı.'}
      fetchPage={async before => {
        const result = await api.replies(target, before);
        for (const row of result.replies) tops.add(row.id);
        return { rows: result.replies.map(withPendingLike), has_more: result.has_more, cursor: result.next_cursor };
      }}
      render={item => comment(item)} />
    {writable && <>
      {parent && <View style={s.row}>
        <Text style={[type.label, s.blue, { flex: 1 }]} numberOfLines={1}>{parent.display_name} için yanıt</Text>
        <Pressable disabled={busy} accessibilityLabel="Yanıttan vazgeç" onPress={() => setParent(undefined)}>
          <Ionicons name="close-circle" color={colors.muted} size={24} />
        </Pressable>
      </View>}
      <View style={s.write}>
        <View style={{ flex: 1 }}>
          <PostInput compact inputRef={input} style={[type.body, s.reply]} placeholderTextColor={colors.subtle}
            placeholder={parent ? 'Yanıt yaz…' : 'Yorum yaz…'} accessibilityLabel={parent ? 'Yanıt' : 'Yorum'}
            multiline maxLength={1000} value={text} onChangeText={setText} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Gönder" accessibilityState={{ disabled: busy || !text.trim() }}
          disabled={busy || !text.trim()} onPress={() => void send()} style={[s.send, (busy || !text.trim()) && s.idle]}>
          <Ionicons name="arrow-up" size={22} color={colors.onPrimary} />
        </Pressable>
      </View>
    </>}
  </>;
}

export function Report({ id, close }: { id: string; close: () => void }) {
  return <Sheet title="Hesabı şikâyet et" close={close}><ReportForm kind="user" id={id} close={close} /></Sheet>;
}

const sendReport: Record<ReportKind, (id: string, reason: string) => Promise<void>> = {
  user: api.report, post: api.reportPost, comment: api.reportComment, message: api.reportMessage,
  activity: api.reportActivity, listing: api.reportListing, club: api.reportClub,
};

export function ReportForm({ kind, id, close }: { kind: ReportKind; id: string; close: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try {
      await sendReport[kind](id, reason.trim());
      close();
      if (kind === 'post') hideReported(id);
      else Alert.alert('Şikâyetin alındı');
    }
    catch (e) { Alert.alert('Şikâyet gönderilemedi', errorMessage(e, 'Tekrar dene.')); }
    finally { setBusy(false); }
  }
  return <ScrollView contentContainerStyle={[s.pad, s.form]} keyboardShouldPersistTaps="handled">
      <Text style={type.label}>Bu {reportKinds[kind].what} neden şikâyet ediyorsun?</Text>
      <TextInput multiline maxLength={500} value={reason} onChangeText={setReason} style={[type.body, s.input]}
        placeholder="Ne olduğunu kısaca anlat…" accessibilityLabel="Şikâyet nedeni" />
      <Button label="Şikâyeti gönder" disabled={reason.trim().length < 3} loading={busy} onPress={() => void send()} />
    </ScrollView>;
}

const s = StyleSheet.create({
  form: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  header: { paddingVertical: 8, width: '100%', maxWidth: 680, alignSelf: 'center' },
  flex: { flex: 1, backgroundColor: colors.surface },
  list: { flex: 1, backgroundColor: colors.surface, width: '100%', maxWidth: 680, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderBottomColor: colors.hairline, borderBottomWidth: 1 },
  content: { flex: 1 },
  focused: { backgroundColor: colors.background },
  pad: { padding: 18, gap: 12 },
  head: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  nested: { paddingHorizontal: 0, paddingVertical: 8, gap: 10, borderBottomWidth: 0 },
  answers: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  dash: { width: 24, height: 1, backgroundColor: colors.subtle },
  blue: { color: colors.primary, fontWeight: '600' },
  tool: { flexDirection: 'row', gap: 5, alignItems: 'center', minWidth: 44, minHeight: 44, justifyContent: 'center' },
  // Round corners would bend the ends of the line.
  quote: { borderTopRightRadius: 12, borderBottomRightRadius: 12, padding: 14, backgroundColor: colors.background, borderLeftWidth: 3, borderLeftColor: colors.primary, marginBottom: 8 },
  answered: { marginTop: 8 },
  tagged: { padding: 18, gap: 8, borderBottomColor: colors.hairline, borderBottomWidth: 1 },
  accepted: { color: colors.success, fontWeight: '700' },
  plain: { fontWeight: '400' },
  more: { width: 40, height: 28, marginTop: -4, alignItems: 'flex-end', justifyContent: 'center' },
  like: { minWidth: 28, minHeight: 40, justifyContent: 'center' },
  answer: { fontWeight: '600' },
  write: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.hairline },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  idle: { opacity: 0.4 },
  reply: { minHeight: 44, maxHeight: 110, borderRadius: 22, backgroundColor: colors.background, paddingHorizontal: 16, paddingVertical: 10 },
  input: { borderRadius: 16, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, padding: 12, height: 130, textAlignVertical: 'top' },
});

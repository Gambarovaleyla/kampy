import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { api, CampusNotification, errorMessage, FollowRequests } from './api';
import { Button, EmptyState, ErrorMessage, IconName } from './components';
import { useReconnect } from './ConnectionBar';
import { FollowRequestList } from './FollowRequestList';
import { extended, InboxPage, inSections, renewed, rowTarget, Target } from './notifications';
import { Photo, Thumbnail } from './Photos';
import { relativeTime } from './profileTools';
import { dismissInboxNotifications } from './pushNotifications';
import { ListSkeleton } from './Skeleton';
import { colors, spacing, type } from './theme';

const icons: Record<string, IconName> = {
  post_like: 'heart', comment_like: 'heart', post_reply: 'chatbubble', watched_reply: 'chatbubble', comment_reply: 'arrow-undo',
  mention: 'at', follow: 'person-add', repost: 'repeat', quote: 'chatbox-ellipses', answer: 'checkmark', campus_post: 'chatbubbles',
  club_post: 'megaphone', club_role: 'people', club_request: 'person-add', club_member: 'checkmark-circle', event_comment: 'chatbubble', event_reply: 'arrow-undo', event_joined: 'calendar', event_changed: 'time', event_cancelled: 'close-circle',
};

async function fetchPage(before?: string): Promise<InboxPage & { unread: number; requests?: FollowRequests }> {
  const page = await api.notifications(before);
  return { rows: page.notifications, more: !!page.has_more, next: page.next_cursor ?? undefined, unread: page.unread_count, requests: page.requests };
}

export function NotificationPanel({ me, revision, bottomSpace, onCount, onError, onOpen }: {
  me: string; revision: number; bottomSpace: number; onCount: (count: number) => void; onError: (error: unknown) => void; onOpen: (target: Target) => void;
}) {
  const [page, setPage] = useState<InboxPage | null>(null);
  const [unread, setUnread] = useState(0);
  const [requests, setRequests] = useState<FollowRequests>();
  const [listing, setListing] = useState(false);
  const [loading, setLoading] = useState<'first' | 'pull' | 'more' | null>('first');
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  function count(value: number) {
    setUnread(value);
    onCount(value);
  }

  async function load(kind: 'first' | 'pull' | 'more') {
    const current = ++request.current;
    setLoading(kind);
    setError(null);
    try {
      const { unread: total, requests: waiting, ...next } = await fetchPage(kind === 'more' ? page?.next : undefined);
      if (request.current !== current) return;
      if (kind !== 'more') setRequests(waiting);
      setPage(old => kind === 'more' && old ? extended(old, next) : renewed(old, next));
      count(total);
    } catch (err) {
      if (request.current !== current) return;
      onError(err);
      setError(errorMessage(err, 'Bildirimler yüklenemedi.'));
    } finally { if (request.current === current) setLoading(null); }
  }
  useEffect(() => { void load('first'); }, [revision]);
  useEffect(() => () => { request.current++; }, []);
  useReconnect(() => { if (error) void load('first'); });

  function mark(change: (row: CampusNotification) => CampusNotification) {
    setPage(old => old && { ...old, rows: old.rows.map(change) });
  }

  async function readAll() {
    const before = page;
    mark(row => ({ ...row, read: true }));
    try {
      count(await api.markAllNotificationsRead());
      setRequests(old => old && { ...old, unread: false });
      void dismissInboxNotifications();
    } catch (err) {
      setPage(before);
      onError(err);
      setError(errorMessage(err, 'Bildirimler güncellenemedi.'));
    }
  }

  function open(item: CampusNotification) {
    if (!item.read) {
      // The target opens at once. A row that could not be marked simply stays unread.
      mark(row => row.id === item.id ? { ...row, read: true } : row);
      count(Math.max(0, unread - 1));
      void dismissInboxNotifications(item.id);
      api.markNotificationRead(item.id).then(count).catch(() => {
        mark(row => row.id === item.id ? { ...row, read: false } : row);
        count(unread);
      });
    }
    onOpen(rowTarget(item));
  }

  function openRequests() {
    setListing(true);
    if (!requests?.unread) return;
    setRequests({ ...requests, unread: false });
    // Like a row: when it could not be marked, it simply stays unread.
    api.markFollowsRead().then(count).catch(() => setRequests(old => old && { ...old, unread: true }));
  }

  const rows = page?.rows ?? [];
  return <>
    {listing && <FollowRequestList me={me} close={() => { setListing(false); void load('first'); }} onProfile={id => { setListing(false); onOpen({ to: 'profile', id }); }} />}
    <SectionList style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace }} stickySectionHeadersEnabled={false}
    sections={inSections(rows)} keyExtractor={item => item.id}
    refreshControl={<RefreshControl refreshing={loading === 'pull'} tintColor={colors.primary} onRefresh={() => void load('pull')} />}
    onEndReachedThreshold={0.6} onEndReached={() => { if (page?.more && !loading && !error) void load('more'); }}
    ListHeaderComponent={<>
      {unread > 0 && <View style={s.top}>
        <Text style={type.small}>{unread} okunmamış</Text>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={() => void readAll()}>
          <Text style={s.action}>Tümünü okundu say</Text>
        </Pressable>
      </View>}
      {error && <View style={s.notice}><ErrorMessage message={error} />
        <Button label="Yenile" variant="secondary" onPress={() => void load('first')} /></View>}
      {requests && <Requests requests={requests} onPress={openRequests} />}
    </>}
    ListEmptyComponent={loading ? <ListSkeleton /> : error ? undefined : <EmptyState icon="notifications-outline" title="Henüz bildirim yok"
      description="Biri gönderini beğendiğinde, yorum yazdığında veya seni takip ettiğinde burada görürsün." />}
    ListFooterComponent={loading === 'more' ? <ActivityIndicator color={colors.primary} style={s.notice} /> : undefined}
    renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={s.heading}>{section.title}</Text>}
    renderItem={({ item }) => <Row item={item} onPress={() => open(item)} />} />
  </>;
}

/** Always the first row, whatever else is new. */
function Requests({ requests: { total, people, names, unread }, onPress }: { requests: FollowRequests; onPress: () => void }) {
  const text = total ? names : 'Seni yeni takip eden yok';
  return <Pressable accessibilityRole="button" accessibilityLabel={(unread ? 'Okunmamış. ' : '') + 'Takip istekleri. ' + text} disabled={!total && !unread} onPress={onPress}
    style={({ pressed }) => [s.row, s.requests, unread && s.unread, pressed && s.pressed]}>
    <Faces people={people} icon="person-add" />
    <View style={s.flex}>
      <Text style={[s.text, s.names]}>Takip istekleri</Text>
      <Text style={s.excerpt} numberOfLines={1}>{text}</Text>
    </View>
    {unread && <View style={s.dot} />}
    {total > 0 && <Ionicons name="chevron-forward" size={18} color={colors.subtle} />}
  </Pressable>;
}

function Faces({ people, icon }: { people: { display_name: string; avatar_key?: string | null }[]; icon: IconName }) {
  return <View style={s.faces}>
    {people.length === 0 ? <View style={s.plain}><Ionicons name={icon} size={20} color={colors.slate} /></View> : <>
      {people.length > 1 && <View style={s.behind}><Photo name={people[1].display_name} imageKey={people[1].avatar_key} size={32} /></View>}
      <View style={people.length > 1 && s.front}>
        <Photo name={people[0].display_name} imageKey={people[0].avatar_key} size={people.length > 1 ? 32 : 46} />
      </View>
      <View style={[s.badge, icon === 'heart' && s.heart]}><Ionicons name={icon} size={11} color={colors.onPrimary} /></View>
    </>}
  </View>;
}

function Row({ item, onPress }: { item: CampusNotification; onPress: () => void }) {
  const people = item.people ?? [];
  const icon = icons[item.type] ?? 'notifications';
  return <Pressable accessibilityRole="button" onPress={onPress} accessibilityLabel={(item.read ? '' : 'Okunmamış. ')
    + `${item.names ?? item.title} ${item.action ?? item.body} ${item.excerpt ?? ''} ${relativeTime(item.created_at)}`}
    style={({ pressed }) => [s.row, !item.read && s.unread, pressed && s.pressed]}>
    <Faces people={people} icon={icon} />
    <View style={s.flex}>
      <Text style={s.text}>
        <Text style={s.names}>{item.names ?? item.title}</Text> {item.action ?? item.body}
        <Text style={s.time}>  {relativeTime(item.created_at).replace(' ', '\u00a0')}</Text>
      </Text>
      {!!item.excerpt && <Text style={s.excerpt} numberOfLines={2}>{item.excerpt}</Text>}
    </View>
    {item.image_key && <Thumbnail imageKey={item.image_key} />}
    {!item.read && <View style={s.dot} />}
  </Pressable>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  list: { flex: 1, backgroundColor: colors.surface, width: '100%', maxWidth: 680, alignSelf: 'center' },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  action: { ...type.label, color: colors.primary },
  notice: { padding: spacing.lg, gap: spacing.md },
  heading: { ...type.heading, fontSize: 17, paddingHorizontal: spacing.lg, paddingTop: 18, paddingBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 11 },
  requests: { marginTop: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  unread: { backgroundColor: colors.background },
  pressed: { opacity: 0.6 },
  faces: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  plain: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.hairline, alignItems: 'center', justifyContent: 'center' },
  behind: { position: 'absolute', right: 0, top: 0 },
  front: { position: 'absolute', left: 0, bottom: 0, borderRadius: 18, borderWidth: 2, borderColor: colors.surface },
  badge: { position: 'absolute', right: -3, bottom: -3, width: 21, height: 21, borderRadius: 11, borderWidth: 2, borderColor: colors.surface,
    backgroundColor: colors.slate, alignItems: 'center', justifyContent: 'center' },
  heart: { backgroundColor: colors.danger },
  text: { ...type.body, fontSize: 15, lineHeight: 20 },
  names: { fontWeight: '700' },
  time: { ...type.small, color: colors.subtle },
  excerpt: { ...type.small, marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
});

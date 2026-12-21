import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, errorMessage, Post, SocialProfile, Timeline, User } from './api';
import { Avatar, Button, Chip, EmptyState, ErrorMessage } from './components';
import { colors, type } from './theme';

function relativeTime(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'şimdi';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} dk`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} sa`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} gün`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

type Props = {
  user: User; author?: string; following: boolean; notice: string | null;
  backupPrompt: React.ReactNode;
  onFilter: (following: boolean) => void; onProfile: (id: string) => void;
  onCreate: () => void; onEdit: () => void; onSessionChanged: () => void;
};

function ProfileHeader({ profile, university, own, busy, onEdit, onFollow }: {
  profile: SocialProfile; university: string; own: boolean; busy: boolean;
  onEdit: () => void; onFollow: () => void;
}) {
  return <View style={s.profile}>
    <View style={s.row}>
      <Avatar name={profile.display_name} size={76} />
      {[['Gönderi', profile.post_count], ['Takipçi', profile.follower_count], ['Takip', profile.following_count]].map(([label, count]) =>
        <View key={label} style={s.stat}>
          <Text style={type.heading}>{count}</Text>
          <Text style={type.small}>{label}</Text>
        </View>)}
    </View>
    <View>
      <Text style={type.heading}>{profile.display_name} <Ionicons name="checkmark-circle" accessibilityLabel="Doğrulanmış öğrenci" size={17} color={colors.blue} /></Text>
      {!own && profile.username && <Text style={type.bodyMuted}>@{profile.username}</Text>}
    </View>
    {profile.bio ? <Text style={type.body}>{profile.bio}</Text> : null}
    <Text style={type.small}><Ionicons name="school-outline" size={15} />  {university}</Text>
    {own ? <Button label="Profili düzenle" variant="secondary" style={s.action} onPress={onEdit} />
      : <Button label={profile.following ? 'Takibi bırak' : 'Takip et'} variant={profile.following ? 'secondary' : 'primary'}
          loading={busy} style={s.action} onPress={onFollow} />}
    <Text style={[type.label, s.section]}>Gönderiler</Text>
  </View>;
}

function PostRow({ post, onProfile, onLike, disabled }: {
  post: Post; onProfile?: () => void; onLike: () => void; disabled: boolean;
}) {
  return <View style={s.post}>
    <Pressable disabled={!onProfile} onPress={onProfile} accessibilityLabel={post.display_name}>
      <Avatar name={post.display_name} />
    </Pressable>
    <View style={s.main}>
      <Pressable disabled={!onProfile} onPress={onProfile} style={s.row}>
        <Text numberOfLines={1} style={s.byline}>{post.display_name}
          {post.username && <Text style={type.small}>  @{post.username}</Text>}
        </Text>
        <Text style={type.small}>{relativeTime(post.created_at)}</Text>
      </Pressable>
      <Text selectable style={type.body}>{post.body}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={post.liked ? 'Beğeniyi kaldır' : 'Beğen'}
        accessibilityState={{ selected: post.liked }} disabled={disabled} onPress={onLike} style={s.like}>
        <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={20} color={post.liked ? colors.danger : colors.muted} />
        <Text style={type.small}>{post.like_count || 'Beğen'}</Text>
      </Pressable>
    </View>
  </View>;
}

export function SocialScreen({ user, author, following, notice, backupPrompt, onFilter, onProfile, onEdit, onCreate, onSessionChanged }: Props) {
  const [data, setData] = useState<Timeline | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const lock = useRef(false);
  const own = author === user.id;
  const profile = data?.profile;

  async function run(action: string, work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(action);
    setError(null);
    try { await work(); }
    catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSessionChanged();
      setError(errorMessage(err, 'İşlem tamamlanamadı.'));
    } finally { lock.current = false; setBusy(''); }
  }

  function load(more = false) {
    void run(more ? 'more' : 'refresh', async () => {
      const previous = more ? data?.posts : undefined;
      const result = await api.feed(author, following, previous?.[previous.length - 1]?.id);
      setData(previous ? { ...result, posts: [...previous, ...result.posts] } : result);
    });
  }
  // The parent remounts this list when the author or feed filter changes.
  useEffect(() => { load(); }, []);

  function like(post: Post) {
    if (!data) return;
    void run(post.id, async () => {
      const result = await api.like(post.id, !post.liked);
      setData({ ...data, posts: data.posts.map(p => p.id === post.id ? { ...p, ...result } : p) });
    });
  }

  const retry = <View style={s.notice}><ErrorMessage message={error} />
    <Button label="Yenile" onPress={() => load()} /></View>;

  return <FlatList style={s.list} data={data?.posts ?? []} keyExtractor={post => post.id}
    refreshing={busy === 'refresh' && !!data} onRefresh={() => load()}
    onEndReached={() => { if (data?.has_more && !error) load(true); }} onEndReachedThreshold={0.5}
    ListHeaderComponent={<>
      {error && retry}
      {notice && <View style={s.notice}><Chip icon="checkmark-circle" label={notice} tone="success" /></View>}
      {backupPrompt && <View style={s.notice}>{backupPrompt}</View>}
      {!author && <>
        <View style={s.tabs}>
          {['Kampüs', 'Takip edilenler'].map((label, i) => {
            const active = following === Boolean(i);
            return <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }}
              style={s.stat} onPress={() => onFilter(Boolean(i))}>
              <Text style={[type.label, s.tab, active && s.active]}>{label}</Text>
            </Pressable>;
          })}
        </View>
        <Pressable style={s.prompt} onPress={onCreate} accessibilityRole="button">
          <Avatar name={user.display_name} size={38} />
          <View style={s.main}>
            <Text style={type.bodyMuted}>Kampüsünde neler oluyor?</Text>
            <Text style={type.small}>{user.university_short_name}</Text>
          </View>
          <Ionicons name="create-outline" size={22} color={colors.primary} />
        </Pressable>
      </>}
      {profile && <ProfileHeader profile={profile} university={user.university_name} own={own}
        onEdit={onEdit} busy={busy === 'follow'} onFollow={() => void run('follow', async () => {
          const updated = await api.follow(profile.id, !profile.following);
          setData(current => current && { ...current, profile: updated });
        })} />}
    </>}
    renderItem={({ item }) => <PostRow post={item} disabled={!!busy} onLike={() => like(item)}
      onProfile={author ? undefined : () => onProfile(item.author_id)} />}
    ListEmptyComponent={data && !error ? <EmptyState icon="chatbubbles-outline"
      title={own ? 'İlk gönderini paylaş' : following ? 'Takip akışın boş' : 'Henüz gönderi yok'}
      description={following ? 'Kampüs akışındaki isimlere dokunarak öğrencileri takip edebilirsin.' :
        author && !own ? 'Bu öğrenci henüz paylaşım yapmadı.' : 'Kampüsünden bir an paylaş veya bir soru sor.'}>
      {following ? <Button label="Kampüsü keşfet" onPress={() => onFilter(false)} /> :
        (!author || own) && <Button label="Gönderi oluştur" onPress={onCreate} />}
    </EmptyState> : undefined}
    ListFooterComponent={error ? (data?.posts.length ? retry : undefined) :
      busy === 'more' || !data ? <ActivityIndicator style={s.notice} color={colors.primary} /> : undefined} />;
}

const line = { borderBottomWidth: 1, borderBottomColor: colors.hairline };
const s = StyleSheet.create({
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  profile: { paddingHorizontal: 18, paddingTop: 20, gap: 10, ...line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stat: { flex: 1, alignItems: 'center' },
  section: { paddingVertical: 13, alignSelf: 'flex-start', borderBottomWidth: 3, borderBottomColor: colors.primary },
  action: { minHeight: 42, marginTop: 4 },
  tabs: { flexDirection: 'row', ...line },
  tab: { paddingVertical: 14, color: colors.muted, fontSize: 15 },
  active: { color: colors.primary, borderBottomWidth: 3, borderBottomColor: colors.primary },
  prompt: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12, ...line },
  post: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: 16, ...line },
  main: { flex: 1, gap: 4 },
  byline: { flex: 1, fontWeight: '700', fontSize: 15, color: colors.navy },
  like: { alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  notice: { padding: 16, gap: 8 },
});

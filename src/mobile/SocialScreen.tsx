import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, errorMessage, PeopleList, Post, PostView, SocialProfile, Timeline, User } from './api';
import { CampusArt } from './CampusArt';
import { COVER_RATIO, profileLink } from './profileTools';
import { Photo } from './Photos';
import { People, Replies, Report, Sheet } from './ProfileLists';
import { Button, Chip, EmptyState, ErrorMessage } from './components';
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
  user: User; bottomSpace: number; author?: string; following: boolean; notice: string | null;
  backupPrompt: React.ReactNode;
  collection?: 'saved' | 'liked'; onBlocked: () => void;
  onFilter: (following: boolean) => void; onProfile: (id: string) => void;
  onCreate: () => void; onEdit: () => void; onSessionChanged: () => void;
};

type ProfileTab = 'posts' | 'replies' | 'media';
const tabs = { posts: 'Gönderiler', replies: 'Yanıtlar', media: 'Medya' } as const;

function ProfileHeader({ profile, university, own, busy, tab, onTab, onEdit, onFollow, onPeople, onOptions }: {
  profile: SocialProfile; university: string; own: boolean; busy: boolean; tab: ProfileTab;
  onTab: (tab: ProfileTab) => void; onEdit: () => void; onFollow: () => void;
  onPeople: (list: PeopleList) => void; onOptions: () => void;
}) {
  async function share() {
    try { await Share.share({ message: profile.display_name + ' · Kampy\n' + profileLink(profile.id) }); }
    catch { Alert.alert('Profil paylaşılamadı'); }
  }
  const year = profile.study_year == null ? null : profile.study_year === 0 ? 'Hazırlık' : profile.study_year + '. sınıf';
  return <>
    <View style={s.cover}>
      {profile.cover_key ? <Photo label="Kapak fotoğrafı" imageKey={profile.cover_key} style={StyleSheet.absoluteFill} /> : <CampusArt />}
      {!own && <Pressable style={s.options} accessibilityRole="button" accessibilityLabel="Hesap seçenekleri" disabled={busy} onPress={onOptions}>
        <Ionicons name="ellipsis-horizontal" size={23} color={colors.onPrimary} />
      </Pressable>}
    </View>
    <View style={s.profile}>
      <View style={s.profileTools}>
        <View style={s.avatar}><Photo name={profile.display_name} imageKey={profile.avatar_key} size={94} /></View>
        <View style={s.main} />
        <Button label={own ? 'Profili düzenle' : profile.following ? 'Takibi bırak' : 'Takip et'}
          variant={profile.following && !own ? 'secondary' : 'primary'} style={s.action}
          disabled={busy} onPress={own ? onEdit : onFollow} />
        <Pressable style={s.tool} accessibilityRole="button" accessibilityLabel="Profili paylaş" onPress={share}>
          <Ionicons name="share-outline" size={21} color={colors.primary} />
        </Pressable>
      </View>
      <View>
        <Text style={s.displayName}>{profile.display_name} <Ionicons name="checkmark-circle" accessibilityLabel="Doğrulanmış öğrenci" size={19} color={colors.primary} /></Text>
        {!own && profile.username && <Text style={type.bodyMuted}>@{profile.username}</Text>}
      </View>
      {profile.bio ? <Text style={type.body}>{profile.bio}</Text> : null}
      <View style={s.education}>
        <Ionicons name="school-outline" size={18} color={colors.blue} />
        <View style={s.details}>
          <Text style={s.university}>{university}</Text>
          {(profile.department_name || year) && <Text style={type.small}>{[profile.department_name, year].filter(Boolean).join(' · ')}</Text>}
        </View>
      </View>
      <View style={s.stats}>
        {(['posts', 'followers', 'following'] as const).map((key, i) =>
          <Pressable key={key} style={[s.stat, i > 0 && s.split]} accessibilityRole="button" disabled={busy}
            onPress={() => key === 'posts' ? onTab('posts') : onPeople(key)}>
            <Text style={type.heading}>{[profile.post_count, profile.follower_count, profile.following_count][i]}</Text>
            <Text style={type.small}>{['Gönderi', 'Takipçi', 'Takip'][i]}</Text>
          </Pressable>)}
      </View>
    </View>
    <View style={s.tabs} accessibilityRole="tablist">{(Object.keys(tabs) as ProfileTab[]).map(key =>
      <Pressable key={key} style={s.stat} accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
        disabled={busy} onPress={() => onTab(key)}>
        <Text style={[s.tab, tab === key && s.active]}>{tabs[key]}</Text>
        {tab === key && <View style={s.underline} />}
      </Pressable>)}</View>
  </>;
}

function PostRow({ post, onProfile, onLike, disabled, onSave, onThread, onPin, showPin }: {
  post: Post; onProfile?: () => void; onLike: () => void; disabled: boolean;
  onSave: () => void; onThread: () => void; onPin?: () => void; showPin: boolean;
}) {
  return <View style={s.post}>
    {showPin && post.pinned && <Text style={s.pinned}><Ionicons name="pin" /> Sabitlenmiş gönderi</Text>}
    <Pressable disabled={!onProfile} onPress={onProfile} style={s.row} accessibilityLabel={post.display_name}>
      <Photo name={post.display_name} imageKey={post.avatar_key} size={44} />
      <View style={s.details}>
        <Text numberOfLines={1} style={s.byline}>{post.display_name}</Text>
        {post.username && <Text numberOfLines={1} style={type.small}>@{post.username}</Text>}
      </View>
      <Text style={type.small}>{relativeTime(post.created_at)}</Text>
    </Pressable>
    {post.body ? <Text selectable style={type.body}>{post.body}</Text> : null}
    {post.image_key && <Photo imageKey={post.image_key} label="Gönderi fotoğrafı" style={s.media} />}
    <View style={s.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={post.liked ? 'Beğeniyi kaldır' : 'Beğen'}
        accessibilityState={{ selected: post.liked }} disabled={disabled} onPress={onLike} style={s.like}>
        <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={22} color={post.liked ? colors.danger : colors.muted} />
        {post.like_count > 0 && <Text style={[type.label, post.liked && { color: colors.danger }]}>{post.like_count}</Text>}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Yanıtlar" onPress={onThread} style={s.like}>
        <Ionicons name="chatbubble-outline" size={20} color={colors.muted} /><Text style={type.small}>Yanıtla</Text>
      </Pressable>
      <View style={s.main} />
      {onPin && <Pressable style={s.iconAction} disabled={disabled} accessibilityRole="button"
        accessibilityLabel={post.pinned ? 'Sabitlemeyi kaldır' : 'Profile sabitle'} onPress={onPin}>
        <Ionicons name={post.pinned ? 'pin' : 'pin-outline'} size={21} color={post.pinned ? colors.primary : colors.muted} />
      </Pressable>}
      <Pressable style={s.iconAction} disabled={disabled} accessibilityRole="button"
        accessibilityLabel={post.saved ? 'Kaydedilenlerden kaldır' : 'Kaydet'} onPress={onSave}>
        <Ionicons name={post.saved ? 'bookmark' : 'bookmark-outline'} size={21} color={post.saved ? colors.primary : colors.muted} />
      </Pressable>
    </View>
  </View>;
}

export function SocialScreen({ user, bottomSpace, author, following, notice, backupPrompt, collection, onBlocked, onFilter, onProfile, onEdit,
  onCreate, onSessionChanged }: Props) {
  const [tab, setTab] = useState<ProfileTab>('posts');
  const [people, setPeople] = useState<PeopleList>();
  const [thread, setThread] = useState<{ id: string; text: string }>();
  const [report, setReport] = useState(false);
  const view: PostView = collection ?? (tab === 'media' ? 'media' : 'posts');
  const [timeline, setData] = useState<Timeline | null>(null);
  // Keep the profile visible while a different tab loads, without mixing its posts.
  const data = (timeline?.view ?? 'posts') === view ? timeline : null;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const lock = useRef(false);
  const own = author === user.id;
  const profile = timeline?.profile;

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
      const result = await api.feed(author, following, previous?.[previous.length - 1]?.id, view);
      setData(previous ? { ...result, posts: [...previous, ...result.posts] } : result);
    });
  }
  // The parent remounts this list when the author or feed filter changes.
  useEffect(() => {
    if (tab !== 'replies') load();
    else setError(null);
  }, [tab]);

  function react(post: Post, action: 'like' | 'save' | 'pin') {
    if (!data) return;
    void run(post.id, async () => {
      if (action === 'pin') {
        await api.pin(post.id, !post.pinned);
        setData(await api.feed(author, following, undefined, view));
        return;
      }
      const change = action === 'like' ? await api.like(post.id, !post.liked) : await api.save(post.id, !post.saved);
      const remove = (collection === 'liked' && action === 'like') || (collection === 'saved' && action === 'save');
      const posts = remove ? data.posts.filter(p => p.id !== post.id) :
        data.posts.map(p => p.id === post.id ? { ...p, ...change } : p);
      setData({ ...data, posts });
    });
  }

  function options() {
    if (!profile) return;
    Alert.alert(profile.display_name, 'Hesap seçenekleri', [
      { text: 'Şikâyet et', onPress: () => setReport(true) },
      { text: 'Engelle', style: 'destructive', onPress: () => Alert.alert('Hesabı engelle?',
        'Birbirinizin paylaşımlarını göremeyeceksiniz. Karşılıklı takipler kaldırılacak.', [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Engelle', style: 'destructive', onPress: () => void run('block', async () => {
            await api.block(profile.id, true);
            onBlocked();
          }) },
        ]) },
      { text: 'Vazgeç', style: 'cancel' },
    ]);
  }
  function visit(id: string) {
    setThread(undefined);
    setPeople(undefined);
    if (id !== author) onProfile(id);
  }

  const retry = <View style={s.notice}><ErrorMessage message={error} />
    <Button label="Yenile" onPress={() => load()} /></View>;

  const header = <>
      {error && retry}
      {notice && <View style={s.notice}><Chip icon="checkmark-circle" label={notice} tone="success" /></View>}
      {backupPrompt && <View style={s.notice}>{backupPrompt}</View>}
      {!author && !collection && <>
        <View accessibilityRole="tablist" style={s.tabs}>
          {['Kampüs', 'Takip edilenler'].map((label, i) => {
            const active = following === Boolean(i);
            return <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }}
              style={s.stat} onPress={() => onFilter(Boolean(i))}>
              <Text style={[s.tab, active && s.active]}>{label}</Text>
              {active && <View style={s.underline} />}
            </Pressable>;
          })}
        </View>
        <Pressable style={s.prompt} onPress={onCreate} accessibilityRole="button">
          <Photo name={user.display_name} imageKey={user.avatar_key} size={38} />
          <Text style={[type.bodyMuted, s.main]}>Kampüste neler oluyor?</Text>
          <Ionicons name="images-outline" size={22} color={colors.primary} />
        </Pressable>
      </>}
      {profile && <ProfileHeader profile={profile} university={user.university_name} own={own}
        tab={tab} onTab={setTab} onPeople={setPeople} onOptions={options}
        onEdit={onEdit} busy={!!busy} onFollow={() => void run('follow', async () => {
          const updated = await api.follow(profile.id, !profile.following);
          setData(current => current && { ...current, profile: updated });
        })} />}
    </>;

  return <>
    {people && author && <Sheet title={people === 'followers' ? 'Takipçiler' : 'Takip edilenler'} close={() => setPeople(undefined)}>
      <People list={people} author={author} onProfile={visit} />
    </Sheet>}
    {thread && <Sheet title="Yanıtlar" close={() => setThread(undefined)}>
      <Replies target={{ post_id: thread.id }} onProfile={visit} header={<Text style={[type.body, s.notice]}>{thread.text}</Text>} />
    </Sheet>}
    {report && author && <Report id={author} close={() => setReport(false)} />}
    {tab === 'replies' && author && profile
      ? <Replies bottomSpace={bottomSpace} target={{ author }} header={header} onProfile={visit} onThread={(id, text) => setThread({ id, text })} />
    : <FlatList style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace }} data={data?.posts ?? []} keyExtractor={post => post.id}
    refreshing={busy === 'refresh' && !!data} onRefresh={() => load()}
    onEndReached={() => { if (data?.has_more && !error) load(true); }} onEndReachedThreshold={0.5}
    ListHeaderComponent={header}
    renderItem={({ item }) => <PostRow post={item} disabled={!!busy} onLike={() => react(item, 'like')}
      onSave={() => react(item, 'save')} onThread={() => setThread({ id: item.id, text: item.body ?? '' })}
      showPin={!!author && tab === 'posts'} onPin={own && tab === 'posts' ? () => react(item, 'pin') : undefined}
      onProfile={author ? undefined : () => onProfile(item.author_id)} />}
    ListEmptyComponent={data && !error ? collection || tab === 'media' ? <EmptyState icon="albums-outline"
      title={collection === 'liked' ? 'Beğendiğin gönderi yok' : collection ? 'Kaydedilen gönderi yok' : 'Henüz fotoğraf yok'}
      description={collection ? 'Gönderilerdeki kalp ve yer imi düğmelerini kullanabilirsin.' : 'Fotoğraflı gönderiler burada görünür.'} />
      : <EmptyState icon="chatbubbles-outline"
      title={own ? 'İlk gönderini paylaş' : following ? 'Takip akışın boş' : 'Henüz gönderi yok'}
      description={following ? 'Kampüs akışındaki isimlere dokunarak öğrencileri takip edebilirsin.' :
        author && !own ? 'Bu öğrenci henüz paylaşım yapmadı.' : 'Kampüsünden bir an paylaş veya bir soru sor.'}>
      {following ? <Button label="Kampüsü keşfet" onPress={() => onFilter(false)} /> :
        (!author || own) && <Button label="Gönderi oluştur" onPress={onCreate} />}
    </EmptyState> : undefined}
    ListFooterComponent={error ? (data?.posts.length ? retry : undefined) :
      busy === 'more' || !data ? <ActivityIndicator style={s.notice} color={colors.primary} /> : undefined} />}
  </>;
}

const line = { borderBottomWidth: 1, borderBottomColor: colors.hairline };
const s = StyleSheet.create({
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  profile: { paddingHorizontal: 18, gap: 10 },
  cover: { width: '100%', aspectRatio: COVER_RATIO, backgroundColor: colors.tint, overflow: 'hidden' },
  profileTools: { marginTop: -44, flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  split: { borderLeftWidth: 1, borderLeftColor: colors.border },
  stats: { flexDirection: 'row', backgroundColor: colors.background, borderRadius: 18, paddingVertical: 10, marginTop: 3 },
  action: { minHeight: 44, flexShrink: 1, paddingHorizontal: 14, borderRadius: 22, marginBottom: 3 },
  avatar: { padding: 4, borderRadius: 52, backgroundColor: colors.surface },
  displayName: { ...type.title, fontSize: 25, lineHeight: 31, letterSpacing: -0.7 },
  education: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  university: { ...type.label, color: colors.slate },
  tool: { width: 44, height: 44, borderRadius: 22, marginBottom: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint },
  options: { position: 'absolute', top: 12, right: 16, backgroundColor: '#142D4DAA', borderRadius: 22,
    width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  media: { width: '100%', aspectRatio: 1.35, borderRadius: 18 },
  tabs: { flexDirection: 'row', paddingHorizontal: 10, ...line },
  tab: { paddingVertical: 16, color: colors.muted, fontSize: 15, fontWeight: '600' },
  active: { color: colors.primary, fontWeight: '700' },
  underline: { position: 'absolute', bottom: 0, width: 44, height: 3, borderRadius: 2, backgroundColor: colors.primary },
  prompt: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 14,
    marginBottom: 2, padding: 11, paddingRight: 17, borderRadius: 22, backgroundColor: colors.background, gap: 12 },
  post: { gap: 10, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 4, ...line },
  main: { flex: 1 },
  details: { flex: 1, gap: 2 },
  pinned: { ...type.small, color: colors.primary, fontWeight: '600' },
  byline: { fontWeight: '700', fontSize: 16, color: colors.ink, letterSpacing: -0.2 },
  like: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconAction: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  notice: { padding: 16, gap: 8 },
});

import { Ionicons } from '@expo/vector-icons';
import React, { memo, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, FlatList, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, errorMessage, PeopleList, Person, Post, PostView, Reply, SocialProfile, Timeline, User } from './api';
import { PostBody } from './PostText';
import { RepostSheet } from './RepostSheet';
import { PostMenu } from './PostMenu';
import { CampusArt } from './CampusArt';
import { COVER_RATIO, doubleTapAction, heartFrames, heartScale, postLink, profileLink, relativeTime, tabOffset } from './profileTools';
import { Gallery, Photo } from './Photos';
import { moveTo, newPlace, Place, useListPlace } from './place';
import { useTap } from './ZoomPhoto';
import { Likers, People, Replies, Report, Sheet, TagSheet } from './ProfileLists';
import { Button, Chip, EmptyState, ErrorMessage, IconName } from './components';
import { react, repost, withPending } from './postStore';
import { colors, type } from './theme';
import { applyPosts, applyProfile, applyTimeline, publish, subscribe, tracked, unwrap } from './timeline';

/** `post` lets the page open with what is already on screen, `write` also opens the keyboard, to `answer` a comment. */
export type OpenPost = (id: string, options?: { post?: Post; write?: boolean; answer?: Reply }) => void;

type Props = {
  /** A hidden feed stays mounted so that coming back finds the same place. */
  visible?: boolean;
  user: User; bottomSpace: number; author?: string; following: boolean; notice: string | null;
  backupPrompt: React.ReactNode;
  collection?: 'saved' | 'liked' | 'archive'; onPost: OpenPost; onBlocked: () => void;
  onFilter: (following: boolean) => void; onProfile: (id: string) => void;
  /** Opens the search, offered while the reader follows nobody. */
  onExplore?: () => void;
  onMessage?: (person: Person) => void; onCreate: () => void; onEdit: () => void; onSessionChanged: () => void;
};

const NEAR_TOP = 80;
const slop = { top: 4, bottom: 4, left: 8, right: 8 };
type ProfileTab = 'posts' | 'replies';
const tabs = { posts: 'Gönderiler', replies: 'Yanıtlar' } as const;

function ProfileHeader({ profile, university, own, busy, tab, onTab, onTabs, onEdit, onFollow, onMessage, onPeople, onOptions }: {
  profile: SocialProfile; university: string; own: boolean; busy: boolean; tab: ProfileTab;
  onTab: (tab: ProfileTab) => void; onEdit: () => void; onFollow: () => void; onMessage?: (person: Person) => void;
  onPeople: (list: PeopleList) => void; onOptions: () => void; onTabs: (height: number) => void;
}) {
  async function share() {
    try { await Share.share({ message: profile.display_name + ' · Kampy\n' + profileLink(profile.id) }); }
    catch { Alert.alert('Profil paylaşılamadı'); }
  }
  const year = profile.study_year == null ? null : profile.study_year === 0 ? 'Hazırlık' : profile.study_year + '. sınıf';
  return <>
    <View style={s.cover}>
      {profile.cover_key ? <Photo label="Kapak fotoğrafı" imageKey={profile.cover_key} style={StyleSheet.absoluteFill} /> : <View style={s.art}><CampusArt /></View>}
      {!own && <Pressable style={s.options} accessibilityRole="button" accessibilityLabel="Hesap seçenekleri" disabled={busy} onPress={onOptions}>
        <Ionicons name="ellipsis-horizontal" size={23} color={colors.onPrimary} />
      </Pressable>}
    </View>
    <View style={s.profile}>
      <View style={s.summary}>
        <View style={s.avatar}><Photo name={profile.display_name} imageKey={profile.avatar_key} size={76} /></View>
        <View style={s.stats}>
          {(['posts', 'followers', 'following'] as const).map((key, i) => {
            const count = [profile.post_count, profile.follower_count, profile.following_count][i];
            const label = ['gönderi', 'takipçi', 'takip'][i];
            return <Pressable key={key} style={s.stat} accessibilityRole="button" accessibilityLabel={count + ' ' + label}
              onPress={() => key === 'posts' ? onTab('posts') : onPeople(key)}>
              <Text style={s.number} numberOfLines={1}>{count}</Text>
              <Text style={type.small} numberOfLines={1} maxFontSizeMultiplier={1.3}>{label}</Text>
            </Pressable>;
          })}
        </View>
      </View>
      <View style={s.identity}>
        <Text style={type.heading}>{profile.display_name}</Text>
        {!own && profile.username && <Text style={type.small}>@{profile.username}</Text>}
        <Text style={type.small}>{[university, profile.department_name, year].filter(Boolean).join(' · ')}</Text>
      </View>
      {profile.bio ? <Text style={type.body}>{profile.bio}</Text> : null}
      <View style={s.profileActions}>
        <ProfileButton label={own ? 'Profili düzenle' : profile.following ? 'Takibi bırak' : 'Takip et'}
          primary={!own && !profile.following} disabled={busy} onPress={own ? onEdit : onFollow} />
        {!own && onMessage ? <>
          <ProfileButton label="Mesaj" name="Mesaj gönder" onPress={() => onMessage(profile)} />
          <ProfileButton icon="share-outline" label="Profili paylaş" onPress={share} />
        </> : <ProfileButton label="Paylaş" name="Profili paylaş" onPress={share} />}
      </View>
    </View>
    <View style={s.tabs} accessibilityRole="tablist" onLayout={e => onTabs(e.nativeEvent.layout.height)}>{(Object.keys(tabs) as ProfileTab[]).map(key =>
      <Pressable key={key} style={s.stat} accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
        onPress={() => onTab(key)}>
        <Text style={[s.tab, tab === key && s.active]}>{tabs[key]}</Text>
        {tab === key && <View style={s.underline} />}
      </Pressable>)}</View>
  </>;
}

function ProfileButton({ label, icon, name = label, primary = false, disabled = false, onPress }: {
  /** Shown instead of the label, in a narrow button. */
  icon?: IconName; label: string; name?: string; primary?: boolean; disabled?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ disabled }} disabled={disabled}
    hitSlop={{ top: 3, bottom: 3 }} onPress={onPress}
    style={({ pressed }) => [s.profileButton, icon ? s.iconButton : s.wideButton, primary && s.follow, (pressed || disabled) && s.faded]}>
    {icon ? <Ionicons name={icon} size={19} color={colors.navy} />
      : <Text style={[type.label, primary && { color: colors.onPrimary }]} numberOfLines={1}>{label}</Text>}
  </Pressable>;
}

function PostRow({ open, me, post, sharer, onComment, onRepost, visit, onProfile, onLike, visible = true, onSave, onThread, onMenu, showPin }: {
  /** The repost that brought this original here. */
  sharer?: Post; onComment?: () => void; onRepost: () => void;
  open: (id: string) => void; me: string; post: Post; visit: (id: string) => void; onProfile?: () => void; onLike: () => void; visible?: boolean;
  onSave: () => void; onThread?: () => void; onMenu: () => void; showPin: boolean;
}) {
  const [tag, setTag] = useState<string>();
  const [sharing, setSharing] = useState(false);
  const [likers, setLikers] = useState(false);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) return;
    setTag(undefined);
    setSharing(false);
    setLikers(false);
  }, [visible]);
  function likeOnly() {
    const action = doubleTapAction(post.liked, post.archived);
    if (action === 'ignore') return;
    pulse.setValue(0);
    Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }).start();
    if (action === 'like') onLike();
  }
  const tap = useTap(onThread, post.archived ? undefined : likeOnly);
  const pinned = (sharer ?? post).pinned;
  // A repost whose original was hidden or deleted has nothing left to like or answer.
  const empty = post.is_repost && !post.source;
  const images = post.image_keys ?? (post.image_key ? [post.image_key] : []);
  // The post's own page uses the full width; in a list the text lines up beside the photo of its author.
  const page = !onThread;
  const indent = !page && s.indent;
  const content = <>
    {(!!post.body || post.has_source || images.length > 0) && <View style={s.content}>
      {!!post.body && <Pressable accessibilityRole="button" onPress={tap}>
        <PostBody post={post} visit={visit} search={setTag} />
      </Pressable>}
      {post.has_source && <>
        {post.is_repost && <Text style={s.context}><Ionicons name="repeat" /> Yeniden paylaştı</Text>}
        {post.source ? <Pressable accessibilityRole="button" accessibilityHint="Özgün gönderiyi açar" style={s.source} onPress={() => open(post.source!.id)}>
          <Text style={type.label} numberOfLines={1}>{post.source.display_name} {post.source.username && <Text style={s.meta}>@{post.source.username}</Text>}</Text>
          {!!post.source.body && <Text numberOfLines={6} style={type.body}>{post.source.body}</Text>}
          {!!post.source.image_key && <Photo label="Özgün gönderi fotoğrafı" imageKey={post.source.image_key} style={{ width: '100%', height: 170, borderRadius: 12 }} />}
        </Pressable> : <Text style={type.bodyMuted}>Özgün gönderiye erişilemiyor.</Text>}
      </>}
      {images.length > 0 && <Gallery images={images} onDoubleTap={post.archived ? undefined : likeOnly} />}
      <View pointerEvents="none" style={s.heart}>
        <Animated.View style={{ opacity: pulse.interpolate({ inputRange: heartFrames, outputRange: [0, 1, 1, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: heartFrames, outputRange: heartScale }) }] }}>
          <Ionicons name="heart" size={images.length ? 82 : 42} color={colors.danger} />
        </Animated.View>
      </View>
    </View>}
    {page && <Text style={[type.small, s.date]}>
      {new Date(post.created_at).toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
      {post.edited_at ? ' · Düzenlendi' : ''}
    </Text>}
    {!empty && <View style={s.actions}>
      <View style={s.control}>
        <Pressable accessibilityRole="button" accessibilityLabel={post.liked ? 'Beğeniyi kaldır' : 'Beğen'} hitSlop={slop}
          accessibilityState={{ selected: post.liked }} disabled={post.archived} onPress={post.liked ? onLike : likeOnly} style={s.icon}>
          <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={20} color={post.liked ? colors.danger : colors.muted} />
        </Pressable>
        {post.like_count > 0 && <Pressable accessibilityRole="button" accessibilityLabel={post.like_count + ' beğeni, beğenenleri gör'}
          hitSlop={slop} onPress={() => setLikers(true)} style={s.count}>
          <Text style={[type.small, post.liked && { color: colors.danger }]}>{post.like_count}</Text>
        </Pressable>}
      </View>
      {onThread && <Pressable accessibilityRole="button" accessibilityLabel={(post.comment_count ?? 0) + ' yorum, yorum yaz'}
        hitSlop={slop} onPress={onComment ?? onThread} style={s.control}>
        <Ionicons name="chatbubble-outline" size={18} color={colors.muted} />
        {post.comment_count > 0 && <Text style={type.small}>{post.comment_count}</Text>}
      </Pressable>}
      {!post.archived && !post.is_repost && <Pressable style={s.control} hitSlop={slop} disabled={!post.reposted && post.can_repost === false && post.can_quote === false} accessibilityRole="button"
        accessibilityLabel={post.repost_count + ' yeniden paylaşım, paylaşım seçenekleri'} onPress={() => setSharing(true)}>
        <Ionicons name="repeat" size={21} color={post.reposted ? colors.primary : colors.muted} />
        {post.repost_count > 0 && <Text style={[type.small, post.reposted && { color: colors.primary }]}>{post.repost_count}</Text>}
      </Pressable>}
      {page && !post.archived && <Pressable style={s.control} hitSlop={slop} accessibilityRole="button" accessibilityLabel="Bağlantıyı paylaş"
        onPress={() => void Share.share({ message: postLink(post.id) }).catch(() => Alert.alert('Paylaşılamadı'))}>
        <Ionicons name="share-outline" size={20} color={colors.muted} />
      </Pressable>}
      {!post.archived && <Pressable style={s.icon} hitSlop={slop} accessibilityRole="button" accessibilityState={{ selected: post.saved }}
        accessibilityLabel={post.saved ? 'Kaydedilenlerden kaldır' : 'Kaydet'} onPress={onSave}>
        <Ionicons name={post.saved ? 'bookmark' : 'bookmark-outline'} size={19} color={post.saved ? colors.primary : colors.muted} />
      </Pressable>}
    </View>}
  </>;
  return <View style={s.post}>
    {sharing && <RepostSheet post={post} onRepost={onRepost} close={() => setSharing(false)} />}
    {tag && <TagSheet tag={tag} close={() => setTag(undefined)} open={open} />}
    {likers && <Likers target={{ post_id: post.id }} close={() => setLikers(false)} onProfile={visit} />}
    {showPin && pinned && <Text style={[s.context, indent]}><Ionicons name="pin" /> Sabitlenmiş gönderi</Text>}
    {sharer && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => visit(sharer.author_id)}>
      <Text numberOfLines={1} style={[s.context, indent]}><Ionicons name="repeat" /> {sharer.author_id === me ? 'Yeniden paylaştın' : sharer.display_name + ' yeniden paylaştı'}</Text>
    </Pressable>}
    <View style={s.columns}>
      <Pressable disabled={!onProfile} onPress={onProfile} accessibilityRole="button" accessibilityLabel={post.display_name + ' profili'}>
        <Photo name={post.display_name} imageKey={post.avatar_key} size={40} />
      </Pressable>
      <View style={s.main}>
        <View style={s.author}>
          <Pressable disabled={!onProfile} onPress={onProfile} style={[s.author, s.main]}>
            <Text numberOfLines={1} style={s.byline}>{post.display_name}</Text>
            {!page && <Text style={s.meta}>{relativeTime(post.created_at)}{post.edited_at ? ' · düzenlendi' : ''}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Gönderi seçenekleri" hitSlop={8} onPress={onMenu} style={s.menu}>
            <Ionicons name="ellipsis-horizontal" size={19} color={colors.muted} />
          </Pressable>
        </View>
        {page && post.username && <Text style={s.meta}>@{post.username}</Text>}
        {!!post.location && <Text style={s.meta} numberOfLines={1}><Ionicons name="location-outline" size={13} /> {post.location}</Text>}
        {post.archived && <Text style={s.context}>Arşivde · Yalnızca sen</Text>}
        {!page && content}
      </View>
    </View>
    {page && content}
  </View>;
}

export function PostDetail({ open, id, initial, write, answer, user, close, onProfile, onSessionChanged }: {
  initial?: Post; write?: boolean; answer?: Reply; open: OpenPost; id: string; user: User; close: () => void;
  onProfile: (id: string) => void; onSessionChanged: () => void;
}) {
  const [post, setPost] = useState(initial);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown = useRef(initial);
  const request = useRef(0);

  function show(next?: Post) {
    shown.current = next;
    setPost(next);
  }

  async function load() {
    const current = ++request.current;
    setBusy(true);
    setError(null);
    try {
      const [fresh] = await tracked<Post[]>(async () => [withPending(await api.post(id))], (posts, event) => applyPosts(posts, event));
      if (request.current !== current || !fresh) return;
      const original = unwrap(fresh).post;
      if (original.id !== id) { open(original.id, { post: original, write, answer }); return; }
      show(fresh);
      publish({ type: 'patch', id, change: () => fresh });
    } catch (e) {
      if (request.current !== current) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) onSessionChanged();
      if (e instanceof ApiError && e.status === 404) {
        show(undefined);
        publish({ type: 'remove', id });
      }
      setError(errorMessage(e, 'Gönderi yüklenemedi.'));
    } finally { if (request.current === current) setBusy(false); }
  }
  useEffect(() => {
    const stop = subscribe(event => {
      if (!shown.current) return;
      const [next] = applyPosts([shown.current], event);
      if (next === shown.current) return;
      show(next);
      if (!next) close();
    });
    void load();
    return () => { stop(); request.current++; };
  }, [id]);
  const retry = error ? <View style={s.notice}><ErrorMessage message={error} />
    <Button label="Yenile" onPress={() => void load()} /></View> : null;
  return <Sheet title="Gönderi" close={close}>
    {post ? <>
      {menu && <PostMenu post={post} own={post.author_id === user.id} close={() => setMenu(false)} />}
      <Replies me={user} write={write} answer={answer} onOpen={open} post={post} onCountChange={() => void load()} target={{ post_id: id }} onRefresh={() => { if (!busy) void load(); }} onProfile={onProfile} header={<>
        {retry}
        <PostRow open={open} me={user.id} visit={onProfile} post={post} onProfile={() => onProfile(post.author_id)} showPin
          onMenu={() => setMenu(true)}
          onLike={() => react(post, 'like', onSessionChanged)} onSave={() => react(post, 'save', onSessionChanged)}
          onRepost={() => repost(post, user.id, onSessionChanged)} />
      </>} />
    </> : retry ?? <ActivityIndicator style={s.notice} color={colors.primary} />}
  </Sheet>;
}

// While hidden, the feed skips its parent's renders, for example on every letter typed in the composer.
/** One list of posts: a feed, a collection, search results, or the posts of a profile. */
export function Posts({ visible, user, author, following, collection, find, view, place: given, header, bottomSpace, onLoaded, onPost, onFilter, onExplore, onCreate, visit, onSessionChanged }:
  Pick<Props, 'user' | 'author' | 'following' | 'collection' | 'bottomSpace' | 'onPost' | 'onFilter' | 'onExplore' | 'onCreate' | 'onSessionChanged'> & {
    /** Shows the posts that contain these words. */
    find?: string;
    visible: boolean; view: PostView; place?: Place; header: React.ReactNode; visit: (id: string) => void;
    onLoaded: (profile: SocialProfile | null) => void;
  }) {
  const [data, setData] = useState<Timeline | null>(null);
  const [menu, setMenu] = useState<{ post: Post; pinnedRepost?: Post }>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<'refresh' | 'more' | 'quiet' | null>(null);
  const list = useRef<FlatList<Post>>(null);
  const { place, minHeight, onHeader, props } = useListPlace(given, list);
  const request = useRef(0);
  const stale = useRef(false);
  // A new post exists, but the reader was further down when it arrived.
  const waiting = useRef(false);
  const loadedAt = useRef(0);
  const wasVisible = useRef(visible);
  const own = author === user.id;
  const pins = !!author && view === 'posts';

  function failed(err: unknown) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSessionChanged();
    setError(errorMessage(err, 'İşlem tamamlanamadı.'));
  }

  async function load(mode: 'refresh' | 'more' | 'quiet' = 'refresh') {
    const current = ++request.current;
    const more = mode === 'more';
    setLoading(mode);
    setError(null);
    try {
      const page = await tracked(async () => {
        const before = more ? data?.posts[data.posts.length - 1]?.id : undefined;
        const result = await (find ? api.searchPosts(find, before) : api.feed(author, following, before, view));
        return { ...result, posts: result.posts.map(withPending) };
      }, applyTimeline);
      if (request.current !== current) return;
      if (!more) {
        stale.current = false;
        waiting.current = false;
        loadedAt.current = Date.now();
      }
      onLoaded(page.profile);
      setData(old => !more || !old ? page :
        { ...page, posts: [...old.posts, ...page.posts.filter(post => !old.posts.some(p => p.id === post.id))] });
    } catch (err) {
      if (request.current === current) failed(err);
    } finally { if (request.current === current) setLoading(null); }
  }
  const reload = useRef(load);
  reload.current = load;

  // The parent remounts this list when the author or feed filter changes.
  useEffect(() => {
    void load();
    const stop = subscribe(event => {
      if (event.type === 'stale') stale.current = true;
      else if (event.type === 'follow') stale.current = stale.current || following;
      else if (event.type === 'new') {
        if (collection || find || (author ? !own : event.only === 'profile')) return;
        // New posts belong at the top; anyone reading further down keeps their place.
        if (place.offset < NEAR_TOP) void reload.current('quiet');
        else waiting.current = true;
      } else {
        setData(old => old && applyTimeline(old, event));
        if (event.type === 'pin' && own && pins && place.offset < NEAR_TOP) void reload.current('quiet');
      }
    });
    return () => { stop(); request.current++; };
  }, []);

  useEffect(() => {
    if (visible === wasVisible.current) return;
    wasVisible.current = visible;
    if (!visible) setMenu(undefined);
    else if (stale.current || (place.offset < NEAR_TOP && (waiting.current || Date.now() - loadedAt.current > 30000))) void load('quiet');
  }, [visible]);

  const retry = <View style={s.notice}><ErrorMessage message={error} />
    <Button label="Yenile" onPress={() => void load()} /></View>;

  return <>
    {menu && <PostMenu post={menu.post} pinnedRepost={menu.pinnedRepost} own={menu.post.author_id === user.id} close={() => setMenu(undefined)} />}
    <FlatList ref={list} {...props} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace, minHeight }}
      data={data?.posts ?? []} keyExtractor={post => post.id}
      scrollsToTop={visible} onScroll={event => {
        props.onScroll(event);
        if (visible && waiting.current && !loading && place.offset < NEAR_TOP) void load('quiet');
      }}
      refreshing={loading === 'refresh' && !!data} onRefresh={() => void load()}
      onEndReached={() => { if (data?.has_more && !loading && !error && !menu) void load('more'); }} onEndReachedThreshold={0.5}
      ListHeaderComponent={<View onLayout={onHeader}>{error && retry}{header}</View>}
      renderItem={({ item }) => {
        // Saved and liked lists hold the row itself, so it must stay the one that can be removed.
        const { post, sharer } = collection ? { post: item, sharer: undefined } : unwrap(item);
        return <PostRow open={onPost} me={user.id} visit={visit} post={post} sharer={sharer} visible={visible}
          onLike={() => react(post, 'like', onSessionChanged)} onSave={() => react(post, 'save', onSessionChanged)}
          onRepost={() => repost(post, user.id, onSessionChanged)} onMenu={() => setMenu({ post, pinnedRepost: own && sharer?.pinned ? sharer : undefined })}
          onThread={() => onPost(post.id, { post })} onComment={() => onPost(post.id, { post, write: true })}
          showPin={pins}
          onProfile={post.author_id === author ? undefined : () => visit(post.author_id)} />;
      }}
      ListEmptyComponent={data && !error ? find ? <EmptyState icon="search-outline" title="Gönderi bulunamadı" description="Daha kısa veya farklı bir kelime dene." />
        : collection ? <EmptyState icon="albums-outline"
        title={collection === 'archive' ? 'Arşivin boş' : collection === 'liked' ? 'Beğendiğin gönderi yok' : 'Kaydedilen gönderi yok'}
        description={collection === 'archive' ? 'Arşivlediğin gönderileri yalnızca sen görebilirsin.' : 'Gönderilerdeki kalp ve yer imi düğmelerini kullanabilirsin.'} />
        : <EmptyState icon="chatbubbles-outline"
        title={own ? 'İlk gönderini paylaş' : following ? 'Takip akışın boş' : 'Henüz gönderi yok'}
        description={following ? 'Kampüsündeki öğrencileri bulup takip edebilirsin.' :
          author && !own ? 'Bu öğrenci henüz paylaşım yapmadı.' : 'Kampüsünden bir an paylaş veya bir soru sor.'}>
        {following ? <Button label="Kampüsü keşfet" onPress={onExplore ?? (() => onFilter(false))} /> :
          (!author || own) && <Button label="Gönderi oluştur" onPress={onCreate} />}
      </EmptyState> : undefined}
      ListFooterComponent={error ? (data?.posts.length ? retry : undefined) :
        loading === 'more' || !data ? <ActivityIndicator style={s.notice} color={colors.primary} /> : undefined} />
  </>;
}

// While hidden, the feed skips its parent's renders, for example on every letter typed in the composer.
export const SocialScreen = memo(function SocialScreen(screen: Props) {
  const { visible = true, user, onPost, bottomSpace, author, following, notice, backupPrompt, collection, onBlocked, onFilter, onProfile, onEdit,
    onMessage, onExplore, onCreate, onSessionChanged } = screen;
  const [tab, setTab] = useState<ProfileTab>('posts');
  // Tabs stay mounted after the first visit, so each one keeps its rows and its place.
  const [opened, setOpened] = useState<ProfileTab[]>(['posts']);
  const places = useRef({ posts: newPlace(), replies: newPlace() }).current;
  const tabsHeight = useRef(0);
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [people, setPeople] = useState<PeopleList>();
  const [report, setReport] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only account actions use this.
  const [busy, setBusy] = useState(false);
  const own = author === user.id;

  useEffect(() => subscribe(event => setProfile(old => old && applyProfile(old, event, user.id))), [user.id]);
  useEffect(() => {
    if (visible) return;
    setPeople(undefined);
    setReport(false);
  }, [visible]);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await work(); }
    catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSessionChanged();
      setError(errorMessage(err, 'İşlem tamamlanamadı.'));
    } finally { setBusy(false); }
  }

  function selectTab(next: ProfileTab) {
    if (next === tab) return;
    const top = Math.max(0, places[tab].header - tabsHeight.current);
    const offset = tabOffset(places[tab].offset, places[next].offset, top);
    if (offset !== places[next].offset) moveTo(places[next], offset);
    setOpened(old => old.includes(next) ? old : [...old, next]);
    setTab(next);
  }

  function options() {
    if (!profile) return;
    Alert.alert(profile.display_name, 'Hesap seçenekleri', [
      { text: 'Şikâyet et', onPress: () => setReport(true) },
      { text: 'Engelle', style: 'destructive', onPress: () => Alert.alert('Hesabı engelle?',
        'Birbirinizin paylaşımlarını göremeyeceksiniz. Karşılıklı takipler kaldırılacak.', [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Engelle', style: 'destructive', onPress: () => void run(async () => {
            await api.block(profile.id, true);
            onBlocked();
          }) },
        ]) },
      { text: 'Vazgeç', style: 'cancel' },
    ]);
  }
  function visit(id: string) {
    setPeople(undefined);
    if (id !== author) onProfile(id);
  }

  const header = <>
      {error && <View style={s.notice}><ErrorMessage message={error} /></View>}
      {notice && <View style={s.notice}><Chip icon="checkmark-circle" label={notice} tone="success" /></View>}
      {backupPrompt && <View style={s.notice}>{backupPrompt}</View>}
      {!author && !collection && <>
        <View accessibilityRole="tablist" style={s.tabs}>
          {['Kampüs', 'Takip'].map((label, i) => {
            const active = following === Boolean(i);
            return <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }}
              style={s.stat} onPress={() => onFilter(Boolean(i))}>
              <Text style={[s.tab, active && s.active]}>{label}</Text>
              {active && <View style={s.underline} />}
            </Pressable>;
          })}
        </View>
      </>}
      {author && profile && <ProfileHeader profile={profile} university={user.university_name} own={own}
        tab={tab} onTab={selectTab} onTabs={height => { tabsHeight.current = height; }} onPeople={setPeople} onOptions={options} onMessage={onMessage}
        onEdit={onEdit} busy={busy} onFollow={() => void run(async () => {
          const updated = await api.follow(profile.id, !profile.following);
          setProfile(updated);
          publish({ type: 'follow', id: updated.id, following: updated.following });
        })} />}
    </>;
  const shared = { user, author, following, collection, header, bottomSpace, onLoaded: setProfile, onPost, onFilter, onExplore, onCreate, visit, onSessionChanged };

  return <>
    {people && author && <Sheet title={people === 'followers' ? 'Takipçiler' : 'Takip edilenler'} close={() => setPeople(undefined)}>
      <People list={people} author={author} onProfile={visit} />
    </Sheet>}
    {report && author && <Report id={author} close={() => setReport(false)} />}
    {!author ? <Posts {...shared} visible={visible} view={collection ?? 'posts'} /> : <View style={s.main}>
      {opened.map(key => {
        const active = tab === key;
        return <View key={key} style={[StyleSheet.absoluteFill, !active && s.hidden]} pointerEvents={active ? 'auto' : 'none'}
          accessibilityElementsHidden={!active} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}>
          {key === 'replies' ? <Replies bottomSpace={bottomSpace} target={{ author }} me={user} header={header} place={places.replies} visible={visible && active}
            onProfile={visit} onOpen={onPost} onThread={id => onPost(id)} onAnswer={reply => onPost(reply.post_id, { write: true, answer: reply })} />
            : <Posts {...shared} view={key} place={places[key]} visible={visible && active} />}
        </View>;
      })}
    </View>}
  </>;
}, (before, after) => before.visible === false && after.visible === false);

const line = { borderBottomWidth: 1, borderBottomColor: colors.hairline };
const s = StyleSheet.create({
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  profile: { paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  number: { ...type.label, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  identity: { gap: 2 },
  profileActions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  profileButton: { minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  wideButton: { flex: 1 },
  iconButton: { width: 46, paddingHorizontal: 0 },
  follow: { backgroundColor: colors.primary, borderColor: colors.primary },
  faded: { opacity: 0.6 },
  // A short band: the posts matter more here than the cover, which keeps its full size in the profile editor.
  cover: { width: '100%', height: 96, backgroundColor: colors.tint, overflow: 'hidden', justifyContent: 'center' },
  source: { padding: 12, gap: 8, borderWidth: 1, borderRadius: 16, borderColor: colors.hairline },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  stats: { flex: 1, flexDirection: 'row', paddingTop: 6 },
  avatar: { padding: 3, marginTop: -26, borderRadius: 41, backgroundColor: colors.surface },
  // Drawn at full size, so that the band shows its middle.
  art: { width: '100%', aspectRatio: COVER_RATIO },
  options: { position: 'absolute', top: 8, right: 12, backgroundColor: '#142D4DAA', borderRadius: 22,
    width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  heart: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  count: { minHeight: 40, minWidth: 24, marginLeft: -7, justifyContent: 'center' },
  tabs: { flexDirection: 'row', paddingHorizontal: 10, ...line },
  tab: { paddingVertical: 13, color: colors.muted, fontSize: 15, fontWeight: '600' },
  active: { color: colors.ink, fontWeight: '700' },
  underline: { position: 'absolute', bottom: 0, width: 44, height: 3, borderRadius: 2, backgroundColor: colors.primary },
  post: { gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, ...line },
  columns: { flexDirection: 'row', gap: 12 },
  indent: { marginLeft: 52 },
  content: { gap: 8, marginTop: 3 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { ...type.small, fontWeight: '400' },
  date: { marginTop: 4 },
  menu: { width: 40, height: 28, alignItems: 'flex-end', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  icon: { minHeight: 40, minWidth: 28, justifyContent: 'center' },
  control: { minHeight: 40, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  main: { flex: 1 },
  context: { ...type.small, fontWeight: '600' },
  byline: { fontWeight: '700', fontSize: 15, lineHeight: 20, color: colors.ink, letterSpacing: -0.2, flexShrink: 1 },
  notice: { padding: 16, gap: 8 },
  hidden: { opacity: 0 },
});

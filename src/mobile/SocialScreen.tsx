import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { ReactElement, memo, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, FlatList, Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Activity, api, ApiError, ClubPage, Collection, errorMessage, PeopleList, Person, PlacePage, Post, PostView, Reply, serverNow, SocialProfile, Timeline, User } from './api';
import { isClub } from './campusLife';
import { PostBody } from './PostText';
import { ReportDesk } from './ReportDesk';
import { RepostSheet } from './RepostSheet';
import { PostMenu } from './PostMenu';
import { CampusArt } from './CampusArt';
import { COVER_RATIO, doubleTapAction, heartFrames, heartScale, relativeTime, tabOffset } from './profileTools';
import { postLink, profileLink } from './links';
import { useOnline, useReconnect } from './ConnectionBar';
import { save, saved } from './device';
import { Gallery, Photo } from './Photos';
import { PostSkeleton } from './Skeleton';
import { moveTo, newPlace, Place, useListPlace } from './place';
import { useTap } from './ZoomPhoto';
import { Likers, People, Replies, Report, ReportForm, Sheet, SheetPage, TagSheet } from './ProfileLists';
import { CategoryLabel, CategorySheet, FilterBar } from './CategoryControls';
import { EventCard, FeedListing, FeedSection, FeedSectionId, feedSections } from './CampusBoard';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { ClubManage } from './ClubManage';
import { CollectionPicker, CollectionShelf } from './Collections';
import { TimeLeft } from './DurationControls';
import { ItemNotice } from './OfferParts';
import { isOver } from './expiry';
import { kindOf, placeLabel } from './campusPlaces';
import { MapPreview, needsPicture } from './MapPreview';
import { openMap } from './openMap';
import type { Category, QuestionState } from './categories';
import { Button, Chip, EmptyState, ErrorMessage, IconName } from './components';
import { react, repost, withPending } from './postStore';
import { colors, type } from './theme';
import { applyPosts, applyProfile, applyTimeline, FeedRow, feedRows, firstPosts, publish, subscribe, tracked, unwrap, withPage } from './timeline';

/** `post` lets the page open with what is already on screen, `write` also opens the keyboard, to `answer` a comment. */
export type OpenPost = (id: string, options?: { post?: Post; write?: boolean; answer?: Reply; focus?: string }) => void;

type Props = {
  /** A hidden feed stays mounted so that coming back finds the same place. */
  visible?: boolean;
  user: User; bottomSpace: number; author?: string; following: boolean; notice: string | null;
  backupPrompt: React.ReactNode;
  collection?: 'saved' | 'liked' | 'archive'; onPost: OpenPost; onBlocked: () => void;
  onFilter: (following: boolean) => void; onProfile: (id: string) => void;
  /** Opens the search, offered while the reader follows nobody. */
  onExplore?: () => void;
  /** What the feed is limited to when it opens. */
  start?: FeedSectionId | 'lost_found';
  /** Opens the club that holds an event of the feed. */
  onClub?: (club: { id: string; name: string }) => void;
  onMessage?: (person: Person) => void; onCreate: () => void; onEdit: () => void; onSessionChanged: () => void;
};

const NEAR_TOP = 80;
const slop = { top: 4, bottom: 4, left: 8, right: 8 };
type ProfileTab = 'posts' | 'replies' | 'reports';
const tabs = { posts: 'Gönderiler', replies: 'Yanıtlar', reports: 'Şikâyetler' } as const;

function ProfileHeader({ profile, university, own, viewer, busy, tab, onTab, onTabs, onEdit, onFollow, onMessage, onPeople, onOptions }: {
  profile: SocialProfile; university: string; own: boolean; busy: boolean; tab: ProfileTab;
  /** A club neither follows nor writes to students. */
  viewer: User;
  onTab: (tab: ProfileTab) => void; onEdit: () => void; onFollow: () => void; onMessage?: (person: Person) => void;
  onPeople: (list: PeopleList) => void; onOptions: () => void; onTabs: (height: number) => void;
}) {
  const [sharing, setSharing] = useState(false);
  // iOS shows its share sheet on top of the menu, so the menu closes afterwards.
  async function share() {
    try { await Share.share({ message: profile.display_name + ' · Kampy\n' + profileLink(profile.id) }); }
    catch { Alert.alert('Profil paylaşılamadı'); }
    setSharing(false);
  }
  async function copy() {
    setSharing(false);
    const copied = await Clipboard.setStringAsync(profileLink(profile.id)).catch(() => false);
    Alert.alert(copied ? 'Bağlantı kopyalandı' : 'Bağlantı kopyalanamadı');
  }
  const year = profile.study_year == null ? null : profile.study_year === 0 ? 'Hazırlık' : profile.study_year + '. sınıf';
  return <>
    {sharing && <MenuModal close={() => setSharing(false)}><MenuPanel title="Profili paylaş" close={() => setSharing(false)}>
      <Option icon="share-outline" label="Bağlantıyı paylaş" onPress={() => void share()} />
      <Option icon="link-outline" label="Bağlantıyı kopyala" onPress={() => void copy()} />
    </MenuPanel></MenuModal>}
    <View style={s.cover}>
      {profile.cover_key ? <Photo label="Kapak fotoğrafı" imageKey={profile.cover_key} style={StyleSheet.absoluteFill} /> : <View style={s.art}><CampusArt /></View>}
      {!own && <Pressable style={s.options} accessibilityRole="button" accessibilityLabel="Hesap seçenekleri" disabled={busy} onPress={onOptions}>
        <Ionicons name="ellipsis-horizontal" size={23} color={colors.onPrimary} />
      </Pressable>}
    </View>
    <View style={s.profile}>
      <View style={s.summary}>
        <View style={s.avatar}><Photo zoom name={profile.display_name} imageKey={profile.avatar_key} size={76} /></View>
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
        {!isClub(viewer) && <ProfileButton label={own ? 'Profili düzenle' : profile.following ? 'Takibi bırak' : 'Takip et'}
          primary={!own && !profile.following} disabled={busy} onPress={own ? onEdit : onFollow} />}
        {!own && onMessage && !isClub(viewer) ? <>
          <ProfileButton label="Mesaj" name="Mesaj gönder" onPress={() => onMessage(profile)} />
          <ProfileButton icon="share-outline" label="Profili paylaş" onPress={() => setSharing(true)} />
        </> : <ProfileButton label="Paylaş" name="Profili paylaş" onPress={() => setSharing(true)} />}
      </View>
    </View>
    <View style={s.tabs} accessibilityRole="tablist" onLayout={e => onTabs(e.nativeEvent.layout.height)}>{(Object.keys(tabs) as ProfileTab[]).filter(key => key !== 'reports' || (own && viewer.admin)).map(key =>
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

function PostRow({ open, user, post, sharer, onComment, onRepost, visit, onProfile, onLike, visible = true, onSave, onThread, onMenu, onSessionChanged, showPin, here, clubHere }: {
  /** The repost that brought this original here. */
  sharer?: Post; onComment?: () => void; onRepost: () => void;
  open: (id: string) => void; user: User; onSessionChanged: () => void; post: Post; visit: (id: string) => void; onProfile?: () => void; onLike: () => void; visible?: boolean;
  onSave: () => void; onThread?: () => void; onMenu: () => void; showPin: boolean;
  /** The place or club whose page this row is on. */
  here?: string; clubHere?: string;
}) {
  const [tag, setTag] = useState<string>();
  const [collecting, setCollecting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [likers, setLikers] = useState(false);
  const [quotes, setQuotes] = useState(false);
  const [atPlace, setAtPlace] = useState(false);
  const [atClub, setAtClub] = useState(false);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) return;
    setTag(undefined);
    setSharing(false);
    setLikers(false);
    setQuotes(false);
    setAtPlace(false);
    setAtClub(false);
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
  const { club } = post;
  // An announcement leads to its club, never to the student who wrote it.
  const openAuthor = club ? club.id === clubHere ? undefined : () => setAtClub(true) : onProfile;
  function closeQuotes() {
    setQuotes(false);
    setSharing(false);
  }
  const quotesPage = <Quotes id={post.id} user={user} close={closeQuotes} onSessionChanged={onSessionChanged}
    visit={id => { closeQuotes(); visit(id); }} />;
  const item = post.category === 'lost_found' ? post.item_status : undefined;
  const content = <>
    {item && <ItemNotice status={item} mine={post.author_id === user.id} />}
    {(!!post.body || post.has_source || images.length > 0) && <View style={s.content}>
      {!!post.body && <Pressable accessibilityRole="button" onPress={tap}>
        <PostBody post={post} visit={visit} search={setTag} />
      </Pressable>}
      {post.has_source && <>
        {post.is_repost && <Text style={s.context}><Ionicons name="repeat" /> Yeniden paylaştı</Text>}
        {post.source ? <Pressable accessibilityRole="button" accessibilityHint="Özgün gönderiyi açar" style={s.source} onPress={() => open(post.source!.id)}>
          <Text style={type.label} numberOfLines={1}>{post.source.display_name} {post.source.username && <Text style={s.meta}>@{post.source.username}</Text>}</Text>
          {!!post.source.body && <Text numberOfLines={6} style={type.body}>{post.source.body}</Text>}
          {!!post.source.image_key && <Photo label="Özgün gönderi fotoğrafı" imageKey={post.source.image_key} width={260} style={{ width: '100%', height: 170, borderRadius: 12 }} />}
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
    {page && !!post.quote_count && <Pressable accessibilityRole="button" accessibilityLabel={'Alıntıları görüntüle, ' + post.quote_count + ' alıntı'}
      onPress={() => setQuotes(true)} style={({ pressed }) => [s.quotes, pressed && s.faded]}>
      <Text style={[type.label, s.main]}>Alıntıları görüntüle</Text>
      <Text style={type.small}>{post.quote_count}</Text>
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </Pressable>}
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
      {!post.archived && !post.is_repost && <Pressable style={s.control} hitSlop={slop} disabled={!post.reposted && post.can_repost === false && post.can_quote === false && !post.quote_count} accessibilityRole="button"
        accessibilityLabel={post.repost_count + ' yeniden paylaşım, paylaşım seçenekleri'} onPress={() => setSharing(true)}>
        <Ionicons name="repeat" size={21} color={post.reposted ? colors.primary : colors.muted} />
        {post.repost_count > 0 && <Text style={[type.small, post.reposted && { color: colors.primary }]}>{post.repost_count}</Text>}
      </Pressable>}
      {page && !post.archived && <Pressable style={s.control} hitSlop={slop} accessibilityRole="button" accessibilityLabel="Bağlantıyı paylaş"
        onPress={() => void Share.share({ message: postLink(post.id) }).catch(() => Alert.alert('Paylaşılamadı'))}>
        <Ionicons name="share-outline" size={20} color={colors.muted} />
      </Pressable>}
      {!post.archived && <Pressable style={[s.icon, s.save]} hitSlop={slop} accessibilityRole="button" accessibilityState={{ selected: post.saved }}
        accessibilityLabel={post.saved ? 'Kaydedilenlerden kaldır' : 'Kaydet'} accessibilityHint="Koleksiyon seçmek için basılı tut"
        onPress={onSave} onLongPress={() => setCollecting(true)} delayLongPress={300}>
        <Ionicons name={post.saved ? 'bookmark' : 'bookmark-outline'} size={19} color={post.saved ? colors.primary : colors.muted} />
      </Pressable>}
    </View>}
  </>;
  return <View style={s.post}>
    {collecting && <MenuModal close={() => setCollecting(false)}><CollectionPicker post={post.id} close={() => setCollecting(false)} /></MenuModal>}
    {sharing && <RepostSheet post={post} quotes={quotesPage} onRepost={onRepost} close={() => setSharing(false)} />}
    {quotes && <Modal visible animationType="slide" onRequestClose={closeQuotes}>{quotesPage}</Modal>}
    {atPlace && !!post.place_id && <Modal visible animationType="slide" onRequestClose={() => setAtPlace(false)}>
      <PlaceScreen id={post.place_id} name={post.location ?? 'Mekân'} user={user} close={() => setAtPlace(false)} onSessionChanged={onSessionChanged}
        visit={id => { setAtPlace(false); visit(id); }} />
    </Modal>}
    {atClub && club && <Modal visible animationType="slide" onRequestClose={() => setAtClub(false)}>
      <ClubScreen id={club.id} name={post.display_name} user={user} close={() => setAtClub(false)} onSessionChanged={onSessionChanged}
        visit={id => { setAtClub(false); visit(id); }} />
    </Modal>}
    {tag && <TagSheet tag={tag} close={() => setTag(undefined)} open={open} />}
    {likers && <Likers target={{ post_id: post.id }} close={() => setLikers(false)} onProfile={visit} />}
    {showPin && pinned && <Text style={[s.context, indent]}><Ionicons name="pin" /> Sabitlenmiş gönderi</Text>}
    {sharer && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => visit(sharer.author_id)}>
      <Text numberOfLines={1} style={[s.context, indent]}><Ionicons name="repeat" /> {sharer.author_id === user.id ? 'Yeniden paylaştın' : sharer.display_name + ' yeniden paylaştı'}</Text>
    </Pressable>}
    <View style={s.columns}>
      <Pressable disabled={!openAuthor} onPress={openAuthor} accessibilityRole="button" accessibilityLabel={post.display_name + (club ? ' sayfası' : ' profili')}>
        <Photo name={post.display_name} imageKey={post.avatar_key} size={40} />
      </Pressable>
      <View style={s.main}>
        <View style={s.author}>
          <Pressable disabled={!openAuthor} onPress={openAuthor} style={[s.author, s.main]}>
            <Text numberOfLines={1} style={s.byline}>{post.display_name}</Text>
            {!!club && <Ionicons name="people" size={14} color={colors.muted} accessibilityLabel="Kulüp" />}
            {!page && <Text style={s.meta}>{relativeTime(post.created_at)}{post.edited_at ? ' · düzenlendi' : ''}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Gönderi seçenekleri" hitSlop={8} onPress={onMenu} style={s.menu}>
            <Ionicons name="ellipsis-horizontal" size={19} color={colors.muted} />
          </Pressable>
        </View>
        {page && post.username && <Text style={s.meta}>@{post.username}</Text>}
        {!!club?.by && <Text style={s.meta}>{club.by} paylaştı · Yalnızca ekip görür</Text>}
        {/* One line under the name; it wraps only when it has to. */}
        {(!!post.category || !!post.expires_at || !!post.location || !!post.members_only) && <View style={s.facts}>{!!post.members_only && <Text style={s.meta}><Ionicons name="lock-closed-outline" size={13} /> Üyelere özel</Text>}{!item && <CategoryLabel post={post} />}
        <TimeLeft post={post} />
        {!!post.location && (post.place_id && post.place_id !== here ? <Pressable accessibilityRole="button" accessibilityLabel={post.location + ' mekânını aç'} hitSlop={8}
          onPress={() => setAtPlace(true)} style={({ pressed }) => [s.location, pressed && s.faded]}>
          <Text style={[s.meta, s.link]} numberOfLines={1}><Ionicons name="location-outline" size={13} /> {post.location}</Text>
        </Pressable> : <Text style={[s.meta, s.location]} numberOfLines={1}><Ionicons name="location-outline" size={13} /> {post.location}</Text>)}</View>}
        {post.archived && <Text style={s.context}>Arşivde · Yalnızca sen</Text>}
        {!page && content}
      </View>
    </View>
    {page && content}
  </View>;
}

export function PostDetail({ open, id, initial, write, answer, focus, user, close, onProfile, onSessionChanged }: {
  initial?: Post; write?: boolean; answer?: Reply; focus?: string; open: OpenPost; id: string; user: User; close: () => void;
  onProfile: (id: string) => void; onSessionChanged: () => void;
}) {
  const [post, setPost] = useState(initial);
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [gone, setGone] = useState<'gone' | 'archive'>();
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
      if (original.id !== id) { open(original.id, { post: original, write, answer, focus }); return; }
      show(fresh);
      publish({ type: 'patch', id, change: () => fresh });
    } catch (e) {
      if (request.current !== current) return;
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) onSessionChanged();
      if (e instanceof ApiError && e.status === 404) {
        show(undefined);
        publish({ type: 'remove', id });
        setGone('gone');
        return;
      }
      setError(errorMessage(e, 'Gönderi yüklenemedi.'));
    } finally { if (request.current === current) setBusy(false); }
  }
  useEffect(() => {
    const stop = subscribe(event => {
      if (!shown.current) return;
      const [next] = applyPosts([shown.current], event);
      if (next === shown.current) return;
      const own = shown.current.author_id === user.id;
      show(next);
      if (next) return;
      if (event.type === 'remove' && event.expired) { request.current++; setMenu(false); setGone(own ? 'archive' : 'gone'); }
      else close();
    });
    void load();
    return () => { stop(); request.current++; };
  }, [id]);
  useReconnect(() => { if (error) void load(); });
  const retry = error ? <View style={s.notice}><ErrorMessage message={error} />
    <Button label="Yenile" onPress={() => void load()} /></View> : null;
  return <Sheet title="Gönderi" close={close}>
    {post ? <>
      {menu && <PostMenu me={user} post={post} own={post.author_id === user.id} close={() => setMenu(false)} />}
      <Replies me={user} write={write} answer={answer} focus={focus} onOpen={open} post={post} onCountChange={() => void load()} target={{ post_id: id }} onRefresh={() => { if (!busy) void load(); }} onProfile={onProfile} header={<>
        {retry}
        <PostRow open={open} user={user} onSessionChanged={onSessionChanged} visit={onProfile} post={post} onProfile={() => onProfile(post.author_id)} showPin
          onMenu={() => setMenu(true)}
          onLike={() => react(post, 'like', onSessionChanged)} onSave={() => react(post, 'save', onSessionChanged)}
          onRepost={() => repost(post, user.id, onSessionChanged)} />
      </>} />
    </> : gone ? <EmptyState icon="eye-off-outline" title={gone === 'archive' ? 'Gönderinin süresi doldu' : 'Bu gönderi artık görüntülenemiyor'}
      description={gone === 'archive' ? 'Artık yalnızca sen görebilirsin. Gönderi arşivinde duruyor.' : 'Silinmiş, gizlenmiş veya süresi dolmuş olabilir.'} />
      : retry ?? <ActivityIndicator style={s.notice} color={colors.primary} />}
  </Sheet>;
}

// While hidden, the feed skips its parent's renders, for example on every letter typed in the composer.
/** The posts that quote one post. A post opened here closes back to this list. */
function Quotes({ id, user, visit, close, onSessionChanged }: {
  id: string; user: User; visit: (id: string) => void; close: () => void; onSessionChanged: () => void;
}) {
  const [detail, setDetail] = useState<{ id: string } & Parameters<OpenPost>[1]>();
  const open: OpenPost = (next, options) => setDetail({ id: next, ...options });
  return <SheetPage title="Alıntılar" close={close}>
    {detail && <PostDetail key={detail.id} open={open} id={detail.id} initial={detail.post} write={detail.write} answer={detail.answer} user={user}
      close={() => setDetail(undefined)} onProfile={visit} onSessionChanged={onSessionChanged} />}
    <Posts quotes={id} visible view="posts" user={user} following={false} header={null} bottomSpace={20} onLoaded={() => {}}
      onPost={open} onFilter={() => {}} onCreate={() => {}} visit={visit} onSessionChanged={onSessionChanged} />
  </SheetPage>;
}

/** What was posted at one campus place, and the way to it. */
function PlaceScreen({ id, name, user, visit, close, onSessionChanged }: {
  id: string; name: string; user: User; visit: (id: string) => void; close: () => void; onSessionChanged: () => void;
}) {
  const [place, setPlace] = useState<PlacePage>();
  const [gone, setGone] = useState(false);
  const [popular, setPopular] = useState(false);
  const [detail, setDetail] = useState<{ id: string } & Parameters<OpenPost>[1]>();
  const open: OpenPost = (next, options) => setDetail({ id: next, ...options });
  const active = useRef(true);

  async function load() {
    try {
      const next = await api.place(id, needsPicture());
      if (active.current) setPlace(next);
    } catch (e) {
      // The list below shows every other problem and offers to try again.
      if (active.current && e instanceof ApiError && e.status === 404) setGone(true);
    }
  }
  useEffect(() => {
    active.current = true;
    void load();
    return () => { active.current = false; };
  }, [id]);

  if (gone) return <SheetPage title="Mekân" close={close}>
    <EmptyState icon="location-outline" title="Bu mekân artık görüntülenemiyor" description="Kaldırılmış veya başka bir mekânla birleştirilmiş olabilir." />
  </SheetPage>;
  const [kind, icon] = kindOf(place?.kind ?? 'other');
  return <SheetPage title="Mekân" close={close}>
    {detail && <PostDetail key={detail.id} open={open} id={detail.id} initial={detail.post} write={detail.write} answer={detail.answer} user={user}
      close={() => setDetail(undefined)} onProfile={visit} onSessionChanged={onSessionChanged} />}
    <Posts key={popular ? 'popular' : 'newest'} at={{ id, popular }} visible view="posts" user={user} following={false} bottomSpace={20}
      onLoaded={() => { if (!place) void load(); }} onPost={open} onFilter={() => {}} onCreate={() => {}} visit={visit} onSessionChanged={onSessionChanged} header={<>
        <View style={s.placeHead}>
          <View style={s.placeIcon}><Ionicons name={icon} size={24} color={colors.navy} /></View>
          <View style={s.main}>
            <Text style={type.heading} accessibilityRole="header">{place ? placeLabel(place) : name}</Text>
            {!!place?.address && <Text style={type.small} numberOfLines={2}>{place.address}</Text>}
            <Text style={type.small}>{place ? (kind === place.name ? '' : kind + ' · ') + place.post_count + ' gönderi' : ' '}</Text>
          </View>
        </View>
        {place && <View style={s.placeMap}>
          {place.latitude !== null && place.longitude !== null && <Pressable accessibilityRole="button" accessibilityLabel="Haritayı aç" onPress={() => void openMap(place, user.university_name)}>
            <MapPreview latitude={place.latitude} longitude={place.longitude} map_id={place.map_id} map_image={place.map_image} height={150}><Ionicons name={icon} size={24} color={colors.navy} /></MapPreview>
          </Pressable>}
          <Button label="Haritada aç" icon="map-outline" variant="secondary" onPress={() => void openMap(place, user.university_name)} />
          {place.latitude === null && !place.map_id && <Text style={type.small}>Konumu henüz eklenmedi, haritada adıyla aranır.</Text>}
        </View>}
        <View style={s.tabs} accessibilityRole="tablist">{[false, true].map(value => <Pressable key={String(value)} style={s.placeTab} accessibilityRole="tab"
          accessibilityState={{ selected: popular === value }} onPress={() => setPopular(value)}>
          <Text style={[s.tab, popular === value && s.active]}>{value ? 'Popüler' : 'Son gönderiler'}</Text>
          {popular === value && <View style={s.underline} />}
        </Pressable>)}</View>
      </>} />
  </SheetPage>;
}

/** The page of a club: what it is, its events and what it announced. The team manages it from here. */
export function ClubScreen({ id, name, user, visit, close, onSessionChanged, embedded = false, visible = true, bottomSpace = 20, managing: opened, onManaging }: {
  id: string; name: string; user: User; visit: (id: string) => void; close?: () => void; onSessionChanged: () => void;
  /** Inside a screen that has its own header. */
  embedded?: boolean; visible?: boolean; bottomSpace?: number;
  /** For a caller that opens "Yönet" itself. */
  managing?: boolean; onManaging?: (open: boolean) => void;
}) {
  const [club, setClub] = useState<ClubPage>();
  const [events, setEvents] = useState<Activity[]>([]);
  const [gone, setGone] = useState(false);
  const [manage, setManage] = useState(false);
  const managing = opened ?? manage;
  const setManaging = onManaging ?? setManage;
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [detail, setDetail] = useState<{ id: string } & Parameters<OpenPost>[1]>();
  const open: OpenPost = (next, options) => setDetail({ id: next, ...options });
  const active = useRef(true);

  async function load() {
    try {
      const next = await api.club(id);
      if (!active.current) return;
      setClub(next.club);
      setEvents(next.activities);
    } catch (e) {
      // The list below shows every other problem and offers to try again.
      if (active.current && e instanceof ApiError && e.status === 404) setGone(true);
    }
  }
  useEffect(() => {
    active.current = true;
    void load();
    return () => { active.current = false; };
  }, [id]);

  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try { await work(); }
    catch (e) { Alert.alert('İşlem tamamlanamadı', errorMessage(e, 'Tekrar dene.')); }
    finally { setBusy(false); }
  }
  function follow(following: boolean) {
    void run(async () => {
      await api.followClub(id, following);
      setClub(old => old && { ...old, following, followers: Math.max(0, old.followers + (following ? 1 : -1)) });
      publish({ type: 'stale' });
    });
  }

  function join(member: boolean) {
    void run(async () => {
      const membership = await api.joinClub(id, member);
      setClub(old => old && { ...old, membership });
      if (member) return;
      // What was only for the members leaves the lists.
      publish({ type: 'stale' });
      await load();
    });
  }
  function leave() {
    const waiting = club?.membership === 'pending';
    Alert.alert(waiting ? 'İsteği geri al?' : 'Üyelikten ayrıl?', waiting ? 'Kulüp isteğini artık görmez.' : 'Üyelere özel duyuru ve etkinlikleri artık göremezsin.', [
      { text: 'Vazgeç', style: 'cancel' }, { text: waiting ? 'Geri al' : 'Ayrıl', style: 'destructive', onPress: () => join(false) },
    ]);
  }

  const framed = (content: ReactElement) => embedded ? content : <SheetPage title="Kulüp" close={close ?? (() => {})}>{content}</SheetPage>;
  if (gone) return framed(<EmptyState icon="people-outline" title="Bu kulüp artık görüntülenemiyor" description="Sayfası kapatılmış olabilir." />);
  return framed(<>
    {reporting && <Sheet title="Kulübü şikâyet et" close={() => setReporting(false)}><ReportForm kind="club" id={id} close={() => setReporting(false)} /></Sheet>}
    {managing && club && <Modal visible animationType="slide" onRequestClose={() => setManaging(false)}>
      <ClubManage club={club} me={user.id} close={() => setManaging(false)} changed={next => {
        setClub(next);
        // The logo is also the picture of the account.
        if (isClub(user)) onSessionChanged();
      }} left={() => { setManaging(false); void load(); publish({ type: 'new' }); }}
        published={what => {
          setManaging(false);
          if (what === 'post') publish({ type: 'new' });
          else void load();
        }} />
    </Modal>}
    {detail && <PostDetail key={detail.id} open={open} id={detail.id} initial={detail.post} write={detail.write} answer={detail.answer} user={user}
      close={() => setDetail(undefined)} onProfile={visit} onSessionChanged={onSessionChanged} />}
    <Posts club={id} visible={visible} view="posts" user={user} following={false} bottomSpace={bottomSpace} onLoaded={() => { if (!club) void load(); }} onPost={open}
      onFilter={() => {}} onCreate={() => {}} visit={visit} onSessionChanged={onSessionChanged} header={<>
        <View style={s.placeHead}>
          <Photo zoom name={club?.name ?? name} imageKey={club?.logo_key} size={64} />
          <View style={s.main}>
            <Text style={type.heading} accessibilityRole="header">{club?.name ?? name}</Text>
            <Text style={type.small}>{club ? club.followers + ' takipçi' : ' '}</Text>
          </View>
        </View>
        {club && <View style={s.clubInfo}>
          <Text style={type.body}>{club.description}</Text>
          <View style={s.profileActions}>
            {!isClub(user) && <ProfileButton label={club.following ? 'Takibi bırak' : 'Takip et'} primary={!club.following && !club.role} disabled={busy} onPress={() => follow(!club.following)} />}
            {!isClub(user) && !club.role && club.membership !== undefined && (club.membership === null ? <ProfileButton label="Üye ol" disabled={busy} onPress={() => join(true)} />
              : <ProfileButton label={club.membership === 'member' ? 'Üyesin' : 'İstek gönderildi'} disabled={busy} onPress={leave} />)}
            {!!club.role && <ProfileButton label="Yönet" primary onPress={() => setManaging(true)} />}
            {!club.role && <ProfileButton icon="flag-outline" label="Kulübü şikâyet et" onPress={() => setReporting(true)} />}
          </View>
        </View>}
        {events.length > 0 && <View>
          <View style={s.clubInfo}><Text style={type.heading} accessibilityRole="header">Yaklaşan etkinlikler</Text></View>
          {events.map(event => <EventCard key={event.id} user={user} event={event} busy={busy} onProfile={visit} changed={() => void load()} toggle={join => void run(async () => { await api.participate(event.id, join); await load(); })} />)}
        </View>}
        <View style={s.clubPosts}><Text style={type.heading} accessibilityRole="header">Duyurular</Text></View>
      </>} />
  </>);
}

/** One list of posts: a feed, a collection, search results, the quotes of a post, or the posts of a profile. */
export function Posts({ visible, user, author, following, collection, folder, find, quotes, at, club, category, state, view, place: given, header, bottomSpace, onLoaded, onPost, onFilter, onExplore, onCreate, onMessage, onClub, visit, onSessionChanged }:
  Pick<Props, 'user' | 'author' | 'following' | 'collection' | 'bottomSpace' | 'onPost' | 'onFilter' | 'onExplore' | 'onCreate' | 'onMessage' | 'onClub' | 'onSessionChanged'> & {
    /** One of the reader's collections of saved posts. */
    folder?: string;
    /** Shows the posts that contain these words. */
    find?: string;
    /** Shows the posts that quote this one. */
    quotes?: string;
    /** Shows the posts at this campus place. */
    at?: { id: string; popular: boolean };
    /** Shows what this club announced. */
    club?: string;
    category?: Category; state?: QuestionState;
    visible: boolean; view: PostView; place?: Place; header: React.ReactNode; visit: (id: string) => void;
    onLoaded: (profile: SocialProfile | null) => void;
  }) {
  // The campus feed opens with the posts from the last visit and is renewed behind them, also without a connection.
  const campus = !author && !following && !collection && !find && !quotes && !at && !club && !category;
  const [data, setData] = useState<Timeline | null>(() => {
    const last = campus ? saved<{ user: string; page: Timeline }>('feed') : undefined;
    if (last?.user !== user.id) return null;
    const live = last.page.posts.filter(row => !isOver(unwrap(row).post, serverNow()));
    return { ...last.page, posts: live.map(withPending), events: last.page.events?.filter(event => new Date(event.starts_at).getTime() > serverNow()) };
  });
  const online = useOnline();
  const wasOnline = useRef(online);
  const [menu, setMenu] = useState<{ post: Post; pinnedRepost?: Post }>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<'refresh' | 'more' | 'quiet' | null>(null);
  const [joining, setJoining] = useState(false);
  const list = useRef<FlatList<FeedRow>>(null);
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
        const result = await (club ? api.clubPosts(club, before) : at ? api.placePosts(at.id, at.popular, before) : quotes ? api.quotes(quotes, before) : find ? api.searchPosts(find, before) : api.feed(author, following, before, view, undefined, category, state, folder));
        return { ...result, posts: result.posts.map(withPending) };
      }, applyTimeline);
      if (request.current !== current) return;
      if (!more) {
        stale.current = false;
        waiting.current = false;
        loadedAt.current = Date.now();
      }
      onLoaded(page.profile);
      setData(old => !more || !old ? page : withPage(old, page));
    } catch (err) {
      if (request.current === current) failed(err);
    } finally { if (request.current === current) setLoading(null); }
  }
  const reload = useRef(load);
  reload.current = load;

  // The parent remounts this list when the author or feed filter changes.
  useEffect(() => {
    void load(data ? 'quiet' : 'refresh');
    const stop = subscribe(event => {
      if (event.type === 'stale') stale.current = true;
      else if (event.type === 'collections') { if (folder) void reload.current('quiet'); }
      else if (event.type === 'follow') stale.current = stale.current || following;
      else if (event.type === 'new') {
        if (collection || find || quotes || at || (author ? !own : event.only === 'profile')) return;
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

  useEffect(() => {
    if (!campus || !data) return;
    const timer = setTimeout(() => save('feed', { user: user.id, page: firstPosts(data, 30) }), 1000);
    return () => clearTimeout(timer);
  }, [data]);

  useEffect(() => {
    if (online === wasOnline.current) return;
    wasOnline.current = online;
    if (!online) return;
    if (!visible) stale.current = true;
    else if (!data || place.offset < NEAR_TOP) void load('quiet');
    else { setError(null); waiting.current = true; }
  }, [online]);

  /** Renews the events that are on screen, so that nobody loses the place in the feed. A cancelled one goes away. */
  async function renewEvents() {
    const { activities } = await api.campusLife();
    setData(old => old && { ...old, events: old.events?.flatMap(event => activities.find(next => next.id === event.id) ?? []) });
  }
  async function join(id: string, joins: boolean) {
    if (joining) return;
    setJoining(true);
    try {
      await api.participate(id, joins);
      await renewEvents();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSessionChanged();
      Alert.alert('İşlem tamamlanamadı', errorMessage(err, 'Tekrar dene.'));
    } finally { setJoining(false); }
  }

  // The bar at the top already says that there is no connection.
  const failure = error && (online || !data) ? error : null;
  const rows = useMemo(() => data ? feedRows(data) : [], [data]);
  const retry = <View style={s.notice}><ErrorMessage message={failure} />
    <Button label="Yenile" onPress={() => void load()} /></View>;

  return <>
    {menu && <PostMenu me={user} post={menu.post} pinnedRepost={menu.pinnedRepost} own={menu.post.author_id === user.id} close={() => setMenu(undefined)} />}
    <FlatList ref={list} {...props} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace, minHeight }}
      data={rows} keyExtractor={row => row.key}
      scrollsToTop={visible} onScroll={event => {
        props.onScroll(event);
        if (visible && waiting.current && !loading && place.offset < NEAR_TOP) void load('quiet');
      }}
      refreshing={loading === 'refresh' && !!data} onRefresh={() => void load()}
      onEndReached={() => { if (data?.has_more && !loading && !error && !menu) void load('more'); }} onEndReachedThreshold={0.5}
      ListHeaderComponent={<View onLayout={onHeader}>{failure && retry}{header}</View>}
      renderItem={({ item: row }) => {
        if ('event' in row) return <View style={s.event}>
          <EventCard user={user} featured event={row.event} busy={joining} openClub={onClub} onProfile={visit} changed={() => void renewEvents().catch(failed)} toggle={joins => void join(row.event.id, joins)} />
        </View>;
        if ('listing' in row) return <FeedListing item={row.listing} me={user.id} message={onMessage}
          closed={() => setData(old => old && { ...old, listings: old.listings?.filter(other => other.id !== row.listing.id) })}
          onError={err => { if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSessionChanged(); }} />;
        const item = row.post;
        // Saved and liked lists hold the row itself, so it must stay the one that can be removed.
        const { post, sharer } = collection ? { post: item, sharer: undefined } : unwrap(item);
        return <PostRow open={onPost} user={user} onSessionChanged={onSessionChanged} visit={visit} post={post} sharer={sharer} visible={visible}
          onLike={() => react(post, 'like', onSessionChanged)} onSave={() => react(post, 'save', onSessionChanged)}
          onRepost={() => repost(post, user.id, onSessionChanged)} onMenu={() => setMenu({ post, pinnedRepost: own && sharer?.pinned ? sharer : undefined })}
          onThread={() => onPost(post.id, { post })} onComment={() => onPost(post.id, { post, write: true })}
          showPin={pins} here={at?.id} clubHere={club}
          onProfile={post.author_id === author ? undefined : () => visit(post.author_id)} />;
      }}
      ListEmptyComponent={data && !error ? find ? <EmptyState icon="search-outline" title="Gönderi bulunamadı" description="Daha kısa veya farklı bir kelime dene." />
        : at ? <EmptyState icon="location-outline" title={at.popular ? 'Popüler gönderi yok' : 'Burada gönderi yok'}
          description={at.popular ? 'Son 90 günde bu mekânda gönderi paylaşılmamış.' : 'Gönderi oluştururken bu mekânı seçebilirsin.'} />
        : club ? <EmptyState icon="megaphone-outline" title="Henüz duyuru yok" description="Kulübün duyuruları burada görünür." />
        : quotes ? <EmptyState icon="chatbox-ellipses-outline" title="Alıntı yok" description="Alıntılar silinmiş veya gizlenmiş olabilir." />
        : folder ? <EmptyState icon="bookmark-outline" title="Bu koleksiyon boş" description="Bir gönderinin yer imine basılı tutup bu koleksiyonu seçebilirsin." />
        : collection ? <EmptyState icon="albums-outline"
        title={collection === 'archive' ? 'Arşivin boş' : collection === 'liked' ? 'Beğendiğin gönderi yok' : 'Kaydedilen gönderi yok'}
        description={collection === 'archive' ? 'Arşivlediğin gönderileri yalnızca sen görebilirsin.' : 'Gönderilerdeki kalp ve yer imi düğmelerini kullanabilirsin.'} />
        : <EmptyState icon="chatbubbles-outline"
        title={own ? 'İlk gönderini paylaş' : state === 'open' ? 'Cevap bekleyen soru yok' : state === 'solved' ? 'Çözülmüş soru yok'
          : category ? 'Bu kategoride gönderi yok' : following ? 'Takip akışın boş' : 'Henüz gönderi yok'}
        description={category ? 'Yeni bir gönderiyle başlatabilirsin.' : following ? 'Kampüsündeki öğrencileri bulup takip edebilirsin.' :
          author && !own ? 'Bu öğrenci henüz paylaşım yapmadı.' : 'Kampüsünden bir an paylaş veya bir soru sor.'}>
        {following && !category ? <Button label="Kampüsü keşfet" onPress={onExplore ?? (() => onFilter(false))} /> :
          (!author || own) && <Button label="Gönderi oluştur" onPress={onCreate} />}
      </EmptyState> : undefined}
      ListFooterComponent={error ? (failure && rows.length ? retry : undefined) :
        !data ? <PostSkeleton profile={!!author} /> : loading === 'more' ? <ActivityIndicator style={s.notice} color={colors.primary} /> : undefined} />
  </>;
}

// While hidden, the feed skips its parent's renders, for example on every letter typed in the composer.
export const SocialScreen = memo(function SocialScreen(screen: Props) {
  const { visible = true, user, onPost, bottomSpace, author, following, notice, backupPrompt, collection, onBlocked, onFilter, onProfile, onEdit,
    onMessage, onClub, onExplore, start, onCreate, onSessionChanged } = screen;
  const [tab, setTab] = useState<ProfileTab>('posts');
  // Tabs stay mounted after the first visit, so each one keeps its rows and its place.
  const [opened, setOpened] = useState<ProfileTab[]>(['posts']);
  const places = useRef({ posts: newPlace(), replies: newPlace(), reports: newPlace() }).current;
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
    setFiltering(false);
  }, [visible]);

  const [category, setCategory] = useState<Category | undefined>(start === 'lost_found' ? start : undefined);
  // Everything but the posts: the events, the offers and the clubs of the campus.
  const [section, setSection] = useState<FeedSectionId | undefined>(start === 'lost_found' ? undefined : start);
  const [state, setState] = useState<QuestionState>();
  const [folders, setFolders] = useState<Collection[]>();
  const [folder, setFolder] = useState<string>();
  const [filtering, setFiltering] = useState(false);
  // Shown once the server is known to have categories; the feed kept on the device tells it before the first answer.
  const [categorized, setCategorized] = useState(() => api.hasCategories()
    || (!author && !collection && saved<{ page: Timeline }>('feed')?.page.category !== undefined));
  function filter(next?: Category, questions?: QuestionState, part?: FeedSectionId) {
    setSection(part);
    setCategory(next);
    setState(questions);
  }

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
          {(isClub(user) ? ['Kampüs'] : ['Kampüs', 'Takip']).map((label, i) => {
            const active = following === Boolean(i);
            return <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }}
              style={s.stat} onPress={() => onFilter(Boolean(i))}>
              <Text style={[s.tab, active && s.active]}>{label}</Text>
              {active && <View style={s.underline} />}
            </Pressable>;
          })}
          {categorized && <Pressable accessibilityRole="button" accessibilityLabel="Kategoriye göre süz" accessibilityState={{ selected: !!category || !!section }}
            onPress={() => setFiltering(true)} style={({ pressed }) => [s.filter, pressed && s.faded]}>
            <Ionicons name="options-outline" size={21} color={category || section ? colors.primary : colors.muted} />
          </Pressable>}
        </View>
        {(category || section) && <View style={s.categories}><FilterBar value={category} section={feedSections.find(({ id }) => id === section)} state={state} onChange={(next, questions) => filter(next, questions)} /></View>}
      </>}
      {collection === 'saved' && <CollectionShelf rows={folders} value={folder} onRows={setFolders} onChange={setFolder} />}
      {author && profile && <ProfileHeader profile={profile} university={user.university_name} own={own} viewer={user}
        tab={tab} onTab={selectTab} onTabs={height => { tabsHeight.current = height; }} onPeople={setPeople} onOptions={options} onMessage={onMessage}
        onEdit={onEdit} busy={busy} onFollow={() => void run(async () => {
          const updated = await api.follow(profile.id, !profile.following);
          setProfile(updated);
          publish({ type: 'follow', id: updated.id, following: updated.following });
        })} />}
    </>;
  const shared = { user, author, following, collection, header, bottomSpace, onLoaded: setProfile, onPost, onFilter, onExplore, onCreate, onMessage, onClub, visit, onSessionChanged };

  // The name of a club above a comment leads to its page. A student account has none.
  if (author && profile?.club_id) return <ClubScreen embedded visible={visible} bottomSpace={bottomSpace} id={profile.club_id} name={profile.display_name} user={user}
    visit={onProfile} onSessionChanged={onSessionChanged} />;
  return <>
    {filtering && <CategorySheet filter value={category}
      // Following is about people and clubs; the rest belongs to the whole campus. A club account follows no clubs.
      places={following ? [] : feedSections.filter(({ id }) => id !== 'clubs' || !isClub(user)).map(({ id, icon, label }) => ({ key: 'campus-' + id, icon, label, selected: section === id,
        onPress: () => { setFiltering(false); filter(undefined, undefined, id); } }))}
      onChange={next => filter(next)} close={() => setFiltering(false)} />}
    {people && author && <Sheet title={people === 'followers' ? 'Takipçiler' : 'Takip edilenler'} close={() => setPeople(undefined)}>
      <People list={people} author={author} onProfile={visit} />
    </Sheet>}
    {report && author && <Report id={author} close={() => setReport(false)} />}
    {section ? <FeedSection key={section} user={user} section={section} header={header} bottomSpace={bottomSpace} message={onMessage} openClub={onClub ?? (() => {})} onProfile={visit}
      onError={err => { if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSessionChanged(); }} />
    : !author ? <Posts {...shared} key={category + ':' + state + ':' + folder} folder={folder} category={category} state={state} visible={visible} view={collection ?? 'posts'}
      onLoaded={() => setCategorized(api.hasCategories())} /> : <View style={s.main}>
      {opened.map(key => {
        const active = tab === key;
        return <View key={key} style={[StyleSheet.absoluteFill, !active && s.hidden]} pointerEvents={active ? 'auto' : 'none'}
          accessibilityElementsHidden={!active} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}>
          {key === 'reports' ? own && user.admin && <ReportDesk me={user.id} header={header} place={places.reports} visible={visible && active} bottomSpace={bottomSpace} />
            : key === 'replies' ? <Replies bottomSpace={bottomSpace} target={{ author }} me={user} header={header} place={places.replies} visible={visible && active}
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
  categories: line,
  filter: { width: 44, alignItems: 'center', justifyContent: 'center' },
  tab: { paddingVertical: 13, color: colors.muted, fontSize: 15, fontWeight: '600' },
  active: { color: colors.ink, fontWeight: '700' },
  underline: { position: 'absolute', bottom: 0, width: 44, height: 3, borderRadius: 2, backgroundColor: colors.primary },
  post: { gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, ...line },
  event: { paddingTop: 12, paddingBottom: 4, ...line },
  columns: { flexDirection: 'row', gap: 12 },
  indent: { marginLeft: 52 },
  content: { gap: 8, marginTop: 3 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { ...type.small, fontWeight: '400' },
  date: { marginTop: 4 },
  quotes: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4,
    borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.hairline },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 },
  location: { flexShrink: 1 },
  link: { color: colors.primary },
  clubInfo: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  clubPosts: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8, ...line },
  placeHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10 },
  placeIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  placeMap: { paddingHorizontal: 16, paddingTop: 12, gap: 6 },
  placeTab: { flex: 1, alignItems: 'center' },
  menu: { width: 40, height: 28, alignItems: 'flex-end', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center' },
  save: { marginLeft: 'auto', alignItems: 'flex-end' },
  icon: { minHeight: 40, minWidth: 28, justifyContent: 'center' },
  control: { minHeight: 40, minWidth: 74, flexDirection: 'row', alignItems: 'center', gap: 5 },
  main: { flex: 1 },
  context: { ...type.small, fontWeight: '600' },
  byline: { fontWeight: '700', fontSize: 15, lineHeight: 20, color: colors.ink, letterSpacing: -0.2, flexShrink: 1 },
  notice: { padding: 16, gap: 8 },
  hidden: { opacity: 0 },
});

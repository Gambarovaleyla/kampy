import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { StatusBar } from 'expo-status-bar';
import React, { ReactElement, RefObject, memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, FlatList, Modal, Pressable, Share, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Activity, api, ApiError, ClubPage, Collection, errorMessage, Mix, PeopleList, Person, PlacePage, Post, PostView, Reply, serverNow, SocialProfile, Timeline, User } from './api';
import { canChat, isClub, isGone, managesPage, waitingRequests } from './campusLife';
import { PostBody } from './PostText';
import { UndoBar } from './UndoBar';
import { ReportDesk } from './ReportDesk';
import { RepostSheet } from './RepostSheet';
import { PostMenu } from './PostMenu';
import { CampusArt } from './CampusArt';
import { CoverShade } from './CoverShade';
import { GroupInfo } from './GroupInfo';
import { doubleTapAction, heartFrames, heartScale, relativeTime, tabOffset } from './profileTools';
import { postLink, profileLink } from './links';
import { useOnline, useReconnect } from './ConnectionBar';
import { save, saved } from './device';
import { Gallery, Photo } from './Photos';
import { PostSkeleton } from './Skeleton';
import { coverBand, coverPassed } from './navigation';
import { moveTo, newPlace, Place, useListPlace } from './place';
import { useTap } from './ZoomPhoto';
import { Likers, People, Replies, Report, ReportForm, Sheet, SheetPage, TagSheet } from './ProfileLists';
import { CategoryLabel, CategorySheet, FilterBar } from './CategoryControls';
import { EventCard, FeedListing, FeedSection, FeedSectionId, feedSections } from './CampusBoard';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { ClubManage } from './ClubManage';
import { GroupSheet } from './groupSheet';
import { ClubMembers } from './ClubMembers';
import { CollectionPicker, CollectionShelf } from './Collections';
import { TimeLeft } from './DurationControls';
import { ItemNotice } from './OfferParts';
import { isOver } from './expiry';
import { kindOf, placeLabel } from './campusPlaces';
import { MapPreview, needsPicture } from './MapPreview';
import { openMap } from './openMap';
import type { Category, QuestionState } from './categories';
import { BackButton, Button, Chip, EmptyState, ErrorMessage, IconName, ListRow } from './components';
import { followClub, followPerson, joinClub, participate, react, repost, withPending, withPendingClub, withPendingFollow, withPendingSeat } from './postStore';
import { colors, type } from './theme';
import { applyActivities, applyClub, applyPosts, applyProfile, applyTimeline, FeedRow, feedRows, firstPosts, isReported, newMix, publish, subscribe, tracked, unwrap, withPage } from './timeline';
import { visibilities } from './visibility';

/** `post` lets the page open with what is already on screen, `write` also opens the keyboard, to `answer` a comment. */
export type OpenPost = (id: string, options?: { post?: Post; write?: boolean; answer?: Reply; focus?: string }) => void;

/** What lies behind the header of the app: a photo needs white text. Without a cover, or once it scrolled away, the header is white. */
export type Head = { cover?: 'photo' | 'drawing'; options?: boolean };

type Props = {
  /** A profile starts at the top edge of the screen: this much of it lies behind the header. */
  top?: number; onHead?: (head: Head) => void;
  /** Filled with what the three dots in the header open. */
  menu?: RefObject<(() => void) | undefined>;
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

/** The tabs of a profile. Each one stays mounted after its first visit, keeps its rows, and lines up with the others below the header. */
function useProfileTabs<T extends string>(first: T, top: number) {
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState(first);
  const [opened, setOpened] = useState([first]);
  const kept = useRef<Partial<Record<T, Place>>>({}).current;
  const place = (key: T): Place => kept[key] ??= newPlace();
  const tabsHeight = useRef(0);
  const [passed, setPassed] = useState(false);
  for (const key of opened) place(key).top = top;
  useEffect(() => {
    const active = place(tab);
    active.moved = offset => setPassed(coverPassed(offset, width));
    active.moved(active.want ?? active.offset);
    return () => { active.moved = undefined; };
  }, [tab, width]);

  function select(next: T) {
    if (next === tab) return;
    const pinned = Math.max(0, place(tab).header - tabsHeight.current - top);
    const offset = tabOffset(place(tab).offset, place(next).offset, pinned);
    if (offset !== place(next).offset) moveTo(place(next), offset);
    setOpened(old => old.includes(next) ? old : [...old, next]);
    setTab(next);
  }
  return { tab, opened, place, passed, select, onTabs: (height: number) => { tabsHeight.current = height; } };
}

/** The lists behind the tabs, one above the other. Only the chosen one is seen. */
function TabPages<T extends string>({ tab, opened, render }: { tab: T; opened: T[]; render: (key: T, active: boolean) => React.ReactNode }) {
  return <View style={s.main}>{opened.map(key => {
    const active = tab === key;
    return <View key={key} style={[StyleSheet.absoluteFill, !active && s.hidden]} pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}>{render(key, active)}</View>;
  })}</View>;
}

/** The top of every profile, of a student or a club: cover, photo, numbers, text, buttons and tabs. */
function ProfileFrame<T extends string>({ top, cover, name, imageKey, stats, lines, text, actions, notices, tabs, tab, onTab, onTabs }: {
  top: number; /** Undefined until it is known; null for the drawing. */ cover?: string | null; name: string; imageKey?: string | null;
  stats: { label: string; count: number; onPress?: () => void }[]; lines: (string | null | undefined | false)[]; text?: string | null;
  actions: React.ReactNode; notices: React.ReactNode; tabs: readonly (readonly [T, string])[]; tab: T; onTab: (tab: T) => void; onTabs: (height: number) => void;
}) {
  const { width } = useWindowDimensions();
  return <>
    <View style={[s.cover, { height: top + coverBand(width) }]}>
      {cover ? <Photo label="Kapak fotoğrafı" imageKey={cover} style={StyleSheet.absoluteFill} /> : cover === null && <CampusArt />}
    </View>
    <View style={s.profile}>
      <View style={s.summary}>
        <View style={s.avatar}><Photo zoom name={name} imageKey={imageKey} size={76} /></View>
        <View style={s.stats}>
          {stats.map(({ label, count, onPress }) => <Pressable key={label} style={s.stat} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'}
            accessibilityLabel={count + ' ' + label} onPress={onPress}>
            <Text style={s.number} numberOfLines={1} adjustsFontSizeToFit>{count}</Text>
            <Text style={type.small} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{label}</Text>
          </Pressable>)}
        </View>
      </View>
      <View style={s.identity}>
        <Text style={type.heading} accessibilityRole="header">{name}</Text>
        {lines.map(line => !!line && <Text key={line} style={type.small}>{line}</Text>)}
      </View>
      {text ? <Text style={type.body}>{text}</Text> : null}
      {actions}
    </View>
    {notices}
    <View style={s.tabs} accessibilityRole="tablist" onLayout={e => onTabs(e.nativeEvent.layout.height)}>{tabs.map(([key, label]) =>
      <Pressable key={key} style={s.stat} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} onPress={() => onTab(key)}>
        <Text style={[s.tab, tab === key && s.active]}>{label}</Text>
        {tab === key && <View style={s.underline} />}
      </Pressable>)}</View>
  </>;
}

function ProfileHeader({ profile, university, own, viewer, busy, tab, top, notices, onTab, onTabs, onEdit, onFollow, onMessage, onPeople }: {
  top: number; notices: React.ReactNode;
  profile: SocialProfile; university: string; own: boolean; busy: boolean; tab: ProfileTab;
  /** A club neither follows nor writes to students. */
  viewer: User;
  onTab: (tab: ProfileTab) => void; onEdit: () => void; onFollow: () => void; onMessage?: (person: Person) => void;
  onPeople: (list: PeopleList) => void; onTabs: (height: number) => void;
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
    <ProfileFrame top={top} cover={profile.cover_key ?? null} name={profile.display_name} imageKey={profile.avatar_key} notices={notices} text={profile.bio}
      stats={[{ label: 'gönderi', count: profile.post_count, onPress: () => onTab('posts') }, { label: 'takipçi', count: profile.follower_count, onPress: () => onPeople('followers') },
        { label: 'takip', count: profile.following_count, onPress: () => onPeople('following') }]}
      lines={[!own && profile.username && '@' + profile.username, [university, profile.department_name, year].filter(Boolean).join(' · ')]}
      tabs={(Object.keys(tabs) as ProfileTab[]).filter(key => key !== 'reports' || (own && viewer.admin)).map(key => [key, tabs[key]] as const)} tab={tab} onTab={onTab} onTabs={onTabs}
      actions={<View style={s.profileActions}>
        {!isClub(viewer) && <ProfileButton label={own ? 'Profili düzenle' : profile.following ? 'Takibi bırak' : 'Takip et'}
          primary={!own && !profile.following} disabled={busy} onPress={own ? onEdit : onFollow} />}
        {!own && onMessage && !isClub(viewer) ? <>
          <ProfileButton label="Mesaj" name="Mesaj gönder" onPress={() => onMessage(profile)} />
          <ProfileButton icon="share-outline" label="Profili paylaş" onPress={() => setSharing(true)} />
        </> : <ProfileButton label="Paylaş" name="Profili paylaş" onPress={() => setSharing(true)} />}
      </View>} />
  </>;
}

function ProfileButton({ label, icon, badge = 0, name = label, primary = false, disabled = false, onPress }: {
  /** Shown instead of the label, in a narrow button. */
  icon?: IconName; /** What waits behind the button, in its corner. */ badge?: number; label: string; name?: string; primary?: boolean; disabled?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ disabled }} disabled={disabled}
    hitSlop={{ top: 3, bottom: 3 }} onPress={onPress}
    style={({ pressed }) => [s.profileButton, icon ? s.iconButton : s.wideButton, primary && s.follow, (pressed || disabled) && s.faded]}>
    {icon ? <Ionicons name={icon} size={19} color={colors.navy} />
      : <Text style={[type.label, s.buttonText, primary && { color: colors.onPrimary }]}>{label}</Text>}
    {badge > 0 && <View style={s.badge}><Text style={s.badgeText} allowFontScaling={false}>{badge > 99 ? '99+' : badge}</Text></View>}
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
  const source = post.source?.reported ? null : post.source;
  const empty = post.is_repost && !source;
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
  const limit = post.visible_to && post.visible_to !== 'everyone' ? visibilities[post.visible_to] : undefined;
  const item = post.category === 'lost_found' ? post.item_status : undefined;
  const content = <>
    {item && <ItemNotice status={item} mine={post.author_id === user.id} />}
    {(!!post.body || post.has_source || images.length > 0) && <View style={s.content}>
      {!!post.body && <Pressable accessibilityRole="button" onPress={tap}>
        <PostBody post={post} visit={visit} search={setTag} />
      </Pressable>}
      {post.has_source && <>
        {post.is_repost && <Text style={s.context}><Ionicons name="repeat" /> Yeniden paylaştı</Text>}
        {source ? <Pressable accessibilityRole="button" accessibilityHint="Özgün gönderiyi açar" style={s.source} onPress={() => open(source.id)}>
          <Text style={type.label} numberOfLines={1}>{source.display_name} {source.username && <Text style={s.meta}>@{source.username}</Text>}</Text>
          {!!source.body && <Text numberOfLines={6} style={type.body}>{source.body}</Text>}
          {!!source.image_key && <Photo label="Özgün gönderi fotoğrafı" imageKey={source.image_key} width={260} style={{ width: '100%', height: 170, borderRadius: 12 }} />}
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
    {atClub && club && <Modal visible animationType="slide" statusBarTranslucent onRequestClose={() => setAtClub(false)}>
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
            <Text numberOfLines={club?.by_id ? 2 : 1} style={s.byline}>{post.display_name}{!!club?.by_id && <><Text style={s.joint}> ve </Text>
              <Text accessibilityRole="link" onPress={() => visit(club.by_id!)}>{club.by}</Text></>}</Text>
            {!!club && <Ionicons name="people" size={14} color={colors.muted} accessibilityLabel="Kulüp" />}
            {!page && <Text style={s.meta}>{relativeTime(post.created_at)}{post.edited_at ? ' · düzenlendi' : ''}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Gönderi seçenekleri" hitSlop={8} onPress={onMenu} style={s.menu}>
            <Ionicons name="ellipsis-horizontal" size={19} color={colors.muted} />
          </Pressable>
        </View>
        {page && post.username && <Text style={s.meta}>@{post.username}</Text>}
        {!!club?.by && !club.by_id && <Text style={s.meta}>{club.by} paylaştı · Yalnızca ekip görür</Text>}
        {/* One line under the name; it wraps only when it has to. */}
        {(!!post.category || !!post.expires_at || !!post.location || !!post.members_only || !!limit) && <View style={s.facts}>{!!post.members_only && <Text style={s.meta}><Ionicons name="lock-closed-outline" size={13} /> Üyelere özel</Text>}{!!limit && <Text style={s.meta}><Ionicons name={limit.icon} size={13} /> {limit.mark}</Text>}{!item && <CategoryLabel post={post} />}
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
      if (next && !isReported(next)) return;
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

type ClubTab = 'posts' | 'events';
const clubTabs = [['posts', 'Duyurular'], ['events', 'Etkinlikler']] as const;

/** The page of a club, laid out like the profile of a student. The team manages it from here. */
export function ClubScreen({ id, name, user, visit, close, onSessionChanged, embedded = false, visible = true, bottomSpace = 20, top: given = 0, onHead, menu, showRequests }: {
  showRequests?: boolean;
  id: string; name: string; user: User; visit: (id: string) => void; close?: () => void; onSessionChanged: () => void;
  /** Inside a screen that has its own header, which `top`, `onHead` and `menu` belong to as in SocialScreen. */
  embedded?: boolean; visible?: boolean; bottomSpace?: number;
} & Pick<Props, 'top' | 'onHead' | 'menu'>) {
  const groupSheet = useContext(GroupSheet);
  const insets = useSafeAreaInsets();
  const [bar, setBar] = useState(insets.top + 58);
  const top = embedded ? given : bar;
  const { tab, opened, place, passed, select, onTabs } = useProfileTabs<ClubTab>('posts', top);
  const [club, setClub] = useState<ClubPage>();
  const [events, setEvents] = useState<Activity[]>([]);
  const [gone, setGone] = useState(false);
  const [managing, setManaging] = useState(false);
  const [panel, setPanel] = useState<'chat' | 'members'>();
  const [failure, setFailure] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const version = useRef(0);
  const [reporting, setReporting] = useState(false);
  const [detail, setDetail] = useState<{ id: string } & Parameters<OpenPost>[1]>();
  const open: OpenPost = (next, options) => setDetail({ id: next, ...options });
  const active = useRef(true);

  async function load() {
    const request = ++version.current;
    try {
      const next = await tracked(async () => {
        const page = await api.club(id);
        return { club: withPendingClub(page.club), activities: page.activities.map(withPendingSeat) };
      }, (page, event) => ({ club: applyClub(page.club, event), activities: applyActivities(page.activities, event) }));
      if (!active.current || request !== version.current) return;
      setFailure(null);
      setClub(next.club);
      setEvents(next.activities);
    } catch (e) {
      if (!active.current || request !== version.current) return;
      if (e instanceof ApiError && e.status === 404) setGone(true);
      else setFailure(errorMessage(e, 'Kulüp bilgileri yüklenemedi.'));
    }
  }
  async function refresh() {
    setRefreshing(true);
    await load();
    if (active.current) setRefreshing(false);
  }
  useEffect(() => {
    active.current = true;
    if (visible) void load();
    return () => { active.current = false; };
  }, [id, visible, managing]);
  useEffect(() => subscribe(event => {
    if (event.type === 'stale' || event.type === 'new' || event.type === 'remove') return void load();
    if (event.type === 'club') setClub(old => old && applyClub(old, event));
    if (event.type === 'activity') setEvents(old => applyActivities(old, event));
  }), [id]);

  const cover = !club || gone || passed ? undefined : club.cover_key ? 'photo' : 'drawing';
  const reportable = !!club && !club.role && !gone;
  useEffect(() => onHead?.({ cover, options: reportable }), [cover, reportable]);
  useEffect(() => () => onHead?.({}), []);
  function options() {
    Alert.alert(club?.name ?? name, 'Kulüp seçenekleri', [{ text: 'Şikâyet et', onPress: () => setReporting(true) }, { text: 'Vazgeç', style: 'cancel' }]);
  }
  useEffect(() => { if (menu) menu.current = options; });

  function leave() {
    if (!club) return;
    const waiting = club.membership === 'pending';
    Alert.alert(waiting ? 'İsteği geri al?' : 'Üyelikten ayrıl?', waiting ? 'Kulüp isteğini artık görmez.' : 'Üyelere özel duyuru ve etkinlikleri artık göremezsin.', [
      { text: 'Vazgeç', style: 'cancel' }, { text: waiting ? 'Geri al' : 'Ayrıl', style: 'destructive', onPress: () => joinClub(club, false) },
    ]);
  }

  function changed(next: ClubPage) {
    version.current++;
    setClub(next);
    if (next.requests !== club?.requests || next.members !== club?.members) {
      publish({ type: 'club', id, change: old => ({ ...old, requests: next.requests, members: next.members }) });
    }
  }
  function closePanel() {
    setPanel(undefined);
    void load();
  }
  /** The same chat as in the messages tab. */
  const groupOf = ({ id, name, logo_key }: ClubPage) => ({ id, name, image_key: logo_key ?? null });
  const group = (club: ClubPage, close: () => void) => groupSheet(groupOf(club), close, visit);
  if (gone) {
    const missing = <EmptyState icon="people-outline" title="Bu kulüp artık görüntülenemiyor" description="Sayfası kapatılmış olabilir." />;
    return embedded ? <View style={{ paddingTop: top }}>{missing}</View> : <SheetPage title="Kulüp" close={close ?? (() => {})}>{missing}</SheetPage>;
  }
  if (showRequests && close && (!club || managesPage(club.role))) {
    return <SheetPage title="Üyelik başvuruları" close={close}>
      {club ? <ClubMembers club={club} status="pending" changed={changed} />
        : failure ? <View style={s.notice}><ErrorMessage message={failure} /><Button label="Yenile" onPress={() => void load()} /></View>
        : <ActivityIndicator color={colors.primary} style={s.notice} />}
    </SheetPage>;
  }

  const student = !isClub(user);
  const stats = club ? [
    { label: 'duyuru', count: club.posts, onPress: () => select('posts') }, { label: 'takipçi', count: club.followers },
    // Only those in the group see who the members are.
    { label: 'üye', count: club.members, onPress: canChat(club) ? () => setPanel('members') : undefined },
  ].flatMap(({ count, ...rest }) => count === undefined ? [] : [{ count, ...rest }]) : [];
  const header = <ProfileFrame top={top} cover={club && (club.cover_key ?? null)} name={club?.name ?? name} imageKey={club?.logo_key} stats={stats}
    lines={['Kulüp · ' + user.university_name]} text={club?.description} tabs={clubTabs} tab={tab} onTab={select} onTabs={onTabs}
    notices={failure && <View style={s.notice}><ErrorMessage message={failure} /><Button label="Yenile" variant="secondary" onPress={() => void load()} /></View>}
    actions={club && <>
      <View style={s.profileActions}>
        {!!club.role && <ProfileButton label="Yönet" primary badge={waitingRequests(club)}
          name={waitingRequests(club) ? 'Yönet, ' + waitingRequests(club) + ' üyelik başvurusu bekliyor' : undefined} onPress={() => setManaging(true)} />}
        {student && <ProfileButton label={club.following ? 'Takibi bırak' : 'Takip et'} onPress={() => followClub(club)} />}
        {student && !club.role && club.membership !== undefined && (club.membership === null ? <ProfileButton primary label="Üye ol" name="Üyelik başvurusu gönder" onPress={() => joinClub(club, true)} />
          : <ProfileButton label={club.membership === 'member' ? 'Üyesin' : 'Başvuru bekliyor'} onPress={leave} />)}
      </View>
      {/* The team finds the applications under "Yönet", and the group there and in the messages. */}
      {club.role ? null : canChat(club) ? <View style={s.shortcut}>
        <ListRow title="Kulüp grubu" icon="chatbubbles-outline" value="Üyeler ve kulüp ekibi" onPress={() => setPanel('chat')} />
      </View> : student && club.membership !== undefined && <Text style={type.small}>
        {club.membership === 'pending' ? 'Başvurun onaylanınca kulübün grubuna eklenirsin. Geri çekmek için başvuruna dokun.' : 'Başvurmak için “Üye ol”a dokun. Kulüp onayladığında grubuna eklenirsin.'}
      </Text>}
    </>} />;
  const page = <>
    {reporting && <Sheet title="Kulübü şikâyet et" close={() => setReporting(false)}><ReportForm kind="club" id={id} close={() => setReporting(false)} /></Sheet>}
    {panel === 'chat' && club && canChat(club) && group(club, closePanel)}
    {panel === 'members' && club && canChat(club) && <GroupInfo club={groupOf(club)} me={user.id} close={closePanel} onClub={closePanel}
      onProfile={person => { setPanel(undefined); visit(person); }} changed={() => {}} />}
    {managing && club?.role && <ClubManage club={club} user={user} group={close => group(club, close)} close={() => setManaging(false)} changed={next => {
        changed(next);
        // The logo is also the picture of the account.
        if (!student && club.logo_key !== next.logo_key) onSessionChanged();
      }} left={() => { setManaging(false); publish({ type: 'new' }); }}
        published={what => {
          setManaging(false);
          if (what === 'post') publish({ type: 'new' });
        }} />}
    {detail && <PostDetail key={detail.id} open={open} id={detail.id} initial={detail.post} write={detail.write} answer={detail.answer} user={user}
      close={() => setDetail(undefined)} onProfile={visit} onSessionChanged={onSessionChanged} />}
    <TabPages tab={tab} opened={opened} render={(key, active) => key === 'events'
      ? <ClubEvents events={club && events} user={user} place={place(key)} visible={visible && active} header={header} bottomSpace={bottomSpace} refreshing={refreshing} refresh={() => void refresh()} visit={visit} />
      : <Posts club={id} place={place(key)} visible={visible && active} view="posts" user={user} following={false} bottomSpace={bottomSpace} onLoaded={() => {}} onRefreshClub={() => void load()} onPost={open}
        onFilter={() => {}} onCreate={() => {}} visit={visit} onSessionChanged={onSessionChanged} header={header} />} />
  </>;
  if (embedded) return page;
  const onPhoto = cover === 'photo';
  return <View style={s.clubPage}>
    <StatusBar style={onPhoto ? 'light' : 'dark'} />
    {page}
    <View style={[s.clubBar, !cover && s.clubBarWhite, { paddingTop: insets.top + 6 }]} onLayout={event => setBar(event.nativeEvent.layout.height)}>
      {cover && <CoverShade color={onPhoto ? colors.ink : colors.surface} />}
      <BackButton onPress={close ?? (() => {})} />
      <Text style={[type.heading, s.main]} numberOfLines={1}>{cover ? '' : club?.name ?? name}</Text>
      {reportable && <Pressable accessibilityRole="button" accessibilityLabel="Kulüp seçenekleri" hitSlop={6} onPress={options} style={({ pressed }) => [s.clubOptions, pressed && s.faded]}>
        <Ionicons name="ellipsis-horizontal" size={26} color={onPhoto ? colors.onPrimary : colors.ink} />
      </Pressable>}
    </View>
    <UndoBar bottom={insets.bottom + 12} />
  </View>;
}

/** The coming events of a club, beside its announcements. */
function ClubEvents({ events, user, place: given, visible, header, bottomSpace, refreshing, refresh, visit }: {
  events?: Activity[]; user: User; place: Place; visible: boolean; header: ReactElement; bottomSpace: number; refreshing: boolean; refresh: () => void; visit: (id: string) => void;
}) {
  const list = useRef<FlatList<Activity>>(null);
  const { minHeight, onHeader, props } = useListPlace(given, list);
  return <FlatList ref={list} {...props} style={s.list} contentContainerStyle={{ paddingBottom: bottomSpace, minHeight }} scrollsToTop={visible}
    data={events ?? []} keyExtractor={event => event.id} refreshing={refreshing} onRefresh={refresh}
    ListHeaderComponent={<View onLayout={onHeader}>{header}</View>}
    renderItem={({ item }) => <EventCard user={user} event={item} onProfile={visit} changed={refresh} toggle={join => participate(item.id, join)} />}
    ListEmptyComponent={events ? <EmptyState icon="calendar-clear-outline" title="Yaklaşan etkinlik yok" description="Kulübün etkinlikleri burada görünür." />
      : <ActivityIndicator color={colors.primary} style={s.notice} />} />;
}

/** One list of posts: a feed, a collection, search results, the quotes of a post, or the posts of a profile. */
export function Posts({ visible, user, author, following, collection, folder, find, quotes, at, club, category, state, view, place: given, header, bottomSpace, onLoaded, onRefreshClub, onPost, onFilter, onExplore, onCreate, onMessage, onClub, visit, onSessionChanged }:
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
    onRefreshClub?: () => void;
  }) {
  // The campus feed opens with the posts from the last visit and is renewed behind them, also without a connection.
  const campus = !author && !following && !collection && !find && !quotes && !at && !club && !category;
  const [data, setData] = useState<Timeline | null>(() => {
    const last = campus ? saved<{ user: string; page: Timeline }>('feed') : undefined;
    if (last?.user !== user.id) return null;
    const live = last.page.posts.filter(row => !isOver(unwrap(row).post, serverNow()));
    return { ...last.page, posts: live.map(withPending), events: last.page.events?.filter(event => !isGone(event, serverNow())) };
  });
  const online = useOnline();
  const wasOnline = useRef(online);
  const [menu, setMenu] = useState<{ post: Post; pinnedRepost?: Post }>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<'refresh' | 'more' | 'quiet' | null>(null);
  const list = useRef<FlatList<FeedRow>>(null);
  const { place, minHeight, onHeader, props } = useListPlace(given, list);
  const request = useRef(0);
  const mix = useRef<Mix>(undefined);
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
    // Only the reader's own refresh shuffles the feed of the campus. What happens by itself keeps the order on screen.
    const order = campus ? mode === 'refresh' || !mix.current ? newMix(data) : mix.current : undefined;
    setLoading(mode);
    setError(null);
    try {
      const page = await tracked(async () => {
        const before = more ? data?.posts[data.posts.length - 1]?.id : undefined;
        const result = await (club ? api.clubPosts(club, before) : at ? api.placePosts(at.id, at.popular, before) : quotes ? api.quotes(quotes, before) : find ? api.searchPosts(find, before) : api.feed(author, following, before, view, undefined, category, state, folder, order));
        return { ...result, posts: result.posts.map(withPending), events: result.events?.map(withPendingSeat), profile: result.profile && withPendingFollow(result.profile) };
      }, applyTimeline);
      if (request.current !== current) return;
      if (!more) {
        mix.current = order;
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
      else if (event.type === 'follow' || event.type === 'club') return;
      // The list of followed people and clubs, and the number of them in the own profile.
      else if (event.type === 'followed') stale.current = stale.current || following || own;
      else if (event.type === 'new') {
        if (collection || find || quotes || at || (author ? !own : event.only === 'profile')) return;
        // New posts belong at the top; anyone reading further down keeps their place.
        if (place.offset < NEAR_TOP) void reload.current('quiet');
        else waiting.current = true;
      } else {
        setData(old => old && applyTimeline(old, event));
        if (event.type === 'pin' && event.saved && own && pins && place.offset < NEAR_TOP) void reload.current('quiet');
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
    const activities = (await api.campusLife()).activities.map(withPendingSeat);
    setData(old => old && { ...old, events: old.events?.flatMap(event => activities.find(next => next.id === event.id) ?? []) });
  }
  function signedOut(err: unknown) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSessionChanged();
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
      refreshing={loading === 'refresh' && !!data} onRefresh={() => { onRefreshClub?.(); void load(); }}
      onEndReached={() => { if (data?.has_more && !loading && !error && !menu) void load('more'); }} onEndReachedThreshold={0.5}
      ListHeaderComponent={<View onLayout={onHeader}>{!author && !club && failure && retry}{header}{(author || club) && failure && !rows.length && retry}</View>}
      renderItem={({ item: row }) => {
        if ('event' in row) return <View style={s.event}>
          <EventCard user={user} featured event={row.event} openClub={onClub} onProfile={visit} changed={() => void renewEvents().catch(failed)} toggle={joins => participate(row.event.id, joins, signedOut)} />
        </View>;
        if ('listing' in row) return <FeedListing item={row.listing} me={user.id} message={onMessage} onError={signedOut} />;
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
    onMessage, onClub, onExplore, start, onCreate, onSessionChanged, top = 0, onHead, menu } = screen;
  const { tab, opened, place, passed, select, onTabs } = useProfileTabs<ProfileTab>('posts', top);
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

  function options() {
    if (!profile || busy) return;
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

  const covered = !!author && !!profile && !profile.club_id;
  const cover = !covered || passed ? undefined : profile.cover_key ? 'photo' : 'drawing';
  useEffect(() => onHead?.({ cover, options: covered && !own }), [cover, covered, own]);
  useEffect(() => () => onHead?.({}), []);
  useEffect(() => { if (menu && !profile?.club_id) menu.current = options; });

  const notices = <>
      {error && <View style={s.notice}><ErrorMessage message={error} /></View>}
      {notice && <View style={s.notice}><Chip icon="checkmark-circle" label={notice} tone="success" /></View>}
      {backupPrompt && <View style={s.notice}>{backupPrompt}</View>}
  </>;
  const header = <>
      {author && !profile && <View style={{ height: top }} />}
      {!(author && profile) && notices}
      {!author && !collection && <>
        <View accessibilityRole="tablist" style={s.tabs}>
          {/* As wide as the filter on the other side, which keeps a single title in the middle. */}
          {isClub(user) && categorized && <View style={s.filter} />}
          {(isClub(user) ? ['Kampüs'] : ['Kampüs', 'Takip']).map((label, i) => {
            const active = section !== 'clubs' && following === Boolean(i);
            return <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }}
              style={s.stat} onPress={() => { filter(); onFilter(Boolean(i)); }}>
              <Text style={[s.tab, active && s.active]}>{label}</Text>
              {active && <View style={s.underline} />}
            </Pressable>;
          })}
          {!isClub(user) && onClub && <Pressable accessibilityRole="tab" accessibilityState={{ selected: section === 'clubs' }}
            style={s.stat} onPress={() => filter(undefined, undefined, 'clubs')}>
            <Text style={[s.tab, section === 'clubs' && s.active]}>Kulüpler</Text>
            {section === 'clubs' && <View style={s.underline} />}
          </Pressable>}
          {categorized && (section === 'clubs' ? <View style={s.filter} /> : <Pressable accessibilityRole="button" accessibilityLabel="Kategoriye göre süz" accessibilityState={{ selected: !!category || !!section }}
            onPress={() => setFiltering(true)} style={({ pressed }) => [s.filter, pressed && s.faded]}>
            <Ionicons name="options-outline" size={21} color={category || section ? colors.primary : colors.muted} />
          </Pressable>)}
        </View>
        {section !== 'clubs' && (category || section) && <View style={s.categories}><FilterBar value={category} section={feedSections.find(({ id }) => id === section)} state={state} onChange={(next, questions) => filter(next, questions)} /></View>}
      </>}
      {collection === 'saved' && <CollectionShelf rows={folders} value={folder} onRows={setFolders} onChange={setFolder} />}
      {author && profile && <ProfileHeader profile={profile} university={user.university_name} own={own} viewer={user}
        top={top} notices={notices} tab={tab} onTab={select} onTabs={onTabs} onPeople={setPeople} onMessage={onMessage}
        onEdit={onEdit} busy={busy} onFollow={() => followPerson(profile, err => {
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) onSessionChanged();
        })} />}
    </>;
  const shared = { user, author, following, collection, header, bottomSpace, onLoaded: setProfile, onPost, onFilter, onExplore, onCreate, onMessage, onClub, visit, onSessionChanged };

  // The name of a club above a comment leads to its page. A student account has none.
  if (author && profile?.club_id) return <ClubScreen embedded visible={visible} top={top} onHead={onHead} menu={menu} bottomSpace={bottomSpace} id={profile.club_id}
    name={profile.display_name} user={user} visit={onProfile} onSessionChanged={onSessionChanged} />;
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
      onLoaded={() => setCategorized(api.hasCategories())} /> : <TabPages tab={tab} opened={opened} render={(key, active) => key === 'reports'
      ? own && user.admin && <ReportDesk me={user.id} header={header} place={place(key)} visible={visible && active} bottomSpace={bottomSpace} />
      : key === 'replies' ? <Replies bottomSpace={bottomSpace} target={{ author }} me={user} header={header} place={place(key)} visible={visible && active}
        onProfile={visit} onOpen={onPost} onThread={id => onPost(id)} onAnswer={reply => onPost(reply.post_id, { write: true, answer: reply })} />
      : <Posts {...shared} view={key} place={place(key)} visible={visible && active} />} />}
  </>;
}, (before, after) => before.visible === false && after.visible === false);

const line = { borderBottomWidth: 1, borderBottomColor: colors.hairline };
const s = StyleSheet.create({
  joint: { fontWeight: '400' },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center', backgroundColor: colors.surface },
  profile: { paddingHorizontal: 16, paddingBottom: 10, gap: 10 },
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  number: { ...type.label, fontSize: 17, lineHeight: 22, fontWeight: '700' },
  identity: { gap: 2 },
  profileActions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  buttonText: { textAlign: 'center' },
  badge: { position: 'absolute', top: -7, right: -5, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.surface },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: colors.onPrimary },
  profileButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6,
    borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  wideButton: { flex: 1 },
  iconButton: { width: 46, paddingHorizontal: 0 },
  follow: { backgroundColor: colors.primary, borderColor: colors.primary },
  faded: { opacity: 0.6 },
  cover: { width: '100%', backgroundColor: colors.tint, overflow: 'hidden' },
  source: { padding: 12, gap: 8, borderWidth: 1, borderRadius: 16, borderColor: colors.hairline },
  stat: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46 },
  stats: { flex: 1, flexDirection: 'row', paddingTop: 8 },
  avatar: { padding: 3, marginTop: -30, borderRadius: 41, backgroundColor: colors.surface },
  heart: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  count: { minHeight: 40, minWidth: 24, marginLeft: -7, justifyContent: 'center' },
  tabs: { flexDirection: 'row', paddingHorizontal: 10, ...line },
  categories: line,
  filter: { width: 44, alignItems: 'center', justifyContent: 'center' },
  tab: { paddingVertical: 13, color: colors.muted, fontSize: 15, fontWeight: '600', textAlign: 'center' },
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
  clubPage: { flex: 1, backgroundColor: colors.surface },
  clubBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  clubBarWhite: { backgroundColor: colors.surface },
  clubOptions: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  shortcut: { borderRadius: 16, backgroundColor: colors.tint, overflow: 'hidden' },
  placeHead: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10 },
  placeIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  placeMap: { paddingHorizontal: 16, paddingTop: 12, gap: 6 },
  placeTab: { flex: 1, alignItems: 'center' },
  menu: { width: 40, height: 28, alignItems: 'flex-end', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center' },
  save: { marginLeft: 'auto', alignItems: 'flex-end' },
  icon: { minHeight: 40, minWidth: 28, justifyContent: 'center' },
  control: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  main: { flex: 1 },
  context: { ...type.small, fontWeight: '600' },
  byline: { fontWeight: '700', fontSize: 15, lineHeight: 20, color: colors.ink, letterSpacing: -0.2, flexShrink: 1 },
  notice: { padding: 16, gap: 8 },
  hidden: { opacity: 0 },
});

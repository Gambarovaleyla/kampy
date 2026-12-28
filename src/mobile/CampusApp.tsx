import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, Audience, ApiError, ChatWith, Club, ClubGroup, Conversation, errorMessage, FeedbackType, GroupChat, Person, User } from './api';
import { AccountMenu, EditProfilePanel, FeedbackPanel, HelpPanel, MenuPage, PasswordPanel } from './AccountPanels';
import { BackupEmailPanel } from './BackupEmailPanel';
import { CreateMenu, CreateSheet, EventsPage, EventTalk, Section } from './CampusBoard';
import { Composer, Draft, emptyDraft } from './Composer';
import { ConnectionBar, useReconnect } from './ConnectionBar';
import { CoverShade } from './CoverShade';
import { save, saved } from './device';
import { GroupSheet } from './groupSheet';
import { Conversations, MessageSheet } from './Messages';
import { Explore } from './Explore';
import { SearchField } from './SearchField';
import { newPlace } from './place';
import { linkedPost, linkedProfile } from './links';
import { accountClub, isClub } from './campusLife';
import { categoryReady } from './categories';
import { canPublish } from './profileTools';
import { People } from './ProfileLists';
import { ClubScreen, Head, OpenPost, PostDetail, SocialScreen } from './SocialScreen';
import { publish as publishPost } from './timeline';
import { NotificationPanel } from './NotificationPanel';
import { NotificationSettings } from './NotificationSettings';
import { Target } from './notifications';
import { wantsPush } from './push';
import { askForPushOnce, subscribeToPush, syncPushRegistration, unregisterPushDevice } from './pushNotifications';
import {
  BackButton, Brand, Button, Card, IconName,
} from './components';
import { UndoBar } from './UndoBar';
import { TabBar } from './TabBar';
import { backTab, pageSpace, Tab } from './navigation';
import { colors, spacing, type } from './theme';

type Overlay = 'explore' | 'archive' | 'saved' | 'liked' | 'blocked' | 'menu' | 'member' | 'notifications' | 'backup' | 'profileEdit' | 'password' | 'help' | 'feedback' | 'notificationSettings' | null;
const overlayTitles: Record<Exclude<Overlay, null>, string> = {
  explore: 'Keşfet', archive: 'Gönderi arşivi', saved: 'Kaydedilenler', liked: 'Beğenilenler', blocked: 'Engellenen hesaplar',
  member: 'Profil', menu: 'Menü', notifications: 'Bildirimler', backup: 'Yedek e-posta', profileEdit: 'Profili düzenle',
  password: 'Şifre değiştir', help: 'Yardım', feedback: 'Geri bildirim', notificationSettings: 'Bildirim ayarları',
};

type Props = { user: User; onAccounts: () => void; onLogout: () => void; onSessionChanged: () => void; onUserChanged: (user: User) => void; loggingOut: boolean };

export function CampusApp({ user, onAccounts, onLogout, onSessionChanged, onUserChanged, loggingOut }: Props) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('home');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [backupAutoSend, setBackupAutoSend] = useState(false);
  const [overlayParent, setOverlayParent] = useState<Overlay>(null);
  const [feedbackType, setFeedbackType] = useState<FeedbackType>('suggestion');
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [memberId, setMemberId] = useState('');
  const [following, setFollowing] = useState(false);
  const [find, setFind] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => ({ ...emptyDraft, ...saved<Partial<Draft>>('draft'), photos: saved<string[]>('draft-photos') ?? [] }));
  const [usualAudience, setUsualAudience] = useState<Audience>();
  const menuPlace = useRef(newPlace());
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [justPosted, setJustPosted] = useState<false | 'post' | 'announcement'>(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const unreadRef = useRef(0);
  const [unreadChats, setUnreadChats] = useState(0);
  const [conversations, setConversations] = useState<Conversation[]>();
  const [chatRevision, setChatRevision] = useState(0);
  const [groups, setGroups] = useState<GroupChat[]>([]);
  // Without anyone in it the sheet starts with the list of people to write to.
  const [chat, setChat] = useState<{ with?: ChatWith }>();
  const writeTo = (person: Person) => setChat({ with: { person } });
  const [notificationRevision, setNotificationRevision] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(Keyboard.isVisible());
  const previousTab = useRef<Tab>('home');
  const [club, setClub] = useState<{ id: string; name: string; showRequests?: boolean }>();
  // The plus button in the middle of the tab bar opens a menu with everything that can be made.
  const [creating, setCreating] = useState<'menu' | Section>();
  const ownClub = isClub(user) ? user.club : null;
  // The clubs this student publishes for, and the one an announcement is being written for.
  const [teams, setTeams] = useState<Club[]>([]);
  const [speaking, setSpeaking] = useState<Club>();
  const menuOpen = creating === 'menu';
  useEffect(() => {
    if (ownClub) return;
    let active = true;
    // Known before the menu opens the first time, and renewed with it.
    api.campusLife().then(life => { if (active) setTeams((life.clubs ?? []).filter(club => club.mine)); }, () => { /* The page of the club offers the same. */ });
    return () => { active = false; };
  }, [menuOpen, user.id]);
  const showBar = !overlay && tab !== 'create' && !keyboardOpen;
  const paddingBottom = pageSpace(insets.bottom, showBar);
  const homeSpace = pageSpace(insets.bottom, true);

  const [detail, setDetail] = useState<{ id: string } & Parameters<OpenPost>[1]>();
  // The home feed stays mounted behind other screens; raising this starts it again from the top.
  const [homeRevision, setHomeRevision] = useState(0);
  const [homeStart, setHomeStart] = useState<Section>();
  const [talk, setTalk] = useState<EventTalk>();
  // The own profile is loaded on the first visit and then kept the same way.
  const [profileOpened, setProfileOpened] = useState(false);
  // A profile reaches up behind the header, over this height.
  const [headerHeight, setHeaderHeight] = useState(0);
  const [ownHead, setOwnHead] = useState<Head>({});
  const [memberHead, setMemberHead] = useState<Head>({});
  const memberOptions = useRef<(() => void) | undefined>(undefined);

  /** Starts the feed again, limited to one section or with everything. */
  function renewHome(start?: Section) {
    setHomeStart(start);
    setHomeRevision(value => value + 1);
  }

  const openPost: OpenPost = (id, options) => setDetail({ id, ...options });

  function visit(id: string) {
    if (id === user.id) selectTab('profile');
    else {
      setMemberId(id);
      // From one profile to the next, back still leads to the list where it started.
      setOverlayParent(overlay === 'member' ? overlayParent : overlay === 'explore' || overlay === 'archive' || overlay === 'saved' || overlay === 'liked' || overlay === 'notifications' ? overlay : null);
      setOverlay('member');
    }
  }

  useEffect(() => {
    let active = true;
    function open(url: string | null | undefined) {
      const id = linkedProfile(url);
      if (!active) return;
      const post = linkedPost(url);
      if (post) openPost(post);
      else if (id) { setDetail(undefined); visit(id); }
    }
    void Linking.getInitialURL().then(open).catch(() => {});
    const listener = Linking.addEventListener('url', event => open(event.url));
    return () => { active = false; listener.remove(); };
  }, [user.id]);

  // The draft also survives the app being closed. Photos are large, so they are only written when they change.
  useEffect(() => {
    const { body, location, place_id, audience, category, item_status, expires_in, visible_to } = draft;
    const timer = setTimeout(() => save('draft', body || location || audience || category || expires_in || visible_to ? { body, location, place_id, audience, category, item_status, expires_in, visible_to } : undefined), 600);
    return () => clearTimeout(timer);
  }, [draft.body, draft.location, draft.place_id, draft.audience, draft.category, draft.item_status, draft.expires_in, draft.visible_to]);
  useEffect(() => save('draft-photos', draft.photos.length ? draft.photos : undefined), [draft.photos]);

  function updateUnreadCount(count: number) {
    unreadRef.current = count;
    setUnreadCount(count);
  }

  useEffect(() => {
    if (!accountNotice && !justPosted) return;
    const timer = setTimeout(() => { setAccountNotice(null); setJustPosted(false); }, 2500);
    return () => clearTimeout(timer);
  }, [accountNotice, justPosted]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (loggingOut || publishing) return true;
      if (overlay) { goBack(); return true; }
      const previous = backTab(tab, previousTab.current);
      if (!previous) return false;
      selectTab(previous);
      return true;
    });
    return () => listener.remove();
  }, [tab, overlay, overlayParent, loggingOut, publishing]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    async function refreshCount() {
      try {
        const count = await api.unreadCounts();
        if (!active) return;
        setUnreadChats(count.messages);
        if (count.notifications !== unreadRef.current) {
          updateUnreadCount(count.notifications);
          setNotificationRevision(value => value + 1);
        }
      }
      catch (err) { if (active && err instanceof ApiError && err.status === 401) onSessionChanged(); }
    }
    async function syncDevice() {
      try {
        const preferences = await api.preferences();
        if (!active) return;
        if (wantsPush(preferences)) await syncPushRegistration();
        else await unregisterPushDevice();
      } catch { /* The inbox works independently of remote push permissions. */ }
    }
    function received() {
      if (!active) return;
      void refreshCount();
      setNotificationRevision(value => value + 1);
      setChatRevision(value => value + 1);
    }
    async function openedPush(target: Target, row?: string) {
      if (!active) return;
      // Read first, or the inbox behind the target would still show it as new.
      void (row ? api.markNotificationRead(row).catch(() => {}) : Promise.resolve()).then(received);
      setDetail(undefined);
      if (target.to !== 'chat' && target.to !== 'group') {
        setChat(undefined);
        setClub(undefined);
        if (target.to === 'activities') { openEvents(target.talk); return; }
        if (target.to === 'club') {
          selectTab(ownClub ? 'profile' : 'home');
          setClub({ id: target.id, name: 'Kulüp', showRequests: target.requests });
          return;
        }
        if (target.to === 'feed') { selectTab('home'); renewHome(); return; }
        if (target.to === 'profile' && !target.id) { selectTab('profile'); return; }
        // Going back from the post or the profile leads to the inbox.
        setOverlayParent(target.to === 'profile' ? 'notifications' : null);
        setOverlay(target.to === 'profile' ? 'member' : 'notifications');
        if (target.to === 'profile' && target.id) setMemberId(target.id);
        if (target.to === 'post') openPost(target.id, { focus: target.comment });
        return;
      }
      selectTab('messages');
      try {
        // The list has the name and photo of the sender, and leaves out anyone who can no longer be reached.
        const { conversations: rows, groups: clubs = [] } = await api.conversations();
        const found: ChatWith | undefined = target.to === 'group' ? clubs.find(item => item.club.id === target.id) : rows.find(item => item.person.id === target.id);
        if (active) setChat(found && { with: found.club ? { club: found.club } : { person: found.person } });
      } catch { /* The list on screen loads by itself and shows what went wrong. */ }
    }
    void refreshCount();
    void syncDevice();
    void subscribeToPush(received, (target, row) => void openedPush(target, row))
      .then(dispose => { if (active) unsubscribe = dispose; else dispose(); }).catch(() => {});
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refreshCount(); }, 30000);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') { received(); void syncDevice(); }
    });
    return () => { active = false; clearInterval(interval); listener.remove(); unsubscribe?.(); };
  }, [user.id]);

  useEffect(() => { if (tab === 'messages' || (ownClub && tab === 'profile')) void askForPushOnce(); }, [tab]);

  function handleError(err: unknown) {
    if (err instanceof ApiError && (err.status === 401 || err.code === 'student_verification_required' || err.code === 'email_verification_required' || err.code === 'club_review_pending')) onSessionChanged();
    setError(errorMessage(err, 'Bir sorun oluştu.'));
  }

  useEffect(() => {
    if (tab !== 'create' || overlay) return;
    let active = true;
    api.preferences().then(prefs => {
      if (active) setUsualAudience(prefs.comment_audience);
    }).catch(() => { /* The server still applies the saved audience when no choice was made. */ });
    return () => { active = false; };
  }, [tab, overlay, user.id]);

  // A category chosen earlier is left out when the server does not know categories.
  const label = api.hasCategories() ? { category: draft.category, item_status: draft.item_status } : {};
  const expires_in = api.durations().includes(draft.expires_in ?? 0) ? draft.expires_in : undefined;
  const ready = canPublish(draft.body, draft.photos.length) && categoryReady(label.category, label.item_status);

  async function publish() {
    const text = draft.body.trim();
    if (!ready || choosing || publishing) return;
    if (draft.photos.length && user.avatar_key === undefined) {
      setError('Sunucu henüz fotoğraflı gönderileri desteklemiyor.');
      return;
    }
    // It must never go out to more people than chosen.
    if (draft.visible_to && !api.hasVisibility()) {
      setError('Sunucu gönderiyi kimlerin göreceğini seçmeyi henüz desteklemiyor.');
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      // Without a choice the server applies the audience from the settings.
      await api.createPost(text, draft.photos, { location: draft.location.trim(), place_id: api.hasPlaces() ? draft.place_id : undefined, audience: draft.audience, visible_to: draft.visible_to, ...label, expires_in });
      setDraft(emptyDraft);
      save('draft', undefined);
      setJustPosted('post');
      renewHome();
      publishPost({ type: 'new', only: 'profile' });
      setFollowing(false);
      setTab('home');
    } catch (err) { handleError(err); }
    finally { setPublishing(false); }
  }

  function selectTab(next: Tab) {
    if (loggingOut) return;
    // A club writes no posts of students, it chooses between an announcement and an event.
    if (ownClub && next === 'create') { setCreating('menu'); return; }
    setOverlay(null);
    setOverlayParent(null);
    setError(null);
    setJustPosted(false);
    if (next === 'create' && tab !== 'create') previousTab.current = tab;
    if (next === 'profile') setProfileOpened(true);
    setTalk(undefined);
    setTab(next);
  }

  function openEvents(next?: EventTalk) {
    selectTab('activities');
    setTalk(next);
    setRevision(value => value + 1);
  }

  /** Leads to what was just made. */
  function openNew(section: Section) {
    if (section === 'events') { openEvents(); return; }
    // An announcement ends like any other post.
    renewHome(section === 'clubs' ? undefined : section);
    setFollowing(false);
    selectTab('home');
    if (section === 'clubs') setJustPosted('announcement');
  }

  function restartHome() {
    // After blocking someone the copy on the device would still show their posts.
    save('feed', undefined);
    renewHome();
    setFollowing(false);
    selectTab('home');
  }

  function filterHome(value: boolean) {
    setHomeStart(undefined);
    setFollowing(value);
    setJustPosted(false);
  }

  function editProfile() {
    setAccountNotice(null);
    setOverlay('profileEdit');
  }

  function openBackup(autoSend: boolean, parent: Overlay = null) {
    setBackupAutoSend(autoSend);
    setOverlayParent(parent);
    setOverlay('backup');
  }

  function closeChat() {
    setChat(undefined);
    setChatRevision(value => value + 1);
  }

  /** The own page of a club is its profile tab. */
  function openClub(next: { id: string; name: string }) {
    if (next.id === ownClub?.id) selectTab('profile');
    else setClub(next);
  }

  function openGroupPage({ id, name }: ClubGroup) {
    closeChat();
    if (id === ownClub?.id) selectTab('profile');
    // iOS may not open the page while the chat is still closing.
    else setTimeout(() => setClub({ id, name }), 400);
  }

  function goBack() {
    if (loggingOut) return;
    setOverlay(overlayParent ?? (['password', 'help', 'feedback', 'saved', 'liked', 'archive', 'blocked', 'notificationSettings'].includes(overlay ?? '') ? 'menu' : null));
    setOverlayParent(null);
    setError(null);
  }

  function openFeedback(category: FeedbackType = 'suggestion', parent: Overlay = null) {
    setFeedbackType(category);
    setOverlayParent(parent);
    setOverlay('feedback');
  }

  function openExplore() {
    setFind('');
    setOverlayParent(null);
    setOverlay('explore');
  }

  function openNotification(target: Target) {
    if (target.to === 'post') openPost(target.id, { focus: target.comment });
    else if (target.to === 'profile') visit(target.id ?? user.id);
    else if (target.to === 'activities') openEvents(target.talk);
    else if (target.to === 'feed') restartHome();
    else if (target.to === 'club') setClub({ id: target.id, name: 'Kulüp', showRequests: target.requests });
  }

  function openMenu() {
    menuPlace.current = newPlace();
    setAccountNotice(null);
    setOverlay('menu');
  }

  function openFromMenu(page: MenuPage) {
    setAccountNotice(null);
    if (page === 'backup') openBackup(false, 'menu');
    else if (page === 'feedback') openFeedback();
    else setOverlay(page);
  }

  const collection = overlay === 'archive' || overlay === 'saved' || overlay === 'liked' ? overlay : undefined;
  const home = !overlay && tab === 'home';
  const profile = !overlay && tab === 'profile';
  const composing = !overlay && tab === 'create';
  const messaging = !overlay && tab === 'messages';
  const campusLife = !overlay && tab === 'activities';
  // Kept behind a profile that was opened from the results.
  const exploring = overlay === 'explore' || overlayParent === 'explore';
  const inbox = overlay === 'notifications' || overlayParent === 'notifications';
  const social = home || profile || !!collection || overlay === 'member';
  const head: Head = overlay === 'member' ? memberHead : profile ? ownHead : {};
  const onPhoto = head.cover === 'photo';
  const headColor = onPhoto ? colors.onPrimary : colors.ink;

  return (
    <GroupSheet.Provider value={(group, close, onProfile) => <MessageSheet user={user} start={{ club: group }} close={close} onClub={close} onProfile={onProfile}
      onUnread={setUnreadChats} onBlocked={close} onSessionChanged={onSessionChanged} />}>
    {/* Newer Android versions draw behind the keyboard; the padding is zero where the window has already shrunk. */}
    <KeyboardAvoidingView style={[styles.page, { paddingLeft: insets.left, paddingRight: insets.right }]} behavior={Platform.OS === 'ios' || composing ? 'padding' : undefined}>
      {onPhoto && !detail && !club && !chat && <StatusBar style="light" />}
      <View style={styles.top}>
      {head.cover && <CoverShade color={onPhoto ? colors.ink : colors.surface} />}
      <View style={[styles.header, { paddingTop: insets.top + 6 }, (social || composing || messaging || campusLife || overlay === 'explore' || overlay === 'notifications') && styles.white, !!head.cover && styles.clear]}>
        {overlay ? <>
          <BackButton onPress={goBack} />
          {overlay === 'explore' ? <SearchField value={find} onChange={setFind} /> : <Text style={[type.heading, styles.flex]}>{head.cover ? '' : overlayTitles[overlay]}</Text>}
          {overlay === 'member' && head.options && <HeaderIcon icon="ellipsis-horizontal" label="Hesap seçenekleri" color={headColor} onPress={() => memberOptions.current?.()} />}
          {overlay === 'notifications' && <HeaderIcon icon="settings-outline" label="Bildirim ayarları"
            onPress={() => { setOverlayParent('notifications'); setOverlay('notificationSettings'); }} />}
        </> : tab === 'profile' ? <>
          <View style={styles.flex}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${ownClub?.name ?? user.display_name}, hesap değiştir`} hitSlop={8} disabled={loggingOut}
              onPress={onAccounts} style={({ pressed }) => [styles.account, pressed && styles.pressed]}>
              <Text numberOfLines={1} style={[type.heading, styles.accountName, { color: headColor }]}>{ownClub?.name ?? (user.username ? '@' + user.username : 'Profilim')}</Text>
              <Ionicons name="chevron-down" size={18} color={headColor} />
            </Pressable>
          </View>
          <HeaderIcon icon="menu-outline" label="Hesap menüsü" color={headColor} onPress={openMenu} />
        </> : tab === 'create' ? <>
          <Pressable accessibilityRole="button" accessibilityHint="Taslağın saklanır" hitSlop={8} disabled={publishing} style={styles.cancel}
            onPress={() => selectTab(previousTab.current)}>
            <Text style={styles.cancelText}>Vazgeç</Text>
          </Pressable>
          <Text style={type.heading} accessibilityRole="header">Yeni gönderi</Text>
          <View style={styles.flex} />
        </> : <>
          {campusLife && <View style={styles.headerIcon} />}
          <View style={styles.flex}>{campusLife ? <Text style={[type.heading, styles.centered]} accessibilityRole="header">Etkinlikler</Text> : tab === 'home' ? <Brand size="small" /> : <Text style={type.title} numberOfLines={1}>Mesajlar</Text>}</View>
          {home && <HeaderIcon icon="search-outline" label="Keşfet" onPress={openExplore} />}
          {messaging && !ownClub && <HeaderIcon icon="create-outline" label="Yeni mesaj" onPress={() => setChat({})} />}
          <HeaderIcon icon="notifications-outline" label="Bildirimler" badge={unreadCount} onPress={() => { setOverlayParent(null); setOverlay('notifications'); }} />
        </>}
      </View>

      <ConnectionBar />
      </View>
      {detail && <PostDetail open={openPost} key={detail.id + ':' + (detail.focus ?? '')} id={detail.id} initial={detail.post} write={detail.write} answer={detail.answer} focus={detail.focus} user={user}
        close={() => setDetail(undefined)} onProfile={id => { setDetail(undefined); visit(id); }}
        onSessionChanged={onSessionChanged} />}
      {club && <Modal visible animationType="slide" statusBarTranslucent onRequestClose={() => setClub(undefined)}>
        <ClubScreen key={club.id} id={club.id} name={club.name} showRequests={club.showRequests} user={user} onSessionChanged={onSessionChanged} visit={id => { setClub(undefined); visit(id); }}
          close={() => { setClub(undefined); setRevision(value => value + 1); }} />
      </Modal>}
      {creating === 'menu' && <CreateMenu club={!!ownClub} teams={teams} close={() => setCreating(undefined)} onPost={() => { setCreating(undefined); selectTab('create'); }}
        onSection={(next, team) => {
          setSpeaking(team);
          setCreating(undefined);
          // iOS may not open the form while the menu is still closing.
          setTimeout(() => setCreating(next), 400);
        }} />}
      {creating && creating !== 'menu' && <CreateSheet section={creating} user={user} own={speaking ?? accountClub(user)} close={() => setCreating(undefined)} onError={handleError}
        done={() => { setCreating(undefined); openNew(creating); }} />}
      {chat && <MessageSheet user={user} start={chat.with} close={closeChat} onClub={openGroupPage} onUnread={setUnreadChats} onSessionChanged={onSessionChanged}
        onProfile={id => { closeChat(); visit(id); }}
        onBlocked={() => { closeChat(); publishPost({ type: 'stale' }); renewHome(); if (overlay === 'member') goBack(); }} />}
      <View style={styles.flex} onLayout={event => setHeaderHeight(event.nativeEvent.layout.y)}>
      <View style={[StyleSheet.absoluteFill, !home && styles.hidden]} pointerEvents={home ? 'auto' : 'none'}
        accessibilityElementsHidden={!home} importantForAccessibility={home ? 'auto' : 'no-hide-descendants'}>
        <SocialScreen visible={home} bottomSpace={homeSpace} onPost={openPost} key={homeRevision + ':' + following} user={user} following={following}
        onBlocked={restartHome} notice={justPosted ? justPosted === 'post' ? 'Gönderin paylaşıldı' : 'Duyurun paylaşıldı' : null}
        backupPrompt={user.pending_backup_email ? (
          <Card onPress={() => openBackup(true)} style={styles.banner}>
            <View style={styles.bannerIcon}><Ionicons name="mail-unread-outline" size={20} color={colors.warning} /></View>
            <View style={styles.flex}>
              <Text style={styles.bannerTitle}>Yedek e-postanı doğrula</Text>
              <Text style={type.small} numberOfLines={2}>{user.pending_backup_email}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
          </Card>
        ) : null}
        onFilter={filterHome} onExplore={openExplore} start={homeStart} onMessage={ownClub ? undefined : writeTo} onClub={openClub} onProfile={visit} onEdit={editProfile}
        onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      </View>
      {exploring && <View style={[StyleSheet.absoluteFill, styles.white, overlay !== 'explore' && styles.hidden]} pointerEvents={overlay === 'explore' ? 'auto' : 'none'}
        accessibilityElementsHidden={overlay !== 'explore'} importantForAccessibility={overlay === 'explore' ? 'auto' : 'no-hide-descendants'}>
        <Explore visible={overlay === 'explore'} query={find} onQuery={setFind} user={user} bottomSpace={paddingBottom} onPost={openPost} onProfile={visit}
          onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      </View>}
      {inbox && <View style={[StyleSheet.absoluteFill, styles.white, overlay !== 'notifications' && styles.hidden]} pointerEvents={overlay === 'notifications' ? 'auto' : 'none'}
        accessibilityElementsHidden={overlay !== 'notifications'} importantForAccessibility={overlay === 'notifications' ? 'auto' : 'no-hide-descendants'}>
        <NotificationPanel me={user.id} revision={notificationRevision} bottomSpace={paddingBottom} onCount={updateUnreadCount} onError={handleError} onOpen={openNotification} />
      </View>}
      {profileOpened && <View style={[StyleSheet.absoluteFill, { top: -headerHeight }, !profile && styles.hidden]} pointerEvents={profile ? 'auto' : 'none'}
        accessibilityElementsHidden={!profile} importantForAccessibility={profile ? 'auto' : 'no-hide-descendants'}>
        {ownClub ? <ClubScreen embedded top={headerHeight} onHead={setOwnHead} visible={profile} bottomSpace={homeSpace} id={ownClub.id} name={ownClub.name} user={user} visit={visit}
          onSessionChanged={onSessionChanged} />
        : <SocialScreen top={headerHeight} onHead={setOwnHead} visible={profile} bottomSpace={homeSpace} onPost={openPost} user={user} author={user.id} following={false}
          onBlocked={restartHome} notice={accountNotice} backupPrompt={null} onFilter={filterHome} onProfile={visit} onEdit={editProfile}
          onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />}
      </View>}
      {home || profile || overlay === 'explore' || overlay === 'notifications' ? null : overlay === 'blocked' ? <People author={user.id} bottomSpace={paddingBottom} list="blocked" onProfile={visit} /> :
      social ? <View style={collection ? styles.flex : [StyleSheet.absoluteFill, { top: -headerHeight }]}><SocialScreen bottomSpace={paddingBottom} onPost={openPost} key={collection ?? memberId}
        top={collection ? 0 : headerHeight} onHead={collection ? undefined : setMemberHead} menu={memberOptions} user={user} author={collection ? undefined : memberId} following={false}
        onMessage={writeTo} collection={collection} onBlocked={() => { publishPost({ type: 'stale' }); restartHome(); }} notice={null} backupPrompt={null}
        onFilter={filterHome} onProfile={visit} onEdit={editProfile}
        onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} /></View>
      : composing ? <View style={[styles.flex, styles.white]}>
        <Composer user={user} draft={draft} usual={usualAudience} error={error} disabled={publishing} ready={ready} onPublish={() => void publish()} busy={choosing} setBusy={setChoosing}
          bottomSpace={keyboardOpen ? 0 : insets.bottom} onChange={change => { setDraft(old => ({ ...old, ...change })); setError(null); }} />
      </View>
      : messaging ? <Conversations rows={conversations} onRows={setConversations} groups={groups} onGroups={setGroups} revision={chatRevision} bottomSpace={paddingBottom}
        onOpen={next => setChat({ with: next })} onNew={ownClub ? undefined : () => setChat({})} onSessionChanged={onSessionChanged} />
      : campusLife ? <EventsPage user={user} talk={talk} endTalk={() => setTalk(undefined)} revision={revision} bottomSpace={paddingBottom} openClub={openClub} onProfile={visit} onError={handleError} />
      : overlay === 'menu' ? <AccountMenu user={user} notice={accountNotice} place={menuPlace.current} bottomSpace={paddingBottom} loggingOut={loggingOut}
        onOpen={openFromMenu} onLogout={onLogout} onError={handleError} />
      : overlay === 'notificationSettings' ? <NotificationSettings club={!!ownClub} bottomSpace={paddingBottom} onError={handleError} />
      : <ScrollView key={overlay ?? tab} style={styles.flex} contentContainerStyle={[styles.content, { paddingBottom }]} keyboardShouldPersistTaps="handled"
        >

        {overlay === 'backup' && <BackupEmailPanel user={user} onUpdated={onUserChanged} autoSend={backupAutoSend} />}
        {overlay === 'profileEdit' && <EditProfilePanel user={user} onError={handleError} onSaved={updated => {
          onUserChanged(updated); renewHome(); publishPost({ type: 'stale' }); setAccountNotice('Profilin güncellendi.'); goBack();
        }} />}
        {overlay === 'password' && <PasswordPanel onError={handleError} onSaved={updated => {
          onUserChanged(updated); menuPlace.current = newPlace(); setAccountNotice('Şifren güncellendi.'); goBack();
        }} />}
        {overlay === 'help' && <HelpPanel onFeedback={() => openFeedback('support', 'help')} />}
        {overlay === 'feedback' && <FeedbackPanel initialType={feedbackType} onError={handleError} />}
      </ScrollView>}
      </View>

      <UndoBar bottom={paddingBottom} />
      {showBar && <TabBar user={user} unread={unreadChats} tab={tab} onSelect={next => next === 'create' ? setCreating('menu') : selectTab(next)} safeBottom={insets.bottom} />}
    </KeyboardAvoidingView>
    </GroupSheet.Provider>
  );
}

function HeaderIcon({ icon, label, onPress, badge = 0, color = colors.ink }: { icon: IconName; label: string; onPress: () => void; badge?: number; color?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge} okunmamış` : label} onPress={onPress} hitSlop={6}
      style={({ pressed }) => [styles.headerIcon, pressed && styles.pressed]}>
      <Ionicons name={icon} size={26} color={color} />
      {badge > 0 && <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{badge > 99 ? '99+' : badge}</Text></View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  hidden: { opacity: 0 },
  pressed: { opacity: 0.6 },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, justifyContent: 'space-between', backgroundColor: colors.background },
  white: { backgroundColor: colors.surface },
  clear: { backgroundColor: 'transparent' },
  // Above a profile, which starts behind the header.
  top: { zIndex: 1 },
  headerIcon: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  notificationBadge: { position: 'absolute', top: 1, right: 0, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.surface },
  notificationBadgeText: { fontSize: 10, fontWeight: '700', color: colors.onPrimary },
  content: { gap: spacing.lg, paddingHorizontal: spacing.lg + 2, paddingTop: spacing.sm, paddingBottom: spacing.xxxl, width: '100%', maxWidth: 680, alignSelf: 'center' },
  centered: { textAlign: 'center' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', maxWidth: '100%', minHeight: 44 },
  accountName: { flexShrink: 1 },
  cancel: { flex: 1, minHeight: 44, justifyContent: 'center' },
  cancelText: { ...type.body, color: colors.ink },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.warningTint, borderColor: colors.warningTint },
  bannerIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
});

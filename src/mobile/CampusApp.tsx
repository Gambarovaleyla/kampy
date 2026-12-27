import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, Audience, ApiError, Conversation, errorMessage, FeedbackType, Person, User } from './api';
import { AccountMenu, EditProfilePanel, FeedbackPanel, HelpPanel, MenuPage, PasswordPanel } from './AccountPanels';
import { BackupEmailPanel } from './BackupEmailPanel';
import { CampusBoard, CreateMenu, CreateSheet, Section, sections, Shortcut } from './CampusBoard';
import { Composer, Draft, emptyDraft } from './Composer';
import { ConnectionBar, useReconnect } from './ConnectionBar';
import { save, saved } from './device';
import { Conversations, MessageSheet } from './Messages';
import { Explore } from './Explore';
import { SearchField } from './SearchField';
import { newPlace } from './place';
import { linkedPost, linkedProfile } from './links';
import { isClub } from './campusLife';
import { categoryReady } from './categories';
import { canPublish } from './profileTools';
import { People } from './ProfileLists';
import { ClubScreen, OpenPost, PostDetail, SocialScreen } from './SocialScreen';
import { publish as publishPost } from './timeline';
import { NotificationPanel } from './NotificationPanel';
import { NotificationSettings } from './NotificationSettings';
import { Target } from './notifications';
import { wantsPush } from './push';
import { askForPushOnce, subscribeToPush, syncPushRegistration, unregisterPushDevice } from './pushNotifications';
import {
  BackButton, Brand, Button, Card, IconName,
} from './components';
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
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [justPosted, setJustPosted] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const unreadRef = useRef(0);
  const [unreadChats, setUnreadChats] = useState(0);
  const [conversations, setConversations] = useState<Conversation[]>();
  const [chatRevision, setChatRevision] = useState(0);
  // Without a person the sheet starts with the list of people to write to.
  const [chat, setChat] = useState<{ person?: Person }>();
  const [notificationRevision, setNotificationRevision] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(Keyboard.isVisible());
  const previousTab = useRef<Tab>('home');
  const [club, setClub] = useState<{ id: string; name: string }>();
  // Raising `visit` opens the campus tab at the given section again.
  const [section, setSection] = useState<Section>('events');
  // The plus button of the campus page is for events. The one in the middle of the tab bar opens a menu for the rest.
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState<'menu' | Shortcut>();
  // A club publishes from its own page, so the plus button opens "Yönet" there.
  const ownClub = isClub(user) ? user.club : null;
  const [managing, setManaging] = useState(false);
  const showBar = !overlay && tab !== 'create' && !keyboardOpen;
  const paddingBottom = pageSpace(insets.bottom, showBar);
  const homeSpace = pageSpace(insets.bottom, true);

  const [detail, setDetail] = useState<{ id: string } & Parameters<OpenPost>[1]>();
  // The home feed stays mounted behind other screens; raising this starts it again from the top.
  const [homeRevision, setHomeRevision] = useState(0);
  // The own profile is loaded on the first visit and then kept the same way.
  const [profileOpened, setProfileOpened] = useState(false);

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
    const { body, location, place_id, audience, category, item_status, expires_in } = draft;
    const timer = setTimeout(() => save('draft', body || location || audience || category || expires_in ? { body, location, place_id, audience, category, item_status, expires_in } : undefined), 600);
    return () => clearTimeout(timer);
  }, [draft.body, draft.location, draft.place_id, draft.audience, draft.category, draft.item_status, draft.expires_in]);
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
      if (tab === 'activities' && section !== 'events') { setSection('events'); return true; }
      const previous = backTab(tab, previousTab.current);
      if (!previous) return false;
      selectTab(previous);
      return true;
    });
    return () => listener.remove();
  }, [tab, section, overlay, overlayParent, loggingOut, publishing]);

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
      if (target.to !== 'chat') {
        setChat(undefined);
        setClub(undefined);
        if (target.to === 'activities') { openBoard('events'); return; }
        if (target.to === 'club') { selectTab('activities'); setClub({ id: target.id, name: 'Kulüp' }); return; }
        if (target.to === 'feed') { selectTab('home'); setHomeRevision(value => value + 1); return; }
        if (target.to === 'profile' && !target.id) { selectTab('profile'); return; }
        // Going back from the post or the profile leads to the inbox.
        setOverlayParent(target.to === 'profile' ? 'notifications' : null);
        setOverlay(target.to === 'profile' ? 'member' : 'notifications');
        if (target.to === 'profile' && target.id) setMemberId(target.id);
        if (target.to === 'post') openPost(target.id, { focus: target.comment });
        return;
      }
      const sender = target.id;
      selectTab('messages');
      try {
        // The list has the name and photo of the sender, and leaves out anyone who can no longer be reached.
        const { conversations: rows } = await api.conversations();
        const row = rows.find(item => item.person.id === sender);
        if (active) setChat(row && { person: row.person });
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
    setPublishing(true);
    setError(null);
    try {
      // Without a choice the server applies the audience from the settings.
      await api.createPost(text, draft.photos, { location: draft.location.trim(), place_id: api.hasPlaces() ? draft.place_id : undefined, audience: draft.audience, ...label, expires_in });
      setDraft(emptyDraft);
      save('draft', undefined);
      setJustPosted(true);
      setHomeRevision(value => value + 1);
      publishPost({ type: 'new', only: 'profile' });
      setFollowing(false);
      setTab('home');
    } catch (err) { handleError(err); }
    finally { setPublishing(false); }
  }

  function selectTab(next: Tab) {
    if (loggingOut) return;
    if (ownClub) {
      setManaging(next === 'create');
      if (next === 'create') next = 'profile';
    }
    setOverlay(null);
    setOverlayParent(null);
    setError(null);
    setJustPosted(false);
    if (next === 'create' && tab !== 'create') previousTab.current = tab;
    if (next === 'profile') setProfileOpened(true);
    if (next === 'activities') setSection('events');
    setAdding(false);
    setTab(next);
  }

  function openBoard(start: Section) {
    selectTab('activities');
    setSection(start);
    setRevision(value => value + 1);
  }

  function restartHome() {
    // After blocking someone the copy on the device would still show their posts.
    save('feed', undefined);
    setHomeRevision(value => value + 1);
    setFollowing(false);
    selectTab('home');
  }

  function filterHome(value: boolean) {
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
    else if (target.to === 'activities') openBoard('events');
    else if (target.to === 'feed') restartHome();
    else if (target.to === 'club') setClub({ id: target.id, name: 'Kulüp' });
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

  return (
    // Newer Android versions draw behind the keyboard; the padding is zero where the window has already shrunk.
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' || composing ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }, (social || composing || messaging || campusLife || overlay === 'explore' || overlay === 'notifications') && styles.white]}>
        {overlay ? <>
          <BackButton onPress={goBack} />
          {overlay === 'explore' ? <SearchField value={find} onChange={setFind} /> : <Text style={[type.heading, styles.flex]}>{overlayTitles[overlay]}</Text>}
          {overlay === 'notifications' && <HeaderIcon icon="settings-outline" label="Bildirim ayarları"
            onPress={() => { setOverlayParent('notifications'); setOverlay('notificationSettings'); }} />}
        </> : tab === 'profile' ? <>
          <View style={styles.flex}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${ownClub?.name ?? user.display_name}, hesap değiştir`} hitSlop={8} disabled={loggingOut}
              onPress={onAccounts} style={({ pressed }) => [styles.account, pressed && styles.pressed]}>
              <Text numberOfLines={1} style={[type.heading, styles.accountName]}>{ownClub?.name ?? (user.username ? '@' + user.username : 'Profilim')}</Text>
              <Ionicons name="chevron-down" size={18} color={colors.ink} />
            </Pressable>
          </View>
          <HeaderIcon icon="menu-outline" label="Hesap menüsü" onPress={openMenu} />
        </> : tab === 'create' ? <>
          <Pressable accessibilityRole="button" accessibilityHint="Taslağın saklanır" hitSlop={8} disabled={publishing} style={styles.cancel}
            onPress={() => selectTab(previousTab.current)}>
            <Text style={styles.cancelText}>Vazgeç</Text>
          </Pressable>
          <Button label="Paylaş" style={styles.publish} onPress={() => void publish()} loading={publishing} disabled={choosing || !ready} />
        </> : campusLife && section !== 'events' ? <>
          <BackButton onPress={() => setSection('events')} />
          <Text numberOfLines={1} style={[type.heading, styles.flex]}>{sections[section]}</Text>
        </> : <>
          {campusLife && <HeaderIcon icon="add" label="Etkinlik oluştur" onPress={() => setAdding(true)} />}
          <View style={styles.flex}>{campusLife ? <Text style={[type.heading, styles.centered]} accessibilityRole="header">Kampüs</Text> : tab === 'home' ? <Brand size="small" /> : <Text style={type.title} numberOfLines={1}>Mesajlar</Text>}</View>
          {home && <HeaderIcon icon="search-outline" label="Keşfet" onPress={openExplore} />}
          {messaging && <HeaderIcon icon="create-outline" label="Yeni mesaj" onPress={() => setChat({})} />}
          <HeaderIcon icon="notifications-outline" label="Bildirimler" badge={unreadCount} onPress={() => { setOverlayParent(null); setOverlay('notifications'); }} />
        </>}
      </View>

      <ConnectionBar />
      {detail && <PostDetail open={openPost} key={detail.id + ':' + (detail.focus ?? '')} id={detail.id} initial={detail.post} write={detail.write} answer={detail.answer} focus={detail.focus} user={user}
        close={() => setDetail(undefined)} onProfile={id => { setDetail(undefined); visit(id); }}
        onSessionChanged={onSessionChanged} />}
      {club && <Modal visible animationType="slide" onRequestClose={() => setClub(undefined)}>
        <ClubScreen key={club.id} id={club.id} name={club.name} user={user} onSessionChanged={onSessionChanged} visit={id => { setClub(undefined); visit(id); }}
          close={() => { setClub(undefined); setRevision(value => value + 1); }} />
      </Modal>}
      {creating === 'menu' && <CreateMenu close={() => setCreating(undefined)} onPost={() => { setCreating(undefined); selectTab('create'); }}
        onSection={next => {
          setCreating(undefined);
          // iOS may not open the form while the menu is still closing.
          setTimeout(() => setCreating(next), 400);
        }} />}
      {creating && creating !== 'menu' && <CreateSheet section={creating} close={() => setCreating(undefined)} onError={handleError}
        done={() => { setCreating(undefined); openBoard(creating); }} />}
      {chat && <MessageSheet user={user} start={chat.person} close={closeChat} onUnread={setUnreadChats} onSessionChanged={onSessionChanged}
        onProfile={id => { closeChat(); visit(id); }}
        onBlocked={() => { closeChat(); publishPost({ type: 'stale' }); setHomeRevision(value => value + 1); if (overlay === 'member') goBack(); }} />}
      <View style={styles.flex}>
      <View style={[StyleSheet.absoluteFill, !home && styles.hidden]} pointerEvents={home ? 'auto' : 'none'}
        accessibilityElementsHidden={!home} importantForAccessibility={home ? 'auto' : 'no-hide-descendants'}>
        <SocialScreen visible={home} bottomSpace={homeSpace} onPost={openPost} key={homeRevision + ':' + following} user={user} following={following}
        onBlocked={restartHome} notice={justPosted ? 'Gönderin paylaşıldı' : null}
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
        onFilter={filterHome} onExplore={openExplore} onSection={ownClub ? undefined : openBoard} onProfile={visit} onEdit={editProfile}
        onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      </View>
      {exploring && <View style={[StyleSheet.absoluteFill, styles.white, overlay !== 'explore' && styles.hidden]} pointerEvents={overlay === 'explore' ? 'auto' : 'none'}
        accessibilityElementsHidden={overlay !== 'explore'} importantForAccessibility={overlay === 'explore' ? 'auto' : 'no-hide-descendants'}>
        <Explore visible={overlay === 'explore'} query={find} onQuery={setFind} user={user} bottomSpace={paddingBottom} onPost={openPost} onProfile={visit}
          onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      </View>}
      {inbox && <View style={[StyleSheet.absoluteFill, styles.white, overlay !== 'notifications' && styles.hidden]} pointerEvents={overlay === 'notifications' ? 'auto' : 'none'}
        accessibilityElementsHidden={overlay !== 'notifications'} importantForAccessibility={overlay === 'notifications' ? 'auto' : 'no-hide-descendants'}>
        <NotificationPanel revision={notificationRevision} bottomSpace={paddingBottom} onCount={updateUnreadCount} onError={handleError} onOpen={openNotification} />
      </View>}
      {profileOpened && <View style={[StyleSheet.absoluteFill, !profile && styles.hidden]} pointerEvents={profile ? 'auto' : 'none'}
        accessibilityElementsHidden={!profile} importantForAccessibility={profile ? 'auto' : 'no-hide-descendants'}>
        {ownClub ? <ClubScreen embedded visible={profile} bottomSpace={homeSpace} id={ownClub.id} name={ownClub.name} user={user} visit={visit}
          managing={managing} onManaging={setManaging} onSessionChanged={onSessionChanged} />
        : <SocialScreen visible={profile} bottomSpace={homeSpace} onPost={openPost} user={user} author={user.id} following={false}
          onBlocked={restartHome} notice={accountNotice} backupPrompt={null} onFilter={filterHome} onProfile={visit} onEdit={editProfile}
          onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />}
      </View>}
      {home || profile || overlay === 'explore' || overlay === 'notifications' ? null : overlay === 'blocked' ? <People author={user.id} bottomSpace={paddingBottom} list="blocked" onProfile={visit} /> :
      social ? <SocialScreen bottomSpace={paddingBottom} onPost={openPost} key={collection ?? memberId} user={user} author={collection ? undefined : memberId} following={false}
        onMessage={person => setChat({ person })} collection={collection} onBlocked={() => { publishPost({ type: 'stale' }); restartHome(); }} notice={null} backupPrompt={null}
        onFilter={filterHome} onProfile={visit} onEdit={editProfile}
        onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      : composing ? <View style={[styles.flex, styles.white]}>
        <Composer user={user} draft={draft} usual={usualAudience} error={error} disabled={publishing} busy={choosing} setBusy={setChoosing}
          bottomSpace={keyboardOpen ? 0 : insets.bottom} onChange={change => { setDraft(old => ({ ...old, ...change })); setError(null); }} />
      </View>
      : messaging ? <Conversations rows={conversations} onRows={setConversations} revision={chatRevision} bottomSpace={paddingBottom}
        onOpen={person => setChat({ person })} onNew={() => setChat({})} onSessionChanged={onSessionChanged} />
      : campusLife ? <CampusBoard section={section} onSection={setSection} adding={adding} closeAdding={() => setAdding(false)} university={user.university_name}
        refreshing={refreshing} onRefresh={() => { setRefreshing(true); setRevision(value => value + 1); }} bottomSpace={paddingBottom}
        openClub={setClub} me={user.id} revision={revision} finish={setRefreshing} onError={handleError} message={person => setChat({ person })} />
      : overlay === 'menu' ? <AccountMenu user={user} notice={accountNotice} place={menuPlace.current} bottomSpace={paddingBottom} loggingOut={loggingOut}
        onOpen={openFromMenu} onLogout={onLogout} onError={handleError} />
      : overlay === 'notificationSettings' ? <NotificationSettings club={!!ownClub} bottomSpace={paddingBottom} onError={handleError} />
      : <ScrollView key={overlay ?? tab} style={styles.flex} contentContainerStyle={[styles.content, { paddingBottom }]} keyboardShouldPersistTaps="handled"
        >

        {overlay === 'backup' && <BackupEmailPanel user={user} onUpdated={onUserChanged} autoSend={backupAutoSend} />}
        {overlay === 'profileEdit' && <EditProfilePanel user={user} onError={handleError} onSaved={updated => {
          onUserChanged(updated); setHomeRevision(value => value + 1); publishPost({ type: 'stale' }); setAccountNotice('Profilin güncellendi.'); goBack();
        }} />}
        {overlay === 'password' && <PasswordPanel onError={handleError} onSaved={updated => {
          onUserChanged(updated); menuPlace.current = newPlace(); setAccountNotice('Şifren güncellendi.'); goBack();
        }} />}
        {overlay === 'help' && <HelpPanel onFeedback={() => openFeedback('support', 'help')} />}
        {overlay === 'feedback' && <FeedbackPanel initialType={feedbackType} onError={handleError} />}
      </ScrollView>}
      </View>

      {showBar && <TabBar user={user} unread={unreadChats} tab={tab} onSelect={next => next === 'create' && !ownClub ? setCreating('menu') : selectTab(next)} safeBottom={insets.bottom} />}
    </KeyboardAvoidingView>
  );
}

function HeaderIcon({ icon, label, onPress, badge = 0 }: { icon: IconName; label: string; onPress: () => void; badge?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge} okunmamış` : label} onPress={onPress} hitSlop={6}
      style={({ pressed }) => [styles.headerIcon, pressed && styles.pressed]}>
      <Ionicons name={icon} size={icon === 'add' ? 31 : 26} color={colors.ink} />
      {badge > 0 && <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{badge > 99 ? '99+' : badge}</Text></View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  hidden: { opacity: 0 },
  pressed: { opacity: 0.6 },
  header: { paddingHorizontal: spacing.lg + 2, paddingBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.md, justifyContent: 'space-between', backgroundColor: colors.background },
  white: { backgroundColor: colors.surface },
  headerIcon: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  notificationBadge: { position: 'absolute', top: 1, right: 0, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.surface },
  notificationBadgeText: { fontSize: 10, fontWeight: '700', color: colors.onPrimary },
  content: { gap: spacing.lg, paddingHorizontal: spacing.lg + 2, paddingTop: spacing.sm, paddingBottom: spacing.xxxl, width: '100%', maxWidth: 680, alignSelf: 'center' },
  centered: { textAlign: 'center' },
  account: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', maxWidth: '100%', minHeight: 44 },
  accountName: { flexShrink: 1 },
  publish: { paddingHorizontal: 18, minHeight: 40, borderRadius: 20 },
  cancel: { minHeight: 44, justifyContent: 'center' },
  cancelText: { ...type.body, color: colors.ink },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.warningTint, borderColor: colors.warningTint },
  bannerIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
});

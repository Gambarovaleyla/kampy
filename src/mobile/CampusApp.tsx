import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Activity, api, Audience, ApiError, Conversation, errorMessage, FeedbackType, Person, User } from './api';
import { AccountMenu, EditProfilePanel, FeedbackPanel, HelpPanel, MenuPage, PasswordPanel } from './AccountPanels';
import { BackupEmailPanel } from './BackupEmailPanel';
import { Composer, Draft, emptyDraft } from './Composer';
import { Conversations, MessageSheet } from './Messages';
import { Explore, SearchField } from './Explore';
import { newPlace } from './place';
import { canPublish, linkedPost, linkedProfile } from './profileTools';
import { People } from './ProfileLists';
import { OpenPost, PostDetail, SocialScreen } from './SocialScreen';
import { publish as publishPost } from './timeline';
import { NotificationPanel } from './NotificationPanel';
import { wantsPush } from './push';
import { askForPushOnce, subscribeToPush, syncPushRegistration, unregisterPushDevice } from './pushNotifications';
import {
  BackButton, Brand, Button, Card, Chip, EmptyState, ErrorMessage, IconName, SectionLabel,
} from './components';
import { TabBar } from './TabBar';
import { backTab, pageSpace, Tab } from './navigation';
import { colors, radius, spacing, type } from './theme';

type Overlay = 'explore' | 'archive' | 'saved' | 'liked' | 'blocked' | 'menu' | 'member' | 'notifications' | 'backup' | 'profileEdit' | 'password' | 'help' | 'feedback' | null;
const overlayTitles: Record<Exclude<Overlay, null>, string> = {
  explore: 'Keşfet', archive: 'Gönderi arşivi', saved: 'Kaydedilenler', liked: 'Beğenilenler', blocked: 'Engellenen hesaplar',
  member: 'Profil', menu: 'Menü', notifications: 'Bildirimler', backup: 'Yedek e-posta', profileEdit: 'Profili düzenle',
  password: 'Şifre değiştir', help: 'Yardım', feedback: 'Geri bildirim',
};

type Props = { user: User; onLogout: () => void; onSessionChanged: () => void; onUserChanged: (user: User) => void; loggingOut: boolean };

export function CampusApp({ user, onLogout, onSessionChanged, onUserChanged, loggingOut }: Props) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('home');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [backupAutoSend, setBackupAutoSend] = useState(false);
  const [overlayParent, setOverlayParent] = useState<Overlay>(null);
  const [feedbackType, setFeedbackType] = useState<FeedbackType>('suggestion');
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [memberId, setMemberId] = useState('');
  const [following, setFollowing] = useState(false);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [search, setSearch] = useState('');
  const [find, setFind] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [usualAudience, setUsualAudience] = useState<Audience>();
  const menuPlace = useRef(newPlace());
  const [loading, setLoading] = useState(false);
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
      setOverlayParent(overlay === 'member' ? overlayParent : overlay === 'explore' || overlay === 'archive' || overlay === 'saved' || overlay === 'liked' ? overlay : null);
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
    async function openedPush(sender?: string) {
      if (!active) return;
      received();
      setDetail(undefined);
      if (!sender) { setChat(undefined); setOverlayParent(null); setOverlay('notifications'); return; }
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
    void subscribeToPush(received, sender => void openedPush(sender))
      .then(dispose => { if (active) unsubscribe = dispose; else dispose(); }).catch(() => {});
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refreshCount(); }, 30000);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') { received(); void syncDevice(); }
    });
    return () => { active = false; clearInterval(interval); listener.remove(); unsubscribe?.(); };
  }, [user.id]);

  useEffect(() => { if (tab === 'messages') void askForPushOnce(); }, [tab]);

  function handleError(err: unknown) {
    if (err instanceof ApiError && (err.status === 401 || err.code === 'student_verification_required' || err.code === 'email_verification_required')) onSessionChanged();
    setError(errorMessage(err, 'Bir sorun oluştu.'));
  }

  useEffect(() => {
    if (overlay || tab !== 'activities') return;
    let cancelled = false;
    if (!refreshing) setLoading(true);
    setError(null);
    const load = api.activities().then(result => { if (!cancelled) setActivities(result); });
    load.catch(err => { if (!cancelled) handleError(err); })
      .finally(() => { if (!cancelled) { setLoading(false); setRefreshing(false); } });
    return () => { cancelled = true; };
  }, [tab, revision, overlay]);

  useEffect(() => {
    if (tab !== 'create' || overlay) return;
    let active = true;
    api.preferences().then(prefs => {
      if (active) setUsualAudience(prefs.comment_audience);
    }).catch(() => { /* The server still applies the saved audience when no choice was made. */ });
    return () => { active = false; };
  }, [tab, overlay, user.id]);

  async function publish() {
    const text = draft.body.trim();
    if (!canPublish(text, draft.photos.length) || choosing || publishing) return;
    if (draft.photos.length && user.avatar_key === undefined) {
      setError('Sunucu henüz fotoğraflı gönderileri desteklemiyor.');
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      // Without a choice the server applies the audience from the settings.
      await api.createPost(text, draft.photos, { location: draft.location.trim(), audience: draft.audience });
      setDraft(emptyDraft);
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
    setOverlay(null);
    setOverlayParent(null);
    setError(null);
    setJustPosted(false);
    if (next === 'create' && tab !== 'create') previousTab.current = tab;
    if (next === 'profile') setProfileOpened(true);
    setTab(next);
  }

  function restartHome() {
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
    setOverlay(overlayParent ?? (['password', 'help', 'feedback', 'saved', 'liked', 'archive', 'blocked'].includes(overlay ?? '') ? 'menu' : null));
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

  const query = search.toLocaleLowerCase('tr-TR').trim();
  const visibleActivities = query
    ? activities.filter(a => `${a.title} ${a.category} ${a.location ?? ''} ${a.description}`.toLocaleLowerCase('tr-TR').includes(query))
    : activities;
  const collection = overlay === 'archive' || overlay === 'saved' || overlay === 'liked' ? overlay : undefined;
  const home = !overlay && tab === 'home';
  const profile = !overlay && tab === 'profile';
  const composing = !overlay && tab === 'create';
  const messaging = !overlay && tab === 'messages';
  // Kept behind a profile that was opened from the results.
  const exploring = overlay === 'explore' || overlayParent === 'explore';
  const social = home || profile || !!collection || overlay === 'member';

  return (
    // Newer Android versions draw behind the keyboard; the padding is zero where the window has already shrunk.
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' || composing ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }, (social || composing || messaging || overlay === 'explore') && styles.white]}>
        {overlay ? <>
          <BackButton onPress={goBack} />
          {overlay === 'explore' ? <SearchField value={find} onChange={setFind} /> : <Text style={[type.heading, styles.flex]}>{overlayTitles[overlay]}</Text>}
        </> : tab === 'profile' ? <>
          <Text numberOfLines={1} style={[type.heading, styles.flex]}>{user.username ? '@' + user.username : 'Profilim'}</Text>
          <HeaderIcon icon="menu-outline" label="Hesap menüsü" onPress={openMenu} />
        </> : tab === 'create' ? <>
          <Pressable accessibilityRole="button" accessibilityHint="Taslağın saklanır" hitSlop={8} disabled={publishing} style={styles.cancel}
            onPress={() => selectTab(previousTab.current)}>
            <Text style={styles.cancelText}>Vazgeç</Text>
          </Pressable>
          <Button label="Paylaş" style={styles.publish} onPress={() => void publish()} loading={publishing} disabled={choosing || !canPublish(draft.body, draft.photos.length)} />
        </> : <>
          <View style={styles.flex}>{tab === 'home' ? <Brand size="small" /> : <Text style={type.title} numberOfLines={1}>{messaging ? 'Mesajlar' : 'Etkinlikler'}</Text>}</View>
          {home && <HeaderIcon icon="search-outline" label="Keşfet" onPress={openExplore} />}
          {messaging && <HeaderIcon icon="create-outline" label="Yeni mesaj" onPress={() => setChat({})} />}
          <HeaderIcon icon="notifications-outline" label="Bildirimler" badge={unreadCount} onPress={() => { setOverlayParent(null); setOverlay('notifications'); }} />
        </>}
      </View>

      {detail && <PostDetail open={openPost} key={detail.id} id={detail.id} initial={detail.post} write={detail.write} answer={detail.answer} user={user}
        close={() => setDetail(undefined)} onProfile={id => { setDetail(undefined); visit(id); }}
        onSessionChanged={onSessionChanged} />}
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
        onFilter={filterHome} onExplore={openExplore} onProfile={visit} onEdit={editProfile}
        onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      </View>
      {exploring && <View style={[StyleSheet.absoluteFill, styles.white, overlay !== 'explore' && styles.hidden]} pointerEvents={overlay === 'explore' ? 'auto' : 'none'}
        accessibilityElementsHidden={overlay !== 'explore'} importantForAccessibility={overlay === 'explore' ? 'auto' : 'no-hide-descendants'}>
        <Explore visible={overlay === 'explore'} query={find} onQuery={setFind} user={user} bottomSpace={paddingBottom} onPost={openPost} onProfile={visit}
          onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      </View>}
      {profileOpened && <View style={[StyleSheet.absoluteFill, !profile && styles.hidden]} pointerEvents={profile ? 'auto' : 'none'}
        accessibilityElementsHidden={!profile} importantForAccessibility={profile ? 'auto' : 'no-hide-descendants'}>
        <SocialScreen visible={profile} bottomSpace={homeSpace} onPost={openPost} user={user} author={user.id} following={false}
          onBlocked={restartHome} notice={accountNotice} backupPrompt={null} onFilter={filterHome} onProfile={visit} onEdit={editProfile}
          onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      </View>}
      {home || profile || overlay === 'explore' ? null : overlay === 'blocked' ? <People author={user.id} bottomSpace={paddingBottom} list="blocked" onProfile={visit} /> :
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
      : overlay === 'menu' ? <AccountMenu user={user} notice={accountNotice} place={menuPlace.current} bottomSpace={paddingBottom} loggingOut={loggingOut}
        onOpen={openFromMenu} onLogout={onLogout} onError={handleError} />
      : <ScrollView key={overlay ?? tab} style={styles.flex} contentContainerStyle={[styles.content, { paddingBottom }]} keyboardShouldPersistTaps="handled"
        refreshControl={!overlay && tab === 'activities' ? <RefreshControl refreshing={refreshing} tintColor={colors.primary}
          onRefresh={() => { setRefreshing(true); setRevision(v => v + 1); }} /> : undefined}>

        {overlay === 'backup' && <BackupEmailPanel user={user} onUpdated={onUserChanged} autoSend={backupAutoSend} />}
        {overlay === 'profileEdit' && <EditProfilePanel user={user} onError={handleError} onSaved={updated => {
          onUserChanged(updated); setHomeRevision(value => value + 1); publishPost({ type: 'stale' }); setAccountNotice('Profilin güncellendi.'); goBack();
        }} />}
        {overlay === 'password' && <PasswordPanel onError={handleError} onSaved={updated => {
          onUserChanged(updated); menuPlace.current = newPlace(); setAccountNotice('Şifren güncellendi.'); goBack();
        }} />}
        {overlay === 'help' && <HelpPanel onFeedback={() => openFeedback('support', 'help')} />}
        {overlay === 'feedback' && <FeedbackPanel initialType={feedbackType} onError={handleError} />}
        {overlay === 'notifications' && <NotificationPanel onPost={id => openPost(id)} revision={notificationRevision} onCount={updateUnreadCount} onError={handleError}
          onOpenFeed={restartHome} />}
        {!overlay && tab === 'activities' && <>
          <View style={styles.campus}>
            <Ionicons name="school-outline" size={18} color={colors.blue} />
            <Text style={[type.bodyMuted, styles.flex]}>{user.university_name}</Text>
          </View>
          <View style={styles.search}>
            <Ionicons name="search" color={colors.subtle} size={19} />
            <TextInput accessibilityLabel="Etkinliklerde ara" placeholder="Etkinlik, kategori veya yer ara" placeholderTextColor={colors.subtle}
              value={search} onChangeText={setSearch} style={styles.searchInput} returnKeyType="search" selectionColor={colors.primary} />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={10} accessibilityLabel="Aramayı temizle"><Ionicons name="close-circle" size={18} color={colors.subtle} /></Pressable> : null}
          </View>
          <SectionLabel>{query ? 'Arama sonuçları' : 'Yaklaşan etkinlikler'}</SectionLabel>
          <ErrorMessage message={error} />
          {loading && <Loader />}
          {!loading && !error && visibleActivities.length === 0 && <EmptyState icon="calendar-clear-outline"
            title={query ? 'Sonuç bulunamadı' : 'Yaklaşan etkinlik yok'}
            description={query ? 'Farklı bir kelimeyle aramayı dene.' : 'Yeni etkinlikler eklendiğinde burada görünecek.'} />}
          {visibleActivities.map(activity => <ActivityCard key={activity.id} activity={activity} />)}
        </>}

      </ScrollView>}
      </View>

      {showBar && <TabBar user={user} unread={unreadChats} tab={tab} onSelect={selectTab} safeBottom={insets.bottom} />}
    </KeyboardAvoidingView>
  );
}

function HeaderIcon({ icon, label, onPress, badge = 0 }: { icon: IconName; label: string; onPress: () => void; badge?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge} okunmamış` : label} onPress={onPress} hitSlop={6}
      style={({ pressed }) => [styles.headerIcon, pressed && styles.pressed]}>
      <Ionicons name={icon} size={22} color={colors.navy} />
      {badge > 0 && <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{badge > 99 ? '99+' : badge}</Text></View>}
    </Pressable>
  );
}

function Loader() {
  return <View style={styles.loader}><ActivityIndicator color={colors.primary} /></View>;
}

function ActivityCard({ activity }: { activity: Activity }) {
  const start = new Date(activity.starts_at);
  const full = activity.capacity !== null && activity.participant_count >= activity.capacity;
  return (
    <Card>
      <View style={styles.activityTop}>
        <View style={styles.dateBadge}>
          <Text style={styles.dateDay}>{start.getDate()}</Text>
          <Text style={styles.dateMonth}>{start.toLocaleDateString('tr-TR', { month: 'short' }).toLocaleUpperCase('tr-TR')}</Text>
        </View>
        <View style={[styles.flex, styles.activityHead]}>
          <Text style={type.overline}>{activity.category}</Text>
          <Text style={type.heading}>{activity.title}</Text>
        </View>
      </View>
      {activity.description ? <Text style={type.bodyMuted} numberOfLines={3}>{activity.description}</Text> : null}
      <View style={styles.meta}>
        <MetaItem icon="time-outline" text={start.toLocaleString('tr-TR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} />
        {activity.location ? <MetaItem icon="location-outline" text={activity.location} /> : null}
        <MetaItem icon="people-outline" text={`${activity.participant_count}${activity.capacity === null ? '' : ` / ${activity.capacity}`} katılımcı`} />
      </View>
      {full && <Chip icon="alert-circle" tone="warning" label="Kontenjan dolu" />}
    </Card>
  );
}

function MetaItem({ icon, text }: { icon: IconName; text: string }) {
  return <View style={styles.metaItem}><Ionicons name={icon} size={15} color={colors.primary} /><Text style={type.small} numberOfLines={1}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  hidden: { opacity: 0 },
  pressed: { opacity: 0.6 },
  header: { paddingHorizontal: spacing.lg + 2, paddingBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.md, justifyContent: 'space-between', backgroundColor: colors.background },
  white: { backgroundColor: colors.surface },
  headerIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  notificationBadge: { position: 'absolute', top: -3, right: -3, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.surface },
  notificationBadgeText: { fontSize: 10, fontWeight: '700', color: colors.onPrimary },
  content: { gap: spacing.lg, paddingHorizontal: spacing.lg + 2, paddingTop: spacing.sm, paddingBottom: spacing.xxxl, width: '100%', maxWidth: 680, alignSelf: 'center' },
  campus: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  publish: { paddingHorizontal: 18, minHeight: 40, borderRadius: 20 },
  cancel: { minHeight: 44, justifyContent: 'center' },
  cancelText: { ...type.body, color: colors.ink },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.warningTint, borderColor: colors.warningTint },
  bannerIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  loader: { paddingVertical: spacing.xxl },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, minHeight: 52 },
  searchInput: { flex: 1, paddingVertical: spacing.md, color: colors.text, fontSize: 15 },
  activityTop: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  activityHead: { gap: 3 },
  dateBadge: { width: 58, height: 65, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  dateDay: { fontSize: 23, fontWeight: '800', color: colors.onPrimary, lineHeight: 24 },
  dateMonth: { fontSize: 11, fontWeight: '700', color: colors.onPrimary, letterSpacing: 0.8 },
  meta: { gap: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
});

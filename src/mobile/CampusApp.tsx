import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Activity, api, ApiError, errorMessage, FeedbackType, User } from './api';
import { EditProfilePanel, FeedbackPanel, HelpPanel, PasswordPanel, SettingsPanel } from './AccountPanels';
import { BackupEmailPanel } from './BackupEmailPanel';
import { Photo, PhotoPicker } from './Photos';
import { linkedProfile } from './profileTools';
import { People } from './ProfileLists';
import { SocialScreen } from './SocialScreen';
import { NotificationPanel } from './NotificationPanel';
import { subscribeToPush, syncPushRegistration, unregisterPushDevice } from './pushNotifications';
import {
  BackButton, Brand, Button, Card, Chip, EmptyState, ErrorMessage, IconName, ListRow, SectionLabel,
} from './components';
import { FloatingTabs } from './FloatingTabs';
import { backTab, dockLayout, Tab } from './navigation';
import { colors, radius, spacing, type } from './theme';

type Overlay = 'saved' | 'liked' | 'blocked' | 'menu' | 'member' | 'notifications' | 'backup' | 'profileEdit' | 'settings' | 'password' | 'help' | 'feedback' | 'logout' | null;
const overlayTitles: Record<Exclude<Overlay, null>, string> = {
  saved: 'Kaydedilenler', liked: 'Beğenilenler', blocked: 'Engellenen hesaplar',
  member: 'Profil', menu: 'Menü', notifications: 'Bildirimler', backup: 'Yedek e-posta', profileEdit: 'Profili düzenle',
  settings: 'Ayarlar', password: 'Şifre değiştir', help: 'Yardım', feedback: 'Geri bildirim', logout: 'Çıkış yap',
};
const MAX_POST = 2000;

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
  const [photo, setPhoto] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [justPosted, setJustPosted] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const unreadRef = useRef(0);
  const [notificationRevision, setNotificationRevision] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(Keyboard.isVisible());
  const previousTab = useRef<Tab>('home');
  const showDock = !overlay && tab !== 'create' && !keyboardOpen;
  const { bottom, paddingBottom } = dockLayout(insets.bottom, showDock);

  function visit(id: string) {
    if (id === user.id) selectTab('profile');
    else {
      setMemberId(id);
      setOverlayParent(overlay === 'saved' || overlay === 'liked' ? overlay : null);
      setOverlay('member');
    }
  }

  useEffect(() => {
    let active = true;
    function open(url: string | null | undefined) {
      const id = linkedProfile(url);
      if (active && id) visit(id);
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
        const count = await api.notificationCount();
        if (active && count !== unreadRef.current) {
          updateUnreadCount(count);
          setNotificationRevision(value => value + 1);
        }
      }
      catch (err) { if (active && err instanceof ApiError && err.status === 401) onSessionChanged(); }
    }
    async function syncDevice() {
      try {
        const preferences = await api.preferences();
        if (!active) return;
        if (preferences.campus_notifications) await syncPushRegistration();
        else await unregisterPushDevice();
      } catch { /* The inbox works independently of remote push permissions. */ }
    }
    function received() {
      if (!active) return;
      void refreshCount();
      setNotificationRevision(value => value + 1);
    }
    void refreshCount();
    void syncDevice();
    void subscribeToPush(received, () => { if (active) { setOverlayParent(null); setOverlay('notifications'); received(); } })
      .then(dispose => { if (active) unsubscribe = dispose; else dispose(); }).catch(() => {});
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refreshCount(); }, 30000);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') { received(); void syncDevice(); }
    });
    return () => { active = false; clearInterval(interval); listener.remove(); unsubscribe?.(); };
  }, [user.id]);

  function handleError(err: unknown) {
    if (err instanceof ApiError && (err.status === 401 || err.code === 'student_verification_required' || err.code === 'email_verification_required')) onSessionChanged();
    setError(errorMessage(err, 'Bir sorun oluştu.'));
  }

  const listTab = tab === 'explore' || tab === 'activities';
  useEffect(() => {
    if (overlay || !listTab) return;
    let cancelled = false;
    if (!refreshing) setLoading(true);
    setError(null);
    const load = api.activities().then(result => { if (!cancelled) setActivities(result); });
    load.catch(err => { if (!cancelled) handleError(err); })
      .finally(() => { if (!cancelled) { setLoading(false); setRefreshing(false); } });
    return () => { cancelled = true; };
  }, [tab, revision, overlay]);

  async function publish() {
    const text = body.trim();
    if (!text || publishing) return;
    if (photo && user.avatar_key === undefined) {
      setError('Sunucu henüz fotoğraflı gönderileri desteklemiyor.');
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      await api.createPost(text, photo ?? undefined);
      setPhoto(null);
      setBody('');
      setJustPosted(true);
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
    setTab(next);
  }

  function openBackup(autoSend: boolean, parent: Overlay = null) {
    setBackupAutoSend(autoSend);
    setOverlayParent(parent);
    setOverlay('backup');
  }

  function goBack() {
    if (loggingOut) return;
    setOverlay(overlayParent ?? (['settings', 'help', 'feedback', 'logout', 'saved', 'liked', 'blocked'].includes(overlay ?? '') ? 'menu' : null));
    setOverlayParent(null);
    setError(null);
  }

  function openFeedback(category: FeedbackType = 'suggestion', parent: Overlay = null) {
    setFeedbackType(category);
    setOverlayParent(parent);
    setOverlay('feedback');
  }

  function confirmLogout(parent: Overlay = null) {
    setOverlayParent(parent);
    setOverlay('logout');
  }

  const query = search.toLocaleLowerCase('tr-TR').trim();
  const visibleActivities = tab === 'explore' && query
    ? activities.filter(a => `${a.title} ${a.category} ${a.location ?? ''} ${a.description}`.toLocaleLowerCase('tr-TR').includes(query))
    : activities;
  const collection = overlay === 'saved' || overlay === 'liked' ? overlay : undefined;
  const author = overlay === 'member' ? memberId : !overlay && tab === 'profile' ? user.id : undefined;
  const social = !!collection || overlay === 'member' || (!overlay && (tab === 'home' || tab === 'profile'));

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }, (social || tab === 'create') && styles.white]}>
        {overlay ? <>
          <BackButton onPress={goBack} />
          <Text style={[type.heading, styles.flex]}>{overlayTitles[overlay]}</Text>
        </> : tab === 'profile' ? <>
          <Text numberOfLines={1} style={[type.heading, styles.flex]}>{user.username ? '@' + user.username : 'Profilim'}</Text>
          <HeaderIcon icon="menu-outline" label="Hesap menüsü" onPress={() => setOverlay('menu')} />
        </> : tab === 'create' ? <>
          <HeaderIcon icon="close" label="Gönderiyi kapat" onPress={() => { if (!publishing) selectTab(previousTab.current); }} />
          <Text style={[type.heading, styles.flex]} numberOfLines={1}>Yeni gönderi</Text>
          <Button label="Paylaş" style={styles.publish} onPress={() => void publish()} loading={publishing} disabled={!body.trim()} />
        </> : <>
          {tab === 'home' ? <Brand size="small" /> :
            <Text style={type.title}>{tab === 'explore' ? 'Keşfet' : 'Etkinlikler'}</Text>}
          <HeaderIcon icon="notifications-outline" label="Bildirimler" badge={unreadCount} onPress={() => { setOverlayParent(null); setOverlay('notifications'); }} />
        </>}
      </View>

      {overlay === 'blocked' ? <People author={user.id} bottomSpace={paddingBottom} list="blocked" onProfile={visit} /> :
      social ? <SocialScreen bottomSpace={paddingBottom} key={collection ?? author ?? String(following)} user={user} author={author} following={!author && !collection && following}
        collection={collection} onBlocked={() => { selectTab('home'); setFollowing(false); }}
        notice={collection ? null : author === user.id ? accountNotice : !author && justPosted ? 'Gönderin paylaşıldı' : null}
        backupPrompt={!collection && !author && user.pending_backup_email ? (
          <Card onPress={() => openBackup(true)} style={styles.banner}>
            <View style={styles.bannerIcon}><Ionicons name="mail-unread-outline" size={20} color={colors.warning} /></View>
            <View style={styles.flex}>
              <Text style={styles.bannerTitle}>Yedek e-postanı doğrula</Text>
              <Text style={type.small} numberOfLines={2}>{user.pending_backup_email}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
          </Card>
        ) : null}
        onFilter={value => { setFollowing(value); setJustPosted(false); }}
        onProfile={visit}
        onEdit={() => { setAccountNotice(null); setOverlay('profileEdit'); }}
        onCreate={() => selectTab('create')} onSessionChanged={onSessionChanged} />
      : <ScrollView key={overlay ?? tab} style={[styles.flex, !overlay && tab === 'create' && styles.white]} contentContainerStyle={[styles.content, { paddingBottom }]} keyboardShouldPersistTaps="handled"
        refreshControl={!overlay && listTab ? <RefreshControl refreshing={refreshing} tintColor={colors.primary}
          onRefresh={() => { setRefreshing(true); setRevision(v => v + 1); }} /> : undefined}>

        {overlay === 'backup' && <BackupEmailPanel user={user} onUpdated={onUserChanged} autoSend={backupAutoSend} />}
        {overlay === 'profileEdit' && <EditProfilePanel user={user} onError={handleError} onSaved={updated => {
          onUserChanged(updated); setAccountNotice('Profilin güncellendi.'); goBack();
        }} />}
        {overlay === 'settings' && <SettingsPanel user={user} onError={handleError} onLogout={() => confirmLogout('settings')}
          onBackup={() => openBackup(false, 'settings')} onPassword={() => { setOverlayParent('settings'); setOverlay('password'); }} />}
        {overlay === 'password' && <PasswordPanel onError={handleError} onSaved={updated => {
          onUserChanged(updated); setAccountNotice('Şifren güncellendi.'); goBack();
        }} />}
        {overlay === 'help' && <HelpPanel onFeedback={() => openFeedback('support', 'help')} />}
        {overlay === 'feedback' && <FeedbackPanel initialType={feedbackType} onError={handleError} />}
        {accountNotice && overlay === 'settings' &&
          <Chip icon="checkmark-circle" tone="success" label={accountNotice} />}
        {overlay === 'notifications' && <NotificationPanel revision={notificationRevision} onCount={updateUnreadCount} onError={handleError}
          onOpenFeed={() => { setFollowing(false); selectTab('home'); }} />}
        {overlay === 'logout' && <Card>
          <Text style={type.heading}>Oturumunu kapatmak istiyor musun?</Text>
          <Text style={type.bodyMuted}>Yalnızca bu cihazdaki oturumun kapanacak.</Text>
          <Button label="Çıkış yap" variant="danger" icon="log-out-outline" loading={loggingOut} onPress={onLogout} />
          <Button label="Vazgeç" variant="secondary" disabled={loggingOut} onPress={goBack} />
        </Card>}

        {!overlay && (tab === 'explore' || tab === 'activities') && <>
          <View style={styles.campus}>
            <Ionicons name="school-outline" size={18} color={colors.blue} />
            <Text style={[type.bodyMuted, styles.flex]}>{user.university_name}</Text>
          </View>
          {tab === 'explore' && <View style={styles.search}>
            <Ionicons name="search" color={colors.subtle} size={19} />
            <TextInput accessibilityLabel="Etkinliklerde ara" placeholder="Etkinlik, kategori veya yer ara" placeholderTextColor={colors.subtle}
              value={search} onChangeText={setSearch} style={styles.searchInput} returnKeyType="search" selectionColor={colors.primary} />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={10} accessibilityLabel="Aramayı temizle"><Ionicons name="close-circle" size={18} color={colors.subtle} /></Pressable> : null}
          </View>}
          <SectionLabel>{tab === 'explore' && query ? 'Arama sonuçları' : 'Yaklaşan etkinlikler'}</SectionLabel>
          <ErrorMessage message={error} />
          {loading && <Loader />}
          {!loading && !error && visibleActivities.length === 0 && <EmptyState icon="calendar-clear-outline"
            title={tab === 'explore' && query ? 'Sonuç bulunamadı' : 'Yaklaşan etkinlik yok'}
            description={tab === 'explore' && query ? 'Farklı bir kelimeyle aramayı dene.' : 'Yeni etkinlikler eklendiğinde burada görünecek.'} />}
          {visibleActivities.map(activity => <ActivityCard key={activity.id} activity={activity} />)}
        </>}

        {!overlay && tab === 'create' && <>
          <View style={styles.composer}>
            <View style={styles.row}>
              <Photo imageKey={user.avatar_key} name={user.display_name} size={46} />
              <View style={styles.flex}>
                <Text style={styles.name}>{user.display_name}</Text>
                <Text style={type.small}>{user.university_short_name} öğrencileri görür</Text>
              </View>
            </View>
            <TextInput value={body} onChangeText={value => { setBody(value); setError(null); }} multiline maxLength={MAX_POST}
              placeholder="Kampüsünde neler oluyor?" placeholderTextColor={colors.subtle} style={styles.composerInput}
              editable={!publishing} accessibilityLabel="Gönderi metni" selectionColor={colors.primary} autoFocus />
            <PhotoPicker slot="post" value={photo} onChange={setPhoto} disabled={publishing} />
            <Text style={[styles.counter, body.length > MAX_POST - 100 && styles.counterWarn]}>{body.length}/{MAX_POST}</Text>
          </View>
          <ErrorMessage message={error} />
        </>}

        {overlay === 'menu' && <>
          <SectionLabel>İçerik ve gizlilik</SectionLabel>
          <Card style={styles.list}>
            <ListRow icon="bookmark-outline" title="Kaydedilenler" onPress={() => setOverlay('saved')} />
            <View style={styles.divider} />
            <ListRow icon="heart-outline" title="Beğenilenler" onPress={() => setOverlay('liked')} />
            <View style={styles.divider} />
            <ListRow icon="ban-outline" title="Engellenen hesaplar" onPress={() => setOverlay('blocked')} />
          </Card>
          <SectionLabel>Hesap</SectionLabel>
          <Card style={styles.list}>
            <ListRow icon="school-outline" title="Öğrenci e-postası" value={user.email} />
            <View style={styles.divider} />
            <ListRow icon="shield-half-outline" title="Yedek e-posta"
              value={user.backup_email ?? (user.pending_backup_email ? `Doğrulama bekliyor · ${user.pending_backup_email}` : 'Eklenmedi')}
              onPress={() => openBackup(false, 'menu')} />
          </Card>
          <SectionLabel>Uygulama</SectionLabel>
          <Card style={styles.list}>
            <ListRow icon="settings-outline" title="Ayarlar" onPress={() => { setAccountNotice(null); setOverlay('settings'); }} />
            <View style={styles.divider} />
            <ListRow icon="help-circle-outline" title="Yardım ve destek" onPress={() => setOverlay('help')} />
            <View style={styles.divider} />
            <ListRow icon="chatbox-ellipses-outline" title="Geri bildirim" onPress={() => openFeedback()} />
          </Card>
          <Card style={styles.list}>
            <ListRow icon="log-out-outline" title="Çıkış yap" tone="danger" onPress={() => confirmLogout()} />
          </Card>
        </>}
      </ScrollView>}

      {showDock && <FloatingTabs user={user} tab={tab} onSelect={selectTab} bottom={bottom} />}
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
  pressed: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  header: { paddingHorizontal: spacing.lg + 2, paddingBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.md, justifyContent: 'space-between', backgroundColor: colors.background },
  white: { backgroundColor: colors.surface },
  headerIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  notificationBadge: { position: 'absolute', top: -3, right: -3, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.surface },
  notificationBadgeText: { fontSize: 10, fontWeight: '700', color: colors.onPrimary },
  content: { gap: spacing.lg, paddingHorizontal: spacing.lg + 2, paddingTop: spacing.sm, paddingBottom: spacing.xxxl, width: '100%', maxWidth: 680, alignSelf: 'center' },
  campus: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  publish: { paddingHorizontal: 19, minHeight: 43, borderRadius: 22 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.warningTint, borderColor: colors.warningTint },
  bannerIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  loader: { paddingVertical: spacing.xxl },
  name: { fontSize: 15, fontWeight: '700', color: colors.navy },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: 17, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, minHeight: 52 },
  searchInput: { flex: 1, paddingVertical: spacing.md, color: colors.text, fontSize: 15 },
  composer: { gap: spacing.lg, paddingTop: 10 },
  composerInput: { minHeight: 180, fontSize: 19, lineHeight: 28, color: colors.text, textAlignVertical: 'top' },
  counter: { textAlign: 'right', color: colors.subtle, fontSize: 12 },
  counterWarn: { color: colors.warning, fontWeight: '700' },
  activityTop: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  activityHead: { gap: 3 },
  dateBadge: { width: 58, height: 65, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  dateDay: { fontSize: 23, fontWeight: '800', color: colors.onPrimary, lineHeight: 24 },
  dateMonth: { fontSize: 11, fontWeight: '700', color: colors.onPrimary, letterSpacing: 0.8 },
  meta: { gap: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: colors.hairline, marginLeft: 64 },
});

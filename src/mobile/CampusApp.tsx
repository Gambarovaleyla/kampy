import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Activity, api, ApiError, errorMessage, FeedbackType, Post, User } from './api';
import { EditProfilePanel, FeedbackPanel, HelpPanel, PasswordPanel, SettingsPanel } from './AccountPanels';
import { BackupEmailPanel } from './BackupEmailPanel';
import { NotificationPanel } from './NotificationPanel';
import { subscribeToPush, syncPushRegistration, unregisterPushDevice } from './pushNotifications';
import {
  Avatar, BackButton, Brand, Button, Card, Chip, EmptyState, ErrorMessage, IconName, ListRow, SectionLabel,
} from './components';
import { colors, radius, shadow, spacing, type } from './theme';

type Tab = 'home' | 'explore' | 'create' | 'activities' | 'profile';
type Overlay = 'messages' | 'notifications' | 'backup' | 'profileEdit' | 'settings' | 'password' | 'help' | 'feedback' | 'logout' | null;
const tabs: { id: Tab; label: string; icon: IconName; active: IconName }[] = [
  { id: 'home', label: 'Akış', icon: 'home-outline', active: 'home' },
  { id: 'explore', label: 'Keşfet', icon: 'compass-outline', active: 'compass' },
  { id: 'create', label: 'Paylaş', icon: 'add', active: 'add' },
  { id: 'activities', label: 'Etkinlik', icon: 'calendar-outline', active: 'calendar' },
  { id: 'profile', label: 'Profil', icon: 'person-outline', active: 'person' },
];
const overlayTitles: Record<Exclude<Overlay, null>, string> = {
  messages: 'Mesajlar', notifications: 'Bildirimler', backup: 'Yedek e-posta', profileEdit: 'Profili düzenle',
  settings: 'Ayarlar', password: 'Şifre değiştir', help: 'Yardım', feedback: 'Geri bildirim', logout: 'Çıkış yap',
};
const MAX_POST = 2000;

type Props = { user: User; onLogout: () => void; onSessionChanged: () => void; onUserChanged: (user: User) => void; loggingOut: boolean; loginSuccess: boolean };

export function CampusApp({ user, onLogout, onSessionChanged, onUserChanged, loggingOut, loginSuccess }: Props) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('home');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [backupAutoSend, setBackupAutoSend] = useState(false);
  const [overlayParent, setOverlayParent] = useState<Overlay>(null);
  const [feedbackType, setFeedbackType] = useState<FeedbackType>('suggestion');
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [search, setSearch] = useState('');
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
  const [showLoginSuccess, setShowLoginSuccess] = useState(loginSuccess);

  function updateUnreadCount(count: number) {
    unreadRef.current = count;
    setUnreadCount(count);
  }

  useEffect(() => {
    if (!showLoginSuccess) return;
    const timer = setTimeout(() => setShowLoginSuccess(false), 5000);
    return () => clearTimeout(timer);
  }, [showLoginSuccess]);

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

  const listTab = tab === 'home' || tab === 'explore' || tab === 'activities';
  useEffect(() => {
    if (overlay || !listTab) return;
    let cancelled = false;
    if (!refreshing) setLoading(true);
    setError(null);
    const load = tab === 'home'
      ? api.feed().then(result => { if (!cancelled) setPosts(result); })
      : api.activities().then(result => { if (!cancelled) setActivities(result); });
    load.catch(err => { if (!cancelled) handleError(err); })
      .finally(() => { if (!cancelled) { setLoading(false); setRefreshing(false); } });
    return () => { cancelled = true; };
  }, [tab, revision, overlay]);

  async function publish() {
    const text = body.trim();
    if (!text || publishing) return;
    setPublishing(true);
    setError(null);
    try {
      await api.createPost(text);
      setBody('');
      setJustPosted(true);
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
    setTab(next);
  }

  function openBackup(autoSend: boolean, parent: Overlay = null) {
    setBackupAutoSend(autoSend);
    setOverlayParent(parent);
    setOverlay('backup');
  }

  function goBack() {
    if (loggingOut) return;
    setOverlay(overlayParent);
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
  const firstName = user.display_name.trim().split(/\s+/)[0];
  const campusChip = <Chip icon="school" label={`${user.university_name} kampüsü`} />;

  return (
    <View style={styles.page}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        {overlay ? <>
          <BackButton onPress={goBack} />
          <Text style={[type.heading, styles.flex]}>{overlayTitles[overlay]}</Text>
        </> : <>
          <Brand size="small" />
          <View style={styles.headerActions}>
            <HeaderIcon icon="notifications-outline" label="Bildirimler" badge={unreadCount} onPress={() => { setOverlayParent(null); setOverlay('notifications'); }} />
            <HeaderIcon icon="chatbubble-ellipses-outline" label="Mesajlar" onPress={() => setOverlay('messages')} />
          </View>
        </>}
      </View>

      <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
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
        {accountNotice && (overlay === 'settings' || (!overlay && tab === 'profile')) &&
          <Chip icon="checkmark-circle" tone="success" label={accountNotice} />}
        {overlay === 'notifications' && <NotificationPanel revision={notificationRevision} onCount={updateUnreadCount} onError={handleError}
          onOpenFeed={() => { selectTab('home'); setRevision(v => v + 1); }} />}
        {overlay === 'messages' && <EmptyState icon="chatbubbles-outline" title="Mesajlar yakında"
          description="Kampüsündeki öğrencilerle birebir mesajlaşma çok yakında burada." />}
        {overlay === 'logout' && <Card>
          <Text style={type.heading}>Oturumunu kapatmak istiyor musun?</Text>
          <Text style={type.bodyMuted}>Bu cihazdan Kampy hesabından çıkış yapacaksın.</Text>
          <Button label="Çıkış yap" variant="danger" icon="log-out-outline" loading={loggingOut} onPress={onLogout} />
          <Button label="Vazgeç" variant="secondary" disabled={loggingOut} onPress={goBack} />
        </Card>}

        {!overlay && tab === 'home' && <>
          <View style={styles.greeting}>
            <Text style={type.title}>Merhaba, {firstName}</Text>
          </View>
          {campusChip}
          {showLoginSuccess && <Chip icon="checkmark-circle" tone="success" label="Giriş başarılı. Hoş geldin!" />}
          {user.pending_backup_email && <Card onPress={() => openBackup(true)} style={styles.banner}>
            <View style={styles.bannerIcon}><Ionicons name="mail-unread-outline" size={20} color={colors.warning} /></View>
            <View style={styles.flex}>
              <Text style={styles.bannerTitle}>Yedek e-postanı doğrula</Text>
              <Text style={type.small} numberOfLines={2}>{user.pending_backup_email} · Dokun, kodu hemen gönderelim.</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.subtle} />
          </Card>}
          <Card onPress={() => selectTab('create')} style={styles.composerPrompt}>
            <Avatar name={user.display_name} size={38} />
            <Text style={[type.bodyMuted, styles.flex]}>Kampüsünde neler oluyor?</Text>
            <Ionicons name="create-outline" size={20} color={colors.primary} />
          </Card>
          {justPosted && <Chip icon="checkmark-circle" tone="success" label="Gönderin paylaşıldı" />}
          <ErrorMessage message={error} />
          {loading && <Loader />}
          {!loading && !error && posts.length === 0 && <EmptyState icon="sparkles-outline" title="İlk paylaşım senden olsun"
            description="Bir duyuru, soru ya da kampüsten bir an paylaş.">
            <Button label="Gönderi oluştur" icon="add" onPress={() => selectTab('create')} />
          </EmptyState>}
          {posts.map(post => <PostCard key={post.id} post={post} />)}
        </>}

        {!overlay && (tab === 'explore' || tab === 'activities') && <>
          <View style={styles.greeting}>
            <Text style={type.title}>{tab === 'explore' ? 'Keşfet' : 'Etkinlikler'}</Text>
            <Text style={type.bodyMuted}>{tab === 'explore' ? 'Kampüsündeki kulüpler ve aktiviteler' : 'Kampüsündeki yaklaşan buluşmalar'}</Text>
          </View>
          {tab === 'explore' && <View style={styles.search}>
            <Ionicons name="search" color={colors.subtle} size={19} />
            <TextInput accessibilityLabel="Etkinliklerde ara" placeholder="Etkinlik, kategori veya yer ara" placeholderTextColor={colors.subtle}
              value={search} onChangeText={setSearch} style={styles.searchInput} returnKeyType="search" selectionColor={colors.primary} />
            {search ? <Pressable onPress={() => setSearch('')} hitSlop={10} accessibilityLabel="Aramayı temizle"><Ionicons name="close-circle" size={18} color={colors.subtle} /></Pressable> : null}
          </View>}
          {campusChip}
          <SectionLabel>Yaklaşan</SectionLabel>
          <ErrorMessage message={error} />
          {loading && <Loader />}
          {!loading && !error && visibleActivities.length === 0 && <EmptyState icon="calendar-clear-outline"
            title={query ? 'Sonuç bulunamadı' : 'Yaklaşan etkinlik yok'}
            description={query ? 'Farklı bir kelimeyle aramayı dene.' : 'Yeni etkinlikler eklendiğinde burada görünecek.'} />}
          {visibleActivities.map(activity => <ActivityCard key={activity.id} activity={activity} />)}
        </>}

        {!overlay && tab === 'create' && <>
          <View style={styles.greeting}>
            <Text style={type.title}>Yeni gönderi</Text>
            <Text style={type.bodyMuted}>Sadece kampüsündeki öğrenciler görür.</Text>
          </View>
          <Card style={styles.composer}>
            <View style={styles.row}>
              <Avatar name={user.display_name} size={40} />
              <View>
                <Text style={styles.name}>{user.display_name}</Text>
                <Text style={type.small}>{user.university_short_name} öğrencileri görür</Text>
              </View>
            </View>
            <TextInput value={body} onChangeText={value => { setBody(value); setError(null); }} multiline maxLength={MAX_POST}
              placeholder="Kampüsünde neler oluyor?" placeholderTextColor={colors.subtle} style={styles.composerInput}
              accessibilityLabel="Gönderi metni" selectionColor={colors.primary} autoFocus />
            <Text style={[styles.counter, body.length > MAX_POST - 100 && styles.counterWarn]}>{body.length}/{MAX_POST}</Text>
          </Card>
          <ErrorMessage message={error} />
          <Button label="Paylaş" icon="paper-plane" onPress={() => void publish()} loading={publishing} disabled={!body.trim()} />
        </>}

        {!overlay && tab === 'profile' && <>
          <Card style={styles.profileCard}>
            <Avatar name={user.display_name} size={84} />
            <Text style={type.title}>{user.display_name}</Text>
            {user.username && <Text style={type.bodyMuted}>@{user.username}</Text>}
            <Text style={type.bodyMuted}>{user.university_name}</Text>
            <Chip icon="shield-checkmark" tone="success" label="Doğrulanmış öğrenci" />
            {user.bio ? <Text style={[type.body, styles.center]}>{user.bio}</Text> : null}
            <Button label="Profili düzenle" variant="secondary" icon="create-outline" onPress={() => { setAccountNotice(null); setOverlay('profileEdit'); }} />
          </Card>
          <SectionLabel>Hesap</SectionLabel>
          <Card style={styles.list}>
            <ListRow icon="school-outline" title="Öğrenci e-postası" value={user.email} />
            <View style={styles.divider} />
            <ListRow icon="shield-half-outline" title="Yedek e-posta"
              value={user.backup_email ?? (user.pending_backup_email ? `Doğrulama bekliyor · ${user.pending_backup_email}` : 'Eklenmedi')}
              onPress={() => openBackup(false)} />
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
      </ScrollView>

      <View style={[styles.navigation, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]} accessibilityRole="tablist">
        {tabs.map(item => {
          const selected = item.id === tab && !overlay;
          if (item.id === 'create') {
            return (
              <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected }}
                onPress={() => selectTab(item.id)} style={styles.navItem}>
                <View style={[styles.createButton, selected && styles.createButtonActive]}><Ionicons name="add" size={28} color={colors.onPrimary} /></View>
              </Pressable>
            );
          }
          return (
            <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected }}
              onPress={() => selectTab(item.id)} style={styles.navItem}>
              <Ionicons name={selected ? item.active : item.icon} size={23} color={selected ? colors.primary : colors.subtle} />
              <Text style={[styles.navText, selected && styles.navActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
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

function PostCard({ post }: { post: Post }) {
  return (
    <Card>
      <View style={styles.row}>
        <Avatar name={post.display_name} size={40} />
        <View style={styles.flex}>
          <Text style={styles.name}>{post.display_name}</Text>
          <Text style={type.small}>{relativeTime(post.created_at)}</Text>
        </View>
      </View>
      {post.body ? <Text style={type.body}>{post.body}</Text> : null}
    </Card>
  );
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

function relativeTime(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'şimdi';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} dk`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} sa`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} gün`;
  return new Date(iso).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  pressed: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  header: { paddingHorizontal: spacing.lg + 2, paddingBottom: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md, justifyContent: 'space-between', backgroundColor: colors.background },
  headerActions: { flexDirection: 'row', gap: spacing.sm },
  headerIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center' },
  notificationBadge: { position: 'absolute', top: -3, right: -3, minWidth: 19, height: 19, paddingHorizontal: 4, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.surface },
  notificationBadgeText: { fontSize: 10, fontWeight: '700', color: colors.onPrimary },
  content: { gap: spacing.lg, paddingHorizontal: spacing.lg + 2, paddingTop: spacing.sm, paddingBottom: spacing.xxxl, width: '100%', maxWidth: 680, alignSelf: 'center' },
  greeting: { gap: 2 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.warningTint, borderColor: colors.warningTint },
  bannerIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  composerPrompt: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  loader: { paddingVertical: spacing.xxl },
  name: { fontSize: 15, fontWeight: '700', color: colors.navy },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, minHeight: 48 },
  searchInput: { flex: 1, paddingVertical: spacing.md, color: colors.text, fontSize: 15 },
  composer: { gap: spacing.md },
  composerInput: { minHeight: 160, fontSize: 17, lineHeight: 24, color: colors.text, textAlignVertical: 'top' },
  counter: { textAlign: 'right', color: colors.subtle, fontSize: 12 },
  counterWarn: { color: colors.warning, fontWeight: '700' },
  activityTop: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  activityHead: { gap: 3 },
  dateBadge: { width: 52, height: 56, borderRadius: radius.md, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  dateDay: { fontSize: 21, fontWeight: '800', color: colors.primary, lineHeight: 24 },
  dateMonth: { fontSize: 11, fontWeight: '700', color: colors.primary, letterSpacing: 0.8 },
  meta: { gap: 6 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  profileCard: { alignItems: 'center', paddingVertical: spacing.xxl, gap: spacing.sm },
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: colors.hairline, marginLeft: 64 },
  navigation: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing.sm, paddingHorizontal: spacing.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.hairline },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 52 },
  navText: { color: colors.subtle, fontSize: 11, fontWeight: '600' },
  navActive: { color: colors.primary, fontWeight: '700' },
  createButton: { width: 50, height: 50, borderRadius: 25, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: -18, borderWidth: 4, borderColor: colors.surface, ...shadow },
  createButtonActive: { backgroundColor: colors.navy },
});

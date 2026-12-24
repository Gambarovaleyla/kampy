import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { api, errorMessage, FAQ, Feedback, FeedbackType, Preferences, User } from './api';
import { PhotoPicker } from './Photos';
import { Button, Card, Chip, ErrorMessage, ListRow, Notice, SectionLabel, TextField } from './components';
import { colors, radius, spacing, type } from './theme';
import { MIN_PASSWORD } from './validation';
import { PushStatus, syncPushRegistration, unregisterPushDevice } from './pushNotifications';

type ErrorHandler = (error: unknown) => void;

export function EditProfilePanel({ user, onSaved, onError }: { user: User; onSaved: (user: User) => void; onError: ErrorHandler }) {
  const [name, setName] = useState(user.display_name);
  const [username, setUsername] = useState(user.username ?? '');
  const [avatar, setAvatar] = useState<string | null>();
  const [cover, setCover] = useState<string | null>();
  const [department, setDepartment] = useState(user.department_name ?? '');
  const [year, setYear] = useState(user.study_year ?? null);
  const [bio, setBio] = useState(user.bio ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = name.trim().length >= 2 && (!username.trim() || /^[a-zA-Z0-9_]{3,32}$/.test(username.trim()));

  async function save() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    if (user.avatar_key === undefined && (avatar !== undefined || cover !== undefined || department.trim() || year !== null)) {
      setError('Sunucu henüz fotoğraf ve eğitim bilgilerini desteklemiyor.');
      setBusy(false);
      return;
    }
    try { onSaved(await api.updateProfile({ display_name: name.trim(), username: username.trim(), bio: bio.trim(),
      department_name: department.trim(), study_year: year, avatar, cover })); }
    catch (err) { onError(err); setError(errorMessage(err, 'Profil kaydedilemedi.')); }
    finally { setBusy(false); }
  }

  return <>
    <Card style={styles.profile}>
      <PhotoPicker slot="cover" imageKey={user.cover_key} value={cover} onChange={setCover} disabled={busy} />
      <PhotoPicker slot="avatar" imageKey={user.avatar_key} value={avatar} onChange={setAvatar} disabled={busy} name={name} />
      <View style={styles.identity}>
        <Text style={type.heading}>{name || 'Profilin'}</Text>
        <Text style={type.bodyMuted}>{user.university_name}</Text>
      </View>
    </Card>
    <SectionLabel>Profil bilgileri</SectionLabel>
    <Card>
      <TextField label="Ad soyad" value={name} onChangeText={setName} maxLength={80} editable={!busy} />
      <TextField label="Kullanıcı adı" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false}
        maxLength={32} editable={!busy} placeholder="kampuslu" hint="3–32 harf, rakam veya alt çizgi. İsteğe bağlı." />
      <TextField label="Hakkımda" value={bio} onChangeText={setBio} maxLength={500} multiline editable={!busy} placeholder="Kendinden bahset" />
      <Text style={styles.counter}>{bio.length}/500</Text>
    </Card>
    <SectionLabel>Eğitim</SectionLabel>
    <Card>
      <TextField label="Bölüm" value={department} onChangeText={setDepartment} maxLength={120} editable={!busy} placeholder="Örn. Bilgisayar Mühendisliği" />
      <Text style={type.label}>Sınıf</Text>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {[null, 0, 1, 2, 3, 4, 5, 6].map(item => <Pressable key={String(item)} disabled={busy}
          accessibilityRole="button" accessibilityState={{ selected: year === item }} onPress={() => setYear(item)}
          style={{ padding: 12, borderRadius: 22, backgroundColor: year === item ? colors.primary : colors.tint }}>
          <Text style={[type.label, year === item && { color: colors.onPrimary }]}>{item === null ? 'Gizle' : item === 0 ? 'Hazırlık' : item + '. sınıf'}</Text>
        </Pressable>)}
      </View>
    </Card>
    <ErrorMessage message={error} />
    <Button label="Değişiklikleri kaydet" icon="checkmark" onPress={() => void save()} disabled={!ready} loading={busy} />
  </>;
}

export function SettingsPanel({ user, onBackup, onPassword, onLogout, onError }: {
  user: User; onBackup: () => void; onPassword: () => void; onLogout: () => void; onError: ErrorHandler;
}) {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushStatus>('disabled');
  const pushMessages: Record<PushStatus, string> = {
    active: 'Bu cihazda anlık bildirimler etkin.', disabled: 'Kampüs bildirimleri kapalı.',
    permission: 'Uygulama içi bildirimler açık. Cihaz izinleri kapalı.', unavailable: 'Uygulama içi bildirimler açık. Anlık bildirimler mobil cihazlarda kullanılabilir.',
    'not-configured': 'Uygulama içi bildirimler açık. Anlık bildirim yapılandırması tamamlanmadı.',
    error: 'Uygulama içi bildirimler açık. Bildirimler açılamadı. Tekrar dene.',
  };

  async function load() {
    setError(null);
    try {
      const result = await api.preferences();
      setPreferences(result);
      setPushStatus(result.campus_notifications ? await syncPushRegistration() : 'disabled');
    }
    catch (err) { onError(err); setError(errorMessage(err, 'Tercihler yüklenemedi.')); }
  }
  useEffect(() => {
    void load();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void load(); });
    return () => listener.remove();
  }, []);

  async function toggle(value: boolean) {
    setBusy(true);
    setError(null);
    try {
      setPreferences(await api.updatePreferences({ campus_notifications: value }));
      if (value) setPushStatus(await syncPushRegistration(true));
      else { setPushStatus('disabled'); await unregisterPushDevice(); }
    }
    catch (err) { onError(err); setError(errorMessage(err, 'Tercih kaydedilemedi.')); }
    finally { setBusy(false); }
  }

  async function logoutOthers() {
    setBusy(true);
    setError(null);
    try { await api.logoutOtherSessions(); setConfirm(false); setNotice('Diğer oturumların kapatıldı.'); }
    catch (err) { onError(err); setError(errorMessage(err, 'Oturumlar kapatılamadı.')); }
    finally { setBusy(false); }
  }

  return <>
    <SectionLabel>Hesap ve güvenlik</SectionLabel>
    <Card style={styles.list}>
      <ListRow icon="school-outline" title="Öğrenci e-postası" value={user.email} />
      <View style={styles.divider} />
      <ListRow icon="mail-outline" title="Yedek e-posta" value={user.backup_email ?? 'Eklenmedi'} onPress={onBackup} />
      <View style={styles.divider} />
      <ListRow icon="lock-closed-outline" title="Şifre değiştir" onPress={onPassword} />
      <View style={styles.divider} />
      <ListRow icon="phone-portrait-outline" title="Diğer oturumları kapat" onPress={() => setConfirm(true)} />
      {confirm && <View style={styles.stack}>
        <Text style={type.bodyMuted}>Bu cihaz dışındaki oturumlar kapatılacak.</Text>
        <Button label="Oturumları kapat" variant="danger" loading={busy} onPress={() => void logoutOthers()} />
        <Button label="Vazgeç" variant="ghost" disabled={busy} onPress={() => setConfirm(false)} />
      </View>}
    </Card>
    <SectionLabel>Bildirimler</SectionLabel>
    <Card>
      {preferences ? <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={type.label}>Kampüs bildirimleri</Text>
          <Text style={type.small}>{pushMessages[pushStatus]}</Text>
        </View>
        <Switch accessibilityLabel="Kampüs bildirimleri" disabled={busy} value={preferences.campus_notifications}
          onValueChange={value => void toggle(value)} trackColor={{ true: colors.primary }} />
      </View> : error ? <Button label="Tekrar yükle" variant="secondary" onPress={() => void load()} /> : <ActivityIndicator color={colors.primary} />}
      {preferences?.campus_notifications && (pushStatus === 'permission' || pushStatus === 'error') && <Button label="Cihaz bildirimlerini etkinleştir" variant="secondary" loading={busy}
        onPress={() => { setBusy(true); void syncPushRegistration(true).then(status => { setPushStatus(status); if (status === 'permission') void Linking.openSettings().catch(() => {}); }).finally(() => setBusy(false)); }} />}
    </Card>
    <ErrorMessage message={error} />
    {notice && <Notice tone="success">{notice}</Notice>}
    <Card style={styles.list}><ListRow icon="log-out-outline" title="Çıkış yap" tone="danger" onPress={onLogout} /></Card>
  </>;
}

export function PasswordPanel({ onSaved, onError }: { onSaved: (user: User) => void; onError: ErrorHandler }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = !!current && password.length >= MIN_PASSWORD && password === confirmation && password !== current;

  async function change() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try { onSaved(await api.changePassword(current, password)); }
    catch (err) { onError(err); setError(errorMessage(err, 'Şifre değiştirilemedi.')); }
    finally { setBusy(false); }
  }

  return <>
    <Card>
      <TextField label="Mevcut şifre" value={current} onChangeText={setCurrent} password editable={!busy} autoComplete="current-password" />
      <TextField label="Yeni şifre" value={password} onChangeText={setPassword} password editable={!busy} autoComplete="new-password" hint="En az 10 karakter." />
      <TextField label="Yeni şifre tekrar" value={confirmation} onChangeText={setConfirmation} password editable={!busy}
        error={confirmation && password !== confirmation ? 'Şifreler eşleşmiyor.' : null} />
    </Card>
    <Notice>Şifren değiştiğinde diğer cihazlardaki oturumların kapanır.</Notice>
    <ErrorMessage message={error} />
    <Button label="Şifreyi değiştir" onPress={() => void change()} disabled={!ready} loading={busy} />
  </>;
}

export function HelpPanel({ onFeedback }: { onFeedback?: () => void }) {
  const [faq, setFaq] = useState<FAQ[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    try { setFaq(await api.help()); }
    catch (err) { setError(errorMessage(err, 'Yardım bilgileri yüklenemedi.')); }
  }
  useEffect(() => { void load(); }, []);

  return <>
    <Text style={type.title}>Nasıl yardımcı olabiliriz?</Text>
    <SectionLabel>Sık sorulan sorular</SectionLabel>
    {faq ? faq.map((item, index) => <Card key={item.question}>
      <Pressable onPress={() => setOpen(open === index ? null : index)} accessibilityRole="button" accessibilityState={{ expanded: open === index }} style={styles.row}>
        <Text style={[type.label, styles.flex]}>{item.question}</Text>
        <Ionicons name={open === index ? 'chevron-up' : 'chevron-down'} color={colors.primary} size={20} />
      </Pressable>
      {open === index && <Text style={type.bodyMuted}>{item.answer}</Text>}
    </Card>) : error ? <><ErrorMessage message={error} /><Button label="Tekrar dene" variant="secondary" onPress={() => void load()} /></> : <ActivityIndicator color={colors.primary} />}
    {onFeedback && <Card>
      <Text style={type.heading}>Hâlâ yardıma mı ihtiyacın var?</Text>
      <Text style={type.bodyMuted}>Sorununu bize gönder.</Text>
      <Button label="Destek talebi gönder" icon="chatbubble-outline" onPress={onFeedback} />
    </Card>}
  </>;
}

const feedbackLabels: Record<FeedbackType, string> = { suggestion: 'Öneri', complaint: 'Şikâyet', bug: 'Hata bildirimi', support: 'Destek talebi' };

export function FeedbackPanel({ initialType = 'suggestion', onError }: { initialType?: FeedbackType; onError: ErrorHandler }) {
  const [category, setCategory] = useState<FeedbackType>(initialType);
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState<Feedback[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function load() {
    try { setHistory(await api.feedback()); }
    catch (err) { onError(err); setError(errorMessage(err, 'Geçmiş yüklenemedi.')); }
  }
  useEffect(() => { void load(); }, []);

  async function send() {
    if (message.trim().length < 5 || busy) return;
    setBusy(true);
    setError(null);
    setSuccess(false);
    try { await api.sendFeedback(category, message.trim()); setMessage(''); setSuccess(true); await load(); }
    catch (err) { onError(err); setError(errorMessage(err, 'Mesaj gönderilemedi.')); }
    finally { setBusy(false); }
  }

  return <>
    <Text style={type.bodyMuted}>Kampy ile ilgili düşüncelerini veya yaşadığın bir sorunu ilet.</Text>
    <Card>
      <Text style={type.label}>Mesaj türü</Text>
      <View style={styles.options}>
        {(Object.keys(feedbackLabels) as FeedbackType[]).map(value => <Pressable key={value} onPress={() => setCategory(value)} disabled={busy}
          accessibilityRole="radio" accessibilityState={{ selected: value === category }} style={[styles.option, value === category && styles.selected]}>
          <Text style={[type.label, value === category && styles.selectedText]}>{feedbackLabels[value]}</Text>
        </Pressable>)}
      </View>
      <TextField label="Mesajın" value={message} onChangeText={setMessage} multiline maxLength={2000} editable={!busy} placeholder="Bize anlatmak istediğin konu..." />
      <Text style={styles.counter}>{message.length}/2000</Text>
      <Button label="Gönder" icon="paper-plane-outline" onPress={() => void send()} loading={busy} disabled={message.trim().length < 5} />
    </Card>
    <ErrorMessage message={error} />
    {success && <Notice tone="success">Mesajın alındı. Teşekkürler!</Notice>}
    <SectionLabel>Önceki mesajların</SectionLabel>
    {history === null ? (error ? <Button label="Geçmişi yükle" variant="secondary" onPress={() => void load()} /> : <ActivityIndicator color={colors.primary} />) : history.length ? history.map(item => <Card key={item.id}>
      <View style={styles.row}><Chip label={feedbackLabels[item.type]} /><Text style={type.small}>{new Date(item.created_at).toLocaleDateString('tr-TR')}</Text></View>
      <Text style={type.body}>{item.message}</Text>
    </Card>) : <Text style={type.bodyMuted}>Henüz mesaj göndermedin.</Text>}
  </>;
}

const styles = StyleSheet.create({
  profile: { padding: 0, gap: 0, alignItems: 'flex-start', overflow: 'hidden' },
  identity: { gap: 4, padding: 18, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  flex: { flex: 1 },
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  stack: { gap: spacing.md, padding: spacing.lg },
  divider: { height: 1, backgroundColor: colors.hairline, marginLeft: 64 },
  counter: { ...type.small, textAlign: 'right' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  selectedText: { color: colors.onPrimary },
});

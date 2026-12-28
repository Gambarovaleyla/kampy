import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { api, errorMessage, NotificationAudience, NotificationKind, Preferences, PreferenceChange } from './api';
import { AudienceOptions, MenuModal, MenuPanel } from './BottomSheet';
import { Button, Card, ErrorMessage, IconName, ListRow, SectionLabel } from './components';
import { useReconnect } from './ConnectionBar';
import { pausedText, withPreferences } from './notifications';
import { wantsPush } from './push';
import { PushStatus, syncPushRegistration, unregisterPushDevice } from './pushNotifications';
import { colors, spacing, type } from './theme';
import { createChanges } from './timeline';

const kinds: Record<NotificationKind, { icon: IconName; title: string }> = {
  likes: { icon: 'heart-outline', title: 'Beğeniler' },
  comments: { icon: 'chatbubble-outline', title: 'Gönderilerime yorumlar' },
  replies: { icon: 'arrow-undo-outline', title: 'Yorumlarıma yanıtlar' },
  answers: { icon: 'checkmark-circle-outline', title: 'Doğru cevap seçilen yorumlarım' },
  mentions: { icon: 'at-outline', title: 'Benden bahsedenler' },
  follows: { icon: 'person-add-outline', title: 'Yeni takipçiler' },
  shares: { icon: 'repeat-outline', title: 'Yeniden paylaşım ve alıntılar' },
  clubs: { icon: 'megaphone-outline', title: 'Takip ettiğim kulüplerin duyuruları' },
};
const audiences: Record<NotificationAudience, string> = { everyone: 'Herkesten', following: 'Takip ettiklerimden', off: 'Kapalı' };
// A club is either followed or not, so there is nobody to choose between.
const switched: Partial<Record<NotificationAudience, string>> = { everyone: 'Açık', following: 'Açık', off: 'Kapalı' };
const pauses = { 1: '1 saat', 8: '8 saat', 24: '1 gün', 0: 'Bildirimleri şimdi aç' };

const pushMessages: Record<PushStatus, string> = {
  active: 'Bu telefona bildirim geliyor.', disabled: 'Bu telefona bildirim gelmiyor.',
  permission: 'Telefonunda Kampy için bildirim izni kapalı. Yenilikleri yalnızca uygulamada görürsün.',
  unavailable: 'Bu sürüm telefona bildirim gönderemiyor. Yenilikleri uygulamada görürsün.',
  'not-configured': 'Telefon bildirimleri henüz kurulmadı. Yenilikleri uygulamada görürsün.',
  error: 'Telefon bildirimleri açılamadı. Yenilikleri uygulamada görürsün.',
};

/** These never reach the account of a club. */
const studentKinds: NotificationKind[] = ['follows', 'clubs'];

export function NotificationSettings({ club, bottomSpace, onError }: { club: boolean; bottomSpace: number; onError: (error: unknown) => void }) {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [asking, setAsking] = useState<NotificationKind | 'pause'>();
  const [pushStatus, setPushStatus] = useState<PushStatus>('disabled');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changes = useRef(createChanges(api.updatePreferences, setPreferences, (old: Preferences, change: PreferenceChange) => withPreferences(old, change))).current;
  const asks = useRef(false);

  async function load() {
    setError(null);
    try {
      const result = await api.preferences();
      setPreferences(result);
      setPushStatus(wantsPush(result) ? await syncPushRegistration() : 'disabled');
    } catch (err) { onError(err); setError(errorMessage(err, 'Bildirim ayarları yüklenemedi.')); }
  }
  useEffect(() => {
    void load();
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void load(); });
    return () => listener.remove();
  }, []);
  useReconnect(() => { if (error) void load(); });

  /** `ask` is set when something was switched on that needs the permission of the phone. */
  async function change(values: PreferenceChange, ask = false) {
    if (!preferences) return;
    if (ask) asks.current = true;
    try {
      const next = await changes.add(preferences, values);
      if (!next) return;
      const permission = asks.current;
      asks.current = false;
      if (wantsPush(next)) setPushStatus(await syncPushRegistration(permission));
      else { setPushStatus('disabled'); await unregisterPushDevice(); }
    } catch (err) {
      asks.current = false;
      onError(err);
      Alert.alert('Kaydedilemedi', errorMessage(err, 'Tercih kaydedilemedi.'));
    }
  }

  async function enablePush() {
    setBusy(true);
    try {
      const status = await syncPushRegistration(true);
      setPushStatus(status);
      if (status === 'permission') await Linking.openSettings().catch(() => {});
    } finally { setBusy(false); }
  }

  if (!preferences) return <View style={s.page}>{error ? <>
    <ErrorMessage message={error} />
    <Button label="Tekrar yükle" variant="secondary" onPress={() => void load()} />
  </> : <ActivityIndicator color={colors.primary} />}</View>;

  const chosen = preferences.notifications;
  const paused = preferences.paused_until && new Date(preferences.paused_until) > new Date() ? preferences.paused_until : null;
  const close = () => setAsking(undefined);
  function toggle(key: 'campus_notifications' | 'message_notifications' | 'watch_own_posts' | 'campus_digest' | 'quiet_nights', title: string, note: string, disabled = false) {
    return <View style={s.row}>
      <View style={s.flex}>
        <Text style={type.label}>{title}</Text>
        <Text style={type.small}>{note}</Text>
      </View>
      <Switch accessibilityLabel={title} style={s.middle} disabled={disabled} value={!!preferences?.[key] && !disabled} trackColor={{ true: colors.primary }}
        onValueChange={value => void change({ [key]: value }, value && (key === 'campus_notifications' || key === 'message_notifications'))} />
    </View>;
  }

  return <ScrollView style={s.flex} contentContainerStyle={[s.page, { paddingBottom: bottomSpace }]}>
    {asking && <MenuModal close={close}>
      <MenuPanel title={asking === 'pause' ? 'Telefonuna ne kadar bildirim gelmesin?' : kinds[asking].title} close={close}>
        {asking === 'pause' ? <AudienceOptions options={paused ? ['1', '8', '24', '0'] : ['1', '8', '24']} labels={pauses}
          onChange={value => { close(); void change({ pause_hours: Number(value) as 0 | 1 | 8 | 24 }); }} />
          : <AudienceOptions<NotificationAudience> options={asking === 'clubs' ? ['everyone', 'off'] : ['everyone', 'following', 'off']}
            labels={asking === 'clubs' ? switched : audiences} value={chosen?.[asking]}
            onChange={value => { close(); if (value !== chosen?.[asking]) void change({ notifications: { [asking]: value } }); }} />}
      </MenuPanel>
    </MenuModal>}

    {chosen && <>
      <SectionLabel>Neler bildirilsin?</SectionLabel>
      <Card style={s.list}>
        {(Object.keys(kinds) as NotificationKind[]).filter(kind => chosen[kind] && !(club && studentKinds.includes(kind))).map((kind, index) => <View key={kind}>
          {index > 0 && <View style={s.divider} />}
          <ListRow icon={kinds[kind].icon} title={kinds[kind].title} value={(kind === 'clubs' ? switched : audiences)[chosen[kind]]} onPress={() => setAsking(kind)} />
        </View>)}
      </Card>
      <Text style={type.small}>Kapattığın tür, uygulamadaki bildirim listesine de eklenmez.</Text>
    </>}

    <SectionLabel>Telefonuma gönder</SectionLabel>
    <Card>
      {chosen ? toggle('campus_notifications', 'Sosyal bildirimler ve etkinlikler', 'Kapatırsan etkinlik hatırlatmaları gelmez. Sosyal bildirimleri uygulamada görmeye devam edersin.')
        : toggle('campus_notifications', 'Kampüs bildirimleri', 'Yeni paylaşım, etiketleme ve yorumlarda bildir.')}
      {!chosen && toggle('watch_own_posts', 'Gönderi bildirimleri', preferences.campus_notifications ? 'Yeni gönderilerime yorum yapıldığında bildir.'
        : 'Bildirim almak için kampüs bildirimlerini aç.')}
      {!club && preferences.message_notifications !== undefined && toggle('message_notifications', 'Mesajlar', 'Biri yazınca adını göster. Mesajın kendisi bildirimde görünmez.')}
      {preferences.campus_digest !== undefined && toggle('campus_digest', 'Günlük kampüs özeti',
        'Akşamları kampüsünde kaç yeni gönderi olduğunu tek bildirimle öğren.', !preferences.campus_notifications)}
    </Card>

    {chosen && <>
      <SectionLabel>Sessizlik</SectionLabel>
      <Card style={s.list}>
        <ListRow icon="pause-circle-outline" title="Tümünü duraklat" value={paused ? pausedText(paused) : 'Kapalı'}
          onPress={() => setAsking('pause')} />
        <View style={s.divider} />
        <View style={s.inset}>{toggle('quiet_nights', 'Gece sessizliği', '23.00–08.00 arasında bildirim gelmez, sabaha kalır.')}</View>
      </Card>
    </>}

    {wantsPush(preferences) && <Text style={type.small}>{pushMessages[pushStatus]}</Text>}
    {wantsPush(preferences) && (pushStatus === 'permission' || pushStatus === 'error') &&
      <Button label="Telefon bildirimlerini aç" variant="secondary" loading={busy} onPress={() => void enablePush()} />}
  </ScrollView>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  // On an iPhone a switch goes to the top of its row by itself.
  middle: { alignSelf: 'center' },
  page: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, width: '100%', maxWidth: 680, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  inset: { padding: spacing.lg },
  divider: { height: 1, backgroundColor: colors.hairline, marginLeft: 64 },
});

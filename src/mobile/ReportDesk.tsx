import React, { ReactElement, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorMessage, FeedbackItem, ReportAction, ReportedItem } from './api';
import { MenuModal, MenuPanel, Option } from './BottomSheet';
import { Button, ErrorMessage } from './components';
import { Photo } from './Photos';
import type { Place } from './place';
import { Pages } from './ProfileLists';
import { relativeTime } from './profileTools';
import { deskActions, deskStatus, reportKinds } from './reports';
import { colors, type } from './theme';
import { publish } from './timeline';

const views = { open: 'Bekleyen', done: 'Sonuçlanan', feedback: 'Destek' } as const;
type Section = keyof typeof views;
type Row = ReportedItem | FeedbackItem;
const feedbackNames = { suggestion: 'Öneri', complaint: 'Şikâyet', bug: 'Hata bildirimi', support: 'Destek talebi' };

/** The tab in the profile of whoever runs Kampy: what students reported and what they wrote to support. */
export function ReportDesk({ me, header, place, visible, bottomSpace }: { me: string; header: ReactElement; place: Place; visible: boolean; bottomSpace: number }) {
  const [view, setView] = useState<Section>('open');
  const [revision, setRevision] = useState(0);
  const [chosen, setChosen] = useState<ReportedItem>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const again = () => setRevision(old => old + 1);

  async function apply(item: ReportedItem, action: ReportAction) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.handleReport(item.id, action);
      setChosen(undefined);
      again();
      // What was taken down leaves the other lists too.
      if (action !== 'dismiss') publish({ type: 'stale' });
    } catch (e) { setError(errorMessage(e, 'İşlem tamamlanamadı. Tekrar dene.')); }
    finally { setBusy(false); }
  }
  function choose(item: ReportedItem, action: ReportAction) {
    if (action === 'dismiss' || action === 'restore') return void apply(item, action);
    const club = item.type === 'club';
    const [title, note, label] = action === 'suspend'
      ? ['Hesabı dondur?', item.owner?.display_name + ' giriş yapamaz ve paylaşımları görünmez. Hesabı sonra yeniden açabilirsin.', 'Dondur']
      : club ? ['Kulüp sayfasını kapat?', 'Duyuruları ve etkinlikleri de görünmez. Kulüp yeniden başvurabilir.', 'Kapat']
        : [reportKinds[item.type].label + ' kaldırılsın mı?', 'Kimse artık göremez. Bu işlem geri alınamaz.', 'Kaldır'];
    Alert.alert(title, note, [{ text: 'Vazgeç', style: 'cancel' }, { text: label, style: 'destructive', onPress: () => void apply(item, action) }]);
  }
  async function closeFeedback(id: string) {
    if (busy) return;
    setBusy(true);
    try { await api.closeFeedback(id); again(); }
    catch (e) { Alert.alert('İşlem tamamlanamadı', errorMessage(e, 'Tekrar dene.')); }
    finally { setBusy(false); }
  }
  const write = (item: FeedbackItem) => void Linking.openURL('mailto:' + item.email + '?subject=' + encodeURIComponent('Kampy destek'))
    .catch(() => Alert.alert('E-posta uygulaması açılamadı', item.email));

  const option = (item: ReportedItem, action: ReportAction) => {
    const [icon, label] = ({
      remove: ['trash-outline', item.type === 'club' ? 'Kulüp sayfasını kapat' : reportKinds[item.type].what.replace(/^./, first => first.toLocaleUpperCase('tr-TR')) + ' kaldır'],
      suspend: ['ban-outline', 'Hesabı dondur'], restore: ['arrow-undo-outline', 'Hesabı yeniden aç'], dismiss: ['checkmark-circle-outline', 'Sorun yok, şikâyeti kapat'],
    } as const)[action];
    return <Option key={action} icon={icon} label={label} disabled={busy} danger={action === 'remove' || action === 'suspend'} onPress={() => choose(item, action)} />;
  };
  const actions = chosen ? deskActions(chosen, me) : [];

  return <>
    {chosen && <MenuModal close={() => { if (!busy) setChosen(undefined); }}><MenuPanel title={deskStatus(chosen)} close={() => { if (!busy) setChosen(undefined); }}>
      {actions.map(action => option(chosen, action))}
      <ErrorMessage message={error} />
    </MenuPanel></MenuModal>}
    <Pages<Row> place={place} visible={visible} bottomSpace={bottomSpace} revision={revision}
      empty={view === 'open' ? 'Bekleyen şikâyet yok.' : view === 'done' ? 'Henüz sonuçlanan şikâyet yok.' : 'Bekleyen mesaj yok.'}
      header={<>
        {header}
        <View style={s.views} accessibilityRole="tablist">{(Object.keys(views) as Section[]).map(key => <Pressable key={key} accessibilityRole="tab"
          accessibilityState={{ selected: view === key }} onPress={() => { setView(key); again(); }} style={s.view}>
          <Text style={[type.label, view === key ? s.on : s.off]}>{views[key]}</Text>
        </Pressable>)}</View>
      </>}
      fetchPage={async before => {
        if (view === 'feedback') {
          const page = await api.feedbackInbox(before);
          return { rows: page.feedback, has_more: page.has_more };
        }
        const page = await api.reports(view, before);
        return { rows: page.reports, has_more: page.has_more };
      }}
      render={item => 'message' in item ? <View style={s.row}>
        <Head name={item.display_name} note={feedbackNames[item.feedback]} time={item.created_at} />
        <Text style={type.body}>{item.message}</Text>
        <View style={s.buttons}>
          <Button style={s.button} variant="secondary" label="E-postayla yanıtla" onPress={() => write(item)} />
          <Button style={s.button} variant="secondary" label="Tamamlandı" disabled={busy} onPress={() => void closeFeedback(item.id)} />
        </View>
      </View> : <View style={s.row}>
        <Head name={item.owner?.display_name ?? 'Silinmiş hesap'} avatar={item.owner?.avatar_key} time={item.created_at}
          note={[item.owner?.username && '@' + item.owner.username, item.owner?.university, item.owner?.suspended && 'Donduruldu'].filter(Boolean).join(' · ')} />
        <Text style={type.label}>{deskStatus(item)}</Text>
        <View style={s.content}>
          {!!item.title && <Text style={type.label}>{item.title}</Text>}
          <Text style={type.body}>{item.body || (item.images.length ? 'Yalnızca fotoğraf' : 'Yazı yok')}</Text>
          {item.images.map(key => <Photo key={key} imageKey={key} label="Şikâyet edilen fotoğraf" style={s.photo} />)}
          {item.gone && item.type !== 'user' && <Text style={type.small}>Artık görünmüyor.</Text>}
        </View>
        {item.reasons.map((told, i) => <Text key={i} style={type.bodyMuted}><Text style={type.label}>{told.display_name}: </Text>{told.reason}</Text>)}
        {item.total > item.reasons.length && <Text style={type.small}>ve {item.total - item.reasons.length} şikâyet daha</Text>}
        {deskActions(item, me).length > 0 && <Button variant="secondary" label="İşlem yap" onPress={() => { setError(null); setChosen(item); }} />}
      </View>} />
  </>;
}

function Head({ name, avatar, note, time }: { name: string; avatar?: string | null; note: string; time: string | null }) {
  return <View style={s.head}>
    <Photo name={name} imageKey={avatar} size={40} />
    <View style={s.flex}>
      <Text style={type.label} numberOfLines={1}>{name}</Text>
      {!!note && <Text style={type.small} numberOfLines={1}>{note}</Text>}
    </View>
    {!!time && <Text style={type.small}>{relativeTime(time)}</Text>}
  </View>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  views: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  view: { flex: 1, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  on: { color: colors.primary },
  off: { color: colors.muted },
  row: { padding: 16, gap: 10, borderBottomWidth: 1, borderBottomColor: colors.hairline },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  content: { gap: 8, padding: 12, borderRadius: 14, backgroundColor: colors.background },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { flexGrow: 1, flexBasis: 160, paddingHorizontal: 12 },
});

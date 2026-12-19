import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { api, CampusNotification, errorMessage } from './api';
import { Button, Card, EmptyState, ErrorMessage, SectionLabel } from './components';
import { colors, radius, spacing, type } from './theme';

export function NotificationPanel({ revision, onCount, onError, onOpenFeed }: {
  revision: number; onCount: (count: number) => void; onError: (error: unknown) => void; onOpenFeed: () => void;
}) {
  const [items, setItems] = useState<CampusNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const result = await api.notifications();
      setItems(result.notifications);
      setUnread(result.unread_count);
      onCount(result.unread_count);
    } catch (err) { onError(err); setError(errorMessage(err, 'Bildirimler yüklenemedi.')); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [revision]);

  async function readAll() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const count = await api.markAllNotificationsRead();
      setItems(current => current.map(item => ({ ...item, read: true })));
      setUnread(count);
      onCount(count);
    } catch (err) { onError(err); setError(errorMessage(err, 'Bildirimler güncellenemedi.')); }
    finally { setBusy(false); }
  }

  async function open(item: CampusNotification) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!item.read) {
        const count = await api.markNotificationRead(item.id);
        setItems(current => current.map(candidate => candidate.id === item.id ? { ...candidate, read: true } : candidate));
        setUnread(count);
        onCount(count);
      }
      if (item.type === 'campus_post') onOpenFeed();
    } catch (err) { onError(err); setError(errorMessage(err, 'Bildirim açılamadı.')); }
    finally { setBusy(false); }
  }

  return <>
    <View style={styles.row}>
      <Text style={type.heading}>{unread ? `${unread} okunmamış bildirim` : 'Bildirimler'}</Text>
      <Button label="Yenile" icon="refresh" variant="ghost" disabled={busy || loading} onPress={() => void load()} />
    </View>
    {unread > 0 && <Button label="Tümünü okundu işaretle" variant="secondary" icon="checkmark-done-outline" loading={busy} onPress={() => void readAll()} />}
    <ErrorMessage message={error} />
    {loading && <ActivityIndicator color={colors.primary} />}
    {!loading && !error && items.length === 0 && <EmptyState icon="notifications-outline" title="Henüz bildirim yok"
      description="Kampüsündeki yeni paylaşımlar burada görünür." />}
    {items.length > 0 && <SectionLabel>Son bildirimler</SectionLabel>}
    {items.map(item => <Card key={item.id} onPress={() => void open(item)} style={!item.read ? styles.unread : undefined}>
      <View style={styles.row}>
        <View style={styles.icon}><Ionicons name="megaphone-outline" size={21} color={colors.primary} /></View>
        <View style={styles.flex}>
          <Text style={type.label}>{item.title}</Text>
          <Text style={type.bodyMuted}>{item.body}</Text>
          <Text style={type.small}>{new Date(item.created_at).toLocaleString('tr-TR')}</Text>
        </View>
        {!item.read && <View style={styles.dot} accessibilityLabel="Okunmamış" />}
        <Ionicons name="chevron-forward" color={colors.subtle} size={18} />
      </View>
    </Card>)}
  </>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  flex: { flex: 1, gap: spacing.xs },
  icon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  unread: { borderColor: colors.blue, backgroundColor: colors.surface },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary },
});

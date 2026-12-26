import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, CampusNotification, errorMessage } from './api';
import { Card, EmptyState, ErrorMessage } from './components';
import { colors, radius, spacing, type } from './theme';

export function NotificationPanel({ revision, onCount, onError, onPost, onOpenFeed }: {
  onPost: (id: string) => void; revision: number; onCount: (count: number) => void; onError: (error: unknown) => void; onOpenFeed: () => void;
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
      if (item.post_id && (item.type === 'post_reply' || item.type === 'mention')) onPost(item.post_id);
      else if (item.type === 'campus_post') onOpenFeed();
    } catch (err) { onError(err); setError(errorMessage(err, 'Bildirim açılamadı.')); }
    finally { setBusy(false); }
  }

  return <>
    <View style={styles.row}>
      <Text style={[type.bodyMuted, styles.flex]}>{unread ? String(unread) + ' okunmamış' : 'Son bildirimler'}</Text>
      {unread > 0 && <Pressable accessibilityRole="button" disabled={busy} hitSlop={6} onPress={() => void readAll()}>
        <Text style={styles.action}>Tümünü okundu işaretle</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" accessibilityLabel="Bildirimleri yenile" style={styles.reload}
        disabled={busy || loading} onPress={() => void load()}>
        <Ionicons name="refresh-outline" color={colors.primary} size={22} />
      </Pressable>
    </View>
    <ErrorMessage message={error} />
    {loading && !items.length && <ActivityIndicator color={colors.primary} />}
    {!loading && !error && items.length === 0 && <EmptyState icon="notifications-outline" title="Henüz bildirim yok"
      description="Kampüsündeki yeni paylaşımlar burada görünür." />}
    {items.length > 0 && <Card style={styles.inbox}>
      {items.map((item, i) => <Pressable key={item.id} accessibilityRole="button"
        disabled={busy} onPress={() => void open(item)}
        style={({ pressed }) => [styles.row, styles.item, i > 0 && styles.divider, (!item.read || pressed) && styles.unread]}>
        <View style={[styles.icon, !item.read && styles.fresh]}>
          <Ionicons name={item.type === 'campus_post' ? 'chatbubbles-outline' : 'notifications-outline'}
            size={20} color={item.read ? colors.slate : colors.onPrimary} />
        </View>
        <View style={styles.flex}>
          <Text style={type.label}>{item.title}</Text>
          <Text style={type.bodyMuted}>{item.body}</Text>
          <Text style={type.small}>{new Date(item.created_at).toLocaleString('tr-TR',
            { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
        </View>
        {!item.read && <View style={styles.dot} accessibilityLabel="Okunmamış" />}
      </Pressable>)}
    </Card>}
  </>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  action: { ...type.label, color: colors.primary },
  reload: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44 },
  flex: { flex: 1, gap: spacing.xs },
  inbox: { padding: 0, gap: 0, overflow: 'hidden' },
  item: { padding: spacing.lg, alignItems: 'flex-start', gap: spacing.md },
  divider: { borderTopColor: colors.hairline, borderTopWidth: 1 },
  icon: { width: 40, height: 40, borderRadius: radius.full, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  unread: { backgroundColor: colors.tint },
  fresh: { backgroundColor: colors.primary },
  dot: { width: 8, height: 8, marginTop: 6, borderRadius: 4, backgroundColor: colors.primary },
});

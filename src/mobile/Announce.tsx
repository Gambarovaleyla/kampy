import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, Club, errorMessage, User } from './api';
import { Composer, Draft, emptyDraft } from './Composer';
import { canPublish } from './profileTools';
import { colors, spacing, type } from './theme';

/** What was left unfinished, by account and club, for as long as the app runs. */
const drafts = new Map<string, Draft>();

/** Writes an announcement on the same page as a post. It opens over the page where it was asked for. */
export function Announce({ club, user, close, done, onError }: {
  club: Club; user: User; close: () => void; done: () => void; onError?: (err: unknown) => void;
}) {
  const key = user.id + ':' + club.id;
  const [draft, setDraft] = useState<Draft>(() => drafts.get(key) ?? emptyDraft);
  const [choosing, setChoosing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = canPublish(draft.body, draft.photos.length);
  useEffect(() => { drafts.set(key, draft); }, [key, draft]);

  async function publish() {
    if (!ready || choosing || publishing) return;
    Keyboard.dismiss();
    setPublishing(true);
    setError(null);
    try {
      await api.createPost(draft.body.trim(), draft.photos, { club_id: club.id, members_only: draft.members_only || undefined, audience: draft.audience,
        location: draft.location.trim(), place_id: api.hasPlaces() ? draft.place_id : undefined,
        expires_in: api.durations().includes(draft.expires_in ?? 0) ? draft.expires_in : undefined });
      drafts.delete(key);
      done();
    } catch (err) {
      setPublishing(false);
      setError(errorMessage(err, 'Duyuru paylaşılamadı.'));
      onError?.(err);
    }
  }
  const leave = () => { if (!publishing) close(); };

  return <Modal visible animationType="slide" onRequestClose={leave}>
    <SafeAreaView style={s.page}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.header}>
          <Pressable accessibilityRole="button" accessibilityHint="Taslağın saklanır" hitSlop={8} disabled={publishing} style={s.cancel} onPress={leave}>
            <Text style={s.cancelText}>Vazgeç</Text>
          </Pressable>
          <Text style={type.heading} accessibilityRole="header">Yeni duyuru</Text>
          <View style={s.flex} />
        </View>
        <Composer user={user} club={club} draft={draft} usual="everyone" error={error} disabled={publishing} ready={ready} onPublish={() => void publish()} busy={choosing} setBusy={setChoosing}
          bottomSpace={0} onChange={change => { setDraft(old => ({ ...old, ...change })); setError(null); }} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: 6, paddingBottom: spacing.sm },
  cancel: { flex: 1, minHeight: 44, justifyContent: 'center' },
  cancelText: { ...type.body, color: colors.ink },
});

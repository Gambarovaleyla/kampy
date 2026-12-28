import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, CodeDelivery, errorMessage, University, User } from './api';
import { ClubFields } from './ClubApplication';
import { clubDraftProblem, findUniversities } from './campusLife';
import { Button, ErrorMessage, TextField } from './components';
import { Sheet } from './ProfileLists';
import { colors, radius, spacing, type } from './theme';
import { emailPattern, MIN_PASSWORD, passwordHint } from './validation';

/** A club names its own campus here. Nothing of it opens before the approval. */
export function ClubSignUp({ onAuthenticated }: { onAuthenticated: (user: User, delivery?: CodeDelivery) => void }) {
  const [draft, setDraft] = useState({ name: '', description: '', note: '' });
  const [university, setUniversity] = useState<University>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const address = email.trim().toLowerCase();

  async function submit() {
    if (busy) return;
    const problem = clubDraftProblem(draft) ?? (!university ? 'Üniversiteni seç.' : !emailPattern.test(address) ? 'Geçerli bir e-posta adresi yaz.'
      : password.length < MIN_PASSWORD ? `Şifre en az ${MIN_PASSWORD} karakter olmalı.` : undefined);
    if (problem || !university) { setError(problem ?? null); return; }
    setBusy(true);
    setError(null);
    try {
      const { user, verification } = await api.registerClub({ email: address, password,
        club: { name: draft.name.trim(), description: draft.description.trim(), note: draft.note.trim(), university_id: university.id } });
      onAuthenticated(user, verification);
    } catch (e) { setError(errorMessage(e, 'Hesap oluşturulamadı.')); }
    finally { setBusy(false); }
  }

  return <View style={s.form}>
    {choosing && <Universities close={() => setChoosing(false)} pick={next => { setUniversity(next); setChoosing(false); setError(null); }} />}
    <ClubFields value={draft} onChange={change => { setDraft(old => ({ ...old, ...change })); setError(null); }} disabled={busy} afterName={
      <View style={s.group}>
        <Text style={type.label}>Üniversite</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={'Üniversite: ' + (university?.name ?? 'seçilmedi')} disabled={busy} onPress={() => setChoosing(true)}
          style={({ pressed }) => [s.choice, pressed && s.pressed]}>
          <Text style={[type.body, s.flex, !university && { color: colors.subtle }]} numberOfLines={1}>{university?.name ?? 'Üniversiteni seç'}</Text>
          <Ionicons name="chevron-down" size={20} color={colors.muted} />
        </Pressable>
      </View>} />
    <TextField label="Kulüp e-postası" icon="mail-outline" value={email} onChangeText={value => { setEmail(value); setError(null); }} editable={!busy}
      placeholder="kulubunuz@gmail.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress"
      hint="Kulübün kendi adresini yaz, öğrenci e-postası olmaz. Ekip değişince de sizde kalır." />
    <TextField label="Şifre" icon="lock-closed-outline" value={password} onChangeText={value => { setPassword(value); setError(null); }} editable={!busy}
      placeholder={`En az ${MIN_PASSWORD} karakter`} password autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" hint={passwordHint} />
    <ErrorMessage message={error} />
    <Button label="Kulüp hesabını oluştur" loading={busy} onPress={() => void submit()} />
    <Text style={[type.small, s.center]}>Önce e-postanı bir kodla doğrularız, sonra başvurunu inceleriz.</Text>
  </View>;
}

function Universities({ close, pick }: { close: () => void; pick: (university: University) => void }) {
  const [rows, setRows] = useState<University[]>();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  async function load() {
    setError(null);
    try { setRows(await api.universities()); }
    catch (e) { setError(errorMessage(e, 'Üniversiteler yüklenemedi.')); }
  }
  useEffect(() => { void load(); }, []);
  return <Sheet title="Üniversite seç" close={close}>
    <FlatList style={s.list} data={findUniversities(rows ?? [], query)} keyExtractor={item => String(item.id)} keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={s.search}>
        <TextField label="Ara" icon="search-outline" value={query} onChangeText={setQuery} autoCorrect={false} placeholder="Üniversite veya şehir" />
      </View>}
      renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => pick(item)} style={({ pressed }) => [s.row, pressed && s.pressed]}>
        <Text style={type.label}>{item.name}</Text>
        {!!item.city && <Text style={type.small}>{item.city}</Text>}
      </Pressable>}
      ListEmptyComponent={<View style={s.search}>{error ? <><ErrorMessage message={error} /><Button label="Tekrar dene" variant="secondary" onPress={() => void load()} /></>
        : rows ? <Text style={type.bodyMuted}>Bu adla bir üniversite bulunamadı.</Text> : <ActivityIndicator color={colors.primary} />}</View>} />
  </Sheet>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  form: { gap: spacing.lg + 2 },
  group: { gap: spacing.sm },
  choice: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  pressed: { backgroundColor: colors.tint },
  center: { textAlign: 'center' },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  search: { padding: 18, gap: 12 },
  row: { minHeight: 56, justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 8 },
});

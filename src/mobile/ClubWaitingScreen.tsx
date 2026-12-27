import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text } from 'react-native';
import { api, errorMessage, User } from './api';
import { ClubFields } from './ClubApplication';
import { clubDraftProblem } from './campusLife';
import { Button, ErrorMessage, Hero, Notice, Screen } from './components';
import { colors } from './theme';

/** All a club sees until its page is approved: what became of the application, and the form to correct it. */
export function ClubWaitingScreen({ user, several, onChanged, onAccounts, onLogout }: {
  /** Other accounts are signed in too, so going back leads to them instead of signing out. */
  several: boolean; user: User; onAccounts: () => void; onChanged: (user: User) => void; onLogout: () => void }) {
  const { club } = user;
  const pending = club?.state === 'pending';
  const [draft, setDraft] = useState({ name: club?.name ?? user.display_name, description: club?.description ?? '', note: club?.note ?? '' });
  const [editing, setEditing] = useState(!pending);
  const [busy, setBusy] = useState<'refresh' | 'send' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: 'refresh' | 'send', work: () => Promise<User>) {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      const next = await work();
      if (kind === 'send') setEditing(false);
      else if (next.club?.state === 'rejected') setEditing(true);
      onChanged(next);
    } catch (e) { setError(errorMessage(e, kind === 'send' ? 'Başvuru gönderilemedi.' : 'Durum yüklenemedi.')); }
    finally { setBusy(null); }
  }
  // The answer usually arrives while the app is closed.
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void api.me().then(next => {
        if (next.club?.state !== club?.state) { setEditing(next.club?.state !== 'pending'); onChanged(next); }
      }).catch(() => {});
    });
    return () => listener.remove();
  }, [club?.state]);

  function send() {
    const problem = clubDraftProblem(draft);
    if (problem) { setError(problem); return; }
    void run('send', () => api.applyClub({ name: draft.name.trim(), description: draft.description.trim(), note: draft.note.trim() }));
  }

  return <Screen onBack={several ? onAccounts : onLogout} backLabel={several ? 'Hesap değiştir' : 'Çıkış yap'}>
    <Hero icon={pending ? 'time-outline' : 'people-outline'} title={pending ? 'Başvurun inceleniyor' : club ? 'Kulübün onaylı değil' : 'Başvurunu gönder'}
      description={pending ? <><Text style={s.strong}>{club.name}</Text> sayfasını açmadan önce kulübü doğruluyoruz. Sonucu <Text style={s.strong}>{user.email}</Text> adresine yazacağız.</>
        : 'Bilgileri düzeltip gönder, yeniden inceleyelim.'} />
    {club?.state === 'rejected' && !!club.reason && <Notice tone="error">{'Nedeni: ' + club.reason}</Notice>}
    {editing && <ClubFields value={draft} onChange={change => { setDraft(old => ({ ...old, ...change })); setError(null); }} disabled={!!busy} />}
    <ErrorMessage message={error} />
    {editing ? <>
      <Button label={pending ? 'Başvuruyu güncelle' : 'Başvuruyu gönder'} loading={busy === 'send'} onPress={send} />
      {pending && <Button label="Vazgeç" variant="ghost" onPress={() => { setEditing(false); setError(null); }} />}
    </> : <>
      <Button label="Durumu yenile" icon="refresh" loading={busy === 'refresh'} onPress={() => void run('refresh', api.me)} />
      <Button label="Bilgileri düzenle" variant="secondary" disabled={!!busy} onPress={() => setEditing(true)} />
    </>}
    <Button label="Hesap değiştir" variant="ghost" disabled={!!busy} onPress={onAccounts} />
    {several && <Button label="Çıkış yap" variant="ghost" disabled={!!busy} onPress={onLogout} />}
  </Screen>;
}

const s = StyleSheet.create({ strong: { color: colors.navy, fontWeight: '700' } });

import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorMessage, retryDelay, User } from './api';
import { isClub } from './campusLife';
import { Button, Card, Chip, CodeInput, ErrorMessage, Hero, Notice, ResendLink, TextField, useCountdown } from './components';
import { colors, spacing, type } from './theme';
import { emailPattern } from './validation';

type Props = { user: User; onUpdated: (user: User) => void; autoSend?: boolean; onDone?: () => void };

/**
 * Backup e-mail: shows the verified address, and adds or replaces one with a code.
 * Opened from the home banner (`autoSend`), an address typed at sign-up gets its code without a second tap.
 */
export function BackupEmailPanel({ user, onUpdated, autoSend, onDone }: Props) {
  const [email, setEmail] = useState(user.pending_backup_email ?? '');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [editing, setEditing] = useState(!user.backup_email && !user.pending_backup_email);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const countdown = useCountdown();
  const started = useRef(false);
  const address = email.trim().toLowerCase();

  async function send(target = address) {
    setBusy('send');
    setError(null);
    setDone(false);
    try {
      const result = await api.sendBackupEmailCode(target || undefined);
      setSentTo(result.sent_to);
      setEditing(false);
      setCode('');
      countdown.restart(result.resend_after);
      if (!user.pending_backup_email || user.pending_backup_email !== result.sent_to) onUpdated(await api.me());
    } catch (err) {
      const wait = retryDelay(err);
      if (wait !== null && target === user.pending_backup_email) { setSentTo(target); setEditing(false); countdown.restart(wait); }
      else setError(errorMessage(err, 'Kod gönderilemedi.'));
    } finally { setBusy(null); }
  }

  useEffect(() => {
    if (autoSend && user.pending_backup_email && !started.current) {
      started.current = true;
      void send(user.pending_backup_email);
    }
  }, []);

  async function verify(value = code) {
    if (value.length !== 6 || busy) return;
    setBusy('verify');
    setError(null);
    try {
      onUpdated(await api.verifyBackupEmail(value));
      setSentTo(null);
      setEmail('');
      setCode('');
      setDone(true);
      onDone?.();
    } catch (err) { setError(errorMessage(err, 'Kod doğrulanamadı.')); setCode(''); }
    finally { setBusy(null); }
  }

  async function cancel() {
    setBusy('cancel');
    setError(null);
    try {
      onUpdated(await api.cancelBackupEmail());
      setSentTo(null);
      setEmail('');
      setCode('');
      setEditing(!user.backup_email);
    } catch (err) { setError(errorMessage(err, 'İşlem tamamlanamadı.')); }
    finally { setBusy(null); }
  }

  const invalid = address.length > 0 && !emailPattern.test(address) ? 'Geçerli bir e-posta adresi yaz.'
    : address === user.email ? 'Hesabının ana adresinden farklı bir adres olmalı.' : null;

  return (
    <View style={styles.page}>
      <Hero icon="shield-half-outline" title="Yedek e-posta"
        description={'Giriş yapmak ve şifreni sıfırlamak için ikinci bir adres ekleyebilirsin.' + (isClub(user) ? '' : ' Yıllık öğrenci doğrulaması için okul adresin gerekir.')} />

      {done && <Notice tone="success">Yedek e-postan doğrulandı.</Notice>}

      <Card>
        <Text style={type.overline}>Doğrulanmış adres</Text>
        {user.backup_email
          ? <Chip icon="shield-checkmark" tone="success" label={user.backup_email} />
          : <Text style={type.bodyMuted}>Henüz yok.</Text>}
        {user.pending_backup_email && !sentTo && (
          <View style={styles.pending}>
            <Text style={type.overline}>Doğrulama bekliyor</Text>
            <Text style={styles.address}>{user.pending_backup_email}</Text>
            <View style={styles.row}>
              <Button style={styles.flex} label="Kodu gönder" onPress={() => void send(user.pending_backup_email!)} loading={busy === 'send'} disabled={busy !== null} />
              <Button style={styles.flex} label="Kaldır" variant="danger" onPress={() => void cancel()} loading={busy === 'cancel'} disabled={busy !== null} />
            </View>
          </View>
        )}
      </Card>

      {sentTo ? (
        <View style={styles.form}>
          <Text style={[type.bodyMuted, styles.center]}><Text style={styles.address}>{sentTo}</Text> adresine gönderdiğimiz 6 haneli kodu gir.</Text>
          <CodeInput value={code} onChange={value => { setCode(value); setError(null); }} onComplete={value => void verify(value)}
            disabled={busy !== null} error={Boolean(error)} />
          <ErrorMessage message={error} />
          <Button label="Doğrula" onPress={() => void verify()} loading={busy === 'verify'} disabled={code.length !== 6} />
          <ResendLink secondsLeft={countdown.left} busy={busy === 'send'} disabled={!!busy} onPress={() => void send(sentTo)} />
          <Button label="Farklı bir adres yaz" variant="ghost" onPress={() => { setSentTo(null); setEditing(true); setEmail(''); setCode(''); }} />
        </View>
      ) : editing ? (
        <View style={styles.form}>
          <TextField label={user.backup_email ? 'Yeni yedek e-posta' : 'Yedek e-posta adresi'} icon="mail-outline" value={email}
            onChangeText={value => { setEmail(value); setError(null); }} placeholder="ornek@gmail.com" keyboardType="email-address"
            autoCapitalize="none" autoCorrect={false} editable={busy === null} error={invalid} />
          <ErrorMessage message={error} />
          <Button label="Doğrulama kodu gönder" icon="paper-plane-outline" onPress={() => void send()} loading={busy === 'send'}
            disabled={!emailPattern.test(address) || Boolean(invalid)} />
        </View>
      ) : (
        <>
          <ErrorMessage message={error} />
          <Button label={user.backup_email ? 'Yedek e-postayı değiştir' : 'Başka bir adres ekle'} variant="secondary" icon="create-outline"
            onPress={() => { setEditing(true); setEmail(''); }} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.xl },
  form: { gap: spacing.lg },
  pending: { gap: spacing.sm, marginTop: spacing.sm, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.hairline },
  address: { color: colors.navy, fontWeight: '700', fontSize: 15 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  flex: { flexGrow: 1, flexBasis: 120, paddingHorizontal: 10 },
  center: { textAlign: 'center' },
});

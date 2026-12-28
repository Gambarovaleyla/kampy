import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, CodeDelivery, errorMessage, retryDelay, User } from './api';
import { Button, CodeInput, ErrorMessage, Hero, Notice, ResendLink, Screen, useCountdown } from './components';
import { colors, spacing, type } from './theme';

type Props = { user: User; delivery?: CodeDelivery; onVerified: (user: User) => void; onLogout: () => void; onAccounts?: () => void };

/**
 * The code for the student or club e-mail. The sign-up already sends the first code; when the screen is reached any other way
 * (sign-in to an unverified account, yearly renewal, a failed first send) it requests one by itself.
 */
export function EmailVerificationScreen({ user, delivery, onVerified, onLogout, onAccounts }: Props) {
  const renewing = user.email_verified && user.verification_status !== 'verified';
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'sending' | 'sent' | 'idle'>(delivery?.sent ? 'sent' : 'idle');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countdown = useCountdown(delivery?.sent ? delivery.resend_after : 0);
  const autoSent = useRef(false);

  async function send() {
    setStatus('sending');
    setError(null);
    try {
      const result = await api.sendEmailCode();
      setStatus('sent');
      setCode('');
      countdown.restart(result.resend_after);
    } catch (err) {
      const wait = retryDelay(err);
      if (wait !== null) {
        // A code went out moments ago (e.g. right after sign-up on another screen): keep using that one.
        setStatus('sent');
        countdown.restart(wait);
      } else {
        setStatus('idle');
        setError(errorMessage(err, 'Kod gönderilemedi.'));
      }
    }
  }

  useEffect(() => {
    if (delivery?.sent || autoSent.current) return;
    autoSent.current = true;
    void send();
  }, []);

  async function verify(value = code) {
    if (value.length !== 6 || verifying) return;
    setVerifying(true);
    setError(null);
    try { onVerified(await api.verifyEmail(value)); }
    catch (err) {
      setError(errorMessage(err, 'Kod doğrulanamadı.'));
      setCode('');
    } finally { setVerifying(false); }
  }

  return (
    <Screen onBack={onAccounts ?? onLogout} backLabel={onAccounts ? 'Hesap değiştir' : 'Çıkış yap'}>
      <Hero icon={renewing ? 'refresh-circle-outline' : 'mail-unread-outline'}
        title={renewing ? 'Öğrenciliğini yenile' : 'E-postanı kontrol et'}
        description={<>
          {renewing ? 'Öğrenci doğrulaması yılda bir yenilenir. ' : ''}
          <Text style={styles.email}>{user.email}</Text> adresine {status === 'sent' ? 'gönderdiğimiz' : 'göndereceğimiz'} 6 haneli kodu gir.
        </>} />

      {status === 'sending' && <Notice icon="paper-plane-outline">Kod gönderiliyor…</Notice>}
      {status === 'sent' && !error && <Notice tone="success" icon="mail-outline">
        Kod 10 dakika geçerli. Gelmediyse spam klasörüne de bak.
      </Notice>}

      <View style={styles.codeArea}>
        <CodeInput value={code} onChange={value => { setCode(value); setError(null); }} onComplete={value => void verify(value)}
          disabled={verifying} error={Boolean(error)} />
        <ErrorMessage message={error} />
        <Button label="Doğrula" onPress={() => void verify()} loading={verifying} disabled={code.length !== 6} />
        <ResendLink secondsLeft={countdown.left} busy={status === 'sending'} disabled={verifying} onPress={() => void send()}
          label={status === 'idle' ? 'Kod gönder' : 'Kodu tekrar gönder'} />
      </View>

      <View style={styles.footer}>
        <Text style={[type.small, styles.center]}>{onAccounts ? 'Diğer hesabın açık duruyor.' : 'Yanlış adres mi yazdın?'}</Text>
        <Button label={onAccounts ? 'Hesap değiştir' : 'Farklı bir adresle kaydol'} variant="ghost" onPress={onAccounts ?? onLogout} />
        {onAccounts && <Button label="Çıkış yap" variant="ghost" onPress={onLogout} />}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  email: { color: colors.navy, fontWeight: '700' },
  codeArea: { gap: spacing.lg },
  footer: { alignItems: 'center', gap: spacing.xs, marginTop: 'auto' },
  center: { textAlign: 'center' },
});

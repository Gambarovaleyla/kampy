import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { api, errorMessage, retryDelay, User } from './api';
import { emailPattern, MIN_PASSWORD } from './validation';
import { Button, CodeInput, ErrorMessage, Hero, Notice, ResendLink, Screen, TextField, useCountdown } from './components';
import { colors, spacing } from './theme';

type Props = { initialEmail: string; onAuthenticated: (user: User) => void; onBack: () => void };

/** Two steps: the address, then the code with the new password. The answer never says whether the account exists. */
export function ForgotPasswordScreen({ initialEmail, onAuthenticated, onBack }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState<'send' | 'reset' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const countdown = useCountdown();
  const address = email.trim().toLowerCase();

  async function send() {
    if (!emailPattern.test(address) || busy) return;
    setBusy('send');
    setError(null);
    try {
      await api.forgotPassword(address);
      setStep('reset');
      setCode('');
      countdown.restart(60);
    } catch (err) {
      const wait = retryDelay(err);
      if (wait !== null) { setStep('reset'); countdown.restart(wait); }
      else setError(errorMessage(err, 'Kod gönderilemedi.'));
    } finally { setBusy(null); }
  }

  const passwordError = password.length > 0 && password.length < MIN_PASSWORD ? `En az ${MIN_PASSWORD} karakter olmalı.` : null;
  const confirmError = confirm.length > 0 && confirm !== password ? 'Şifreler aynı değil.' : null;
  const ready = code.length === 6 && password.length >= MIN_PASSWORD && confirm === password;

  async function reset() {
    if (!ready || busy) return;
    setBusy('reset');
    setError(null);
    try { onAuthenticated(await api.resetPassword(address, code, password)); }
    catch (err) { setError(errorMessage(err, 'Şifre sıfırlanamadı.')); setCode(''); }
    finally { setBusy(null); }
  }

  if (step === 'email') {
    return (
      <Screen onBack={onBack}>
        <Hero icon="key-outline" title="Şifreni mi unuttun?"
          description="Hesabına bağlı e-posta adresini yaz. Doğrulanmış yedek e-postan varsa kodu oraya, yoksa öğrenci e-postana göndeririz." />
        <View style={styles.form}>
          <TextField label="E-posta" icon="mail-outline" value={email} onChangeText={value => { setEmail(value); setError(null); }}
            placeholder="Öğrenci veya yedek e-postan" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            autoComplete="email" returnKeyType="send" onSubmitEditing={() => void send()} editable={!busy} />
          <ErrorMessage message={error} />
          <Button label="Sıfırlama kodu gönder" icon="paper-plane-outline" onPress={() => void send()} loading={busy === 'send'}
            disabled={!emailPattern.test(address)} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen onBack={() => { setStep('email'); setError(null); }}>
      <Hero icon="mail-open-outline" title="Kodu gir ve yeni şifreni belirle"
        description={<>Bu adrese bağlı bir hesap varsa <Text style={styles.strong}>{address}</Text> ya da hesabın yedek e-postasına 6 haneli bir kod gönderdik.</>} />
      <View style={styles.form}>
        <CodeInput value={code} onChange={value => { setCode(value); setError(null); }} disabled={busy !== null} error={Boolean(error)} />
        <ResendLink secondsLeft={countdown.left} busy={busy === 'send'} onPress={() => void send()} />
        <TextField label="Yeni şifre" icon="lock-closed-outline" value={password} onChangeText={setPassword} password
          placeholder={`En az ${MIN_PASSWORD} karakter`} autoCapitalize="none" autoComplete="new-password" textContentType="newPassword"
          editable={busy === null} error={passwordError} />
        <TextField label="Yeni şifre (tekrar)" icon="lock-closed-outline" value={confirm} onChangeText={setConfirm} password
          placeholder="Şifreni tekrar yaz" autoCapitalize="none" autoComplete="new-password" textContentType="newPassword"
          editable={busy === null} error={confirmError} returnKeyType="done" onSubmitEditing={() => void reset()} />
        <ErrorMessage message={error} />
        <Button label="Şifremi değiştir" onPress={() => void reset()} loading={busy === 'reset'} disabled={!ready} />
        <Notice icon="phone-portrait-outline">Şifren değişince diğer cihazlardaki oturumların kapanır.</Notice>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg + 2 },
  strong: { color: colors.navy, fontWeight: '700' },
});

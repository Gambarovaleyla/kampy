import React, { useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, ApiError, errorMessage, retryDelay, User } from './api';
import { emailPattern, MIN_PASSWORD } from './validation';
import { Button, CodeInput, ErrorMessage, Hero, Notice, ResendLink, Screen, TextField, useCountdown } from './components';
import { colors, spacing, type } from './theme';

type Props = { initialEmail: string; onAuthenticated: (user: User) => void; onBack: () => void };

const steps = ['email', 'code', 'reset'] as const;

export function ForgotPasswordScreen({ initialEmail, onAuthenticated, onBack }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [step, setStep] = useState<typeof steps[number]>('email');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState<'send' | 'verify' | 'reset' | null>(null);
  const confirmation = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [error, setError] = useState<string | null>(null);
  const countdown = useCountdown();
  const address = email.trim().toLowerCase();

  async function send() {
    if (!emailPattern.test(address) || busy) return;
    setBusy('send');
    setError(null);
    try {
      await api.forgotPassword(address);
      setStep('code');
      setCode('');
      countdown.restart(60);
    } catch (err) {
      const wait = retryDelay(err);
      if (wait !== null) { setStep('code'); countdown.restart(wait); }
      else setError(errorMessage(err, 'Kod gönderilemedi.'));
    } finally { setBusy(null); }
  }

  function back() {
    if (busy) return;
    Keyboard.dismiss();
    setError(null);
    setPassword('');
    setConfirm('');
    setCode('');
    if (step === 'email') onBack();
    else setStep(step === 'reset' ? 'code' : 'email');
  }

  async function verify() {
    if (code.length !== 6 || busy) return;
    setBusy('verify');
    setError(null);
    try {
      await api.verifyResetCode(address, code);
      Keyboard.dismiss();
      setStep('reset');
    } catch (err) {
      setError(errorMessage(err, 'Kod doğrulanamadı.'));
      if (err instanceof ApiError && err.status === 422) setCode('');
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
    catch (err) {
      if (err instanceof ApiError && ['expired_code', 'incorrect_code', 'invalid_code'].includes(err.code)) {
        setCode('');
        setPassword('');
        setConfirm('');
        setStep('code');
      }
      setError(errorMessage(err, 'Şifre sıfırlanamadı.'));
    }
    finally { setBusy(null); }
  }

  const index = steps.indexOf(step);
  return <Screen key={step} onBack={back} header={
    <View style={styles.progress}>
      <Text style={type.overline}>Adım {index + 1} / 3</Text>
      {steps.map((item, i) => <View key={item} style={[styles.bar, i <= index && styles.active]} />)}
    </View>
  }>
    {step === 'email' ? <>
        <Hero icon="key-outline" title="Şifreni mi unuttun?"
          description="Kodu doğrulanmış yedek e-postana, yoksa hesabının e-postasına göndereceğiz." />
        <View style={styles.form}>
          <TextField label="E-posta" icon="mail-outline" value={email} onChangeText={value => { setEmail(value); setError(null); }}
            placeholder="Öğrenci veya yedek e-postan" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            autoComplete="email" returnKeyType="send" onSubmitEditing={() => void send()} editable={!busy} />
          <ErrorMessage message={error} />
          <Button label="Sıfırlama kodu gönder" icon="paper-plane-outline" onPress={() => void send()} loading={busy === 'send'}
            disabled={!emailPattern.test(address)} />
        </View>
    </> : step === 'code' ? <>
      <Hero icon="mail-open-outline" title="Kodu doğrula"
        description={<><Text style={styles.strong}>{address}</Text> ile bir hesap varsa ana veya yedek adresine 6 haneli kod gönderdik. Kod 10 dakika geçerli.</>} />
      <View style={styles.form}>
        <CodeInput value={code} onChange={value => { setCode(value); setError(null); }} disabled={busy !== null} error={Boolean(error)} />
        <ErrorMessage message={error} />
        <Button label="Kodu doğrula" onPress={() => void verify()} loading={busy === 'verify'} disabled={!!busy || code.length !== 6} />
        <ResendLink secondsLeft={countdown.left} busy={busy === 'send'} disabled={!!busy} onPress={() => void send()} />
      </View>
    </> : <>
      <Hero icon="lock-closed-outline" title="Yeni şifreni belirle" description="Kodun doğrulandı. Yeni şifreni iki kez gir." />
      <View style={styles.form}>
        <TextField label="Yeni şifre" icon="lock-closed-outline" value={password} onChangeText={setPassword} password
          placeholder={`En az ${MIN_PASSWORD} karakter`} autoCapitalize="none" autoComplete="new-password" textContentType="newPassword"
          returnKeyType="next" onSubmitEditing={() => confirmation.current?.focus()} editable={busy === null} error={passwordError} />
        <TextField inputRef={confirmation} label="Yeni şifre (tekrar)" icon="lock-closed-outline" value={confirm} onChangeText={setConfirm} password
          placeholder="Şifreni tekrar yaz" autoCapitalize="none" autoComplete="new-password" textContentType="newPassword"
          editable={busy === null} error={confirmError} returnKeyType="done" onSubmitEditing={() => void reset()} />
        <ErrorMessage message={error} />
        <Button label="Şifremi değiştir" onPress={() => void reset()} loading={busy === 'reset'} disabled={!ready} />
        <Notice icon="phone-portrait-outline">Şifren değişince diğer cihazlardaki oturumların kapanır.</Notice>
      </View>
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg + 2 },
  progress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.hairline },
  active: { backgroundColor: colors.primary },
  strong: { color: colors.navy, fontWeight: '700' },
});

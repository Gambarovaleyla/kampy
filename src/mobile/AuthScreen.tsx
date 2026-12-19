import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, CodeDelivery, errorMessage, loginErrorMessage, University, User } from './api';
import { Brand, Button, Chip, ErrorMessage, IconName, Notice, Screen, TextField } from './components';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';
import { HelpPanel } from './AccountPanels';
import { colors, radius, spacing, type } from './theme';
import { emailPattern, MIN_PASSWORD } from './validation';

type Step = 'welcome' | 'login' | 'register' | 'forgot' | 'help';
export type AuthNotice = { tone: 'success' | 'warning' | 'info'; message: string };
type Props = { onAuthenticated: (user: User, delivery?: CodeDelivery) => void; notice?: AuthNotice };


export function AuthScreen({ onAuthenticated, notice }: Props) {
  const [step, setStep] = useState<Step>(notice ? 'login' : 'welcome');
  const [email, setEmail] = useState('');
  const [helpReturn, setHelpReturn] = useState<Step>('welcome');

  function openHelp() { setHelpReturn(step); setStep('help'); }

  if (step === 'help') return <Screen onBack={() => setStep(helpReturn)}><HelpPanel /></Screen>;

  if (step === 'forgot') {
    return <ForgotPasswordScreen initialEmail={email} onAuthenticated={user => onAuthenticated(user)} onBack={() => setStep('login')} />;
  }
  if (step === 'login') {
    return <LoginScreen email={email} onEmail={setEmail} onBack={() => setStep('welcome')} onForgot={() => setStep('forgot')}
      onRegister={() => setStep('register')} onAuthenticated={onAuthenticated} onHelp={openHelp} notice={notice} />;
  }
  if (step === 'register') {
    return <RegisterScreen onBack={() => setStep('welcome')} onLogin={() => setStep('login')} onAuthenticated={onAuthenticated} />;
  }
  return <WelcomeScreen onRegister={() => setStep('register')} onLogin={() => setStep('login')} onHelp={openHelp} />;
}

const features: { icon: IconName; title: string; text: string }[] = [
  { icon: 'shield-checkmark-outline', title: 'Sadece öğrenciler', text: 'Herkes üniversite e-postasıyla doğrulanır.' },
  { icon: 'people-outline', title: 'Sadece senin kampüsün', text: 'Akışı ve etkinlikleri yalnızca kendi üniversitenden öğrenciler görür.' },
  { icon: 'calendar-outline', title: 'Birlikte bir şeyler yap', text: 'Etkinliklere katıl, kendi aktiviteni başlat.' },
];

function WelcomeScreen({ onRegister, onLogin, onHelp }: { onRegister: () => void; onLogin: () => void; onHelp: () => void }) {
  return (
    <Screen footer={<View style={styles.actions}>
      <Button label="Kampy'ye katıl" icon="arrow-forward" onPress={onRegister} />
      <Button label="Hesabım var, giriş yap" variant="secondary" onPress={onLogin} />
      <Button label="Yardıma ihtiyacım var" variant="ghost" onPress={onHelp} />
    </View>}>
      <Brand />
      <View style={styles.welcomeIntro}>
        <Text style={type.hero}>Kampüs hayatın{'\n'}tek bir yerde.</Text>
        <Text style={type.bodyMuted}>Kendi kampüsündeki öğrencilerle paylaş, keşfet ve tanış. Sadece öğrenciyken.</Text>
      </View>
      <View style={styles.features}>
        {features.map(item => (
          <View key={item.title} style={styles.feature}>
            <View style={styles.featureIcon}><Ionicons name={item.icon} size={21} color={colors.primary} /></View>
            <View style={styles.flex}>
              <Text style={styles.featureTitle}>{item.title}</Text>
              <Text style={type.small}>{item.text}</Text>
            </View>
          </View>
        ))}
      </View>
    </Screen>
  );
}

function LoginScreen({ email, onEmail, onBack, onForgot, onRegister, onAuthenticated, onHelp, notice }: {
  email: string; onEmail: (value: string) => void; onBack: () => void; onForgot: () => void; onRegister: () => void;
  onAuthenticated: Props['onAuthenticated']; onHelp: () => void; notice?: AuthNotice;
}) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [showNotice, setShowNotice] = useState(!!notice);
  const ready = emailPattern.test(email.trim()) && password.length > 0;

  async function submit() {
    if (busy) return;
    setTouched({ email: true, password: true });
    if (!ready) return;
    setBusy(true);
    setError(null);
    setShowNotice(false);
    try { onAuthenticated(await api.login(email.trim().toLowerCase(), password)); }
    catch (err) { setError(loginErrorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <Screen onBack={onBack}>
      <View style={styles.header}>
        <Text style={type.title}>Tekrar hoş geldin</Text>
        <Text style={type.bodyMuted}>Öğrenci e-postan ya da doğruladığın yedek e-postanla giriş yap.</Text>
      </View>
      {notice && showNotice && <Notice tone={notice.tone}>{notice.message}</Notice>}
      <View style={styles.form}>
        <TextField label="E-posta" icon="mail-outline" value={email} onChangeText={value => { onEmail(value); setError(null); }}
          onBlur={() => setTouched(value => ({ ...value, email: true }))} error={touched.email && !emailPattern.test(email.trim()) ? 'Geçerli bir e-posta adresi gir.' : null}
          placeholder="ad@ogr.universite.edu.tr" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
          autoComplete="email" textContentType="username" returnKeyType="next" editable={!busy} />
        <TextField label="Şifre" icon="lock-closed-outline" value={password} onChangeText={value => { setPassword(value); setError(null); }}
          onBlur={() => setTouched(value => ({ ...value, password: true }))} error={touched.password && !password ? 'Şifreni gir.' : null}
          placeholder="Şifren" password autoCapitalize="none" autoComplete="current-password" textContentType="password"
          returnKeyType="go" onSubmitEditing={() => void submit()} editable={!busy} />
        <Pressable onPress={onForgot} disabled={busy} accessibilityRole="button" hitSlop={8} style={styles.forgot}>
          <Text style={styles.link}>Şifremi unuttum</Text>
        </Pressable>
        <ErrorMessage message={error} />
        <Button label="Giriş yap" onPress={() => void submit()} loading={busy} />
      </View>
      <SwitchPrompt text="Henüz hesabın yok mu?" action="Kaydol" onPress={onRegister} disabled={busy} />
      <Button label="Giriş için yardım" variant="ghost" disabled={busy} onPress={onHelp} />
    </Screen>
  );
}

function RegisterScreen({ onBack, onLogin, onAuthenticated }: { onBack: () => void; onLogin: () => void; onAuthenticated: Props['onAuthenticated'] }) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [backupOpen, setBackupOpen] = useState(false);
  const [backupEmail, setBackupEmail] = useState('');
  const [university, setUniversity] = useState<University | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const studentEmail = email.trim().toLowerCase();
  const backup = backupEmail.trim().toLowerCase();

  // The university is resolved while the student types, so an unsupported address shows up before sign-up.
  useEffect(() => {
    setUniversity(null);
    setEmailError(null);
    if (!emailPattern.test(studentEmail)) { setChecking(false); return; }
    let cancelled = false;
    setChecking(true);
    const timer = setTimeout(() => {
      api.checkStudentEmail(studentEmail)
        .then(result => { if (!cancelled) setUniversity(result); })
        .catch(err => { if (!cancelled) setEmailError(err instanceof ApiError && err.status === 422 ? err.message : null); })
        .finally(() => { if (!cancelled) setChecking(false); });
    }, 450);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [studentEmail]);

  const nameError = name.trim().length < 2 ? 'Adını ve soyadını yaz.' : null;
  const passwordError = password.length < MIN_PASSWORD ? `En az ${MIN_PASSWORD} karakter olmalı.` : null;
  const backupError = !backup ? null : !emailPattern.test(backup) ? 'Geçerli bir e-posta adresi yaz.'
    : backup === studentEmail ? 'Öğrenci adresinden farklı bir adres olmalı.' : null;
  const emailFieldError = emailError ?? (touched.email && !emailPattern.test(studentEmail) ? 'Öğrenci e-posta adresini yaz.' : null);
  const ready = Boolean(university) && !nameError && !passwordError && !backupError && !checking;

  async function submit() {
    setTouched({ email: true, name: true, password: true });
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.register({ display_name: name.trim(), email: studentEmail, backup_email: backupOpen && backup ? backup : null, password });
      onAuthenticated(result.user, result.verification);
    } catch (err) {
      setError(errorMessage(err, 'Hesap oluşturulamadı.'));
    } finally { setBusy(false); }
  }

  return (
    <Screen onBack={onBack}>
      <View style={styles.header}>
        <Text style={type.title}>Hesabını oluştur</Text>
        <Text style={type.bodyMuted}>Üniversitenin verdiği öğrenci e-postanla kaydol. Kampüsün bu adresten otomatik belirlenir.</Text>
      </View>
      <View style={styles.form}>
        <View style={styles.fieldGroup}>
          <TextField label="Öğrenci e-postası" icon="school-outline" value={email}
            onChangeText={value => { setEmail(value); setError(null); }} onBlur={() => setTouched(t => ({ ...t, email: true }))}
            placeholder="ad@ogr.universite.edu.tr" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
            autoComplete="email" textContentType="emailAddress" editable={!busy} error={emailFieldError} />
          {checking && <Chip icon="search" label="Üniversiten aranıyor…" />}
          {university && <Chip icon="checkmark-circle" tone="success" label={`${university.name}${university.city ? ` · ${university.city}` : ''}`} />}
        </View>
        <TextField label="Ad soyad" icon="person-outline" value={name} onChangeText={setName} onBlur={() => setTouched(t => ({ ...t, name: true }))}
          placeholder="Adın ve soyadın" autoComplete="name" textContentType="name" autoCapitalize="words" editable={!busy}
          error={touched.name ? nameError : null} />
        <TextField label="Şifre" icon="lock-closed-outline" value={password} onChangeText={setPassword}
          onBlur={() => setTouched(t => ({ ...t, password: true }))} placeholder={`En az ${MIN_PASSWORD} karakter`} password
          autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" editable={!busy}
          error={touched.password ? passwordError : null}
          hint={password.length > 0 && !passwordError ? 'Şifren uygun.' : `En az ${MIN_PASSWORD} karakter.`} />

        {backupOpen ? (
          <View style={styles.backupBox}>
            <TextField label="Yedek e-posta" icon="mail-outline" value={backupEmail} onChangeText={setBackupEmail}
              placeholder="ornek@gmail.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} editable={!busy}
              error={backupError} hint="Öğrenci adresine erişemezsen giriş yapmak ve şifreni sıfırlamak için. Öğrenci adresini doğruladıktan sonra bunu da tek dokunuşla doğrularsın." />
            <Pressable onPress={() => { setBackupOpen(false); setBackupEmail(''); }} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.linkMuted}>Şimdilik ekleme</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setBackupOpen(true)} accessibilityRole="button" style={({ pressed }) => [styles.addBackup, pressed && styles.pressed]}>
            <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
            <View style={styles.flex}>
              <Text style={styles.link}>Yedek e-posta ekle</Text>
              <Text style={type.small}>Önerilir · Öğrenci e-postana erişemezsen hesabını kurtarırsın</Text>
            </View>
          </Pressable>
        )}

        <ErrorMessage message={error} />
        <Button label="Hesabı oluştur" onPress={() => void submit()} loading={busy} disabled={!ready} />
        <Text style={[type.small, styles.centerText]}>Devam ettiğinde öğrenci e-postana 6 haneli bir doğrulama kodu göndereceğiz.</Text>
      </View>
      <SwitchPrompt text="Zaten hesabın var mı?" action="Giriş yap" onPress={onLogin} disabled={busy} />
    </Screen>
  );
}

function SwitchPrompt({ text, action, onPress, disabled }: { text: string; action: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={styles.switch}>
      <Text style={type.bodyMuted}>{text} <Text style={styles.link}>{action}</Text></Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centerText: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
  actions: { gap: spacing.md },
  welcomeIntro: { gap: spacing.md, marginTop: spacing.lg },
  features: { gap: spacing.lg, marginTop: spacing.sm },
  feature: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  featureIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: colors.tint, alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontSize: 16, fontWeight: '700', color: colors.navy, marginBottom: 2 },
  header: { gap: spacing.sm },
  form: { gap: spacing.lg + 2 },
  fieldGroup: { gap: spacing.sm },
  forgot: { alignSelf: 'flex-end', marginTop: -spacing.sm },
  link: { color: colors.primary, fontWeight: '700', fontSize: 15 },
  linkMuted: { color: colors.muted, fontWeight: '600', fontSize: 14, alignSelf: 'flex-start' },
  switch: { alignItems: 'center', paddingVertical: spacing.sm },
  addBackup: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.lightBlue },
  backupBox: { gap: spacing.md },
});

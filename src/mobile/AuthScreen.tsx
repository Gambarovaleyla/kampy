import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CampusArt } from './CampusArt';
import { COVER_RATIO } from './profileTools';
import { api, ApiError, CodeDelivery, errorMessage, loginErrorMessage, University, User } from './api';
import { BackButton, Brand, Button, Chip, ErrorMessage, Notice, Screen, TextField } from './components';
import { ClubSignUp } from './ClubSignUp';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';
import { HelpPanel } from './AccountPanels';
import { colors, radius, spacing, type } from './theme';
import { emailPattern, MIN_PASSWORD, passwordHint } from './validation';

type Step = 'login' | 'register' | 'forgot' | 'help';
export type AuthNotice = { tone: 'success' | 'warning' | 'info'; message: string };
type Props = { onAuthenticated: (user: User, delivery?: CodeDelivery) => void; notice?: AuthNotice;
  /** Set while another account is added: back to the one that is open. */
  onCancel?: () => void };

export function AuthScreen({ onAuthenticated, notice, onCancel }: Props) {
  const [step, setStep] = useState<Step>('login');
  const [email, setEmail] = useState('');
  const { top, bottom } = useSafeAreaInsets();
  const login = () => setStep('login');

  if (step === 'login') {
    return <LoginScreen email={email} onEmail={setEmail} onForgot={() => setStep('forgot')}
      onRegister={() => setStep('register')} onAuthenticated={onAuthenticated} onHelp={() => setStep('help')} notice={notice} onCancel={onCancel} />;
  }
  return <View style={[styles.flex, { paddingTop: top, paddingBottom: bottom }]}>
    {step === 'help' ? <Screen onBack={login}><HelpPanel /></Screen>
      : step === 'forgot' ? <ForgotPasswordScreen initialEmail={email} onAuthenticated={user => onAuthenticated(user)} onBack={login} />
      : <RegisterScreen onBack={login} onLogin={login} onAuthenticated={onAuthenticated} />}
  </View>;
}

function LoginScreen({ email, onEmail, onForgot, onRegister, onAuthenticated, onHelp, notice, onCancel }: {
  email: string; onEmail: (value: string) => void; onForgot: () => void; onRegister: () => void;
  onAuthenticated: Props['onAuthenticated']; onHelp: () => void; notice?: AuthNotice; onCancel?: () => void;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState({ email: false, password: false });
  const [showNotice, setShowNotice] = useState(!!notice);
  const ready = emailPattern.test(email.trim()) && password.length > 0;

  useEffect(() => {
    if (!onCancel) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { if (!busy) onCancel(); return true; });
    return () => back.remove();
  }, [onCancel, busy]);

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
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.login} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[styles.sky, { paddingTop: top + 10 }]}>
          <View style={styles.landscape}><CampusArt /></View>
          <View style={[styles.brandRow, { top: top + 12 }]}>
            {onCancel ? <BackButton onPress={() => { if (!busy) onCancel(); }} /> : <Brand />}
            <Pressable onPress={onHelp} accessibilityRole="button" accessibilityLabel="Giriş için yardım"
              style={({ pressed }) => [styles.help, pressed && styles.pressed]} disabled={busy}>
              <Ionicons name="help-circle-outline" size={25} color={colors.navy} />
            </Pressable>
          </View>
        </View>
        <View style={[styles.sheet, { paddingBottom: bottom + 18 }]}>
          <View style={styles.header}>
            <Text style={type.title} accessibilityRole="header">{onCancel ? 'Hesap ekle' : 'Kampüsüne giriş yap'}</Text>
            <Text style={type.bodyMuted}>{onCancel ? 'Diğer hesabın açık kalır, istediğinde ona dönersin.' : 'Öğrenci, kulüp veya yedek e-postanı kullanabilirsin.'}</Text>
          </View>
          {notice && showNotice && <Notice tone={notice.tone}>{notice.message}</Notice>}
          <View style={styles.form}>
            <TextField label="E-posta" icon="mail-outline" value={email} onChangeText={value => { onEmail(value); setError(null); }}
              onBlur={() => setTouched(value => ({ ...value, email: true }))} error={touched.email && !emailPattern.test(email.trim()) ? 'Geçerli bir e-posta adresi gir.' : null}
              placeholder="ad@ogr.universite.edu.tr" keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
              autoComplete="email" textContentType="username" returnKeyType="next" editable={!busy} />
            <TextField label="Şifre" icon="lock-closed-outline" value={password} onChangeText={value => { setPassword(value); setError(null); }}
              onBlur={() => setTouched(value => ({ ...value, password: true }))} error={touched.password && !password ? 'Şifreni gir.' : null}
              labelAction={<Pressable onPress={onForgot} disabled={busy} accessibilityRole="button" hitSlop={9}>
                <Text style={styles.forgot}>Şifremi unuttum</Text>
              </Pressable>}
              placeholder="Şifren" password autoCapitalize="none" autoComplete="current-password" textContentType="password"
              returnKeyType="go" onSubmitEditing={() => void submit()} editable={!busy} />
            <ErrorMessage message={error} />
            <Button label="Giriş yap" onPress={() => void submit()} loading={busy} />
          </View>
          <SwitchPrompt text="Hesabın yok mu?" action="Kaydol" onPress={onRegister} disabled={busy} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const kinds = { student: 'Öğrenci', club: 'Kulüp' } as const;

function RegisterScreen({ onBack, onLogin, onAuthenticated }: { onBack: () => void; onLogin: () => void; onAuthenticated: Props['onAuthenticated'] }) {
  const [kind, setKind] = useState<keyof typeof kinds>('student');
  return (
    <Screen onBack={onBack}>
      <View style={styles.header}>
        <Text style={type.title}>Hesabını oluştur</Text>
        <Text style={type.bodyMuted}>{kind === 'club' ? 'Kulübünün sayfası onaydan sonra açılır.' : 'Kampüsünü öğrenci e-postanla bulacağız.'}</Text>
      </View>
      <View style={styles.kinds} accessibilityRole="tablist">
        {(Object.keys(kinds) as (keyof typeof kinds)[]).map(id => <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: kind === id }}
          onPress={() => setKind(id)} style={[styles.kind, kind === id && styles.chosen]}>
          <Text style={[type.label, { color: kind === id ? colors.primary : colors.muted }]}>{kinds[id]}</Text>
        </Pressable>)}
      </View>
      {kind === 'club' ? <ClubSignUp onAuthenticated={onAuthenticated} /> : <StudentSignUp onAuthenticated={onAuthenticated} />}
      <SwitchPrompt text="Zaten hesabın var mı?" action="Giriş yap" onPress={onLogin} />
    </Screen>
  );
}

function StudentSignUp({ onAuthenticated }: Pick<Props, 'onAuthenticated'>) {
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
          hint={password.length > 0 && !passwordError ? 'Şifren uygun.' : passwordHint} />

        {backupOpen ? (
          <View style={styles.backupBox}>
            <TextField label="Yedek e-posta" icon="mail-outline" value={backupEmail} onChangeText={setBackupEmail}
              placeholder="ornek@gmail.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} editable={!busy}
              error={backupError} hint="Bu adresle giriş yapabilir ve şifreni sıfırlayabilirsin." />
            <Pressable onPress={() => { setBackupOpen(false); setBackupEmail(''); }} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.linkMuted}>Şimdilik ekleme</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setBackupOpen(true)} accessibilityRole="button" style={({ pressed }) => [styles.addBackup, pressed && styles.pressed]}>
            <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
            <View style={styles.flex}>
              <Text style={styles.link}>Yedek e-posta ekle</Text>
              <Text style={type.small}>İsteğe bağlı, hesabını kurtarmaya yardımcı olur.</Text>
            </View>
          </Pressable>
        )}

        <ErrorMessage message={error} />
        <Button label="Hesabı oluştur" onPress={() => void submit()} loading={busy} disabled={!ready} />
        <Text style={[type.small, styles.centerText]}>Devam ettiğinde öğrenci e-postana 6 haneli bir doğrulama kodu göndereceğiz.</Text>
      </View>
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
  login: { flexGrow: 1, alignItems: 'center', backgroundColor: colors.surface },
  sky: { backgroundColor: colors.border, width: '100%', maxWidth: 620 },
  landscape: { width: '100%', aspectRatio: COVER_RATIO },
  brandRow: { position: 'absolute', left: 24, right: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  help: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFA8', borderRadius: 22 },
  sheet: { marginTop: -22, backgroundColor: colors.surface, paddingHorizontal: 24, paddingTop: 32,
    width: '100%', maxWidth: 620, borderTopLeftRadius: 28, borderTopRightRadius: 28, gap: 24 },
  header: { gap: spacing.sm },
  form: { gap: spacing.lg + 2 },
  kinds: { flexDirection: 'row', padding: 4, borderRadius: radius.md, backgroundColor: colors.background },
  kind: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md - 4 },
  chosen: { backgroundColor: colors.surface },
  fieldGroup: { gap: spacing.sm },
  forgot: { fontSize: 14, color: colors.primary, fontWeight: '600' },
  link: { color: colors.primary, fontWeight: '700', fontSize: 15 },
  linkMuted: { color: colors.muted, fontWeight: '600', fontSize: 14, alignSelf: 'flex-start' },
  switch: { alignItems: 'center', paddingVertical: spacing.sm },
  addBackup: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.background },
  backupBox: { gap: spacing.md },
});

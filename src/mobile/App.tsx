import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, sessionEnded, CodeDelivery, currentSessionVersion, errorMessage, User } from './api';
import { AuthNotice, AuthScreen } from './AuthScreen';
import { CampusApp } from './CampusApp';
import { Brand, Button, EmptyState } from './components';
import { EmailVerificationScreen } from './EmailVerificationScreen';
import { colors, spacing } from './theme';
import { clearDeviceNotifications } from './pushNotifications';

function needsVerification(user: User) {
  return !user.email_verified || user.verification_status !== 'verified';
}

function Root() {
  const [user, setUser] = useState<User | null>(null);
  const [delivery, setDelivery] = useState<CodeDelivery | undefined>();
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<AuthNotice | undefined>();
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutInProgress = useRef(false);

  async function restore() {
    setStarting(true);
    setError(null);
    try { setUser(await api.restore()); }
    catch (err) {
      if (sessionEnded(err)) setAuthNotice({ tone: 'info', message: 'Oturumunun süresi doldu. Tekrar giriş yap.' });
      else setError(errorMessage(err, 'Oturum yüklenemedi.'));
    } finally { setStarting(false); }
  }

  useEffect(() => {
    void restore();
  }, []);

  useEffect(() => {
    if (user || starting || !error || loggingOut) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && !logoutInProgress.current) void restore();
    });
    return () => sub.remove();
  }, [user, starting, error, loggingOut]);

  async function reloadAccount() {
    if (logoutInProgress.current) return;
    const version = currentSessionVersion();
    setError(null);
    try { const account = await api.me(); if (!logoutInProgress.current && version === currentSessionVersion()) setUser(account); }
    catch (err) {
      if (logoutInProgress.current || version !== currentSessionVersion()) return;
      if (sessionEnded(err)) {
        setAuthNotice({ tone: 'info', message: 'Oturumun sona erdi. Lütfen tekrar giriş yap.' });
        setUser(null);
        void clearDeviceNotifications().catch(() => {});
      }
      else setError(errorMessage(err, 'Hesap bilgileri yüklenemedi.'));
    }
  }

  async function logout() {
    if (logoutInProgress.current) return;
    logoutInProgress.current = true;
    setLoggingOut(true);
    try {
      const result = await api.logout();
      setAuthNotice(result === 'success' ? undefined :
        { tone: 'warning', message: 'Bu cihazdan çıkış yaptın. Bağlantı sorunu nedeniyle sunucudaki oturumun kapatıldığı doğrulanamadı.' });
    } catch {
      setAuthNotice({ tone: 'warning', message: 'Çıkış tamamlanırken bir sorun oluştu. Tekrar giriş yapman gerekebilir.' });
    } finally {
      await clearDeviceNotifications().catch(() => {});
      setUser(null); setDelivery(undefined); setError(null); setLoggingOut(false);
      logoutInProgress.current = false;
    }
  }

  function authenticated(next: User, sent?: CodeDelivery) {
    setAuthNotice(undefined);
    setDelivery(sent);
    setUser(next);
  }

  if (starting) {
    return (
      <View style={styles.splash}>
        <Brand />
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (user && !needsVerification(user)) {
    // The campus shell draws its own header and tab bar inside the safe area.
    return <CampusApp user={user} onLogout={() => void logout()} onSessionChanged={() => void reloadAccount()} onUserChanged={setUser} loggingOut={loggingOut} />;
  }

  return (
    <SafeAreaView style={styles.safe} edges={user || error ? undefined : ['bottom', 'left', 'right']}>
      {!user && error ? <View style={styles.center}>
          <EmptyState icon="cloud-offline-outline" title="Bağlantı kurulamadı" description={error} />
          <Button label="Tekrar dene" icon="refresh" disabled={loggingOut} onPress={() => void restore()} />
          <Button label="Bu cihazdan çıkış yap" variant="ghost" loading={loggingOut} onPress={() => {
            Alert.alert('Çıkış yapılsın mı?', 'Tekrar giriş yapmak için e-posta adresin ve şifren gerekecek.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Çıkış yap', style: 'destructive', onPress: () => void logout() },
            ]);
          }} />
        </View>
        : !user ? <AuthScreen onAuthenticated={authenticated} notice={authNotice} />
        : <EmailVerificationScreen user={user} delivery={delivery} onVerified={setUser} onLogout={() => void logout()} />}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Root />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center', gap: 24 },
  safe: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, padding: spacing.xl, gap: spacing.lg, justifyContent: 'center', alignItems: 'stretch', maxWidth: 520, width: '100%', alignSelf: 'center' },
});

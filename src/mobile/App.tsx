import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, ApiError, CodeDelivery, currentSessionVersion, errorMessage, User } from './api';
import { AuthNotice, AuthScreen } from './AuthScreen';
import { CampusApp } from './CampusApp';
import { Button, EmptyState, Notice } from './components';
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
  const [showSplash, setShowSplash] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<AuthNotice | undefined>();
  const [loginSuccess, setLoginSuccess] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const logoutInProgress = useRef(false);

  async function restore() {
    setStarting(true);
    setError(null);
    try { setUser(await api.restore()); }
    catch (err) {
      if (err instanceof ApiError && err.status === 401) setAuthNotice({ tone: 'info', message: 'Oturumunun süresi doldu. Tekrar giriş yap.' });
      else setError(errorMessage(err, 'Oturum yüklenemedi.'));
    } finally { setStarting(false); }
  }

  useEffect(() => {
    void restore();
    const timer = setTimeout(() => setShowSplash(false), 1000);
    return () => clearTimeout(timer);
  }, []);

  async function reloadAccount() {
    if (logoutInProgress.current) return;
    const version = currentSessionVersion();
    setError(null);
    try { const account = await api.me(); if (!logoutInProgress.current && version === currentSessionVersion()) setUser(account); }
    catch (err) {
      if (logoutInProgress.current || version !== currentSessionVersion()) return;
      if (err instanceof ApiError && err.status === 401) {
        setAuthNotice({ tone: 'info', message: 'Oturumun sona erdi. Lütfen tekrar giriş yap.' });
        setLoginSuccess(false);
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
      setAuthNotice(result === 'success' ? { tone: 'success', message: 'Başarıyla çıkış yaptın.' } :
        { tone: 'warning', message: 'Bu cihazdan çıkış yaptın. Bağlantı sorunu nedeniyle sunucudaki oturumun kapatıldığı doğrulanamadı.' });
    } catch {
      setAuthNotice({ tone: 'warning', message: 'Çıkış tamamlanırken bir sorun oluştu. Tekrar giriş yapman gerekebilir.' });
    } finally {
      await clearDeviceNotifications().catch(() => {});
      setUser(null); setDelivery(undefined); setError(null); setLoginSuccess(false); setLoggingOut(false);
      logoutInProgress.current = false;
    }
  }

  function authenticated(next: User, sent?: CodeDelivery) {
    setAuthNotice(undefined);
    setLoginSuccess(true);
    setDelivery(sent);
    setUser(next);
  }

  if (starting || showSplash) {
    return (
      <View style={styles.splash}>
        <StatusBar style="light" />
        <Image source={require('./assets/splash.png')} style={styles.splashImage} resizeMode="cover" accessibilityLabel="Kampy" />
      </View>
    );
  }

  if (user && !needsVerification(user)) {
    // The campus shell draws its own header and tab bar inside the safe area.
    return <CampusApp user={user} onLogout={() => void logout()} onSessionChanged={() => void reloadAccount()} onUserChanged={setUser} loggingOut={loggingOut} loginSuccess={loginSuccess} />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      {!user && error ? <View style={styles.center}>
          <EmptyState icon="cloud-offline-outline" title="Bağlantı kurulamadı" description={error} />
          <Button label="Tekrar dene" icon="refresh" onPress={() => void restore()} />
          <Button label="Giriş ekranına dön" variant="ghost" onPress={() => void logout()} />
        </View>
        : !user ? <AuthScreen onAuthenticated={authenticated} notice={authNotice} />
        : <><View style={styles.verificationNotice}>{loginSuccess && <Notice tone="info">Hesabına giriş yaptın. Devam etmek için öğrenci adresini doğrula.</Notice>}</View>
          <EmailVerificationScreen user={user} delivery={delivery} onVerified={setUser} onLogout={() => void logout()} /></>}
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
  splash: { flex: 1, backgroundColor: '#213A57' },
  splashImage: { width: '100%', height: '100%' },
  safe: { flex: 1, backgroundColor: colors.background },
  verificationNotice: { paddingHorizontal: spacing.lg },
  center: { flex: 1, padding: spacing.xl, gap: spacing.lg, justifyContent: 'center', alignItems: 'stretch', maxWidth: 520, width: '100%', alignSelf: 'center' },
});

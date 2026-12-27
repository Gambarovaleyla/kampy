import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AccountSwitcher } from './AccountSwitcher';
import { api, ApiError, beforeLeaving, connection, deviceAccounts, sessionEnded, CodeDelivery, currentSessionVersion, errorMessage, User } from './api';
import { AuthNotice, AuthScreen } from './AuthScreen';
import { CampusApp } from './CampusApp';
import { Brand, Button, EmptyState } from './components';
import { accountStep } from './campusLife';
import { ClubWaitingScreen } from './ClubWaitingScreen';
import { clearDevice, openDevice, save, saved } from './device';
import { EmailVerificationScreen } from './EmailVerificationScreen';
import { colors, spacing } from './theme';
import { clearDeviceNotifications, unregisterPushDevice } from './pushNotifications';

// The phone only gets notifications of the open account. Without an answer the next account takes the phone over anyway.
beforeLeaving(() => Promise.race([unregisterPushDevice(), new Promise(resolve => setTimeout(resolve, 1500))]));

function Root() {
  const [user, setUser] = useState<User | null>(null);
  const [delivery, setDelivery] = useState<CodeDelivery | undefined>();
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<AuthNotice | undefined>();
  const [loggingOut, setLoggingOut] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [adding, setAdding] = useState(false);
  const logoutInProgress = useRef(false);

  async function restore() {
    setStarting(true);
    setError(null);
    let account: User | undefined;
    // The app can already be used while the server answers, also to sign out.
    const version = currentSessionVersion();
    try {
      const fresh = await api.restore(() => {
        openDevice(deviceAccounts().open, version);
        // The last account and feed are on the device, so nobody waits for the server to see them.
        account = saved<User>('account');
        if (account) { setUser(account); setStarting(false); }
      });
      if (version !== currentSessionVersion()) return;
      if (!fresh) clearDevice();
      setUser(fresh);
    } catch (err) {
      if (version !== currentSessionVersion()) return;
      if (sessionEnded(err)) await ended('Oturumunun süresi doldu. Tekrar giriş yap.');
      else if (!account || !(err instanceof ApiError) || (err.status && err.status < 500)) {
        setUser(null);
        setError(errorMessage(err, 'Oturum yüklenemedi.'));
      }
    } finally { if (version === currentSessionVersion()) setStarting(false); }
  }

  /** The open account is gone from this phone. Another one that is signed in here takes its place. */
  async function next(notice?: AuthNotice) {
    clearDevice();
    void clearDeviceNotifications().catch(() => {});
    setUser(null); setDelivery(undefined); setError(null);
    if (deviceAccounts().list.length) {
      if (notice) Alert.alert('Hesap kapandı', notice.message);
      await restore();
    } else {
      setAuthNotice(notice);
      setStarting(false);
    }
  }

  async function ended(message: string) {
    const { open, list } = deviceAccounts();
    const account = list.find(item => item.slot === open);
    await api.forgetAccount().catch(() => {});
    await next({ tone: 'info', message: account && list.length > 1 ? `${account.display_name} hesabının oturumu sona erdi. Hesap ekle ile tekrar giriş yapabilirsin.` : message });
  }

  async function switchTo(id: string) {
    if (logoutInProgress.current) return;
    logoutInProgress.current = true;
    // The screens of the old account are gone before its session is.
    setStarting(true);
    try {
      await api.openAccount(id);
      setUser(null); setDelivery(undefined);
      await clearDeviceNotifications().catch(() => {});
    } catch (err) { Alert.alert('Hesap açılamadı', errorMessage(err, 'Tekrar dene.')); }
    finally { logoutInProgress.current = false; }
    await restore();
  }

  useEffect(() => {
    void restore();
  }, []);

  useEffect(() => {
    if (!user) return;
    void api.rememberAccount(user).catch(() => {});
    if (accountStep(user) === 'campus') save('account', user);
  }, [user]);

  // What was shown from the device may have changed on the server in the meantime.
  const reload = useRef(reloadAccount);
  reload.current = reloadAccount;
  const signedIn = !!user;
  useEffect(() => signedIn ? connection.subscribe(() => { if (connection.isOnline()) void reload.current(); }) : undefined, [signedIn]);

  useEffect(() => {
    if (user || starting || !error || loggingOut || adding) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && !logoutInProgress.current) void restore();
    });
    return () => sub.remove();
  }, [user, starting, error, loggingOut, adding]);

  async function reloadAccount() {
    if (logoutInProgress.current) return;
    const version = currentSessionVersion();
    setError(null);
    try { const account = await api.me(); if (!logoutInProgress.current && version === currentSessionVersion()) setUser(account); }
    catch (err) {
      if (logoutInProgress.current || version !== currentSessionVersion()) return;
      if (sessionEnded(err)) await ended('Oturumun sona erdi. Lütfen tekrar giriş yap.');
      else setError(errorMessage(err, 'Hesap bilgileri yüklenemedi.'));
    }
  }

  async function logout() {
    if (logoutInProgress.current) return;
    logoutInProgress.current = true;
    setLoggingOut(true);
    let notice: AuthNotice | undefined;
    try {
      if (await api.logout() === 'local') notice = { tone: 'warning', message: 'Bu cihazdan çıkış yaptın. Bağlantı sorunu nedeniyle sunucudaki oturumun kapatıldığı doğrulanamadı.' };
    } catch {
      notice = { tone: 'warning', message: 'Çıkış tamamlanırken bir sorun oluştu. Tekrar giriş yapman gerekebilir.' };
    } finally {
      setLoggingOut(false);
      logoutInProgress.current = false;
      await next(notice);
    }
  }

  function authenticated(next: User, sent?: CodeDelivery) {
    setAuthNotice(undefined);
    openDevice(deviceAccounts().open, currentSessionVersion());
    clearDevice();
    void clearDeviceNotifications().catch(() => {});
    setAdding(false);
    setError(null);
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

  const accounts = choosing && <AccountSwitcher close={() => setChoosing(false)} onSwitch={id => void switchTo(id)} onAdd={() => setAdding(true)} />;

  if (user && !adding && accountStep(user) === 'campus') {
    // The campus shell draws its own header and tab bar inside the safe area.
    return <><CampusApp key={user.id} user={user} onAccounts={() => setChoosing(true)} onLogout={() => void logout()} onSessionChanged={() => void reloadAccount()} onUserChanged={setUser} loggingOut={loggingOut} />{accounts}</>;
  }

  return (
    <SafeAreaView style={styles.safe} edges={(user || error) && !adding ? undefined : ['bottom', 'left', 'right']}>
      {accounts}
      {!user && error && !adding ? <View style={styles.center}>
          <EmptyState icon="cloud-offline-outline" title="Bağlantı kurulamadı" description={error} />
          <Button label="Tekrar dene" icon="refresh" disabled={loggingOut} onPress={() => void restore()} />
          {deviceAccounts().list.length > 1 && <Button label="Hesap değiştir" variant="secondary" disabled={loggingOut} onPress={() => setChoosing(true)} />}
          <Button label="Bu cihazdan çıkış yap" variant="ghost" loading={loggingOut} onPress={() => {
            Alert.alert('Çıkış yapılsın mı?', 'Tekrar giriş yapmak için e-posta adresin ve şifren gerekecek.', [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Çıkış yap', style: 'destructive', onPress: () => void logout() },
            ]);
          }} />
        </View>
        : !user || adding ? <AuthScreen onAuthenticated={authenticated} notice={adding ? undefined : authNotice}
          onCancel={adding && (user || error) ? () => setAdding(false) : undefined} />
        : accountStep(user) === 'application' ? <ClubWaitingScreen key={user.id} user={user} several={deviceAccounts().list.length > 1} onAccounts={() => setChoosing(true)} onChanged={setUser} onLogout={() => void logout()} />
        : <EmailVerificationScreen key={user.id} user={user} onAccounts={deviceAccounts().list.length > 1 ? () => setChoosing(true) : undefined} delivery={delivery} onVerified={setUser} onLogout={() => void logout()} />}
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

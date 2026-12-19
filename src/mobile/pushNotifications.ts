import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api, currentSessionVersion } from './api';

const tokenKey = 'kampy.push-token.v1';
export type PushStatus = 'active' | 'disabled' | 'permission' | 'unavailable' | 'not-configured' | 'error';

function projectId(): string | undefined {
  return Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
}

function isNativeBuild(): boolean {
  return (Platform.OS === 'android' || Platform.OS === 'ios') && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
}

export async function syncPushRegistration(requestPermission = false): Promise<PushStatus> {
  const version = currentSessionVersion();
  if (!isNativeBuild()) return 'unavailable';
  const id = projectId();
  if (!id) return 'not-configured';
  try {
    const Notifications = await import('expo-notifications');
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('campus', { name: 'Kampüs', importance: Notifications.AndroidImportance.DEFAULT });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && requestPermission && permission.canAskAgain) permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) {
      if (version === currentSessionVersion()) await unregisterPushDevice();
      return 'permission';
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    const previousToken = await SecureStore.getItemAsync(tokenKey);
    if (version !== currentSessionVersion()) return 'disabled';
    await api.registerPushDevice(token, Platform.OS === 'ios' ? 'ios' : 'android');
    if (version !== currentSessionVersion()) return 'disabled';
    if (previousToken && previousToken !== token) await api.removePushDevice(previousToken);
    await SecureStore.setItemAsync(tokenKey, token);
    return 'active';
  } catch { return 'error'; }
}

export async function unregisterPushDevice(): Promise<void> {
  const version = currentSessionVersion();
  if (Platform.OS === 'web') return;
  const token = await SecureStore.getItemAsync(tokenKey);
  if (token && version === currentSessionVersion()) {
    await api.removePushDevice(token);
    await SecureStore.deleteItemAsync(tokenKey);
  }
}

export async function clearDeviceNotifications(): Promise<void> {
  if (!isNativeBuild()) return;
  const Notifications = await import('expo-notifications');
  await Notifications.dismissAllNotificationsAsync();
  await Notifications.setBadgeCountAsync(0);
  await Notifications.clearLastNotificationResponseAsync();
}

export async function subscribeToPush(onReceived: () => void, onOpened: () => void): Promise<() => void> {
  if (!isNativeBuild()) return () => {};
  const Notifications = await import('expo-notifications');
  Notifications.setNotificationHandler({ handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }) });
  const received = Notifications.addNotificationReceivedListener(onReceived);
  const opened = Notifications.addNotificationResponseReceivedListener(() => { onOpened(); void Notifications.clearLastNotificationResponseAsync(); });
  const tokenChanged = Notifications.addPushTokenListener(() => { void api.preferences().then(preferences => {
    if (preferences.campus_notifications) void syncPushRegistration();
  }).catch(() => {}); });
  const last = await Notifications.getLastNotificationResponseAsync();
  if (last) { onOpened(); await Notifications.clearLastNotificationResponseAsync(); }
  return () => { received.remove(); opened.remove(); tokenChanged.remove(); };
}

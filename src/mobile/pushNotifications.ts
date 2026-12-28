import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { api, currentSessionVersion } from './api';
import { groupKey } from './chat';
import { pushedRow, pushTarget, Target } from './notifications';
import { openChat, wantsPush } from './push';

const tokenKey = 'kampy.push-token.v1';
const askedKey = 'kampy.push-asked.v1';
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
      // Android drops a notification whose channel does not exist, so the names must match PushWorker.php.
      await Notifications.setNotificationChannelAsync('messages', { name: 'Mesajlar', importance: Notifications.AndroidImportance.HIGH });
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

/** Asks for the permission once, when messages are opened for the first time. Later it can be given in the menu. */
export async function askForPushOnce(): Promise<void> {
  if (!isNativeBuild()) return;
  try {
    if (await SecureStore.getItemAsync(askedKey) || !wantsPush(await api.preferences())) return;
    await SecureStore.setItemAsync(askedKey, '1');
    await syncPushRegistration(true);
  } catch { /* Messages work without notifications. */ }
}

/** The chat of a message notification, as in `chatKey`, or nothing for every other kind. */
function chatOf(data: unknown): string | undefined {
  const target = pushTarget(data);
  return target.to === 'chat' ? target.id : target.to === 'group' ? groupKey(target.id) : undefined;
}

/** What was read in the app does not stay in the notification list of the phone. */
async function dismiss(matches: (data: unknown) => boolean): Promise<void> {
  if (!isNativeBuild()) return;
  try {
    const Notifications = await import('expo-notifications');
    for (const { request } of await Notifications.getPresentedNotificationsAsync()) {
      if (matches(request.content.data)) await Notifications.dismissNotificationAsync(request.identifier);
    }
  } catch { /* The user can still swipe it away. */ }
}

export const dismissChatNotifications = (key: string) => dismiss(data => chatOf(data) === key);
/** One notification of the inbox, or all of them. */
export const dismissInboxNotifications = (id?: string) => dismiss(data => id ? pushedRow(data) === id : pushedRow(data) !== undefined);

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

/** `onOpened` gets where the tapped notification leads and its row in the inbox. */
export async function subscribeToPush(onReceived: () => void, onOpened: (target: Target, row?: string) => void): Promise<() => void> {
  if (!isNativeBuild()) return () => {};
  const Notifications = await import('expo-notifications');
  const open = (data: unknown) => onOpened(pushTarget(data), pushedRow(data));
  Notifications.setNotificationHandler({ handleNotification: async ({ request }) => {
    const show = !openChat.id || chatOf(request.content.data) !== openChat.id;
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
  } });
  const received = Notifications.addNotificationReceivedListener(onReceived);
  const opened = Notifications.addNotificationResponseReceivedListener(({ notification }) => { open(notification.request.content.data); void Notifications.clearLastNotificationResponseAsync(); });
  const tokenChanged = Notifications.addPushTokenListener(() => { void api.preferences().then(preferences => {
    if (wantsPush(preferences)) void syncPushRegistration();
  }).catch(() => {}); });
  const last = await Notifications.getLastNotificationResponseAsync();
  if (last) { open(last.notification.request.content.data); await Notifications.clearLastNotificationResponseAsync(); }
  return () => { received.remove(); opened.remove(); tokenChanged.remove(); };
}

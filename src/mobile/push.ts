import type { Preferences } from './api';

/** The device stays registered while at least one kind of notification is on. The server decides what it sends. */
export function wantsPush(preferences: Pick<Preferences, 'campus_notifications' | 'message_notifications'>) {
  return preferences.campus_notifications || !!preferences.message_notifications;
}

/** The chat on screen as in `chatKey`, so that its own messages do not also appear as a banner. */
export const openChat: { id?: string } = {};

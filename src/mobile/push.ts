import type { Preferences } from './api';

/** The device stays registered while at least one kind of notification is on. The server decides what it sends. */
export function wantsPush(preferences: Pick<Preferences, 'campus_notifications' | 'message_notifications'>) {
  return preferences.campus_notifications || !!preferences.message_notifications;
}

/** The sender of a message notification, or nothing for every other kind. */
export function messageSender(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const { type, user_id } = data as Record<string, unknown>;
  return type === 'message' && typeof user_id === 'string' && /^[1-9]\d{0,19}$/.test(user_id) ? user_id : undefined;
}

/** The chat on screen, so that its own messages do not also appear as a banner. */
export const openChat: { id?: string } = {};

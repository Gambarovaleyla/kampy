import type { CampusNotification, PreferenceChange, Preferences } from './api';

export const headings = ['Bugün', 'Bu hafta', 'Daha eski'] as const;

const day = (time: Date) => new Date(time.getFullYear(), time.getMonth(), time.getDate()).getTime();

/** The rows under their headings. They arrive newest first, so every heading appears at most once. */
export function inSections(items: CampusNotification[], now = new Date()) {
  const today = day(now);
  const week = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
  const place = (item: CampusNotification) => {
    const time = new Date(item.created_at).getTime();
    return time >= today ? 0 : time >= week ? 1 : 2;
  };
  return headings.map((title, index) => ({ title, data: items.filter(item => place(item) === index) }))
    .filter(section => section.data.length > 0);
}

export type InboxPage = { rows: CampusNotification[]; more: boolean; next?: string };

/**
 * Puts a new first page on top of the rows that are already shown, so that someone who scrolled down keeps their
 * place. This only works while the last new row is one of the old ones: nothing can be missing between them then.
 */
export function renewed(old: InboxPage | null, fresh: InboxPage): InboxPage {
  const last = fresh.rows[fresh.rows.length - 1];
  const at = old && last && fresh.more ? old.rows.findIndex(row => row.id === last.id && row.created_at === last.created_at) : -1;
  if (!old || at < 0) return fresh;
  const known = new Set(fresh.rows.map(row => row.id));
  return { rows: [...fresh.rows, ...old.rows.slice(at + 1).filter(row => !known.has(row.id))], more: old.more, next: old.next };
}

/** The next page. A row that moved up in the meantime is already on screen. */
export function extended(old: InboxPage, next: InboxPage): InboxPage {
  const known = new Set(old.rows.map(row => row.id));
  return { ...next, rows: [...old.rows, ...next.rows.filter(row => !known.has(row.id))] };
}

export type Target = { to: 'post'; id: string; comment?: string } | { to: 'profile'; id?: string } | { to: 'feed' } | { to: 'activities'; /** The comments of this event. */ talk?: { id: string; comment?: string } } | { to: 'club'; id: string; requests?: boolean } | { to: 'chat'; id: string } | { to: 'group'; id: string } | { to: 'inbox' };

/** These lead to the page of the club. */
const clubTypes = ['club_role', 'club_request', 'club_member'];
const clubTarget = (id: string, type: string): Target => type === 'club_request'
  ? { to: 'club', id, requests: true } : { to: 'club', id };

const eventTypes = ['event_joined', 'event_changed', 'event_cancelled'];
const talkTypes = ['event_comment', 'event_reply'];

/** The settings as they will be after a change, to show them before the server answers. */
export function withPreferences(old: Preferences, { notifications, pause_hours, ...rest }: PreferenceChange, now = Date.now()): Preferences {
  return { ...old, ...rest, ...(notifications && old.notifications ? { notifications: { ...old.notifications, ...notifications } } : {}),
    ...(pause_hours === undefined ? {} : { paused_until: pause_hours ? new Date(now + pause_hours * 3600000).toISOString() : null }) };
}

/** Where a row of the inbox leads. Several new followers lead to the own profile, which lists them. */
export function rowTarget(item: CampusNotification): Target {
  if (item.type === 'follow') return { to: 'profile', id: item.total === 1 ? item.people?.[0]?.id : undefined };
  if (clubTypes.includes(item.type) && item.club_id) return clubTarget(item.club_id, item.type);
  if (eventTypes.includes(item.type)) return { to: 'activities' };
  if (talkTypes.includes(item.type)) return { to: 'activities', talk: item.activity_id ? { id: item.activity_id, comment: item.comment_id ?? undefined } : undefined };
  if (item.type === 'campus_post') return { to: 'feed' };
  return item.post_id ? { to: 'post', id: item.post_id, comment: item.comment_id ?? undefined } : { to: 'inbox' };
}

const id = (value: unknown) => typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) ? value : undefined;

/** Where a tapped push notification leads. Anything unknown opens the inbox. */
export function pushTarget(data: unknown): Target {
  if (!data || typeof data !== 'object') return { to: 'inbox' };
  const { type, ...values } = data as Record<string, unknown>;
  const user = id(values.user_id);
  const post = id(values.post_id);
  if (type === 'message' && user) return { to: 'chat', id: user };
  if (type === 'campus_digest') return { to: 'feed' };
  if (type === 'activity' || eventTypes.includes(String(type))) return { to: 'activities' };
  const event = id(values.activity_id);
  if (talkTypes.includes(String(type))) return { to: 'activities', talk: event ? { id: event, comment: id(values.comment_id) } : undefined };
  if (type === 'follow') return { to: 'profile', id: user };
  const club = id(values.club_id);
  if (club && type === 'group') return { to: 'group', id: club };
  if (club && clubTypes.includes(String(type))) return clubTarget(club, String(type));
  return post ? { to: 'post', id: post, comment: id(values.comment_id) } : { to: 'inbox' };
}

/** The inbox row behind a push notification. */
export function pushedRow(data: unknown): string | undefined {
  return data && typeof data === 'object' ? id((data as Record<string, unknown>).notification_id) : undefined;
}

/** "15.30’a kadar" needs the right ending for every number, so the time stands in front of a plain word. */
export function pausedText(until: string, now = new Date()): string {
  const end = new Date(until);
  const clock = end.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return (day(end) === day(now) ? 'Bugün ' : day(end) === day(new Date(now.getTime() + 86400000)) ? 'Yarın ' : '') + clock + ' itibarıyla açılır';
}

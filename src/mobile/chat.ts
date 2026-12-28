import type { ChatTo, ChatWith, Conversation, GroupChat, Message } from './api';

/** Ids can be larger than a JavaScript number. */
export function newerId(a: string, b: string) {
  return a.length === b.length ? a > b : a.length > b.length;
}

const emptied = <T extends Omit<Message, 'post' | 'event' | 'reply_to'>>(row: T): T =>
  ({ ...row, body: null, image_key: null, post_id: null, post: null, activity_id: null, event: null, removed: true });

/** A deleted message is also emptied where someone answered it. */
export function withRemoved(rows: Message[], id: string): Message[] {
  return rows.map(row => row.id === id ? { ...emptied(row), reply_to: null } : row.reply_to?.id === id ? { ...row, reply_to: emptied(row.reply_to) } : row);
}

/** Takes a deletion back that could not be saved. Messages that arrived since then stay. */
export function withRestored(rows: Message[], before: Message[], id: string): Message[] {
  return rows.map(row => row.id === id || row.reply_to?.id === id ? before.find(old => old.id === row.id) ?? row : row);
}

/** One line about a message, for the list of chats and for answers. */
export function summary(row: Pick<Message, 'body' | 'removed' | 'image_key' | 'post_id' | 'activity_id'>) {
  return row.removed ? 'Mesaj silindi' : row.body || (row.image_key ? 'Fotoğraf' : row.post_id ? 'Gönderi' : row.activity_id ? 'Etkinlik' : '');
}

/** Only the newest message can say it: an answer already shows that everything before was read. */
export function seen(rows: Message[], readId?: string) {
  return !!readId && !!rows[0]?.mine && !rows[0].removed && !newerId(rows[0].id, readId);
}

/**
 * Puts the newest page into the rows on screen, newest first. A message sent while the page was on its way stays,
 * and so does a deletion. When the page does not reach the old rows, they are dropped so that no gap can hide messages.
 */
export function mergeMessages(old: Message[], page: Message[], more: boolean): Message[] {
  if (!page.length || !old.length) return page.length ? page : old;
  const first = page[0].id;
  const last = page[page.length - 1].id;
  const removed = new Set(old.filter(row => row.removed).map(row => row.id));
  const fresh = page.map(row => removed.has(row.id) ? emptied(row) : row);
  const sent = old.filter(row => newerId(row.id, first));
  if (more && !old.some(row => !newerId(last, row.id))) return fresh;
  return [...sent, ...fresh, ...old.filter(row => newerId(last, row.id))];
}

/** Tells chats apart. A club and a student can have the same id. */
export const chatKey = ({ person, club }: ChatWith) => club ? groupKey(club.id) : person.id;
export const groupKey = (club: string) => 'club:' + club;
export const chatTo = ({ person, club }: ChatWith): ChatTo => club ? { club_id: club.id } : { user_id: person.id };

export type ChatRow = { key: string; with: ChatWith; name: string; imageKey?: string | null; text: string; at: string; unread: number; muted: boolean };

/** Groups and people in one list, the latest first. A group without messages stands where the reader joined it. */
export function chatRows(groups: GroupChat[], chats: Conversation[]): ChatRow[] {
  return [...groups.map(({ club, last, unread_count, muted, joined_at }): ChatRow => ({ key: groupKey(club.id), with: { club }, name: club.name, imageKey: club.image_key,
    text: last ? (last.mine ? 'Sen: ' : last.sender ? last.sender.display_name + ': ' : '') + summary(last) : 'Üyeler burada yazışır',
    at: last?.created_at ?? joined_at, unread: unread_count, muted })),
  ...chats.map(({ person, last, unread_count, muted }): ChatRow => ({ key: person.id, with: { person }, name: person.display_name, imageKey: person.avatar_key,
    text: (last.mine ? 'Sen: ' : '') + summary(last), at: last.created_at, unread: unread_count, muted: !!muted }))]
    .sort((a, b) => a.at === b.at ? 0 : a.at < b.at ? 1 : -1);
}

/** The first page is always right; chats loaded further down stay below it. */
export function mergeChats(old: Conversation[], page: Conversation[], more: boolean): Conversation[] {
  if (!more) return page;
  const last = page[page.length - 1].last.id;
  return [...page, ...old.filter(row => newerId(last, row.last.id) && !page.some(item => item.person.id === row.person.id))];
}

export function dayLabel(iso: string, now = new Date()) {
  const date = new Date(iso);
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86400000);
  if (days <= 0) return 'Bugün';
  if (days === 1) return 'Dün';
  return date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

const sameWriter = (a: Message, b: Message) => a.mine === b.mine && a.sender?.id === b.sender?.id;

/** In a group the name stands once above messages that one person wrote in a row on one day. */
export function startsGroup(row: Message, older?: Message) {
  return !older || !sameWriter(row, older) || dayLabel(row.created_at) !== dayLabel(older.created_at);
}

/** The time is shown once below messages that one person wrote shortly after each other. */
export function endsGroup(row: Message, newer?: Message) {
  return !newer || !sameWriter(row, newer) || new Date(newer.created_at).getTime() - new Date(row.created_at).getTime() >= 300000;
}

/** Quick while people are writing, slower in a quiet chat: a whole campus may share one network address. */
export function pollDelay(quiet: number) {
  return quiet < 30000 ? 4000 : quiet < 120000 ? 8000 : 15000;
}

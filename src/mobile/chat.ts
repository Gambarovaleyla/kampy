import type { Conversation, Message } from './api';

/** Ids can be larger than a JavaScript number. */
export function newerId(a: string, b: string) {
  return a.length === b.length ? a > b : a.length > b.length;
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
  const fresh = page.map(row => removed.has(row.id) ? { ...row, body: null, removed: true } : row);
  const sent = old.filter(row => newerId(row.id, first));
  if (more && !old.some(row => !newerId(last, row.id))) return fresh;
  return [...sent, ...fresh, ...old.filter(row => newerId(last, row.id))];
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

/** The time is shown once below messages that one person wrote shortly after each other. */
export function endsGroup(row: Message, newer?: Message) {
  return !newer || newer.mine !== row.mine || new Date(newer.created_at).getTime() - new Date(row.created_at).getTime() >= 300000;
}

/** Quick while people are writing, slower in a quiet chat: a whole campus may share one network address. */
export function pollDelay(quiet: number) {
  return quiet < 30000 ? 4000 : quiet < 120000 ? 8000 : 15000;
}

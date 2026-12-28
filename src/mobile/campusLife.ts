import type { Activity, Club, ClubDraft, ClubRole, Listing, University, User } from './api';

export const roleLabels: Record<ClubRole, string> = { president: 'Kulüp hesabı', manager: 'Yönetici', editor: 'Editör' };
export const roleNotes: Record<Exclude<ClubRole, 'president'>, string> = {
  manager: 'Sayfayı düzenler, duyuru ve etkinlik paylaşır.', editor: 'Yalnızca duyuru ve etkinlik paylaşır.',
};

/** What stands beside someone in the list of a group. Nothing for a member. */
export const groupRole = (role: ClubRole | null) => role ? roleLabels[role] : undefined;

/** Who may change the page and take down what the team wrote. Everyone in the team may publish. */
export const managesPage = (role?: ClubRole | null) => role === 'president' || role === 'manager';

/** How many requests wait for this person. An editor cannot answer them. */
export const waitingRequests = (club: { role?: ClubRole | null; requests?: number }) => managesPage(club.role) ? club.requests ?? 0 : 0;

/** Who is in the group chat of the club. */
export const canChat = (club: Club) => !!club.role || club.membership === 'member';

export function clubDraftProblem(draft: ClubDraft) {
  if (draft.name.trim().length < 3) return 'Kulüp adı en az 3 karakter olmalı.';
  if (!draft.description.trim()) return 'Kulübünü kısaca tanıt.';
  if (!draft.note.trim()) return 'Kulübü nereden doğrulayabileceğimizi yaz.';
}

export const isClub = (user: Pick<User, 'account_type'>) => user.account_type === 'club';

/** The club of a club account as its forms need it. Announcements can be limited to its members. */
export function accountClub(user: Pick<User, 'account_type' | 'club'>): Club | undefined {
  if (!isClub(user) || !user.club) return;
  const { id, name, description } = user.club;
  return { id, name, description, following: false, followers: 0, mine: true, role: 'president', membership: null };
}

/** What someone who is signed in sees: the campus, the code for the e-mail, or for a club its application. */
export function accountStep(user: Pick<User, 'account_type' | 'club' | 'email_verified' | 'verification_status'>): 'campus' | 'code' | 'application' {
  if (!user.email_verified) return 'code';
  if (isClub(user)) return user.club?.state === 'open' && user.verification_status === 'verified' ? 'campus' : 'application';
  return user.verification_status === 'verified' ? 'campus' : 'code';
}

/** "Istanbul" and "universite" find the Turkish spelling too. */
const plain = (text: string) => text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');

/** Every word has to start a word of the name, the short name or the city. */
export function findUniversities(rows: University[], query: string) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return rows.filter(row => {
    const parts = plain([row.name, row.short_name, row.city].filter(Boolean).join(' ')).split(/\s+/);
    return words.every(word => parts.some(part => part.startsWith(word)));
  });
}

export const eventCategories = {
  social: 'Sosyalleşme', sports: 'Spor', gaming: 'Oyun', education: 'Eğitim', entertainment: 'Eğlence',
  travel: 'Gezi', software: 'Yazılım', 'board-games': 'Masa oyunları', hobbies: 'Hobi', food: 'Yemek',
};

export function startTime(value: string) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return;
  const [day, month, year, hour, minute] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day ||
      date.getHours() !== hour || date.getMinutes() !== minute) return;
  return date.toISOString().replace('.000Z', 'Z');
}

export function priceInKurus(value: string) {
  if (!/^\d{1,8}([.,]\d{1,2})?$/.test(value)) return;
  const amount = Math.round(Number(value.replace(',', '.')) * 100);
  return amount > 0 && amount <= 4294967295 ? amount : undefined;
}

/** An event has no end of its own. The server shows it this long after it began. */
const EVENT_HOURS = 6;
export const hasBegun = (event: Pick<Activity, 'starts_at'>, now = Date.now()) => new Date(event.starts_at).getTime() <= now;
export const isGone = (event: Pick<Activity, 'starts_at'>, now = Date.now()) => hasBegun(event, now - EVENT_HOURS * 3600000);

export function participationAction(event: Pick<Activity, 'capacity' | 'participant_count' | 'participation'>) {
  if (event.participation === 'waitlisted') return { join: false, label: 'Bekleme listesinden ayrıl' };
  if (event.participation === 'joined') return { join: false, label: 'Katılımdan vazgeç' };
  return { join: true, label: event.capacity !== null && event.participant_count >= event.capacity ? 'Bekleme listesine gir' : 'Katıl' };
}

/** An event after a tap on its button. Safe to repeat. `told` is the answer of the server, which knows whether a seat was left. */
export function withParticipation<T extends Pick<Activity, 'capacity' | 'participant_count' | 'participation'>>(event: T, join: boolean, told?: Activity['participation']): T {
  const now = event.participation;
  const inside = now === 'joined' || now === 'waitlisted';
  const next = told !== undefined ? told : join === inside ? now : !join ? null
    : event.capacity !== null && event.participant_count >= event.capacity ? 'waitlisted' : 'joined';
  if (next === now) return event;
  return { ...event, participation: next, participant_count: Math.max(0, event.participant_count + Number(next === 'joined') - Number(now === 'joined')) };
}

/** Safe to repeat. */
export function withClubFollow<T extends Pick<Club, 'following' | 'followers'>>(club: T, following: boolean): T {
  return club.following === following ? club : { ...club, following, followers: Math.max(0, club.followers + (following ? 1 : -1)) };
}

export type EventLook = { icon: 'people' | 'football' | 'game-controller' | 'school' | 'musical-notes' | 'airplane' | 'code-slash' | 'dice' | 'color-palette' | 'pizza' | 'sparkles'; from: string; to: string };
/** Every category has its own colours, dark enough for white text. None is the blue of the buttons. */
const looks: Record<string, EventLook> = {
  social: { icon: 'people', from: '#D9415D', to: '#7B1FA2' }, sports: { icon: 'football', from: '#0B8457', to: '#064E3B' },
  gaming: { icon: 'game-controller', from: '#7C3AED', to: '#3B0F8C' }, education: { icon: 'school', from: '#A85507', to: '#6B2710' },
  entertainment: { icon: 'musical-notes', from: '#D61F7A', to: '#5B1287' }, travel: { icon: 'airplane', from: '#0F766E', to: '#123F4A' },
  software: { icon: 'code-slash', from: '#3F4C63', to: '#111827' }, 'board-games': { icon: 'dice', from: '#BF3F0C', to: '#6F1414' },
  hobbies: { icon: 'color-palette', from: '#6D28D9', to: '#B31462' }, food: { icon: 'pizza', from: '#D62246', to: '#8A3208' },
};

/** The server sends the name of a category, the form knows its key. */
export function eventLook(category: string): EventLook {
  const key = Object.entries(eventCategories).find(([id, name]) => id === category || name === category)?.[0];
  return looks[key ?? ''] ?? { icon: 'sparkles', from: '#4A4E8F', to: '#24153F' };
}

const midnight = (time: Date, days = 0) => new Date(time.getFullYear(), time.getMonth(), time.getDate() + days);

export function dayTitle(day: Date, now = new Date()) {
  if (midnight(day).getTime() === midnight(now).getTime()) return 'Bugün';
  if (midnight(day).getTime() === midnight(now, 1).getTime()) return 'Yarın';
  return day.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long', ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/** The events under the day they start on. They arrive in order, so each day appears once. */
export function byDay<T extends Pick<Activity, 'starts_at'>>(events: T[], now = new Date()) {
  const days: { title: string; data: T[] }[] = [];
  for (const event of events) {
    const title = dayTitle(new Date(event.starts_at), now);
    if (days[days.length - 1]?.title === title) days[days.length - 1].data.push(event);
    else days.push({ title, data: [event] });
  }
  return days;
}

/** The events someone takes part in and those they manage. One can be both. */
export function ownEvents<T extends Pick<Activity, 'participation' | 'can_edit'>>(events: T[]) {
  return [
    { title: 'Katıldıkların', data: events.filter(event => event.participation === 'joined' || event.participation === 'waitlisted') },
    { title: 'Düzenlediklerin', data: events.filter(event => event.can_edit) },
  ].filter(part => part.data.length);
}

const price = (kurus: number) => (kurus / 100).toLocaleString('tr-TR', { minimumFractionDigits: kurus % 100 ? 2 : 0 }) + ' ₺';

/** The facts of an offer with their names, in the order they are shown. */
export function offerFacts(item: Pick<Listing, 'price_kurus' | 'item_condition' | 'course_code'>) {
  const facts: [name: string, value: string | null | undefined][] = [
    ['Fiyat', item.price_kurus ? price(item.price_kurus) : null], ['Durum', item.item_condition], ['Ders', item.course_code],
  ];
  return facts.filter((fact): fact is [string, string] => !!fact[1]);
}

export const eventTimes = { all: 'Tüm günler', today: 'Bugün', week: 'Bu hafta', weekend: 'Hafta sonu' };
export type EventFilter = { time: keyof typeof eventTimes; category?: string };

export function matchesFilter(event: Pick<Activity, 'starts_at' | 'category'>, filter: EventFilter, now = new Date()) {
  if (filter.category && event.category !== filter.category) return false;
  if (filter.time === 'all') return true;
  const start = new Date(event.starts_at);
  const monday = midnight(now, 7 - (now.getDay() + 6) % 7);
  if (filter.time === 'today') return start < midnight(now, 1);
  return start < monday && (filter.time === 'week' || start >= midnight(monday, -2));
}

/** The days of a month in rows of seven, Monday first. Days of other months are empty. */
export function monthDays(year: number, month: number): (number | null)[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return cells;
}

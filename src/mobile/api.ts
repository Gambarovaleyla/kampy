import { fetch as fetchBytes } from 'expo/fetch';
import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { Accounts, readAccounts, slotFor, withAccount, withoutSlot } from './accounts';
import type { Category, ItemStatus, QuestionState } from './categories';
import { createConnection } from './connection';
import { apiUrl as baseUrl } from './links';
import type { PhotoSize } from './profileTools';

const storageKey = 'kampy.session.v1';
const accountsKey = 'kampy.accounts.v1';
/** The first slot has the key from before there could be several accounts. */
const slotKey = (slot: number) => slot ? `${storageKey}.${slot}` : storageKey;

export type StudentStatus = 'pending' | 'verified' | 'rejected' | 'expired';
export type User = {
  id: string;
  email: string;
  backup_email: string | null;
  pending_backup_email: string | null;
  display_name: string;
  username: string | null;
  bio: string | null;
  avatar_key: string | null;
  cover_key: string | null;
  department_name: string | null;
  study_year: number | null;
  university_id: number;
  university_name: string;
  university_short_name: string;
  email_verified: boolean;
  verification_status: StudentStatus;
  /** Missing on servers without club accounts. */
  account_type?: 'student' | 'club';
  /** Only a club account has one: its application, which becomes the page once it is `open`. */
  club?: ClubStatus | null;
  /** Runs Kampy and sees the reports in the profile. Missing on older servers. */
  admin?: boolean;
};
export type ReportKind = 'user' | 'post' | 'comment' | 'message' | 'activity' | 'listing' | 'club';
export type ReportAction = 'remove' | 'suspend' | 'restore' | 'dismiss';
/** Everything reported about one thing. `gone` when nobody sees it any more. */
export type ReportedItem = {
  id: string; type: ReportKind; total: number; status: 'pending' | 'reviewing' | 'resolved' | 'dismissed'; created_at: string | null;
  title: string | null; body: string | null; images: string[]; gone: boolean;
  owner: { id: string; display_name: string; username: string | null; avatar_key: string | null; university: string | null; suspended: boolean; club: boolean } | null;
  reasons: { reason: string; display_name: string; username: string | null }[];
};
export type FeedbackItem = { id: string; feedback: FeedbackType; message: string; created_at: string; display_name: string; username: string | null; email: string };
export type Session = { access_token: string; refresh_token: string; expires_at: number };
export type Preferences = {
  campus_notifications: boolean;
  /** Missing on servers that do not send it yet. */
  message_notifications?: boolean;
  watch_own_posts: boolean;
  comment_audience: Audience;
  mention_audience: 'everyone' | 'following' | 'closed';
  repost_audience: 'everyone' | 'followers' | 'closed';
  quote_audience: 'everyone' | 'followers' | 'closed';
  /** Missing on servers that do not send it yet. */
  message_audience?: 'everyone' | 'following' | 'closed';
  /** From here on missing on servers without named notifications. */
  notifications?: Record<NotificationKind, NotificationAudience>;
  campus_digest?: boolean;
  quiet_nights?: boolean;
  paused_until?: string | null;
};
export type NotificationKind = 'likes' | 'comments' | 'replies' | 'mentions' | 'follows' | 'shares' | 'answers' | 'clubs';
export type NotificationAudience = 'everyone' | 'following' | 'off';
export type PreferenceChange = Partial<Omit<Preferences, 'notifications' | 'paused_until'>> & {
  notifications?: Partial<Record<NotificationKind, NotificationAudience>>; pause_hours?: 0 | 1 | 8 | 24;
};
export type Message = { id: string; mine: boolean; body: string | null; removed: boolean; created_at: string;
  /** Who wrote it, in a group only. */
  sender?: Pick<Person, 'id' | 'display_name' | 'avatar_key'>;
  /** From here on missing on servers that only know text. */
  image_key?: string | null; post_id?: string | null;
  /** Null although there is a `post_id`: the post is gone, or not for this reader. */
  post?: Post['source']; reply_to?: Omit<Message, 'post' | 'event' | 'reply_to'> | null;
  /** The same for an event. Missing on servers that only send posts. */
  activity_id?: string | null; event?: Pick<Activity, 'id' | 'title' | 'starts_at' | 'category' | 'organizer'> | null };
/** What a message can show besides its text. */
export type Shared = { post_id: string } | { activity_id: string };
export type MessageExtras = { image?: string; reply_to?: string } & Partial<{ post_id: string; activity_id: string }>;
export type Conversation = { person: Person; last: Message; unread_count: number; /** Missing on servers without muting. */ muted?: boolean };
/** A club as the name of its group. */
export type ClubGroup = { id: string; name: string; image_key: string | null };
export type GroupChat = { club: ClubGroup; /** Null until someone writes. */ last: Message | null; unread_count: number; muted: boolean; joined_at: string };
/** One student, or the group of a club. */
export type ChatWith = { person: Person; club?: undefined } | { club: ClubGroup; person?: undefined };
/** How the server is told about it. */
export type ChatTo = { user_id: string } | { club_id: string };
/** How long a chat stays silent: hours, null without an end, 0 to hear from it again. */
export type MuteHours = 0 | 8 | 168 | null;
export type Collection = { id: string; name: string; /** The newest photo in it. */ image_key: string | null; /** Whether it holds the post that was asked about. */ added: boolean };
export type FeedbackType = 'suggestion' | 'complaint' | 'bug' | 'support';
export type Feedback = { id: string; type: FeedbackType; message: string; created_at: string };
export type FAQ = { question: string; answer: string };
export type CampusNotification = {
  post_id?: string | null; activity_id?: string | null; id: string; type: string; title: string; body: string; read: boolean; created_at: string;
  /** Missing on servers without named notifications. `people` holds the newest three of `total`. */
  /** The club that the notification speaks for. */
  club_id?: string | null;
  names?: string; action?: string; people?: Person[]; total?: number; comment_id?: string | null; excerpt?: string; image_key?: string | null;
};
/** Who follows the reader and is not followed back yet. `people` holds the newest two of `total`. */
export type FollowRequests = { total: number; people: Person[]; names: string; unread: boolean };
/** `requests` comes with the first page only. Older servers and clubs have none, and older servers put new followers between the rows. */
export type NotificationInbox = { notifications: CampusNotification[]; unread_count: number; has_more?: boolean; next_cursor?: string | null; requests?: FollowRequests };
export type Person = Pick<User, 'id' | 'display_name' | 'username' | 'avatar_key'>;
export type PeopleList = 'followers' | 'following' | 'blocked';
export type PostView = 'posts' | 'saved' | 'liked' | 'archive';
/** What is commented on, or whose comments these are. */
export type CommentTarget = { author: string } | { post_id: string } | { activity_id: string };
export type Reply = Omit<Person, 'id'> & {
  mentions?: Record<string, string>;
  /** Missing on servers that do not send it yet. */
  post_author?: Pick<Person, 'id' | 'display_name' | 'username'>;
  parent: { id: string; display_name: string; body: string } | null;
  edited_at: string | null; is_post_author: boolean; pinned: boolean; accepted?: boolean; liked: boolean; like_count: number;
  /** The comment this answer stands under, null for one that starts a thread. Missing on servers without threads, which send one list. */
  root_id?: string | null;
  /** The answers under it. Only for the top of a thread. */
  reply_count?: number;
  /** Empty for a comment of an event. */
  id: string; author_id: string; post_id: string; original: string; body: string; created_at: string };
export type SocialProfile = Person & Pick<User, 'bio' | 'cover_key' | 'department_name' | 'study_year'> & {
  post_count: number; follower_count: number; following_count: number; following: boolean;
  /** This is the account of a club, whose page is shown instead. */
  club_id?: string | null;
};
export type Timeline = {
  /** The filter of this list. Missing on servers without categories. */
  category?: Category | null; state?: QuestionState | null;
  /** The post whose quotes these are. Older servers ignore the question and leave this out. */
  quotes?: string | null;
  /** The hours that can be chosen for a new post. Missing on servers without timed posts. */
  durations?: number[];
  /** Who can be chosen to see a post. Missing on servers where everyone sees it. */
  visibilities?: Visibility[];
  /** The place of this list, null in other lists. Missing on servers without places. */
  place?: string | null;
  /** Only in the feed of the whole campus: the upcoming events and the open offers published between its posts. Missing on older servers. */
  events?: Activity[]; listings?: Listing[];
  /** Only in the shuffled feed: the keys of all rows, as they follow each other. */
  order?: string[];
  view: PostView; posts: Post[]; profile: SocialProfile | null; has_more: boolean };
/** One order of the feed of the campus. The posts in `skip` were seen a moment ago and come last. */
export type Mix = { seed: string; skip: string[] };
export type LikeTarget = { post_id: string } | { comment_id: string };
export type Audience = 'everyone' | 'following' | 'followers' | 'mentioned' | 'closed';
/** Who sees a post. */
export type Visibility = 'everyone' | 'followers' | 'me';
export type FoundPerson = Person & Pick<User, 'department_name'> & { following: boolean };
export type FoundTag = { tag: string; post_count: number };
export type Found = { people: FoundPerson[]; tags: FoundTag[] };
/** `listed` is false for a suggestion that too few students used yet. */
export type CampusPlace = { id: string; name: string; kind: string; campus: string | null; listed: boolean;
  address: string | null; /** Where the building stands. */ latitude: number | null; longitude: number | null } & OnAppleMap;
/** Missing on servers without Apple's map. `map_id` marks a place that Apple found, `map_image` is there when it was asked for. */
export type OnAppleMap = { map_id?: string | null; map_image?: string | null };
/** A result of the map search. The token adds it; `distance` is in metres from the campus. */
export type MapPlace = { name: string; kind: string; address: string | null; latitude: number; longitude: number; distance: number | null; token: string } & OnAppleMap;
/** `map_image` shows all the results. */
export type MapResults = { places: MapPlace[]; source?: 'apple' | 'osm'; map_image?: string | null };
export type PlacePage = CampusPlace & { post_count: number };
export type FoundPlaces = { recent: CampusPlace[]; places: CampusPlace[] };
export type Suggestion = { value: string; label: string | number };
export type Post = {
  location: string | null;
  /** The place page behind `location`. Null when the name is only text. */
  place_id?: string | null; mentions: Record<string, string>; watching: boolean; audience: Audience; can_reply: boolean;
  can_repost: boolean; can_quote: boolean; repost_count: number; reposted: boolean; is_repost: boolean; has_source: boolean;
  source: Pick<Post, 'id' | 'body' | 'display_name' | 'username' | 'image_key' | 'reported'> | null;
  /** Set here and not by the server: the reader just reported it, and it is hidden until the next load leaves it out. */
  reported?: boolean;
  /** Missing on servers without categories. `item_status` belongs to lost items only. */
  category?: Category; solved?: boolean; item_status?: ItemStatus | null;
  /** How many of `repost_count` are quotes. Missing on servers that cannot list them. */
  quote_count?: number;
  /** When a timed post disappears. Missing on servers without timed posts. */
  expires_at?: string | null;
  /** The club this post speaks for, whose name and logo it carries. `role` and `by`, the author, are only there for its team. */
  club?: { id: string; role: ClubRole | null; /** The student of the team who wrote it. */ by: string | null; /** Missing on servers that name the writer only to the team. */ by_id?: string | null } | null;
  /** Only the members and the team of the club see it. */
  members_only?: boolean;
  /** Missing on servers where everyone sees every post. */
  visible_to?: Visibility;
  /** Only on reposts, and missing on servers that do not send it yet. */
  original?: Post | null;
  image_keys: string[]; comment_count: number; comments_closed: boolean; archived: boolean; edited_at: string | null; avatar_key: string | null; image_key: string | null; saved: boolean; pinned: boolean;
  id: string; author_id: string; username: string | null; liked: boolean; like_count: number; body: string | null; created_at: string; display_name: string };
export type Activity = {
  id: string; title: string; description: string; starts_at: string; location: string | null;
  organizer: string; participation: 'joined' | 'waitlisted' | 'pending' | 'left' | null; join_mode: 'open' | 'approval' | /** Not for this reader, who made it or uses the account of a club. */ 'closed';
  /** The place on the map behind `location`. Null when the name is only text. */
  place_id?: string | null;
  category: string; capacity: number | null; participant_count: number; club_id?: string | null; members_only?: boolean;
  /** How many of them the reader follows. Missing on servers that do not tell who comes. */
  following_count?: number;
  /** Missing on servers without comments for events. */
  comment_count?: number;
  /** Missing on servers that cannot send an event in a message. */
  can_send?: boolean;
  /** Missing on servers without editing. */
  can_edit?: boolean;
  /** Missing on servers that keep the events out of the feed. */
  created_at?: string;
};
export type ClubRole = 'president' | 'manager' | 'editor';
/** `role` is missing on servers without club pages. */
export type Club = { id: string; name: string; description: string; following: boolean; followers: number; mine: boolean; logo_key?: string | null; cover_key?: string | null; role?: ClubRole | null;
  /** Missing on servers without memberships. The club accepts a member, while anyone may follow. */
  membership?: 'pending' | 'member' | null };
export type ClubPage = Club & { /** Only for the team itself. */ team?: (Person & { role: ClubRole })[]; requests?: number;
  /** Announcements the reader may see, and members. Older servers count neither for students. */ posts?: number; members?: number };
/** Someone in the group of a club. Members see its managers, only the team sees its editors. */
export type GroupPerson = Person & { role: ClubRole | null };
export type GroupPage = { group: ClubGroup & { members: number; /** The photo the managers chose. Without one `image_key` is the logo. */ photo_key: string | null; can_edit: boolean };
  people: GroupPerson[]; has_more: boolean };
export type ClubChange = { description: string; logo?: string | null; cover?: string | null };
export type ClubDraft = { name: string; description: string; note: string };
export type ClubStatus = ClubDraft & { id: string; state: 'pending' | 'rejected' | 'open'; reason: string | null };
export type BoardKind = 'market' | 'study' | 'lost_found';
export type Listing = Omit<Person, 'id'> & { id: string; author_id: string; title?: string; description: string; price_kurus?: number | null;
  course_code?: string | null; item_status?: ItemStatus; image_key?: string | null; item_condition?: string | null;
  /** Missing for lost items, which are posts. */
  created_at?: string };
export type ActivityDraft = Pick<Activity, 'title' | 'description' | 'category' | 'starts_at' | 'location' | 'capacity'> & { place_id?: string; club_id?: string; members_only?: boolean };
type AuthResult = { user: User; session: Session };

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string, public readonly retryAfter: number | null = null) {
    super(message);
  }
}

export type University = { id: number; name: string; short_name: string; city: string | null };
/** Whether the sign-up already sent the first student e-mail code, and when "resend" becomes available. */
export type CodeDelivery = { sent: boolean; resend_after: number };

type LocalSession = Session & { rotation_id?: string };
let session: LocalSession | null = null;
let accounts: Accounts = { open: 0, list: [] };
let leaving: () => Promise<unknown> = async () => {};
let restoration: Promise<User | null> | null = null;
let storageQueue = Promise.resolve();
let refreshPromise: Promise<AuthResult> | null = null;
let sessionVersion = 0;
let photosInJson = false;
let categorized = false;
let durations: number[] = [];
let placed = false;
let limited = false;
// How far the clock of this phone is off, so that a timed post does not vanish early or late on it.
let clockOffset = 0;
export const serverNow = () => Date.now() + clockOffset;

export function currentSessionVersion(): number { return sessionVersion; }

/** The accounts on this phone and the slot of the open one. */
export const deviceAccounts = () => accounts;

/** Runs with the session of the open account, just before another one takes its place. */
export function beforeLeaving(run: () => Promise<unknown>) { leaving = run; }

export function sessionEnded(error: unknown): boolean {
  return !session && error instanceof ApiError && error.status === 401 && error.code === 'invalid_session';
}

/** Browsers keep nothing after the page closes. */
const memory = new Map<string, string>();
const web = Platform.OS === 'web';

function write(key: string, value: object | null): Promise<void> {
  const json = value && JSON.stringify(value);
  if (web) {
    if (json) memory.set(key, json);
    else memory.delete(key);
    return Promise.resolve();
  }
  const task = storageQueue.then(() => json ? SecureStore.setItemAsync(key, json) : SecureStore.deleteItemAsync(key));
  storageQueue = task.catch(() => {});
  return task;
}

async function readSession(slot: number): Promise<LocalSession | null> {
  const json = web ? memory.get(slotKey(slot)) : await SecureStore.getItemAsync(slotKey(slot));
  try {
    const value = JSON.parse(json ?? 'null') as LocalSession | null;
    return typeof value?.refresh_token === 'string' ? value : null;
  } catch { return null; }
}

const store = (value: LocalSession | null) => write(slotKey(accounts.open), value);
const storeAccounts = (value: Accounts) => write(accountsKey, value.list.length ? value : null);

/**
 * Makes another session the open one. Everything is written first, so a full or locked storage leaves the open account
 * as it was. A renewal of the old session that is still running is repeated with the same secret when it is opened again.
 */
async function enter(next: LocalSession, target: Accounts) {
  if (session && target.open !== accounts.open) await leaving().catch(() => {});
  else await refreshPromise?.catch(() => {});
  await write(slotKey(target.open), next);
  await storeAccounts(target);
  session = next;
  accounts = target;
  newSession();
}

function newSession() {
  sessionVersion++;
  refreshPromise = null;
  restoration = null;
}

async function signIn({ user, session: next }: AuthResult) {
  const slot = slotFor(accounts, user.id);
  if (slot === undefined) throw new ApiError(0, 'too_many_accounts', 'Bu telefonda açık hesap sayısı dolu. Önce birinden çıkış yap.');
  await enter(next, { ...withAccount(accounts, slot, user), open: slot });
}

/** The open account leaves this phone; the others stay signed in. */
async function leave() {
  session = null;
  await store(null);
  accounts = withoutSlot(accounts, accounts.open);
  await storeAccounts(accounts);
}

/** The account that was open last, or another one if its session is gone. */
async function openStored(version: number) {
  const found = readAccounts(web ? memory.get(accountsKey) ?? null : await SecureStore.getItemAsync(accountsKey));
  for (const slot of new Set([found.open, ...found.list.map(item => item.slot), 0])) {
    const stored = await readSession(slot);
    if (version !== sessionVersion) return;
    if (!stored) continue;
    session = stored;
    accounts = { open: slot, list: found.list };
    return;
  }
}

async function persistSession(value: LocalSession | null): Promise<void> {
  session = value;
  await store(value);
}

/** Any answer counts, also an error: it shows that the way to the server is open. */
export const connection = createConnection(async () => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(baseUrl + '/health', { signal: controller.signal });
    return true;
  } catch { return false; }
  finally { clearTimeout(timeout); }
});

const retryAfter = [400, 1200];

/** `photo` returns the bytes of a JPEG instead of JSON. */
async function request<T>(path: string, body?: object, token?: string, photo = false): Promise<T> {
  // Only reading is repeated: a lost answer does not tell whether a change was made.
  const tries = body === undefined && connection.isOnline() ? retryAfter.length : 0;
  for (let attempt = 0; ; attempt++) {
    try { return await send<T>(path, body, token, photo); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 0) throw error;
      if (error.code === 'request_timeout') { void connection.check(); throw error; }
      if (attempt >= tries) { connection.report(false); throw error; }
      await new Promise(resolve => setTimeout(resolve, retryAfter[attempt]));
    }
  }
}

async function send<T>(path: string, body: object | undefined, token: string | undefined, photo: boolean): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), path === '/posts' ? 60000 : 15000);
  let response: Pick<Response, 'ok' | 'status' | 'json'> & { headers?: { get(name: string): string | null } };
  try {
    const headers = {
      Accept: photo ? 'image/jpeg, application/json' : 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    if (photo) {
      const answer = await fetchBytes(baseUrl + path, { headers, signal: controller.signal });
      if (answer.ok) {
        const bytes = new Uint8Array(await answer.arrayBuffer());
        connection.report(true);
        return bytes as T;
      }
      response = answer;
    } else {
      response = await fetch(`${baseUrl}${path}`, {
        method: body === undefined ? 'GET' : 'POST', headers,
        body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal,
      });
    }
  } catch {
    if (controller.signal.aborted) throw new ApiError(0, 'request_timeout', 'Sunucu zamanında yanıt vermedi. Tekrar dene.');
    throw new ApiError(0, 'network_error', 'İnternet bağlantını kontrol edip tekrar dene.');
  } finally {
    clearTimeout(timeout);
  }
  connection.report(true);
  const offset = Date.parse(response.headers?.get('Date') ?? '') - Date.now();
  if (!Number.isNaN(offset)) clockOffset = Math.abs(offset) > 30000 ? offset : 0;

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.data) {
    const retry = typeof payload?.error?.retry_after === 'number' ? payload.error.retry_after : null;
    throw new ApiError(response.status, payload?.error?.code ?? 'server_error', payload?.error?.message ?? 'Sunucu isteği tamamlayamadı.', retry);
  }
  return payload.data as T;
}

async function refresh(): Promise<AuthResult> {
  if (refreshPromise) return refreshPromise;
  if (!session) throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
  const current = session;
  const assertCurrent = () => {
    if (session !== current) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
  };
  const task: Promise<AuthResult> = (async () => {
    try {
      // Save before sending. An interrupted rotation must use the same secret on restart.
      if (!current.rotation_id) {
        const bytes = await getRandomBytesAsync(32);
        assertCurrent();
        current.rotation_id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      }
      await store(current);
      assertCurrent();
      const result = await request<AuthResult>('/auth/refresh', {
        refresh_token: current.refresh_token, rotation_id: current.rotation_id,
      });
      assertCurrent();
      await persistSession(result.session);
      return result;
    } catch (error) {
      if (session === current && error instanceof ApiError && error.status === 401 && error.code === 'invalid_session') {
        await persistSession(null);
      }
      throw error;
    }
  })().finally(() => { if (refreshPromise === task) refreshPromise = null; });
  refreshPromise = task;
  return task;
}

export async function authenticatedRequest<T>(path: string, body?: object, photo = false): Promise<T> {
  const version = sessionVersion;
  if (!session) throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
  if (session.rotation_id || session.expires_at <= Math.floor(Date.now() / 1000) + 15) await refresh();
  if (version !== sessionVersion) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
  const activeSession = session;
  if (!activeSession) throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
  try {
    const result = await request<T>(path, body, activeSession.access_token, photo);
    if (version !== sessionVersion) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
    return result;
  } catch (error) {
    if (version !== sessionVersion || !(error instanceof ApiError) || error.status !== 401 || error.code !== 'invalid_session') throw error;
    if (session === activeSession) await refresh();
    if (!session || version !== sessionVersion) throw error;
    const result = await request<T>(path, body, session.access_token, photo);
    if (version !== sessionVersion) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
    return result;
  }
}

export const api = {
  async checkStudentEmail(email: string): Promise<University> {
    const result = await request<{ university: University }>('/auth/student-email/check', { email });
    return result.university;
  },
  async universities(): Promise<University[]> {
    return (await request<{ universities: University[] }>('/universities')).universities;
  },
  async register(input: { email: string; backup_email: string | null; password: string; display_name: string }
    | { email: string; password: string; club: ClubDraft & { university_id: number } }): Promise<{ user: User; verification: CodeDelivery }> {
    const result = await request<AuthResult & { verification?: CodeDelivery }>('/auth/register', input);
    await signIn(result);
    return { user: result.user, verification: result.verification ?? { sent: false, resend_after: 0 } };
  },
  /** Not a second endpoint: the server reads the kind of account from the `club` in it. */
  registerClub(input: { email: string; password: string; club: ClubDraft & { university_id: number } }) {
    return this.register(input);
  },
  async login(email: string, password: string): Promise<User> {
    const result = await request<AuthResult>('/auth/login', { email, password });
    await signIn(result);
    return result.user;
  },
  /** `onSession` runs as soon as a stored session is found, before the server has answered. */
  async restore(onSession?: () => void): Promise<User | null> {
    if (restoration) return restoration;
    const version = sessionVersion;
    const task: Promise<User | null> = (async () => {
      if (!session) await openStored(version);
      if (!session || version !== sessionVersion) return null;
      onSession?.();
      return api.me();
    })().finally(() => { if (restoration === task) restoration = null; });
    restoration = task;
    return task;
  },
  /** Only changes the session; `restore` then loads the account. */
  async openAccount(id: string): Promise<void> {
    const account = accounts.list.find(item => item.id === id);
    if (!account || account.slot === accounts.open) return;
    const stored = await readSession(account.slot);
    if (stored) return enter(stored, { ...accounts, open: account.slot });
    accounts = withoutSlot(accounts, account.slot);
    await storeAccounts(accounts);
    throw new ApiError(0, 'account_missing', 'Bu hesabın oturumu sona ermiş. Hesap ekle ile tekrar giriş yap.');
  },
  /** Called with every new state of the open account. The account from before there was a list gets its row here. */
  async rememberAccount(user: User): Promise<void> {
    const row = accounts.list.find(item => item.slot === accounts.open);
    if (!session || (row && row.id !== user.id)) return;
    const next = withAccount(accounts, accounts.open, user);
    if (JSON.stringify(next) === JSON.stringify(accounts)) return;
    accounts = next;
    await storeAccounts(next);
  },
  /** For a session that the server has ended. */
  async forgetAccount(): Promise<void> {
    newSession();
    await leave();
  },
  async me(): Promise<User> {
    const result = await authenticatedRequest<{ user: User }>('/me');
    return result.user;
  },
  async updateProfile(input: { display_name: string; username: string; bio: string; department_name: string;
    study_year: number | null; avatar?: string | null; cover?: string | null }): Promise<User> {
    const result = await authenticatedRequest<{ user: User }>('/profile', input);
    return result.user;
  },
  async preferences(): Promise<Preferences> {
    return (await authenticatedRequest<{ preferences: Preferences }>('/preferences')).preferences;
  },
  async updatePreferences(preferences: PreferenceChange): Promise<Preferences> {
    return (await authenticatedRequest<{ preferences: Preferences }>('/preferences', preferences)).preferences;
  },
  async changePassword(current_password: string, password: string): Promise<User> {
    const result = await authenticatedRequest<AuthResult>('/auth/password/change', { current_password, password });
    await persistSession(result.session);
    return result.user;
  },
  async logoutOtherSessions(): Promise<void> {
    await authenticatedRequest('/auth/logout-others', {});
  },
  async help(): Promise<FAQ[]> {
    return (await request<{ faq: FAQ[] }>('/help')).faq;
  },
  async feedback(): Promise<Feedback[]> {
    return (await authenticatedRequest<{ feedback: Feedback[] }>('/feedback')).feedback;
  },
  async sendFeedback(type: FeedbackType, message: string): Promise<void> {
    await authenticatedRequest('/feedback', { type, message });
  },
  async notifications(before?: string): Promise<NotificationInbox> {
    return authenticatedRequest('/notifications?requests=1' + (before ? '&before=' + before : ''));
  },
  /** `messages` is the number of chats with something new; older servers do not send it. */
  async unreadCounts(): Promise<{ notifications: number; messages: number }> {
    const result = await authenticatedRequest<{ unread_count: number; unread_messages?: number }>('/notifications/count');
    return { notifications: result.unread_count, messages: result.unread_messages ?? 0 };
  },
  async conversations(before?: string, requests = false) {
    const query = new URLSearchParams();
    if (requests) query.set('requests', '1');
    if (before) query.set('before', before);
    return authenticatedRequest<{ conversations: Conversation[]; has_more: boolean; /** How many strangers wait for an answer. Missing on older servers. */ requests?: number;
      /** The clubs of the reader, with the first page only. Missing on older servers. */ groups?: GroupChat[] }>('/conversations' + (requests || before ? '?' + query.toString() : ''));
  },
  async acceptChat(user_id: string) {
    return (await authenticatedRequest<{ unread_messages: number }>('/messages/accept', { user_id })).unread_messages;
  },
  async muteChat(to: ChatTo, hours: MuteHours) {
    return authenticatedRequest<{ muted: boolean; unread_messages: number }>('/messages/mute', { ...to, hours });
  },
  async collections(post_id?: string) {
    return (await authenticatedRequest<{ collections: Collection[] }>('/collections' + (post_id ? '?post_id=' + encodeURIComponent(post_id) : ''))).collections;
  },
  async saveCollection(name: string, id?: string) {
    return authenticatedRequest<Pick<Collection, 'id' | 'name'>>('/collections', { name, id });
  },
  async deleteCollection(id: string) {
    await authenticatedRequest('/collections/delete', { id });
  },
  async collect(id: string, post_id: string, added: boolean) {
    await authenticatedRequest('/collections/post', { id, post_id, added });
  },
  async messages(to: ChatTo, before?: string) {
    const query = new URLSearchParams(to);
    if (before) query.set('before', before);
    return authenticatedRequest<{ messages: Message[]; has_more: boolean; can_message: boolean; /** How far the other one has read. Missing on servers that only know text. */ read_id?: string;
      /** The reader has not accepted this chat yet. */ request?: boolean; /** The other one has not. */ waiting?: boolean; muted?: boolean;
      group?: ClubGroup & { members: number } }>('/messages?' + query.toString());
  },
  async sendMessage(to: ChatTo, body: string, extras?: MessageExtras) {
    return (await authenticatedRequest<{ message: Message }>('/messages', { ...to, body, ...extras })).message;
  },
  async readMessages(to: ChatTo, message_id: string) {
    return (await authenticatedRequest<{ unread_messages: number }>('/messages/read', { ...to, message_id })).unread_messages;
  },
  async clearChat(to: ChatTo) {
    return (await authenticatedRequest<{ unread_messages: number }>('/messages/clear', to)).unread_messages;
  },
  async deleteMessage(message_id: string) {
    await authenticatedRequest('/messages/delete', { message_id });
  },
  async reportMessage(message_id: string, reason: string) {
    await authenticatedRequest('/messages/report', { message_id, reason });
  },
  async markNotificationRead(id: string): Promise<number> {
    return (await authenticatedRequest<{ unread_count: number }>('/notifications/read', { id })).unread_count;
  },
  async markFollowsRead(): Promise<number> {
    return (await authenticatedRequest<{ unread_count: number }>('/notifications/read', { type: 'follow' })).unread_count;
  },
  async waitingFollowers(author: string, before?: string) {
    const query = new URLSearchParams({ author, list: 'waiting' });
    if (before) query.set('before', before);
    return authenticatedRequest<{ people: (Person & { following: boolean })[]; has_more: boolean; next_cursor: string | null }>('/people?' + query.toString());
  },
  async markAllNotificationsRead(): Promise<number> {
    return (await authenticatedRequest<{ unread_count: number }>('/notifications/read-all', {})).unread_count;
  },
  async registerPushDevice(token: string, platform: 'ios' | 'android'): Promise<void> {
    await authenticatedRequest('/notifications/device', { token, platform });
  },
  async removePushDevice(token: string): Promise<void> {
    await authenticatedRequest('/notifications/device/remove', { token });
  },
  async logout(): Promise<'success' | 'local'> {
    try {
      if (session) await authenticatedRequest('/auth/logout', {});
      return 'success';
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return 'success';
      return 'local';
    } finally {
      newSession();
      await leave();
    }
  },
  async sendEmailCode(): Promise<CodeDelivery> {
    return authenticatedRequest<CodeDelivery>('/auth/email/send', {});
  },
  async verifyEmail(code: string): Promise<User> {
    const result = await authenticatedRequest<{ user: User }>('/auth/email/verify', { code });
    return result.user;
  },
  async sendBackupEmailCode(email?: string): Promise<{ sent_to: string; resend_after: number }> {
    const result = await authenticatedRequest<{ sent_to: string; resend_after?: number }>('/auth/backup-email/send', email ? { email } : {});
    return { sent_to: result.sent_to, resend_after: result.resend_after ?? 60 };
  },
  async verifyBackupEmail(code: string): Promise<User> {
    const result = await authenticatedRequest<{ user: User }>('/auth/backup-email/verify', { code });
    return result.user;
  },
  async cancelBackupEmail(): Promise<User> {
    const result = await authenticatedRequest<{ user: User }>('/auth/backup-email/cancel', {});
    return result.user;
  },
  async forgotPassword(email: string): Promise<void> {
    await request('/auth/password/forgot', { email });
  },
  async verifyResetCode(email: string, code: string): Promise<void> {
    const result = await request<{ verified: boolean }>('/auth/password/verify', { email, code });
    if (!result?.verified) throw new ApiError(422, 'incorrect_code', 'Kod doğrulanamadı.');
  },
  async resetPassword(email: string, code: string, password: string): Promise<User> {
    const result = await request<AuthResult>('/auth/password/reset', { email, code, password });
    await signIn(result);
    return result.user;
  },
  /** Posts from the student's own campus only. */
  async feed(author?: string, following = false, before?: string, view: PostView = 'posts', tag?: string,
    category?: Category, state?: QuestionState, collection?: string, mix?: Mix): Promise<Timeline> {
    const query = new URLSearchParams();
    if (collection) query.set('collection', collection);
    if (category) query.set('category', category);
    if (state) query.set('state', state);
    if (tag) query.set('tag', tag);
    if (view !== 'posts') query.set('view', view);
    if (author) query.set('author', author);
    if (following) query.set('following', '1');
    if (mix) query.set('mix', mix.seed);
    if (mix?.skip.length && !before) query.set('skip', mix.skip.join(','));
    if (before) query.set('before', before);
    const result = await authenticatedRequest<Timeline>('/feed?' + query.toString());
    // An older server knows only the newest first.
    if (mix && !result.order) return api.feed(author, following, before, view, tag, category, state, collection);
    if (typeof result.has_more !== 'boolean' || (author && result.profile?.id !== author)
        || (view !== 'posts' && result.view !== view)) {
      throw new ApiError(503, 'timeline_unavailable', 'Sunucu henüz yeni profil ve akış özelliklerini desteklemiyor.');
    }
    categorized = result.category !== undefined;
    durations = result.durations ?? [];
    placed = result.place !== undefined;
    limited = result.visibilities !== undefined;
    if (category && result.category !== category) throw new ApiError(503, 'categories_unavailable', 'Sunucu henüz kategorileri desteklemiyor.');
    return result;
  },
  /** The posts that quote this one, newest first. */
  async quotes(post_id: string, before?: string): Promise<Timeline> {
    const query = new URLSearchParams({ quotes: post_id });
    if (before) query.set('before', before);
    const result = await authenticatedRequest<Timeline>('/feed?' + query.toString());
    if (result.quotes !== post_id) throw new ApiError(503, 'quotes_unavailable', 'Sunucu henüz alıntı listesini desteklemiyor.');
    return result;
  },
  /** The posts at one place. The popular ones are a single page. */
  async placePosts(place: string, popular: boolean, before?: string): Promise<Timeline> {
    const query = new URLSearchParams({ place, order: popular ? 'popular' : 'newest' });
    if (before) query.set('before', before);
    const result = await authenticatedRequest<Timeline>('/feed?' + query.toString());
    if (result.place !== place) throw new ApiError(503, 'places_unavailable', 'Sunucu henüz mekânları desteklemiyor.');
    return result;
  },
  /** What a club announced. */
  async clubPosts(club: string, before?: string): Promise<Timeline> {
    const query = new URLSearchParams({ club });
    if (before) query.set('before', before);
    const result = await authenticatedRequest<Timeline & { club?: string }>('/feed?' + query.toString());
    if (result.club !== club) throw new ApiError(503, 'clubs_unavailable', 'Sunucu henüz kulüp sayfalarını desteklemiyor.');
    return result;
  },
  /** `picture` asks for map pictures, for phones that cannot draw Apple's map themselves. */
  async places(term: string, picture: boolean): Promise<FoundPlaces> {
    return authenticatedRequest('/places?q=' + encodeURIComponent(term) + (picture ? '&picture=1' : ''));
  },
  async place(id: string, picture: boolean) {
    return (await authenticatedRequest<{ place: PlacePage }>('/place?id=' + encodeURIComponent(id) + (picture ? '&picture=1' : ''))).place;
  },
  async mapPlaces(term: string, picture: boolean): Promise<MapResults> {
    return authenticatedRequest('/places/map?q=' + encodeURIComponent(term) + (picture ? '&picture=1' : ''));
  },
  async addMapPlace(token: string) {
    return (await authenticatedRequest<{ place: CampusPlace }>('/places/map', { token })).place;
  },
  /** Known after the first feed; on older servers a place is only a name. */
  hasPlaces: () => placed,
  /** Known after the first feed; older servers would silently drop a category. */
  hasCategories: () => categorized,
  /** Empty until the first feed, and on older servers, which would post for good without saying so. */
  durations: () => durations,
  /** Known after the first feed. Older servers would show the post to everyone without saying so. */
  hasVisibility: () => limited,
  async follow(user_id: string, following: boolean) {
    return (await authenticatedRequest<{ profile: SocialProfile }>('/follow', { user_id, following })).profile;
  },
  async like(post_id: string, liked: boolean) {
    return authenticatedRequest<Pick<Post, 'liked' | 'like_count'>>('/like', { post_id, liked });
  },
  /** Bytes, or base64 text from a server that does not have /photo yet. */
  async photo(key: string, size: PhotoSize): Promise<Uint8Array | string> {
    const query = '?key=' + encodeURIComponent(key) + '&size=' + size;
    if (!photosInJson) {
      try { return await authenticatedRequest<Uint8Array>('/photo' + query, undefined, true); }
      catch (error) {
        if (!(error instanceof ApiError) || error.code !== 'not_found') throw error;
        photosInJson = true;
      }
    }
    return (await authenticatedRequest<{ jpeg: string }>('/image' + query)).jpeg;
  },
  async likers(target: LikeTarget, before?: string) {
    const query = new URLSearchParams(target);
    if (before) query.set('before', before);
    return authenticatedRequest<{ people: Person[]; has_more: boolean }>('/likers?' + query.toString());
  },
  async people(author: string, list: PeopleList, before?: string) {
    const query = new URLSearchParams({ author, list });
    if (before) query.set('before', before);
    return authenticatedRequest<{ people: Person[]; has_more: boolean }>('/people?' + query.toString());
  },
  /** The newest threads first, or with `under` the answers of one of them in the order they were written. */
  async replies(target: CommentTarget, before?: string, under?: string) {
    const query = new URLSearchParams(target);
    if (under) query.set('under', under);
    else if (!('author' in target)) query.set('threads', '1');
    if (before) query.set('before', before);
    return authenticatedRequest<{ replies: Reply[]; has_more: boolean; next_cursor: string | null }>('/replies?' + query.toString());
  },
  /** One comment of a post, or nothing when it is no longer there. */
  async comment(target: CommentTarget, id: string): Promise<Reply | undefined> {
    const { replies } = await authenticatedRequest<{ replies: Reply[] }>('/replies?' + new URLSearchParams({ ...target, only: id, threads: '1' }).toString());
    return replies.find(reply => reply.id === id);
  },
  async reply(target: CommentTarget, body: string, parent_id?: string) {
    return authenticatedRequest<{ id: string }>('/replies', { ...target, body, parent_id });
  },
  async likeComment(comment_id: string, liked: boolean) {
    await authenticatedRequest('/replies/like', { comment_id, liked });
  },
  async editComment(comment_id: string, body: string) {
    await authenticatedRequest('/replies/edit', { comment_id, body });
  },
  async deleteComment(comment_id: string) {
    await authenticatedRequest('/replies/delete', { comment_id });
  },
  async pinComment(comment_id: string, pinned: boolean) {
    await authenticatedRequest('/replies/pin', { comment_id, pinned });
  },
  async acceptComment(comment_id: string, accepted: boolean) {
    await authenticatedRequest('/replies/accept', { comment_id, accepted });
  },
  async setItemStatus(post_id: string, item_status: ItemStatus) {
    return authenticatedRequest<Pick<Post, 'item_status'>>('/posts/item', { post_id, item_status });
  },
  async reportComment(comment_id: string, reason: string) {
    await authenticatedRequest('/replies/report', { comment_id, reason });
  },
  async setCommentsClosed(post_id: string, closed: boolean) {
    return authenticatedRequest<Pick<Post, 'comments_closed' | 'audience' | 'can_reply'>>('/posts/comments', { post_id, closed });
  },
  async save(post_id: string, saved: boolean) {
    return authenticatedRequest<{ saved: boolean }>('/save', { post_id, saved });
  },
  async pin(post_id: string, pinned: boolean) {
    return authenticatedRequest<{ pinned: boolean }>('/pin', { post_id, pinned });
  },
  async block(user_id: string, blocked: boolean) {
    return authenticatedRequest<{ blocked: boolean }>('/block', { user_id, blocked });
  },
  async report(user_id: string, reason: string) {
    await authenticatedRequest('/report', { user_id, reason });
  },
  async reportActivity(activity_id: string, reason: string) {
    await authenticatedRequest('/report', { activity_id, reason });
  },
  async reportListing(listing_id: string, reason: string) {
    await authenticatedRequest('/report', { listing_id, reason });
  },
  async reportClub(club_id: string, reason: string) {
    await authenticatedRequest('/report', { club_id, reason });
  },
  /** Only for whoever runs Kampy. */
  async reports(state: 'open' | 'done', before?: string) {
    return authenticatedRequest<{ reports: ReportedItem[]; has_more: boolean }>('/admin/reports?state=' + state + (before ? '&before=' + before : ''));
  },
  async handleReport(id: string, action: ReportAction) {
    await authenticatedRequest('/admin/reports', { id, action });
  },
  async feedbackInbox(before?: string) {
    return authenticatedRequest<{ feedback: FeedbackItem[]; has_more: boolean }>('/admin/feedback' + (before ? '?before=' + before : ''));
  },
  async closeFeedback(id: string) {
    await authenticatedRequest('/admin/feedback', { id });
  },
  async post(id: string) {
    return (await authenticatedRequest<{ post: Post }>('/post?post_id=' + encodeURIComponent(id))).post;
  },
  async editPost(post_id: string, body: string, label?: { category?: Category; item_status?: ItemStatus | null }) {
    return (await authenticatedRequest<{ post: Post }>('/posts/edit', { post_id, body, ...label })).post;
  },
  async archivePost(post_id: string, archived: boolean) {
    await authenticatedRequest('/posts/archive', { post_id, archived });
  },
  async deletePost(post_id: string) {
    await authenticatedRequest('/posts/delete', { post_id });
  },
  async reportPost(post_id: string, reason: string) {
    await authenticatedRequest('/posts/report', { post_id, reason });
  },
  async undoPostReport(post_id: string) {
    await authenticatedRequest('/posts/report/undo', { post_id });
  },
  async suggestions(q: string) {
    return (await authenticatedRequest<{ items: Suggestion[] }>('/suggestions?q=' + encodeURIComponent(q))).items;
  },
  /** Without a term: popular hashtags and people to follow. */
  async search(term = '') {
    return authenticatedRequest<Found>('/search' + (term && '?q=' + encodeURIComponent(term)));
  },
  async searchPosts(term: string, before?: string) {
    const query = new URLSearchParams({ q: term });
    if (before) query.set('before', before);
    return authenticatedRequest<Timeline>('/search/posts?' + query.toString());
  },
  async audience(post_id: string, audience: Audience) {
    return authenticatedRequest<Pick<Post, 'comments_closed' | 'can_reply' | 'audience'>>('/posts/comments', { post_id, audience });
  },
  async setVisibility(post_id: string, visible_to: Visibility) {
    return authenticatedRequest<Pick<Post, 'visible_to' | 'can_repost' | 'can_quote'>>('/posts/visibility', { post_id, visible_to });
  },
  async watch(post_id: string, watching: boolean) {
    return authenticatedRequest<Pick<Post, 'watching'>>('/posts/watch', { post_id, watching });
  },
  async undoRepost(post_id: string) {
    await authenticatedRequest('/posts/undo', { post_id });
  },
  async createPost(body: string, images: string[] = [], options?: { location?: string; place_id?: string; audience?: Audience; source_id?: string; repost?: boolean;
    category?: Category; item_status?: ItemStatus; expires_in?: number; club_id?: string; members_only?: boolean; visible_to?: Visibility }): Promise<void> {
    await authenticatedRequest('/posts', { body, images, ...options });
  },
  /** `mine` leaves only the events the reader comes to or manages. Older servers ignore it and send all of them. */
  async campusLife(mine = false) {
    return authenticatedRequest<{ activities: Activity[]; clubs?: Club[] }>('/activities' + (mine ? '?mine=1' : ''));
  },
  /** Undefined when the event began, was cancelled, or is not for this student. */
  async activity(id: string): Promise<Activity | undefined> {
    return (await authenticatedRequest<{ activities: Activity[] }>('/activities?activity_id=' + encodeURIComponent(id))).activities[0];
  },
  async participants(activity_id: string, before?: string) {
    const query = new URLSearchParams({ activity_id });
    if (before) query.set('before', before);
    return authenticatedRequest<{ people: Person[]; has_more: boolean }>('/activities/people?' + query.toString());
  },
  async createActivity(activity: ActivityDraft) {
    return authenticatedRequest<{ id: string }>('/activities', activity);
  },
  async editActivity(activity_id: string, activity: Omit<ActivityDraft, 'club_id' | 'members_only'>) {
    await authenticatedRequest('/activities/edit', { activity_id, ...activity });
  },
  async cancelActivity(activity_id: string) {
    await authenticatedRequest('/activities/cancel', { activity_id });
  },
  async participate(activity_id: string, join: boolean) {
    return authenticatedRequest<{ participation: Activity['participation'] }>('/activities/participation', { activity_id, join });
  },
  async clubs() {
    return (await authenticatedRequest<{ clubs: Club[] }>('/clubs')).clubs;
  },
  async club(id: string) {
    return authenticatedRequest<{ club: ClubPage; activities: Activity[] }>('/club?id=' + encodeURIComponent(id));
  },
  /** Changes the application of the own club account, or sends it again. */
  async applyClub(draft: ClubDraft) {
    return (await authenticatedRequest<{ user: User }>('/clubs', draft)).user;
  },
  async editClub(club_id: string, change: ClubChange) {
    return (await authenticatedRequest<{ club: ClubPage }>('/clubs/edit', { club_id, ...change })).club;
  },
  async groupInfo(club_id: string, before?: string) {
    return authenticatedRequest<GroupPage>('/clubs/group?' + new URLSearchParams({ club_id, ...(before ? { before } : {}) }).toString());
  },
  /** Null leaves the group with the logo of the club. */
  async editGroup(club_id: string, photo: string | null) {
    return authenticatedRequest<GroupPage>('/clubs/group', { club_id, photo });
  },
  /** Without a role the person leaves the team. */
  async setClubRole(club_id: string, user_id: string, role: ClubRole | null) {
    return (await authenticatedRequest<{ club: ClubPage }>('/clubs/team', { club_id, user_id, role })).club;
  },
  /** Asks to become a member, or takes the request or the membership back. */
  async joinClub(club_id: string, join: boolean) {
    return (await authenticatedRequest<{ membership: 'pending' | 'member' | null }>('/clubs/join', { club_id, join })).membership;
  },
  async clubMembers(id: string, status: 'pending' | 'member', before?: string) {
    const query = new URLSearchParams({ id, status });
    if (before) query.set('before', before);
    return authenticatedRequest<{ people: (Person & { /** For the team, which counts as members. */ role?: ClubRole | null })[]; has_more: boolean }>('/clubs/members?' + query.toString());
  },
  /** Without `member` a request is turned down or a membership ends. */
  async setClubMember(club_id: string, user_id: string, member: boolean, pending: boolean) {
    return (await authenticatedRequest<{ club: ClubPage }>('/clubs/members', { club_id, user_id, member, pending })).club;
  },
  async followClub(club_id: string, following: boolean) {
    await authenticatedRequest('/clubs/follow', { club_id, following });
  },
  async board(kind: BoardKind) {
    return authenticatedRequest<{ items: Listing[] }>('/board?kind=' + kind);
  },
  async publishListing(listing: { kind: 'market' | 'study'; title: string; description: string; price_kurus?: number; item_condition?: string; course_code?: string; image?: string }) {
    await authenticatedRequest('/board', listing);
  },
  async closeListing(id: string) {
    await authenticatedRequest('/board/close', { id });
  },
};

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function loginErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Giriş yapılamadı. Lütfen tekrar dene.';
  if (error.status === 401) return 'E-posta veya şifren yanlış. Bilgilerini kontrol et.';
  if (error.status === 422) return 'Geçerli bir e-posta adresi gir.';
  if (error.status === 429) return error.retryAfter ? `Çok fazla deneme yaptın. ${Math.ceil(error.retryAfter / 60)} dakika sonra tekrar dene.` : 'Çok fazla deneme yaptın. Bir süre sonra tekrar dene.';
  if (error.status >= 500) return 'Kampy şu anda giriş isteğini tamamlayamıyor. Biraz sonra tekrar dene.';
  return errorMessage(error, 'Giriş yapılamadı. Lütfen tekrar dene.');
}

/** Cooldown or hourly limit on a code: the seconds to wait, or null for any other error. */
export function retryDelay(error: unknown): number | null {
  return error instanceof ApiError && error.status === 429 ? (error.retryAfter ?? 60) : null;
}

import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const baseUrl = (process.env.EXPO_PUBLIC_API_URL ?? 'https://lulusolutions.com.tr/backend/kampy/api/v1').replace(/\/$/, '');
const storageKey = 'kampy.session.v1';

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
};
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
};
export type Message = { id: string; mine: boolean; body: string | null; removed: boolean; created_at: string };
export type Conversation = { person: Person; last: Message; unread_count: number };
export type FeedbackType = 'suggestion' | 'complaint' | 'bug' | 'support';
export type Feedback = { id: string; type: FeedbackType; message: string; created_at: string };
export type FAQ = { question: string; answer: string };
export type CampusNotification = { post_id?: string | null; id: string; type: string; title: string; body: string; read: boolean; created_at: string };
export type NotificationInbox = { notifications: CampusNotification[]; unread_count: number };
export type Person = Pick<User, 'id' | 'display_name' | 'username' | 'avatar_key'>;
export type PeopleList = 'followers' | 'following' | 'blocked';
export type PostView = 'posts' | 'saved' | 'liked' | 'archive';
export type CommentSort = 'newest' | 'oldest' | 'popular';
export type Reply = Omit<Person, 'id'> & {
  mentions?: Record<string, string>;
  /** Missing on servers that do not send it yet. */
  post_author?: Pick<Person, 'id' | 'display_name' | 'username'>;
  parent: { id: string; display_name: string; body: string } | null;
  edited_at: string | null; is_post_author: boolean; pinned: boolean; liked: boolean; like_count: number;
  id: string; author_id: string; post_id: string; original: string; body: string; created_at: string };
export type SocialProfile = Person & Pick<User, 'bio' | 'cover_key' | 'department_name' | 'study_year'> & {
  post_count: number; follower_count: number; following_count: number; following: boolean;
};
export type Timeline = { view: PostView; posts: Post[]; profile: SocialProfile | null; has_more: boolean };
export type LikeTarget = { post_id: string } | { comment_id: string };
export type Audience = 'everyone' | 'following' | 'followers' | 'mentioned' | 'closed';
export type FoundPerson = Person & Pick<User, 'department_name'> & { following: boolean };
export type FoundTag = { tag: string; post_count: number };
export type Found = { people: FoundPerson[]; tags: FoundTag[] };
export type Suggestion = { value: string; label: string | number };
export type Post = {
  location: string | null; mentions: Record<string, string>; watching: boolean; audience: Audience; can_reply: boolean;
  can_repost: boolean; can_quote: boolean; repost_count: number; reposted: boolean; is_repost: boolean; has_source: boolean;
  source: Pick<Post, 'id' | 'body' | 'display_name' | 'username' | 'image_key'> | null;
  /** Only on reposts, and missing on servers that do not send it yet. */
  original?: Post | null;
  image_keys: string[]; comment_count: number; comments_closed: boolean; archived: boolean; edited_at: string | null; avatar_key: string | null; image_key: string | null; saved: boolean; pinned: boolean;
  id: string; author_id: string; username: string | null; liked: boolean; like_count: number; body: string | null; created_at: string; display_name: string };
export type Activity = {
  id: string; title: string; description: string; starts_at: string; location: string | null;
  category: string; capacity: number | null; participant_count: number;
};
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
let restoration: Promise<User | null> | null = null;
let storageQueue = Promise.resolve();
let refreshPromise: Promise<AuthResult> | null = null;
let sessionVersion = 0;

export function currentSessionVersion(): number { return sessionVersion; }

export function sessionEnded(error: unknown): boolean {
  return !session && error instanceof ApiError && error.status === 401 && error.code === 'invalid_session';
}

function store(value: LocalSession | null): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  const json = value && JSON.stringify(value);
  const task = storageQueue.then(() => json ? SecureStore.setItemAsync(storageKey, json) : SecureStore.deleteItemAsync(storageKey));
  storageQueue = task.catch(() => {});
  return task;
}

async function persistSession(value: LocalSession | null): Promise<void> {
  session = value;
  await store(value);
}

async function request<T>(path: string, body?: object, token?: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), path === '/posts' ? 60000 : 15000);
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    if (controller.signal.aborted) throw new ApiError(0, 'request_timeout', 'Sunucu zamanında yanıt vermedi. Tekrar dene.');
    throw new ApiError(0, 'network_error', 'İnternet bağlantını kontrol edip tekrar dene.');
  } finally {
    clearTimeout(timeout);
  }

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
  refreshPromise = (async () => {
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
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function authenticatedRequest<T>(path: string, body?: object): Promise<T> {
  const version = sessionVersion;
  if (!session) throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
  if (session.rotation_id || session.expires_at <= Math.floor(Date.now() / 1000) + 15) await refresh();
  if (version !== sessionVersion) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
  const activeSession = session;
  if (!activeSession) throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
  try {
    const result = await request<T>(path, body, activeSession.access_token);
    if (version !== sessionVersion) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
    return result;
  } catch (error) {
    if (version !== sessionVersion || !(error instanceof ApiError) || error.status !== 401 || error.code !== 'invalid_session') throw error;
    if (session === activeSession) await refresh();
    if (!session || version !== sessionVersion) throw error;
    const result = await request<T>(path, body, session.access_token);
    if (version !== sessionVersion) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
    return result;
  }
}

export const api = {
  async checkStudentEmail(email: string): Promise<University> {
    const result = await request<{ university: University }>('/auth/student-email/check', { email });
    return result.university;
  },
  async register(input: { email: string; backup_email: string | null; password: string; display_name: string }): Promise<{ user: User; verification: CodeDelivery }> {
    const result = await request<AuthResult & { verification?: CodeDelivery }>('/auth/register', input);
    sessionVersion++;
    await persistSession(result.session);
    return { user: result.user, verification: result.verification ?? { sent: false, resend_after: 0 } };
  },
  async login(email: string, password: string): Promise<User> {
    const result = await request<AuthResult>('/auth/login', { email, password });
    sessionVersion++;
    await persistSession(result.session);
    return result.user;
  },
  async restore(): Promise<User | null> {
    if (restoration) return restoration;
    const version = sessionVersion;
    restoration = (async () => {
      if (!session && Platform.OS !== 'web') {
        const stored = await SecureStore.getItemAsync(storageKey);
        if (version !== sessionVersion) return null;
        if (stored) {
          try { session = JSON.parse(stored) as LocalSession; }
          catch { await persistSession(null); }
        }
      }
      if (!session) return null;
      return api.me();
    })().finally(() => { restoration = null; });
    return restoration;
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
  async updatePreferences(preferences: Partial<Preferences>): Promise<Preferences> {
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
  async notifications(): Promise<NotificationInbox> {
    return authenticatedRequest('/notifications');
  },
  /** `messages` is the number of chats with something new; older servers do not send it. */
  async unreadCounts(): Promise<{ notifications: number; messages: number }> {
    const result = await authenticatedRequest<{ unread_count: number; unread_messages?: number }>('/notifications/count');
    return { notifications: result.unread_count, messages: result.unread_messages ?? 0 };
  },
  async conversations(before?: string) {
    return authenticatedRequest<{ conversations: Conversation[]; has_more: boolean }>('/conversations' + (before ? '?before=' + encodeURIComponent(before) : ''));
  },
  async messages(user_id: string, before?: string) {
    const query = new URLSearchParams({ user_id });
    if (before) query.set('before', before);
    return authenticatedRequest<{ messages: Message[]; has_more: boolean; can_message: boolean }>('/messages?' + query.toString());
  },
  async sendMessage(user_id: string, body: string) {
    return (await authenticatedRequest<{ message: Message }>('/messages', { user_id, body })).message;
  },
  async readMessages(user_id: string, message_id: string) {
    return (await authenticatedRequest<{ unread_messages: number }>('/messages/read', { user_id, message_id })).unread_messages;
  },
  async clearChat(user_id: string) {
    return (await authenticatedRequest<{ unread_messages: number }>('/messages/clear', { user_id })).unread_messages;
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
      sessionVersion++;
      await persistSession(null);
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
  async resetPassword(email: string, code: string, password: string): Promise<User> {
    const result = await request<AuthResult>('/auth/password/reset', { email, code, password });
    sessionVersion++;
    await persistSession(result.session);
    return result.user;
  },
  /** Posts from the student's own campus only. */
  async feed(author?: string, following = false, before?: string, view: PostView = 'posts', tag?: string): Promise<Timeline> {
    const query = new URLSearchParams();
    if (tag) query.set('tag', tag);
    if (view !== 'posts') query.set('view', view);
    if (author) query.set('author', author);
    if (following) query.set('following', '1');
    if (before) query.set('before', before);
    const result = await authenticatedRequest<Timeline>('/feed?' + query.toString());
    if (typeof result.has_more !== 'boolean' || (author && result.profile?.id !== author)
        || (view !== 'posts' && result.view !== view)) {
      throw new ApiError(503, 'timeline_unavailable', 'Sunucu henüz yeni profil ve akış özelliklerini desteklemiyor.');
    }
    return result;
  },
  async follow(user_id: string, following: boolean) {
    return (await authenticatedRequest<{ profile: SocialProfile }>('/follow', { user_id, following })).profile;
  },
  async like(post_id: string, liked: boolean) {
    return authenticatedRequest<Pick<Post, 'liked' | 'like_count'>>('/like', { post_id, liked });
  },
  async image(key: string) {
    return (await authenticatedRequest<{ jpeg: string }>('/image?key=' + encodeURIComponent(key))).jpeg;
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
  async replies(target: { author: string } | { post_id: string }, before?: string, sort: CommentSort = 'newest') {
    const query = new URLSearchParams(target);
    if (sort !== 'newest') query.set('sort', sort);
    if (before) query.set('before', before);
    return authenticatedRequest<{ replies: Reply[]; has_more: boolean; next_cursor: string | null }>('/replies?' + query.toString());
  },
  async reply(post_id: string, body: string, parent_id?: string) {
    return authenticatedRequest<{ id: string }>('/replies', { post_id, body, parent_id });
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
  async post(id: string) {
    return (await authenticatedRequest<{ post: Post }>('/post?post_id=' + encodeURIComponent(id))).post;
  },
  async editPost(post_id: string, body: string) {
    return (await authenticatedRequest<{ post: Post }>('/posts/edit', { post_id, body })).post;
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
  async watch(post_id: string, watching: boolean) {
    return authenticatedRequest<Pick<Post, 'watching'>>('/posts/watch', { post_id, watching });
  },
  async undoRepost(post_id: string) {
    await authenticatedRequest('/posts/undo', { post_id });
  },
  async createPost(body: string, images: string[] = [], options?: { location?: string; audience?: Audience; source_id?: string; repost?: boolean }): Promise<void> {
    await authenticatedRequest('/posts', { body, images, ...options });
  },
  async activities(): Promise<Activity[]> {
    const result = await authenticatedRequest<{ activities: Activity[] }>('/activities');
    return result.activities;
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

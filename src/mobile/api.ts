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
  university_id: number;
  university_name: string;
  university_short_name: string;
  email_verified: boolean;
  verification_status: StudentStatus;
};
export type Session = { access_token: string; refresh_token: string; expires_at: number };
export type Preferences = { campus_notifications: boolean };
export type FeedbackType = 'suggestion' | 'complaint' | 'bug' | 'support';
export type Feedback = { id: string; type: FeedbackType; message: string; created_at: string };
export type FAQ = { question: string; answer: string };
export type CampusNotification = { id: string; type: string; title: string; body: string; read: boolean; created_at: string };
export type NotificationInbox = { notifications: CampusNotification[]; unread_count: number };
export type SocialProfile = Pick<User, 'id' | 'display_name' | 'username' | 'bio'> & {
  post_count: number; follower_count: number; following_count: number; following: boolean;
};
export type Timeline = { posts: Post[]; profile: SocialProfile | null; has_more: boolean };
export type Post = { id: string; author_id: string; username: string | null; liked: boolean; like_count: number; body: string | null; created_at: string; display_name: string };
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

let session: Session | null = null;
let refreshPromise: Promise<AuthResult> | null = null;
let sessionVersion = 0;

export function currentSessionVersion(): number { return sessionVersion; }

async function persistSession(value: Session | null): Promise<void> {
  session = value;
  if (Platform.OS === 'web') return;
  if (value) {
    await SecureStore.setItemAsync(storageKey, JSON.stringify(value));
  } else {
    await SecureStore.deleteItemAsync(storageKey);
  }
}

async function request<T>(path: string, body?: object, token?: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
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
  const refreshingSession = session;
  refreshPromise = (async () => {
    try {
      const result = await request<AuthResult>('/auth/refresh', { refresh_token: refreshingSession.refresh_token });
      if (session !== refreshingSession) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
      await persistSession(result.session);
      return result;
    } catch (error) {
      if (session === refreshingSession && error instanceof ApiError && error.status === 401) {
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
  if (session.expires_at <= Math.floor(Date.now() / 1000) + 15) await refresh();
  if (version !== sessionVersion) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
  const activeSession = session;
  if (!activeSession) throw new ApiError(401, 'invalid_session', 'Oturumun sona ermiş.');
  try {
    const result = await request<T>(path, body, activeSession.access_token);
    if (version !== sessionVersion) throw new ApiError(401, 'invalid_session', 'Oturumun değişti.');
    return result;
  } catch (error) {
    if (version !== sessionVersion || !(error instanceof ApiError) || error.status !== 401) throw error;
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
    if (Platform.OS !== 'web') {
      const stored = await SecureStore.getItemAsync(storageKey);
      if (stored) {
        try { session = JSON.parse(stored) as Session; } catch { await persistSession(null); }
      }
    }
    if (!session) return null;
    return api.me();
  },
  async me(): Promise<User> {
    const result = await authenticatedRequest<{ user: User }>('/me');
    return result.user;
  },
  async updateProfile(input: { display_name: string; username: string; bio: string }): Promise<User> {
    const result = await authenticatedRequest<{ user: User }>('/profile', input);
    return result.user;
  },
  async preferences(): Promise<Preferences> {
    return (await authenticatedRequest<{ preferences: Preferences }>('/preferences')).preferences;
  },
  async updatePreferences(preferences: Preferences): Promise<Preferences> {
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
  async notificationCount(): Promise<number> {
    return (await authenticatedRequest<{ unread_count: number }>('/notifications/count')).unread_count;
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
  async feed(author?: string, following = false, before?: string): Promise<Timeline> {
    const query = new URLSearchParams();
    if (author) query.set('author', author);
    if (following) query.set('following', '1');
    if (before) query.set('before', before);
    const result = await authenticatedRequest<Timeline>('/feed?' + query.toString());
    if (typeof result.has_more !== 'boolean' || (author && result.profile?.id !== author)) {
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
  async createPost(body: string): Promise<void> {
    await authenticatedRequest('/posts', { body });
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

import { Alert } from 'react-native';
import { Activity, api, ApiError, Club, errorMessage, Post, Reply, serverNow, sessionEnded } from './api';
import { withClubFollow, withParticipation } from './campusLife';
import { createExpiry } from './expiry';
import { offerUndo } from './undo';
import { createToggle, eachPost, publish, subscribe, withFollow, withLike, withRepost } from './timeline';

const likes = createToggle((id, value) => api.like(id, value), (id, liked, saved) => publish({
  type: 'patch', id, change: post => withLike(post, liked, saved?.result.like_count), leaves: saved && !liked ? 'liked' : undefined,
}));

const saves = createToggle((id, value) => api.save(id, value), (id, saved, done) => publish({
  type: 'patch', id, change: post => ({ ...post, saved }), leaves: done && !saved ? 'saved' : undefined,
}));

const reposts = createToggle(async (id, value) => {
  try {
    if (value) await api.createPost('', [], { source_id: id, repost: true });
    else await api.undoRepost(id);
  } catch (error) {
    // Already in the wanted state, for example after a change on another phone.
    if (!(error instanceof ApiError) || error.code !== (value ? 'duplicate' : 'missing_repost')) throw error;
  }
}, (id, reposted) => publish({ type: 'patch', id, change: post => withRepost(post, reposted) }));

const expiry = createExpiry(serverNow, post => publish({ type: 'remove', id: post.id, author: post.author_id, source: post.source?.id, expired: true }));
subscribe(event => { if (event.type === 'remove') expiry.forget(event.id); });

/** Keeps a like, save or repost that is still being sent visible on freshly loaded posts, and watches the time of timed ones. */
export function withPending(row: Post): Post {
  return eachPost(row, post => {
    expiry.track(post);
    const saved = saves.pending(post.id);
    const next = withLike(saved === undefined ? post : { ...post, saved }, likes.pending(post.id) ?? post.liked);
    return withRepost(next, reposts.pending(post.id) ?? next.reposted);
  });
}

/** A post that was reported leaves every list of the reader. For a few seconds the report can be taken back. */
export function hideReported(id: string) {
  const show = (reported: boolean) => publish({ type: 'reported', id, reported });
  show(true);
  offerUndo('Şikâyetin alındı, gönderi gizlendi.', () => {
    show(false);
    // A list that was loaded in the meantime no longer has the post.
    api.undoPostReport(id).then(() => publish({ type: 'stale' }), error => {
      show(true);
      if (!sessionEnded(error)) Alert.alert('Şikâyet geri alınamadı', errorMessage(error, 'Tekrar dene.'));
    });
  });
}

export function repost(post: Post, me: string, onSessionChanged: () => void) {
  reposts.set(post.id, !post.reposted).then(saved => {
    if (saved) publish({ type: 'new' });
    else if (saved === false && post.reposted) publish({ type: 'undo', id: post.id, author: me });
  }).catch(error => {
    if (error instanceof ApiError && error.status === 401) onSessionChanged();
    if (!sessionEnded(error)) Alert.alert(post.reposted ? 'Geri alınamadı' : 'Yeniden paylaşılamadı', errorMessage(error, 'Tekrar dene.'));
  });
}

const commentLikes = createToggle((id, value) => api.likeComment(id, value),
  (id, liked) => publish({ type: 'comment', id, change: reply => withLike(reply, liked) }));

export function withPendingLike(reply: Reply): Reply {
  return withLike(reply, commentLikes.pending(reply.id) ?? reply.liked);
}

export function likeComment(reply: Reply) {
  commentLikes.set(reply.id, !reply.liked).catch(error => {
    if (!sessionEnded(error)) Alert.alert('Beğeni kaydedilemedi', errorMessage(error, 'Tekrar dene.'));
  });
}

export function react(post: Post, action: 'like' | 'save', onSessionChanged: () => void) {
  const job = action === 'like' ? likes.set(post.id, !post.liked) : saves.set(post.id, !post.saved);
  job.catch(error => {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) onSessionChanged();
    if (!sessionEnded(error)) {
      Alert.alert(action === 'like' ? 'Beğeni kaydedilemedi' : 'Kaydetme tamamlanamadı', errorMessage(error, 'Tekrar dene.'));
    }
  });
}

type OnError = (error: unknown) => void;
function report(title: string, error: unknown, onError?: OnError) {
  onError?.(error);
  if (!sessionEnded(error)) Alert.alert(title, errorMessage(error, 'Tekrar dene.'));
}

// The number of people one follows moves with every event, so the same choice is told only once.
const told = new Map<string, boolean>();
const follows = createToggle((id, value) => api.follow(id, value), (id, following, saved) => {
  if (told.get(id) !== following) {
    told.set(id, following);
    publish({ type: 'follow', id, following });
  }
  if (saved) publish({ type: 'followed', profile: saved.result });
});

/** Keeps a tap that is still being sent visible on a freshly loaded person. */
export function withPendingFollow<T extends { id: string; following: boolean; follower_count?: number }>(person: T): T {
  return withFollow(person, follows.pending(person.id) ?? person.following);
}

export function followPerson(person: { id: string; following: boolean }, onError?: OnError) {
  follows.set(person.id, !person.following).catch(error => report('İşlem tamamlanamadı', error, onError))
    .finally(() => { if (follows.pending(person.id) === undefined) told.delete(person.id); });
}

const clubFollows = createToggle((id, value) => api.followClub(id, value), (id, following, saved) => {
  publish({ type: 'club', id, change: club => withClubFollow(club, following) });
  if (saved) publish({ type: 'followed' });
});

export function followClub(club: Club, onError?: OnError) {
  clubFollows.set(club.id, !club.following).catch(error => report('İşlem tamamlanamadı', error, onError));
}

const memberships = createToggle((id, value) => api.joinClub(id, value), (id, join, saved) => publish({
  type: 'club', id, change: club => ({ ...club, membership: saved ? saved.result : join ? 'pending' : null }),
}));

/** Asks to become a member, or takes the request or the membership back. */
export function joinClub(club: Club, join: boolean) {
  const { membership } = club;
  memberships.set(club.id, join).then(saved => {
    // What was only for the members leaves the lists.
    if (saved === false) publish({ type: 'stale' });
  }).catch(error => {
    publish({ type: 'club', id: club.id, change: old => ({ ...old, membership }) });
    report('İşlem tamamlanamadı', error);
  });
}

export function withPendingClub<T extends Club>(club: T): T {
  const join = memberships.pending(club.id);
  const next = withClubFollow(club, clubFollows.pending(club.id) ?? club.following);
  return join === undefined || join === !!next.membership ? next : { ...next, membership: join ? 'pending' : null };
}

const seats = createToggle((id, value) => api.participate(id, value), (id, join, saved) => publish({
  type: 'activity', id, change: event => withParticipation(event, join, saved?.result.participation),
}));

export function withPendingSeat(event: Activity): Activity {
  const join = seats.pending(event.id);
  return join === undefined ? event : withParticipation(event, join);
}

export function participate(id: string, join: boolean, onError?: OnError) {
  seats.set(id, join).catch(error => report('İşlem tamamlanamadı', error, onError)).then(async () => {
    if (seats.pending(id) !== undefined) return;
    // Others may have joined or left in the meantime.
    const fresh = await api.activity(id);
    if (fresh && seats.pending(id) === undefined) publish({ type: 'activity', id, change: () => fresh, saved: true });
  }).catch(() => { /* The list brings the right numbers with its next load. */ });
}

export function closeListing(id: string, onError?: OnError) {
  publish({ type: 'closed', id });
  api.closeListing(id).catch(error => {
    // The lists take it back with their next load.
    publish({ type: 'new' });
    report('İlan kapatılamadı', error, onError);
  });
}

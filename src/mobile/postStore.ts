import { Alert } from 'react-native';
import { api, ApiError, errorMessage, Post, Reply, serverNow, sessionEnded } from './api';
import { createExpiry } from './expiry';
import { createToggle, eachPost, publish, subscribe, withLike, withRepost } from './timeline';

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

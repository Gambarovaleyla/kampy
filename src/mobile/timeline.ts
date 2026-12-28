import type { Activity, Club, Listing, Mix, Post, PostView, Reply, SocialProfile, Timeline } from './api';
import type { Category, QuestionState } from './categories';

/** Something that happened to a post. Every mounted list applies it in place instead of reloading. */
export type PostEvent =
  | { type: 'patch'; id: string; change: (post: Post) => Post; source?: { body: string | null }; leaves?: PostView }
  /** `author` and `source` are set only while the post still counts towards their totals. A `source` means it was a quote. */
  | { type: 'remove'; id: string; author?: string; source?: string; /** Its time is over; the owner still has it in the archive. */ expired?: boolean }
  | { type: 'undo'; id: string; author: string }
  /** The reader reported a post or took the report back. The rows stay in the lists, so that the post returns to its place. */
  | { type: 'reported'; id: string; reported: boolean }
  /** `saved` comes once the server knows it, so that a list may be loaded again. */
  | { type: 'pin'; id: string; author: string; pinned: boolean; saved?: boolean }
  /** The reader followed or left someone. It is shown before the server knows it. */
  | { type: 'follow'; id: string; following: boolean }
  /** The server knows about a followed person or club. `profile` is that person, with the right numbers. */
  | { type: 'followed'; profile?: SocialProfile }
  | { type: 'club'; id: string; change: <T extends Club>(club: T) => T }
  /** `saved` comes with the event as the server sees it. */
  | { type: 'activity'; id: string; change: (event: Activity) => Activity; saved?: boolean }
  /** An offer was closed. */
  | { type: 'closed'; id: string }
  /** `change` returns nothing when the comment was deleted. */
  | { type: 'comment'; id: string; change: (reply: Reply) => Reply | undefined }
  | { type: 'commented'; reply: Reply }
  | { type: 'stale' }
  /** The reader changed a collection of saved posts, or what is in it. */
  | { type: 'collections' }
  | { type: 'new'; only?: 'profile' };

type Listener = (event: PostEvent) => void;
const listeners = new Set<Listener>();

export function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function publish(event: PostEvent) {
  [...listeners].forEach(listener => listener(event));
}

/** Safe to repeat: the count moves only when the state does. */
export function withLike<T extends { liked: boolean; like_count: number }>(row: T, liked: boolean, count?: number): T {
  if (count === undefined && row.liked === liked) return row;
  return { ...row, liked, like_count: count ?? Math.max(0, row.like_count + (liked ? 1 : -1)) };
}

/** Safe to repeat, like withLike. */
export function withRepost(post: Post, reposted: boolean): Post {
  if (post.reposted === reposted) return post;
  return { ...post, reposted, repost_count: Math.max(0, post.repost_count + (reposted ? 1 : -1)) };
}

/** One quote more or fewer. Older servers send no separate number for quotes. */
export function withQuote(post: Post, step: 1 | -1): Post {
  return { ...post, repost_count: Math.max(0, post.repost_count + step),
    ...(post.quote_count === undefined ? {} : { quote_count: Math.max(0, post.quote_count + step) }) };
}

/** Changes a row and the original it carries when it is a repost. */
export function eachPost(row: Post, change: (post: Post) => Post): Post {
  const next = change(row);
  if (!next.original) return next;
  const original = eachPost(next.original, change);
  return original === next.original ? next : { ...next, original };
}

/** A repost is shown as its original. Older servers send no original; those rows stay as they are. */
export function unwrap(row: Post): { post: Post; sharer?: Post } {
  return row.is_repost && row.original ? { post: row.original, sharer: row } : { post: row };
}

/** Whether a row shows a post that the reader reported. */
export const isReported = (row: Post) => !!unwrap(row).post.reported;

export function applyPosts(posts: Post[], event: PostEvent, view: PostView = 'posts'): Post[] {
  switch (event.type) {
    case 'patch':
      return posts.filter(row => row.id !== event.id || event.leaves !== view).map(row => eachPost(row, post => {
        if (post.id === event.id) return event.change(post);
        return event.source && post.source?.id === event.id ? { ...post, source: { ...post.source, ...event.source } } : post;
      }));
    case 'remove':
      // A repost has nothing to show without its original.
      return posts.filter(row => row.id !== event.id && !(row.is_repost && row.source?.id === event.id)).map(row => eachPost(row, post =>
        post.id === event.source ? withQuote(post, -1)
          : post.source?.id === event.id ? { ...post, source: null } : post));
    case 'undo':
      return posts.filter(post => !(post.is_repost && post.author_id === event.author && post.source?.id === event.id))
        .map(row => eachPost(row, post => post.id === event.id ? withRepost(post, false) : post));
    case 'reported':
      return posts.map(row => eachPost(row, post => post.id === event.id ? { ...post, reported: event.reported }
        : post.source?.id === event.id ? { ...post, source: { ...post.source, reported: event.reported } } : post));
    case 'pin':
      return posts.map(row => eachPost(row, post =>
        post.author_id === event.author ? { ...post, pinned: event.pinned && post.id === event.id } : post));
    default:
      return posts;
  }
}

/** `author` is set for the list of one person's comments, where a new comment belongs on top. */
export function applyReplies(replies: Reply[], event: PostEvent, author?: string): Reply[] {
  switch (event.type) {
    case 'comment':
      return replies.flatMap(reply => reply.id === event.id ? event.change(reply) ?? [] : [reply]);
    case 'commented':
      return event.reply.author_id !== author || replies.some(reply => reply.id === event.reply.id) ? replies : [event.reply, ...replies];
    case 'remove':
      return replies.filter(reply => reply.post_id !== event.id);
    case 'patch': {
      const text = event.source;
      return text ? replies.map(reply => reply.post_id === event.id ? { ...reply, original: text.body ?? '' } : reply) : replies;
    }
    default:
      return replies;
  }
}

/** Safe to repeat, like withLike. */
export function withFollow<T extends { following: boolean; follower_count?: number }>(row: T, following: boolean): T {
  if (row.following === following) return row;
  return { ...row, following, ...(row.follower_count === undefined ? {} : { follower_count: Math.max(0, row.follower_count + (following ? 1 : -1)) }) };
}

export function applyActivities<T extends Activity[] | undefined>(events: T, event: PostEvent): T {
  return (event.type === 'activity' ? events?.map(row => row.id === event.id ? event.change(row) : row) : events) as T;
}

export function applyClub<T extends Club>(club: T, event: PostEvent): T {
  return event.type === 'club' && event.id === club.id ? event.change(club) : club;
}

export function applyProfile(profile: SocialProfile, event: PostEvent, me: string): SocialProfile {
  if ((event.type === 'remove' || event.type === 'undo') && event.author === profile.id) {
    return { ...profile, post_count: Math.max(0, profile.post_count - 1) };
  }
  if (event.type === 'follow' && profile.id === event.id) return withFollow(profile, event.following);
  if (event.type === 'followed' && profile.id === event.profile?.id) return event.profile;
  if (event.type === 'follow' && profile.id === me) {
    return { ...profile, following_count: Math.max(0, profile.following_count + (event.following ? 1 : -1)) };
  }
  return profile;
}

/** Whether a post still belongs in a filtered list after a change. */
export function inCategory(post: Pick<Post, 'category' | 'solved'>, category?: Category | null, state?: QuestionState | null) {
  return !category || (post.category === category && (!state || !!post.solved === (state === 'solved')));
}

export function applyTimeline(timeline: Timeline, event: PostEvent): Timeline {
  const { profile, category, state } = timeline;
  const posts = applyPosts(timeline.posts, event, timeline.view);
  const fewer = (event.type === 'remove' || event.type === 'undo') && !!profile && event.author === profile.id;
  return {
    ...timeline,
    // A new category or an accepted answer can move a post out of a filtered list.
    posts: category && event.type === 'patch' ? posts.filter(post => post.id !== event.id || inCategory(post, category, state)) : posts,
    profile: fewer ? { ...profile, post_count: Math.max(0, profile.post_count - 1) }
      : event.type === 'follow' && profile?.id === event.id ? withFollow(profile, event.following) : profile,
    events: applyActivities(timeline.events, event),
    listings: event.type === 'closed' ? timeline.listings?.filter(item => item.id !== event.id) : timeline.listings,
  };
}

export type FeedRow = { key: string; post: Post } | { key: string; event: Activity } | { key: string; listing: Listing };

/** Another order for the feed of the campus. What the reader has on screen now does not come first again. */
export function newMix(seen?: Pick<Timeline, 'posts'> | null): Mix {
  return { seed: String(1 + Math.floor(Math.random() * 999999999)), skip: (seen?.posts ?? []).slice(0, 60).map(post => post.id) };
}

/** The rows of a list. In the feed of the campus the events and offers stand between the posts: where the server put them, or at the time they were published. */
export function feedRows({ posts: all, events = [], listings = [], order }: Pick<Timeline, 'posts' | 'events' | 'listings' | 'order'>): FeedRow[] {
  const posts = all.filter(post => !isReported(post));
  if (order) {
    const found = new Map<string, FeedRow>();
    for (const post of posts) found.set(post.id, { key: post.id, post });
    for (const event of events) found.set('event-' + event.id, { key: 'event-' + event.id, event });
    for (const listing of listings) found.set('listing-' + listing.id, { key: 'listing-' + listing.id, listing });
    return order.flatMap(key => found.get(key) ?? []);
  }
  const extras: { at: string; row: FeedRow }[] = [
    ...events.map(event => ({ at: event.created_at ?? '', row: { key: 'event-' + event.id, event } })),
    ...listings.map(listing => ({ at: listing.created_at ?? '', row: { key: 'listing-' + listing.id, listing } })),
  ].sort((a, b) => a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  const rows: FeedRow[] = [];
  let next = 0;
  for (const post of posts) {
    while (next < extras.length && extras[next].at >= post.created_at) rows.push(extras[next++].row);
    rows.push({ key: post.id, post });
  }
  return [...rows, ...extras.slice(next).map(extra => extra.row)];
}

const added = <T extends { id: string }>(old: T[] = [], more: T[] = []) => [...old, ...more.filter(row => !old.some(known => known.id === row.id))];

/** The next page below what is already there. */
export function withPage(old: Timeline, page: Timeline): Timeline {
  return { ...page, posts: added(old.posts, page.posts), events: added(old.events, page.events), listings: added(old.listings, page.listings),
    ...(page.order ? { order: [...new Set([...old.order ?? [], ...page.order])] } : {}) };
}

/** The top of a list, to keep on the device. What was published before its last post belongs to the rest. */
export function firstPosts(page: Timeline, count: number): Timeline {
  if (page.posts.length <= count) return page;
  const posts = page.posts.slice(0, count);
  if (page.order) {
    const order = page.order.slice(0, page.order.indexOf(posts[count - 1].id) + 1);
    return { ...page, posts, order, events: page.events?.filter(row => order.includes('event-' + row.id)), listings: page.listings?.filter(row => order.includes('listing-' + row.id)), has_more: true };
  }
  const recent = (row: { created_at?: string }) => (row.created_at ?? '') >= posts[count - 1].created_at;
  return { ...page, posts, events: page.events?.filter(recent), listings: page.listings?.filter(recent), has_more: true };
}

/** Changes made while a request was on its way are applied to its response, so older data cannot undo them. */
export async function tracked<T>(load: () => Promise<T>, apply: (value: T, event: PostEvent) => T): Promise<T> {
  const missed: PostEvent[] = [];
  const stop = subscribe(event => missed.push(event));
  try {
    const value = await load();
    return missed.reduce(apply, value);
  } finally { stop(); }
}

/**
 * Shows a like or save at once and sends it in the background. Each post has its own queue, so one slow request
 * never blocks another post, and quick repeated taps end on the last choice. `set` resolves to the saved value,
 * or to nothing when an earlier tap is already doing the work or nothing changed.
 */
export function createToggle<R>(send: (id: string, value: boolean) => Promise<R>,
  show: (id: string, value: boolean, saved?: { result: R }) => void) {
  const jobs = new Map<string, { want: boolean }>();
  return {
    pending: (id: string) => jobs.get(id)?.want,
    async set(id: string, value: boolean): Promise<boolean | undefined> {
      const running = jobs.get(id);
      show(id, value);
      if (running) { running.want = value; return; }
      const job = { want: value };
      jobs.set(id, job);
      let saved = !value;
      let last: { result: R } | undefined;
      try {
        while (job.want !== saved) {
          const next = job.want;
          last = { result: await send(id, next) };
          saved = next;
        }
      } catch (error) {
        jobs.delete(id);
        show(id, saved);
        if (job.want !== saved) throw error;
        return;
      }
      jobs.delete(id);
      show(id, saved, last);
      return saved;
    },
  };
}

/**
 * Shows changed settings at once and sends them one after the other. A change that fails drops out again and the others stay.
 * `add` resolves to the saved value, or to nothing when an earlier change is already doing the work.
 */
export function createChanges<T, C>(send: (change: C) => Promise<T>, show: (value: T) => void, merge: (value: T, change: C) => T) {
  const queue: C[] = [];
  let saved: T;
  return {
    async add(now: T, change: C): Promise<T | undefined> {
      const idle = !queue.length;
      if (idle) saved = now;
      queue.push(change);
      show(queue.reduce(merge, saved));
      if (!idle) return;
      const failures: unknown[] = [];
      while (queue.length) {
        try { saved = await send(queue[0]); }
        catch (error) { failures.push(error); }
        queue.shift();
        show(queue.reduce(merge, saved));
      }
      if (failures.length) throw failures[0];
      return saved;
    },
  };
}

import type { Post } from './api';

const MINUTE = 60000;
type Timed = Pick<Post, 'expires_at'>;

/** What a timed post says about itself. `soon` marks the last ten minutes. */
export function timeLeft(post: Timed, now: number): { text: string; soon: boolean } | undefined {
  if (!post.expires_at) return;
  const minutes = Math.max(1, Math.ceil((Date.parse(post.expires_at) - now) / MINUTE));
  return { text: minutes < 60 ? `${minutes} dk kaldı` : `${Math.round(minutes / 60)} sa kaldı`, soon: minutes <= 10 };
}

export function isOver(post: Timed, now: number) {
  return !!post.expires_at && Date.parse(post.expires_at) <= now;
}

type Entry = Pick<Post, 'id' | 'author_id' | 'source'>;

/** Knows the timed posts that were loaded and reports each one once when its time is over, whichever lists show it. */
export function createExpiry(now: () => number, over: (post: Entry) => void) {
  const due = new Map<string, Entry & { at: number }>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function plan() {
    clearTimeout(timer);
    if (!due.size) return;
    const next = Math.min(...[...due.values()].map(post => post.at));
    // Slightly late, so that the server agrees when a list asks again.
    timer = setTimeout(run, Math.max(500, next - now() + 500));
  }

  function run() {
    const ended = [...due.values()].filter(post => post.at <= now());
    ended.forEach(post => due.delete(post.id));
    plan();
    ended.forEach(over);
  }

  return {
    /** Also takes back an earlier end, after the owner lifted it. */
    track({ id, author_id, source, expires_at }: Entry & Timed) {
      const at = expires_at ? Date.parse(expires_at) : undefined;
      if (due.get(id)?.at === at) return;
      if (at === undefined) due.delete(id);
      else due.set(id, { id, author_id, source, at });
      plan();
    },
    forget(id: string) {
      if (due.delete(id)) plan();
    },
  };
}

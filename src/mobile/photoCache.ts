/**
 * Keeps recently shown photos in memory only. A new session starts empty, so one account never sees
 * another account's photos, and the least recently used ones go first when the limit is reached.
 */
export function createPhotoCache(limit: number) {
  const photos = new Map<string, string>();
  const pending = new Map<string, Promise<string>>();
  let session = -1;
  let size = 0;

  function enter(next: number) {
    if (next === session) return;
    session = next;
    size = 0;
    photos.clear();
    pending.clear();
  }

  function peek(version: number, key: string): string | undefined {
    enter(version);
    const photo = photos.get(key);
    if (photo !== undefined) {
      photos.delete(key);
      photos.set(key, photo);
    }
    return photo;
  }

  function load(version: number, key: string, fetch: () => Promise<string>): Promise<string> {
    const cached = peek(version, key);
    if (cached !== undefined) return Promise.resolve(cached);
    const running = pending.get(key);
    if (running) return running;
    const task: Promise<string> = fetch().then(photo => {
      if (session === version && photo.length <= limit) {
        photos.set(key, photo);
        size += photo.length;
        for (const [oldest, value] of photos) {
          if (size <= limit) break;
          photos.delete(oldest);
          size -= value.length;
        }
      }
      return photo;
    }).finally(() => { if (pending.get(key) === task) pending.delete(key); });
    pending.set(key, task);
    return task;
  }

  return { peek, load };
}

export type PhotoFile = { name: string; uri: string; size: number };
export type PhotoDisk = {
  /** Oldest first. */
  list(): PhotoFile[];
  /** Bytes, or base64 text from older servers. */
  write(name: string, photo: Uint8Array | string): Promise<PhotoFile>;
  remove(file: PhotoFile): void;
};

/**
 * Keeps photos on the device, so that they appear at once the next time the app opens. The least recently used ones
 * go first when the limit is reached. Another session starts empty: one account never sees another account's photos.
 * Only `open` keeps what is there, for an account whose photos are in a folder of their own.
 */
export function createPhotoStore(disk: PhotoDisk, limit: number) {
  // The app starts with session 0, which continues where it left off; signing in always starts a new one.
  let session = 0;
  // Raised whenever everything is removed, so a download from before is not kept.
  let round = 0;
  let size = 0;
  let files: Map<string, PhotoFile> | undefined;
  const pending = new Map<string, Promise<string>>();

  function opened() {
    if (!files) {
      const stored = disk.list();
      files = new Map(stored.map(file => [file.name, file]));
      size = stored.reduce((sum, file) => sum + file.size, 0);
      trim(files);
    }
    return files;
  }

  function drop(kept: Map<string, PhotoFile>, file: PhotoFile) {
    kept.delete(file.name);
    size -= file.size;
    disk.remove(file);
  }

  function trim(kept: Map<string, PhotoFile>, most = limit) {
    for (const file of [...kept.values()]) {
      if (size <= most) break;
      drop(kept, file);
    }
  }

  function clear() {
    round++;
    pending.clear();
    const kept = opened();
    for (const file of [...kept.values()]) drop(kept, file);
  }

  /** Goes on with the photos of another folder. `change` makes the disk use it. The folder that is left keeps a quarter of the limit. */
  function open(next: number, change: () => void) {
    trim(opened(), limit / 4);
    round++;
    pending.clear();
    files = undefined;
    size = 0;
    change();
    session = next;
  }

  function enter(next: number) {
    if (next === session) return;
    session = next;
    clear();
  }

  function peek(version: number, name: string): string | undefined {
    enter(version);
    const kept = opened();
    const file = kept.get(name);
    if (!file) return;
    kept.delete(name);
    kept.set(name, file);
    return file.uri;
  }

  function load(version: number, name: string, fetch: () => Promise<Uint8Array | string>): Promise<string> {
    const cached = peek(version, name);
    if (cached !== undefined) return Promise.resolve(cached);
    const running = pending.get(name);
    if (running) return running;
    const started = round;
    const current = () => { if (started !== round) throw new Error('The session has changed.'); };
    const task: Promise<string> = fetch().then(async photo => {
      current();
      const file = await disk.write(name, photo);
      if (started !== round) disk.remove(file);
      current();
      const kept = opened();
      kept.set(name, file);
      size += file.size;
      trim(kept);
      return file.uri;
    }).finally(() => { if (pending.get(name) === task) pending.delete(name); });
    pending.set(name, task);
    return task;
  }

  return { peek, load, clear, open };
}

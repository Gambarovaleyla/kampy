import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { createPhotoStore, PhotoDisk } from './photoStore';

// Private to the app. The system may empty this folder when the device runs out of space, and signing out always does.
const web = Platform.OS === 'web';

/** Every account on this phone has its own folders. The first one keeps the names from before there were several. */
let slot = 0;

function folder(name: string) {
  const directory = new Directory(Paths.cache, 'kampy', slot ? `${name}-${slot}` : name);
  directory.create({ intermediates: true, idempotent: true });
  return directory;
}

const deviceDisk: PhotoDisk = {
  list() {
    try {
      const files = folder('photos').list().filter(entry => entry instanceof File);
      // A write that was cut off.
      files.filter(file => file.name.endsWith('.part')).forEach(file => file.delete());
      return files.filter(file => file.name.endsWith('.jpg'))
        .map(file => ({ name: file.name, uri: file.uri, size: file.size, time: file.modificationTime ?? 0 }))
        .sort((a, b) => a.time - b.time);
    } catch { return []; }
  },
  async write(name, photo) {
    const file = new File(folder('photos'), name + '.part');
    await file.write(photo, typeof photo === 'string' ? { encoding: 'base64' } : undefined);
    const done = new File(folder('photos'), name);
    if (done.exists) done.delete();
    file.rename(name);
    return { name, uri: done.uri, size: done.size };
  },
  remove(file) {
    try { new File(file.uri).delete(); } catch { /* Already gone. */ }
  },
};

/** Browsers get no folder, so photos last until the page closes. */
const memoryDisk: PhotoDisk = {
  list: () => [],
  async write(name, photo) {
    if (typeof photo === 'string') return { name, uri: 'data:image/jpeg;base64,' + photo, size: photo.length };
    return { name, uri: URL.createObjectURL(new Blob([photo as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })), size: photo.length };
  },
  remove(file) { if (file.uri.startsWith('blob:')) URL.revokeObjectURL(file.uri); },
};

export const photos = createPhotoStore(web ? memoryDisk : deviceDisk, web ? 24_000_000 : 150_000_000);

type SavedName = 'account' | 'feed' | 'draft' | 'draft-photos';

/** Small pieces that let the app open without a connection. Losing one is harmless, so errors are ignored. */
export function save(name: SavedName, value: unknown) {
  if (web) return;
  try {
    const file = new File(folder('saved'), name + '.json');
    if (value !== undefined) file.writeSync(JSON.stringify(value));
    else if (file.exists) file.delete();
  } catch { /* For example a full device. */ }
}

export function saved<T>(name: SavedName): T | undefined {
  if (web) return;
  try {
    const file = new File(folder('saved'), name + '.json');
    return file.exists ? JSON.parse(file.textSync()) as T : undefined;
  } catch { return; }
}

/** From here on everything is read from and saved to the folders of this account. */
export function openDevice(next: number, session: number) {
  if (web) photos.clear();
  if (next !== slot) photos.open(session, () => { slot = next; });
}

/** Removes everything that belongs to the open account from this device. */
export function clearDevice() {
  photos.clear();
  for (const name of ['account', 'feed', 'draft', 'draft-photos'] as const) save(name, undefined);
}

import assert from 'node:assert/strict';
import { createPhotoStore } from '../../src/mobile/photoStore.ts';

/** Stands in for the photo folder of the phone. */
function folder(stored = []) {
  const files = new Map(stored.map(([name, size]) => [name, size]));
  return {
    files,
    list: () => [...files].map(([name, size]) => ({ name, uri: 'file:///' + name, size })),
    async write(name, photo) { files.set(name, photo.length); return { name, uri: 'file:///' + name, size: photo.length }; },
    remove(file) { files.delete(file.name); },
  };
}
const disk = folder();
const store = createPhotoStore(disk, 10);
let fetches = 0;
const photo = size => async () => { fetches++; return new Uint8Array(size); };

// Simultaneous and later reads share one request.
assert.deepEqual(await Promise.all([store.load(0, 'a', photo(4)), store.load(0, 'a', photo(4))]), ['file:///a', 'file:///a']);
await store.load(0, 'a', photo(4));
assert.equal(fetches, 1);

// The least recently used photo leaves first.
await store.load(0, 'b', photo(4));
store.peek(0, 'a');
await store.load(0, 'c', photo(4));
assert.deepEqual([...disk.files.keys()], ['a', 'c']);
assert.equal(store.peek(0, 'b'), undefined);

// A failed photo can be requested again.
await assert.rejects(store.load(0, 'd', async () => { throw new Error('offline'); }));
assert.equal(await store.load(0, 'd', photo(1)), 'file:///d');

// The next start finds the photos without asking the server, and removes the oldest above the limit.
const reopenedDisk = folder([['old', 6], ['a', 4], ['c', 4]]);
const reopened = createPhotoStore(reopenedDisk, 10);
assert.equal(reopened.peek(0, 'a'), 'file:///a');
assert.equal(reopened.peek(0, 'old'), undefined);
assert.deepEqual([...reopenedDisk.files.keys()], ['a', 'c']);

// Signing in starts empty, and a response from before is neither shown nor kept.
let finish;
const late = store.load(0, 'late', () => new Promise(resolve => { finish = () => resolve(new Uint8Array(1)); }));
assert.equal(store.peek(1, 'a'), undefined);
assert.equal(disk.files.size, 0);
finish();
await assert.rejects(late);
assert.equal(disk.files.size, 0);

// Signing out while a photo is being written.
let written;
const slow = folder();
const write = slow.write;
slow.write = async (...args) => { await new Promise(resolve => { written = resolve; }); return write(...args); };
const leaving = createPhotoStore(slow, 10);
const unfinished = leaving.load(0, 'a', photo(1));
await new Promise(resolve => setTimeout(resolve, 0));
leaving.clear();
written();
await assert.rejects(unfinished);
assert.equal(slow.files.size, 0);

// Another account on this phone has a folder of its own. The one that is left keeps its newest photos, but not all of them.
const folders = [folder(), folder()];
let at = 0;
const shared = createPhotoStore({ list: () => folders[at].list(), write: (...args) => folders[at].write(...args), remove: file => folders[at].remove(file) }, 16);
for (const name of ['a', 'b', 'c']) await shared.load(0, name, photo(4));
let arrive;
const cut = shared.load(0, 'late', () => new Promise(resolve => { arrive = () => resolve(new Uint8Array(1)); }));
shared.open(5, () => { at = 1; });
arrive();
await assert.rejects(cut);
assert.equal(shared.peek(5, 'c'), undefined);
await shared.load(5, 'z', photo(4));
shared.open(6, () => { at = 0; });
assert.equal(shared.peek(6, 'c'), 'file:///c');
assert.deepEqual(folders.map(item => [...item.files.keys()]), [['c'], ['z']]);
console.log('Photo store checks passed.');

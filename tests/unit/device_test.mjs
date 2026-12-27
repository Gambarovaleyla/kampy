import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const compile = name => ts.transpileModule(readFileSync(new URL(`../../src/mobile/${name}.ts`, import.meta.url), 'utf8'), { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;
const sources = { './device': compile('device'), './photoStore': compile('photoStore') };

// The folder of the phone, with the rules of the native module: no overwriting by rename, and deleting needs a file.
const entries = new Map();
let full = false;
const join = parts => parts.map(part => typeof part === 'string' ? part : part.uri).join('/');
class File {
  constructor(...parts) { this.uri = join(parts); }
  get name() { return this.uri.split('/').pop(); }
  get exists() { return entries.has(this.uri); }
  get size() { return entries.get(this.uri)?.content.length ?? 0; }
  get modificationTime() { return entries.get(this.uri)?.time ?? null; }
  writeSync(content) {
    if (full) throw new Error('No space');
    entries.set(this.uri, { content, time: entries.size });
  }
  async write(content, options) { this.writeSync(options?.encoding === 'base64' ? Buffer.from(content, 'base64') : content); }
  textSync() { return entries.get(this.uri).content; }
  delete() { if (!entries.delete(this.uri)) throw new Error('Missing file'); }
  rename(name) {
    const next = this.uri.slice(0, this.uri.lastIndexOf('/') + 1) + name;
    if (entries.has(next)) throw new Error('File exists');
    entries.set(next, entries.get(this.uri));
    entries.delete(this.uri);
    this.uri = next;
  }
}
class Directory {
  constructor(...parts) { this.uri = join(parts); }
  create(options) { assert.deepEqual({ ...options }, { intermediates: true, idempotent: true }); }
  list() { return [...entries.keys()].filter(uri => uri.startsWith(this.uri + '/')).map(uri => new File(uri)); }
}

/** Every call is a new start of the app on the same phone. */
function open() {
  const load = name => {
    const exports = {};
    runInNewContext(sources[name], { exports, Map, Promise, JSON, require: wanted => sources[wanted] ? load(wanted)
      : wanted === 'react-native' ? { Platform: { OS: 'android' } } : { File, Directory, Paths: { cache: 'file:///cache' } } });
    return exports;
  };
  return load('./device');
}
const stored = () => [...entries.keys()].map(uri => uri.replace('file:///cache/kampy/', '')).sort();

const first = open();
assert.equal(first.saved('feed'), undefined);
first.save('account', { id: '1' });
first.save('feed', { user: '1', page: { posts: [{ id: '42' }] } });
first.save('draft', { body: 'Yarım kalan' });
const uri = await first.photos.load(0, 'ab-small.jpg', async () => new Uint8Array(5));
assert.equal(uri, 'file:///cache/kampy/photos/ab-small.jpg');
await first.photos.load(0, 'cd-large.jpg', async () => Buffer.from('jpeg').toString('base64'));
assert.deepEqual(stored(), ['photos/ab-small.jpg', 'photos/cd-large.jpg', 'saved/account.json', 'saved/draft.json', 'saved/feed.json']);

// The next start, also without a connection, finds everything; a photo that was cut off is removed.
entries.set('file:///cache/kampy/photos/ef-large.jpg.part', { content: 'half', time: 0 });
const second = open();
assert.equal(second.photos.peek(0, 'ab-small.jpg'), uri);
assert.equal(second.photos.peek(0, 'ef-large.jpg'), undefined);
assert.equal(stored().some(name => name.endsWith('.part')), false);
assert.equal(second.saved('feed').page.posts[0].id, '42');
assert.equal(second.saved('draft').body, 'Yarım kalan');
second.save('draft', undefined);
assert.equal(second.saved('draft'), undefined);

// A damaged file or a full device never stops the app.
entries.set('file:///cache/kampy/saved/feed.json', { content: '{"user":', time: 0 });
assert.equal(second.saved('feed'), undefined);
full = true;
second.save('feed', { user: '1' });
await assert.rejects(second.photos.load(0, 'gh-large.jpg', async () => new Uint8Array(5)));
full = false;

// Signing out leaves nothing of the account behind.
second.save('draft-photos', ['jpeg']);
second.clearDevice();
assert.deepEqual(stored(), []);
second.clearDevice();

// Two accounts on one phone: each finds its own draft and photos again, and signing out empties one of them.
const both = open();
both.save('draft', { body: 'Öğrenci' });
await both.photos.load(0, 'ab-small.jpg', async () => new Uint8Array(5));
both.openDevice(1, 1);
assert.equal(both.saved('draft'), undefined);
assert.equal(both.photos.peek(1, 'ab-small.jpg'), undefined);
both.save('draft', { body: 'Kulüp' });
await both.photos.load(1, 'cd-small.jpg', async () => new Uint8Array(5));
both.openDevice(0, 2);
assert.equal(both.saved('draft').body, 'Öğrenci');
assert.equal(both.photos.peek(2, 'ab-small.jpg'), 'file:///cache/kampy/photos/ab-small.jpg');
assert.equal(both.photos.peek(2, 'cd-small.jpg'), undefined);
both.openDevice(1, 3);
both.clearDevice();
assert.deepEqual(stored(), ['photos/ab-small.jpg', 'saved/draft.json']);
console.log('Device storage checks passed.');

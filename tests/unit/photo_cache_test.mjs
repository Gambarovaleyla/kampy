import assert from 'node:assert/strict';
import { createPhotoCache } from '../../src/mobile/photoCache.ts';

const cache = createPhotoCache(10);
let fetches = 0;
const photo = value => async () => { fetches++; return value; };

// Simultaneous and later reads share one request.
assert.deepEqual(await Promise.all([cache.load(1, 'a', photo('aaaa')), cache.load(1, 'a', photo('aaaa'))]), ['aaaa', 'aaaa']);
await cache.load(1, 'a', photo('aaaa'));
assert.equal(fetches, 1);
assert.equal(cache.peek(1, 'a'), 'aaaa');

// The least recently used photo leaves first.
await cache.load(1, 'b', photo('bbbb'));
cache.peek(1, 'a');
await cache.load(1, 'c', photo('cccc'));
assert.equal(cache.peek(1, 'b'), undefined);
assert.equal(cache.peek(1, 'a'), 'aaaa');
assert.equal(cache.peek(1, 'c'), 'cccc');

// A photo above the limit is returned without emptying the cache.
assert.equal(await cache.load(1, 'big', photo('x'.repeat(11))), 'x'.repeat(11));
assert.equal(cache.peek(1, 'big'), undefined);
assert.equal(cache.peek(1, 'a'), 'aaaa');

// A failed photo can be requested again.
await assert.rejects(cache.load(1, 'd', async () => { throw new Error('offline'); }));
assert.equal(await cache.load(1, 'd', photo('dd')), 'dd');

// Another session sees nothing from before, including a late response.
let finish;
const late = cache.load(1, 'late', () => new Promise(resolve => { finish = resolve; }));
assert.equal(cache.peek(2, 'a'), undefined);
finish('old');
await late;
assert.equal(cache.peek(2, 'late'), undefined);
console.log('Photo cache checks passed.');

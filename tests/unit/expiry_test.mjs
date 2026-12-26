import assert from 'node:assert/strict';
import { createExpiry, isOver, timeLeft } from '../../src/mobile/expiry.ts';

const now = Date.parse('2026-12-26T12:00:00Z');
const until = seconds => ({ expires_at: new Date(now + seconds * 1000).toISOString() });
const left = seconds => { const { text, soon } = timeLeft(until(seconds), now); return [text, soon]; };
assert.equal(timeLeft({ expires_at: null }, now), undefined);
assert.equal(timeLeft({}, now), undefined);
assert.deepEqual(left(86400), ['24 sa kaldı', false]);
assert.deepEqual(left(3 * 3600 - 60), ['3 sa kaldı', false]);
assert.deepEqual(left(3600), ['1 sa kaldı', false]);
assert.deepEqual(left(59 * 60), ['59 dk kaldı', false]);
assert.deepEqual(left(10 * 60 + 1), ['11 dk kaldı', false]);
assert.deepEqual(left(10 * 60), ['10 dk kaldı', true]);
assert.deepEqual(left(1), ['1 dk kaldı', true]);
assert.deepEqual([isOver(until(1), now), isOver(until(0), now), isOver({ expires_at: null }, now), isOver({}, now)], [false, true, false, false]);

// Every post is reported once, however many lists loaded it, unless it was kept or removed before.
const over = [];
const expiry = createExpiry(() => Date.now(), post => over.push([post.id, post.author_id]));
const post = (id, ms) => ({ id, author_id: '1', source: null, expires_at: ms === null ? null : new Date(Date.now() + ms).toISOString() });
const first = post('1', 50);
expiry.track(first);
expiry.track({ ...first });
expiry.track(post('2', -1000));
expiry.track(post('3', 50));
expiry.track(post('3', null));
expiry.track(post('4', 50));
expiry.forget('4');
expiry.track(post('5', 3600000));
expiry.track(post('6', null));
assert.deepEqual(over, []);
await new Promise(resolve => setTimeout(resolve, 900));
assert.deepEqual(over.sort(), [['1', '1'], ['2', '1']]);
expiry.forget('5');
console.log('Timed post checks passed.');

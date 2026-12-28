import assert from 'node:assert/strict';
import { applyActivities, applyClub, applyPosts, applyProfile, applyReplies, applyTimeline, createChanges, createToggle, feedRows, firstPosts, newMix, publish, subscribe, tracked, unwrap, withLike, withPage, withQuote, withRepost } from '../../src/mobile/timeline.ts';

const post = (id, extra = {}) => ({ id, author_id: '1', body: 'Metin ' + id, liked: false, like_count: 2, saved: false, pinned: false,
  reposted: false, repost_count: 0, is_repost: false, source: null, ...extra });
const ids = posts => posts.map(item => item.id);
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const tick = () => new Promise(resolve => setTimeout(resolve));

// Events and offers stand between the posts at the time they were published, and each of them once.
const timed = (id, minute) => ({ id, created_at: `2026-12-27T10:${minute}:00Z` });
const top = { view: 'posts', profile: null, has_more: true, posts: [timed('9', '30'), timed('8', '20')], events: [timed('1', '25')], listings: [timed('1', '40'), timed('2', '20')] };
const keys = page => feedRows(page).map(row => row.key);
assert.deepEqual(keys(top), ['listing-1', '9', 'event-1', 'listing-2', '8']);
const whole = withPage(top, { ...top, has_more: false, posts: [timed('8', '20'), timed('7', '10')], events: [timed('1', '25'), timed('3', '05')], listings: [] });
assert.deepEqual(keys(whole), ['listing-1', '9', 'event-1', 'listing-2', '8', '7', 'event-3']);
assert.equal(whole.has_more, false);
assert.deepEqual([keys(firstPosts(whole, 2)), firstPosts(whole, 2).has_more], [keys(top), true]);
assert.equal(firstPosts(whole, 3), whole);
assert.deepEqual(keys({ posts: [], events: [timed('1', '25')] }), ['event-1']);
assert.deepEqual(keys({ posts: [timed('9', '30')] }), ['9']);

// A shuffled feed keeps the order of the server, also when a row is replaced, and has every row once.
const mixed = { ...top, posts: [timed('2', '10'), timed('9', '30')], events: [timed('1', '25')], listings: [timed('4', '40')], order: ['2', 'listing-4', '9', 'event-1'] };
assert.deepEqual(keys(mixed), mixed.order);
assert.deepEqual(keys({ ...mixed, posts: [timed('9', '30')] }), ['listing-4', '9', 'event-1']);
const longer = withPage(mixed, { ...mixed, posts: [timed('9', '30'), timed('5', '50')], events: [], listings: [timed('6', '01')], order: ['9', 'listing-6', '5'], has_more: false });
assert.deepEqual(keys(longer), ['2', 'listing-4', '9', 'event-1', 'listing-6', '5']);
assert.deepEqual([keys(firstPosts(longer, 2)), firstPosts(longer, 2).has_more], [['2', 'listing-4', '9'], true]);
assert.equal('order' in whole, false);
const [one, two] = [newMix(), newMix({ posts: Array.from({ length: 80 }, (_, i) => post(String(i))) })];
assert.match(one.seed, /^[1-9]\d{0,8}$/);
assert.deepEqual([one.skip, two.skip.length, one.seed === two.seed], [[], 60, false]);

// Counts move once, never below zero, and the server's number wins.
const liked = withLike(post('1'), true);
assert.deepEqual([liked.liked, liked.like_count], [true, 3]);
assert.equal(withLike(liked, true), liked);
assert.equal(withLike({ liked: true, like_count: 0 }, false).like_count, 0);
assert.equal(withLike(liked, true, 9).like_count, 9);

// A change keeps the order and leaves other rows untouched.
const list = [post('3'), post('2', { source: { id: '1', body: 'Eski' } }), post('1')];
const patched = applyPosts(list, { type: 'patch', id: '1', change: old => ({ ...old, body: 'Yeni' }), source: { body: 'Yeni' } });
assert.deepEqual(ids(patched), ['3', '2', '1']);
assert.equal(patched[0], list[0]);
assert.equal(patched[1].source.body, 'Yeni');
assert.equal(patched[2].body, 'Yeni');

// Only the matching collection drops a post when its like is removed.
const unlike = { type: 'patch', id: '2', change: old => old, leaves: 'liked' };
assert.deepEqual(ids(applyPosts(list, unlike, 'liked')), ['3', '1']);
assert.deepEqual(ids(applyPosts(list, unlike, 'saved')), ['3', '2', '1']);

// Deleting and undoing a repost update the original and the profile total.
const reposts = [post('5', { is_repost: true, source: { id: '4' } }), post('4', { reposted: true, repost_count: 2 })];
const undone = applyPosts(reposts, { type: 'undo', id: '4', author: '1' });
assert.deepEqual(ids(undone), ['4']);
assert.deepEqual([undone[0].reposted, undone[0].repost_count], [false, 1]);
assert.deepEqual(ids(applyPosts(reposts, { type: 'undo', id: '4', author: '2' })), ['5', '4']);
assert.equal(applyPosts(list, { type: 'remove', id: '1' })[1].source, null);
assert.equal(applyPosts(reposts, { type: 'remove', id: '9', source: '4' })[1].repost_count, 1);
const [quoted] = applyPosts([post('4', { repost_count: 2, quote_count: 1 })], { type: 'remove', id: '9', source: '4' });
assert.deepEqual([quoted.repost_count, quoted.quote_count], [1, 0]);
assert.deepEqual([withQuote(quoted, 1).repost_count, withQuote(quoted, 1).quote_count], [2, 1]);
assert.equal('quote_count' in withQuote(post('4'), 1), false);
const timeline = { view: 'posts', posts: list, has_more: false, profile: { id: '1', post_count: 3 } };
assert.equal(applyTimeline(timeline, { type: 'remove', id: '1', author: '1' }).profile.post_count, 2);
assert.equal(applyTimeline(timeline, { type: 'remove', id: '1' }).profile.post_count, 3);

// A repost is shown as its original, and every change reaches the copy it carries.
const original = post('8', { author_id: '2', repost_count: 1 });
const shared = post('9', { is_repost: true, source: { id: '8', body: 'Metin 8' }, original });
assert.equal(unwrap(shared).post, original);
assert.equal(unwrap(shared).sharer, shared);
assert.deepEqual(unwrap(original), { post: original });
assert.equal(unwrap({ ...shared, original: undefined }).post.id, '9');
const [both, plain] = applyPosts([shared, original], { type: 'patch', id: '8', change: old => withLike(old, true) });
assert.deepEqual([both.liked, both.original.liked, both.original.like_count, plain.liked], [false, true, 3, true]);
assert.equal(applyPosts([shared], { type: 'patch', id: '7', change: old => ({ ...old }) })[0], shared);
assert.deepEqual(applyPosts([shared, original], { type: 'remove', id: '8' }), []);
const mine = post('10', { is_repost: true, author_id: '5', source: { id: '8' }, original: { ...original, reposted: true, repost_count: 2 } });
const theirs = { ...shared, original: mine.original };
const kept = applyPosts([mine, theirs], { type: 'undo', id: '8', author: '5' });
assert.deepEqual(ids(kept), ['9']);
assert.deepEqual([kept[0].original.reposted, kept[0].original.repost_count], [false, 1]);
const again = withRepost(original, true);
assert.deepEqual([again.reposted, again.repost_count, withRepost(again, true) === again], [true, 2, true]);

// Comments change in place too, in a thread and in the list of a profile.
const reply = (id, extra = {}) => ({ id, author_id: '1', post_id: '8', body: 'Yorum', original: 'Eski', liked: false, like_count: 0, ...extra });
const replies = [reply('3'), reply('2', { post_id: '7' })];
const loved = applyReplies(replies, { type: 'comment', id: '2', change: old => withLike(old, true) });
assert.deepEqual([loved[0] === replies[0], loved[1].like_count], [true, 1]);
assert.deepEqual(ids(applyReplies(replies, { type: 'comment', id: '3', change: () => undefined })), ['2']);
assert.deepEqual(ids(applyReplies(replies, { type: 'remove', id: '8' })), ['2']);
assert.equal(applyReplies(replies, { type: 'patch', id: '8', change: old => old, source: { body: 'Yeni' } })[0].original, 'Yeni');
const written = { type: 'commented', reply: reply('4') };
assert.deepEqual(ids(applyReplies(replies, written, '1')), ['4', '3', '2']);
assert.deepEqual(ids(applyReplies([written.reply], written, '1')), ['4']);
assert.equal(applyReplies(replies, written, '9'), replies);
assert.equal(applyReplies(replies, written), replies);

const person = { id: '1', post_count: 1, following_count: 1 };
assert.equal(applyProfile(person, { type: 'follow', following: true }, '1').following_count, 2);
assert.equal(applyProfile(person, { type: 'follow', following: false }, '2'), person);
assert.equal(applyProfile(person, { type: 'undo', id: '8', author: '1' }, '1').post_count, 0);
assert.equal(applyProfile(person, { type: 'remove', id: '8', author: '2' }, '1'), person);

// Only one post per author stays pinned.
const pins = applyPosts([post('1', { pinned: true }), post('2'), post('3', { author_id: '7', pinned: true })],
  { type: 'pin', id: '2', author: '1', pinned: true });
assert.deepEqual(pins.map(item => item.pinned), [false, true, true]);

// A response that was already on its way cannot undo a newer change.
const response = deferred();
const loading = tracked(() => response.promise, (posts, event) => applyPosts(posts, event));
publish({ type: 'patch', id: '1', change: old => withLike(old, true) });
response.resolve([post('1')]);
assert.equal((await loading)[0].liked, true);

let received = 0;
const stop = subscribe(() => { received++; });
publish({ type: 'new' });
stop();
publish({ type: 'new' });
assert.equal(received, 1);

// Shown before the server answers, and one slow post does not block another.
let sent = [];
let shown = [];
const toggle = createToggle((id, value) => {
  const job = deferred();
  sent.push({ id, value, ...job });
  return job.promise;
}, (id, value, saved) => shown.push([id, value, saved?.result]));
const first = toggle.set('a', true);
assert.deepEqual(shown, [['a', true, undefined]]);
assert.equal(toggle.pending('a'), true);
const second = toggle.set('b', true);
sent[1].resolve('b');
await second;
assert.equal(toggle.pending('b'), undefined);
assert.equal(toggle.pending('a'), true);
sent[0].resolve('a');
assert.equal(await first, true);
assert.deepEqual(shown.at(-1), ['a', true, 'a']);

// Fast taps never overlap for one post and end on the last choice.
sent = [];
const tapped = toggle.set('c', true);
void toggle.set('c', false);
assert.equal(sent.length, 1);
sent[0].resolve(1);
await tick();
assert.deepEqual(sent.map(item => item.value), [true, false]);
sent[1].resolve(2);
assert.equal(await tapped, false);
assert.deepEqual(shown.at(-1), ['c', false, 2]);

// A failure returns to the last saved state and reports it.
sent = [];
const failed = toggle.set('d', true);
sent[0].reject(new Error('offline'));
await assert.rejects(failed, /offline/);
assert.deepEqual(shown.at(-1), ['d', false, undefined]);
assert.equal(toggle.pending('d'), undefined);

// If the user already went back to that state, there is nothing to report.
sent = [];
const reverted = toggle.set('e', true);
void toggle.set('e', false);
sent[0].reject(new Error('offline'));
assert.equal(await reverted, undefined);
assert.deepEqual(shown.at(-1), ['e', false, undefined]);

// A followed person changes at once and only once; the server's numbers win.
const visited = { id: '7', following: false, follower_count: 4, following_count: 2, post_count: 0 };
const follow = { type: 'follow', id: '7', following: true };
const followed = applyProfile(visited, follow, '1');
assert.deepEqual([followed.following, followed.follower_count, followed.following_count], [true, 5, 2]);
assert.equal(applyProfile(followed, follow, '1'), followed);
assert.equal(applyProfile(followed, { type: 'followed', profile: { ...visited, follower_count: 9 } }, '1').follower_count, 9);
assert.equal(applyProfile(followed, { type: 'followed' }, '1'), followed);
assert.equal(applyTimeline({ view: 'posts', posts: [], profile: visited }, follow).profile.follower_count, 5);

// Clubs, events and offers change in every list that shows them.
const club = { id: '3', following: false };
const clubEvent = { type: 'club', id: '3', change: old => ({ ...old, following: true }) };
assert.equal(applyClub(club, clubEvent).following, true);
assert.equal(applyClub({ ...club, id: '4' }, clubEvent).following, false);
const joined = { type: 'activity', id: '1', change: old => ({ ...old, participation: 'joined' }) };
assert.deepEqual(applyActivities([{ id: '1' }, { id: '2' }], joined), [{ id: '1', participation: 'joined' }, { id: '2' }]);
assert.equal(applyActivities(undefined, joined), undefined);
assert.equal(applyTimeline(top, joined).events[0].participation, 'joined');
assert.deepEqual(applyTimeline(top, { type: 'closed', id: '1' }).listings.map(row => row.id), ['2']);

// Settings change at once, are sent one by one, and only the failed one drops out.
const calls = [];
const values = [];
const changes = createChanges(change => { const job = deferred(); calls.push({ change, ...job }); return job.promise; }, value => values.push(value), (old, change) => ({ ...old, ...change }));
const work = changes.add({ a: 0, b: 0 }, { a: 1 });
assert.deepEqual(values.at(-1), { a: 1, b: 0 });
assert.equal(await changes.add({ a: 1, b: 0 }, { b: 1 }), undefined);
assert.deepEqual(values.at(-1), { a: 1, b: 1 });
assert.equal(calls.length, 1);
calls[0].reject(new Error('offline'));
await tick();
assert.deepEqual(values.at(-1), { a: 0, b: 1 });
calls[1].resolve({ a: 0, b: 1 });
await assert.rejects(work, /offline/);
assert.deepEqual(values.at(-1), { a: 0, b: 1 });
const third = changes.add({ a: 0, b: 1 }, { a: 2 });
calls[2].resolve({ a: 2, b: 1 });
assert.deepEqual(await third, { a: 2, b: 1 });

// A reported post is not shown, nor what carries it, and returns to its place when the report is taken back.
const told = { posts: [post('3'), post('2', { is_repost: true, source: { id: '1' }, original: post('1') }), post('1'), post('4', { source: { id: '1', body: 'x' } })] };
const report = (list, reported) => ({ posts: applyPosts(list.posts, { type: 'reported', id: '1', reported }) });
const without = report(told, true);
assert.deepEqual(keys(without), ['3', '4']);
assert.equal(without.posts[3].source.reported, true);
assert.deepEqual(keys({ ...without, order: ['1', '4', '3'] }), ['4', '3']);
assert.deepEqual(keys(report(without, false)), ['3', '2', '1', '4']);
assert.equal(report(without, false).posts[3].source.reported, false);
console.log('Timeline checks passed.');

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const compile = name => ts.transpileModule(readFileSync(new URL(`../../src/mobile/${name}.ts`, import.meta.url), 'utf8'), { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} }).outputText;
const sources = Object.fromEntries(['api', 'accounts', 'links', 'connection'].map(name => ['./' + name, compile(name)]));

const expired = { access_token: 'old', refresh_token: 'original', expires_at: 1 };
const renewed = { access_token: 'new', refresh_token: 'next', expires_at: Math.floor(Date.now() / 1000) + 900 };
const user = { id: '12' };
let stored = JSON.stringify(expired);
let reads = 0;
let writeError = false;
// Everything but the session in the first slot.
const vault = new Map();
const main = 'kampy.session.v1';
const modules = {
  'react-native': { Platform: { OS: 'ios' } },
  'expo-crypto': { getRandomBytesAsync: async size => randomBytes(size) },
  'expo-secure-store': {
    async getItemAsync(key) {
      if (key !== main) return vault.get(key) ?? null;
      reads++;
      return stored;
    },
    async setItemAsync(key, value) {
      if (writeError) throw new Error('locked');
      if (key === main) stored = value;
      else vault.set(key, value);
    },
    async deleteItemAsync(key) {
      if (key === main) stored = null;
      else vault.delete(key);
    },
  },
};
const ok = data => ({ ok: true, json: async () => ({ data }) });
const unauthorized = code => ({ ok: false, status: 401, json: async () => ({ error: { code } }) });
function start(fetch) {
  const load = name => {
    const exports = {};
    // The app waits between attempts; the test does not.
    // Long timers, such as looking for the server while offline, must not keep the test open.
    const soon = (run, ms) => ms >= 5000 ? setTimeout(run, ms).unref() : setTimeout(run, 0);
    runInNewContext(sources[name], {
      exports, require: name => sources[name] ? load(name) : name === 'expo/fetch' ? { fetch } : modules[name], fetch, process: { env: {} },
      URLSearchParams, AbortController, Uint8Array, setTimeout: soon, clearTimeout,
    });
    return exports;
  };
  return load('./api');
}
const boot = fetch => start(fetch).api;

let lost;
let requests = 0;
function server(url, init) {
  if (url.endsWith('/auth/refresh')) {
    requests++;
    const sent = JSON.parse(init.body);
    assert.match(sent.rotation_id, /^[a-f0-9]{64}$/);
    assert.equal(JSON.parse(stored).rotation_id, sent.rotation_id);
    if (!lost) {
      lost = sent;
      throw new Error('Connection interrupted after commit');
    }
    assert.deepEqual(sent, lost);
    return ok({ session: renewed, user });
  }
  assert.equal(init.headers.Authorization, 'Bearer new');
  return ok({ user });
}

const first = boot(server);
await assert.rejects(Promise.all([first.restore(), first.restore()]), { code: 'network_error' });
assert.equal(reads, 1);
assert.equal(requests, 1);
const reopened = boot(server);
assert.deepEqual(await reopened.restore(), user);
assert.equal(requests, 2);
assert.deepEqual(JSON.parse(stored), renewed);
assert.equal(await reopened.logout(), 'success');
assert.equal(stored, null);
assert.equal(await boot(server).restore(), null);

stored = JSON.stringify(expired);
writeError = true;
await assert.rejects(boot(server).restore(), /locked/);
assert.equal(requests, 2);
writeError = false;
await assert.rejects(boot(() => unauthorized('upstream')).restore(), { code: 'upstream' });
assert.equal(JSON.parse(stored).refresh_token, expired.refresh_token);
await assert.rejects(boot(() => unauthorized('invalid_session')).restore(), { code: 'invalid_session' });
assert.equal(stored, null);

stored = JSON.stringify({ ...expired, expires_at: renewed.expires_at });
let rotations = 0;
let valid = true;
const active = boot((url, init) => {
  if (url.endsWith('/auth/refresh')) {
    rotations++;
    return ok({ session: renewed, user });
  }
  return !valid && init.headers.Authorization === 'Bearer old' ? unauthorized('invalid_session') : ok({ user });
});
await active.restore();
valid = false;
await Promise.all([active.me(), active.me(), active.me()]);
assert.equal(rotations, 1);
assert.deepEqual(JSON.parse(stored), renewed);
console.log('Session persistence, recovery, expiry and logout checks passed.');

// Several accounts on one phone. The first one is from before there was a list.
{
  const person = (id, more = {}) => ({ id, display_name: 'Hesap ' + id, username: 'u' + id, avatar_key: null, email: id + '@ogr.test.edu.tr', ...more });
  const ticket = (id, more = {}) => ({ access_token: 'a' + id, refresh_token: 'r' + id, expires_at: renewed.expires_at, ...more });
  const later = {};
  const ended = new Set();
  const log = [];
  const phone = async (url, init) => {
    const path = url.split('/api/v1').pop();
    const body = init.body && JSON.parse(init.body);
    const token = init.headers.Authorization?.slice(7);
    log.push([path, token]);
    if (path === '/auth/login') return ok({ session: ticket(body.email), user: person(body.email, body.email === '7' ? { account_type: 'club', club: { state: 'pending' } } : {}) });
    if (path === '/auth/refresh') {
      if (ended.has(body.refresh_token)) return unauthorized('invalid_session');
      const id = body.refresh_token.slice(1);
      later.sent = body.rotation_id;
      if (later.wait) await later.wait;
      return ok({ session: ticket(id, { access_token: 'n' + id }), user: person(id) });
    }
    if (path === '/auth/logout') return ok({ success: true });
    if (later.hold) await later.hold;
    return ok({ user: person(token.slice(1)) });
  };
  const list = app => [...app.deviceAccounts().list].map(item => item.id);
  const key = slot => slot ? main + '.' + slot : main;
  const kept = stored;
  vault.clear();
  stored = JSON.stringify(ticket('1'));
  let app = start(phone);
  await app.api.rememberAccount(await app.api.restore());
  assert.deepEqual(list(app), ['1']);

  // Adding one leaves the first alone, and its phone registration ends with its own session.
  const left = [];
  app.beforeLeaving(async () => { left.push((await app.api.me()).id); });
  const before = app.currentSessionVersion();
  await app.api.login('7', 'x');
  assert.deepEqual(left, ['1']);
  assert.ok(app.currentSessionVersion() > before);
  assert.equal((await app.api.me()).id, '7');
  assert.equal(JSON.parse(stored).refresh_token, 'r1');
  assert.equal(JSON.parse(vault.get(key(1))).refresh_token, 'r7');
  assert.deepEqual([...app.deviceAccounts().list].map(item => [item.slot, item.club, item.waiting]), [[0, false, false], [1, true, true]]);

  // The next start opens the last one. Names of another account never end up in its row.
  app = start(phone);
  assert.equal((await app.api.restore()).id, '7');
  await app.api.rememberAccount(person('1', { display_name: 'Başkası' }));
  assert.deepEqual([...app.deviceAccounts().list].map(item => item.display_name), ['Hesap 1', 'Hesap 7']);

  // An answer for the account that was left is dropped.
  let release;
  later.hold = new Promise(resolve => { release = resolve; });
  const lateAnswer = app.api.me();
  await app.api.openAccount('1');
  later.hold = undefined;
  release();
  await assert.rejects(lateAnswer, { code: 'invalid_session' });
  assert.equal(app.sessionEnded(Object.assign(new app.ApiError(401, 'invalid_session', ''))), false);
  assert.equal((await app.api.restore()).id, '1');
  assert.equal(app.deviceAccounts().open, 0);

  // Leaving in the middle of a renewal keeps its secret, so the same renewal can be repeated later.
  vault.set(key(1), JSON.stringify(ticket('7', { expires_at: 1 })));
  await app.api.openAccount('7');
  let answer;
  later.wait = new Promise(resolve => { answer = resolve; });
  const cut = app.api.me();
  const secret = await new Promise(resolve => { const look = () => later.sent ? resolve(later.sent) : setTimeout(look, 1); look(); });
  await app.api.openAccount('1');
  assert.equal((await app.api.me()).id, '1');
  answer();
  await assert.rejects(cut, { code: 'invalid_session' });
  later.wait = undefined;
  assert.equal(JSON.parse(stored).refresh_token, 'r1');
  assert.equal(JSON.parse(vault.get(key(1))).rotation_id, secret);
  await app.api.openAccount('7');
  assert.equal((await app.api.restore()).id, '7');
  assert.equal(later.sent, secret);

  // Signing in twice uses the same slot; a full phone keeps what it has.
  for (const id of ['1', '3', '4', '5']) await app.api.login(id, 'x');
  assert.deepEqual(list(app), ['1', '7', '3', '4', '5']);
  await assert.rejects(app.api.login('6', 'x'), { code: 'too_many_accounts' });
  assert.equal((await app.api.me()).id, '5');
  writeError = true;
  await assert.rejects(app.api.login('3', 'x'), /locked/);
  writeError = false;
  assert.equal((await app.api.me()).id, '5');

  // Signing out closes the open account only, and another one follows.
  log.length = 0;
  assert.equal(await app.api.logout(), 'success');
  assert.deepEqual(log, [['/auth/logout', 'a5']]);
  assert.equal(vault.has(key(4)), false);
  assert.equal((await app.api.restore()).id, '1');
  assert.deepEqual(list(app), ['1', '7', '3', '4']);

  // A session that the server ended, or that is missing, only takes its own account away.
  vault.set(key(2), JSON.stringify(ticket('3', { expires_at: 1 })));
  ended.add('r3');
  await app.api.openAccount('3');
  const refusal = await app.api.restore().catch(error => error);
  assert.equal(app.sessionEnded(refusal), true);
  await app.api.forgetAccount();
  vault.delete(key(3));
  await app.api.openAccount('1').catch(() => {});
  assert.equal((await app.api.restore()).id, '1');
  await assert.rejects(app.api.openAccount('4'), { code: 'account_missing' });
  assert.equal((await app.api.me()).id, '1');
  assert.deepEqual(list(app), ['1', '7']);

  // Damaged names do not sign anybody out.
  vault.set('kampy.accounts.v1', '{"open":');
  assert.equal((await boot(phone).restore()).id, '1');
  await app.api.logout();
  await app.api.restore();
  await app.api.logout();
  assert.deepEqual([stored, vault.size], [null, 0]);
  stored = kept;
  console.log('Account switching checks passed.');
}

const calls = [];
const posts = boot((url, init) => {
  if (url.endsWith('/me')) return ok({ user });
  calls.push([url.split('/api/v1').pop(), init.method, init.body && JSON.parse(init.body), init.headers.Authorization]);
  return ok({ post: { id: '42' }, view: 'archive', posts: [], replies: [{ id: '7' }], notifications: [], has_more: false });
});
await posts.restore();
assert.equal((await posts.post('42')).id, '42');
assert.equal((await posts.editPost('42', 'Yeni')).id, '42');
await posts.archivePost('42', true);
await posts.feed(undefined, false, undefined, 'archive');
await posts.archivePost('42', false);
await posts.reportPost('42', 'Spam');
await posts.undoPostReport('42');
await posts.deletePost('42');
assert.deepEqual(calls, [
  ['/post?post_id=42', 'GET', undefined],
  ['/posts/edit', 'POST', { post_id: '42', body: 'Yeni' }],
  ['/posts/archive', 'POST', { post_id: '42', archived: true }],
  ['/feed?view=archive', 'GET', undefined],
  ['/posts/archive', 'POST', { post_id: '42', archived: false }],
  ['/posts/report', 'POST', { post_id: '42', reason: 'Spam' }],
  ['/posts/report/undo', 'POST', { post_id: '42' }],
  ['/posts/delete', 'POST', { post_id: '42' }],
].map(call => [...call, 'Bearer new']));
console.log('Authenticated post requests passed.');

calls.length = 0;
await posts.reply({ post_id: '42' }, 'Yanıt', '7');
await posts.reply({ activity_id: '27' }, 'Soru');
await posts.replies({ post_id: '42' }, '7');
await posts.replies({ activity_id: '27' }, '9', '8');
await posts.replies({ author: '3' });
await posts.likeComment('7', true);
await posts.editComment('7', 'Yeni');
await posts.pinComment('7', false);
await posts.reportComment('7', 'Spam');
await posts.reportActivity('5', 'Spam');
await posts.reportListing('6', 'Spam');
await posts.reportClub('8', 'Spam');
await posts.reports('done', '30');
await posts.handleReport('30', 'suspend');
await posts.feedbackInbox();
await posts.closeFeedback('4');
await posts.setCommentsClosed('42', true);
await posts.deleteComment('7');
assert.deepEqual(calls, [
  ['/replies', 'POST', { post_id: '42', body: 'Yanıt', parent_id: '7' }],
  ['/replies', 'POST', { activity_id: '27', body: 'Soru' }],
  ['/replies?post_id=42&threads=1&before=7', 'GET', undefined],
  ['/replies?activity_id=27&under=8&before=9', 'GET', undefined],
  ['/replies?author=3', 'GET', undefined],
  ['/replies/like', 'POST', { comment_id: '7', liked: true }],
  ['/replies/edit', 'POST', { comment_id: '7', body: 'Yeni' }],
  ['/replies/pin', 'POST', { comment_id: '7', pinned: false }],
  ['/replies/report', 'POST', { comment_id: '7', reason: 'Spam' }],
  ['/report', 'POST', { activity_id: '5', reason: 'Spam' }],
  ['/report', 'POST', { listing_id: '6', reason: 'Spam' }],
  ['/report', 'POST', { club_id: '8', reason: 'Spam' }],
  ['/admin/reports?state=done&before=30', 'GET', undefined],
  ['/admin/reports', 'POST', { id: '30', action: 'suspend' }],
  ['/admin/feedback', 'GET', undefined],
  ['/admin/feedback', 'POST', { id: '4' }],
  ['/posts/comments', 'POST', { post_id: '42', closed: true }],
  ['/replies/delete', 'POST', { comment_id: '7' }],
].map(call => [...call, 'Bearer new']));
console.log('Authenticated comment requests passed.');

calls.length = 0;
await posts.createPost('', ['jpeg1', 'jpeg2']);
await posts.likers({ post_id: '42' }, '9');
await posts.likers({ comment_id: '7' });
assert.deepEqual(calls, [
  ['/posts', 'POST', { body: '', images: ['jpeg1', 'jpeg2'] }],
  ['/likers?post_id=42&before=9', 'GET', undefined],
  ['/likers?comment_id=7', 'GET', undefined],
].map(call => [...call, 'Bearer new']));
console.log('Photo posts and liker requests passed.');

calls.length = 0;
await posts.suggestions('@ay');
await posts.suggestions('#ka');
await posts.search();
await posts.search('#ışık');
await posts.searchPosts('vize not');
await posts.searchPosts('vize', '42');
await posts.feed(undefined, false, undefined, 'posts', 'kampüs');
await posts.createPost('', [], { source_id: '42', repost: true });
await posts.createPost('Alıntı', [], { source_id: '42', audience: 'mentioned' });
await posts.undoRepost('42');
await posts.watch('42', false);
await posts.audience('42', 'followers');
assert.deepEqual(calls, [
  ['/suggestions?q=%40ay', 'GET', undefined],
  ['/suggestions?q=%23ka', 'GET', undefined],
  ['/search', 'GET', undefined],
  ['/search?q=%23%C4%B1%C5%9F%C4%B1k', 'GET', undefined],
  ['/search/posts?q=vize+not', 'GET', undefined],
  ['/search/posts?q=vize&before=42', 'GET', undefined],
  ['/feed?tag=kamp%C3%BCs', 'GET', undefined],
  ['/posts', 'POST', { body: '', images: [], source_id: '42', repost: true }],
  ['/posts', 'POST', { body: 'Alıntı', images: [], source_id: '42', audience: 'mentioned' }],
  ['/posts/undo', 'POST', { post_id: '42' }],
  ['/posts/watch', 'POST', { post_id: '42', watching: false }],
  ['/posts/comments', 'POST', { post_id: '42', audience: 'followers' }],
].map(call => [...call, 'Bearer new']));
console.log('Social post requests passed.');

calls.length = 0;
await posts.updatePreferences({ comment_audience: 'following', watch_own_posts: true });
await posts.setCommentsClosed('42', false);
await posts.updatePreferences({ notifications: { likes: 'off' }, pause_hours: 8 });
await posts.notifications();
await posts.notifications('20261226120000-9');
await posts.markFollowsRead();
await posts.waitingFollowers('5', '20261226120000-9');
// This server does not shuffle, so the newest posts are asked for instead.
await posts.feed(undefined, false, undefined, 'posts', undefined, undefined, undefined, undefined, { seed: '7', skip: ['1', '2'] });
assert.equal((await posts.comment({ post_id: '42' }, '7')).id, '7');
assert.equal(await posts.comment({ post_id: '42' }, '8'), undefined);
assert.deepEqual(calls, [
  ['/preferences', 'POST', { comment_audience: 'following', watch_own_posts: true }, 'Bearer new'],
  ['/posts/comments', 'POST', { post_id: '42', closed: false }, 'Bearer new'],
  ['/preferences', 'POST', { notifications: { likes: 'off' }, pause_hours: 8 }, 'Bearer new'],
  ['/notifications?requests=1', 'GET', undefined, 'Bearer new'],
  ['/notifications?requests=1&before=20261226120000-9', 'GET', undefined, 'Bearer new'],
  ['/notifications/read', 'POST', { type: 'follow' }, 'Bearer new'],
  ['/people?author=5&list=waiting&before=20261226120000-9', 'GET', undefined, 'Bearer new'],
  ['/feed?mix=7&skip=1%2C2', 'GET', undefined, 'Bearer new'],
  ['/feed?', 'GET', undefined, 'Bearer new'],
  ['/replies?post_id=42&only=7&threads=1', 'GET', undefined, 'Bearer new'],
  ['/replies?post_id=42&only=8&threads=1', 'GET', undefined, 'Bearer new'],
]);
console.log('Interaction preferences and reopening requests passed.');

// Photos arrive as bytes. A server without that address is asked for the older JSON form from then on.
let photoCalls = [];
let modern = true;
const photoServer = (url, init) => {
  if (url.endsWith('/me')) return ok({ user });
  assert.equal(init.headers.Authorization, 'Bearer new');
  photoCalls.push(url.split('/api/v1').pop());
  if (!url.includes('/photo?')) return ok({ jpeg: 'base64' });
  if (url.includes('missing')) return { ok: false, status: 404, json: async () => ({ error: { code: 'photo_missing' } }) };
  return modern ? { ok: true, arrayBuffer: async () => new Uint8Array([255, 216]).buffer }
    : { ok: false, status: 404, json: async () => ({ error: { code: 'not_found' } }) };
};
stored = JSON.stringify(renewed);
const modernApp = boot(photoServer);
await modernApp.restore();
assert.deepEqual([...await modernApp.photo('ab', 'medium')], [255, 216]);
await assert.rejects(modernApp.photo('missing', 'small'), { code: 'photo_missing' });
assert.deepEqual(photoCalls, ['/photo?key=ab&size=medium', '/photo?key=missing&size=small']);
photoCalls = [];
modern = false;
const olderApp = boot(photoServer);
await olderApp.restore();
assert.equal(await olderApp.photo('ab', 'small'), 'base64');
assert.equal(await olderApp.photo('cd', 'large'), 'base64');
assert.deepEqual(photoCalls, ['/photo?key=ab&size=small', '/image?key=ab&size=small', '/image?key=cd&size=large']);
console.log('Photo requests passed on new and older servers.');

// A server without categories is recognised by its feed; a filtered request must not show the unfiltered answer.
const feedCalls = [];
let modernFeed = true;
stored = JSON.stringify(renewed);
const { api: categorized } = start((url, init) => {
  if (url.endsWith('/me')) return ok({ user });
  feedCalls.push([url.split('/api/v1').pop(), init.body && JSON.parse(init.body)]);
  if (init.method === 'POST') return ok({ post: { id: '42' } });
  const query = new URLSearchParams(url.split('?')[1]);
  return ok({ view: 'posts', posts: [], profile: null, has_more: false, ...(modernFeed ? { category: query.get('category'), state: query.get('state') } : {}) });
});
await categorized.restore();
assert.equal(categorized.hasCategories(), false);
await categorized.feed(undefined, false, undefined, 'posts', undefined, 'question', 'open');
assert.equal(categorized.hasCategories(), true);
await categorized.createPost('Kim?', [], { category: 'lost_found', item_status: 'lost' });
await categorized.editPost('42', 'Kim?', { category: 'study' });
await categorized.acceptComment('9', true);
await categorized.setItemStatus('42', 'returned');
assert.deepEqual(feedCalls, [['/feed?category=question&state=open', undefined],
  ['/posts', { body: 'Kim?', images: [], category: 'lost_found', item_status: 'lost' }], ['/posts/edit', { post_id: '42', body: 'Kim?', category: 'study' }],
  ['/replies/accept', { comment_id: '9', accepted: true }], ['/posts/item', { post_id: '42', item_status: 'returned' }]]);
modernFeed = false;
await assert.rejects(categorized.feed(undefined, false, undefined, 'posts', undefined, 'food'), { code: 'categories_unavailable' });
await categorized.feed();
assert.equal(categorized.hasCategories(), false);
console.log('Category requests passed on new and older servers.');

// An older server answers a request for quotes with the whole feed, which must not pass for a list of quotes.
const quoteCalls = [];
let listsQuotes = true;
stored = JSON.stringify(renewed);
const { api: quoting } = start(url => {
  if (url.endsWith('/me')) return ok({ user });
  quoteCalls.push(url.split('/api/v1').pop());
  return ok({ view: 'posts', posts: [], profile: null, has_more: false, ...(listsQuotes ? { quotes: '42' } : {}) });
});
await quoting.restore();
await quoting.quotes('42');
await quoting.quotes('42', '7');
assert.deepEqual(quoteCalls, ['/feed?quotes=42', '/feed?quotes=42&before=7']);
listsQuotes = false;
await assert.rejects(quoting.quotes('42'), { code: 'quotes_unavailable' });
console.log('Quote requests passed on new and older servers.');

// The choice of a time is offered only by servers that know it, and the clock of the server decides, not that of the phone.
const timedCalls = [];
let offers = true;
let serverTime = Date.now() + 7200000;
stored = JSON.stringify(renewed);
const timed = start((url, init) => {
  if (url.endsWith('/me')) return ok({ user });
  if (init.method === 'POST') timedCalls.push([url.split('/api/v1').pop(), JSON.parse(init.body)]);
  return { ...ok({ view: 'posts', posts: [], profile: null, has_more: false, ...(offers ? { durations: [1, 6, 24] } : {}) }),
    headers: { get: name => name === 'Date' ? new Date(serverTime).toUTCString() : null } };
});
await timed.api.restore();
assert.equal(timed.api.durations().length, 0);
await timed.api.feed();
assert.equal(timed.api.durations().join(), '1,6,24');
assert.ok(Math.abs(timed.serverNow() - serverTime) < 5000);
await timed.api.createPost('Kısa', [], { expires_in: 6 });
await timed.api.createPost('Kalıcı', [], { expires_in: undefined });
assert.deepEqual(timedCalls, [['/posts', { body: 'Kısa', images: [], expires_in: 6 }], ['/posts', { body: 'Kalıcı', images: [] }]]);
offers = false;
serverTime = Date.now() + 5000;
await timed.api.feed();
assert.equal(timed.api.durations().length, 0);
assert.ok(Math.abs(timed.serverNow() - Date.now()) < 1000);
console.log('Timed post requests passed on new and older servers.');

// Places are offered only by servers that know them; an older server ignores the filter and would show the whole campus.
const placeCalls = [];
let knows = true;
stored = JSON.stringify(renewed);
const placed = start((url, init) => {
  if (url.endsWith('/me')) return ok({ user });
  const path = url.split('/api/v1').pop();
  placeCalls.push(init.body ? [path, JSON.parse(init.body)] : path);
  if (path.startsWith('/places/map')) return ok(init.body ? { place: { id: '10' } } : { places: [{ token: 'x.y' }] });
  if (path.startsWith('/places')) return ok({ recent: [], places: [{ id: '1' }] });
  if (path.startsWith('/place')) return ok({ place: { id: '1', post_count: 2 } });
  return ok({ view: 'posts', posts: [], profile: null, has_more: false, ...(knows ? { place: new URLSearchParams(path.split('?')[1]).get('place') } : {}) });
}).api;
await placed.restore();
assert.equal(placed.hasPlaces(), false);
await placed.feed();
assert.equal(placed.hasPlaces(), true);
assert.equal((await placed.places('', false)).places[0].id, '1');
await placed.places('güney kapı', true);
assert.equal((await placed.place('1', true)).post_count, 2);
assert.equal((await placed.mapPlaces('köşe kafe', true)).places[0].token, 'x.y');
assert.equal((await placed.addMapPlace('x.y')).id, '10');
await placed.placePosts('1', false, '40');
await placed.placePosts('1', true);
await placed.createPost('Metin', [], { location: 'Bahçe', place_id: '9' });
assert.deepEqual(placeCalls.slice(1), ['/places?q=', '/places?q=g%C3%BCney%20kap%C4%B1&picture=1', '/place?id=1&picture=1',
  '/places/map?q=k%C3%B6%C5%9Fe%20kafe&picture=1', ['/places/map', { token: 'x.y' }],
  '/feed?place=1&order=newest&before=40', '/feed?place=1&order=popular', ['/posts', { body: 'Metin', images: [], location: 'Bahçe', place_id: '9' }]]);
knows = false;
await assert.rejects(() => placed.placePosts('1', false), { code: 'places_unavailable' });
await placed.feed();
assert.equal(placed.hasPlaces(), false);
console.log('Campus place requests passed on new and older servers.');

// Reading is repeated after a dropped connection; a change is sent once, because it may have arrived.
let down = 0;
const attempts = { GET: 0, POST: 0 };
const { api: unstable, connection } = start((url, init) => {
  if (url.endsWith('/health')) throw new Error('offline');
  attempts[init.method]++;
  if (down-- > 0) throw new Error('offline');
  return ok({ user, post: { id: '42' } });
});
await unstable.restore();
attempts.GET = 0;
down = 2;
assert.deepEqual(await unstable.me(), user);
assert.deepEqual([attempts.GET, connection.isOnline()], [3, true]);
down = 1;
await assert.rejects(unstable.editPost('42', 'Yeni'), { code: 'network_error' });
assert.deepEqual([attempts.POST, connection.isOnline()], [1, false]);
// While offline the screen is told at once.
attempts.GET = 0;
down = 9;
await assert.rejects(unstable.me(), { code: 'network_error' });
assert.equal(attempts.GET, 1);
down = 0;
await unstable.me();
assert.equal(connection.isOnline(), true);
console.log('Connection loss and retry checks passed.');

const seen = [];
const { api: campus } = start((url, init) => {
  if (url.endsWith('/health')) return ok({});
  if (url.endsWith('/me')) return ok({ user });
  seen.push([url.split('/api/v1')[1], init.method, init.body && JSON.parse(init.body)]);
  if (url.endsWith('/auth/password/verify')) return ok({ verified: true });
  return ok({ user, activities: [] });
});
await campus.restore();
await campus.forgotPassword('student@example.org');
await campus.verifyResetCode('student@example.org', '123456');
await campus.clubs();
await campus.clubMembers('6', 'pending');
await campus.setClubMember('6', '8', false, true);
await campus.messages({ club_id: '6' });
await campus.messages({ club_id: '6' }, '81');
await campus.sendMessage({ club_id: '6' }, 'Selam', { reply_to: '81' });
await campus.readMessages({ club_id: '6' }, '82');
await campus.muteChat({ club_id: '6' }, 8);
await campus.clearChat({ club_id: '6' });
const event = { title: 'Koşu', category: 'sports', description: '', location: 'Kapı', starts_at: '2027-03-01T10:00:00Z', capacity: 5 };
const listing = { kind: 'study', title: 'Çalışma', description: 'Tekrar', course_code: 'MAT101' };
await campus.campusLife();
await campus.createActivity(event);
await campus.participate('27', true);
await campus.editActivity('27', event);
await campus.cancelActivity('27');
await campus.followClub('6', true);
await campus.board('lost_found');
await campus.campusLife(true);
await campus.participants('27');
await campus.participants('27', '9');
await campus.activity('27');
await campus.sendMessage({ user_id: '8' }, '', { activity_id: '27' });
await campus.conversations();
await campus.conversations('9', true);
await campus.acceptChat('8');
await campus.muteChat({ user_id: '8' }, null);
await campus.collections('21');
await campus.saveCollection('Final');
await campus.saveCollection('Final notları', '4');
await campus.collect('4', '21', true);
await campus.deleteCollection('4');
await campus.publishListing(listing);
await campus.closeListing('12');
await campus.setItemStatus('21', 'returned');
await campus.createPost('Duyuru', [], { club_id: '6' });
await campus.club('6');
assert.deepEqual(await campus.applyClub({ name: 'Kamp', description: 'Yürüyüş', note: 'Danışman' }), user);
await campus.editClub('6', { description: 'Yeni' });
await campus.setClubRole('6', '3', 'editor');
await campus.setClubRole('6', '3', null);
await assert.rejects(campus.clubPosts('6'), error => error.code === 'clubs_unavailable');
assert.deepEqual(seen, [
  ['/auth/password/forgot', 'POST', { email: 'student@example.org' }],
  ['/auth/password/verify', 'POST', { email: 'student@example.org', code: '123456' }],
  ['/clubs', 'GET', undefined],
  ['/clubs/members?id=6&status=pending', 'GET', undefined],
  ['/clubs/members', 'POST', { club_id: '6', user_id: '8', member: false, pending: true }],
  ['/messages?club_id=6', 'GET', undefined],
  ['/messages?club_id=6&before=81', 'GET', undefined],
  ['/messages', 'POST', { club_id: '6', body: 'Selam', reply_to: '81' }],
  ['/messages/read', 'POST', { club_id: '6', message_id: '82' }],
  ['/messages/mute', 'POST', { club_id: '6', hours: 8 }],
  ['/messages/clear', 'POST', { club_id: '6' }],
  ['/activities', 'GET', undefined],
  ['/activities', 'POST', event],
  ['/activities/participation', 'POST', { activity_id: '27', join: true }],
  ['/activities/edit', 'POST', { activity_id: '27', ...event }],
  ['/activities/cancel', 'POST', { activity_id: '27' }],
  ['/clubs/follow', 'POST', { club_id: '6', following: true }],
  ['/board?kind=lost_found', 'GET', undefined],
  ['/activities?mine=1', 'GET', undefined],
  ['/activities/people?activity_id=27', 'GET', undefined],
  ['/activities/people?activity_id=27&before=9', 'GET', undefined],
  ['/activities?activity_id=27', 'GET', undefined],
  ['/messages', 'POST', { user_id: '8', body: '', activity_id: '27' }],
  ['/conversations', 'GET', undefined],
  ['/conversations?requests=1&before=9', 'GET', undefined],
  ['/messages/accept', 'POST', { user_id: '8' }],
  ['/messages/mute', 'POST', { user_id: '8', hours: null }],
  ['/collections?post_id=21', 'GET', undefined],
  ['/collections', 'POST', { name: 'Final' }],
  ['/collections', 'POST', { name: 'Final notları', id: '4' }],
  ['/collections/post', 'POST', { id: '4', post_id: '21', added: true }],
  ['/collections/delete', 'POST', { id: '4' }],
  ['/board', 'POST', listing],
  ['/board/close', 'POST', { id: '12' }],
  ['/posts/item', 'POST', { post_id: '21', item_status: 'returned' }],
  ['/posts', 'POST', { body: 'Duyuru', images: [], club_id: '6' }],
  ['/club?id=6', 'GET', undefined],
  ['/clubs', 'POST', { name: 'Kamp', description: 'Yürüyüş', note: 'Danışman' }],
  ['/clubs/edit', 'POST', { club_id: '6', description: 'Yeni' }],
  ['/clubs/team', 'POST', { club_id: '6', user_id: '3', role: 'editor' }],
  ['/clubs/team', 'POST', { club_id: '6', user_id: '3', role: null }],
  ['/feed?club=6', 'GET', undefined],
]);
console.log('Campus life requests passed.');

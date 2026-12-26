import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../../src/mobile/api.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
} });

const expired = { access_token: 'old', refresh_token: 'original', expires_at: 1 };
const renewed = { access_token: 'new', refresh_token: 'next', expires_at: Math.floor(Date.now() / 1000) + 900 };
const user = { id: '12' };
let stored = JSON.stringify(expired);
let reads = 0;
let writeError = false;
const modules = {
  'react-native': { Platform: { OS: 'ios' } },
  'expo-crypto': { getRandomBytesAsync: async size => randomBytes(size) },
  'expo-secure-store': {
    async getItemAsync() { reads++; return stored; },
    async setItemAsync(key, value) {
      if (writeError) throw new Error('locked');
      assert.equal(key, 'kampy.session.v1');
      stored = value;
    },
    async deleteItemAsync() { stored = null; },
  },
};
const ok = data => ({ ok: true, json: async () => ({ data }) });
const unauthorized = code => ({ ok: false, status: 401, json: async () => ({ error: { code } }) });
function boot(fetch) {
  const exports = {};
  runInNewContext(outputText, {
    exports, require: name => modules[name], fetch, process: { env: {} }, URLSearchParams, AbortController, setTimeout, clearTimeout,
  });
  return exports.api;
}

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

const calls = [];
const posts = boot((url, init) => {
  if (url.endsWith('/me')) return ok({ user });
  calls.push([url.split('/api/v1').pop(), init.method, init.body && JSON.parse(init.body), init.headers.Authorization]);
  return ok({ post: { id: '42' }, view: 'archive', posts: [], has_more: false });
});
await posts.restore();
assert.equal((await posts.post('42')).id, '42');
assert.equal((await posts.editPost('42', 'Yeni')).id, '42');
await posts.archivePost('42', true);
await posts.feed(undefined, false, undefined, 'archive');
await posts.archivePost('42', false);
await posts.reportPost('42', 'Spam');
await posts.deletePost('42');
assert.deepEqual(calls, [
  ['/post?post_id=42', 'GET', undefined],
  ['/posts/edit', 'POST', { post_id: '42', body: 'Yeni' }],
  ['/posts/archive', 'POST', { post_id: '42', archived: true }],
  ['/feed?view=archive', 'GET', undefined],
  ['/posts/archive', 'POST', { post_id: '42', archived: false }],
  ['/posts/report', 'POST', { post_id: '42', reason: 'Spam' }],
  ['/posts/delete', 'POST', { post_id: '42' }],
].map(call => [...call, 'Bearer new']));
console.log('Authenticated post requests passed.');

calls.length = 0;
await posts.reply('42', 'Yanıt', '7');
await posts.replies({ post_id: '42' }, '1:7', 'popular');
await posts.likeComment('7', true);
await posts.editComment('7', 'Yeni');
await posts.pinComment('7', false);
await posts.reportComment('7', 'Spam');
await posts.setCommentsClosed('42', true);
await posts.deleteComment('7');
assert.deepEqual(calls, [
  ['/replies', 'POST', { post_id: '42', body: 'Yanıt', parent_id: '7' }],
  ['/replies?post_id=42&sort=popular&before=1%3A7', 'GET', undefined],
  ['/replies/like', 'POST', { comment_id: '7', liked: true }],
  ['/replies/edit', 'POST', { comment_id: '7', body: 'Yeni' }],
  ['/replies/pin', 'POST', { comment_id: '7', pinned: false }],
  ['/replies/report', 'POST', { comment_id: '7', reason: 'Spam' }],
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
await posts.image('ab').catch(() => {});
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
  ['/image?key=ab', 'GET', undefined],
].map(call => [...call, 'Bearer new']));
console.log('Social post requests passed.');

calls.length = 0;
await posts.updatePreferences({ comment_audience: 'following', watch_own_posts: true });
await posts.setCommentsClosed('42', false);
assert.deepEqual(calls, [
  ['/preferences', 'POST', { comment_audience: 'following', watch_own_posts: true }, 'Bearer new'],
  ['/posts/comments', 'POST', { post_id: '42', closed: false }, 'Bearer new'],
]);
console.log('Interaction preferences and reopening requests passed.');

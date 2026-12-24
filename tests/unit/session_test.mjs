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
    exports, require: name => modules[name], fetch, process: { env: {} }, AbortController, setTimeout, clearTimeout,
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

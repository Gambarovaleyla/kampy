import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

// The real store with a server that answers only when the test says so.
const calls = [];
const alerts = [];
const tick = () => new Promise(resolve => setTimeout(resolve));
class ApiError extends Error {}
const server = new Proxy({}, { get: (_, name) => (...args) => new Promise((resolve, reject) => { calls.push({ name, args, resolve, reject }); }) });
const modules = { 'react-native': { Alert: { alert: title => alerts.push(title) } },
  './api': { api: server, ApiError, errorMessage: error => error.message, serverNow: () => Date.now(), sessionEnded: () => false } };
function load(name) {
  if (modules[name]) return modules[name];
  const exports = modules[name] = {};
  const code = ts.transpileModule(readFileSync(new URL(`../../src/mobile/${name.slice(2)}.ts`, import.meta.url), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { exports, require: load, setTimeout, clearTimeout, Date });
  return exports;
}
const store = load('./postStore');
const { applyClub, applyActivities, applyProfile, subscribe } = load('./timeline');

let club = { id: '3', following: false, followers: 4, membership: null };
let event = { id: '8', capacity: 2, participant_count: 1, participation: null };
let visited = { id: '7', following: false, follower_count: 4, following_count: 0, post_count: 0 };
let own = { ...visited, id: '1' };
const seen = [];
subscribe(change => {
  seen.push(change.type);
  club = applyClub(club, change);
  [event] = applyActivities([event], change);
  visited = applyProfile(visited, change, '1');
  own = applyProfile(own, change, '1');
});

// The button of a club changes with the tap. Lists are told to load again only once the server knows it.
store.followClub(club);
assert.deepEqual([club.following, club.followers, seen.includes('followed')], [true, 5, false]);
assert.equal(store.withPendingClub({ ...club, following: false, followers: 4 }).followers, 5);
calls.at(-1).resolve();
await tick();
assert.deepEqual([club.following, club.followers, seen.at(-1)], [true, 5, 'followed']);
store.followClub(club);
assert.equal(club.followers, 4);
calls.at(-1).reject(new Error('offline'));
await tick();
assert.deepEqual([club.following, club.followers, alerts.length], [true, 5, 1]);

// A followed person moves the own number once, also when the answer comes or the request fails.
store.followPerson(visited);
assert.deepEqual([visited.following, visited.follower_count, own.following_count], [true, 5, 1]);
calls.at(-1).resolve({ ...visited, follower_count: 6 });
await tick();
assert.deepEqual([visited.follower_count, own.following_count], [6, 1]);
store.followPerson(visited);
assert.equal(own.following_count, 0);
calls.at(-1).reject(new Error('offline'));
await tick();
assert.deepEqual([visited.following, own.following_count, alerts.length], [true, 1, 2]);

// An event shows the seat at once, then what the server says.
store.participate(event.id, true);
assert.deepEqual([event.participation, event.participant_count], ['joined', 2]);
calls.at(-1).resolve({ participation: 'waitlisted' });
await tick();
assert.deepEqual([event.participation, event.participant_count], ['waitlisted', 1]);
assert.equal(calls.at(-1).name, 'activity');
calls.at(-1).resolve({ ...event, participant_count: 2 });
await tick();
assert.deepEqual([event.participation, event.participant_count], ['waitlisted', 2]);

// A member who could not leave is still a member, not someone who asks to become one.
club = { ...club, membership: 'member' };
store.joinClub(club, false);
assert.equal(club.membership, null);
calls.at(-1).reject(new Error('offline'));
await tick();
assert.equal(club.membership, 'member');
console.log('Instant action checks passed.');

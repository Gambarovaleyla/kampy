import assert from 'node:assert/strict';
import { createConnection } from '../../src/mobile/connection.ts';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
/** Waits for the result instead of a fixed time, which a busy computer would miss. */
const until = async done => { for (let i = 0; i < 500 && !done(); i++) await pause(10); assert.ok(done()); };
let reachable = false;
let pings = 0;
const connection = createConnection(async () => { pings++; return reachable; }, 5);
const seen = [];
const stop = connection.subscribe(() => seen.push(connection.isOnline()));

// Nothing is asked while requests succeed.
connection.report(true);
await pause(20);
assert.deepEqual([pings, seen], [0, []]);

// Once offline it keeps trying, and tells the screens when the way is open again.
connection.report(false);
connection.report(false);
await until(() => pings >= 2);
assert.deepEqual(seen, [false]);
reachable = true;
await until(() => connection.isOnline());
assert.deepEqual(seen, [false, true]);
const after = pings;
await pause(20);
assert.equal(pings, after);

// A request that succeeds in the meantime ends the search.
reachable = false;
connection.report(false);
connection.report(true);
await pause(20);
assert.equal(pings, after);

// A slow answer does not count as offline while the server can be reached.
reachable = true;
await Promise.all([connection.check(), connection.check()]);
assert.equal(pings, after + 1);
assert.equal(connection.isOnline(), true);
stop();
console.log('Connection checks passed.');

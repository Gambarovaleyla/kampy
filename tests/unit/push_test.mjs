import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wantsPush } from '../../src/mobile/push.ts';

assert.equal(wantsPush({ campus_notifications: false, message_notifications: true }), true);
assert.equal(wantsPush({ campus_notifications: true, message_notifications: false }), true);
assert.equal(wantsPush({ campus_notifications: false, message_notifications: false }), false);
// An older server sends no choice for messages and no message notifications either.
assert.equal(wantsPush({ campus_notifications: false }), false);

// Android drops a notification whose channel the app did not create.
const read = path => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8');
const used = [...read('backend/src/PushWorker.php').matchAll(/'channelId' => '(\w+)'/g)].map(match => match[1]);
assert.equal(used.length, 4);
for (const channel of used) assert.ok(read('mobile/pushNotifications.ts').includes(`setNotificationChannelAsync('${channel}'`), channel);
console.log('Push notification checks passed.');

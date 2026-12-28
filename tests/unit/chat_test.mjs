import assert from 'node:assert/strict';
import { dayLabel, endsGroup, mergeChats, mergeMessages, newerId, pollDelay, seen, summary, withRemoved, withRestored } from '../../src/mobile/chat.ts';

const row = (id, extra = {}) => ({ id: String(id), mine: false, body: 'm' + id, removed: false, created_at: '2026-12-24T10:00:00Z', ...extra });
const ids = rows => rows.map(item => item.id);

assert.ok(newerId('10', '9') && !newerId('9', '10') && !newerId('9', '9'));
assert.ok(newerId('9007199254740994', '9007199254740993'));

assert.deepEqual(ids(mergeMessages([], [row(2), row(1)], false)), ['2', '1']);
assert.deepEqual(ids(mergeMessages([row(1)], [], false)), ['1']);
assert.deepEqual(ids(mergeMessages([row(10), row(9), row(8)], [row(11), row(10), row(9)], true)), ['11', '10', '9', '8']);
// A message sent while an older page was on its way stays on screen.
assert.deepEqual(ids(mergeMessages([row(12, { mine: true }), row(11)], [row(11), row(10)], false)), ['12', '11', '10']);
// Old rows that the page does not reach would leave a gap.
assert.deepEqual(ids(mergeMessages([row(3), row(2)], [row(50), row(49)], true)), ['50', '49']);
assert.deepEqual(ids(mergeMessages([row(5)], [row(5)], false)), ['5']);
const deleted = mergeMessages([row(5, { removed: true, body: null })], [row(5)], false)[0];
assert.ok(deleted.removed && deleted.body === null);

assert.equal(mergeMessages([row(5, { removed: true })], [row(5, { image_key: 'a', post_id: '3' })], false)[0].image_key, null);
const answered = withRemoved([row(6, { reply_to: row(5) }), row(5, { image_key: 'a', reply_to: row(4) }), row(4)], '5');
assert.ok(answered[0].body === 'm6' && answered[0].reply_to.removed && answered[0].reply_to.body === null);
assert.ok(answered[1].removed && answered[1].image_key === null && answered[1].reply_to === null && !answered[2].removed);
assert.equal(summary(row(1, { image_key: 'a' })), 'm1');
assert.equal(summary(row(1, { body: '', image_key: 'a' })), 'Fotoğraf');
assert.equal(summary(row(1, { body: '', post_id: '3' })), 'Gönderi');
assert.equal(summary(row(1, { body: '', activity_id: '3' })), 'Etkinlik');
assert.equal(withRemoved([row(1, { activity_id: '3', event: { id: '3' } })], '1')[0].event, null);
assert.equal(summary(row(1, { body: null, removed: true })), 'Mesaj silindi');
assert.ok(seen([row(10, { mine: true })], '10') && seen([row(9, { mine: true })], '10'));
assert.ok(!seen([row(10, { mine: true })], '9') && !seen([row(10)], '10') && !seen([row(10, { mine: true })]) && !seen([], '1'));

const chat = (person, last) => ({ person: { id: String(person) }, last: row(last), unread_count: 0 });
const people = rows => rows.map(item => item.person.id);
assert.deepEqual(people(mergeChats([chat(1, 9), chat(2, 8)], [chat(2, 10)], false)), ['2']);
assert.deepEqual(people(mergeChats([chat(1, 9), chat(2, 8), chat(3, 2)], [chat(2, 10), chat(1, 9)], true)), ['2', '1', '3']);
assert.deepEqual(mergeChats([chat(1, 9)], [], false), []);

const now = new Date(2026, 11, 24, 0, 30);
assert.equal(dayLabel(new Date(2026, 11, 24, 0, 5).toISOString(), now), 'Bugün');
assert.equal(dayLabel(new Date(2026, 11, 23, 23, 55).toISOString(), now), 'Dün');
assert.equal(dayLabel(new Date(2026, 11, 12, 12).toISOString(), now), '12 Aralık');
assert.equal(dayLabel(new Date(2025, 11, 12, 12).toISOString(), now), '12 Aralık 2025');

assert.ok(endsGroup(row(1)));
assert.ok(!endsGroup(row(1), row(2, { created_at: '2026-12-24T10:04:00Z' })));
assert.ok(endsGroup(row(1), row(2, { created_at: '2026-12-24T10:05:00Z' })));
assert.ok(endsGroup(row(1), row(2, { mine: true })));
assert.ok(pollDelay(0) < pollDelay(60000) && pollDelay(60000) < pollDelay(600000));

// A deletion that could not be saved comes back, also inside its answers, and newer messages stay.
const talk = [row(2, { reply_to: row(1) }), row(1)];
const without = [row(3), ...withRemoved(talk, '1')];
assert.equal(without[2].removed, true);
assert.deepEqual(withRestored(without, talk, '1'), [row(3), ...talk]);
console.log('Chat order, gaps, deletions, dates and refresh pace checks passed.');

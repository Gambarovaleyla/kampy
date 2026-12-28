import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extended, inSections, pausedText, pushedRow, pushTarget, renewed, rowTarget, withPreferences } from '../../src/mobile/notifications.ts';

const now = new Date(2026, 11, 26, 15, 0);
const row = (id, time = now, values = {}) => ({ id: String(id), type: 'post_like', title: '', body: '', read: false, created_at: time.toISOString(), ...values });

// Headings follow the calendar of the phone, not blocks of 24 hours.
const sections = inSections([row(5), row(4, new Date(2026, 11, 26, 0, 0)), row(3, new Date(2026, 11, 25, 23, 59)),
  row(2, new Date(2026, 11, 20, 0, 0)), row(1, new Date(2026, 11, 19, 23, 59))], now);
assert.deepEqual(sections.map(({ title, data }) => [title, data.map(item => item.id)]),
  [['Bugün', ['5', '4']], ['Bu hafta', ['3', '2']], ['Daha eski', ['1']]]);
assert.deepEqual(inSections([row(1, new Date(2026, 0, 1))], now).map(section => section.title), ['Daha eski']);
assert.deepEqual(inSections([], now), []);

// Renewing keeps what was scrolled to, as long as nothing can be missing in between.
const at = minute => new Date(2026, 11, 26, 14, minute);
const page = (rows, more, next) => ({ rows, more, next });
const ids = value => value.rows.map(item => item.id);
const old = page([row(4, at(40)), row(3, at(30)), row(2, at(20)), row(1, at(10))], true, 'old');
let result = renewed(old, page([row(5, at(50)), row(4, at(40)), row(3, at(30))], true, 'new'));
assert.deepEqual([ids(result), result.next], [['5', '4', '3', '2', '1'], 'old']);
// Row 1 moved up because its group grew, and row 4 was taken back.
result = renewed(old, page([row(1, at(55)), row(3, at(30)), row(2, at(20))], true, 'new'));
assert.deepEqual(ids(result), ['1', '3', '2']);
// A gap, a changed last row and the end of the list replace everything.
for (const fresh of [page([row(9), row(8)], true, 'new'), page([row(9), row(1, at(55))], true, 'new'), page([row(4, at(40))], false), page([], false)]) {
  assert.equal(renewed(old, fresh), fresh);
}
assert.equal(renewed(null, old), old);
result = extended(page([row(5), row(1, at(55))], true, 'a'), page([row(1, at(10)), row(0, at(5))], false));
assert.deepEqual([ids(result), result.more, result.next], [['5', '1', '0'], false, undefined]);

const person = id => ({ id, display_name: 'Elif', username: null, avatar_key: null });
assert.deepEqual(rowTarget(row(1, now, { post_id: '7', comment_id: '9' })), { to: 'post', id: '7', comment: '9' });
assert.deepEqual(rowTarget(row(1, now, { post_id: '7', comment_id: null })), { to: 'post', id: '7', comment: undefined });
assert.deepEqual(rowTarget(row(1, now, { type: 'follow', total: 1, people: [person('3')] })), { to: 'profile', id: '3' });
assert.deepEqual(rowTarget(row(1, now, { type: 'follow', total: 2, people: [person('3'), person('4')] })), { to: 'profile', id: undefined });
assert.deepEqual(rowTarget(row(1, now, { type: 'campus_post', post_id: '7' })), { to: 'feed' });
assert.deepEqual(rowTarget(row(1)), { to: 'inbox' });
assert.equal(rowTarget(row(1, now, { type: 'club_post', club_id: '6', post_id: '7' })).to, 'post');
assert.deepEqual(rowTarget(row(1, now, { type: 'club_role', club_id: '6' })), { to: 'club', id: '6' });
assert.deepEqual(pushTarget({ type: 'club_role', club_id: '6' }), { to: 'club', id: '6' });
for (const type of ['club_request', 'club_member']) {
  const target = type === 'club_request' ? { to: 'club', id: '6', requests: true } : { to: 'club', id: '6' };
  assert.deepEqual(rowTarget(row(1, now, { type, club_id: '6' })), target);
  assert.deepEqual(pushTarget({ type, club_id: '6' }), target);
}
assert.equal(pushTarget({ type: 'club_post', club_id: '6', post_id: '7' }).to, 'post');

const big = '18446744073709551615';
assert.deepEqual(pushTarget({ type: 'message', user_id: big }), { to: 'chat', id: big });
assert.deepEqual(pushTarget({ type: 'group', club_id: '6' }), { to: 'group', id: '6' });
assert.deepEqual(pushTarget({ type: 'group' }), { to: 'inbox' });
assert.deepEqual(pushTarget({ type: 'post_reply', post_id: '7', comment_id: '9', notification_id: '1' }), { to: 'post', id: '7', comment: '9' });
assert.deepEqual(pushTarget({ type: 'follow', user_id: '3' }), { to: 'profile', id: '3' });
assert.deepEqual(pushTarget({ type: 'follow' }), { to: 'profile', id: undefined });
assert.deepEqual(pushTarget({ type: 'campus_digest' }), { to: 'feed' });
assert.deepEqual(pushTarget({ type: 'activity', activity_id: '4' }), { to: 'activities' });
assert.deepEqual(pushTarget({ type: 'event_joined', activity_id: '4', notification_id: '1' }), { to: 'activities' });
assert.deepEqual(rowTarget(row(1, now, { type: 'event_joined', club_id: '6' })), { to: 'activities' });
assert.deepEqual(rowTarget(row(1, now, { type: 'event_cancelled' })), { to: 'activities' });
assert.deepEqual(rowTarget(row(1, now, { type: 'event_comment', activity_id: '4', comment_id: '9' })), { to: 'activities', talk: { id: '4', comment: '9' } });
assert.deepEqual(pushTarget({ type: 'event_reply', activity_id: '4', comment_id: '9', notification_id: '1' }), { to: 'activities', talk: { id: '4', comment: '9' } });
assert.deepEqual(pushTarget({ type: 'event_changed', activity_id: '4', notification_id: '1' }), { to: 'activities' });
for (const data of [undefined, null, 'message', {}, { type: 'mention', user_id: '1' }, { type: 'message' }, { type: 'message', user_id: 1 },
  { type: 'message', user_id: '0' }, { type: 'message', user_id: '1 or 1' }, { type: 'mention', post_id: '../1' }]) {
  assert.deepEqual(pushTarget(data), { to: 'inbox' });
}
assert.equal(pushedRow({ notification_id: '12' }), '12');
for (const data of [null, {}, { notification_id: 12 }, { notification_id: '-1' }]) assert.equal(pushedRow(data), undefined);

assert.equal(pausedText(new Date(2026, 11, 26, 16, 5).toISOString(), now), 'Bugün 16:05 itibarıyla açılır');
assert.equal(pausedText(new Date(2026, 11, 27, 15, 0).toISOString(), now), 'Yarın 15:00 itibarıyla açılır');

// Every kind the server knows can be changed in the settings.
const read = path => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8');
const kinds = read('backend/src/NotificationService.php').match(/const KINDS = \[([\s\S]*?)\];/)[1];
for (const [, kind] of kinds.matchAll(/=> '(\w+)'/g)) assert.match(read('mobile/NotificationSettings.tsx'), new RegExp(`^  ${kind}: \\{ icon`, 'm'), kind);

// Settings are shown as chosen before the server answers.
const settings = { campus_notifications: true, notifications: { likes: 'everyone', clubs: 'off' }, paused_until: null };
assert.deepEqual(withPreferences(settings, { notifications: { likes: 'off' } }).notifications, { likes: 'off', clubs: 'off' });
assert.equal(withPreferences(settings, { campus_notifications: false }).campus_notifications, false);
const quiet = withPreferences(settings, { pause_hours: 8 }, now.getTime());
assert.equal(quiet.paused_until, new Date(now.getTime() + 8 * 3600000).toISOString());
assert.equal('pause_hours' in quiet, false);
assert.equal(withPreferences(quiet, { pause_hours: 0 }).paused_until, null);
console.log('Notification screen checks passed.');

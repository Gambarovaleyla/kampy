import assert from 'node:assert/strict';
import { accountClub, canChat, groupRole, managesPage } from '../../src/mobile/campusLife.ts';
import { chatKey, chatRows, chatTo, endsGroup, startsGroup } from '../../src/mobile/chat.ts';

for (const role of ['president', 'manager', 'editor']) {
  assert.equal(canChat({ role }), true);
  assert.equal(managesPage(role), role !== 'editor');
}
for (const membership of ['member', 'pending', null, undefined]) {
  assert.equal(canChat({ membership, following: true }), membership === 'member');
}

// The managers are marked in the list of the group, members are not.
assert.deepEqual(['president', 'manager', 'editor', null].map(groupRole), ['Kulüp hesabı', 'Yönetici', 'Editör', undefined]);

// What a club account publishes always belongs to its own club.
const open = { id: '6', name: 'Müzik', description: 'Birlikte çalarız', note: '', state: 'open', reason: null };
const own = accountClub({ account_type: 'club', club: open });
assert.deepEqual([own.id, own.name, own.role, own.membership], ['6', 'Müzik', 'president', null]);
assert.equal(accountClub({ account_type: 'student', club: open }), undefined);
assert.equal(accountClub({ account_type: 'club', club: null }), undefined);

// A club and a student may have the same id.
const club = { id: '6', name: 'Müzik', image_key: null };
const person = { id: '6', display_name: 'Ece', avatar_key: 'e' };
assert.notEqual(chatKey({ club }), chatKey({ person }));
assert.deepEqual([chatTo({ club }), chatTo({ person })], [{ club_id: '6' }, { user_id: '6' }]);

const row = (id, minute, extra = {}) => ({ id: String(id), mine: false, body: 'm' + id, removed: false, created_at: `2026-12-24T10:${minute}:00Z`, ...extra });
const elif = { id: '1', display_name: 'Elif', avatar_key: null };
const mert = { id: '2', display_name: 'Mert', avatar_key: null };
const group = (last, extra = {}) => ({ club, last, unread_count: 0, muted: false, joined_at: '2026-12-24T10:30:00Z', ...extra });
const chats = [{ person, last: row(9, 40), unread_count: 2 }, { person: { ...person, id: '7' }, last: row(5, 20, { mine: true }), unread_count: 0, muted: true }];
// The groups stand between the chats of people, by time.
assert.deepEqual(chatRows([group(row(8, 35, { sender: elif }))], chats).map(item => [item.key, item.text, item.unread, item.muted]),
  [['6', 'm9', 2, false], ['club:6', 'Elif: m8', 0, false], ['7', 'Sen: m5', 0, true]]);
assert.equal(chatRows([group(row(10, 50, { mine: true, sender: elif }))], chats)[0].text, 'Sen: m10');
const fresh = chatRows([group(null, { unread_count: 1, muted: true })], chats)[1];
assert.deepEqual([fresh.key, fresh.at, fresh.unread, fresh.muted], ['club:6', '2026-12-24T10:30:00Z', 1, true]);
assert.deepEqual(chatRows([], []), []);

// The name stands above the first and the photo beside the last message of one person.
assert.ok(startsGroup(row(1, 10, { sender: elif })) && startsGroup(row(2, 11, { sender: mert }), row(1, 10, { sender: elif })));
assert.ok(!startsGroup(row(2, 11, { sender: elif }), row(1, 10, { sender: elif })));
assert.ok(startsGroup(row(2, 11, { sender: elif, created_at: '2026-12-26T10:11:00Z' }), row(1, 10, { sender: elif })));
assert.ok(endsGroup(row(1, 10, { sender: elif }), row(2, 11, { sender: mert })) && !endsGroup(row(1, 10, { sender: elif }), row(2, 11, { sender: elif })));
console.log('Club group mobile checks passed.');

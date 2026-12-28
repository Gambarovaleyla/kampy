import assert from 'node:assert/strict';
import { accountStep, byDay, clubDraftProblem, findUniversities, dayTitle, eventCategories, eventLook, hasBegun, isGone, matchesFilter, monthDays, managesPage, offerFacts, ownEvents, startTime, priceInKurus, participationAction, waitingRequests, withClubFollow, withParticipation } from '../../src/mobile/campusLife.ts';

assert.equal(startTime('29.02.2028 19:30'), new Date(2028, 1, 29, 19, 30).toISOString().replace('.000Z','Z'));
for (const text of ['29.02.2027 19:30','12.12.2027 25:10','14.03.2027','']) assert.equal(startTime(text),undefined);
assert.equal(priceInKurus('49,99'),4999);
assert.equal(priceInKurus('12.3'),1230);
assert.deepEqual(offerFacts({ price_kurus: 45000, item_condition: 'Yeni', course_code: null }), [['Fiyat', '450 ₺'], ['Durum', 'Yeni']]);
assert.deepEqual(offerFacts({ price_kurus: 4990 }), [['Fiyat', '49,90 ₺']]);
assert.deepEqual(offerFacts({ price_kurus: null, course_code: 'MAT101' }), [['Ders', 'MAT101']]);
for (const value of ['0','-1','22,333','1e5','99999999']) assert.equal(priceInKurus(value),undefined);
const full = { capacity: 1, participant_count: 1 };
assert.deepEqual(participationAction(full),{join:true,label:'Bekleme listesine gir'});
assert.equal(participationAction({...full,capacity:null}).label,'Katıl');
for (const participation of ['joined','waitlisted']) assert.equal(participationAction({...full,participation}).join,false);
const walk = { starts_at: '2027-03-14T10:00:00Z' };
const after = hours => Date.parse(walk.starts_at) + hours * 3600000;
assert.deepEqual([-1, 0, 5].map(hours => [hasBegun(walk, after(hours)), isGone(walk, after(hours))]), [[false, false], [true, false], [true, false]]);
assert.equal(isGone(walk, after(6)), true);
const draft = { name: 'Kamp', description: 'Yürüyüş', note: 'Danışman' };
assert.equal(clubDraftProblem(draft), undefined);
for (const change of [{ name: ' ab ' }, { description: ' ' }, { note: '' }]) assert.ok(clubDraftProblem({ ...draft, ...change }));
const student = { email_verified: true, verification_status: 'verified' };
assert.equal(accountStep(student), 'campus');
assert.equal(accountStep({ ...student, verification_status: 'pending' }), 'code');
const club = { ...student, account_type: 'club', club: { state: 'open' } };
assert.equal(accountStep(club), 'campus');
assert.equal(accountStep({ ...club, email_verified: false }), 'code');
for (const change of [{ club: null }, { club: { state: 'pending' } }, { club: { state: 'rejected' } }, { verification_status: 'rejected' }]) {
  assert.equal(accountStep({ ...club, ...change }), 'application');
}
const schools = [{ id: 1, name: 'İstanbul Teknik Üniversitesi', short_name: 'İTÜ', city: 'İstanbul' }, { id: 2, name: 'Ege Üniversitesi', short_name: 'EGE', city: 'İzmir' }];
const found = query => findUniversities(schools, query).map(row => row.id);
assert.deepEqual([found(''), found('teknik ist'), found('iz'), found('niversite'), found('ege teknik')], [[1, 2], [1], [2], [], []]);
assert.deepEqual([found('Istanbul universite'), found('İZ'), found('itü')], [[1], [2], [1]]);
assert.deepEqual(['president', 'manager', 'editor', null, undefined].map(managesPage), [true, true, false, false, false]);
assert.deepEqual([{ role: 'president', requests: 3 }, { role: 'manager', requests: 1 }, { role: 'editor', requests: 3 }, { role: 'manager' }, { role: null }].map(waitingRequests), [3, 1, 0, 0, 0]);
// Wednesday, 30 December 2026
const now = new Date(2026, 11, 30, 15);
const on = (day, hour = 19, more = {}) => ({ starts_at: new Date(2026, 11, day, hour).toISOString(), participation: null, category: 'Spor', ...more });
assert.equal(dayTitle(new Date(2026, 11, 30, 23, 59), now), 'Bugün');
assert.equal(dayTitle(new Date(2026, 11, 31), now), 'Yarın');
assert.match(dayTitle(new Date(2027, 0, 2), now), /2 Ocak 2027/);
assert.deepEqual(byDay([on(30), on(31, 10), on(31, 20)], now).map(day => [day.title, day.data.length]), [['Bugün', 1], ['Yarın', 2]]);
const held = [{ id: 1, participation: 'joined', can_edit: true }, { id: 2, participation: 'waitlisted' }, { id: 3, participation: 'left' }, { id: 4, participation: null, can_edit: true }];
assert.deepEqual(ownEvents(held).map(part => [part.title, part.data.map(event => event.id)]), [['Katıldıkların', [1, 2]], ['Düzenlediklerin', [1, 4]]]);
assert.deepEqual(ownEvents(held.slice(2, 3)), []);
const days = (time, more = {}) => [30, 31, 33, 34, 35].filter(day => matchesFilter(on(day), { time, ...more }, now));
assert.deepEqual(days('all'), [30, 31, 33, 34, 35]);
assert.deepEqual(days('today'), [30]);
assert.deepEqual(days('week'), [30, 31, 33, 34]);
assert.deepEqual(days('weekend'), [33, 34]);
assert.deepEqual(days('all', { category: 'Gezi' }), []);
// On a Sunday the weekend is the day itself, not the next one.
assert.equal(matchesFilter(on(34), { time: 'weekend' }, new Date(2027, 0, 3, 9)), true);
assert.equal(matchesFilter(on(40), { time: 'weekend' }, new Date(2027, 0, 3, 9)), false);
assert.deepEqual(monthDays(2027, 1), Array.from({ length: 28 }, (_, i) => i + 1));
assert.deepEqual([monthDays(2028, 1).filter(Boolean).length, monthDays(2026, 11).indexOf(1), monthDays(2026, 11).length], [29, 1, 35]);
for (const [key, label] of Object.entries(eventCategories)) assert.equal(eventLook(key), eventLook(label));
assert.equal(new Set(Object.keys(eventCategories).map(key => eventLook(key).icon)).size, 10);
assert.equal(eventLook('Bilinmeyen').icon, 'sparkles');

// The buttons of clubs and events change before the server answers. Repeating a change moves no number twice.
const society = { following: false, followers: 0 };
const fan = withClubFollow(society, true);
assert.deepEqual(fan, { following: true, followers: 1 });
assert.equal(withClubFollow(fan, true), fan);
assert.deepEqual(withClubFollow(fan, false), society);
const event = { capacity: 2, participant_count: 1, participation: null };
const going = withParticipation(event, true);
assert.deepEqual([going.participation, going.participant_count], ['joined', 2]);
assert.equal(withParticipation(going, true), going);
assert.deepEqual(withParticipation(going, false), event);
const queued = withParticipation({ ...event, participant_count: 2 }, true);
assert.deepEqual([queued.participation, queued.participant_count], ['waitlisted', 2]);
assert.equal(withParticipation(queued, false).participant_count, 2);
// Someone else took the last seat first.
assert.deepEqual(withParticipation(going, true, 'waitlisted'), { ...event, participation: 'waitlisted' });
assert.equal(withParticipation({ ...event, capacity: null, participant_count: 50 }, true).participation, 'joined');
console.log('Campus life mobile checks passed.');

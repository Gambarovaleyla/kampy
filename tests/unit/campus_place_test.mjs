import assert from 'node:assert/strict';
import { distanceText, isListed, kindOf, mapUrl, openInMap, placeLabel, placeName, regionOf, samePlace, webMapUrl } from '../../src/mobile/campusPlaces.ts';

const gate = { id: '7', name: 'Güney Kapı (yaya)', kind: 'gate', campus: null, listed: true, latitude: null, longitude: null, post_count: 2 };
const library = { ...gate, name: 'Kütüphane', kind: 'library', campus: 'Göztepe', latitude: 40.98765, longitude: 29.05 };
assert.equal(placeLabel(library), 'Kütüphane · Göztepe');
assert.equal(placeLabel(gate), 'Güney Kapı (yaya)');
assert.equal(kindOf('gate')[0], 'Kapı');
assert.equal(kindOf('observatory')[0], 'Diğer');

assert.equal(placeName('  Güney   Kapı '), 'Güney Kapı');
for (const text of ['', 'A', '12', '!?', 'a'.repeat(51)]) assert.equal(placeName(text), '');
assert.equal(isListed('KÜTÜPHANE', [library]), true);
assert.equal(isListed('Kütüp', [library]), false);

assert.deepEqual([0, 4, 449, 994, 1000, 1449, 9700, 9960, 28400].map(distanceText), ['10 m', '10 m', '450 m', '990 m', '1 km', '1,4 km', '9,7 km', '10 km', '28 km']);
assert.equal(samePlace(library, { ...library }), true);
assert.equal(samePlace(library, { ...library, latitude: 40.9 }), false);

// With a position the map opens there; without one the building is searched for with its university.
const words = place => encodeURIComponent(place + ' Deneme Üniversitesi');
assert.equal(mapUrl('android', library, 'Deneme Üniversitesi'), `geo:40.98765,29.05?q=40.98765,29.05(${encodeURIComponent('Kütüphane · Göztepe')})`);
assert.equal(mapUrl('ios', library, 'Deneme Üniversitesi'), `https://maps.apple.com/?ll=40.98765,29.05&q=${encodeURIComponent('Kütüphane · Göztepe')}`);
assert.equal(mapUrl('android', gate, 'Deneme Üniversitesi'), 'geo:0,0?q=' + words('Güney Kapı (yaya)'));
assert.equal(mapUrl('ios', gate, 'Deneme Üniversitesi'), 'https://maps.apple.com/?q=' + words('Güney Kapı (yaya)'));
assert.equal(mapUrl('web', gate, 'Deneme Üniversitesi'), webMapUrl(gate, 'Deneme Üniversitesi'));
assert.equal(webMapUrl(library, ''), 'https://www.google.com/maps/search/?api=1&query=40.98765%2C29.05');
// A bracket in the name must not end the label of the pin early, and a place on the equator has a position.
assert.ok(!decodeURIComponent(mapUrl('android', { ...gate, latitude: 0, longitude: 0 }, '')).includes('(yaya)'));
assert.ok(mapUrl('android', { ...gate, latitude: 0, longitude: 0 }, '').startsWith('geo:0,0?q=0,0('));

// What Apple found stays with Apple's map, on every phone.
const shop = { ...library, map_id: 'I1' };
const page = 'https://maps.apple.com/place?place-id=I1';
assert.equal(mapUrl('android', shop, ''), page);
assert.equal(webMapUrl(shop, ''), page);
assert.equal(mapUrl('ios', shop, ''), mapUrl('ios', library, ''));
assert.equal(mapUrl('ios', { ...shop, latitude: null, longitude: null }, ''), page);
assert.equal(samePlace(shop, { ...library, name: 'Yeni ad', map_id: 'I1' }), true);
assert.equal(samePlace(library, { ...library, map_id: 'I1' }), false);

const region = regionOf([{ latitude: 38, longitude: 27 }, { latitude: 39, longitude: 27 }]);
assert.deepEqual([region.latitude, region.longitude, region.latitudeDelta, region.longitudeDelta], [38.5, 27, 1.6, 0.01]);

// Without a map app the web map is tried once; only when that fails too the student is told.
const tried = [];
const refuse = part => async url => { tried.push(url); if (url.startsWith(part)) throw new Error('no app'); };
assert.equal(await openInMap(refuse('none'), 'android', library, ''), true);
assert.deepEqual(tried.splice(0), [mapUrl('android', library, '')]);
assert.equal(await openInMap(refuse('geo:'), 'android', library, ''), true);
assert.deepEqual(tried.splice(0), [mapUrl('android', library, ''), webMapUrl(library, '')]);
assert.equal(await openInMap(refuse(''), 'web', library, ''), false);
assert.equal(tried.length, 1);
console.log('Campus place checks passed.');

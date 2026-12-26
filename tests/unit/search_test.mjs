import assert from 'node:assert/strict';
import { applyFound, searchTerm } from '../../src/mobile/search.ts';

assert.equal(searchTerm('  ışık   yılmaz '), 'ışık yılmaz');
assert.deepEqual(['', ' ', 'a', '@', '@a', '##', '# a'].map(searchTerm), ['', '', '', '', '', '', '']);
assert.deepEqual(['ay', '@ay', '#ka'].map(searchTerm), ['ay', '@ay', '#ka']);
assert.equal([...searchTerm('👋'.repeat(80))].length, 64);

const found = { people: [{ id: '2', following: false }, { id: '3', following: true }], tags: [] };
const next = applyFound(found, { type: 'follow', id: '2', following: true });
assert.deepEqual(next.people.map(person => person.following), [true, true]);
assert.equal(applyFound(found, { type: 'follow', id: '3', following: true }), found);
assert.equal(applyFound(found, { type: 'follow', id: '9', following: true }), found);
assert.equal(applyFound(found, { type: 'stale' }), found);
console.log('Search term and follow state checks passed.');

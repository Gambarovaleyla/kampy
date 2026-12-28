import assert from 'node:assert/strict';
import { fieldShift } from '../../src/mobile/fieldView.ts';

const page = { top: 0, bottom: 500 };
assert.equal(fieldShift({ top: 200, bottom: 254 }, page), 0, 'already seen');
const hidden = { top: 520, bottom: 574 };
const shift = fieldShift(hidden, page);
assert.ok(shift > 0 && hidden.bottom - shift < page.bottom && hidden.top - shift > page.top, 'comes up from behind the keyboard');
assert.ok(fieldShift({ top: -30, bottom: 24 }, page) < 0, 'comes down from behind the header');
const tall = { top: 300, bottom: 1000 };
assert.ok(tall.top - fieldShift(tall, page) > page.top, 'a tall field keeps its beginning in view');
console.log('Field view checks passed.');

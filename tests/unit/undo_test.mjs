import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { closeUndo, currentUndo, offerUndo, takeUndo, undoTime, watchUndo } from '../../src/mobile/undo.ts';

mock.timers.enable({ apis: ['setTimeout'] });
let runs = 0;
let shown = 0;
const stop = watchUndo(() => { shown++; });
const offer = text => offerUndo(text, () => { runs++; });

// It stands for five seconds and goes without doing anything.
assert.equal(undoTime, 5000);
offer('bir');
mock.timers.tick(4999);
assert.equal(currentUndo().text, 'bir');
mock.timers.tick(1);
assert.equal(currentUndo(), undefined);
takeUndo();
assert.equal(runs, 0);

// Closing it keeps what was done.
offer('iki');
closeUndo();
assert.equal(currentUndo(), undefined);
assert.equal(runs, 0);

// Taking it runs once, and a newer offer has its own five seconds.
offer('üç');
mock.timers.tick(3000);
offer('dört');
mock.timers.tick(3000);
assert.equal(currentUndo().text, 'dört');
takeUndo();
takeUndo();
assert.equal(runs, 1);
assert.equal(currentUndo(), undefined);
const before = shown;
stop();
offer('beş');
assert.equal(shown, before);
closeUndo();
console.log('Undo checks passed.');

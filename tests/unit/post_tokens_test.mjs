import assert from 'node:assert/strict';
import { activeToken, completeToken, splitPost, startToken } from '../../src/mobile/postTokens.ts';

assert.equal(activeToken('mail@ay', 7), undefined);
assert.equal(activeToken('Selam @ay', 9), '@ay');
assert.equal(activeToken('😄 #Kampüs', 10), '#Kampüs');
assert.deepEqual(completeToken('Merhaba @ayşe, gel', 11, 'ayse'), { text: 'Merhaba @ayse, gel', cursor: 13 });
assert.deepEqual(completeToken('#ka bugün', 3, 'kampüs'), { text: '#kampüs bugün', cursor: 8 });
assert.equal(completeToken('@ay', 3, 'ayse', 4), undefined);
assert.deepEqual(startToken('', 0, '@'), { text: '@', cursor: 1 });
assert.deepEqual(startToken('Selam', 5, '@'), { text: 'Selam @', cursor: 7 });
assert.deepEqual(startToken('Selam dünya', 6, '#'), { text: 'Selam #dünya', cursor: 7 });
assert.equal(activeToken('Selam @', 7), '@');
assert.equal(startToken('abc', 3, '#', 4), undefined);
assert.deepEqual(splitPost('mail@ayse @ayse 😄 #kampüs!'), ['mail@ayse ', '@ayse', ' 😄 ', '#kampüs', '!']);
console.log('Post token checks passed.');

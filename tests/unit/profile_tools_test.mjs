import assert from 'node:assert/strict';
import { backTab, pageSpace } from '../../src/mobile/navigation.ts';
import { canPublish, doubleTapAction, heartFrames, heartScale, zoomTransform, commentActions, deleteButtons, postActions, relativeTime, tabOffset, photoLayout, photoSize } from '../../src/mobile/profileTools.ts';
import { linkedPost, linkedProfile, postLink, profileLink } from '../../src/mobile/links.ts';

const id = '9007199254740993';
assert.equal(tabOffset(120, 900, 400), 120);
assert.equal(tabOffset(700, 0, 400), 400);
assert.equal(tabOffset(700, 950, 400), 950);
assert.equal(tabOffset(0, 0, 0), 0);
const now = Date.parse('2026-05-10T12:00:00Z');
const ago = seconds => relativeTime(new Date(now - seconds * 1000).toISOString(), now);
assert.deepEqual([-5, 59, 60, 3600, 86400].map(ago), ['şimdi', 'şimdi', '1 dk', '1 sa', '1 gün']);
assert.match(ago(604800), /Mayıs|May/);
let deleted = false;
const buttons = deleteButtons(() => { deleted = true; });
assert.equal(buttons[0].style, 'cancel');
buttons[0].onPress?.();
assert.equal(deleted, false);
assert.equal(buttons[1].style, 'destructive');
buttons[1].onPress();
assert.equal(deleted, true);
assert.deepEqual(commentActions(true, false), ['edit', 'delete']);
assert.deepEqual(commentActions(true, true), ['edit', 'pin', 'delete']);
assert.deepEqual(commentActions(false, true), ['pin', 'report', 'delete']);
assert.deepEqual(commentActions(false, false), ['report']);
assert.deepEqual(commentActions(false, true, true), ['accept', 'pin', 'report', 'delete']);
assert.deepEqual(commentActions(false, false, true), ['report']);
assert.deepEqual(commentActions(false, true, false, true), ['report', 'delete']);
assert.equal(postLink(id), 'https://lulusolutions.com.tr/backend/kampy/p/' + id);
assert.equal(profileLink(id), 'https://lulusolutions.com.tr/backend/kampy/u/' + id);
assert.equal(linkedPost('kampy://post/' + id), id);
assert.equal(linkedProfile('kampy://profile/' + id), id);
assert.equal(linkedPost(postLink(id)), id);
for (const invalid of [null, undefined, profileLink(id), 'kampy://post/0', 'kampy://post/1?author=2', 'kampy://post/1/2', postLink('0'), postLink('1/2'), 'https://example.org/backend/kampy/p/2']) {
  assert.equal(linkedPost(invalid), undefined);
}
assert.deepEqual(postActions(true, false), ['edit', 'pin', 'comments', 'send', 'collect', 'share', 'copy', 'archive', 'delete']);
assert.deepEqual(postActions(true, true), ['restore', 'edit', 'delete']);
assert.ok(!postActions(true, false, false, 'manage').includes('pin'));
assert.ok(postActions(false, false, false, 'manage').includes('delete') && !postActions(false, false, false, 'other').includes('delete'));
assert.deepEqual(postActions(false, false), ['send', 'collect', 'share', 'copy', 'report']);
assert.deepEqual(postActions(false, true), []);
assert.deepEqual(postActions(false, false, true), ['pin', 'send', 'collect', 'share', 'copy', 'report']);
assert.equal(linkedProfile(profileLink(id)), id);
for (const invalid of [null, undefined, 'kampy://profile/0', 'kampy://profile/-1', 'kampy://profile/1?author=2', 'https://example.org/profile/2']) {
  assert.equal(linkedProfile(invalid), undefined);
}
assert.deepEqual([[40, 3, true], [94, 3, true], [200, 3, true], [260, 3, false], [390, 2, false], [390, 3, false]].map(size => photoSize(...size)),
  ['small', 'small', 'large', 'medium', 'medium', 'large']);
assert.deepEqual(photoLayout('avatar', 2000, 3000), {
  crop: { width: 2000, height: 2000, originX: 0, originY: 500 }, resize: { width: 512 },
});
assert.deepEqual(photoLayout('cover', 900, 1200), {
  crop: { width: 900, height: 506, originX: 0, originY: 347 }, resize: null,
});
assert.deepEqual(photoLayout('cover', 2700, 900), {
  crop: { width: 1600, height: 900, originX: 550, originY: 0 }, resize: { width: 1280 },
});
assert.deepEqual(photoLayout('cover', 1400, 721).crop, { width: 1281, height: 721, originX: 59, originY: 0 });
assert.deepEqual(photoLayout('post', 1200, 2000), {
  crop: { width: 1200, height: 2000, originX: 0, originY: 0 }, resize: { height: 1280 },
});
assert.throws(() => photoLayout('post', 0, 10));
assert.equal(backTab('create', 'profile'), 'profile');
assert.equal(backTab('activities', 'home'), 'home');
assert.equal(backTab('messages', 'home'), 'home');
assert.equal(backTab('create', 'messages'), 'messages');
assert.equal(backTab('home', 'profile'), null);
for (const inset of [0, 10, 34, 48]) {
  // The tab bar covers the safe area itself; a page without it must clear that area.
  assert.equal(pageSpace(inset, true), 20);
  assert.ok(pageSpace(inset, false) > inset);
}
console.log('Post actions and confirmation, links, photo layout and page spacing checks passed.');

assert.equal(canPublish(' ', 0), false);
assert.equal(canPublish('', 4), true);
assert.equal(canPublish('Metin', 0), true);
assert.equal(canPublish('Metin', 5), false);
assert.equal(doubleTapAction(false, false), 'like');
assert.equal(doubleTapAction(true, false), 'animate');
assert.equal(doubleTapAction(false, true), 'ignore');
assert.equal(heartFrames.length, heartScale.length);
assert.equal(heartFrames.at(-1), 1);
assert.ok(heartScale[1] > 1 && heartScale[1] > heartScale[2]);
assert.deepEqual(zoomTransform(2, 500, -600, 320, 720), { scale: 2, x: 160, y: -360 });
assert.deepEqual(zoomTransform(0.4, 100, 50, 320, 720), { scale: 1, x: 0, y: 0 });
assert.equal(zoomTransform(2, 50, 500, 320, 720, 16 / 9).y, 0);
assert.equal(zoomTransform(12, 0, 0, 320, 720).scale, 5);
console.log('Photo selection, double tap, animation and zoom checks passed.');

// The drawing library reads ".66" as 0, which once took the colour out of the sky above the sign-in page and the profile.
const { readdirSync, readFileSync: readSource } = await import('node:fs');
const sources = new URL('../../src/mobile/', import.meta.url);
for (const file of readdirSync(sources).filter(name => name.endsWith('.tsx'))) {
  assert.doesNotMatch(readSource(new URL(file, sources), 'utf8'), /offset="\./, file);
}

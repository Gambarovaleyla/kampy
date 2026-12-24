import assert from 'node:assert/strict';
import { backTab, dockHeight, dockLayout } from '../../src/mobile/navigation.ts';
import { linkedProfile, photoLayout, profileLink } from '../../src/mobile/profileTools.ts';

const id = '9007199254740993';
assert.equal(linkedProfile(profileLink(id)), id);
for (const invalid of [null, undefined, 'kampy://profile/0', 'kampy://profile/-1', 'kampy://profile/1?author=2', 'https://example.org/profile/2']) {
  assert.equal(linkedProfile(invalid), undefined);
}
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
assert.equal(backTab('home', 'profile'), null);
for (const inset of [0, 10, 34, 48]) {
  const dock = dockLayout(inset, true);
  assert.ok(dock.bottom >= 16 && dock.bottom > inset);
  assert.ok(dock.paddingBottom > dockHeight + dock.bottom);
  assert.ok(dockLayout(inset, false).paddingBottom < dock.paddingBottom);
}
console.log('Profile links, photo layout and dock spacing checks passed.');

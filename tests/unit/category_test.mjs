import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { categoryKeys, categoryLabel, categoryReady, itemLabels, itemNotices, losesAnswer } from '../../src/mobile/categories.ts';
import { applyTimeline, inCategory } from '../../src/mobile/timeline.ts';

// The app, the API and the database must know the same list.
const php = readFileSync(new URL('../../src/backend/src/Categories.php', import.meta.url), 'utf8');
const sql = readFileSync(new URL('../../src/backend/database/022_post_categories.sql', import.meta.url), 'utf8');
const words = text => [...text.matchAll(/'([a-z_]+)'/g)].map(match => match[1]);
assert.equal(categoryKeys.length, 11);
assert.deepEqual(words(php.match(/in_array\(\$value, \[(.*?)\]/s)[1]), categoryKeys);
assert.deepEqual(words(sql.match(/category ENUM\((.*?)\)/s)[1]), categoryKeys);

// General posts and posts from older servers stay without a label.
assert.equal(categoryLabel({}), undefined);
assert.deepEqual(Object.keys(itemNotices), Object.keys(itemLabels));
assert.ok(Object.values(itemNotices).every(([title]) => title) && !itemNotices.returned[1]);
assert.equal(categoryLabel({ category: 'general' }), undefined);
assert.equal(categoryLabel({ category: 'from-a-newer-server' }), undefined);
const label = post => { const { text, done } = categoryLabel(post); return [text, done]; };
assert.deepEqual(label({ category: 'question', solved: false }), ['Soru · Cevap bekliyor', false]);
assert.deepEqual(label({ category: 'question', solved: true }), ['Soru · Çözüldü', true]);
assert.deepEqual(label({ category: 'announcement' }), ['Öğrenci duyurusu', false]);
assert.deepEqual(label({ category: 'lost_found', item_status: 'found' }), ['Kayıp eşya · Buldum', false]);
assert.deepEqual(label({ category: 'lost_found', item_status: 'returned' }), ['Kayıp eşya · Sahibine ulaştı', true]);

assert.deepEqual([categoryReady(), categoryReady('food'), categoryReady('lost_found'), categoryReady('lost_found', 'lost')], [true, true, false, true]);
assert.equal(losesAnswer({ category: 'question', solved: true }, 'study'), true);
assert.equal(losesAnswer({ category: 'question', solved: true }, 'question'), false);
assert.equal(losesAnswer({ category: 'question', solved: false }, 'study'), false);

// A filtered list drops only the post that no longer fits.
assert.equal(inCategory({ category: 'food' }), true);
const page = { view: 'posts', profile: null, has_more: false, category: 'question', state: 'open',
  posts: ['3', '2'].map(id => ({ id, author_id: '1', category: 'question', solved: false })) };
const change = extra => applyTimeline(page, { type: 'patch', id: '3', change: post => ({ ...post, ...extra }) }).posts.map(post => post.id);
assert.deepEqual(change({ liked: true }), ['3', '2']);
assert.deepEqual(change({ solved: true }), ['2']);
assert.deepEqual(change({ category: 'food' }), ['2']);
const all = { ...page, category: null, state: null };
assert.equal(applyTimeline(all, { type: 'patch', id: '3', change: post => ({ ...post, category: 'food' }) }).posts.length, 2);
console.log('Category checks passed.');

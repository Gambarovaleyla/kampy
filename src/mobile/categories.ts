import type { Post } from './api';

/** The same list as on the server, in the order of the buttons. */
export const categories = {
  general: ['Genel', 'chatbubbles-outline'], question: ['Soru', 'help-circle-outline'], study: ['Ders', 'book-outline'],
  announcement: ['Duyuru', 'megaphone-outline'], lost_found: ['Kayıp eşya', 'search-outline'], social: ['Sosyal', 'sparkles-outline'],
  sports: ['Spor', 'football-outline'], food: ['Yemek', 'restaurant-outline'], transport: ['Ulaşım', 'bus-outline'],
  housing: ['Barınma', 'home-outline'], career: ['Kariyer', 'briefcase-outline'],
} as const;
export type Category = keyof typeof categories;
export type QuestionState = 'open' | 'solved';
export type ItemStatus = 'lost' | 'found' | 'returned';

export const categoryKeys = Object.keys(categories) as Category[];
export const itemLabels: Record<ItemStatus, string> = { lost: 'Kaybettim', found: 'Buldum', returned: 'Sahibine ulaştı' };

/** What the line above a lost or found item says, and what a reader can do about it. */
export const itemNotices: Record<ItemStatus, [title: string, note: string]> = {
  lost: ['Kayıp eşya aranıyor', 'Gördüysen veya bulduysan haber ver.'],
  found: ['Eşya bulundu, sahibi aranıyor', 'Seninse mesajla bir özelliğini söyle.'],
  returned: ['Sahibine ulaştı', ''],
};

type Labelled = Pick<Post, 'category' | 'solved' | 'item_status'>;

/** The line under the name of the author. General posts, and posts from older servers, have none. */
export function categoryLabel(post: Labelled): { text: string; icon: typeof categories[Category][1]; done: boolean } | undefined {
  const known = post.category && categories[post.category];
  if (!known || post.category === 'general') return;
  const [name, icon] = known;
  if (post.category === 'question') return { text: post.solved ? 'Soru · Çözüldü' : 'Soru · Cevap bekliyor', icon, done: !!post.solved };
  // Anyone may write one, so it must not look like an official announcement.
  if (post.category === 'announcement') return { text: 'Öğrenci duyurusu', icon, done: false };
  if (post.category === 'lost_found' && post.item_status) {
    return { text: `${name} · ${itemLabels[post.item_status]}`, icon, done: post.item_status === 'returned' };
  }
  return { text: name, icon, done: false };
}

/** A lost item needs a status before it can be posted. */
export function categoryReady(category?: Category, status?: ItemStatus | null) {
  return category !== 'lost_found' || !!status;
}

/** Leaving the questions removes the accepted answer, so the author is asked first. */
export function losesAnswer(post: Labelled, next?: Category) {
  return post.category === 'question' && !!post.solved && next !== 'question';
}

import type { Found } from './api';
import type { PostEvent } from './timeline';

/** What the server is asked for, or an empty text while there is too little to search for. */
export function searchTerm(text: string) {
  const term = [...text.trim().replace(/\s+/g, ' ')].slice(0, 64).join('').trim();
  return [...term.replace(/^[@#\s]+/, '')].length >= 2 ? term : '';
}

export function applyFound(found: Found, event: PostEvent): Found {
  if (event.type !== 'follow' || !found.people.some(person => person.id === event.id && person.following !== event.following)) return found;
  return { ...found, people: found.people.map(person => person.id === event.id ? { ...person, following: event.following } : person) };
}

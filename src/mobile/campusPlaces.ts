import type { CampusPlace, MapPlace } from './api';

export type Spot = Pick<CampusPlace, 'name' | 'campus' | 'latitude' | 'longitude' | 'map_id'>;

export const placeKinds = {
  library: ['Kütüphane', 'library-outline'], dining: ['Yemekhane', 'restaurant-outline'], cafe: ['Kafe', 'cafe-outline'],
  faculty: ['Fakülte', 'school-outline'], student_center: ['Öğrenci merkezi', 'people-outline'], sports: ['Spor alanı', 'barbell-outline'],
  dorm: ['Yurt', 'bed-outline'], gate: ['Kapı', 'enter-outline'], outdoor: ['Açık alan', 'leaf-outline'], other: ['Diğer', 'location-outline'],
} as const;
export type PlaceKind = keyof typeof placeKinds;
export const kindKeys = Object.keys(placeKinds) as PlaceKind[];
/** A server that is newer than this app may know more kinds. */
export const kindOf = (kind: string) => placeKinds[kind as PlaceKind] ?? placeKinds.other;

export const MAX_PLACE = 50;
export const MAX_CAMPUS = 25;

export const placeLabel = (place: Pick<CampusPlace, 'name' | 'campus'>) => place.name + (place.campus ? ' · ' + place.campus : '');

const tidy = (text: string) => text.trim().replace(/\s+/g, ' ');

/** The name that can be suggested from what was typed, or an empty text. The server decides about the rest. */
export function placeName(text: string) {
  const name = tidy(text);
  return name.length <= MAX_PLACE && (name.match(/\p{L}/gu)?.length ?? 0) >= 2 ? name : '';
}

const plain = (text: string) => tidy(text).toLocaleLowerCase('tr-TR');
export const isListed = (name: string, places: CampusPlace[]) => places.some(place => plain(place.name) === plain(name));

/** A place of the map that a student added before is also in the campus list. */
export const samePlace = (place: CampusPlace, found: MapPlace) => found.map_id ? place.map_id === found.map_id
  : place.name === found.name && place.latitude === found.latitude && place.longitude === found.longitude;

/** The part of the map that holds all the places, with some room around them. */
export function regionOf(places: Pick<MapPlace, 'latitude' | 'longitude'>[]) {
  const side = (values: number[]) => {
    const [low, high] = [Math.min(...values), Math.max(...values)];
    return [(low + high) / 2, Math.max(0.01, (high - low) * 1.6)];
  };
  const [latitude, latitudeDelta] = side(places.map(place => place.latitude));
  const [longitude, longitudeDelta] = side(places.map(place => place.longitude));
  return { latitude, longitude, latitudeDelta, longitudeDelta };
}

export function distanceText(metres: number) {
  if (metres < 1000) return Math.max(10, Math.round(metres / 10) * 10) + ' m';
  return (metres < 9950 ? (metres / 1000).toFixed(1).replace('.', ',').replace(',0', '') : Math.round(metres / 1000)) + ' km';
}

/** Opens the map app of the phone. Without a position the building is searched for by its name. */
export function mapUrl(os: string, place: Spot, university: string) {
  const { latitude, longitude } = place;
  const point = latitude !== null && longitude !== null ? latitude + ',' + longitude : undefined;
  const words = encodeURIComponent([place.name, place.campus, university].filter(Boolean).join(' '));
  const name = encodeURIComponent(placeLabel(place).replace(/[()]/g, ' ').trim());
  if (os === 'ios' && (point || !place.map_id)) return 'https://maps.apple.com/?' + (point ? 'll=' + point + '&q=' + name : 'q=' + words);
  // What Apple found may not be shown on another map.
  if (os === 'android' && !place.map_id) return point ? 'geo:' + point + '?q=' + point + '(' + name + ')' : 'geo:0,0?q=' + words;
  return webMapUrl(place, university);
}

/** False when neither a map app nor the web map could be opened. */
export async function openInMap(open: (url: string) => Promise<unknown>, os: string, place: Spot, university: string) {
  for (const url of new Set([mapUrl(os, place, university), webMapUrl(place, university)])) {
    try {
      await open(url);
      return true;
    } catch { /* The next address may work. */ }
  }
  return false;
}

/** For phones without a map app. */
export function webMapUrl(place: Spot, university: string) {
  const { latitude, longitude, map_id } = place;
  if (map_id) return 'https://maps.apple.com/place?place-id=' + encodeURIComponent(map_id);
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(latitude !== null && longitude !== null ? latitude + ',' + longitude
    : [place.name, place.campus, university].filter(Boolean).join(' '));
}

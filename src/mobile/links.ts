export const apiUrl = (process.env.EXPO_PUBLIC_API_URL ?? 'https://lulusolutions.com.tr/backend/kampy/api/v1').replace(/\/$/, '');
/** Shared links are web addresses, because most apps do not make a kampy:// address tappable. */
const linkUrl = (process.env.EXPO_PUBLIC_LINK_URL || apiUrl.replace(/\/api\/v1$/, '')).replace(/\/$/, '');

export function profileLink(id: string) {
  return linkUrl + '/u/' + id;
}

export function postLink(id: string) {
  return linkUrl + '/p/' + id;
}

/** The page behind a web link opens the app with a kampy:// address, so both forms are read. */
function linked(url: string | null | undefined, page: string, screen: string) {
  const start = [linkUrl + page, 'kampy://' + screen].find(address => url?.startsWith(address));
  return start && url?.slice(start.length).match(/^([1-9][0-9]{0,19})\/?$/)?.[1];
}

export function linkedProfile(url: string | null | undefined) {
  return linked(url, '/u/', 'profile/');
}

export function linkedPost(url: string | null | undefined) {
  return linked(url, '/p/', 'post/');
}

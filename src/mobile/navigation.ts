export type Tab = 'home' | 'activities' | 'create' | 'messages' | 'profile';

/** The tab bar floats above the page, which scrolls on behind it. */
export const barHeight = 64;

export function barBottom(safeBottom: number) {
  return Math.max(16, safeBottom);
}

export function backTab(current: Tab, beforeComposer: Tab): Tab | null {
  if (current === 'home') return null;
  return current === 'create' ? beforeComposer : 'home';
}

/** Room below the last row, so that it can be scrolled clear of the bar. */
export function pageSpace(safeBottom: number, barVisible: boolean) {
  return barVisible ? barBottom(safeBottom) + barHeight + 20 : safeBottom + 24;
}

/** The part of a cover below the header. The cover itself starts at the top edge of the screen. */
export function coverBand(width: number) {
  return Math.min(170, Math.min(width, 680) / 3);
}

/** Whether the photo of the member, which overlaps the cover, has reached the header. */
export function coverPassed(offset: number, width: number) {
  return offset >= coverBand(width) - 30;
}


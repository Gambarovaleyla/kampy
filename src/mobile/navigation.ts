export type Tab = 'home' | 'activities' | 'create' | 'messages' | 'profile';

/** Without the safe area of the device, which is added below it. */
export const barHeight = 56;

export function backTab(current: Tab, beforeComposer: Tab): Tab | null {
  if (current === 'home') return null;
  return current === 'create' ? beforeComposer : 'home';
}

/** Room below the last row. The bar covers the safe area itself; without it the page has to. */
export function pageSpace(safeBottom: number, barVisible: boolean) {
  return barVisible ? 20 : safeBottom + 24;
}


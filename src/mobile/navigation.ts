export type Tab = 'home' | 'explore' | 'create' | 'activities' | 'profile';

export const dockHeight = 66;

export function backTab(current: Tab, beforeComposer: Tab): Tab | null {
  if (current === 'home') return null;
  return current === 'create' ? beforeComposer : 'home';
}

export function dockLayout(safeBottom: number, visible: boolean) {
  const bottom = Math.max(16, safeBottom + 6);
  return { bottom, paddingBottom: visible ? bottom + dockHeight + 20 : safeBottom + 24 };
}


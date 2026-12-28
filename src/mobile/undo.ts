/** Something that was just done and can be taken back for a few seconds. */
export type Undo = { text: string; run: () => void };

export const undoTime = 5000;
let current: Undo | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(next?: Undo) {
  clearTimeout(timer);
  current = next;
  timer = next && setTimeout(closeUndo, undoTime);
  [...listeners].forEach(listener => listener());
}

/** A newer offer takes the place of the one before it. */
export const offerUndo = (text: string, run: () => void) => set({ text, run });
/** The time is over or the reader closed it: what was done stays. */
export const closeUndo = () => set();

export function takeUndo() {
  const offer = current;
  closeUndo();
  offer?.run();
}

export const currentUndo = () => current;
export function watchUndo(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

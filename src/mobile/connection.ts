/**
 * Whether the server can be reached, learned from the requests themselves. While it cannot, `ping` is tried
 * every few seconds, so the app notices the way back without the reader doing anything.
 */
export function createConnection(ping: () => Promise<boolean>, wait = 5000) {
  const listeners = new Set<() => void>();
  let online = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let checking: Promise<void> | undefined;

  function report(value: boolean) {
    if (value === online) return;
    online = value;
    clearTimeout(timer);
    if (!online) later();
    [...listeners].forEach(listener => listener());
  }

  function later() {
    timer = setTimeout(() => { void check().then(() => { if (!online) later(); }); }, wait);
  }

  /** After a timeout it is not clear whether the server or the connection is slow; this finds out. */
  function check(): Promise<void> {
    checking ??= ping().catch(() => false).then(report).finally(() => { checking = undefined; });
    return checking;
  }

  return {
    isOnline: () => online,
    report,
    check,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

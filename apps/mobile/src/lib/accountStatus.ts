import { useEffect, useSyncExternalStore } from 'react';
import type { AccountStatusCard } from '@sampledge/contracts';
import { useWorkspace } from '../state/AppProvider';

/**
 * Accounts restricted by SampConnect that you may know about (docs/safety.md → Suspended by
 * SampConnect). One list for every photo and name, renewed live. The server decides who sees it.
 */
let cards = new Map<string, AccountStatusCard>();
const asked = new Set<string>();
let load: () => void = () => undefined;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const set = (items: AccountStatusCard[]) => {
  cards = new Map(items.flatMap((c) => c.ids.map((id) => [id, c] as const)));
  listeners.forEach((l) => l());
};

/** `ask`: also for someone outside your chats and connections (an open profile). */
export function useAccountStatus(userId: string | null | undefined, ask = false) {
  useEffect(() => {
    if (!ask || !userId || asked.has(userId)) return;
    asked.add(userId);
    load();
  }, [ask, userId]);
  const read = () => (userId ? cards.get(userId) : undefined);
  return useSyncExternalStore(subscribe, read, read);
}

/** Keeps the list fresh. Mounted once, with the signed-in app. */
export function useAccountStatusSync() {
  const { engine } = useWorkspace();
  useEffect(() => {
    let latest = 0;
    let up = true;
    // Offline: what is shown stays until the next change.
    const fresh = () => {
      const mine = ++latest;
      const ids = [...asked].slice(-50).map(encodeURIComponent).join(',');
      void engine
        .safety<{ items: AccountStatusCard[] }>('GET', `/v1/safety/statuses?ids=${ids}`)
        .then(
          (r) => mine === latest && set(r.items),
          () => undefined,
        );
    };
    load = fresh;
    asked.clear();
    set([]);
    fresh();
    // An end that passes while the app is open.
    const timer = setInterval(fresh, 10 * 60_000);
    const off = [
      engine.events.on('safety', (e) => e.kind === 'statuses' && fresh()),
      engine.events.on('state', (s) => {
        if (s.networkUp && !up) fresh();
        up = s.networkUp;
      }),
    ];
    return () => {
      latest = -1;
      load = () => undefined;
      clearInterval(timer);
      off.forEach((f) => f());
    };
  }, [engine]);
}

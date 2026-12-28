'use client';
import * as React from 'react';
import type { AccountStatusCard } from '@sampledge/contracts';
import { AccountStatusProvider, type AccountStatusSource } from '@sampledge/ui';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngineChange } from './engine';

/**
 * Accounts restricted by SampConnect that you may know about (docs/safety.md → Suspended by
 * SampConnect). One list for every avatar and name, renewed live. The server decides who sees it.
 */
class AccountStatusStore implements AccountStatusSource {
  private cards = new Map<string, AccountStatusCard>();
  private listeners = new Set<() => void>();
  private asked = new Set<string>();
  load: (ids: string[]) => void = () => undefined;

  get = (id: string) => this.cards.get(id);
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  want = (id: string) => {
    if (this.asked.has(id)) return;
    this.asked.add(id);
    this.load([...this.asked]);
  };
  reload = () => this.load([...this.asked]);
  set(items: AccountStatusCard[]) {
    this.cards = new Map(items.flatMap((c) => c.ids.map((id) => [id, c] as const)));
    this.listeners.forEach((l) => l());
  }
  clear() {
    this.asked.clear();
    this.set([]);
  }
}

export function AccountStatusLayer({ children }: { children: React.ReactNode }) {
  const { getAccessToken, session } = useAuth();
  const userId = session?.user.userId;
  const [store] = React.useState(() => new AccountStatusStore());
  React.useEffect(() => {
    let latest = 0;
    store.load = (ids) => {
      const mine = ++latest;
      void getAccessToken()
        .then((token) =>
          apiRequest<{ items: AccountStatusCard[] }>(
            'GET',
            `/v1/safety/statuses?ids=${ids.slice(-50).map(encodeURIComponent).join(',')}`,
            { token },
          ),
        )
        // Offline: what is shown stays until the next change.
        .then(
          (r) => mine === latest && store.set(r.items),
          () => undefined,
        );
    };
    store.clear();
    if (userId) store.reload();
    return () => {
      latest = -1;
      store.load = () => undefined;
    };
  }, [store, userId, getAccessToken]);
  useEngineChange(['safety'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'safety' && e.kind === 'statuses')) store.reload();
  });
  // An end that passes while the app is open.
  React.useEffect(() => {
    const t = setInterval(store.reload, 10 * 60_000);
    return () => clearInterval(t);
  }, [store]);
  return <AccountStatusProvider value={store}>{children}</AccountStatusProvider>;
}

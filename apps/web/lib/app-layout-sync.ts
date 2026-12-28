'use client';
import * as React from 'react';
import type { MyAppLayout } from '@sampledge/contracts';
import { apiRequest } from './api';
import { setAppLayout } from './app-layout';
import { useAuth } from './auth';
import { useEngineChange } from './engine';
import { openedFrom } from './workplace';

/** Loads it, and again when the Console changes a menu. */
export function useAppLayoutSync(enabled: boolean) {
  const { getAccessToken } = useAuth();
  const load = React.useCallback(() => {
    const from = enabled ? openedFrom() : null;
    if (!from) return;
    void getAccessToken()
      .then((token) =>
        apiRequest<MyAppLayout>('GET', `/v1/me/app-layout?from=${encodeURIComponent(from)}`, {
          token,
        }),
      )
      .then((l) => setAppLayout(from, { connect: l.connect, hidden: l.hidden }))
      .catch(() => undefined);
  }, [enabled, getAccessToken]);
  React.useEffect(load, [load]);
  useEngineChange(['entitlements'], (e) => {
    if (e.type === 'entitlements' && e.reason === 'usage') return;
    load();
  });
}

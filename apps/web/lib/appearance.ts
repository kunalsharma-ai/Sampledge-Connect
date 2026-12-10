'use client';
import * as React from 'react';
import { AppearanceSchema, type AppearanceState } from '@sampledge/contracts';
import { useTheme, type AppearanceChoice } from '@sampledge/ui';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';
import { useOrgBranding } from './org-branding';

const ACTION_KEY = 'my-appearance';

/**
 * The header's palette and light/dark choice, synced to the account: applied on this device at
 * once, queued for the server (works offline), and followed live from your other devices
 * (`appearance:changed`). An organization that enforces its brand theme wins.
 */
export function useAppearance() {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const { appearance, setAppearance } = useTheme();
  const { themeLocked } = useOrgBranding();
  const online = state.connectivity === 'online';

  const apply = React.useCallback(
    (raw: unknown) => {
      const r = AppearanceSchema.safeParse(raw);
      if (!r.success || themeLocked) return;
      setAppearance(r.data);
    },
    [setAppearance, themeLocked],
  );

  const refresh = React.useCallback(async () => {
    try {
      // A change still waiting in the queue wins over the server's older copy.
      if (await db.actions.get(ACTION_KEY)) return;
      const r = await apiRequest<AppearanceState>('GET', '/v1/me/appearance', {
        token: await getAccessToken(),
      });
      if (r.appearance) apply(r.appearance);
    } catch {
      /* offline: keep this device's choice */
    }
  }, [apply, db, getAccessToken]);

  React.useEffect(() => {
    if (online) void refresh();
  }, [online, refresh]);
  useEngineChange(['appearance'], (e) => {
    if (e.type === 'appearance') apply(e.appearance);
    else void refresh();
  });

  const choose = React.useCallback(
    (a: AppearanceChoice) => {
      setAppearance(a);
      void engine.queueAction({
        key: ACTION_KEY,
        method: 'PUT',
        path: '/v1/me/appearance',
        body: a,
        label: 'Change appearance',
      });
    },
    [engine, setAppearance],
  );

  return { appearance, choose, locked: themeLocked };
}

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
 * Your app appearance, synced to the account: palette and light/dark from the header, and the
 * rest of Settings → Appearance & Personalisation (schedule, your own colours, density, text
 * size, bubbles, corners, motion, sidebar, effects, app icon). Applied on this device at once,
 * queued for the server (works offline), and followed live from your other devices
 * (`appearance:changed`). An organization that enforces its brand theme wins for colours; the
 * other settings still apply.
 */
export function useAppearance() {
  const { db, engine, state } = useEngine();
  const { getAccessToken } = useAuth();
  const { appearance, setAppearance } = useTheme();
  const { themeLocked } = useOrgBranding();
  const online = state.connectivity === 'online';
  const latest = React.useRef(appearance);
  latest.current = appearance;

  const apply = React.useCallback(
    (raw: unknown) => {
      const r = AppearanceSchema.safeParse(raw);
      if (!r.success) return;
      const a = r.data as AppearanceChoice;
      // The organization's theme wins for colours, not for the other settings.
      if (themeLocked)
        setAppearance({ ...a, palette: latest.current.palette, mode: latest.current.mode });
      else setAppearance({ schedule: null, custom: null, ...a });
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

  /** Change some settings: the rest keep their value (null clears an optional one). */
  const choose = React.useCallback(
    (patch: Partial<AppearanceChoice>) => {
      const next = { ...latest.current, ...patch } as AppearanceChoice;
      latest.current = next;
      setAppearance(next);
      void engine.queueAction({
        key: ACTION_KEY,
        method: 'PUT',
        path: '/v1/me/appearance',
        // The whole value, so a retry or a later change never loses a field.
        body: Object.fromEntries(
          Object.entries({
            ...next,
            // A setting the caller cleared is sent as null so the server forgets it too.
            ...Object.fromEntries(
              Object.entries(patch)
                .filter(([, v]) => v === undefined)
                .map(([k]) => [k, null]),
            ),
          }).filter(([, v]) => v !== undefined),
        ),
        label: 'Change appearance',
      });
    },
    [engine, setAppearance],
  );

  return { appearance, choose, locked: themeLocked };
}

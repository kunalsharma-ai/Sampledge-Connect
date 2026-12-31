'use client';
import * as React from 'react';
import {
  APPEARANCE_UNSYNCED_KEY,
  AppearanceSchema,
  type AppearanceState,
} from '@sampledge/contracts';
import { useTheme, type AppearanceChoice } from '@sampledge/ui';
import { apiRequest } from './api';
import { useAuth } from './auth';
import { isConnect } from './connect-mode';
import { useEngine, useEngineChange } from './engine';
import { useOrgBranding } from './org-branding';

const ACTION_KEY = 'my-appearance';
/** When a look was last chosen on this page (shared by every screen that uses the hook). */
const lastChoice = { at: 0 };
/** A refused look was already sent again since the page opened. */
let resent = false;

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
  const online = state.online;
  const latest = React.useRef(appearance);
  const chooseRef = React.useRef<((p: Partial<AppearanceChoice>) => void) | null>(null);
  latest.current = appearance;

  const apply = React.useCallback(
    (raw: unknown) => {
      const r = AppearanceSchema.safeParse(raw);
      if (!r.success) return;
      const a = r.data as AppearanceChoice;
      // The organization's theme wins for colours, not for the other settings.
      if (themeLocked)
        setAppearance({
          font: null,
          ...a,
          palette: latest.current.palette,
          mode: latest.current.mode,
        });
      else setAppearance({ schedule: null, custom: null, font: null, ...a });
    },
    [setAppearance, themeLocked],
  );

  const refresh = React.useCallback(async () => {
    try {
      // A change still waiting in the queue wins over the server's older copy.
      const waiting = await db.actions.get(ACTION_KEY);
      if (waiting) {
        // One that was refused is sent once more: a panel has no Sync Center to do it from.
        if (waiting.state === 'failed' && isConnect() && !resent) {
          resent = true;
          await engine.retryAction(ACTION_KEY);
        }
        return;
      }
      // A look picked on the sign-in screen is sent to the account instead.
      if (takeUnsynced()) {
        chooseRef.current?.({});
        return;
      }
      const asked = Date.now();
      const r = await apiRequest<AppearanceState>('GET', '/v1/me/appearance', {
        token: await getAccessToken(),
      });
      // You changed the look while the answer was on its way, or it is still being sent: your
      // choice wins over the older copy (it would otherwise flip back, e.g. light → dark).
      if (lastChoice.at > asked || (await db.actions.get(ACTION_KEY))) return;
      if (r.appearance) apply(r.appearance);
    } catch {
      /* offline: keep this device's choice */
    }
  }, [apply, db, engine, getAccessToken]);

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
      lastChoice.at = Date.now();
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

  chooseRef.current = choose;

  return { appearance, choose, locked: themeLocked };
}

/** True once if a look was picked before signing in on this device (and clears the mark). */
function takeUnsynced(): boolean {
  try {
    if (localStorage.getItem(APPEARANCE_UNSYNCED_KEY) !== '1') return false;
    localStorage.removeItem(APPEARANCE_UNSYNCED_KEY);
    return true;
  } catch {
    return false;
  }
}

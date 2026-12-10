import { useEffect } from 'react';
import { APPEARANCE_UNSYNCED_KEY, AppearanceSchema } from '@sampledge/contracts';
import Storage from 'expo-sqlite/kv-store';
import { useApp } from '../state/AppProvider';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Follows the palette and light/dark mode you picked on any device: the saved copy at sign-in
 * and on reconnect, and live `appearance:changed`. An enforced organization theme wins.
 * Renders nothing.
 */
export function AppearanceSync() {
  const { sessionState, workspace } = useApp();
  const { appearance, setAppearance, org } = useTheme();
  const engine = workspace?.engine;
  const locked = !!org?.enforceTheme;

  useEffect(() => {
    if (!engine || sessionState !== 'active') return;
    let alive = true;
    const apply = (raw: unknown) => {
      const r = AppearanceSchema.safeParse(raw);
      if (alive && r.success && !locked) setAppearance(r.data);
    };
    // A look picked on the sign-in screen is saved to the account instead of replaced.
    if (Storage.getItemSync(APPEARANCE_UNSYNCED_KEY) === '1') {
      Storage.removeItemSync(APPEARANCE_UNSYNCED_KEY);
      void engine.setAppearance(appearance).catch(() => undefined);
    } else void engine.getAppearance().then(apply, () => undefined);
    const off = engine.events.on('appearance', apply);
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on sign-in / reconnect
  }, [engine, sessionState, locked, setAppearance]);

  return null;
}

import { useEffect } from 'react';
import { APPEARANCE_UNSYNCED_KEY, AppearanceSchema, siteOf } from '@sampledge/contracts';
import Storage from 'expo-sqlite/kv-store';
import { useIconSync } from '../state/icons';
import { useApp } from '../state/AppProvider';
import { showLettersOf } from '../ui/appFont';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Follows the palette and light/dark mode you picked on any device: the account's copy on
 * connect and reconnect, and live `appearance:changed`. An enforced organization theme wins.
 * Renders nothing.
 */
export function AppearanceSync() {
  const { session, sessionState, workspace } = useApp();
  const { appearance, setAppearance, org } = useTheme();
  const engine = workspace?.engine;
  const locked = !!org?.enforceTheme;
  useIconSync();

  // Its files come from the workspace's own site, and are tried again when the connection is back.
  const font = appearance.font;
  const site = session?.serverUrl ? siteOf(session.serverUrl) : null;
  useEffect(() => void showLettersOf(font, site), [font, site, sessionState]);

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
    }
    // The device already shows the latest look it knows. The copy cached in this space's
    // store can be older (each space keeps its own store), so only what the server sends on
    // connect and live changes from your other devices are applied, never that cache.
    const off = engine.events.on('appearance', apply);
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on sign-in / reconnect
  }, [engine, sessionState, locked, setAppearance]);

  return null;
}

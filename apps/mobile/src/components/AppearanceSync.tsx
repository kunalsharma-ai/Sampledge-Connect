import { useEffect } from 'react';
import { AppearanceSchema } from '@sampledge/contracts';
import { useApp } from '../state/AppProvider';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Follows the palette and light/dark mode you picked on any device: the saved copy at sign-in
 * and on reconnect, and live `appearance:changed`. An enforced organization theme wins.
 * Renders nothing.
 */
export function AppearanceSync() {
  const { sessionState, workspace } = useApp();
  const { setAppearance, org } = useTheme();
  const engine = workspace?.engine;
  const locked = !!org?.enforceTheme;

  useEffect(() => {
    if (!engine || sessionState !== 'active') return;
    let alive = true;
    const apply = (raw: unknown) => {
      const r = AppearanceSchema.safeParse(raw);
      if (alive && r.success && !locked) setAppearance(r.data);
    };
    void engine.getAppearance().then(apply, () => undefined);
    const off = engine.events.on('appearance', apply);
    return () => {
      alive = false;
      off();
    };
  }, [engine, sessionState, locked, setAppearance]);

  return null;
}

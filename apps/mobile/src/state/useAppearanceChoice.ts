import type { Appearance } from '@sampledge/contracts';
import { useCallback } from 'react';
import { useTheme } from '../theme/ThemeProvider';
import { useApp } from './AppProvider';

/**
 * Changes part of your appearance (palette, mode, schedule, text size, bubbles...) here at once,
 * then saves the whole of it to your account, so every device follows. Works offline.
 * A key set to null goes back to its default.
 */
export function useAppearanceChoice() {
  const { workspace } = useApp();
  const { appearance, setAppearance } = useTheme();
  const choose = useCallback(
    (patch: Partial<Appearance>) => {
      const next = { ...appearance, ...patch } as Appearance;
      setAppearance(next);
      void workspace?.engine.setAppearance(next).catch(() => undefined);
    },
    [appearance, setAppearance, workspace],
  );
  return { appearance, choose };
}

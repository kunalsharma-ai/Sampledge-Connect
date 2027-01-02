'use client';
import * as React from 'react';
import { APPEARANCE_UNSYNCED_KEY } from '@sampledge/contracts';
import { THEME_STORAGE_KEY, useTheme } from '@sampledge/ui';

/**
 * The sign-in and sign-up forms, and the colour choice on the website, wear the green of the logo, as the public website does, until somebody picks a
 * look of their own. A device that never had a look starts light. Nothing is saved.
 */
export function useSignedOutLook() {
  const { appearance, setGuestPalette } = useTheme();
  React.useEffect(() => {
    if (appearance.palette !== 'sapphire' || appearance.presetId) return;
    let kept: string | null = null;
    try {
      // Blue, when somebody picked it on purpose.
      if (localStorage.getItem(APPEARANCE_UNSYNCED_KEY)) return;
      kept = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      /* private mode */
    }
    setGuestPalette('emerald', kept ? undefined : 'light');
    return () => setGuestPalette(null);
    // `appearance` is new after every choice, so the first one counts at once.
  }, [appearance, setGuestPalette]);
}

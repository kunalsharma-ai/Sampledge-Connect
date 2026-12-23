'use client';
import * as React from 'react';
import { MotionConfig } from 'motion/react';
import { setRegion } from '@sampledge/i18n';
import { useT } from '@sampledge/i18n/react';
import { useTheme } from '@sampledge/ui';

/** What Settings → Appearance → Animations means for the animation library. */
export function useMotionPreference(): 'always' | 'never' | 'user' {
  const { motion } = useTheme().appearance;
  return motion === 'reduced' ? 'always' : motion === 'full' ? 'never' : 'user';
}

/** Puts the saved animation, time, date and number choices to work in the whole app. */
export function Preferences({ children }: { children: React.ReactNode }) {
  const { clock, dateOrder, numbers } = useTheme().appearance;
  const first = React.useRef(true);
  React.useEffect(() => {
    // The first render still has the defaults; instrumentation-client.ts applied the saved ones.
    if (first.current) {
      first.current = false;
      return;
    }
    setRegion({ clock, dateOrder, numbers });
  }, [clock, dateOrder, numbers]);
  return (
    <MotionConfig reducedMotion={useMotionPreference()}>
      <SkipToContent />
      {children}
    </MotionConfig>
  );
}

/** The first Tab stop on every page: past the menus, straight to what the page is about. */
function SkipToContent() {
  const t = useT();
  const go = () => {
    const main = [...document.querySelectorAll<HTMLElement>('main')].find(
      (m) => m.getClientRects().length > 0,
    );
    if (!main) return;
    if (!main.hasAttribute('tabindex')) main.tabIndex = -1;
    main.focus({ preventScroll: false });
  };
  return (
    <button
      type="button"
      onClick={go}
      className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2.5 focus:text-label focus:text-accent-fg focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-text"
    >
      {t('Skip to content')}
    </button>
  );
}

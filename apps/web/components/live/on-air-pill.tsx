'use client';
import * as React from 'react';
import { liveHost, useLiveHost } from '@/lib/live-host';
import { LiveBadge } from './live-ui';

/**
 * While you broadcast and look at another section: the way back, and a warning before leaving.
 * A guest gets the warning only: another section takes them off the screen (live-stage.tsx).
 */
export function OnAirPill({ here, onOpen }: { here: boolean; onOpen: () => void }) {
  const { phase, small } = useLiveHost();
  const live = phase === 'live';
  const seen = live || phase === 'guest';
  React.useEffect(() => {
    if (!seen) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [seen]);
  if (!live || (here && !small)) return null;
  return (
    <button
      type="button"
      onClick={() => {
        liveHost.setSmall(false);
        onOpen();
      }}
      className="pointer-events-auto fixed bottom-20 end-4 z-[44] flex items-center gap-2 rounded-full border border-white/20 bg-[#0b1220] py-2 pe-4 ps-2 text-[13px] font-semibold text-white shadow-2xl focus-visible:outline-2 focus-visible:outline-accent md:bottom-6"
    >
      <LiveBadge className="rounded-full" /> You’re live. Go back
    </button>
  );
}

'use client';
import * as React from 'react';
import type { ZoneSide } from '@sampledge/contracts';
import { ZoneLooksProvider } from '@sampledge/ui';
import { useZoneLooksAt, useZoneThemesSync } from '@/lib/zone-themes';

/**
 * The app's outer frame: works out the look of each panel for the open section and side
 * (docs/trinity-themes.md) and hands it to the side menu, the lists and the main area inside.
 */
export function ZoneShell({
  module,
  side,
  inSettings,
  className,
  children,
}: {
  module: string;
  side: ZoneSide;
  /** Everything in Settings shares its side list. */
  inSettings: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  useZoneThemesSync();
  const looks = useZoneLooksAt({ module, side, layout: inSettings ? 'three' : undefined });
  return (
    <ZoneLooksProvider looks={looks}>
      <div className={className}>{children}</div>
    </ZoneLooksProvider>
  );
}

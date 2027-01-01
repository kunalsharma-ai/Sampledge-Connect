'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { cn } from '@sampledge/ui';
import { SCREENS, SCREEN_SIZE, screenSrc, type ScreenKey } from './screens';

/** One real app screen, as AVIF with WebP for older browsers. */
export function Screen({
  screen,
  className,
  eager,
  first,
  decorative,
}: {
  screen: ScreenKey;
  className?: string;
  eager?: boolean;
  /** The main picture of the first view: fetched before scripts. */
  first?: boolean;
  decorative?: boolean;
}) {
  const t = useT();
  return (
    <picture>
      <source srcSet={screenSrc(screen, 'avif')} type="image/avif" />
      <img
        src={screenSrc(screen, 'webp')}
        {...SCREEN_SIZE}
        alt={decorative ? '' : t(SCREENS[screen])}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={first ? 'high' : undefined}
        decoding="async"
        draggable={false}
        className={cn('block size-full select-none object-cover object-top', className)}
      />
    </picture>
  );
}

/**
 * The phone every page shows the app in. Give it `screens` and the `active` one: the next screen
 * slides in like in the app. Only screens that were shown, and the one after, are downloaded.
 */
export function Phone({
  screens,
  active = 0,
  eager,
  className,
}: {
  screens: readonly ScreenKey[];
  active?: number;
  /** The phone is in the first view: load its first screen at once. */
  eager?: boolean;
  className?: string;
}) {
  const [seen, setSeen] = React.useState<ReadonlySet<number>>(() => new Set([active]));
  const [settled, setSettled] = React.useState(false);
  React.useEffect(() => {
    setSettled(true);
  }, []);
  React.useEffect(() => {
    setSeen((s) => (s.has(active) && s.has(active + 1) ? s : new Set([...s, active, active + 1])));
  }, [active]);
  return (
    <div className={cn('sc-phone', className)}>
      <div className="sc-phone__glass">
        {screens.map((s, i) =>
          seen.has(i) ? (
            <div
              key={`${s}-${i}`}
              className="sc-phone__screen"
              data-at={i === active ? 'on' : i < active ? 'before' : 'after'}
              aria-hidden={i === active ? undefined : true}
            >
              <Screen screen={s} eager={eager && (i === 0 || settled)} first={eager && i === 0} />
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

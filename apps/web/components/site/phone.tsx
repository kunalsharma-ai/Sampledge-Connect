'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { cn } from '@sampledge/ui';
import {
  DESK,
  SCREENS,
  SCREEN_SIZE,
  screenSrc,
  type DeskKey,
  type PhotoKey,
  type ScreenKey,
} from './screens';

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

/** Only screens that were shown, and the one after, are downloaded. */
function useSeen(active: number) {
  const [seen, setSeen] = React.useState<ReadonlySet<number>>(() => new Set([active]));
  const [settled, setSettled] = React.useState(false);
  React.useEffect(() => {
    setSettled(true);
  }, []);
  React.useEffect(() => {
    setSeen((s) => (s.has(active) && s.has(active + 1) ? s : new Set([...s, active, active + 1])));
  }, [active]);
  return { seen, settled };
}

/**
 * The phone every page shows the app in. Give it `screens` and the `active` one: the next screen
 * slides in like in the app.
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
  const { seen, settled } = useSeen(active);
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

/** The same app on a computer. Used like `Phone`. */
export function Laptop({
  screens,
  active = 0,
  eager,
  className,
}: {
  screens: readonly DeskKey[];
  active?: number;
  eager?: boolean;
  className?: string;
}) {
  const t = useT();
  const { seen, settled } = useSeen(active);
  return (
    <div className={cn('sc-laptop', className)}>
      <div className="sc-laptop__lid">
        <div className="sc-laptop__glass">
          {screens.map((s, i) =>
            seen.has(i) ? (
              <picture
                key={`${s}-${i}`}
                className="sc-phone__screen"
                data-at={i === active ? 'on' : i < active ? 'before' : 'after'}
                aria-hidden={i === active ? undefined : true}
              >
                <source srcSet={`/site/desk/${s}.avif?v=1`} type="image/avif" />
                <img
                  src={`/site/desk/${s}.webp?v=1`}
                  width={1440}
                  height={900}
                  alt={t(DESK[s])}
                  loading={eager && (i === 0 || settled) ? 'eager' : 'lazy'}
                  decoding="async"
                  draggable={false}
                  className="block size-full select-none"
                />
              </picture>
            ) : null,
          )}
        </div>
      </div>
      <i aria-hidden />
    </div>
  );
}

/** A computer screen in a browser window. Screens that come after each other fade over. */
export function Window({ name, title }: { name: DeskKey; title: string }) {
  const [shown, setShown] = React.useState<readonly DeskKey[]>([name]);
  React.useEffect(() => {
    setShown((s) => (s[s.length - 1] === name ? s : [s[s.length - 1]!, name]));
  }, [name]);
  return (
    <div className="sc-window">
      <p aria-hidden>
        <i />
        <i />
        <i />
        <span>{title}</span>
      </p>
      <div>
        {shown.map((n, i) => (
          <div key={n} aria-hidden={i < shown.length - 1 || undefined}>
            <DeskShot name={n} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** One computer screen without the computer around it. */
export function DeskShot({ name }: { name: DeskKey }) {
  const t = useT();
  return (
    <picture>
      <source srcSet={`/site/desk/${name}.avif?v=1`} type="image/avif" />
      <img
        src={`/site/desk/${name}.webp?v=1`}
        width={1440}
        height={900}
        alt={t(DESK[name])}
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}

/** A photo of real people, 3 to 2. Decorative: the words beside it say what it is about. */
export function Photo({ name, className }: { name: PhotoKey; className?: string }) {
  return (
    <picture className={cn('sc-photo', className)}>
      <source srcSet={`/site/photos/${name}.avif?v=1`} type="image/avif" />
      <img
        src={`/site/photos/${name}.webp?v=1`}
        width={1080}
        height={720}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}

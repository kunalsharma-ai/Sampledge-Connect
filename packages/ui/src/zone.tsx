'use client';
import * as React from 'react';
import type { ResolvedZone } from '@sampledge/design-tokens';
import { cn } from './cn.js';
import { ThemeScope } from './theme.js';

/**
 * Theme zones (docs/trinity-themes.md): the side menu, the lists and the main area can each have
 * a look of their own. A zone re-declares every colour token on its element, so everything inside
 * follows it through the ordinary tokens, and nothing leaks out. Without a look a zone draws
 * nothing and the app's own theme shows.
 */
export type ZoneName = 'nav' | 'list' | 'main';
export type ZoneLooks = Record<ZoneName, ResolvedZone | null>;

const NONE: ZoneLooks = { nav: null, list: null, main: null };
const LooksContext = React.createContext<ZoneLooks>(NONE);
const ActiveContext = React.createContext<{ zone: ZoneName; look: ResolvedZone } | null>(null);

/** The looks in use on the open screen. */
export function ZoneLooksProvider({
  looks,
  children,
}: {
  looks: ZoneLooks;
  children: React.ReactNode;
}) {
  return <LooksContext.Provider value={looks}>{children}</LooksContext.Provider>;
}

/** The zone this component is drawn in, when that zone has a look of its own. */
export const useActiveZone = () => React.useContext(ActiveContext);

const styles = new WeakMap<ResolvedZone, React.CSSProperties>();
/** A look's custom properties as a React style (the same object each time). */
export function zoneCss(look: ResolvedZone): React.CSSProperties {
  let s = styles.get(look);
  if (!s) {
    const { 'color-scheme': colorScheme, ...vars } = look.vars;
    styles.set(look, (s = { ...vars, colorScheme } as React.CSSProperties));
  }
  return s;
}

/** Attributes for an element that already is a panel (a nav, an aside, a main). */
export function zoneProps(zone: ZoneName, look: ResolvedZone | null) {
  if (!look) return {};
  return {
    'data-zone': zone,
    'data-zone-style': look.background.style,
    'data-zone-icons': look.vars['--sc-zone-icon'] === 'initial' ? undefined : '',
    style: zoneCss(look),
  };
}

export const useZoneProps = (zone: ZoneName) =>
  zoneProps(zone, React.useContext(LooksContext)[zone]);

/** Gives everything inside a zone's theme (`useTheme`), without an element of its own. */
export function ZoneScope({ zone, children }: { zone: ZoneName; children: React.ReactNode }) {
  const look = React.useContext(LooksContext)[zone];
  const active = React.useMemo(() => (look ? { zone, look } : null), [zone, look]);
  return (
    <ActiveContext.Provider value={active}>
      <ThemeScope theme={look?.theme ?? null}>{children}</ThemeScope>
    </ActiveContext.Provider>
  );
}

/** The moving layer of an animated background: the first thing inside the panel's element. */
export function ZoneMotion({ zone }: { zone: ZoneName }) {
  const look = React.useContext(LooksContext)[zone];
  return look?.background.motion ? <span aria-hidden className="sc-zone-motion" /> : null;
}

type ZonePanelProps = React.HTMLAttributes<HTMLElement> & {
  zone: ZoneName;
  as?: 'div' | 'aside' | 'nav' | 'main' | 'section';
};
/** A panel in a zone: `<ZonePanel as="aside" zone="list" className="...">`. */
export function ZonePanel({
  zone,
  as = 'div',
  style,
  children,
  ...props
}: ZonePanelProps): React.ReactElement {
  const own = useZoneProps(zone);
  return React.createElement(
    as,
    { ...props, ...own, style: { ...style, ...own.style } },
    <ZoneScope zone={zone}>
      <ZoneMotion zone={zone} />
      {children}
    </ZoneScope>,
  );
}

/**
 * For pop-ups drawn outside their panel (portals): the colours of the zone they were opened from,
 * so a menu or tooltip matches its panel and stays readable. Spread it on the floating element.
 */
export function useZoneSurface(): { 'data-zone-surface'?: ZoneName; style?: React.CSSProperties } {
  const active = useActiveZone();
  return React.useMemo(
    () => (active ? { 'data-zone-surface': active.zone, style: zoneCss(active.look) } : {}),
    [active],
  );
}

/** A `div` with the opener's zone colours, for portals that have no element to put them on. */
export function ZoneSurface({ className, style, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const own = useZoneSurface();
  return <div {...props} {...own} className={cn(className)} style={{ ...own.style, ...style }} />;
}

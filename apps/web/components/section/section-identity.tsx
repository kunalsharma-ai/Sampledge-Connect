'use client';
import { prefersReducedMotion } from '@/lib/motion-pref';
import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  EmptyIconContext,
  useTheme,
  cn,
  ZoneMotion,
  ZoneScope,
  useActiveZone,
  useZoneProps,
} from '@sampledge/ui';
import {
  SECTION_IDENTITIES,
  sectionCssVars,
  sectionKeyFor,
  type SectionKey,
  type SectionSpace,
} from '@sampledge/design-tokens';
import { entryForTile } from '@/lib/iconverse';
import { CustomIcon } from '../iconverse/icon-view';
import { SectionAmbient } from './section-ambient';

/**
 * Section looks on the web (docs/section-looks.md). Each section sets `--sec-*` colour
 * variables (and re-points the theme accent at its own colour unless the person turned
 * section colours off in Appearance), so its tabs, buttons, chips and the ambient scene
 * behind the header all share one identity, while surfaces, text and chat bubbles keep
 * following the person's theme.
 */

const SpaceContext = React.createContext<SectionSpace>('work');

export function SectionSpaceProvider({
  space,
  children,
}: {
  space: SectionSpace;
  children: React.ReactNode;
}) {
  return <SpaceContext.Provider value={space}>{children}</SpaceContext.Provider>;
}

export function useSectionSpace(): SectionSpace {
  return React.useContext(SpaceContext);
}

/** Whether the person wants section colours (Appearance → Section colours). */
export function useSectionColorsOn(): boolean {
  const { appearance } = useTheme();
  return appearance.sectionColors !== false;
}

/**
 * Style object with the section's CSS variables for the current theme. `accent: false` sets
 * only the `--sec-*` variables (for small pieces such as a nav item).
 */
export function useSectionStyle(
  id: string,
  opts: { accent?: boolean; space?: SectionSpace } = {},
): React.CSSProperties {
  const { theme } = useTheme();
  const ctxSpace = useSectionSpace();
  const on = useSectionColorsOn();
  const zone = useActiveZone()?.look ?? null;
  const space = opts.space ?? ctxSpace;
  const key = sectionKeyFor(id);
  return React.useMemo(() => {
    const vars = sectionCssVars(
      key,
      space,
      {
        dark: theme.mode === 'dark',
        surface: theme.colors.surface,
        // Panels with a theme (docs/trinity-themes.md) can have a background harder to read on.
        surfaceRaised: zone?.hardest ?? theme.colors.surfaceRaised,
      },
      // A themed panel keeps its own accent.
      { overrideAccent: on && opts.accent !== false && !zone },
    ) as React.CSSProperties;
    // An icon colour picked for the panel goes for the 3D tiles too.
    if (zone && '--sec-from' in zone.vars)
      for (const k of ['--sec-from', '--sec-via', '--sec-to'])
        (vars as Record<string, string>)[k] = zone.vars[k]!;
    return vars;
  }, [key, space, theme, on, opts.accent, zone]);
}

/** Same as useSectionStyle but for many ids at once (the side bar). */
export function useSectionStyles(ids: string[], space?: SectionSpace) {
  const { theme } = useTheme();
  const ctxSpace = useSectionSpace();
  const sp = space ?? ctxSpace;
  const joined = ids.join('|');
  return React.useMemo(() => {
    const out: Record<string, React.CSSProperties> = {};
    for (const id of joined.split('|')) {
      out[id] = sectionCssVars(
        sectionKeyFor(id),
        sp,
        {
          dark: theme.mode === 'dark',
          surface: theme.colors.surface,
          surfaceRaised: theme.colors.surfaceRaised,
        },
        { overrideAccent: false },
      ) as React.CSSProperties;
    }
    return out;
  }, [joined, sp, theme]);
}

/**
 * The frame around a section: sets its colours, draws its ambient scene behind the
 * (glass) header area, and plays a short enter animation when the section changes, without
 * remounting the screen or moving the layout (opacity and transform only).
 */
export function SectionFrame(props: React.ComponentProps<typeof SectionFrameBody>) {
  return (
    <ZoneScope zone="main">
      <SectionFrameBody {...props} />
    </ZoneScope>
  );
}

function SectionFrameBody({
  section,
  icon,
  className,
  children,
  ambient = true,
}: {
  section: string;
  /** Drawn in the scene of the section's empty screens. */
  icon?: LucideIcon;
  className?: string;
  children: React.ReactNode;
  ambient?: boolean;
}) {
  const style = useSectionStyle(section);
  const zone = useZoneProps('main');
  const key = sectionKeyFor(section);
  const def = SECTION_IDENTITIES[key];
  return (
    <div
      data-section={key}
      data-section-motion={def.motion}
      {...zone}
      style={{ ...style, ...zone.style }}
      className={cn('relative isolate has-[[data-play-full]]:z-[48]', className)}
    >
      <ZoneMotion zone="main" />
      {ambient ? <SectionAmbient section={key} /> : null}
      <EmptyIconContext.Provider value={icon ?? null}>{children}</EmptyIconContext.Provider>
    </div>
  );
}

/** Where the last press was, so a section can open from the icon that was pressed. */
let pressed = { x: 0, y: 0, at: 0 };
if (typeof window !== 'undefined')
  window.addEventListener(
    'pointerdown',
    (e) => (pressed = { x: e.clientX, y: e.clientY, at: e.timeStamp }),
    { capture: true, passive: true },
  );

/**
 * The section's colour spreads once from the pressed icon over the section and fades. One
 * element that removes itself; under the content, so nothing is hard to read while it runs.
 */
function spread(el: HTMLElement) {
  const frame = el.closest<HTMLElement>('[data-section]');
  if (!frame || performance.now() - pressed.at > 1200) return;
  if (document.documentElement.dataset.effects === 'off') return;
  const box = frame.getBoundingClientRect();
  const wash = document.createElement('span');
  wash.className = 'sc-spread';
  wash.setAttribute('aria-hidden', 'true');
  const r = Math.hypot(box.width, box.height);
  wash.style.cssText = `left:${pressed.x - box.left - r}px;top:${pressed.y - box.top - r}px;width:${2 * r}px;height:${2 * r}px`;
  const hold = document.createElement('span');
  hold.className = 'sc-spread-hold';
  hold.append(wash);
  frame.append(hold);
  wash.animate(
    [
      { transform: 'scale(0.03)', opacity: 1 },
      { transform: 'scale(0.75)', opacity: 0.8, offset: 0.6 },
      { transform: 'scale(1)', opacity: 0 },
    ],
    { duration: 620, easing: 'cubic-bezier(0.3, 0.6, 0.3, 1)' },
  ).onfinish = () => hold.remove();
}

/** Plays the section's enter animation on `ref` when `section` changes (no remount). */
export function useSectionEnter(ref: React.RefObject<HTMLElement | null>, section: string) {
  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return;
    if (prefersReducedMotion()) return;
    spread(el);
    el.animate(
      [
        { opacity: 0, transform: 'translateY(8px) scale(0.995)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 280, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    );
  }, [ref, section]);
}

export { prefersReducedMotion };

/**
 * A glossy 3D icon tile in a section's colours: three-stop gradient body, top gloss, bevel
 * and inner shade, a coloured drop shadow and a white glyph. Pure CSS, so it is crisp at any
 * size and screen density and follows light/dark. Leans toward the pointer on hover.
 * An icon somebody customized in Iconverse Studio is drawn instead (docs/iconverse.md).
 */
export function SectionIcon({
  section,
  icon: Icon,
  size = 32,
  className,
  space,
  muted = false,
  interactive = false,
  alert = false,
  notify = false,
}: {
  section: string;
  icon: LucideIcon;
  size?: number;
  className?: string;
  space?: SectionSpace;
  /** Calmer tile for inactive menu items. */
  muted?: boolean;
  /** Tilt on hover of the closest `.group`. */
  interactive?: boolean;
  /** Draws the tile in the alert colours (missed calls). */
  alert?: boolean;
  /** Something new is waiting: a customized icon shows its notification colours. */
  notify?: boolean;
}) {
  const ctxSpace = useSectionSpace();
  const style = useSectionStyle(section, { accent: false, space });
  return (
    <CustomIcon
      entry={entryForTile(section, Icon)}
      section={section}
      space={space ?? ctxSpace}
      size={size}
      notify={notify || alert}
      className={className}
    >
      <span
        aria-hidden
        data-muted={muted ? '' : undefined}
        data-alert={alert ? '' : undefined}
        className={cn('sc-icon3d', interactive && 'sc-icon3d-interactive', className)}
        style={{ ...style, width: size, height: size, ['--icon3d-size' as string]: `${size}px` }}
      >
        <Icon className="sc-icon3d-glyph" strokeWidth={2.2} />
      </span>
    </CustomIcon>
  );
}

/** Section title in the section's gradient (headers). Falls back to plain text colour. */
export function SectionTitle({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <span className={cn('sc-section-title', className)}>{children}</span>;
}

export type { SectionKey };

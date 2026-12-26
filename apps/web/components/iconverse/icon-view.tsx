'use client';
import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ICON_STATES,
  type IconEntry,
  type IconLook,
  type ResolvedIcon,
} from '@sampledge/contracts';
import {
  drawIcon,
  gradientLine,
  iconPalette,
  sectionColors,
  sectionKeyFor,
  type DrawNode,
  type DrawPart,
  type IconBase,
  type IconPalette,
  type Paint,
  type SectionSpace,
  type Theme,
} from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';
import { entryForTile, useDrawnIcon, useIconTheme } from '@/lib/iconverse';

/**
 * The one renderer of customized icons on the web (docs/iconverse.md). Colours are CSS variables,
 * so hover, press, selected, disabled and unread colours switch in CSS (app/iconverse.css)
 * without drawing anything again, and icons that match the theme follow it by themselves.
 */

/** The colours an icon has where it stands, when none are chosen: its section's. */
export function sectionBase(section: string, space: SectionSpace, theme: Theme): IconBase {
  const dark = theme.mode === 'dark';
  const c = sectionColors(sectionKeyFor(section), space, {
    dark,
    surface: theme.colors.surface,
    surfaceRaised: theme.colors.surfaceRaised,
  });
  return {
    main: c.ink,
    second: c.to,
    third: c.from,
    ink: c.ink,
    fg: c.inkFg,
    surface: theme.colors.surface,
    text: theme.colors.text,
    dark,
  };
}
export function themeBase(theme: Theme): IconBase {
  return {
    main: theme.colors.accent,
    second: theme.colors.accent2,
    third: theme.colors.accent2,
    ink: theme.colors.accent,
    fg: theme.colors.accentFg,
    surface: theme.colors.surface,
    text: theme.colors.text,
    dark: theme.mode === 'dark',
  };
}

const share = (x: string, y: string, n: number) => `color-mix(in srgb, ${x} ${100 - n}%, ${y})`;
const ACCENT = 'var(--sc-color-accent)';
const ACCENT_2 = 'var(--sc-color-accent-2)';
const ON_ACCENT = 'var(--sc-color-accent-fg)';
/** A zone of the app may give its icons a colour of their own (Trinity Theme Studio). */
const ZONE = `var(--sc-zone-icon, ${ACCENT})`;

/** Theme colours as live variables: these icons follow the theme without being drawn again. */
function matchedPalette(container: string): IconPalette {
  if (['none', 'transparent', 'glass'].includes(container))
    return {
      p: ZONE,
      s: ACCENT_2,
      a: share(ZONE, 'var(--sc-color-text)', 30),
      o: ON_ACCENT,
      c: container === 'glass' ? ZONE : null,
      b: container === 'glass' ? ACCENT_2 : null,
      bd: share(ZONE, '#FFFFFF', 45),
      g: ZONE,
    };
  if (container === 'neon')
    return {
      p: share(ACCENT, '#FFFFFF', 45),
      s: share(ACCENT_2, '#FFFFFF', 40),
      a: share(ACCENT_2, '#FFFFFF', 60),
      o: '#05070F',
      c: share(ACCENT, '#05070F', 88),
      b: share(ACCENT, '#05070F', 74),
      bd: share(ACCENT, '#FFFFFF', 45),
      g: ACCENT,
    };
  if (container === 'metallic')
    return {
      p: share(ACCENT, '#0B1220', 55),
      s: share(ACCENT, '#0B1220', 20),
      a: share(ACCENT_2, '#0B1220', 40),
      o: '#FFFFFF',
      c: share(ACCENT, '#DDE2EA', 82),
      b: share(ACCENT, '#8C95A4', 72),
      bd: share(ACCENT, '#FFFFFF', 45),
      g: ACCENT,
    };
  return {
    p: ON_ACCENT,
    s: share(ON_ACCENT, ACCENT, 30),
    a: share(ON_ACCENT, ACCENT, 15),
    o: ACCENT,
    c: ACCENT,
    b: share(ACCENT, '#000000', 22),
    bd: share(ACCENT, '#FFFFFF', 45),
    g: ACCENT,
  };
}
/** One colour, whatever the text around it is (a small icon on a coloured button). */
const CURRENT: IconPalette = {
  p: 'currentColor',
  s: share('currentColor', 'transparent', 35),
  a: share('currentColor', 'transparent', 15),
  o: 'var(--iv-behind, #334155)',
  c: null,
  b: null,
  bd: 'currentColor',
  g: 'currentColor',
};

const KEYS = ['p', 's', 'a', 'o', 'c', 'b', 'bd', 'g'] as const;
const put = (vars: Record<string, string>, state: string, pal: IconPalette) => {
  for (const k of KEYS) vars[`--iv-${state}-${k}`] = pal[k] ?? 'transparent';
};

const tone = (t: string) => {
  const m = /^([psaowk])(?:\+([wk])(\d+))?$/.exec(t);
  if (!m) return 'var(--iv-p)';
  const one = (k: string) => (k === 'w' ? '#FFFFFF' : k === 'k' ? '#000000' : `var(--iv-${k})`);
  return m[2] ? share(one(m[1]!), one(m[2]), Number(m[3])) : one(m[1]!);
};

/** React wants camelCase for the few SVG attributes that have a dash. */
const Artwork = React.memo(function Artwork({
  parts,
  style,
  stroke,
  angle,
  draw,
}: {
  parts: readonly DrawPart[];
  style: string;
  stroke: number;
  angle: number;
  /** The outline is drawn as if by hand. */
  draw: boolean;
}) {
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const d = React.useMemo(() => drawIcon(parts, style, stroke), [parts, style, stroke]);
  const paint = (x: Paint) =>
    typeof x === 'object' ? `url(#${uid}g${x.grad})` : x === 'none' ? 'none' : tone(x);
  const one = (n: DrawNode, i: number, cut = false) => {
    const { transform: inner, ...attrs } = n.attrs;
    const Tag = n.tag as 'path';
    const lines = draw && n.outline && !cut;
    const el = (
      <Tag
        key={i}
        {...attrs}
        {...(lines ? { pathLength: 1 } : {})}
        className={cn(n.motion && `iv-part iv-${n.motion}`, lines && 'iv-line') || undefined}
        strokeLinecap={n.square ? 'butt' : 'round'}
        strokeLinejoin={n.square ? 'miter' : 'round'}
        strokeWidth={+n.width.toFixed(2)}
        opacity={n.opacity < 1 ? n.opacity : undefined}
        strokeDasharray={lines ? undefined : n.dash}
        style={{ fill: cut ? 'none' : paint(n.fill), stroke: cut ? '#000' : paint(n.stroke) }}
      />
    );
    // CSS motion replaces the transform attribute, so a layer's own one sits around it.
    const transform = [n.transform, inner].filter(Boolean).join(' ');
    return transform ? (
      <g key={i} transform={transform}>
        {el}
      </g>
    ) : (
      el
    );
  };
  const body = d.nodes.map((n, i) => one(n, i));
  return (
    <svg viewBox="0 0 24 24" className="iv-svg" aria-hidden focusable="false">
      {d.gradients.length || d.cut.length ? (
        <defs>
          {d.gradients.map((g, i) => (
            <linearGradient
              key={i}
              id={`${uid}g${i}`}
              gradientUnits="userSpaceOnUse"
              {...gradientLine(g.angle + angle)}
            >
              {g.stops.map(([at, t, a], j) => (
                <stop key={j} offset={at} style={{ stopColor: tone(t) }} stopOpacity={a} />
              ))}
            </linearGradient>
          ))}
          {d.cut.length ? (
            <mask id={`${uid}m`} maskUnits="userSpaceOnUse" x="-4" y="-4" width="32" height="32">
              <rect x="-4" y="-4" width="32" height="32" fill="#fff" />
              {d.cut.map((n, i) => one(n, i, true))}
            </mask>
          ) : null}
        </defs>
      ) : null}
      {d.cut.length ? <g mask={`url(#${uid}m)`}>{body}</g> : body}
    </svg>
  );
});

// Only icons somebody can see move: one observer for all of them.
let watcher: IntersectionObserver | null = null;
function watch(el: Element) {
  if (typeof IntersectionObserver === 'undefined') {
    el.setAttribute('data-live', '');
    return () => undefined;
  }
  watcher ??= new IntersectionObserver((list) => {
    for (const e of list) e.target.toggleAttribute('data-live', e.isIntersecting);
  });
  watcher.observe(el);
  return () => watcher?.unobserve(el);
}

/** The state the studio shows on purpose; elsewhere the pointer and the page decide. */
export type ShownState = (typeof ICON_STATES)[number] | null;

const CIRCLES = new Set(['circle', 'gradient-circle']);
export const defaultRadius = (container: string) =>
  CIRCLES.has(container) ? 50 : container === 'square' ? 10 : 28;

export function IconView({
  look,
  parts,
  base,
  size,
  inline = false,
  current = false,
  notify = false,
  state = null,
  className,
}: {
  look: IconLook & { matched?: boolean };
  parts: readonly DrawPart[];
  base: IconBase;
  size: number;
  /** A small icon in a row of text: no container, its colour taken from it instead. */
  inline?: boolean;
  /** Drawn in the colour of the text around it. */
  current?: boolean;
  /** Something new is waiting (its notification colours). */
  notify?: boolean;
  state?: ShownState;
  className?: string;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const container = inline ? 'none' : (look.container ?? 'none');
  const animation = look.animation ?? 'none';
  const moving = animation !== 'none';
  React.useEffect(() => (moving && ref.current ? watch(ref.current) : undefined), [moving]);

  const { vars, has } = React.useMemo(() => {
    const out: Record<string, string> = {};
    const states: string[] = [];
    if (current) put(out, 'normal', CURRENT);
    else if (look.matched) put(out, 'normal', matchedPalette(container));
    else {
      const flat = (c: IconLook['colors']) =>
        inline && look.container && look.container !== 'none' && look.container !== 'transparent'
          ? { primary: c?.container ?? null, secondary: c?.background ?? null }
          : c;
      put(out, 'normal', iconPalette(container, flat(look.colors), base));
      for (const s of ICON_STATES) {
        const own = look.states?.[s];
        if (!own || !Object.values(own).some(Boolean)) continue;
        states.push(s);
        const set = Object.fromEntries(Object.entries(own).filter(([, v]) => v));
        put(out, s, iconPalette(container, flat({ ...look.colors, ...set }), base));
      }
    }
    return { vars: out, has: states };
  }, [current, look, container, inline, base]);

  const boxed = container !== 'none' && container !== 'transparent';
  const scale = Math.min((boxed ? 0.6 : inline ? 1 : 0.86) * (look.size ?? 1), boxed ? 0.84 : 1.1);
  const ownMotion = parts.some((p) => typeof p[2] === 'string');
  const anim = animation === 'signature' && !ownMotion ? 'float' : animation;
  return (
    <span
      ref={ref}
      aria-hidden
      data-box={container}
      data-anim={moving ? anim : undefined}
      data-trigger={moving ? (look.trigger ?? 'always') : undefined}
      data-has={has.length ? has.join(' ') : undefined}
      data-state={state ?? undefined}
      data-notify={notify || state === 'notification' ? '' : undefined}
      className={cn('iv', className)}
      style={
        {
          ...vars,
          width: size,
          height: size,
          opacity: look.opacity ?? undefined,
          '--iv-size': `${size}px`,
          '--iv-art': `${(size * scale).toFixed(1)}px`,
          '--iv-radius': `${CIRCLES.has(container) ? 50 : (look.radius ?? defaultRadius(container))}%`,
          '--iv-angle': `${135 + (look.angle ?? 0)}deg`,
          '--iv-shadow': look.shadow ?? (boxed ? 0.35 : 0),
          '--iv-speed': look.speed ?? 1,
          '--iv-force': look.intensity ?? 1,
        } as React.CSSProperties
      }
    >
      {boxed ? <span className="iv-box" /> : null}
      {anim === 'glow' || anim === 'particles' ? <span className="iv-halo" /> : null}
      <span className="iv-move">
        <Artwork
          parts={parts}
          style={look.style ?? 'outline'}
          stroke={look.stroke ?? 2}
          angle={look.angle ?? 0}
          draw={anim === 'draw'}
        />
      </span>
    </span>
  );
}

/** A section's customized icon, or the drawing it always had when nobody changed it. */
export function CustomIcon({
  entry,
  section,
  space,
  size,
  notify,
  state,
  className,
  children,
}: {
  entry: IconEntry | null;
  section: string;
  space: SectionSpace;
  size: number;
  notify?: boolean;
  state?: ShownState;
  className?: string;
  children: React.ReactNode;
}) {
  const drawn = useDrawnIcon(entry);
  const theme = useIconTheme();
  const base = React.useMemo(() => sectionBase(section, space, theme), [section, space, theme]);
  if (!drawn) return <>{children}</>;
  return (
    <IconView
      look={drawn.look}
      parts={drawn.parts}
      base={base}
      size={size}
      notify={notify}
      state={state}
      className={className}
    />
  );
}

/**
 * A section's icon in a row of text (tabs, settings, the Work and Connect switch): the
 * customized one when there is one, else the plain drawing it always was.
 */
export function MenuGlyph({
  entry,
  section,
  icon: Icon,
  size = 16,
  current = false,
  className,
}: {
  entry?: IconEntry | null;
  section: string;
  icon: LucideIcon;
  size?: number;
  current?: boolean;
  className?: string;
}) {
  const drawn = useDrawnIcon(entry ?? entryForTile(section, Icon));
  const theme = useIconTheme();
  const base = React.useMemo(() => sectionBase(section, 'work', theme), [section, theme]);
  // `iv-keep`: changing the small symbol with the same drawing doesn't change this one.
  if (!drawn) return <Icon className={cn('iv-keep', className)} aria-hidden />;
  return (
    <IconView
      look={drawn.look as ResolvedIcon}
      parts={drawn.parts}
      base={base}
      size={size}
      inline
      current={current}
      className="shrink-0"
    />
  );
}

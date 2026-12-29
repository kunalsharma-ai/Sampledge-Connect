'use client';
import * as React from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  DEFAULT_LEARN_POLICY,
  LEARN_PALETTES,
  learnCategories,
  type LearnBackdrop,
  type LearnCategory,
  type LearnMotion,
  type LearnPaletteId,
  type LearnPolicy,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { prefersReducedMotion } from '@/lib/motion-pref';
import { Confetti } from '../celebrations/effects';
import './kit.css';

/**
 * The Learning Hub's one set of building blocks (docs/learning-hub.md → Design): colours per
 * category, headers, entrances, cards, shelves, tabs, counters and celebrations. Pages use these
 * and add no animation of their own, so the console and "reduce motion" reach everything.
 */

interface Kit {
  policy: LearnPolicy;
  motion: LearnMotion;
  categories: LearnCategory[];
}
const KitContext = React.createContext<Kit>({
  policy: DEFAULT_LEARN_POLICY,
  motion: 'full',
  categories: learnCategories(DEFAULT_LEARN_POLICY),
});
export const useKit = () => React.useContext(KitContext);
/** A category as the console set it; built-in ids always exist. */
export const useCategory = (id: string) => {
  const { categories } = useKit();
  return categories.find((c) => c.id === id) ?? categories[0]!;
};

export function paletteVars(id: LearnPaletteId): React.CSSProperties {
  const p = LEARN_PALETTES[id];
  return {
    '--lh-deep': p.deep,
    '--lh-mid': p.mid,
    '--lh-bright': p.bright,
    '--lh-spark': p.spark,
    '--lh-ink': p.ink,
    '--lh-ink-dark': p.inkDark,
  } as React.CSSProperties;
}

/** Around the whole hub: the console's rules, and one listener for every card's light and tilt. */
export function KitRoot({ policy, children }: { policy: LearnPolicy; children: React.ReactNode }) {
  const [still, setStill] = React.useState(false);
  React.useEffect(() => {
    const read = () => setStill(prefersReducedMotion());
    read();
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    mq.addEventListener('change', read);
    const seen = new MutationObserver(read);
    seen.observe(document.documentElement, { attributeFilter: ['data-motion'] });
    return () => {
      mq.removeEventListener('change', read);
      seen.disconnect();
    };
  }, []);
  const motion = still ? 'off' : policy.motion;
  const kit = React.useMemo(
    () => ({ policy, motion, categories: learnCategories(policy) }),
    [policy, motion],
  );
  return (
    <KitContext.Provider value={kit}>
      <div
        className="lh flex min-h-0 flex-1 flex-col"
        style={paletteVars('ocean')}
        data-lh-motion={motion}
        data-lh-ambient={policy.effects.ambient ? 'on' : 'off'}
        data-lh-tilt={policy.effects.tilt && motion === 'full' ? 'on' : 'off'}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse' || motion === 'off') return;
          const card = (e.target as Element).closest<HTMLElement>('.lh-press, .cv-tilt');
          if (!card) return;
          const r = card.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width;
          const y = (e.clientY - r.top) / r.height;
          card.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
          card.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
          card.style.setProperty('--px', (0.5 - x).toFixed(2));
          card.style.setProperty('--py', (0.5 - y).toFixed(2));
          card.style.setProperty('--ry', `${((x - 0.5) * 9).toFixed(1)}deg`);
          card.style.setProperty('--rx', `${((0.5 - y) * 9).toFixed(1)}deg`);
        }}
      >
        {children}
      </div>
    </KitContext.Provider>
  );
}

/** Everything inside takes the colours of one category. */
export function Tint({
  palette,
  className,
  children,
  ...rest
}: { palette: LearnPaletteId } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cn('lh', className)}
      style={{ ...paletteVars(palette), ...rest.style }}
    >
      {children}
    </div>
  );
}

// ─── entrances ──────────────────────────────────────────────────────────────

let watcher: IntersectionObserver | null = null;
const waiting = new WeakMap<Element, () => void>();
function whenSeen(el: Element, then: () => void) {
  watcher ??= new IntersectionObserver(
    (list) => {
      for (const e of list)
        if (e.isIntersecting) {
          waiting.get(e.target)?.();
          waiting.delete(e.target);
          watcher!.unobserve(e.target);
        }
    },
    { rootMargin: '0px 0px -6% 0px' },
  );
  waiting.set(el, then);
  watcher.observe(el);
  return () => {
    waiting.delete(el);
    watcher?.unobserve(el);
  };
}

/** Comes in once, when it is scrolled into view. `i` staggers neighbours. */
export function Reveal({
  as: Tag = 'div',
  i = 0,
  from = 'up',
  className,
  children,
  ...rest
}: {
  as?: 'div' | 'li' | 'section';
  i?: number;
  from?: 'up' | 'left' | 'right' | 'zoom' | 'flip';
} & React.HTMLAttributes<HTMLElement>) {
  const { motion, policy } = useKit();
  const on = motion !== 'off' && policy.effects.reveal;
  const [seen, setSeen] = React.useState(false);
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (on && ref.current) return whenSeen(ref.current, () => setSeen(true));
  }, [on]);
  return React.createElement(
    Tag,
    {
      ...rest,
      ref,
      'data-seen': !on || seen ? 'yes' : 'no',
      'data-from': from,
      className: cn('lh-reveal', className),
      style: { ...rest.style, '--i': Math.min(i, 10) } as React.CSSProperties,
    },
    children,
  );
}

/** A heading that comes in word by word. */
export const Words = ({ text }: { text: string }) =>
  text.split(' ').map((w, i) => (
    <React.Fragment key={`${i}${w}`}>
      {i ? ' ' : null}
      <span className="lh-word" style={{ '--i': i } as React.CSSProperties}>
        {w}
      </span>
    </React.Fragment>
  ));

/**
 * Counts up to a number and ends on exactly `show(value)`. Screen readers get only the end, and
 * the end's width is kept from the start, so nothing moves around it.
 */
export function Count({ value, show = String }: { value: number; show?: (n: number) => string }) {
  const { motion, policy } = useKit();
  const on = motion === 'full' && policy.effects.counters;
  const end = show(value);
  const ref = React.useRef<HTMLSpanElement>(null);
  const [now, setNow] = React.useState<string | null>(null);
  const showing = React.useRef(show);
  showing.current = show;
  React.useEffect(() => {
    if (!on || !ref.current) return setNow(null);
    let raf = 0;
    const stop = whenSeen(ref.current, () => {
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / 900);
        if (k >= 1) return setNow(null);
        setNow(showing.current(value * (1 - (1 - k) ** 3)));
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    return () => {
      stop();
      cancelAnimationFrame(raf);
    };
  }, [value, on]);
  return (
    <span ref={ref} className="relative inline-block tabular-nums">
      <span className={now === null ? undefined : 'opacity-0'}>{end}</span>
      {now === null ? null : (
        <span aria-hidden className="absolute inset-y-0 left-0 whitespace-nowrap">
          {now}
        </span>
      )}
    </span>
  );
}

// ─── headers ────────────────────────────────────────────────────────────────

/** Places that look scattered but are the same every time. */
const spot = (i: number, n: number) => ((i * n * 7919 + 13 * n) % 1000) / 10;
export function Backdrop({ kind }: { kind: LearnBackdrop }) {
  const id = React.useId();
  if (kind === 'stars')
    return (
      <svg aria-hidden className="lh-pattern !opacity-60">
        {Array.from({ length: 46 }, (_, i) => (
          <circle
            key={i}
            cx={`${spot(i + 1, 3)}%`}
            cy={`${spot(i + 1, 7)}%`}
            r={i % 7 ? 0.9 : 1.7}
            fill="currentColor"
            className={i % 4 ? undefined : 'lh-star'}
            style={{ animationDelay: `${-(i % 5)}s` }}
          />
        ))}
      </svg>
    );
  if (kind === 'rays' || kind === 'arcs' || kind === 'waves')
    return (
      <svg
        aria-hidden
        className="lh-pattern"
        viewBox="0 0 800 300"
        preserveAspectRatio="xMaxYMid slice"
      >
        <g fill="none" stroke="currentColor" strokeWidth={kind === 'waves' ? 2 : 1.2}>
          {Array.from({ length: kind === 'rays' ? 28 : 11 }, (_, i) =>
            kind === 'rays' ? (
              <path
                key={i}
                d={`M690 150 L${690 + 900 * Math.cos((i * Math.PI) / 14)} ${150 + 900 * Math.sin((i * Math.PI) / 14)}`}
              />
            ) : kind === 'arcs' ? (
              <circle key={i} cx="700" cy="150" r={26 + i * 34} />
            ) : (
              <path key={i} d={`M0 ${20 + i * 28} q100 -34 200 0 t200 0 t200 0 t200 0`} />
            ),
          )}
        </g>
      </svg>
    );
  const size = kind === 'leaves' ? 66 : kind === 'grid' ? 34 : 22;
  return (
    <svg aria-hidden className="lh-pattern">
      <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
        {kind === 'grid' ? (
          <path d="M34 0H0V34" fill="none" stroke="currentColor" />
        ) : kind === 'dots' ? (
          <circle cx="3" cy="3" r="1.7" fill="currentColor" />
        ) : (
          <path
            d="M10 34C10 16 22 8 40 8C40 26 28 36 10 34ZM10 34L32 15M44 60C40 48 46 40 58 38C62 50 56 58 44 60Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          />
        )}
      </pattern>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

function Floats({ signs }: { signs: string }) {
  const { policy, motion } = useKit();
  const list = [...signs];
  if (!list.length || !policy.effects.floats || motion === 'off') return null;
  return (
    <span aria-hidden className="lh-floats max-sm:hidden">
      {Array.from({ length: Math.min(9, list.length * 2) }, (_, i) => (
        <span
          key={i}
          style={{
            left: `${52 + ((i * 53) % 46)}%`,
            top: `${8 + ((i * 37) % 74)}%`,
            fontSize: `${1.4 + ((i * 7) % 5) * 0.55}rem`,
            animationDelay: `${-i * 1.3}s`,
          }}
        >
          {list[i % list.length]}
        </span>
      ))}
    </span>
  );
}

/** The top of a category's page. */
export function Hero({
  category,
  title,
  text,
  icon,
  art,
  children,
  onBack,
}: {
  category: string;
  title?: string;
  text?: string;
  icon?: React.ReactNode;
  /** Beside the words on wide screens, under them on a phone. */
  art?: React.ReactNode;
  children?: React.ReactNode;
  onBack?: () => void;
}) {
  const c = useCategory(category);
  return (
    <header
      className="lh-hero rounded-3xl p-5 md:p-8"
      style={paletteVars(c.palette)}
      data-testid="learn-hero"
    >
      <span aria-hidden className="lh-hero-light" />
      <Backdrop kind={c.backdrop} />
      <Floats signs={c.floats} />
      {onBack ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={onBack}
          className="-ml-2 text-white hover:bg-white/15 hover:text-white"
        >
          <ArrowLeft aria-hidden /> Back
        </Button>
      ) : null}
      <div className="mt-3 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 lg:flex-1">
          <div className="flex items-center gap-4">
            {icon}
            <h1 className="min-w-0 text-display text-white">
              <Words text={title ?? c.label} />
            </h1>
          </div>
          <p className="mt-3 max-w-2xl text-body text-white/90">{text ?? c.text}</p>
          {children ? <div className="mt-5">{children}</div> : null}
        </div>
        {art ? <div className="min-w-0 lg:w-[44%] lg:shrink-0">{art}</div> : null}
      </div>
    </header>
  );
}

/** One page of the hub in its category's colours; comes in as a whole. */
export function LearnPage({
  category,
  children,
  className,
  ...hero
}: Omit<React.ComponentProps<typeof Hero>, 'art' | 'children'> & {
  art?: React.ReactNode;
  tools?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const { tools, ...rest } = hero;
  return (
    <Tint
      palette={useCategory(category).palette}
      className={cn('lh-page mx-auto w-full max-w-7xl space-y-6 p-4 md:p-6', className)}
      data-testid={`learn-page-${category}`}
    >
      <Hero category={category} {...rest}>
        {tools}
      </Hero>
      {children}
    </Tint>
  );
}

// ─── parts ──────────────────────────────────────────────────────────────────

export function Section({
  title,
  text,
  action,
  children,
  className,
  ...rest
}: {
  title: string;
  text?: string;
  action?: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, 'title'>) {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className={className} {...rest}>
      <Reveal className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <span aria-hidden className="lh-line mb-2 block h-1 w-10 rounded-full" />
          <h2 id={id} className="text-h2 text-text">
            {title}
          </h2>
          {text ? <p className="mt-0.5 text-label font-normal text-text-muted">{text}</p> : null}
        </div>
        {action}
      </Reveal>
      {children}
    </section>
  );
}

/** A card that opens something. */
export function Press({
  tilt,
  className,
  ...rest
}: { tilt?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        'lh-card lh-press w-full',
        // A stretched button would put its content in the middle.
        /\bflex\b/.test(className ?? '') || 'flex flex-col',
        tilt && 'lh-tilt',
        className,
      )}
    />
  );
}

/** A row that scrolls sideways, with buttons where there is a pointer. */
export function Shelf({ label, children }: { label: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLUListElement>(null);
  const [ends, setEnds] = React.useState([true, true]);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const next = [el.scrollLeft < 8, el.scrollLeft + el.clientWidth > el.scrollWidth - 8];
      setEnds((e) => (e[0] === next[0] && e[1] === next[1] ? e : next));
    };
    read();
    el.addEventListener('scroll', read, { passive: true });
    const size = new ResizeObserver(read);
    size.observe(el);
    return () => {
      el.removeEventListener('scroll', read);
      size.disconnect();
    };
  }, [children]);
  const go = (d: number) =>
    ref.current?.scrollBy({
      left: d * ref.current.clientWidth * 0.8,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  return (
    <div className="relative">
      <ul ref={ref} aria-label={label} className="lh-shelf">
        {children}
      </ul>
      {([-1, 1] as const).map((d, i) =>
        ends[i] ? null : (
          <button
            key={d}
            type="button"
            aria-label={d < 0 ? `Earlier in ${label}` : `More in ${label}`}
            onClick={() => go(d)}
            className={cn(
              'lh-fill absolute top-1/2 z-10 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full shadow-lg md:flex',
              d < 0 ? 'left-1' : 'right-1',
            )}
          >
            {d < 0 ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
          </button>
        ),
      )}
    </div>
  );
}

/** Tabs that scroll sideways on a phone; arrow keys move between them. */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className,
}: {
  label: string;
  tabs: { id: T; label: string; icon?: React.ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  // The chosen tab may stand outside a phone's screen when the page opens.
  React.useEffect(() => {
    const row = ref.current;
    const on = row?.querySelector<HTMLElement>('[aria-selected=true]');
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.clientWidth) / 2;
  }, []);
  return (
    <div
      ref={ref}
      role="tablist"
      aria-label={label}
      className={cn('lh-shelf relative !mx-0 !gap-1.5 !px-1 !py-1', className)}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const i = (tabs.findIndex((t) => t.id === value) + d + tabs.length) % tabs.length;
        onChange(tabs[i]!.id);
        (ref.current?.children[i] as HTMLElement | undefined)?.focus();
      }}
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1}
          onClick={(e) => {
            onChange(t.id);
            e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center' });
          }}
          className={cn(
            'flex h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-label transition-colors [&_svg]:size-4',
            t.id === value
              ? 'lh-fill shadow-md'
              : 'border border-border bg-surface text-text-muted hover:text-text',
          )}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Ring({
  part,
  size = 72,
  children,
  label,
}: {
  /** 0 to 1 */
  part: number;
  size?: number;
  children?: React.ReactNode;
  label: string;
}) {
  const [now, setNow] = React.useState(0);
  React.useEffect(() => {
    const t = requestAnimationFrame(() => setNow(Math.max(0, Math.min(1, part))));
    return () => cancelAnimationFrame(t);
  }, [part]);
  const round = 2 * Math.PI * 42;
  return (
    <span
      role="img"
      aria-label={label}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--color-border)" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          stroke="var(--lh-accent)"
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={round}
          strokeDashoffset={round * (1 - now)}
          className="lh-ring"
          opacity={part ? 1 : 0}
        />
      </svg>
      <span className="relative text-label text-text">{children}</span>
    </span>
  );
}

/** Same size as what is coming, so nothing jumps when it arrives. */
export const Waiting = ({ className, n = 1 }: { className?: string; n?: number }) => (
  <>
    {Array.from({ length: n }, (_, i) => (
      <div key={i} aria-hidden className={cn('lh-wait', className)} />
    ))}
  </>
);

/** Confetti in the category's colours for a result that deserves it. */
export function Cheer({ palette }: { palette: LearnPaletteId }) {
  const { motion, policy } = useKit();
  const p = LEARN_PALETTES[palette];
  const colors = React.useMemo(() => [p.mid, p.bright, p.spark, '#ffffff'], [p]);
  if (motion !== 'full' || !policy.effects.celebrate) return null;
  return (
    <Confetti
      colors={colors}
      running={false}
      className="pointer-events-none absolute inset-0 z-20 size-full"
    />
  );
}

export const Chip = ({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <span
    className={cn(
      'lh-soft lh-text inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-label [&_svg]:size-3.5',
      className,
    )}
  >
    {children}
  </span>
);

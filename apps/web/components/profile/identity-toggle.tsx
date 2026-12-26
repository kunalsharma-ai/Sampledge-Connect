'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Briefcase, Sparkles } from 'lucide-react';
import {
  DEFAULT_MODE_LOOKS,
  PROFILE_MODE_INFO,
  PROFILE_MODES,
  modeColors,
  type ModeLook,
  type ProfileMode,
} from '@sampledge/contracts';
import { ensureContrast, type Theme } from '@sampledge/design-tokens';
import { cn } from '@sampledge/ui';

/** Each mode's look: CareerSpace navy and gold, SocialSphere pink, violet and amber. */
export const MODE_LOOK: Record<
  ProfileMode,
  { active: string; glow: string; wash: string; bar: string; icon: React.ReactNode }
> = {
  career: {
    active: 'bg-gradient-to-br from-slate-900 via-indigo-900 to-sky-800',
    glow: 'shadow-[0_10px_30px_-8px_rgba(30,58,138,0.65)]',
    wash: 'radial-gradient(60% 60% at 25% 10%, #1e3a8a 0%, transparent 70%), radial-gradient(45% 45% at 85% 0%, #d4a017 0%, transparent 70%)',
    bar: 'from-indigo-900 via-sky-700 to-amber-500',
    icon: <Briefcase />,
  },
  social: {
    active: 'bg-gradient-to-br from-fuchsia-500 via-pink-500 to-amber-400',
    glow: 'shadow-[0_10px_30px_-8px_rgba(236,72,153,0.7)]',
    wash: 'radial-gradient(60% 60% at 25% 10%, #d946ef 0%, transparent 70%), radial-gradient(50% 50% at 85% 0%, #f59e0b 0%, transparent 70%)',
    bar: 'from-fuchsia-500 via-pink-500 to-amber-400',
    icon: <Sparkles />,
  },
};

/**
 * How a side's own look (palette, accent, cards, shape, pattern) is drawn: CSS variables and
 * data attributes on the profile, styled in globals.css (.sc-look). docs/identity.md.
 */
export function lookStyle(look: ModeLook | undefined, mode: ProfileMode, theme?: Theme) {
  const l = look ?? DEFAULT_MODE_LOOKS[mode];
  const { colors, accent: picked, ink } = modeColors(l);
  // Links in the look's accent stay readable on the theme or panel around them.
  const accent = theme
    ? ensureContrast(picked, theme.colors.surface, 4.5, theme.colors.text)
    : picked;
  const [a, b, c] = colors;
  return {
    look: l,
    gradient: `linear-gradient(135deg, ${a}, ${b} 55%, ${c})`,
    bar: `linear-gradient(90deg, ${a}, ${b}, ${c})`,
    wash: `radial-gradient(60% 60% at 25% 10%, ${b} 0%, transparent 70%), radial-gradient(45% 45% at 85% 0%, ${c} 0%, transparent 70%)`,
    ink,
    accent,
    /** Spread on the element that holds the side's content. */
    attrs: {
      'data-look-cards': l.cards,
      'data-look-shape': l.shape,
      'data-look-pattern': l.pattern,
      style: {
        '--sc-color-accent': accent,
        '--sc-color-accent-hover': accent,
        '--sc-color-accent-soft': `color-mix(in srgb, ${accent} 16%, transparent)`,
        '--sc-look-a': a,
        '--sc-look-b': b,
        '--sc-look-c': c,
      } as React.CSSProperties,
    },
  };
}

/**
 * The CareerSpace | SocialSphere switch under the profile header. A sliding pill marks the
 * active world; arrow keys move between the two (it is a tab list), and the content below
 * changes without leaving the page.
 */
export function IdentityToggle({
  mode,
  onChange,
  id,
  compact,
  looks,
}: {
  mode: ProfileMode;
  onChange: (m: ProfileMode) => void;
  /** The owner's look per side (colours the active pill). */
  looks?: Record<ProfileMode, ModeLook>;
  /** Unique per profile on screen (the sliding pill's layout id). */
  id: string;
  compact?: boolean;
}) {
  const reduce = useReducedMotion();
  const refs = React.useRef<Record<ProfileMode, HTMLButtonElement | null>>({
    career: null,
    social: null,
  });
  const onKey = (e: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next: ProfileMode =
      e.key === 'Home'
        ? 'career'
        : e.key === 'End'
          ? 'social'
          : mode === 'career'
            ? 'social'
            : 'career';
    onChange(next);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label="Profile mode"
      onKeyDown={onKey}
      className="relative grid grid-cols-2 gap-1 rounded-[22px] border border-border bg-surface-sunken/80 p-1.5 backdrop-blur"
      data-testid="identity-toggle"
    >
      {PROFILE_MODES.map((m) => {
        const on = mode === m;
        const info = PROFILE_MODE_INFO[m];
        const look = MODE_LOOK[m];
        return (
          <button
            key={m}
            ref={(el) => {
              refs.current[m] = el;
            }}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(m)}
            className={cn(
              'relative flex min-w-0 items-center gap-3 rounded-[18px] px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent sm:px-4',
              compact ? 'py-2' : 'sm:py-3',
              on ? 'text-white' : 'text-text-muted hover:text-text',
            )}
            style={on && looks ? { color: lookStyle(looks[m], m).ink } : undefined}
            data-testid={`identity-${m}`}
          >
            {on ? (
              <motion.span
                layoutId={`identity-pill-${id}`}
                className={cn(
                  'absolute inset-0 rounded-[18px]',
                  looks ? null : look.active,
                  look.glow,
                )}
                style={looks ? { background: lookStyle(looks[m], m).gradient } : undefined}
                transition={
                  reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }
                }
              />
            ) : null}
            <span
              className={cn(
                'relative grid size-9 shrink-0 place-items-center rounded-xl [&>svg]:size-[18px]',
                on ? 'bg-white/15' : 'bg-surface text-text-subtle',
              )}
            >
              {look.icon}
            </span>
            <span className="relative min-w-0">
              <span className="block truncate font-display text-[15px] font-bold tracking-wide sm:text-base">
                {info.name}
              </span>
              {!compact ? (
                <span
                  className={cn(
                    'hidden truncate text-meta sm:block',
                    on ? 'opacity-80' : 'text-text-subtle',
                  )}
                >
                  {info.tagline}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

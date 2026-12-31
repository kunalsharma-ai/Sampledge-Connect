'use client';
/** What the gaming cards of Your Games and Brain Arena have in common. */
import * as React from 'react';
import type { GameOutcomeKind, MyGamingProfile } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { prefersReducedMotion } from '@/lib/motion-pref';
import { PlayerFace } from './player-face';

/** One number on the card. */
export interface CardStat {
  id: string;
  label: string;
  icon: React.ReactNode;
  value: React.ReactNode;
}
/** What a card draws; all of it is what the server has counted. */
export interface CardView {
  me: MyGamingProfile;
  rank: MyGamingProfile['card']['games'];
  /** Place by rating among everybody. */
  place: number | null;
  /** 0-1 of the way to the next rank. */
  progress: number;
  /** "Rating 944", or what is still needed for one. */
  standing: string;
  /** "56 more to Challenger". */
  ahead: string | null;
  stats: CardStat[];
  onOpen?: () => void;
}

/** Rolls to a new value, from the one that was there. */
export function Rolling({ to }: { to: number }) {
  const [v, setV] = React.useState(prefersReducedMotion() ? to : 0);
  const at = React.useRef(v);
  React.useEffect(() => {
    const from = at.current;
    if (prefersReducedMotion() || from === to) {
      at.current = to;
      return setV(to);
    }
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 900);
      at.current = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      setV(at.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <span className="tabular-nums">{v.toLocaleString('en-IN')}</span>;
}

const FORM = {
  win: ['W', 'Won', 'sc-gamer-won text-emerald-950'],
  loss: ['L', 'Lost', 'sc-gamer-lost text-rose-950'],
  draw: ['D', 'Draw', 'sc-gamer-drew text-slate-900'],
  left: ['L', 'Left', 'sc-gamer-lost text-rose-950'],
} as const;

/** The last matches, the newest first; they drop in one after the other. */
export function Form({
  form,
  className,
}: {
  form: readonly GameOutcomeKind[];
  className?: string;
}) {
  return (
    <ol className={cn('gap-1.5', className)} data-testid="gamer-form">
      {form.map((f, i) => (
        <li
          key={i}
          title={FORM[f][1]}
          style={{ ['--i' as string]: i }}
          className={cn(
            'sc-gamer-chip grid size-6 max-@sm:size-[22px] place-items-center rounded-full text-[11px] font-medium @3xl:size-7',
            FORM[f][2],
          )}
        >
          <span aria-hidden>{FORM[f][0]}</span>
          <span className="sr-only">{FORM[f][1]}</span>
        </li>
      ))}
    </ol>
  );
}

/** Your photo, or your player's face. `className` sets the size, `size` how finely it is drawn. */
export function MyFace({
  me,
  size,
  className,
}: {
  me: MyGamingProfile;
  size: number;
  className: string;
}) {
  return me.self.photo ? (
    <span className={cn('inline-block overflow-hidden rounded-full', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={toApiUrl(me.self.photo)}
        alt=""
        className="size-full object-cover"
        draggable={false}
      />
    </span>
  ) : (
    <PlayerFace
      avatar={me.card.avatar}
      name={me.card.name}
      size={size}
      className={cn('shadow-none ring-0', className)}
    />
  );
}

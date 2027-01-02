'use client';
import * as React from 'react';
import { Crown } from 'lucide-react';
import {
  RANKING_INFO,
  type RankedPerson,
  type RankingBoardId,
  type RankingRow,
} from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import { PlayerFace } from '../games/match/player-face';
import { avatarUrl } from '../workspace/helpers';

/** Small shared pieces of the rankings (docs/rankings.md). */

/** Deep enough for white words on every one of them. */
export const BOARD_LOOK: Record<RankingBoardId, string> = {
  overall: 'linear-gradient(120deg, #A83C06, #C4500F 55%, #BE3455)',
  games: 'linear-gradient(120deg, #1D4737, #005435 55%, #06623F)',
  brain: 'linear-gradient(120deg, #025032, #02603D 55%, #166534)',
  streaks: 'linear-gradient(120deg, #7C2D12, #9A3412 55%, #92400E)',
  learning: 'linear-gradient(120deg, #055134, #06623F 55%, #065F46)',
};

const PX = { sm: 32, md: 40, lg: 56 } as const;
/** The photo of somebody you know, the player avatar of everybody else. */
export function Face({
  p,
  size = 'md',
  className,
}: {
  p: RankedPerson;
  size?: keyof typeof PX;
  className?: string;
}) {
  return p.avatar ? (
    <PlayerFace avatar={p.avatar} name={p.name} size={PX[size]} className={className} />
  ) : (
    <Avatar
      name={p.name}
      who={p.id}
      src={avatarUrl(p.avatarUrl)}
      size={size}
      presence={null}
      profile={false}
      className={className}
    />
  );
}

export const nameOfRow = (p: RankedPerson) => (p.me ? 'You' : p.name);

/** "1 point", "12 days". */
export function scoreText(board: RankingBoardId, n: number): string {
  const unit = RANKING_INFO[board].unit;
  return `${n.toLocaleString()} ${n === 1 ? unit.replace(/s$/, '') : unit}`;
}

/** Points can be earned, never cashed; days and right answers need no such label. */
export const hasPoints = (board: RankingBoardId) => RANKING_INFO[board].unit === 'SC';

/** Counts up to its number once. */
export function Counting({ n, className }: { n: number; className?: string }) {
  const [shown, setShown] = React.useState(n);
  const from = React.useRef(0);
  React.useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(n);
    const start = performance.now();
    const a = from.current;
    let id = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 700);
      setShown(Math.round(a + (n - a) * (1 - (1 - k) ** 3)));
      if (k < 1) id = requestAnimationFrame(step);
      else from.current = n;
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [n]);
  return <span className={cn('tabular-nums', className)}>{shown.toLocaleString()}</span>;
}

const STEP = [
  { cup: '🏆', crown: '#FDE047', from: '#FDE68A', to: '#D97706', h: 'h-24 sm:h-32' },
  { cup: '🥈', crown: '#DDECE4', from: '#DDECE4', to: '#8FA99B', h: 'h-16 sm:h-24' },
  { cup: '🥉', crown: '#FDBA74', from: '#FED7AA', to: '#C2703D', h: 'h-12 sm:h-16' },
];

/** The best three on a stage. Works with one or two people as well. */
export function Stage({
  board,
  rows,
  onOpen,
}: {
  board: RankingBoardId;
  rows: RankingRow[];
  onOpen: (p: RankedPerson) => void;
}) {
  const top = rows.slice(0, 3);
  if (!top.length) return null;
  return (
    <div
      className="relative overflow-hidden rounded-3xl px-3 pt-6 text-white shadow-lg sm:px-8"
      style={{ backgroundImage: BOARD_LOOK[board] }}
      data-testid="rank-podium"
    >
      <span
        aria-hidden
        className="sc-spotlight pointer-events-none absolute left-1/2 top-0 h-full w-2/3 -translate-x-1/2"
      />
      <ol className="relative mx-auto grid max-w-2xl grid-cols-3 items-end gap-2 sm:gap-5">
        {[1, 0, 2].map((i) => {
          const p = top[i];
          const s = STEP[i]!;
          if (!p) return <li key={i} aria-hidden />;
          return (
            <li
              key={p.id}
              className="sc-rise min-w-0"
              style={{ animationDelay: `${(2 - i) * 120}ms` }}
            >
              <button
                type="button"
                onClick={() => onOpen(p)}
                className="group flex w-full min-w-0 flex-col items-center rounded-t-2xl text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Crown
                  aria-hidden
                  className={cn('sc-crown', i === 0 ? 'size-9 sm:size-11' : 'size-6 sm:size-7')}
                  style={{ color: s.crown, fill: s.crown, animationDelay: `${i * 0.4}s` }}
                />
                <span aria-hidden className="contents">
                  <Face
                    p={p}
                    size={i === 0 ? 'lg' : 'md'}
                    className="transition-transform group-hover:scale-110"
                  />
                </span>
                <span className="sr-only">{`Place ${p.rank}: `}</span>
                <span className="mt-2 w-full truncate text-label font-bold">{nameOfRow(p)}</span>
                <span className="w-full truncate text-meta text-white/90">
                  {p.tier ? `${p.tier.emoji} ` : ''}Level {p.level}
                  {p.streak > 0 ? ` · 🔥 ${p.streak}` : ''}
                </span>
                <span className="text-label font-black tabular-nums">
                  {scoreText(board, p.score)}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'sc-badge-shine mt-2 flex w-full items-start justify-center rounded-t-2xl pt-2 text-2xl sm:text-4xl',
                    s.h,
                  )}
                  style={{ background: `linear-gradient(180deg, ${s.from}, ${s.to})` }}
                >
                  <span className={i === 0 ? 'sc-trophy' : undefined}>
                    {STEP[Math.min(p.rank, 3) - 1]!.cup}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** One place on a board. */
export function Row({
  board,
  r,
  onOpen,
  note,
  delay = 0,
}: {
  board: RankingBoardId;
  r: RankingRow;
  onOpen: (p: RankedPerson) => void;
  note?: string;
  delay?: number;
}) {
  return (
    <li className="sc-rise" style={{ animationDelay: `${delay}ms` }}>
      <button
        type="button"
        data-testid="rank-row"
        onClick={() => onOpen(r)}
        className={cn(
          'flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-start transition hover:-translate-y-px hover:shadow-md',
          r.me
            ? 'border-accent bg-accent-soft'
            : 'border-border bg-surface hover:border-border-strong',
        )}
      >
        <span className="w-9 shrink-0 text-center text-label font-black tabular-nums text-text-muted">
          {r.rank <= 3 ? <span className="text-xl">{['🥇', '🥈', '🥉'][r.rank - 1]}</span> : r.rank}
        </span>
        <Face p={r} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-label font-bold text-text">{nameOfRow(r)}</span>
            {r.badges.slice(0, 2).map((b) => (
              <span key={b.title} title={b.title} aria-label={b.title} role="img">
                {b.emoji}
              </span>
            ))}
          </span>
          <span className="block truncate text-meta text-text-muted">
            {note ??
              `${r.tier ? `${r.tier.emoji} ${r.tier.title} · ` : ''}Level ${r.level}${r.streak > 0 ? ` · 🔥 ${r.streak} days` : ''}`}
          </span>
        </span>
        <span className="shrink-0 text-label font-black tabular-nums text-text">
          {scoreText(board, r.score)}
        </span>
      </button>
    </li>
  );
}

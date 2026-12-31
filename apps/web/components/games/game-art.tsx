'use client';
import * as React from 'react';
import { useNear } from '@/lib/near';
import { Star } from 'lucide-react';
import {
  CATEGORY_LOOKS,
  DIFFICULTY_COLORS,
  DIFFICULTY_EMOJI,
  DIFFICULTY_LABELS,
  levelName,
  cardLabel,
  gameArt3d,
  prizeArt,
  medalTone,
  type ArtShape,
  type Difficulty,
  type HubGame,
  type Outcome,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { prefersReducedMotion } from '@/lib/motion-pref';
import './games.css';

/** The card picture of a game: its category look plus a small picture of how it plays. */
export function GameArt({ game, className }: { game: HubGame; className?: string }) {
  const look = CATEGORY_LOOKS[game.category];
  // About 250 shapes each: only the pictures around the screen are drawn.
  const [box, near] = useNear<SVGSVGElement>();
  const id = `ga-${game.id}`;
  return (
    <svg
      ref={box}
      viewBox="0 0 160 100"
      preserveAspectRatio="xMidYMid slice"
      className={cn('block size-full', className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={look.from} />
          <stop offset="1" stopColor={look.to} />
        </linearGradient>
      </defs>
      <rect width="160" height="100" fill={`url(#${id})`} />
      {near ? <Picture game={game} /> : null}
    </svg>
  );
}

const Picture = React.memo(function Picture({ game }: { game: HubGame }) {
  const art = React.useMemo(() => gameArt3d(game), [game]);
  return (
    <>
      <g className="sc-game-wall">{art.back.map(drawShape)}</g>
      <g className="sc-game-art">
        <Sides shapes={art.side} depth={art.depth} />
        {art.front.map(drawShape)}
      </g>
    </>
  );
});

/** The shadow and the thickness of a picture: its own shapes, darker and a little lower. */
function Sides({ shapes, depth }: { shapes: ArtShape[]; depth: readonly number[] }) {
  return (
    <>
      <g opacity={0.22} transform={`translate(${depth[0]! * 0.9} ${depth[0]! * 2})`}>
        {shapes.map(drawShape)}
      </g>
      {depth.map((d) => (
        <g key={d} transform={`translate(0 ${d})`}>
          {shapes.map(drawShape)}
        </g>
      ))}
    </>
  );
}

/** The cup, the medal or the two coins of a finished game, on its light. */
export function Prize({ outcome, className }: { outcome: Outcome; className?: string }) {
  const p = prizeArt(outcome);
  return (
    <div
      className={cn('sc-prize relative size-36', className)}
      style={{ ['--prize' as string]: p.glow }}
      data-outcome={outcome}
      data-testid="prize"
      aria-hidden
    >
      <span className="sc-prize-rays" />
      <span className="sc-prize-floor" />
      <svg viewBox="-4 -4 128 134" className="sc-prize-thing relative size-full">
        <Sides shapes={p.side} depth={[6, 4.5, 3, 1.5]} />
        {p.shapes.map(drawShape)}
      </svg>
    </div>
  );
}

/** A badge as a medallion with a rim, a thickness and a shine. */
export function Medal({ id, emoji, size = 44 }: { id: string; emoji: string; size?: number }) {
  const t = medalTone(id);
  return (
    <span
      className="sc-medal"
      style={
        {
          '--rim': t.rim,
          '--face': t.face,
          '--light': t.light,
          width: size,
          height: size,
          fontSize: size * 0.48,
        } as React.CSSProperties
      }
      aria-hidden
    >
      {emoji}
    </span>
  );
}

/** Leans a card towards the mouse. Touch screens and calm movement keep it still. */
export function lean(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== 'mouse' || prefersReducedMotion()) return;
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5;
  const y = (e.clientY - r.top) / r.height - 0.5;
  el.style.setProperty('--lx', x.toFixed(3));
  el.style.setProperty('--ly', y.toFixed(3));
}
export function upright(e: React.PointerEvent<HTMLElement>) {
  e.currentTarget.style.removeProperty('--lx');
  e.currentTarget.style.removeProperty('--ly');
}

function drawShape(s: ArtShape, key: number): React.ReactNode {
  switch (s.k) {
    case 'rect':
      return (
        <rect
          key={key}
          x={s.x}
          y={s.y}
          width={s.w}
          height={s.h}
          rx={s.r}
          fill={s.fill}
          opacity={s.o}
          transform={s.rot ? `rotate(${s.rot} ${s.x + s.w / 2} ${s.y + s.h / 2})` : undefined}
        />
      );
    case 'circle':
      return (
        <circle
          key={key}
          cx={s.x}
          cy={s.y}
          r={s.r}
          fill={s.fill}
          opacity={s.o}
          stroke={s.stroke}
          strokeWidth={s.sw}
        />
      );
    case 'path':
      return (
        <path
          key={key}
          d={s.d}
          fill={s.fill ?? 'none'}
          stroke={s.stroke}
          strokeWidth={s.sw}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={s.o}
        />
      );
    case 'text':
      return (
        <text
          key={key}
          x={s.x}
          y={s.y}
          fontSize={s.size}
          fill={s.fill}
          opacity={s.o}
          fontWeight={s.bold ? 800 : 500}
          textAnchor="middle"
          fontFamily="inherit"
        >
          {s.t}
        </text>
      );
  }
}

/**
 * A game's card on the dashboard. `size` sm for grids, lg for the Featured row. The star adds
 * or removes it from Favourites without opening it.
 */
export function GameCard({
  game: g,
  onOpen,
  favourite,
  onFavourite,
  size = 'sm',
  badge,
  sub,
}: {
  game: HubGame;
  onOpen: (g: HubGame) => void;
  favourite?: boolean;
  onFavourite?: (g: HubGame, on: boolean) => void;
  size?: 'sm' | 'lg';
  /** Small ribbon on the picture (New, Trending, #1…). */
  badge?: string;
  /** Line under the title instead of the blurb. */
  sub?: string;
}) {
  const look = CATEGORY_LOOKS[g.category];
  return (
    <div
      className={cn(
        'sc-game-card group relative flex shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface text-left shadow-sm',
        size === 'lg' ? 'w-72' : 'w-full',
      )}
      style={{ ['--game-glow' as string]: look.accent }}
      onPointerMove={lean}
      onPointerLeave={upright}
      data-testid={`game-tile-${g.id}`}
    >
      <button
        type="button"
        onClick={() => onOpen(g)}
        className="flex flex-1 flex-col text-left outline-none focus-visible:ring-2 focus-visible:ring-accent"
        aria-label={`${g.title}: ${g.blurb}`}
      >
        <div className={cn('relative w-full overflow-hidden', size === 'lg' ? 'h-40' : 'h-28')}>
          <GameArt game={g} />
          <span className="sc-game-shine" aria-hidden />
          <span className="absolute left-2 top-2 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-semibold text-white">
            {cardLabel(g)}
          </span>
          {badge ? (
            <span className="sc-game-badge absolute bottom-2 left-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-slate-900 shadow">
              {badge}
            </span>
          ) : null}
          <span className="absolute bottom-2 right-2 rounded-full bg-black/45 px-2 py-0.5 text-[11px] font-semibold text-white">
            ⏱ {g.minutes}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-1 p-3">
          <div className="flex items-center gap-1.5 text-label font-bold">
            <span aria-hidden>{g.emoji}</span>
            <span className="truncate">{g.title}</span>
          </div>
          <div className="line-clamp-2 text-meta text-text-muted">{sub ?? g.blurb}</div>
          {g.difficulty ? (
            <div
              className="mt-auto flex items-center gap-0.5 pt-2"
              title="Six levels, Beginner to Impossible"
            >
              {(Object.keys(DIFFICULTY_EMOJI) as Difficulty[]).map((d) => (
                <span
                  key={d}
                  className="h-1.5 flex-1 rounded-full"
                  style={{ background: DIFFICULTY_COLORS[d][0] }}
                />
              ))}
              <span className="ml-1.5 text-[11px] text-text-muted">6 levels</span>
            </div>
          ) : null}
        </div>
      </button>
      {onFavourite ? (
        <button
          type="button"
          onClick={() => onFavourite(g, !favourite)}
          aria-pressed={!!favourite}
          aria-label={
            favourite ? `Remove ${g.title} from favourites` : `Add ${g.title} to favourites`
          }
          className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-black/45 text-white transition hover:scale-110 hover:bg-black/45"
          data-testid={`fav-${g.id}`}
        >
          <Star className={cn('size-4', favourite && 'fill-amber-300 text-amber-300')} />
        </button>
      ) : null}
    </div>
  );
}

/** The six-level picker (Impossible has its own look and a warning). */
export function LevelPicker({
  game = '',
  value,
  onChange,
}: {
  game?: string;
  value: Difficulty;
  onChange: (d: Difficulty) => void;
}) {
  const levels = Object.keys(DIFFICULTY_LABELS) as Difficulty[];
  return (
    <div className="flex flex-col gap-2">
      <div
        className="grid grid-cols-3 gap-2 sm:grid-cols-6"
        role="radiogroup"
        aria-label="Difficulty"
      >
        {levels.map((d) => {
          const on = value === d;
          const [a, b] = DIFFICULTY_COLORS[d];
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(d)}
              data-testid={`level-${d}`}
              className={cn(
                'relative flex flex-col items-center gap-0.5 rounded-xl border-2 px-2 py-2 text-meta font-semibold transition',
                on
                  ? 'scale-[1.03] text-white shadow-md'
                  : 'border-border bg-surface hover:border-accent',
                d === 'impossible' && on && 'sc-impossible',
              )}
              style={
                on
                  ? { background: `linear-gradient(135deg, ${a}, ${b})`, borderColor: a }
                  : undefined
              }
            >
              <span className="text-xl leading-none">{DIFFICULTY_EMOJI[d]}</span>
              {levelName(game, d)}
            </button>
          );
        })}
      </div>
      {value === 'impossible' ? (
        <div className="rounded-xl border border-red-900/40 bg-gradient-to-r from-red-950 to-slate-900 px-3 py-2 text-meta text-red-100">
          💀 <b>Impossible</b> changes how the game plays, not just the clock: tougher rules, no
          help, and the computer at full strength. It pays the top reward and its own badge.
        </div>
      ) : null}
    </div>
  );
}

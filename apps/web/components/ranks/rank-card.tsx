'use client';
import * as React from 'react';
import { ChevronRight, Swords } from 'lucide-react';
import { WaitingSpace } from '../waiting-space';
import {
  RANK_SYSTEM_TITLE,
  RATED_HOW,
  anyGameById,
  hubGameTitle,
  matchableGame,
  rankColors,
  type MyRank,
  type MyRanks,
  type RankStep,
  type RankSystem,
} from '@sampledge/contracts';
import { Dialog, DialogContent, cn } from '@sampledge/ui';
import { useMyRanks } from '@/lib/player-ranks';
import { useFinder } from '../games/match/finder-context';
import { Emblem } from './emblem';

const num = (v: number) => v.toLocaleString('en');

/** What moves a rank, in two sentences. */
const HOW: Record<RankSystem, string> = {
  games:
    'Rated matches in the Gaming Arena move your rating: a win up, a loss down. Your best game counts. SampCoins never buy a rank.',
  brain:
    'Every checked round moves your rating. Harder levels and different games take you higher, a miss costs a little. SampCoins never buy a rank.',
};
function source(system: RankSystem, d: MyRanks): string {
  if (system === 'games')
    return d.games.game
      ? `${hubGameTitle(d.games.game)} · ${num(d.games.matches)} rated matches`
      : `${num(d.games.matches)} rated matches`;
  return `${num(d.brain.runs)} rounds · ${d.brain.different} different games`;
}

/** Your rank, how far the next one is, and the way to all ten. */
export function PlayerRankCard({
  system,
  data: given,
  className,
}: {
  system: RankSystem;
  data?: MyRanks | null;
  className?: string;
}) {
  const own = useMyRanks();
  const data = given ?? own;
  const [open, setOpen] = React.useState(false);
  const finder = useFinder();
  if (!data) return <WaitingSpace className="h-[300px] w-full rounded-3xl sm:h-[144px]" />;
  const me: MyRank = data[system];
  const ladder = data.rules[system];
  const step = ladder[me.rank - 1]!;
  const next = me.next ? ladder[me.next - 1]! : null;
  const games = system === 'games';
  const unrated = games && !data.games.game;
  const placement = data.rules.placement;
  // Three in ONE game: the button goes on with the game that is nearest.
  const near = unrated ? (data.games.towards ?? null) : null;
  const progress = unrated ? Math.min(1, (near?.done ?? 0) / placement) : me.progress;
  const on = near && matchableGame(anyGameById(near.game)) ? near.game : null;
  return (
    <section
      className={cn('sc-rank-card rounded-3xl p-4 sm:p-5', className)}
      data-system={system}
      data-testid={`my-rank-${system}`}
      style={{ ['--rank-a' as string]: rankColors(system, step.art)[0] }}
      aria-label={RANK_SYSTEM_TITLE[system]}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Emblem system={system} art={step.art} size={104} />
        <div className="min-w-0 flex-1 basis-56">
          <div className="text-meta font-semibold text-white/80">{RANK_SYSTEM_TITLE[system]}</div>
          <h2
            className="break-words text-headline font-black leading-tight"
            data-testid="rank-title"
          >
            {step.title}
          </h2>
          <div
            className="sc-rank-bar mt-2"
            role="progressbar"
            aria-label={next ? `Progress to ${next.title}` : 'Highest rank'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <i style={{ width: `${Math.max(2, progress * 100)}%` }} />
          </div>
          <p className="mt-2 text-label text-white/90">
            {near ? (
              <>
                <b className="tabular-nums" data-testid="rated-count">
                  {near.done} of {placement}
                </b>{' '}
                rated matches in {hubGameTitle(near.game)}. {placement - near.done} more in this
                game and you get your rating.
              </>
            ) : unrated ? (
              me.need
            ) : (
              <>
                Rating <b className="tabular-nums">{num(me.rating)}</b>
                {next && me.left ? `. ${num(me.left)} more to ${next.title}.` : null}
                {!next ? '. The highest rank.' : null}
                {me.need ? ` ${me.need}` : null}
              </>
            )}
          </p>
          {games ? (
            <p className="mt-1 text-meta text-white/80" data-testid="rated-how">
              {RATED_HOW}
            </p>
          ) : null}
        </div>
        {games && finder ? (
          <button
            type="button"
            disabled={finder.looking}
            onClick={() => (on ? void finder.find({ game: on }) : finder.choose('games'))}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-amber-300 px-4 text-label font-bold text-slate-900 hover:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-70"
            data-testid="play-rated"
          >
            <Swords className="size-4" aria-hidden />{' '}
            {finder.looking ? 'Looking…' : 'Play rated match'}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-4 text-label font-bold text-slate-900 hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          All ranks <ChevronRight className="size-4" />
        </button>
      </div>
      {open ? (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent
            title={`${RANK_SYSTEM_TITLE[system]}s`}
            className="w-[min(760px,calc(100vw-2rem))]"
          >
            <p className="text-body text-text-muted">{HOW[system]}</p>
            <RankLadder system={system} ladder={ladder} me={me} />
            <p className="mt-4 text-meta text-text-muted">
              {source(system, data)}
              {me.best > me.rank ? ` · Best so far: ${ladder[me.best - 1]!.title}` : ''}
            </p>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}

/** All ten, the reached ones in colour. */
export function RankLadder({
  system,
  ladder,
  me,
}: {
  system: RankSystem;
  ladder: readonly RankStep[];
  me: MyRank;
}) {
  return (
    <ol className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="rank-ladder">
      {ladder.map((r, i) => {
        const n = i + 1;
        return (
          <li
            key={n}
            aria-current={n === me.rank ? 'step' : undefined}
            className={cn(
              'flex flex-col items-center gap-1 rounded-2xl border p-3 text-center',
              n === me.rank ? 'border-accent bg-accent/10 ring-1 ring-accent' : 'border-border',
            )}
          >
            <Emblem
              system={system}
              art={r.art}
              size={68}
              className={n > me.best ? 'opacity-45 grayscale' : undefined}
            />
            <span className="text-label font-bold leading-tight">{r.title}</span>
            <span className="text-meta text-text-muted">
              {n === me.rank ? 'You are here' : r.from ? `from ${num(r.from)}` : 'Start'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

'use client';
import * as React from 'react';
import { WaitingSpace } from '../waiting-space';
import { ChevronRight } from 'lucide-react';
import {
  BRAIN_CATEGORY_BY_ID,
  RANKING_INFO,
  type BrainCategoryId,
  type RankingBoardId,
  type RankingCard,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useRanking, useRankingsNav } from '@/lib/rankings';
import { PointsNote } from '../rewards/policy';
import { BOARD_LOOK, Counting, Face, hasPoints, nameOfRow, scoreText } from './kit';

const START: Record<RankingBoardId, string> = {
  overall: 'Do one thing today and you are on the board',
  games: 'Finish one game and you are on the board',
  brain: 'Finish one round and you are on the board',
  streaks: 'Start a streak and you are on the board',
  learning: 'Get one challenge question right and you are on the board',
};

/** What to say about a place: the next step up, never how far down somebody is. */
export function rankLine(card: Pick<RankingCard, 'board' | 'me' | 'next' | 'percent'>): string {
  if (!card.me) return START[card.board];
  if (!card.next) return 'You lead this board. Well done!';
  return `Only ${scoreText(card.board, card.next.gap)} to #${card.next.rank}`;
}

/**
 * Your place in this section and who leads it, on top of the section (docs/rankings.md → The
 * card). One tap opens the whole board. Shows nothing where rankings are off or don't load.
 */
export function RankCard({
  board,
  game,
  skill,
  className,
}: {
  board: RankingBoardId;
  game?: string;
  skill?: string;
  className?: string;
}) {
  const nav = useRankingsNav();
  const { data, error } = useRanking(
    nav ? `card ${board} ${game ?? ''} ${skill ?? ''}` : null,
    (api) => api.card({ board, game, skill }),
  );
  if (!nav || error) return null;
  if (!data)
    return <WaitingSpace className={cn('h-[191px] w-full rounded-3xl sm:h-[125px]', className)} />;
  const info = RANKING_INFO[board];
  const what = skill
    ? (BRAIN_CATEGORY_BY_ID[skill as BrainCategoryId]?.short ?? info.title)
    : info.title;
  return (
    <section
      aria-label={`${what} ranking`}
      data-testid={`rank-card-${board}`}
      className={cn('relative overflow-hidden rounded-3xl text-white shadow-md', className)}
      style={{ backgroundImage: BOARD_LOOK[board] }}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -end-8 -top-12 size-40 rounded-full bg-white/10"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute -bottom-14 end-40 size-28 rounded-full bg-white/10"
      />
      <button
        type="button"
        onClick={() => nav.open({ board, game, skill })}
        className="relative flex w-full flex-wrap items-center gap-x-4 gap-y-3 p-4 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white sm:px-5"
      >
        <span aria-hidden className="sc-trophy text-4xl drop-shadow-lg">
          {info.emoji}
        </span>
        <span className="min-w-0 flex-1 basis-44">
          <span className="block text-meta font-semibold text-white/90">
            {what} ranking · {PERIOD_WORD[data.period]}
          </span>
          <span className="block font-display text-h3 font-black leading-tight">
            {data.me ? (
              <>
                You are #<Counting n={data.me.rank} />
              </>
            ) : (
              'Join the ranking'
            )}
            {data.percent !== null ? (
              <span className="ms-2 inline-block rounded-full bg-white/20 px-2 py-0.5 align-middle text-meta font-bold">
                Top {data.percent}%
              </span>
            ) : null}
          </span>
          <span className="block text-label font-normal text-white">{rankLine(data)}</span>
        </span>
        {data.top.length ? (
          <span className="flex items-end gap-2" aria-label="Leading now">
            {data.top.slice(0, 3).map((p) => (
              <span key={p.id} className="flex w-16 flex-col items-center text-center">
                <Face p={p} size="sm" />
                <span className="mt-1 w-full truncate text-[11px] font-semibold">
                  {['🥇', '🥈', '🥉'][p.rank - 1] ?? `#${p.rank}`} {nameOfRow(p)}
                </span>
              </span>
            ))}
          </span>
        ) : null}
        <span className="inline-flex min-h-9 items-center gap-1 rounded-full bg-white px-4 text-label font-bold text-[#3B0764]">
          See ranking <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
        </span>
      </button>
      {hasPoints(board) ? (
        <div className="relative -mt-1 px-4 pb-3 sm:px-5">
          <PointsNote onColour about={board === 'games' ? 'games' : 'all'} />
        </div>
      ) : null}
    </section>
  );
}

export const PERIOD_WORD = {
  day: 'today',
  week: 'this week',
  month: 'this month',
  all: 'all time',
} as const;

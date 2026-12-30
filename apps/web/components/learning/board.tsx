'use client';
import * as React from 'react';
import { Trophy } from 'lucide-react';
import { LEARN_CIRCLES, type LearnBoard, type LearnCircle } from '@sampledge/contracts';
import { Avatar, Button, cn } from '@sampledge/ui';
import { localDay } from '@/lib/games-hub';
import { Reveal, Tabs, Tint, Waiting } from './kit';
import { avatarUrl } from '../workspace/helpers';
import { useMine } from './me';

/**
 * Knowledge leaderboard (docs/learning-hub.md → Knowledge leaderboard): only people who joined, and
 * only right answers in the daily and weekly challenges, which are the same for everybody.
 */
export function KnowledgeBoard() {
  const { call, me, prefs } = useMine();
  const [circle, setCircle] = React.useState<LearnCircle>('mine');
  const [state, setState] = React.useState<{ of: string; board: LearnBoard | null } | null>(null);
  const joined = !!me.prefs.board;
  // Asked again when somebody joins, leaves or finishes a challenge.
  const of = `${circle} ${joined} ${me.dailyDone} ${me.weeklyDone}`;
  const [tries, setTries] = React.useState(0);
  React.useEffect(() => {
    if (!call) return;
    let live = true;
    // Joining is sent a moment before; the board is read after it.
    const t = setTimeout(() => {
      call<LearnBoard>('GET', `/v1/learning/board?circle=${circle}&day=${localDay()}`).then(
        (board) => live && setState({ of, board }),
        () => live && setState({ of, board: null }),
      );
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [call, circle, of, tries]);
  const month = new Date().toLocaleDateString('en', { month: 'long' });
  const board = state?.board;
  if (!call)
    return (
      <p className="rounded-2xl border border-dashed border-border-strong p-5 text-label font-normal text-text-muted">
        Sign in to take part. Practice rounds on this device aren’t counted.
      </p>
    );
  const top = Math.max(1, board?.rows[0]?.score ?? 1);
  return (
    <Tint palette="amber" className="grid gap-4 lg:grid-cols-[1fr_1.7fr]" data-testid="learn-board">
      <div className="lh-hero flex flex-col gap-4 rounded-3xl p-6">
        <span aria-hidden className="lh-hero-light" />
        <Trophy aria-hidden className="size-14 text-[var(--lh-bright)]" strokeWidth={1.4} />
        <div>
          <p className="text-h2 text-white">
            {board ? `${board.score} right in ${month}` : `Your ${month}`}
          </p>
          <p className="mt-1 text-body text-white/95">
            Right answers in the daily and weekly challenges count. Everybody gets the same
            questions, once. It starts again every month.
          </p>
        </div>
        <Button
          size="lg"
          variant={joined ? 'ghost' : 'primary'}
          aria-pressed={joined}
          onClick={() => prefs({ board: !joined })}
          data-testid="learn-board-join"
          className={
            joined
              ? 'border border-white/35 text-white hover:bg-white/15 hover:text-white'
              : 'bg-white text-[var(--lh-deep)] hover:bg-white/90'
          }
        >
          {joined ? 'Leave the leaderboard' : 'Join the leaderboard'}
        </Button>
        <p className="text-meta font-normal text-white/90">
          {joined
            ? 'Your name, photo and score are shown to people who may see your achievements.'
            : 'You are not shown to anybody until you join.'}
        </p>
      </div>
      <div className="lh-card p-4 md:p-5">
        <Tabs
          label="Who is shown"
          value={circle}
          onChange={setCircle}
          tabs={(Object.keys(LEARN_CIRCLES) as LearnCircle[]).map((id) => ({
            id,
            label: LEARN_CIRCLES[id],
          }))}
        />
        {!state ? (
          <div className="mt-3 space-y-2">
            <Waiting n={4} className="h-14" />
          </div>
        ) : !board ? (
          <div className="flex flex-wrap items-center gap-3 p-4 text-body text-text">
            The leaderboard could not be loaded.
            <Button size="sm" onClick={() => setTries((n) => n + 1)}>
              Try again
            </Button>
          </div>
        ) : board.rows.length ? (
          <ol className="mt-3 space-y-2">
            {board.rows.map((r, i) => (
              <Reveal as="li" key={r.userId} i={i} from="left">
                <div
                  className={cn(
                    'flex items-center gap-3 rounded-2xl p-2.5',
                    r.me ? 'lh-soft' : 'bg-surface-raised',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-9 shrink-0 items-center justify-center rounded-full text-label tabular-nums',
                      r.rank <= 3 ? 'lh-fill' : 'text-text-muted',
                    )}
                  >
                    {r.rank}
                  </span>
                  <Avatar name={r.name} who={r.userId} src={avatarUrl(r.avatarUrl)} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label text-text">
                      {r.name}
                      {r.me ? ' (you)' : ''}
                    </span>
                    <span aria-hidden className="mt-1 block h-1.5 rounded-full bg-border">
                      <span
                        className="lh-grow lh-line block h-full rounded-full"
                        style={{ width: `${(r.score / top) * 100}%` }}
                      />
                    </span>
                  </span>
                  <span className="lh-text text-h3 tabular-nums">
                    {r.score}
                    <span className="sr-only"> right answers</span>
                  </span>
                </div>
              </Reveal>
            ))}
          </ol>
        ) : (
          <div className="flex min-h-52 flex-col items-center justify-center gap-2 p-6 text-center">
            <Trophy aria-hidden className="size-10 text-text-subtle" strokeWidth={1.4} />
            <p className="text-body font-semibold text-text">Nobody is on the board yet</p>
            <p className="max-w-sm text-label font-normal text-text-muted">
              {joined
                ? 'Finish today’s challenge and you will be the first.'
                : 'Join, finish a challenge, and you could be the first.'}
            </p>
          </div>
        )}
      </div>
    </Tint>
  );
}

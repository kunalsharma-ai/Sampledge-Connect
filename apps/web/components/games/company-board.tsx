'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight, Crown, Info, Swords, Timer, Trophy } from 'lucide-react';
import {
  fmtPct,
  HUB_GAMES,
  PLAYER_TITLE_INFO,
  RANK_PERIODS,
  RANK_SORTS,
  RANK_SORT_INFO,
  hubGameTitle,
  type GamePlayerProfile,
  type GameRewardBreakdown,
  sameLevelLine,
  type GameRewardTable,
  type PlayerTitle,
  type RankBoard,
  type RankPeriod,
  type RankRow,
  type RankSort,
  DIFFICULTIES,
  DIFFICULTY_EMOJI,
  DIFFICULTY_LABELS,
  type RewardDifficulty,
} from '@sampledge/contracts';
import {
  Button,
  Avatar,
  Dialog,
  DialogContent,
  StateView,
  cn,
  PersonLink,
  LogoLoader,
} from '@sampledge/ui';
import { useEngineChange } from '@/lib/engine';
import { useGamesApi, usePlayerName } from '@/lib/games-hub';
import { avatarUrl } from '../workspace/helpers';

const PERIOD_LABEL: Record<RankPeriod, [string, string]> = {
  day: ['Today', 'Day'],
  week: ['This week', 'Week'],
  month: ['This month', 'Month'],
  year: ['This year', 'Year'],
  all: ['All time', 'All time'],
};
const DIFF_LABEL = Object.fromEntries(
  DIFFICULTIES.map((d) => [d, `${DIFFICULTY_EMOJI[d]} ${DIFFICULTY_LABELS[d]}`]),
) as Record<RewardDifficulty, string>;

function rangeLabel(b: RankBoard): string {
  if (b.ago === 0 || !b.from) return PERIOD_LABEL[b.period][0];
  const from = new Date(b.from);
  const to = new Date(Date.parse(b.to!) - 1);
  const d = (x: Date, o: Intl.DateTimeFormatOptions) =>
    x.toLocaleDateString(undefined, { timeZone: 'UTC', ...o });
  if (b.period === 'day') return d(from, { weekday: 'short', day: 'numeric', month: 'short' });
  if (b.period === 'week')
    return `${d(from, { day: 'numeric', month: 'short' })} – ${d(to, { day: 'numeric', month: 'short' })}`;
  if (b.period === 'month') return d(from, { month: 'long', year: 'numeric' });
  return String(from.getUTCFullYear());
}

function valueOf(r: RankRow, sort: RankSort): string {
  switch (sort) {
    case 'wins':
      return `${r.wins} wins`;
    case 'winRate':
      return fmtPct(r.winRate);
    case 'winStreak':
      return `${r.winStreak} in a row`;
    case 'achievements':
      return `${r.achievements} badges`;
    case 'defeated':
      return `${r.defeated} beaten`;
    default:
      return `${r.points} SC`;
  }
}

/** Dark or white text, whichever reads better on a title colour (WCAG contrast). */
function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? '#111827' : '#ffffff';
}

export function TitleChips({ titles, max = 2 }: { titles: PlayerTitle[]; max?: number }) {
  if (!titles.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {titles.slice(0, max).map((t) => {
        const info = PLAYER_TITLE_INFO[t.id];
        return (
          <span
            key={t.id}
            title={`${info.rule} ${t.detail}`}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-meta font-semibold"
            style={{ background: info.color, color: inkOn(info.color) }}
          >
            {info.emoji} {info.title}
          </span>
        );
      })}
      {titles.length > max ? (
        <span className="text-meta text-text-muted">+{titles.length - max}</span>
      ) : null}
    </span>
  );
}

/**
 * Company leaderboard (docs/games-hub.md → Company leaderboard): everyone in the workspace who
 * plays, by period, measure, game and difficulty, with earlier periods, titles and a profile for
 * each player. Refreshes by itself when anyone finishes a game.
 */
export function CompanyBoard({
  games,
  initialGame = '',
}: {
  games: { id: string; title: string; emoji: string }[];
  initialGame?: string;
}) {
  const pn = usePlayerName();
  const api = useGamesApi();
  const [period, setPeriod] = React.useState<RankPeriod>('week');
  const [sort, setSort] = React.useState<RankSort>('points');
  const [game, setGame] = React.useState(initialGame);
  const [difficulty, setDifficulty] = React.useState<RewardDifficulty | ''>('');
  const [ago, setAgo] = React.useState(0);
  const [board, setBoard] = React.useState<RankBoard | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<string | null>(null);
  const load = React.useCallback(async () => {
    try {
      setBoard(
        await api.ranks({
          period,
          sort,
          ago,
          ...(game ? { game } : {}),
          ...(difficulty ? { difficulty } : {}),
        }),
      );
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [api, period, sort, game, difficulty, ago]);
  React.useEffect(() => void load(), [load]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  useEngineChange(['gameRanks', 'games'], (e) => {
    if (e.type === 'games' && (e as { scope?: string }).scope !== 'settings' && ago > 0) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 600);
  });

  const podium = board?.rows.slice(0, 3) ?? [];
  return (
    <div className="flex flex-col gap-4" data-testid="company-board">
      <div className="flex flex-wrap items-center gap-2">
        {RANK_PERIODS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => {
              setPeriod(p);
              setAgo(0);
            }}
            className={cn(
              'rounded-full border px-3.5 py-1.5 text-label font-medium transition',
              period === p
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface hover:bg-surface-raised',
            )}
          >
            {PERIOD_LABEL[p][0]}
          </button>
        ))}
        {period !== 'all' ? (
          <span className="ml-1 inline-flex items-center gap-1 rounded-full border border-border bg-surface px-1 py-0.5">
            <button
              type="button"
              aria-label="Earlier"
              onClick={() => setAgo((a) => Math.min(24, a + 1))}
              className="rounded-full p-1 hover:bg-surface-raised"
            >
              <ChevronLeft className="size-4" />
            </button>
            <span className="min-w-24 text-center text-meta font-semibold" data-testid="rank-range">
              {board ? rangeLabel(board) : PERIOD_LABEL[period][0]}
            </span>
            <button
              type="button"
              aria-label="Later"
              disabled={ago === 0}
              onClick={() => setAgo((a) => Math.max(0, a - 1))}
              className="rounded-full p-1 hover:bg-surface-raised disabled:opacity-30"
            >
              <ChevronRight className="size-4" />
            </button>
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as RankSort)}
          className="h-9 rounded-full border border-border bg-surface px-3 text-label"
          aria-label="Rank by"
        >
          {RANK_SORTS.map((s) => (
            <option key={s} value={s}>
              {RANK_SORT_INFO[s].emoji} {RANK_SORT_INFO[s].title}
            </option>
          ))}
        </select>
        <select
          value={game}
          onChange={(e) => setGame(e.target.value)}
          className="h-9 rounded-full border border-border bg-surface px-3 text-label"
          aria-label="Game"
        >
          <option value="">All games</option>
          {games.map((g) => (
            <option key={g.id} value={g.id}>
              {g.emoji} {g.title}
            </option>
          ))}
        </select>
        <div className="flex gap-1">
          {(['', 'easy', 'medium', 'hard'] as const).map((d) => (
            <button
              key={d || 'all'}
              type="button"
              onClick={() => setDifficulty(d)}
              className={cn(
                'rounded-full border px-3 py-1.5 text-meta font-medium',
                difficulty === d
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface hover:bg-surface-raised',
              )}
            >
              {d ? DIFF_LABEL[d] : 'All levels'}
            </button>
          ))}
        </div>
        <span className="ml-auto text-meta text-text-muted">
          {board ? `${board.totalPlayers} players` : ''}
        </span>
      </div>
      <p className="-mt-2 text-meta text-text-muted">{RANK_SORT_INFO[sort].blurb}</p>

      {error ? (
        <StateView
          state="error"
          title="Couldn’t load the leaderboard"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={() => void load()}>
              Try again
            </Button>
          }
        />
      ) : null}
      {!board && !error ? <LogoLoader label="Loading…" /> : null}
      {board && !board.rows.length ? (
        <StateView
          state="empty"
          title="Nobody on this board yet"
          description={
            board.ago > 0
              ? 'No finished games in this period.'
              : 'Finish a game to get on the board.'
          }
        />
      ) : null}

      {podium.length ? (
        <div className="grid grid-cols-3 items-end gap-3">
          {[podium[1], podium[0], podium[2]].map((r, i) =>
            r ? (
              <button
                type="button"
                key={r.userId}
                onClick={() => setProfile(r.userId)}
                className={cn(
                  'flex flex-col items-center gap-1.5 rounded-2xl p-4 text-center text-white shadow-md transition hover:brightness-105',
                  i === 1
                    ? 'bg-gradient-to-b from-amber-400 to-amber-600 pb-7'
                    : i === 0
                      ? 'bg-gradient-to-b from-slate-400 to-slate-600'
                      : 'bg-gradient-to-b from-orange-500 to-orange-700',
                )}
              >
                <div className="text-3xl">{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : '🥉'}</div>
                <Avatar
                  size="md"
                  name={pn(r.userId, r.name)}
                  src={avatarUrl(r.avatarUrl)}
                  userId={r.userId}
                />
                <div className="w-full truncate text-label font-bold">
                  {r.me ? 'You' : <PersonLink userId={r.userId} name={pn(r.userId, r.name)} />}
                </div>
                {r.title || r.department ? (
                  <div className="w-full truncate text-meta opacity-90">
                    {[r.title, r.department].filter(Boolean).join(' · ')}
                  </div>
                ) : null}
                <div className="text-title font-black tabular-nums">{valueOf(r, sort)}</div>
                {r.titles[0] ? (
                  <div className="text-meta font-semibold">
                    {PLAYER_TITLE_INFO[r.titles[0].id].emoji}{' '}
                    {PLAYER_TITLE_INFO[r.titles[0].id].title}
                  </div>
                ) : null}
              </button>
            ) : (
              <div key={i} />
            ),
          )}
        </div>
      ) : null}

      {board && board.rows.length ? (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <table className="w-full min-w-[720px] text-left">
            <thead className="border-b border-border text-meta uppercase tracking-wide text-text-subtle">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Player</th>
                <th className="px-3 py-2 text-right">SampCoins</th>
                <th className="px-3 py-2 text-right">Played</th>
                <th className="px-3 py-2 text-right">Wins</th>
                <th className="px-3 py-2 text-right">Win %</th>
                <th className="px-3 py-2 text-right">Beaten</th>
                <th className="px-3 py-2 text-right">Streak</th>
                <th className="px-3 py-2">Best game</th>
              </tr>
            </thead>
            <tbody>
              {[...board.rows, ...(board.mine ? [board.mine] : [])].map((r) => (
                <tr
                  key={r.userId}
                  onClick={() => setProfile(r.userId)}
                  className={cn(
                    'cursor-pointer border-b border-border last:border-0 hover:bg-surface-raised',
                    r.me && 'bg-accent-soft',
                    board.mine?.userId === r.userId && 'border-t-2 border-t-accent',
                  )}
                  data-testid="rank-row"
                >
                  <td className="px-3 py-2 text-label font-bold tabular-nums text-text-muted">
                    {r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        size="sm"
                        name={pn(r.userId, r.name)}
                        src={avatarUrl(r.avatarUrl)}
                        userId={r.userId}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-label font-semibold">
                          {r.me ? (
                            `${pn(r.userId, r.name)} (you)`
                          ) : (
                            <PersonLink userId={r.userId} name={pn(r.userId, r.name)} />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {r.title || r.department ? (
                            <span className="truncate text-meta text-text-muted">
                              {[r.title, r.department].filter(Boolean).join(' · ')}
                            </span>
                          ) : null}
                          <TitleChips titles={r.titles} max={1} />
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right text-label font-bold tabular-nums">
                    {r.points}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.played}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.wins}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtPct(r.winRate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.defeated}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {r.currentStreak ? `🔥 ${r.currentStreak}` : '–'}
                  </td>
                  <td className="px-3 py-2 text-meta text-text-muted">
                    {r.bestGame ? hubGameTitle(r.bestGame) : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {board ? (
        <details className="text-meta text-text-muted">
          <summary className="flex cursor-pointer items-center gap-1">
            <Info className="size-3.5" /> How ranking works
          </summary>
          <ul className="mt-1 list-disc pl-5">
            {board.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
            {Object.values(PLAYER_TITLE_INFO).map((t) => (
              <li key={t.title}>
                {t.emoji} <b>{t.title}</b>: {t.rule}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {profile ? <PlayerProfileDialog userId={profile} onClose={() => setProfile(null)} /> : null}
    </div>
  );
}

/** A player's gaming profile: ranks in every period, titles, levels, best games, badges. */
export function PlayerProfileDialog({ userId, onClose }: { userId: string; onClose: () => void }) {
  const pn = usePlayerName();
  const api = useGamesApi();
  const [p, setP] = React.useState<GamePlayerProfile | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(
    () =>
      void api
        .player(userId)
        .then((x) => {
          setP(x);
          setError(null);
        })
        .catch((e: Error) => setError(e.message)),
    [api, userId],
  );
  React.useEffect(load, [load]);
  useEngineChange(['gameRanks'], load);
  const t = p?.totals;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Gaming profile" className="max-w-2xl">
        {error ? (
          <StateView
            state="error"
            title="Couldn’t load this profile"
            description={error}
            action={
              <Button size="sm" variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            }
          />
        ) : null}
        {!p && !error ? <LogoLoader label="Loading…" /> : null}
        {p ? (
          <div className="flex flex-col gap-4" data-testid="player-profile">
            <div className="flex items-center gap-3">
              <Avatar
                size="lg"
                name={pn(p.userId, p.name)}
                src={avatarUrl(p.avatarUrl)}
                userId={p.userId}
              />
              <div className="min-w-0">
                <div className="text-heading font-bold">{pn(p.userId, p.name)}</div>
                {p.title ? <div className="text-body text-text-muted">{p.title}</div> : null}
                <div className="mt-1">
                  <TitleChips titles={p.titles} max={4} />
                </div>
              </div>
            </div>
            {p.hidden ? (
              <StateView
                state="empty"
                title="This player keeps their games private"
                description="They turned leaderboards off in Games → My stats."
              />
            ) : (
              <>
                <div className="grid grid-cols-5 gap-2">
                  {p.ranks.map((r) => (
                    <div
                      key={r.period}
                      className="rounded-xl border border-border bg-surface p-2 text-center"
                    >
                      <div className="text-meta text-text-muted">{PERIOD_LABEL[r.period][0]}</div>
                      <div className="whitespace-nowrap text-label font-black tabular-nums sm:text-title">
                        {r.rank ? `#${r.rank}` : '–'}
                      </div>
                      <div className="text-meta text-text-subtle">of {r.of}</div>
                    </div>
                  ))}
                </div>
                {t ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      ['SampCoins', t.points],
                      ['Played', t.played],
                      ['Completed', t.completed],
                      ['Wins', t.wins],
                      ['Win %', fmtPct(t.winRate)],
                      ['Players beaten', t.defeated],
                      ['Best win streak', p.winStreak.best],
                      ['Highest score', t.bestScore],
                    ].map(([label, v]) => (
                      <div key={label} className="rounded-xl bg-surface-raised p-2.5">
                        <div className="text-meta text-text-muted">{label}</div>
                        <div className="text-title font-bold tabular-nums">{v}</div>
                      </div>
                    ))}
                  </div>
                ) : null}
                {t ? (
                  <div>
                    <div className="mb-1.5 text-label font-semibold">By difficulty</div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['easy', 'medium', 'hard'] as const).map((d) => (
                        <div key={d} className="rounded-xl border border-border p-2.5">
                          <div className="text-label font-semibold">{DIFF_LABEL[d]}</div>
                          <div className="text-meta text-text-muted">
                            {t.byDifficulty[d].played} played · {t.byDifficulty[d].wins} wins ·{' '}
                            {t.byDifficulty[d].points} SC
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {p.byGame.length ? (
                  <div>
                    <div className="mb-1.5 text-label font-semibold">Best games</div>
                    <div className="flex flex-col divide-y divide-border rounded-xl border border-border">
                      {p.byGame.slice(0, 6).map((g) => (
                        <div key={g.game} className="flex items-center gap-2 px-3 py-2 text-body">
                          <span className="flex-1 truncate">{hubGameTitle(g.game)}</span>
                          <span className="text-meta text-text-muted">
                            {g.wins}/{g.played} won · best {g.best}
                          </span>
                          <span className="w-16 text-right font-bold tabular-nums">
                            {g.points} SC
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {p.badges.length ? (
                  <div>
                    <div className="mb-1.5 text-label font-semibold">
                      Badges ({p.badges.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {p.badges.slice(0, 18).map((b) => (
                        <span
                          key={b.id}
                          title={b.title}
                          className="rounded-full bg-surface-raised px-2 py-1 text-meta"
                        >
                          {b.emoji} {b.title}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
                {p.recent.length ? (
                  <div>
                    <div className="mb-1.5 text-label font-semibold">Recent games</div>
                    <div className="flex flex-col gap-1 text-body">
                      {p.recent.slice(0, 6).map((r, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <span>{r.won ? '🏆' : r.draw ? '🤝' : '🎮'}</span>
                          <span className="flex-1 truncate">
                            {hubGameTitle(r.game)}
                            {r.difficulty ? ` · ${r.difficulty}` : ''}
                          </span>
                          <span className="text-meta text-text-muted">
                            {new Date(r.at).toLocaleDateString()}
                          </span>
                          <span className="w-16 text-right font-semibold tabular-nums">
                            +{r.points}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** What a game pays on each level (Console → Game rewards), with the clock and bonus rules. */
export function RewardTableCard({ gameId }: { gameId: string }) {
  const api = useGamesApi();
  const [t, setT] = React.useState<GameRewardTable | null>(null);
  React.useEffect(() => {
    void api
      .rewardTable(gameId)
      .then(setT)
      .catch(() => setT(null));
  }, [api, gameId]);
  if (!t) return null;
  if (!t.enabled)
    return (
      <div className="text-meta text-text-muted">This game doesn’t pay SampCoins right now.</div>
    );
  const fmt = (s: number | null) =>
    s === null ? null : s >= 120 ? `${Math.round(s / 60)} min` : `${s} s`;
  return (
    <div className="rounded-2xl border border-border bg-surface p-3" data-testid="reward-table">
      <div className="mb-2 flex items-center gap-2 text-label font-semibold">
        <Trophy className="size-4 text-accent" /> SC
        {t.event ? (
          <span className="rounded-full bg-amber-500 px-2 py-0.5 text-meta font-semibold text-white">
            {t.event.title} ×{(t.event.multiplierPct / 100).toFixed(1)}
          </span>
        ) : null}
      </div>
      <div className="grid grid-cols-3 gap-2 max-[359px]:grid-cols-2">
        {t.rows.map((r) => (
          <div
            key={r.difficulty}
            className="rounded-xl bg-surface-raised px-1.5 py-2.5 text-center"
          >
            <div className="text-meta font-semibold">{DIFF_LABEL[r.difficulty]}</div>
            <div className="whitespace-nowrap text-label font-black tabular-nums sm:text-title">
              {r.from === r.to ? r.to : `${r.from}–${r.to}`}
            </div>
            {r.timeLimitSec ? (
              <div className="mt-0.5 inline-flex items-center gap-1 text-meta text-text-muted">
                <Timer className="size-3" /> beat {fmt(r.timeLimitSec)}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <ul className="mt-2 space-y-0.5 text-meta text-text-muted">
        <li>
          The better you play, the more it pays: right answers count, and so does time. Pass mark:{' '}
          {t.minAccuracyPct}% right.
        </li>
        {t.winBonusPct ? (
          <li className="inline-flex items-center gap-1">
            <Swords className="size-3" /> +{t.winBonusPct}% for beating another player.
          </li>
        ) : null}
        <li>{sameLevelLine(t)}</li>
        <li>
          {t.partialPct
            ? `Only a win pays; a draw pays ${t.partialPct}% of the level’s SampCoins.`
            : 'Only wins pay SampCoins.'}{' '}
          Losing, skipping and quitting pay nothing. Up to {t.dailyCap} SC a day and{' '}
          {t.weeklyCap.toLocaleString('en')} SC a week from Games and Brain Arena.
        </li>
      </ul>
    </div>
  );
}

/** "How you earned it" under a finished game. */
export function RewardBreakdownView({ reward }: { reward: GameRewardBreakdown }) {
  return (
    <div className="rounded-xl bg-surface-raised p-3 text-left" data-testid="reward-breakdown">
      <div className="flex items-center gap-2 text-label font-semibold">
        <Crown className="size-4 text-amber-500" /> +{reward.total} SC
        <span className="text-meta font-normal text-text-muted">({reward.difficulty})</span>
      </div>
      <ul className="mt-1 space-y-0.5 text-meta text-text-muted">
        {reward.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

export const GAME_PICK = HUB_GAMES.map((g) => ({ id: g.id, title: g.title, emoji: g.emoji }));

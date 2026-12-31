'use client';
import * as React from 'react';
import { useAgain } from '@/lib/again';
import { Search } from 'lucide-react';
import {
  ALL_TIME_BOARDS,
  STREAK_BOARD_INFO,
  type StreakBoard,
  type StreakBoardCircle,
  type StreakBoardPeriod,
  type StreakLeaderboard,
  type StreakLeaderboardRow,
  type StreaksOverview,
} from '@sampledge/contracts';
import { PersonLink, StateView, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useConversations, useEngine } from '@/lib/engine';
import { useStreaksApi } from '@/lib/streaks';
import { conversationTitle } from '../workspace/helpers';
import { useSphere } from './sphere-context';
import { Move, PillRow, Podium, RingPhoto, StatusDot, ago } from './sphere-ui';

type Query = Parameters<ReturnType<typeof useStreaksApi>['leaderboard']>[0];

function useBoard(q: Query | null) {
  const api = useStreaksApi();
  const [data, setData] = React.useState<StreakLeaderboard | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const key = JSON.stringify(q);
  const again = useAgain();
  React.useEffect(() => {
    let live = true;
    if (!again(key)) setData(null);
    setError(null);
    if (!key || key === 'null') return;
    api
      .leaderboard(JSON.parse(key) as Query)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [api, key, again]);
  return { data, error };
}

const personOf = (r: StreakLeaderboardRow) => ({
  userId: r.userId,
  name: r.name,
  avatarUrl: r.avatarUrl,
  handle: r.handle,
  me: r.me,
  outside: r.outside,
});

function Loading() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="h-36 animate-pulse rounded-2xl bg-surface-raised" />
      ))}
    </div>
  );
}

// ─── Top Streakers ────────────────────────────────────────────────────────────

type View = 'global' | 'week' | 'month' | 'legends' | 'category' | 'organization' | 'more';
const VIEWS: Record<View, { label: string; hint: string }> = {
  global: { label: '🌍 Global top 10', hint: 'The longest streaks running right now' },
  week: { label: '⚡ Weekly top performers', hint: 'SampCoins earned since Monday' },
  month: { label: '🏆 Monthly champions', hint: 'SampCoins earned this month' },
  legends: { label: '👑 All-time legends', hint: 'Lifetime SampCoins, never reset' },
  category: { label: '🎯 Category champions', hint: 'Days each activity was finished' },
  organization: { label: '🏢 My organization', hint: 'You and your colleagues' },
  more: { label: 'All boards', hint: 'Pick the board, period and circle yourself' },
};

export function BoardsTab({ data: me }: { data: StreaksOverview }) {
  const { session } = useAuth();
  const { directory } = useEngine();
  const groups = (useConversations() ?? []).filter((c) => c.kind !== 'dm' && !c.archivedAt);
  const everyone = me.rules.boards.everyone && me.social.visible;
  const views = (Object.keys(VIEWS) as View[]).filter(
    (v) => everyone || v === 'organization' || v === 'more',
  );
  const [view, setView] = React.useState<View>(views[0]!);
  const [board, setBoard] = React.useState<StreakBoard>('xp');
  const [period, setPeriod] = React.useState<StreakBoardPeriod>('week');
  const [circle, setCircle] = React.useState<StreakBoardCircle>('connections');
  const [group, setGroup] = React.useState('');
  const [category, setCategory] = React.useState(me.categories[0]?.id.replace(/^cat-/, '') ?? '');
  const needGroup = view === 'more' && circle === 'group' && !group;
  const q: Query | null = needGroup
    ? null
    : {
        global: { board: 'streak', period: 'all', circle: 'everyone', limit: 10 } as const,
        week: { board: 'xp', period: 'week', circle: 'everyone' } as const,
        month: { board: 'xp', period: 'month', circle: 'everyone' } as const,
        legends: { board: 'xp', period: 'all', circle: 'everyone' } as const,
        category: { board: 'xp', period, circle: 'everyone', category } as const,
        organization: { board: 'xp', period, circle: 'workspace' } as const,
        more: { board, period, circle, ...(circle === 'group' ? { group } : {}) } as const,
      }[view];
  const { data, error } = useBoard(q);
  const unit = view === 'category' ? 'days' : STREAK_BOARD_INFO[q?.board ?? board].unit;
  const select = 'rounded-full border border-border bg-surface px-3 py-1.5 text-meta text-text';
  return (
    <div className="flex flex-col gap-4" data-testid="boards">
      <div>
        <PillRow
          label="Leaderboard"
          value={view}
          onChange={setView}
          options={views.map((v) => ({ id: v, label: VIEWS[v].label }))}
        />
        <p className="mt-1 text-meta text-text-muted">{VIEWS[view].hint}</p>
      </div>
      {view === 'category' ? (
        <PillRow
          label="Category"
          value={category}
          onChange={setCategory}
          options={me.categories.map((c) => ({
            id: c.id.replace(/^cat-/, ''),
            label: `${c.emoji} ${c.title}`,
          }))}
        />
      ) : null}
      {view === 'more' ? (
        <PillRow
          label="Board"
          value={board}
          onChange={setBoard}
          options={(Object.keys(STREAK_BOARD_INFO) as StreakBoard[]).map((b) => ({
            id: b,
            label: `${STREAK_BOARD_INFO[b].emoji} ${STREAK_BOARD_INFO[b].title}`,
          }))}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {view === 'organization' ||
        view === 'category' ||
        (view === 'more' && !ALL_TIME_BOARDS.includes(board)) ? (
          <select
            aria-label="Period"
            className={select}
            value={period}
            onChange={(e) => setPeriod(e.target.value as StreakBoardPeriod)}
          >
            <option value="day">Today</option>
            <option value="week">This week</option>
            <option value="month">This month</option>
            <option value="all">All time</option>
          </select>
        ) : null}
        {view === 'more' ? (
          <select
            aria-label="Circle"
            className={select}
            value={circle}
            onChange={(e) => setCircle(e.target.value as StreakBoardCircle)}
          >
            <option value="connections">My connections</option>
            <option value="workspace">My organization</option>
            <option value="group">A group</option>
            {everyone ? <option value="everyone">Everyone</option> : null}
          </select>
        ) : null}
        {view === 'more' && circle === 'group' ? (
          <select
            aria-label="Group"
            className={select}
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            <option value="">Pick a group</option>
            {groups.map((c) => (
              <option key={c.conversationId} value={c.conversationId}>
                {conversationTitle(c, session!.user.userId, directory)}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {error ? (
        <StateView state="error" title="Leaderboard didn’t load" description={error} />
      ) : null}
      {needGroup ? (
        <StateView
          state="empty"
          title="Pick a group"
          description="Compare with the members of a group or channel you are in."
        />
      ) : null}
      {!data && !error && !needGroup ? <Loading /> : null}
      {data ? <Board data={data} unit={unit} /> : null}
    </div>
  );
}

function Board({ data, unit }: { data: StreakLeaderboard; unit: string }) {
  const withStage = data.rows.length >= 3;
  return (
    <>
      <Podium
        people={data.rows.slice(0, 3).map((r) => ({
          person: personOf(r),
          rank: r.rank,
          streak: r.streak,
          status: r.status,
          score: `${r.score.toLocaleString()} ${unit}`,
          line: `${r.tier.emoji} ${r.tier.title}`,
        }))}
      />
      <ol
        className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface"
        start={withStage ? 4 : 1}
      >
        {data.rows.length === 0 ? (
          <li className="p-6 text-center text-meta text-text-muted">
            Nobody is on this board yet. Finish something today and lead it.
          </li>
        ) : null}
        {data.rows.slice(withStage ? 3 : 0).map((r) => (
          <Row key={r.userId} r={r} unit={unit} />
        ))}
        {data.me && !data.rows.some((r) => r.me) ? <Row r={data.me} unit={unit} /> : null}
      </ol>
      <p className="text-center text-meta text-text-muted">
        {data.hiddenByPrefs
          ? 'Your settings keep you off this board. You can change that in Settings.'
          : 'Everyone is scored by the same rules, from activity the server verified.'}
      </p>
    </>
  );
}

function Row({ r, unit }: { r: StreakLeaderboardRow; unit: string }) {
  return (
    <li
      className={cn('flex items-center gap-2.5 px-3 py-3 sm:gap-3 sm:px-4', r.me && 'bg-accent/10')}
    >
      <span className="w-7 text-center text-label font-black tabular-nums text-text">{r.rank}</span>
      <span className="hidden sm:block">
        <Move n={r.move} />
      </span>
      <RingPhoto person={personOf(r)} days={r.streak} status={r.status} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold text-text">
          {r.me ? `${r.name} (you)` : <PersonLink userId={r.userId} name={r.name} />}
        </span>
        <span className="block truncate text-[11px] text-text-muted">
          {r.tier.emoji} {r.tier.title} · best {r.longest}
        </span>
      </span>
      <span className="hidden gap-0.5 text-lg md:flex">
        {r.topBadges.map((b) => (
          <span key={b.title} title={b.title}>
            {b.emoji}
          </span>
        ))}
      </span>
      <span className="text-right text-label font-black tabular-nums text-text">
        {r.score.toLocaleString()}
        <span className="block text-[11px] font-normal text-text-muted">{unit}</span>
      </span>
    </li>
  );
}

// ─── Community streaks ────────────────────────────────────────────────────────

const CIRCLES = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'connections', label: 'My connections' },
  { id: 'workspace', label: 'My organization' },
] as const;

/** Everybody whose streaks you may see, as cards. */
export function CommunityTab({ data: me }: { data: StreaksOverview }) {
  const { openPerson } = useSphere();
  const everyone = me.rules.boards.everyone && me.social.visible;
  const [circle, setCircle] = React.useState<(typeof CIRCLES)[number]['id']>(
    everyone ? 'everyone' : 'workspace',
  );
  const [text, setText] = React.useState('');
  const [q, setQ] = React.useState('');
  const [limit, setLimit] = React.useState(24);
  React.useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const { data, error } = useBoard({ board: 'streak', period: 'all', circle, q, limit });
  return (
    <div className="flex flex-col gap-4" data-testid="community-streaks">
      <div className="flex flex-wrap items-center gap-3">
        <PillRow
          label="Whose streaks"
          value={circle}
          onChange={setCircle}
          options={CIRCLES.filter((c) => everyone || c.id !== 'everyone')}
        />
        <label className="flex min-w-52 flex-1 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-text-muted focus-within:border-accent">
          <Search className="size-4" aria-hidden />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Find someone"
            placeholder="Find someone by name or @handle"
            className="min-w-0 flex-1 bg-transparent py-2 text-label text-text outline-none placeholder:text-text-muted"
          />
        </label>
      </div>
      {error ? <StateView state="error" title="Streaks didn’t load" description={error} /> : null}
      {!data && !error ? <Loading /> : null}
      {data?.rows.length === 0 ? (
        <StateView
          state="empty"
          title={q ? `Nobody called “${q}”` : 'No running streaks here yet'}
          description={q ? 'Try another name.' : 'Streaks show up here as soon as they start.'}
        />
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data?.rows.map((r, i) => (
          <li
            key={r.userId}
            className={cn(
              'sc-rise relative flex flex-col gap-3 rounded-2xl border bg-surface p-4 transition hover:-translate-y-0.5 motion-reduce:transform-none',
              r.me ? 'border-accent' : 'border-border',
            )}
            style={{ animationDelay: `${Math.min(i, 9) * 40}ms` }}
          >
            <div className="flex items-center gap-3">
              <RingPhoto person={personOf(r)} days={r.streak} status={r.status} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-label font-bold text-text">
                  {r.me ? `${r.name} (you)` : <PersonLink userId={r.userId} name={r.name} />}
                </p>
                <p className="truncate text-[11px]">
                  <span
                    className="rounded-full px-1.5 py-0.5 font-bold text-text"
                    style={{ background: `${r.tier.color}2e` }}
                  >
                    {r.tier.emoji} {r.tier.title}
                  </span>
                </p>
              </div>
              <span className="text-title" title={r.title?.title}>
                {r.title?.emoji}
              </span>
            </div>
            <dl className="grid grid-cols-3 text-center">
              {(
                [
                  ['Now', r.streak],
                  ['Longest', r.longest],
                  ['SampCoins', r.points],
                ] as const
              ).map(([l, n]) => (
                <div key={l}>
                  <dd className="text-label font-black tabular-nums text-text">
                    {n.toLocaleString()}
                  </dd>
                  <dt className="text-[11px] text-text-muted">{l}</dt>
                </div>
              ))}
            </dl>
            <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
              <span className="min-w-0 truncate text-[11px] text-text-muted">
                {r.latest ? (
                  <>
                    {r.latest.emoji} {r.latest.title} · {ago(r.latest.at)}
                  </>
                ) : (
                  <StatusDot status={r.status} />
                )}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {r.latest ? <StatusDot status={r.status} /> : null}
                <button
                  type="button"
                  onClick={() => openPerson(r.userId)}
                  className="text-meta font-semibold text-accent hover:underline"
                >
                  View
                  <span className="sr-only"> {r.name}’s achievements</span>
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
      {data && data.rows.length === limit && limit < 100 ? (
        <button
          type="button"
          onClick={() => setLimit(100)}
          className="self-center text-label font-semibold text-accent hover:underline"
        >
          Show more people
        </button>
      ) : null}
    </div>
  );
}

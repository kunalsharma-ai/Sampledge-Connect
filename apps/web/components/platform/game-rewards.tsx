'use client';
import * as React from 'react';
import { CalendarClock, Plus, Save, Trash2, Trophy } from 'lucide-react';
import {
  HUB_GAMES,
  REWARD_DIFFICULTIES,
  ruleFor,
  hubGameTitle,
  type GameRewardConfig,
  type GameRewardConfigView,
  type GameOwnRule,
  DIFFICULTY_LABELS,
  type RewardDifficulty,
} from '@sampledge/contracts';
import { Badge, Button, Input, StateView, cn, useToast, LogoLoader } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorText, usePlatformChange } from './api';

const DIFF: Record<RewardDifficulty, string> = DIFFICULTY_LABELS;

function Num({
  value,
  onChange,
  min = 0,
  max = 1000,
  label,
  nullable,
  disabled,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  label: string;
  nullable?: boolean;
  disabled?: boolean;
}) {
  return (
    <input
      aria-label={label}
      title={label}
      inputMode="numeric"
      disabled={disabled}
      value={value ?? ''}
      placeholder={nullable ? '–' : '0'}
      onChange={(e) => {
        const v = e.target.value.trim();
        if (!v && nullable) return onChange(null);
        const n = Math.round(Number(v));
        if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
      }}
      className="h-8 w-16 rounded-md border border-border bg-surface-sunken px-2 text-right text-label tabular-nums disabled:opacity-50"
    />
  );
}

/**
 * Console → Features & modules → Game rewards (docs/games-hub.md → Rewards): points every game
 * pays per difficulty, bonuses, the daily cap and bonus events. Saving makes a new version from
 * a start date; games finished earlier keep the points they earned.
 */
export function GameRewardsTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<GameRewardConfigView | null>(null);
  const [draft, setDraft] = React.useState<GameRewardConfig | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [from, setFrom] = React.useState('');
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [filter, setFilter] = React.useState('');
  const req = React.useCallback(
    async <T,>(method: string, body?: unknown) =>
      apiRequest<T>(method, '/v1/platform/game-rewards', { token: await getAccessToken(), body }),
    [getAccessToken],
  );
  const load = React.useCallback(async () => {
    try {
      const v = await req<GameRewardConfigView>('GET');
      setView(v);
      setDraft((d) => d ?? structuredClone(v.current.config));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [req]);
  React.useEffect(() => void load(), [load]);
  usePlatformChange(['games'], () => void load());

  if (error)
    return (
      <StateView
        state="error"
        title="Couldn’t load game rewards"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!view || !draft) return <LogoLoader label="Loading…" />;

  const own = (id: string): GameOwnRule => draft.games[id] ?? { enabled: true, sharePct: 100 };
  const setOwn = (id: string, x: Partial<GameOwnRule>) =>
    setDraft({ ...draft, games: { ...draft.games, [id]: { ...own(id), ...x } } });
  const all = draft.defaults;
  const setAll = (x: Partial<typeof all>) => setDraft({ ...draft, defaults: { ...all, ...x } });
  const dirty = JSON.stringify(draft) !== JSON.stringify(view.current.config);

  const save = async () => {
    setBusy(true);
    try {
      const v = await req<GameRewardConfigView>('PUT', {
        config: draft,
        ...(from ? { effectiveFrom: new Date(from).toISOString() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setView(v);
      setDraft(structuredClone(v.current.config));
      setFrom('');
      setNote('');
      toast({
        title: from
          ? 'Saved. The new rules start on the date you picked.'
          : 'Saved. New games use these rules now.',
      });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const games = HUB_GAMES.filter(
    (g) => !filter || g.title.toLowerCase().includes(filter.toLowerCase()),
  );
  const reportTotal = view.report.reduce((s, r) => s + r.points, 0);

  return (
    <div className="flex flex-col gap-5" data-testid="game-rewards-console">
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2 text-title font-semibold">
          <Trophy className="size-5 text-accent" /> Game rewards
        </div>
        <p className="mt-1 text-body text-text-muted">
          What a win pays: the level × how well it was played. Losing, skipping and quitting pay
          nothing. MADP shows the same rules with a simulator. Every change is a new version with a
          start date, so SampCoins already earned never change. Applies to every workspace.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="text-left text-label">
            <thead className="text-meta text-text-subtle">
              <tr>
                <th className="py-1 pr-3">Every game</th>
                {REWARD_DIFFICULTIES.map((d) => (
                  <th key={d} className="px-2 py-1">
                    {DIFF[d]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['base', 'SampCoins for the level', 0, 1000],
                  ['maxPct', 'A perfect win pays, %', 100, 300],
                ] as const
              ).map(([k, title, min, max]) => (
                <tr key={k}>
                  <th className="py-1 pr-3 font-medium">{title}</th>
                  {REWARD_DIFFICULTIES.map((d) => (
                    <td key={d} className="px-2 py-1">
                      <Num
                        label={`${title}, ${DIFF[d]}`}
                        value={all[k][d]}
                        min={min}
                        max={max}
                        onChange={(v) => setAll({ [k]: { ...all[k], [d]: v ?? min } })}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-label">
          <label className="flex items-center gap-2">
            Most a day
            <Num
              label="Most a day"
              value={draft.dailyCap}
              min={10}
              max={100000}
              onChange={(v) => setDraft({ ...draft, dailyCap: v ?? 10 })}
            />
          </label>
          <label className="flex items-center gap-2">
            Most a week
            <Num
              label="Most a week"
              value={draft.weeklyCap}
              min={10}
              max={500000}
              onChange={(v) => setDraft({ ...draft, weeklyCap: v ?? 10 })}
            />
          </label>
          <label className="flex items-center gap-2">
            Same level in 24 h: full pay, times
            <Num
              label="Same level in 24 h: full pay, times"
              value={draft.fullWins}
              min={1}
              max={100}
              onChange={(v) => setDraft({ ...draft, fullWins: v ?? 1 })}
            />
          </label>
          <label className="flex items-center gap-2">
            Then half, times
            <Num
              label="Then half, times"
              value={draft.halfWins}
              min={0}
              max={100}
              onChange={(v) => setDraft({ ...draft, halfWins: v ?? 0 })}
            />
          </label>
          <label className="flex items-center gap-2">
            Paid matches of the same players in 24 h
            <Num
              label="Paid matches of the same players in 24 h"
              value={draft.groupMatches}
              min={1}
              max={100}
              onChange={(v) => setDraft({ ...draft, groupMatches: v ?? 1 })}
            />
          </label>
          <label className="flex items-center gap-2">
            Pass mark, % right
            <Num
              label="Pass mark, % right"
              value={all.minAccuracyPct}
              min={0}
              max={100}
              onChange={(v) => setAll({ minAccuracyPct: v ?? 0 })}
            />
          </label>
          <label className="flex items-center gap-2">
            A win that only just passed pays, %
            <Num
              label="A win that only just passed pays, %"
              value={all.minPct}
              min={0}
              max={100}
              onChange={(v) => setAll({ minPct: v ?? 0 })}
            />
          </label>
          <label className="flex items-center gap-2">
            Of that range, time counts, %
            <Num
              label="Of that range, time counts, %"
              value={all.timeSharePct}
              min={0}
              max={100}
              onChange={(v) => setAll({ timeSharePct: v ?? 0 })}
            />
          </label>
          <label className="flex items-center gap-2">
            Extra for beating people, %
            <Num
              label="Extra for beating people, %"
              value={all.winBonusPct}
              min={0}
              max={200}
              onChange={(v) => setAll({ winBonusPct: v ?? 0 })}
            />
          </label>
          <label className="flex items-center gap-2">
            A draw pays, %
            <Num
              label="A draw pays, %"
              value={all.partialPct}
              min={0}
              max={100}
              onChange={(v) => setAll({ partialPct: v ?? 0 })}
            />
          </label>
          <span className="text-meta text-text-muted">
            {Date.parse(view.current.effectiveFrom) > 0
              ? `Current rules since ${new Date(view.current.effectiveFrom).toLocaleString()}${
                  view.current.createdByName ? ` by ${view.current.createdByName}` : ''
                }`
              : 'Built-in default rules (not changed yet)'}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
        <div className="flex items-center gap-2 border-b border-border p-3">
          <Input
            placeholder="Find a game"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="h-9 w-56"
          />
          <span className="text-meta text-text-muted">
            Of the level’s SampCoins, in percent · clock in seconds (empty = no clock)
          </span>
        </div>
        <table className="w-full min-w-[980px] text-left text-label">
          <thead className="text-meta uppercase tracking-wide text-text-subtle">
            <tr className="border-b border-border">
              <th className="px-3 py-2">Game</th>
              <th className="px-2 py-2">On</th>
              <th className="px-2 py-2">Pays %</th>
              {REWARD_DIFFICULTIES.map((d) => (
                <th key={d} className="px-2 py-2">
                  {DIFF[d]}: secs
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {games.map((g) => {
              const r = own(g.id);
              const clock = ruleFor(draft, g.id).timeLimitSec;
              return (
                <tr
                  key={g.id}
                  className={cn('border-b border-border last:border-0', !r.enabled && 'opacity-60')}
                >
                  <td className="px-3 py-1.5 font-medium">
                    {g.emoji} {g.title}
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="checkbox"
                      aria-label={`${g.title} pays SampCoins`}
                      checked={r.enabled}
                      onChange={(e) => setOwn(g.id, { enabled: e.target.checked })}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <Num
                      label={`${g.title} pays, percent`}
                      value={r.sharePct}
                      max={300}
                      onChange={(v) => setOwn(g.id, { sharePct: v ?? 0 })}
                    />
                  </td>
                  {REWARD_DIFFICULTIES.map((d) => (
                    <td key={d} className="px-2 py-1.5">
                      <Num
                        label={`${g.title} ${DIFF[d]} clock`}
                        value={clock[d]}
                        nullable
                        min={10}
                        max={86_400}
                        onChange={(v) => setOwn(g.id, { timeLimitSec: { ...clock, [d]: v } })}
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-label font-semibold">Bonus events</div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              setDraft({
                ...draft,
                events: [
                  ...draft.events,
                  {
                    id: `event-${Date.now().toString(36)}`,
                    title: 'Double SampCoins weekend',
                    multiplierPct: 200,
                    from: new Date().toISOString(),
                    to: new Date(Date.now() + 2 * 86_400_000).toISOString(),
                    games: [],
                    enabled: true,
                  },
                ],
              })
            }
          >
            <Plus /> Add event
          </Button>
        </div>
        {!draft.events.length ? (
          <div className="text-meta text-text-muted">
            No events. Events multiply the SampCoins of the games they cover between two dates.
          </div>
        ) : null}
        {draft.events.map((e, i) => {
          const set = (p: Partial<typeof e>) =>
            setDraft({
              ...draft,
              events: draft.events.map((x, j) => (j === i ? { ...x, ...p } : x)),
            });
          return (
            <div
              key={e.id}
              className="flex flex-wrap items-center gap-2 border-t border-border py-2 first:border-0"
            >
              <input
                type="checkbox"
                aria-label="Event on"
                checked={e.enabled}
                onChange={(x) => set({ enabled: x.target.checked })}
              />
              <Input
                value={e.title}
                onChange={(x) => set({ title: x.target.value })}
                className="h-8 w-56"
                aria-label="Event name"
              />
              <span className="text-meta">×%</span>
              <Num
                label="Multiplier %"
                value={e.multiplierPct}
                min={100}
                max={300}
                onChange={(v) => set({ multiplierPct: v ?? 100 })}
              />
              <input
                type="datetime-local"
                aria-label="From"
                value={e.from.slice(0, 16)}
                onChange={(x) =>
                  x.target.value && set({ from: new Date(x.target.value).toISOString() })
                }
                className="h-8 rounded-md border border-border bg-surface-sunken px-2 text-label"
              />
              <span className="text-meta">to</span>
              <input
                type="datetime-local"
                aria-label="To"
                value={e.to.slice(0, 16)}
                onChange={(x) =>
                  x.target.value && set({ to: new Date(x.target.value).toISOString() })
                }
                className="h-8 rounded-md border border-border bg-surface-sunken px-2 text-label"
              />
              <select
                aria-label="Games"
                value={e.games[0] ?? ''}
                onChange={(x) => set({ games: x.target.value ? [x.target.value] : [] })}
                className="h-8 rounded-md border border-border bg-surface-sunken px-2 text-label"
              >
                <option value="">All games</option>
                {HUB_GAMES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Remove event"
                onClick={() =>
                  setDraft({ ...draft, events: draft.events.filter((_, j) => j !== i) })
                }
                className="rounded p-1 text-text-muted hover:text-danger"
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4">
        <label className="flex flex-col gap-1 text-label">
          Start
          <input
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="h-9 rounded-md border border-border bg-surface-sunken px-2"
          />
          <span className="text-meta text-text-muted">Empty = now</span>
        </label>
        <label className="flex flex-1 flex-col gap-1 text-label">
          Note for the change log
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Why the change"
          />
        </label>
        <Button
          variant="secondary"
          disabled={!dirty || busy}
          onClick={() => setDraft(structuredClone(view.current.config))}
        >
          Undo changes
        </Button>
        <Button
          loading={busy}
          disabled={!online || !dirty || busy}
          onClick={() => void save()}
          data-testid="save-game-rewards"
        >
          <Save /> Save as new version
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="mb-2 flex items-center gap-2 text-label font-semibold">
            <CalendarClock className="size-4" /> Versions
          </div>
          {[
            ...view.upcoming.map((v) => ({ v, tag: 'Upcoming' })),
            { v: view.current, tag: 'In force' },
            ...view.history
              .filter((h) => h.id !== view.current.id)
              .map((v) => ({ v, tag: 'Earlier' })),
          ]
            .slice(0, 12)
            .map(({ v, tag }) => (
              <div
                key={v.id + tag}
                className="flex items-center gap-2 border-t border-border py-1.5 text-body first:border-0"
              >
                <Badge
                  tone={tag === 'In force' ? 'success' : tag === 'Upcoming' ? 'accent' : 'neutral'}
                >
                  {tag}
                </Badge>
                <span className="flex-1 truncate">{v.note ?? 'No note'}</span>
                <span className="text-meta text-text-muted">
                  {new Date(v.effectiveFrom).toLocaleString()}
                  {v.createdByName ? ` · ${v.createdByName}` : ''}
                </span>
              </div>
            ))}
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="mb-2 text-label font-semibold">
            SampCoins paid in the last 30 days ({reportTotal})
          </div>
          {!view.report.length ? (
            <div className="text-meta text-text-muted">No finished games yet.</div>
          ) : null}
          <div className="max-h-72 overflow-y-auto">
            {view.report.map((r) => (
              <div
                key={`${r.game}:${r.difficulty}`}
                className="flex items-center gap-2 border-t border-border py-1.5 text-body first:border-0"
              >
                <span className="flex-1 truncate">
                  {hubGameTitle(r.game)}
                  {r.difficulty ? ` · ${r.difficulty}` : ''}
                </span>
                <span className="text-meta text-text-muted">{r.games} games</span>
                <span className="w-16 text-right font-semibold tabular-nums">{r.points}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

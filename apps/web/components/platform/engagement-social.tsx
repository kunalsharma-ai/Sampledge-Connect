'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import {
  AUDIENCE_INFO,
  STREAK_AUDIENCES,
  STREAK_KINDS,
  streakInfo,
  type AchievementCategory,
  type AchievementReport,
  type EngagementConfig,
  type StreakAudience,
  type StreakId,
  type StreakSocialConfig,
  RANKING_SWITCHES,
  RANKING_SWITCH_LABELS,
} from '@sampledge/contracts';
import { Badge, Button, Input, Switch, cn, useToast, LogoLoader } from '@sampledge/ui';
import { errorText } from './api';
import { Line, Num, Title, box, field, type P } from './engagement-ui';

/** The social side of Streaks & rewards in the Console (docs/streaks.md → StreakSphere). */

const SWITCHES: {
  id: Exclude<keyof StreakSocialConfig, 'defaultVisibility'>;
  title: string;
  body: string;
}[] = [
  {
    id: 'visible',
    title: 'Achievements visible to other people',
    body: 'Off: everyone sees only their own streaks, badges and level.',
  },
  { id: 'feed', title: 'StreakSphere feed', body: 'New milestones, badges and levels as posts.' },
  {
    id: 'reactions',
    title: 'Reactions',
    body: 'On Fire, Champion, Applause, Impressive, Amazing, Legendary.',
  },
  {
    id: 'comments',
    title: 'Comments and congratulations',
    body: 'Short messages under an achievement.',
  },
  {
    id: 'duels',
    title: 'Challenging another person',
    body: 'Two people keep a streak for 7, 14 or 30 days.',
  },
  {
    id: 'compare',
    title: 'Comparing',
    body: 'Side by side, from what both people let each other see.',
  },
  {
    id: 'tracking',
    title: 'Tracking someone',
    body: 'News about one person’s visible achievements.',
  },
  {
    id: 'news',
    title: 'News about connections',
    body: 'Notifications when a connection reaches a big milestone.',
  },
];

export function SocialPane({ draft, change }: P) {
  const s = draft.social;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className={box}>
        <Title hint="Turning something off hides it for everyone at once. Nothing is deleted.">
          What people can do
        </Title>
        {SWITCHES.map((w) => (
          <Line key={w.id} title={w.title} body={w.body}>
            <Switch
              label={w.title}
              checked={s[w.id]}
              disabled={w.id !== 'visible' && !s.visible}
              onChange={(v) => change((c) => void (c.social[w.id] = v))}
            />
          </Line>
        ))}
      </div>
      <div className="flex flex-col gap-4">
        <div className={box}>
          <Title hint="For everyone who never chose. Somebody’s own choice always wins, and a workspace can keep achievements inside the company.">
            Who sees achievements
          </Title>
          <select
            aria-label="Default visibility"
            className={cn(field, 'w-full')}
            value={s.defaultVisibility}
            onChange={(e) =>
              change((c) => void (c.social.defaultVisibility = e.target.value as StreakAudience))
            }
          >
            {STREAK_AUDIENCES.map((a) => (
              <option key={a} value={a}>
                {AUDIENCE_INFO[a].label}: {AUDIENCE_INFO[a].inline}
              </option>
            ))}
          </select>
        </div>
        <div className={box}>
          <Title hint="Everybody is scored by the same rules.">Leaderboards</Title>
          <Line title="Leaderboards">
            <Switch
              label="Leaderboards"
              checked={draft.boards.enabled}
              onChange={(v) => change((c) => void (c.boards.enabled = v))}
            />
          </Line>
          <Line
            title="Boards with everyone on SampConnect"
            body="Global top 10, weekly, monthly, all-time and category champions."
          >
            <Switch
              label="Boards with everyone on SampConnect"
              checked={draft.boards.everyone}
              disabled={!draft.boards.enabled}
              onChange={(v) => change((c) => void (c.boards.everyone = v))}
            />
          </Line>
          {/* The Rankings page and its cards (docs/rankings.md → Switches). */}
          {RANKING_SWITCHES.map((x) => (
            <Line key={x} title={RANKING_SWITCH_LABELS[x]}>
              <Switch
                label={RANKING_SWITCH_LABELS[x]}
                checked={!draft.boards.off.includes(x)}
                disabled={!draft.boards.enabled}
                onChange={(on) =>
                  change(
                    (c) =>
                      void (c.boards.off = on
                        ? c.boards.off.filter((y) => y !== x)
                        : [...c.boards.off, x]),
                  )
                }
              />
            </Line>
          ))}
          <Line title="Lowest score shown">
            <Num
              label="Lowest score shown"
              value={draft.boards.minScore}
              min={1}
              onChange={(v) => change((c) => void (c.boards.minScore = v))}
            />
          </Line>
        </div>
      </div>
    </div>
  );
}

/** What the server tracks and can verify. */
const TRACKED: StreakId[] = ['overall', ...STREAK_KINDS];

/** An id nobody uses yet. */
const freshId = (prefix: string, used: string[]) => {
  let n = used.length + 1;
  while (used.includes(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
};

export function CategoriesPane({ draft, change }: P) {
  const list = draft.categories;
  const edit = (i: number, f: (c: AchievementCategory) => void) =>
    change((c: EngagementConfig) => f(c.categories[i]!));
  const move = (i: number, by: number) =>
    change((c) => {
      const [x] = c.categories.splice(i, 1);
      c.categories.splice(i + by, 0, x!);
    });
  return (
    <div className={box}>
      <div className="flex items-start justify-between gap-3">
        <Title hint="Shown in this order. Each one is measured by activities the server verifies; without one it can’t be switched on. Badges already earned stay.">
          Achievement categories
        </Title>
        <Button
          size="sm"
          variant="secondary"
          disabled={list.length >= 30}
          onClick={() =>
            change(
              (c) =>
                void c.categories.push({
                  id: freshId(
                    'category',
                    c.categories.map((x) => x.id),
                  ),
                  label: 'New category',
                  area: 'What it is about',
                  description: '',
                  emoji: '⭐',
                  color: '#f59e0b',
                  sources: [],
                  badgeDays: 7,
                  enabled: false,
                }),
            )
          }
        >
          <Plus /> Add category
        </Button>
      </div>
      {list.map((c, i) => (
        <div
          key={c.id}
          data-testid="category-row"
          className="border-t border-border py-3 first-of-type:border-0"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="flex size-10 items-center justify-center rounded-full text-xl"
              style={{ background: `${c.color}26` }}
            >
              {c.emoji}
            </span>
            <Input
              aria-label="Category name"
              className="h-9 w-48"
              value={c.label}
              maxLength={60}
              onChange={(e) => edit(i, (x) => void (x.label = e.target.value))}
            />
            <Input
              aria-label="What it is about"
              className="h-9 min-w-40 flex-1"
              value={c.area}
              maxLength={60}
              onChange={(e) => edit(i, (x) => void (x.area = e.target.value))}
            />
            <Input
              aria-label="Emoji"
              className="h-9 w-16 text-center"
              value={c.emoji}
              maxLength={12}
              onChange={(e) => edit(i, (x) => void (x.emoji = e.target.value))}
            />
            <input
              type="color"
              aria-label="Colour"
              value={c.color}
              onChange={(e) => edit(i, (x) => void (x.color = e.target.value))}
              className="h-9 w-12 rounded-md border border-border bg-surface-sunken p-1"
            />
            <Num
              label="Days for the badge"
              value={c.badgeDays}
              min={2}
              max={365}
              onChange={(v) => edit(i, (x) => void (x.badgeDays = v))}
            />
            <span className="text-meta text-text-muted">days for the badge</span>
            <Switch
              label={`${c.label} on`}
              checked={c.enabled}
              disabled={!c.sources.length}
              onChange={(v) => edit(i, (x) => void (x.enabled = v))}
            />
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Move ${c.label} up`}
              disabled={i === 0}
              onClick={() => move(i, -1)}
            >
              <ArrowUp className="size-4" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Move ${c.label} down`}
              disabled={i === list.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown className="size-4" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Remove ${c.label}`}
              onClick={() => change((x) => void x.categories.splice(i, 1))}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
          <Input
            aria-label="Description"
            className="mt-2 h-9"
            placeholder="Description"
            value={c.description}
            maxLength={200}
            onChange={(e) => edit(i, (x) => void (x.description = e.target.value))}
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-meta text-text-muted">Measured by</span>
            {TRACKED.map((id) => {
              const on = c.sources.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    edit(i, (x) => {
                      x.sources = on ? x.sources.filter((s) => s !== id) : [...x.sources, id];
                      if (!x.sources.length) x.enabled = false;
                    })
                  }
                  className={cn(
                    'rounded-full px-2.5 py-1 text-meta font-semibold',
                    on ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-text-muted',
                  )}
                >
                  {streakInfo(id).emoji} {streakInfo(id).title}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function LevelsPane({ draft, change }: P) {
  return (
    <div className={box}>
      <div className="flex items-start justify-between gap-3">
        <Title hint="The title people carry, by SampCoins level (1 to 50). One must start at level 1. Spending SampCoins never lowers a level.">
          Recognition levels
        </Title>
        <Button
          size="sm"
          variant="secondary"
          disabled={draft.levels.length >= 20}
          onClick={() =>
            change(
              (c) =>
                void c.levels.push({
                  id: freshId(
                    'level',
                    c.levels.map((x) => x.id),
                  ),
                  title: 'New level',
                  emoji: '⭐',
                  color: '#f59e0b',
                  from: Math.min(50, Math.max(...c.levels.map((x) => x.from)) + 1),
                }),
            )
          }
        >
          <Plus /> Add level
        </Button>
      </div>
      {draft.levels.map((l, i) => (
        <div
          key={l.id}
          className="flex flex-wrap items-center gap-2 border-t border-border py-2 first-of-type:border-0"
        >
          <span
            className="flex size-10 items-center justify-center rounded-full text-xl"
            style={{ background: `${l.color}26` }}
          >
            {l.emoji}
          </span>
          <Input
            aria-label="Level name"
            className="h-9 min-w-40 flex-1"
            value={l.title}
            maxLength={60}
            onChange={(e) => change((c) => void (c.levels[i]!.title = e.target.value))}
          />
          <span className="text-meta text-text-muted">from level</span>
          <Num
            label="From level"
            value={l.from}
            min={1}
            max={50}
            onChange={(v) => change((c) => void (c.levels[i]!.from = v))}
          />
          <Input
            aria-label="Emoji"
            className="h-9 w-16 text-center"
            value={l.emoji}
            maxLength={12}
            onChange={(e) => change((c) => void (c.levels[i]!.emoji = e.target.value))}
          />
          <input
            type="color"
            aria-label="Colour"
            value={l.color}
            onChange={(e) => change((c) => void (c.levels[i]!.color = e.target.value))}
            className="h-9 w-12 rounded-md border border-border bg-surface-sunken p-1"
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Remove ${l.title}`}
            disabled={draft.levels.length <= 1}
            onClick={() => change((c) => void c.levels.splice(i, 1))}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}

const REASON = { fake: 'Not real', spam: 'Spam', offensive: 'Offensive', other: 'Something else' };

export function ReportsPane({
  req,
  online,
}: {
  req: <T>(method: string, path?: string, body?: unknown) => Promise<T>;
  online: boolean;
}) {
  const { toast } = useToast();
  const [rows, setRows] = React.useState<AchievementReport[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    req<AchievementReport[]>('GET', '/reports').then(setRows, (e) => setError(errorText(e)));
  }, [req]);
  const decide = async (r: AchievementReport, action: 'hide' | 'keep' | 'restore') => {
    setBusy(true);
    try {
      setRows(await req('POST', `/reports/${r.id}`, { target: r.target, action }));
      toast({ tone: 'success', title: 'Saved and written to the audit log' });
    } catch (e) {
      toast({ tone: 'danger', title: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={box} data-testid="achievement-reports">
      <Title hint="Achievements and comments people reported. Hiding one never takes away the streak or SampCoins behind it.">
        Reported posts
      </Title>
      {error ? <p className="text-meta text-danger">{error}</p> : null}
      {!rows && !error ? <LogoLoader label="Loading…" size="sm" row /> : null}
      {rows && !rows.length ? (
        <p className="text-meta text-text-muted">Nothing has been reported.</p>
      ) : null}
      {rows?.map((r) => (
        <div
          key={`${r.target}:${r.id}`}
          className="flex flex-wrap items-center gap-3 border-t border-border py-3 first-of-type:border-0"
        >
          <div className="min-w-0 flex-1">
            <p className="text-label text-text">
              <b>{r.person.name}</b>{' '}
              <span className="text-text-muted">
                {r.person.detail} · {r.target === 'post' ? 'achievement' : 'comment'}
              </span>
            </p>
            <p className="break-words text-body text-text">{r.text}</p>
            <p className="text-meta text-text-muted">
              {r.reports
                .map((x) => `${REASON[x.reason]}${x.note ? `: “${x.note}”` : ''}`)
                .join(' · ')}
            </p>
          </div>
          {r.hidden ? (
            <>
              <Badge tone="warning">Hidden</Badge>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !online}
                onClick={() => void decide(r, 'restore')}
              >
                Show again
              </Button>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="danger"
                disabled={busy || !online}
                onClick={() => void decide(r, 'hide')}
              >
                Hide
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy || !online}
                onClick={() => void decide(r, 'keep')}
              >
                Keep
              </Button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

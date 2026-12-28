'use client';
import * as React from 'react';
import { Award, Medal, Plus, Sparkles, Trash2, Trophy } from 'lucide-react';
import {
  HUB_BADGES_MAX,
  HUB_BOARD_PERIODS,
  HUB_POINTS,
  hubDid,
  uuidv7,
  type HubBadgeDef,
  type HubBoard,
  type HubBoardPeriod,
  type HubBoardRow,
  type HubEarnedBadge,
  type HubHighlights,
  type HubPointId,
} from '@sampledge/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  Input,
  PersonLink,
  StateView,
  Switch,
  cn,
} from '@sampledge/ui';
import { useHubActions, useHubRead } from '@/lib/community-hub';
import { useEngine } from '@/lib/engine';
import { ConfirmDialog } from '../games/confirm-dialog';
import { PeoplePicker, selectClass } from '../workspace/work-ui';
import { Field } from './hub-channel-form';
import type { HubFrame } from './hub-feed';
import { HubPostCard } from './hub-post-card';
import { CARD, ChannelIcon, HubEmpty, PersonFace, count, useRun } from './hub-ui';

const TABS = [
  ['board', 'Leaderboard'],
  ['week', 'This week'],
  ['rules', 'Points and badges'],
] as const;
const num = (n: number) => n.toLocaleString();

export function PillTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: readonly (readonly [T, string])[];
  value: T;
  onChange: (t: T) => void;
}) {
  return (
    <div role="tablist" aria-label={label} className="scroll-fade-x flex gap-1.5 overflow-x-auto">
      {tabs.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={cn(
            'h-9 shrink-0 rounded-full border px-3.5 text-label',
            value === id
              ? 'border-accent bg-accent text-accent-fg'
              : 'border-border bg-surface text-text-muted hover:text-text',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Who takes part, the week in short, and how points and badges work here. */
export function LeaderboardSection({
  frame,
  title,
  onSaved,
}: {
  frame: HubFrame;
  title: string;
  onSaved: () => void;
}) {
  const [tab, setTab] = React.useState<(typeof TABS)[number][0]>('board');
  return (
    <section className="space-y-4" data-testid="hub-leaderboard">
      <div>
        <h2 className="text-h2 text-text">{title}</h2>
        <p className="text-label font-normal text-text-muted">
          Thanks to everyone who shares, answers and helps.
        </p>
      </div>
      <PillTabs label={title} tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'board' ? (
        <Board frame={frame} />
      ) : tab === 'week' ? (
        <Week frame={frame} />
      ) : frame.home.manager ? (
        <Editor frame={frame} onSaved={onSaved} />
      ) : (
        <HowItWorks frame={frame} />
      )}
    </section>
  );
}

function Badges({
  list,
  onPick,
}: {
  list: HubEarnedBadge[];
  onPick?: (b: HubEarnedBadge) => void;
}) {
  if (!list.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((b) => {
        const why = [b.name, b.note || b.about, b.byName && `from ${b.byName}`]
          .filter(Boolean)
          .join(', ');
        const look =
          'inline-flex min-h-6 items-center gap-1 rounded-full bg-surface-raised px-2 text-meta text-text';
        return onPick && b.byName ? (
          <button
            key={b.badgeId}
            type="button"
            title={why}
            aria-label={`${why}. Take it back`}
            onClick={() => onPick(b)}
            className={cn(look, 'hover:bg-accent-soft')}
          >
            <span aria-hidden>{b.emoji}</span> {b.name}
          </button>
        ) : (
          <span key={b.badgeId} title={why} className={look}>
            <span aria-hidden>{b.emoji}</span> {b.name}
          </span>
        );
      })}
    </span>
  );
}

/** What the points came from, in words. */
const didText = (row: HubBoardRow) =>
  HUB_POINTS.filter((p) => row.did[p.id])
    .map((p) => hubDid(p.id, row.did[p.id]))
    .join(' · ');

function Board({ frame }: { frame: HubFrame }) {
  const act = useHubActions();
  const run = useRun();
  const { home } = frame;
  const [period, setPeriod] = React.useState<HubBoardPeriod>('month');
  const [channelId, setChannelId] = React.useState('');
  const [giving, setGiving] = React.useState(false);
  const [back, setBack] = React.useState<{ row: HubBoardRow; badge: HubEarnedBadge } | null>(null);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const {
    data: b,
    error,
    refresh,
  } = useHubRead<HubBoard>(
    `/board?${new URLSearchParams({ period, tz, ...(channelId ? { channelId } : {}) }).toString()}`,
    ['badges', 'settings', 'list'],
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Period"
          className={cn(selectClass, 'w-auto')}
          value={period}
          onChange={(e) => setPeriod(e.target.value as HubBoardPeriod)}
        >
          {HUB_BOARD_PERIODS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Channel"
          className={cn(selectClass, 'w-auto max-w-56')}
          value={channelId}
          onChange={(e) => setChannelId(e.target.value)}
        >
          <option value="">Whole company</option>
          {home.channels
            .filter((c) => !c.archived)
            .map((c) => (
              <option key={c.channelId} value={c.channelId}>
                {c.name}
              </option>
            ))}
        </select>
        {b?.canGive && b.badges.some((x) => !x.metric) ? (
          <Button className="ml-auto" onClick={() => setGiving(true)}>
            <Award /> Give a badge
          </Button>
        ) : null}
      </div>
      {!b ? (
        <StateView
          state={error ? 'error' : 'loading'}
          title={error ? 'Couldn’t count the points' : 'Counting the points'}
          description={error?.message}
          action={error ? <Button onClick={() => void refresh()}>Try again</Button> : undefined}
        />
      ) : (
        <>
          <div
            className={cn(CARD, 'flex flex-wrap items-center gap-4 p-4')}
            data-testid="hub-my-points"
          >
            <PersonFace person={b.me.person} />
            <div className="min-w-0 flex-1">
              <p className="text-label text-text">
                You have {count(b.me.points, 'point')}
                {b.me.rank ? `, place ${b.me.rank} of ${b.people}` : ''}
              </p>
              <p className="text-meta text-text-subtle">
                {didText(b.me) ||
                  'Post, comment or react in an open channel to get your first points.'}
              </p>
              <div className="mt-1.5 empty:hidden">
                <Badges list={b.me.badges} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-meta text-text-muted">
              Show me to others
              <Switch
                checked={!b.hidden}
                label="Show me to others on the leaderboard"
                onChange={(on) =>
                  void run(
                    act.boardMe(!on).then(() => refresh()),
                    'Couldn’t change that',
                  )
                }
              />
            </label>
          </div>
          {b.rows.length ? (
            <ol className={cn(CARD, 'divide-y divide-border overflow-hidden')}>
              {b.rows.map((r) => (
                <li
                  key={r.person.userId}
                  className={cn(
                    'flex items-start gap-3 px-4 py-3',
                    r.person.userId === b.me.person.userId && 'bg-surface-raised',
                  )}
                >
                  <Place rank={r.rank} />
                  <PersonFace person={r.person} />
                  <div className="min-w-0 flex-1">
                    <PersonLink
                      userId={r.person.userId}
                      name={r.person.name}
                      className="block truncate text-label text-text"
                    />
                    <p className="text-meta text-text-subtle">{didText(r)}</p>
                    <div className="mt-1.5 empty:hidden">
                      <Badges
                        list={r.badges}
                        onPick={
                          b.canGive && r.person.userId !== b.me.person.userId
                            ? (badge) => setBack({ row: r, badge })
                            : undefined
                        }
                      />
                    </div>
                  </div>
                  <span className="shrink-0 text-right text-h3 tabular-nums text-text">
                    {num(r.points)}
                    <span className="block text-meta font-normal text-text-subtle">points</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <HubEmpty
              icon={Trophy}
              title="No points in this period yet"
              text="Posts, comments, reactions, ideas and votes in open channels give points."
            />
          )}
        </>
      )}
      {giving && b ? (
        <GiveBadge
          badges={b.badges.filter((x) => !x.metric)}
          me={home.me.userId}
          onClose={() => setGiving(false)}
        />
      ) : null}
      <ConfirmDialog
        open={!!back}
        title={`Take back “${back?.badge.name ?? ''}”?`}
        description={`${back?.row.person.name ?? ''} loses this badge. Only who gave it and people who manage the hub can do this.`}
        confirm="Take it back"
        tone="danger"
        onClose={() => setBack(null)}
        onConfirm={async () => {
          const { row, badge } = back!;
          const ok = await run(
            act.takeBadge(row.person.userId, badge.badgeId).then(() => refresh()),
            'Couldn’t take it back',
            'Taken back',
          );
          if (ok) setBack(null);
        }}
      />
    </>
  );
}

function Place({ rank }: { rank: number }) {
  return (
    <span
      className={cn(
        'mt-1 flex size-8 shrink-0 items-center justify-center rounded-full text-label tabular-nums',
        rank === 1
          ? 'bg-[#FACC15] text-[#422006]'
          : rank === 2
            ? 'bg-[#CBD5E1] text-[#0F172A]'
            : rank === 3
              ? 'bg-[#FDBA74] text-[#431407]'
              : 'bg-surface-raised text-text-muted',
      )}
    >
      {rank}
    </span>
  );
}

function GiveBadge({
  badges,
  me,
  onClose,
}: {
  badges: HubBadgeDef[];
  me: string;
  onClose: () => void;
}) {
  const act = useHubActions();
  const run = useRun();
  const { directory } = useEngine();
  const [badgeId, setBadge] = React.useState(badges[0]?.id ?? '');
  const [to, setTo] = React.useState<string[]>([]);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Give a badge"
        description="They are told, and it shows on the leaderboard."
      >
        <div role="radiogroup" aria-label="Badge" className="mb-4 grid gap-2 sm:grid-cols-2">
          {badges.map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={badgeId === b.id}
              onClick={() => setBadge(b.id)}
              className={cn(
                'flex items-center gap-3 rounded-xl border p-3 text-left',
                badgeId === b.id ? 'border-accent bg-accent-soft' : 'border-border',
              )}
            >
              <span className="text-2xl" aria-hidden>
                {b.emoji}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-label text-text">{b.name}</span>
                <span className="block text-meta text-text-muted">{b.about}</span>
              </span>
            </button>
          ))}
        </div>
        <PeoplePicker
          candidates={[...directory.keys()].filter((id) => id !== me)}
          picked={to}
          onChange={(ids) => setTo(ids.slice(-1))}
          directory={directory}
          label="Who gets it"
        />
        <Input
          className="mt-3"
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          aria-label="Why"
          placeholder="Why they get it (optional)"
        />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!to.length || !badgeId}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const ok = await run(
                act.giveBadge({ badgeId, userId: to[0]!, note }),
                'Couldn’t give it',
                'Badge given',
              );
              setBusy(false);
              if (ok) onClose();
            }}
          >
            Give it
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Week({ frame }: { frame: HubFrame }) {
  const { data: h, error, refresh } = useHubRead<HubHighlights>('/highlights', ['list']);
  if (!h)
    return (
      <StateView
        state={error ? 'error' : 'loading'}
        title={error ? 'Couldn’t load the week' : 'Looking at the week'}
        description={error?.message}
        action={error ? <Button onClick={() => void refresh()}>Try again</Button> : undefined}
      />
    );
  if (!h.people)
    return (
      <HubEmpty
        icon={Sparkles}
        title="A quiet week"
        text="The best posts and the liveliest channels of the last seven days show here."
      />
    );
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(
          [
            ['People took part', h.people],
            ['Posts', h.posts],
            ['Comments', h.comments],
            ['Reactions', h.reactions],
          ] as const
        ).map(([label, n]) => (
          <div key={label} className={cn(CARD, 'p-3')}>
            <dt className="text-meta text-text-subtle">{label}</dt>
            <dd className="text-h2 tabular-nums text-text">{num(n)}</dd>
          </div>
        ))}
      </dl>
      {h.channels.length ? (
        <div className={cn(CARD, 'p-4')}>
          <h3 className="mb-2 text-label font-semibold text-text">Liveliest channels</h3>
          <ul className="space-y-2">
            {h.channels.map((c) => (
              <li key={c.channel.channelId} className="flex items-center gap-3">
                <ChannelIcon channel={c.channel} size={32} />
                <button
                  type="button"
                  className="min-h-6 min-w-0 truncate text-label text-text hover:underline"
                  onClick={() => frame.go({ view: 'channel', channelId: c.channel.channelId })}
                >
                  {c.channel.name}
                </button>
                <span className="ml-auto shrink-0 text-meta text-text-subtle">
                  {count(c.posts, 'post')} ·{' '}
                  {count(c.engagement, 'comment or reaction', 'comments and reactions')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {h.topPosts.length ? (
        <>
          <h3 className="text-h3 text-text">Posts of the week</h3>
          {h.topPosts.map((p) => (
            <HubPostCard
              key={p.postId}
              post={p}
              handlers={{
                go: frame.go,
                onChange: () => void refresh(),
                onEdit: (edit) => frame.compose({ edit }),
                onRepost: (repost) => frame.compose({ repost }),
              }}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}

const byItself = (b: HubBadgeDef) => {
  const p = HUB_POINTS.find((x) => x.id === b.metric);
  return p ? `Comes by itself after ${hubDid(p.id, b.count)}` : 'Given by people who run a channel';
};

function HowItWorks({ frame }: { frame: HubFrame }) {
  const r = frame.home.settings.recognition;
  return (
    <div className={cn(CARD, 'space-y-5 p-4 sm:p-6')}>
      <div>
        <h3 className="mb-2 text-h3 text-text">Points</h3>
        <dl className="divide-y divide-border">
          {HUB_POINTS.filter((p) => r.points[p.id]).map((p) => (
            <div key={p.id} className="flex justify-between gap-3 py-2 text-label font-normal">
              <dt className="text-text">{p.label}</dt>
              <dd className="tabular-nums text-text-muted">{r.points[p.id]}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-meta text-text-subtle">
          {r.dailyMax ? `Up to ${num(r.dailyMax)} points a day. ` : ''}What you do on your own posts
          doesn’t count, and neither does anything in private channels.
        </p>
      </div>
      <div>
        <h3 className="mb-2 text-h3 text-text">Badges</h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {r.badges.map((b) => (
            <li key={b.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
              <span className="text-2xl" aria-hidden>
                {b.emoji}
              </span>
              <span className="min-w-0">
                <span className="block text-label text-text">{b.name}</span>
                <span className="block text-meta text-text-subtle">{byItself(b)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** People who manage the hub choose the points and badges. */
function Editor({ frame, onSaved }: { frame: HubFrame; onSaved: () => void }) {
  const act = useHubActions();
  const run = useRun();
  const now = frame.home.settings;
  const [r, setR] = React.useState(now.recognition);
  const [busy, setBusy] = React.useState(false);
  const badge = (i: number, p: Partial<HubBadgeDef>) =>
    setR({ ...r, badges: r.badges.map((b, k) => (k === i ? { ...b, ...p } : b)) });
  const whole = (v: string, max: number) => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));
  return (
    <>
      <div className={cn(CARD, 'space-y-4 p-4 sm:p-6')}>
        <div>
          <h3 className="text-h3 text-text">Points</h3>
          <p className="text-label font-normal text-text-muted">
            0 means it gives no points. Changes count for every period, also past ones.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {HUB_POINTS.map((p) => (
            <label
              key={p.id}
              className="flex items-center justify-between gap-3 text-label text-text"
            >
              {p.label}
              <Input
                type="number"
                min={0}
                max={1000}
                className="w-24"
                value={r.points[p.id]}
                onChange={(e) =>
                  setR({ ...r, points: { ...r.points, [p.id]: whole(e.target.value, 1000) } })
                }
              />
            </label>
          ))}
        </div>
        <Field label="Most points in one day" hint="Keeps it fair. 0 means no limit.">
          <Input
            type="number"
            min={0}
            max={100000}
            className="max-w-40"
            value={r.dailyMax}
            onChange={(e) => setR({ ...r, dailyMax: whole(e.target.value, 100_000) })}
          />
        </Field>
      </div>
      <div className={cn(CARD, 'space-y-4 p-4 sm:p-6')}>
        <h3 className="text-h3 text-text">Badges</h3>
        {r.badges.map((b, i) => (
          <fieldset key={b.id} className="space-y-3 rounded-xl border border-border p-3">
            <legend className="sr-only">Badge {i + 1}</legend>
            <div className="flex gap-2">
              <Input
                className="w-16 text-center"
                value={b.emoji}
                maxLength={16}
                aria-label={`Emoji of badge ${i + 1}`}
                onChange={(e) => badge(i, { emoji: e.target.value })}
              />
              <Input
                value={b.name}
                maxLength={40}
                aria-label={`Name of badge ${i + 1}`}
                placeholder="Name"
                onChange={(e) => badge(i, { name: e.target.value })}
              />
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete badge ${b.name || i + 1}`}
                onClick={() => setR({ ...r, badges: r.badges.filter((_, k) => k !== i) })}
              >
                <Trash2 />
              </Button>
            </div>
            <Input
              value={b.about}
              maxLength={160}
              aria-label={`What badge ${i + 1} is for`}
              placeholder="What it is for"
              onChange={(e) => badge(i, { about: e.target.value })}
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                className={cn(selectClass, 'w-auto min-w-52 flex-1')}
                aria-label={`How people get badge ${i + 1}`}
                value={b.metric ?? ''}
                onChange={(e) => badge(i, { metric: (e.target.value as HubPointId) || null })}
              >
                <option value="">Given by people who run a channel</option>
                {HUB_POINTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    By itself, after this many {p.did}
                  </option>
                ))}
              </select>
              {b.metric ? (
                <Input
                  type="number"
                  min={1}
                  className="w-24"
                  aria-label={`How many for badge ${i + 1}`}
                  value={b.count}
                  onChange={(e) => badge(i, { count: Math.max(1, whole(e.target.value, 100_000)) })}
                />
              ) : null}
            </div>
          </fieldset>
        ))}
        {r.badges.length < HUB_BADGES_MAX ? (
          <Button
            variant="outline"
            onClick={() =>
              setR({
                ...r,
                badges: [
                  ...r.badges,
                  { id: uuidv7(), name: '', emoji: '🏅', about: '', metric: null, count: 1 },
                ],
              })
            }
          >
            <Plus /> Add a badge
          </Button>
        ) : null}
      </div>
      <Button
        loading={busy}
        onClick={async () => {
          setBusy(true);
          if (
            await run(
              act.saveSettings({ ...now, recognition: r }),
              'Couldn’t save the points and badges',
              'Saved',
            )
          )
            onSaved();
          setBusy(false);
        }}
      >
        <Medal /> Save
      </Button>
    </>
  );
}

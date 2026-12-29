'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import {
  ArrowLeft,
  Bell,
  Check,
  Clock,
  Download,
  Eye,
  Heart,
  MessageCircle,
  Play,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  LIVE_ANALYTICS_DAYS,
  liveAudienceLabel,
  liveCategoryLabel,
  liveCount,
  liveDuration,
  liveTopReactions,
  type LiveAnalytics,
  type LiveExplore,
  type LiveMinePage,
  type LiveReport,
  type LiveSetup,
  type LiveSummary,
  type LiveTotals,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, cn, useToast } from '@sampledge/ui';
import { liveError, useLiveApi, useLiveData } from '@/lib/live';
import { HBars, TrendChart } from '../insights/charts';
import { Tabs } from '../network/ui';
import { CARD } from './go-live';
import { AchievementDialog } from './live-achievement';
import { CoverBox, PastRow, Section, liveWhen, type LiveNav } from './live-cards';
import { MyReplays } from './live-replays';
import { END_REASON } from './live-stage';
import { LiveState, ReactionChips } from './live-ui';

export type MineTab = 'sessions' | 'analytics' | 'recordings' | 'watched';

export function MyLive({
  tab,
  onTab,
  nav,
  me,
  setup,
  onNotifications,
}: {
  tab: MineTab;
  onTab: (t: MineTab) => void;
  nav: LiveNav;
  me: string;
  setup: LiveSetup | null;
  onNotifications: () => void;
}) {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          value={tab}
          onChange={onTab}
          items={[
            { id: 'sessions', label: 'Broadcasts' },
            { id: 'analytics', label: 'Numbers' },
            { id: 'recordings', label: 'Recordings' },
            { id: 'watched', label: 'Watched' },
          ]}
        />
        <Button variant="ghost" size="sm" className="ms-auto" onClick={onNotifications}>
          <Bell /> Notifications
        </Button>
        <Button variant="secondary" size="sm" onClick={() => nav.creator(me)}>
          My creator page
        </Button>
      </div>
      {tab === 'sessions' ? (
        <Sessions nav={nav} />
      ) : tab === 'analytics' ? (
        <Analytics nav={nav} />
      ) : tab === 'watched' ? (
        <Watched nav={nav} />
      ) : (
        <MyReplays nav={nav} on={!!setup?.recording} />
      )}
    </div>
  );
}

/** What you watched, for you only; kept while "Keep what I watched" is on in Explore. */
function Watched({ nav }: { nav: LiveNav }) {
  const { data, error } = useLiveData<LiveExplore>('/explore');
  if (error && !data)
    return <LiveState kind="error" title="Couldn’t load this" description={error} />;
  if (!data)
    return <div className="h-48 animate-pulse rounded-2xl bg-surface-raised" role="status" />;
  if (!data.watched.length)
    return (
      <LiveState
        kind="empty"
        title="Nothing here yet"
        description={
          data.prefs.history
            ? 'Broadcasts you watched appear here once they are over. Only you see this.'
            : 'You switched this off in Explore, under My choices.'
        }
      />
    );
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
      {data.watched.map((p) => (
        <PastRow key={p.liveId} past={p} nav={nav} />
      ))}
    </ul>
  );
}

function Tiles({ items }: { items: [string, string, React.ReactNode?][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map(([label, value, note]) => (
        <div
          key={label}
          className="flex flex-col-reverse justify-end rounded-xl bg-surface-raised p-3"
        >
          <dt className="text-meta text-text-muted">
            {label}
            {note ? <span className="block text-text-subtle">{note}</span> : null}
          </dt>
          <dd className="text-h3 text-text tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Summary({ s }: { s: LiveSummary }) {
  return (
    <div className="space-y-4" data-testid="live-summary">
      <p className="text-label font-normal text-text-muted">
        {liveWhen(s.startedAt)}, {liveDuration(s.durationSeconds)} long.{' '}
        {s.endReason ? `${inConnect(END_REASON[s.endReason])}.` : ''}
      </p>
      <Tiles
        items={[
          ['People watched', liveCount(s.uniqueViewers)],
          ['Most at once', liveCount(s.peakViewers)],
          ['Average watch time', liveDuration(s.averageWatchSeconds)],
          ['Total watch time', liveDuration(s.watchSeconds)],
          ['Comments', liveCount(s.comments), `by ${liveCount(s.commenters)}`],
          ['Questions', liveCount(s.questions)],
          ['Reactions', liveCount(s.reactionTotal)],
          ['New followers', liveCount(s.newFollowers)],
          ['Guests on screen', liveCount(s.guests)],
          ['People who voted in polls', liveCount(s.pollVoters)],
          ...(s.replayId
            ? ([['Watched the replay', liveCount(s.replayViews)]] as [string, string][])
            : []),
        ]}
      />
      {s.reactionTotal ? <ReactionChips list={liveTopReactions(s.reactions, 16)} /> : null}
    </div>
  );
}

function MineRow({ s, onOpen }: { s: LiveSummary; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 p-3 text-start hover:bg-surface-raised focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent sm:gap-4 sm:p-4"
      data-testid="live-mine-row"
    >
      <CoverBox
        of={{ liveId: s.liveId, hasCover: s.hasCover }}
        category={s.category}
        className="w-28 rounded-xl"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label font-semibold text-text">{s.title}</span>
        <span className="block text-meta text-text-muted">
          {liveWhen(s.startedAt)}, {liveAudienceLabel(s.audience)}
        </span>
        <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-meta text-text-muted [&_svg]:size-3.5 [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1">
          {(
            [
              ['Length', Clock, liveDuration(s.durationSeconds)],
              ['People watched', Eye, liveCount(s.uniqueViewers)],
              ['Comments', MessageCircle, liveCount(s.comments)],
              ['Reactions', Heart, liveCount(s.reactionTotal)],
              ['New followers', UserPlus, liveCount(s.newFollowers)],
            ] as const
          ).map(([label, Icon, value]) => (
            <span key={label} title={label}>
              <Icon aria-label={label} /> {value}
            </span>
          ))}
          {s.replayId ? (
            <span title="Recorded">
              <Play aria-label="Recorded" />
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function Sessions({ nav }: { nav: LiveNav }) {
  const api = useLiveApi();
  const { toast } = useToast();
  const { data, error, reload } = useLiveData<LiveMinePage>('/mine');
  const [more, setMore] = React.useState<LiveMinePage | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const items = [
    ...(data?.items ?? []),
    ...(more?.items ?? []).filter((m) => !data?.items.some((d) => d.liveId === m.liveId)),
  ];
  const next = more ? more.next : data?.next;
  if (open)
    return (
      <ReportView
        id={open}
        nav={nav}
        onBack={() => setOpen(null)}
        onDeleted={() => {
          setOpen(null);
          setMore(null);
          void reload();
        }}
      />
    );
  if (error && !data)
    return (
      <LiveState
        kind="error"
        title="Couldn’t load your broadcasts"
        description={error}
        action={{ label: 'Try again', onClick: () => void reload() }}
      />
    );
  if (!data)
    return <div className="h-64 animate-pulse rounded-2xl bg-surface-raised" role="status" />;
  if (!items.length)
    return (
      <LiveState
        kind="empty"
        title="You haven’t been live yet"
        description="After each broadcast you find its viewers, comments and reactions here."
        action={{ label: 'Go live', onClick: () => nav.go() }}
      />
    );
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        {items.map((s) => (
          <li key={s.liveId}>
            <MineRow s={s} onOpen={() => setOpen(s.liveId)} />
          </li>
        ))}
      </ul>
      {next ? (
        <Button
          variant="secondary"
          className="mx-auto flex"
          onClick={() =>
            void api
              .req<LiveMinePage>('GET', `/mine?before=${encodeURIComponent(next)}`)
              .then((p) =>
                setMore((m) => ({ items: [...(m?.items ?? []), ...p.items], next: p.next })),
              )
              .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
          }
        >
          Show more
        </Button>
      ) : null}
    </div>
  );
}

// ─── one broadcast ──────────────────────────────────────────────────────────

function ReportView({
  id,
  nav,
  onBack,
  onDeleted,
}: {
  id: string;
  nav: LiveNav;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  const { data: r, error, reload } = useLiveData<LiveReport>(`/${id}/report`);
  const [sure, setSure] = React.useState(false);
  const [share, setShare] = React.useState(false);
  return (
    <div className="space-y-4" data-testid="live-report">
      <Button variant="ghost" onClick={onBack}>
        <ArrowLeft className="rtl:-scale-x-100" /> My broadcasts
      </Button>
      {r ? (
        <>
          <div className={cn(CARD, 'space-y-4')}>
            <h2 className="text-h2 text-text">{r.summary.title}</h2>
            <Summary s={r.summary} />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setShare(true)} data-testid="live-share-achievement">
                <Share2 /> Share your achievement
              </Button>
              {r.summary.replayId ? (
                <Button variant="secondary" onClick={() => nav.replay(r.summary.replayId!)}>
                  <Play /> Replay
                </Button>
              ) : null}
              <Button variant="outline" className="text-danger" onClick={() => setSure(true)}>
                <Trash2 /> Delete
              </Button>
            </div>
          </div>
          {share ? (
            <AchievementDialog
              of={{
                title: r.summary.title,
                startedAt: r.summary.startedAt,
                numbers: r.summary,
                first: r.first,
              }}
              onClose={() => setShare(false)}
            />
          ) : null}
          {r.timeline.length > 1 ? (
            <div className={CARD}>
              <Section title="People watching, minute by minute">
                <TrendChart
                  labels={r.timeline.map((t) => String(t.minute))}
                  series={[
                    { label: 'Watching', values: r.timeline.map((t) => t.viewers), area: true },
                  ]}
                  formatLabel={(m) => `${m} min`}
                />
              </Section>
            </div>
          ) : null}
          {r.summary.uniqueViewers ? (
            <div className={CARD}>
              <Section
                title="How long people stayed"
                hint="Share of viewers who stayed at least this part of the broadcast"
              >
                <HBars
                  items={r.retention.map((v, i) => ({
                    key: String(i),
                    label: `${i * 10}%`,
                    value: v,
                  }))}
                  formatValue={(v) => `${v}%`}
                />
              </Section>
            </div>
          ) : null}
          {r.polls.length ? (
            <div className={CARD}>
              <Section title="Polls and quizzes">
                <ul className="space-y-5">
                  {r.polls.map((p, i) => (
                    <li key={i} className="space-y-2">
                      <p className="text-label text-text">
                        {p.question}{' '}
                        <span className="text-meta font-normal text-text-muted">
                          {p.voters} {p.voters === 1 ? 'person' : 'people'}
                        </span>
                      </p>
                      <HBars
                        items={p.options.map((o, n) => ({
                          key: String(n),
                          label: (
                            <span className="inline-flex items-center gap-1">
                              {o.text}
                              {o.correct ? (
                                <Check className="size-3.5" aria-label="Right answer" />
                              ) : null}
                            </span>
                          ),
                          value: o.votes,
                        }))}
                      />
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          ) : null}
          {r.battles.length ? (
            <div className={CARD}>
              <Section title="Battles">
                <ul className="space-y-2">
                  {r.battles.map((b, i) => (
                    <li key={i} className="text-label font-normal text-text">
                      {b.names[0]} {b.votes[0]}, {b.names[1]} {b.votes[1]}.{' '}
                      {b.winner ? `${b.winner} won.` : 'A draw.'}
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          ) : null}
          {r.questions.length ? (
            <div className={CARD}>
              <Section title="Questions people asked">
                <ul className="divide-y divide-border">
                  {r.questions.map((q, i) => (
                    <li key={i} className="flex items-center gap-3 py-2 text-label font-normal">
                      <span className="min-w-0 flex-1 text-text">{q.text}</span>
                      <span className="text-meta text-text-muted">{q.votes} votes</span>
                      {q.answered ? <Badge tone="success">Answered</Badge> : null}
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          ) : null}
        </>
      ) : error ? (
        <LiveState
          kind="error"
          title="Couldn’t load its numbers"
          description={error}
          action={{ label: 'Try again', onClick: () => void reload() }}
        />
      ) : (
        <div className="h-64 animate-pulse rounded-2xl bg-surface-raised" role="status" />
      )}
      {sure ? (
        <Dialog open onOpenChange={(o) => !o && setSure(false)}>
          <DialogContent
            title="Delete this broadcast?"
            description="Its numbers, comments, viewer list and recording are erased. This can’t be undone."
          >
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setSure(false)}>
                Keep it
              </Button>
              <Button
                variant="danger"
                onClick={() =>
                  void api
                    .req('DELETE', `/${id}`)
                    .then(onDeleted)
                    .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
                }
              >
                Delete
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

// ─── all together ───────────────────────────────────────────────────────────

/** A cell that a spreadsheet can't take for a formula. */
const cell = (v: string | number) =>
  typeof v === 'number' ? String(v) : `"${v.replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
const COLUMNS: [string, (s: LiveSummary) => string | number][] = [
  ['Started', (s) => s.startedAt],
  ['Title', (s) => s.title],
  ['Category', (s) => liveCategoryLabel(s.category)],
  ['Audience', (s) => liveAudienceLabel(s.audience)],
  ['Length (seconds)', (s) => s.durationSeconds],
  ['Viewers', (s) => s.uniqueViewers],
  ['Most at once', (s) => s.peakViewers],
  ['Watch time (seconds)', (s) => s.watchSeconds],
  ['Average watch time (seconds)', (s) => s.averageWatchSeconds],
  ['Comments', (s) => s.comments],
  ['Questions', (s) => s.questions],
  ['Reactions', (s) => s.reactionTotal],
  ['New followers', (s) => s.newFollowers],
  ['Guests', (s) => s.guests],
  ['Poll voters', (s) => s.pollVoters],
  ['Replay views', (s) => s.replayViews],
];
function exportCsv(sessions: LiveSummary[], days: number) {
  const text = [
    COLUMNS.map(([n]) => cell(n)).join(','),
    ...sessions.map((s) => COLUMNS.map(([, f]) => cell(f(s))).join(',')),
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `vibelive-${days}-days.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function change(now: number, before: number): string {
  if (!before) return now ? 'None the period before' : 'Same as before';
  const p = Math.round(((now - before) / before) * 100);
  return p === 0 ? 'Same as before' : `${p > 0 ? '+' : '−'}${Math.abs(p)}% from before`;
}

function Analytics({ nav }: { nav: LiveNav }) {
  const [days, setDays] = React.useState<number>(30);
  const { data, error, reload } = useLiveData<LiveAnalytics>(`/analytics?days=${days}`);
  const tile = (label: string, k: keyof LiveTotals, show: (n: number) => string = liveCount) =>
    [label, show(data!.now[k]), change(data!.now[k], data!.before[k])] as [string, string, string];
  return (
    <div className="space-y-4" data-testid="live-analytics">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          value={String(days)}
          onChange={(d) => setDays(Number(d))}
          items={LIVE_ANALYTICS_DAYS.map((d) => ({ id: String(d), label: `${d} days` }))}
        />
        {data?.sessions.length ? (
          <Button
            variant="secondary"
            size="sm"
            className="ms-auto"
            onClick={() => exportCsv(data.sessions, days)}
            data-testid="live-export"
          >
            <Download /> Download as CSV
          </Button>
        ) : null}
      </div>
      {!data ? (
        error ? (
          <LiveState
            kind="error"
            title="Couldn’t load your numbers"
            description={error}
            action={{ label: 'Try again', onClick: () => void reload() }}
          />
        ) : (
          <div className="h-64 animate-pulse rounded-2xl bg-surface-raised" role="status" />
        )
      ) : !data.sessions.length ? (
        <LiveState
          kind="empty"
          title="No broadcasts in this time"
          description="Your viewers, watch time and followers appear here after you go live."
          action={{ label: 'Go live', onClick: () => nav.go() }}
        />
      ) : (
        <>
          <Tiles
            items={[
              tile('Broadcasts', 'broadcasts'),
              tile('Viewers', 'viewers'),
              tile('Most at once', 'peak'),
              tile('Total watch time', 'watchSeconds', liveDuration),
              tile('Average watch time', 'averageWatchSeconds', liveDuration),
              tile('Time on air', 'liveSeconds', liveDuration),
              tile('New followers', 'newFollowers'),
              tile('Comments', 'comments'),
              tile('Questions', 'questions'),
              tile('Reactions', 'reactions'),
              tile('Poll voters', 'pollVoters'),
              tile('Replay views', 'replayViews'),
            ]}
          />
          {data.sessions.length > 1 ? (
            <div className={CARD}>
              <Section title="Viewers of each broadcast">
                <TrendChart
                  labels={data.sessions.map((s) => s.startedAt)}
                  series={[
                    {
                      label: 'Viewers',
                      values: data.sessions.map((s) => s.uniqueViewers),
                      area: true,
                    },
                  ]}
                  formatLabel={(d) =>
                    new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
                  }
                />
              </Section>
            </div>
          ) : null}
          <div className={CARD}>
            <Section title="Viewers by category">
              <HBars
                items={data.categories.map((c) => ({
                  key: c.id,
                  label: liveCategoryLabel(c.id),
                  value: c.viewers,
                  note: `in ${c.broadcasts}`,
                }))}
              />
            </Section>
          </div>
          <div className={CARD}>
            <Section title="Every broadcast">
              <div className="overflow-x-auto">
                <table className="w-full text-start text-meta text-text">
                  <thead className="text-text-muted">
                    <tr>
                      {['Broadcast', 'Viewers', 'Most at once', 'Average time', 'Followers'].map(
                        (h) => (
                          <th key={h} scope="col" className="p-2 text-start font-medium">
                            {h}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    {[...data.sessions].reverse().map((s) => (
                      <tr key={s.liveId}>
                        <td className="max-w-60 p-2">
                          <span className="block truncate text-label">{s.title}</span>
                          <span className="text-text-muted">{liveWhen(s.startedAt)}</span>
                        </td>
                        <td className="p-2">{liveCount(s.uniqueViewers)}</td>
                        <td className="p-2">{liveCount(s.peakViewers)}</td>
                        <td className="p-2">{liveDuration(s.averageWatchSeconds)}</td>
                        <td className="p-2">{liveCount(s.newFollowers)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          </div>
        </>
      )}
    </div>
  );
}

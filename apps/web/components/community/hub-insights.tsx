'use client';
import * as React from 'react';
import { ArrowDownRight, ArrowUpRight, Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  HUB_FIGURES,
  HUB_POST_KIND_INFO,
  hubFigureChange,
  hubFigureText,
  type HubFigureId,
  type HubInsightFile,
  type HubInsights,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useHubActions, useHubInsights } from '@/lib/community-hub';
import type { InsightsSelection } from '@/lib/insights';
import { HBars, TrendChart, fmtNum } from '../insights/charts';
import { PeriodPicker } from '../insights/period-picker';
import { MenuItem, PopMenu } from '../posts/bits';
import { selectClass } from '../workspace/work-ui';
import type { HubFrame } from './hub-feed';
import { CARD, ChannelIcon, count, useRun } from './hub-ui';

const dayLabel = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const orUnknown = (n: number | null) => (n === null ? 'Unavailable' : fmtNum(n));
const GROUPS = [
  ['audience', 'Followers'],
  ['content', 'Posts and engagement'],
  ['channels', 'Channels'],
] as const;

/** Channel analytics: what really happened inside the company's channels. */
export function HubInsightsSection({ frame, title }: { frame: HubFrame; title: string }) {
  const act = useHubActions();
  const run = useRun();
  const [sel, setSel] = React.useState<InsightsSelection>({ period: 'last_30_days' });
  const [channelId, setChannelId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const { data: d, error, refresh } = useHubInsights(sel, channelId);
  const mine = frame.home.channels.filter((c) => c.can.manage);
  const save = async (format: HubInsightFile) => {
    setSaving(true);
    await run(act.saveInsights(sel, channelId, format), 'Couldn’t make the file');
    setSaving(false);
  };
  return (
    <section className="space-y-4" data-testid="hub-insights">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-h2 text-text">{title}</h2>
          <p className="text-label font-normal text-text-muted">
            Only what happened inside your company’s channels. Numbers from social media are on the
            Social media page and are never mixed in.
          </p>
        </div>
        <PopMenu
          trigger={({ open, toggle }) => (
            <Button
              variant="outline"
              loading={saving}
              disabled={!d}
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={toggle}
            >
              {saving ? null : <Download />} Download
            </Button>
          )}
        >
          {(close) =>
            (
              [
                ['xlsx', 'Excel', FileSpreadsheet],
                ['pdf', 'PDF', FileText],
              ] as const
            ).map(([f, label, Icon]) => (
              <MenuItem
                key={f}
                icon={Icon}
                onClick={() => {
                  close();
                  void save(f);
                }}
              >
                {label}
              </MenuItem>
            ))
          }
        </PopMenu>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker sel={sel} onChange={setSel} id="hub-period" />
        <select
          className={cn(selectClass, 'w-auto max-w-56')}
          aria-label="Channel"
          value={channelId ?? ''}
          onChange={(e) => setChannelId(e.target.value || null)}
        >
          <option value="">Every channel you look after</option>
          {mine.map((c) => (
            <option key={c.channelId} value={c.channelId}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {d ? (
        <Numbers d={d} frame={frame} onChannel={setChannelId} />
      ) : (
        <StateView
          state={error ? 'error' : 'loading'}
          title={error ? 'Couldn’t load the numbers' : 'Counting'}
          description={error?.message}
          action={error ? <Button onClick={() => void refresh()}>Try again</Button> : undefined}
        />
      )}
    </section>
  );
}

function Figure({ id, d }: { id: HubFigureId; d: HubInsights }) {
  const f = d.figures[id];
  const info = HUB_FIGURES.find((x) => x.id === id)!;
  const change = hubFigureChange(id, f);
  const Arrow = change && change.direction < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <div className={cn(CARD, 'p-3.5')} title={info.hint}>
      <p className="text-meta text-text-muted">{info.label}</p>
      <p
        className={cn(
          'mt-1 tabular-nums',
          f.value === null ? 'text-label text-text-subtle' : 'text-h2 text-text',
        )}
      >
        {hubFigureText(id, f.value)}
      </p>
      {change ? (
        <p
          className={cn(
            'mt-0.5 flex items-center gap-0.5 text-meta',
            change.good === null
              ? 'text-text-subtle'
              : change.good
                ? 'text-success'
                : 'text-danger',
          )}
        >
          {change.direction ? <Arrow className="size-3.5" aria-hidden /> : null}
          {change.direction ? change.text : 'No change'}
        </p>
      ) : null}
    </div>
  );
}

function Panel({
  title,
  note,
  children,
}: React.PropsWithChildren<{ title: string; note?: string }>) {
  return (
    <section className={cn(CARD, 'min-w-0 p-4')}>
      <h3 className="text-label font-semibold text-text">{title}</h3>
      {note ? <p className="mt-0.5 text-meta text-text-subtle">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}
const Nothing = ({ text = 'Nothing in this period.' }: { text?: string }) => (
  <p className="py-6 text-center text-label font-normal text-text-subtle">{text}</p>
);

function Numbers({
  d,
  frame,
  onChannel,
}: {
  d: HubInsights;
  frame: HubFrame;
  onChannel: (id: string) => void;
}) {
  const start = Date.parse(`${d.range.from}T00:00:00Z`);
  const days = d.followersDaily.map((_, i) =>
    new Date(start + i * 86_400_000).toISOString().slice(0, 10),
  );
  // Days before the first count are unknown, not zero: the line starts where counting did.
  const first = d.followersDaily.findIndex((v) => v !== null);
  const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
  const engaged = d.daily.reactions.map((v, i) => v + d.daily.comments[i]!);
  return (
    <>
      <p className="text-meta text-text-subtle">
        {dayLabel(d.range.from)} to {dayLabel(d.range.to)}, compared with{' '}
        {dayLabel(d.range.compareFrom)} to {dayLabel(d.range.compareTo)}.
        {d.followersSince
          ? ` New and lost followers are counted since ${dayLabel(d.followersSince.slice(0, 10))}.`
          : ''}
      </p>
      {GROUPS.map(([g, label]) =>
        g === 'channels' && d.channel ? null : (
          <div key={g}>
            <h3 className="mb-2 text-overline text-text-subtle">{label}</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {HUB_FIGURES.filter((f) => f.group === g).map((f) => (
                <Figure key={f.id} id={f.id} d={d} />
              ))}
            </div>
          </div>
        ),
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Followers day by day">
          {first < 0 || days.length - first < 2 ? (
            <Nothing text="Shows once followers were counted on two days." />
          ) : (
            <TrendChart
              labels={days.slice(first)}
              formatLabel={dayLabel}
              series={[
                {
                  label: 'Followers',
                  values: d.followersDaily.slice(first).map((v) => v ?? 0),
                  area: true,
                },
              ]}
            />
          )}
        </Panel>
        <Panel title="Views and engagement">
          {days.length > 1 && sum(d.daily.views) + sum(engaged) ? (
            <TrendChart
              labels={days}
              formatLabel={dayLabel}
              series={[
                { label: 'Views', values: d.daily.views, area: true },
                { label: 'Reactions and comments', values: engaged },
              ]}
            />
          ) : (
            <Nothing
              text={days.length > 1 ? undefined : 'Choose more than one day to see a line.'}
            />
          )}
        </Panel>
      </div>
      {d.channel ? null : (
        <Panel title="Channel by channel">
          <div
            className="overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-accent"
            tabIndex={0}
            role="group"
            aria-label="Channels, scrolls sideways on a narrow screen"
          >
            <table className="w-full min-w-[640px] text-label font-normal">
              <thead>
                <tr className="border-b border-border text-left text-meta text-text-subtle">
                  {[
                    'Channel',
                    'Followers',
                    'New',
                    'Lost',
                    'Active',
                    'Posts',
                    'Views',
                    'Engagement',
                  ].map((h, i) => (
                    <th key={h} className={cn('py-2 pr-3 font-medium', i && 'text-right')}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.channels.map((c) => (
                  <tr key={c.channel.channelId} className="border-b border-border last:border-0">
                    <td className="max-w-56 py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => onChannel(c.channel.channelId)}
                        className="flex w-full items-center gap-2 text-text hover:underline"
                      >
                        <ChannelIcon channel={c.channel} size={24} />
                        <span className="truncate">{c.channel.name}</span>
                      </button>
                    </td>
                    {[c.followers, c.gained, c.lost, c.active, c.posts, c.views, c.engagement].map(
                      (v, i) => (
                        <td
                          key={i}
                          className={cn(
                            'py-2 pr-3 text-right tabular-nums',
                            v === null ? 'text-meta text-text-subtle' : 'text-text',
                          )}
                        >
                          {orUnknown(v)}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      <Panel title="Posts people engaged with most" note="Reactions, comments and shares together">
        {d.topPosts.length ? (
          <ol className="divide-y divide-border">
            {d.topPosts.map((p) => (
              <li key={p.postId}>
                <button
                  type="button"
                  onClick={() => frame.go({ view: 'post', postId: p.postId })}
                  className="w-full py-2.5 text-left hover:bg-surface-raised"
                >
                  <span className="block truncate text-label text-text">
                    {p.text || HUB_POST_KIND_INFO[p.kind].label}
                  </span>
                  <span className="block text-meta text-text-subtle">
                    {p.author.name} in {p.channel.name} · {count(p.views, 'view')} ·{' '}
                    {count(p.reactions, 'reaction')} · {count(p.comments, 'comment')} ·{' '}
                    {count(p.shares, 'share')}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <Nothing />
        )}
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Who takes part, by department"
          note="People who saw, reacted, voted, commented or posted"
        >
          {d.departments.length ? (
            <HBars
              items={d.departments.map((x) => ({
                key: x.departmentId,
                label: x.name,
                value: x.people ? Math.round((x.active / x.people) * 100) : 0,
                note: `(${x.active} of ${x.people})`,
              }))}
              formatValue={(v) => `${v}%`}
            />
          ) : (
            <Nothing text="No departments are set up yet." />
          )}
        </Panel>
        <Panel title="Kinds of posts">
          {d.kinds.length ? (
            <HBars
              items={d.kinds.map((k) => ({
                key: k.kind,
                label: HUB_POST_KIND_INFO[k.kind].label,
                value: k.posts,
              }))}
            />
          ) : (
            <Nothing />
          )}
        </Panel>
      </div>
      <details className={cn(CARD, 'p-4')}>
        <summary className="cursor-pointer text-label text-text">What the numbers mean</summary>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {HUB_FIGURES.map((f) => (
            <div key={f.id}>
              <dt className="text-label text-text">{f.label}</dt>
              <dd className="text-meta text-text-muted">{f.hint}</dd>
            </div>
          ))}
        </dl>
      </details>
    </>
  );
}

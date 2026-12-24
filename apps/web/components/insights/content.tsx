'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight, Clapperboard, Sparkles, UserPlus } from 'lucide-react';
import {
  CONTENT_SORTS,
  compactNumber,
  insightFormatLabel,
  type ContentSort,
  type HubSectionData,
  type InsightContent,
} from '@sampledge/contracts';
import { Badge, Button, Dialog, DialogContent, Skeleton, cn } from '@sampledge/ui';
import { useContentInsights, useHubContent, type InsightsSelection } from '@/lib/insights';
import { HBars, Ring, SERIES_COLORS, TrendChart, fmtNum } from './charts';
import { Empty, Panel, dateLabel } from './parts';

const pct = (v: number | null) => (v === null ? '–' : `${v}%`);
const nameOf = (c: InsightContent) =>
  c.deleted
    ? `Deleted ${c.subjectType === 'status' ? 'story' : 'post'}`
    : c.text || `${insightFormatLabel(c.format)}, no words`;
const dayOf = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';

/** Everything you published with activity in the period: ranked, filtered, page by page. */
export function ContentBrowser({
  sel,
  type,
  title,
}: {
  sel: InsightsSelection;
  type: 'all' | 'post';
  title: string;
}) {
  const [sort, setSort] = React.useState<ContentSort>('best');
  const [kind, setKind] = React.useState<'all' | 'post' | 'status'>(type);
  const [format, setFormat] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<InsightContent | null>(null);
  const { data, loading } = useHubContent(sel, {
    sort,
    type: kind,
    page: String(page),
    ...(format ? { format } : {}),
  });
  React.useEffect(() => setPage(1), [sort, kind, format, sel.period, sel.from, sel.to]);
  const select = 'h-9 rounded-md border border-border bg-surface-raised px-2 text-label text-text';
  return (
    <Panel
      title={title}
      subtitle="Choose one to see how it did over time"
      testId="content-browser"
      action={
        <div className="flex flex-wrap gap-2">
          {type === 'all' ? (
            <select
              aria-label="Type"
              className={select}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as typeof kind);
                setFormat('');
              }}
            >
              <option value="all">Posts and stories</option>
              <option value="post">Posts</option>
              <option value="status">Stories</option>
            </select>
          ) : null}
          {data && (data.formats.length > 1 || format) ? (
            <select
              aria-label="Format"
              className={select}
              value={format}
              onChange={(e) => setFormat(e.target.value)}
            >
              <option value="">All formats</option>
              {data.formats.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label} ({f.count})
                </option>
              ))}
            </select>
          ) : null}
          <select
            aria-label="Sort by"
            className={select}
            value={sort}
            onChange={(e) => setSort(e.target.value as ContentSort)}
          >
            {CONTENT_SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {!data ? (
        loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 rounded-lg" />
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-meta text-text-muted">
            This list needs a connection the first time.
          </p>
        )
      ) : !data.items.length ? (
        <Empty
          icon={Sparkles}
          title="Nothing to rank yet"
          text="Posts and stories with views or interactions in this period show here."
        />
      ) : (
        <>
          <ul className="divide-y divide-border">
            {data.items.map((c, i) => (
              <li key={c.subjectId}>
                <button
                  onClick={() => setOpen(c)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-surface-raised"
                >
                  <span className="w-6 shrink-0 text-center font-display text-label tabular-nums text-text-subtle">
                    {(data.page - 1) * 20 + i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block truncate text-label text-text',
                        c.deleted && 'italic text-text-subtle',
                      )}
                    >
                      {nameOf(c)}
                    </span>
                    <span className="text-meta text-text-subtle">
                      {c.subjectType === 'status' ? 'Story' : 'Post'} ·{' '}
                      {insightFormatLabel(c.format)}
                      {c.createdAt ? ` · ${dayOf(c.createdAt)}` : ''}
                    </span>
                  </span>
                  {c.follows ? (
                    <Badge tone="success" className="hidden sm:inline-flex">
                      <UserPlus className="size-3" /> {c.follows}
                      <span className="sr-only"> followers brought</span>
                    </Badge>
                  ) : null}
                  {(
                    [
                      ['Reach', compactNumber(c.reach), 'hidden md:block'],
                      ['Interactions', compactNumber(c.engagements), ''],
                      ['Rate', pct(c.engagementRate), 'hidden sm:block'],
                    ] as const
                  ).map(([l, v, cls]) => (
                    <span key={l} className={cn('w-20 shrink-0 text-right', cls)}>
                      <span className="block text-label tabular-nums text-text">{v}</span>
                      <span className="text-meta text-text-subtle">{l}</span>
                    </span>
                  ))}
                </button>
              </li>
            ))}
          </ul>
          {data.pages > 1 ? (
            <div className="mt-3 flex items-center justify-between text-meta text-text-muted">
              <span>
                {data.total} in all, page {data.page} of {data.pages}
              </span>
              <span className="flex gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Previous page"
                  disabled={data.page <= 1}
                  onClick={() => setPage(data.page - 1)}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Next page"
                  disabled={data.page >= data.pages}
                  onClick={() => setPage(data.page + 1)}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </span>
            </div>
          ) : null}
        </>
      )}
      <ContentDialog content={open} onClose={() => setOpen(null)} />
    </Panel>
  );
}

/** Stories one by one, and how many viewers each day's run kept. */
export function StoryList({ d }: { d: HubSectionData }) {
  const [open, setOpen] = React.useState<InsightContent | null>(null);
  const stories = d.stories ?? [];
  const runs = d.storyRuns ?? [];
  const now = Date.now();
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Panel title="Story by story">
        {stories.length ? (
          <ul className="divide-y divide-border">
            {stories.slice(0, 20).map((c) => {
              const live = c.expiresAt && Date.parse(c.expiresAt) > now;
              return (
                <li key={c.subjectId}>
                  <button
                    onClick={() => setOpen(c)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-surface-raised"
                  >
                    <Ring
                      percent={c.completionRate ?? 0}
                      size={40}
                      stroke={4}
                      color={SERIES_COLORS[5]}
                      label={
                        c.completionRate === null
                          ? 'Completion not measured'
                          : `${c.completionRate}% watched to the end`
                      }
                    >
                      <span className="text-[10px] tabular-nums text-text">
                        {c.completionRate === null ? '–' : `${Math.round(c.completionRate)}%`}
                      </span>
                    </Ring>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label text-text">{nameOf(c)}</span>
                      <span className="text-meta text-text-subtle">
                        {insightFormatLabel(c.format)} · {dayOf(c.createdAt)} ·{' '}
                        {live
                          ? `ends ${new Date(c.expiresAt!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                          : 'ended'}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block text-label tabular-nums text-text">
                        {fmtNum(c.views)}
                      </span>
                      <span className="text-meta text-text-subtle">views</span>
                    </span>
                    <span className="w-16 text-right">
                      <span className="block text-label tabular-nums text-text">
                        {pct(c.engagementRate)}
                      </span>
                      <span className="text-meta text-text-subtle">rate</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty
            icon={Clapperboard}
            title="No stories with activity"
            text="Post a status: its views, replies and completion show here, story by story."
          />
        )}
      </Panel>
      <Panel
        title="Viewers kept from story to story"
        subtitle="On days with two or more: how many who saw the first also saw each next one"
      >
        {runs.length ? (
          <ul className="space-y-4">
            {runs.slice(0, 5).map((r) => (
              <li key={r.day}>
                <p className="mb-1.5 text-meta text-text-muted">{dateLabel(r.day, 'day')}</p>
                <div className="flex h-24 items-end gap-1.5">
                  {r.frames.map((f, i) => (
                    <div
                      key={f.subjectId}
                      className="flex min-w-0 max-w-16 flex-1 flex-col items-center gap-1"
                      title={`Story ${i + 1}: ${f.viewers} viewers`}
                    >
                      <span className="text-[11px] tabular-nums text-text">
                        {f.retained === null ? '–' : `${Math.round(f.retained)}%`}
                      </span>
                      <span
                        className="w-full rounded-t"
                        style={{
                          height: `${Math.max(3, (f.retained ?? 0) * 0.6)}px`,
                          background: SERIES_COLORS[5],
                        }}
                      />
                      <span className="text-[10px] text-text-subtle">{i + 1}</span>
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-surface-sunken/60 px-6 py-8 text-center text-meta text-text-muted">
            Post two or more stories on the same day to see where viewers stop.
          </p>
        )}
      </Panel>
      <ContentDialog content={open} onClose={() => setOpen(null)} />
    </div>
  );
}

export function ContentDialog({
  content,
  onClose,
}: {
  content: InsightContent | null;
  onClose: () => void;
}) {
  const { data } = useContentInsights(content?.subjectType ?? 'status', content?.subjectId ?? null);
  const c = data?.content ?? content;
  if (!content || !c) return null;
  const story = c.subjectType === 'status';
  const figures: [string, string][] = [
    [story ? 'Views' : 'Impressions', fmtNum(c.impressions)],
    ['Reach', fmtNum(c.reach)],
    ['Likes & reactions', fmtNum(c.reactions)],
    ['Comments & replies', fmtNum(c.comments)],
    ['Shares', fmtNum(c.shares)],
    ...((story
      ? [['Watched to the end', data ? pct(data.completionRate) : '…']]
      : [
          ['Saves', fmtNum(c.saves)],
          ['Link clicks', fmtNum(c.linkClicks)],
          ['Profile visits from it', data ? fmtNum(data.profileVisits) : '…'],
          ['Followers brought', data ? fmtNum(data.follows) : '…'],
        ]) as [string, string][]),
    ['Engagement rate', pct(c.engagementRate)],
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={story ? 'Story insights' : 'Post insights'}
        description={c.deleted ? 'This was deleted. Its numbers are kept.' : nameOf(c)}
        className="w-[min(680px,calc(100vw-2rem))]"
      >
        <div className="space-y-4" data-testid="content-insights">
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {figures.map(([l, v]) => (
              <div key={l} className="rounded-lg bg-surface-raised p-2.5">
                <dt className="text-meta text-text-subtle">{l}</dt>
                <dd className="font-display text-h4 tabular-nums text-text">{v}</dd>
              </div>
            ))}
          </dl>
          {data?.timeline.length ? (
            <div>
              <p className="mb-1 text-label text-text">Since it was published</p>
              <TrendChart
                height={200}
                labels={data.timeline.map((p) => p.at)}
                formatLabel={(l) =>
                  l.includes('T')
                    ? new Date(`${l}:00`).toLocaleString([], {
                        day: 'numeric',
                        month: 'short',
                        hour: 'numeric',
                      })
                    : dateLabel(l, 'day')
                }
                series={[
                  {
                    label: story ? 'Views' : 'Impressions',
                    values: data.timeline.map((p) => p.impressions),
                    area: true,
                  },
                  { label: 'Interactions', values: data.timeline.map((p) => p.engagements) },
                ]}
              />
              <p className="flex gap-4 text-meta text-text-muted">
                {[story ? 'Views' : 'Impressions', 'Interactions'].map((l, i) => (
                  <span key={l} className="flex items-center gap-1.5">
                    <span
                      className="size-2 rounded-full"
                      style={{ background: SERIES_COLORS[i] }}
                    />
                    {l}
                  </span>
                ))}
              </p>
            </div>
          ) : (
            <p className="text-meta text-text-muted">
              {data ? 'No views or interactions yet.' : 'Loading…'}
            </p>
          )}
          {data?.segments.some((s) => s.count) ? (
            <div>
              <p className="mb-2 text-label text-text">Who interacted</p>
              <HBars
                items={data.segments
                  .filter((s) => s.count)
                  .map((s) => ({ key: s.key, label: s.label, value: s.count }))}
              />
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

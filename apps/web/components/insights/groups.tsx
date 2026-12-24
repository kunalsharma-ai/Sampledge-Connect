'use client';
import * as React from 'react';
import { ChevronRight, Hash, ShieldCheck, Users } from 'lucide-react';
import { addDays, type HubGroupRow, type HubSectionData } from '@sampledge/contracts';
import { Badge, Dialog, DialogContent, Skeleton, cn } from '@sampledge/ui';
import { useHubGroup, type InsightsSelection } from '@/lib/insights';
import { HBars, HourHeatmap, TrendChart, fmtNum } from './charts';
import { Empty, Panel, dateLabel } from './parts';

/** Your groups with their activity. A group's own admins can open its report. */
export function GroupsPanel({ d, sel }: { d: HubSectionData; sel: InsightsSelection }) {
  const [open, setOpen] = React.useState<HubGroupRow | null>(null);
  const rows = d.groups ?? [];
  return (
    <Panel
      title="Your groups and channels"
      subtitle="Groups you run have a detailed report"
      testId="groups-table"
    >
      {rows.length ? (
        <ul className="divide-y divide-border">
          {rows.map((g) => (
            <li key={g.conversationId}>
              <button
                disabled={!g.admin}
                onClick={() => setOpen(g)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left',
                  g.admin && 'transition hover:bg-surface-raised',
                )}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-sunken text-text-muted">
                  {g.kind === 'group' ? <Users className="size-4" /> : <Hash className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-label text-text">
                    <span className="truncate">{g.name}</span>
                    {g.admin ? (
                      <Badge tone="accent">
                        <ShieldCheck className="size-3" /> You run it
                      </Badge>
                    ) : null}
                  </span>
                  <span className="text-meta text-text-subtle">
                    {fmtNum(g.members)} members
                    {g.newMembers ? `, ${fmtNum(g.newMembers)} new` : ''}
                    {g.kind === 'community' ? ' · community' : ''}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-label tabular-nums text-text">
                    {fmtNum(g.messages)}
                  </span>
                  <span className="text-meta text-text-subtle">messages</span>
                </span>
                <span className="hidden w-16 text-right sm:block">
                  <span className="block text-label tabular-nums text-text">{fmtNum(g.mine)}</span>
                  <span className="text-meta text-text-subtle">yours</span>
                </span>
                {g.admin ? (
                  <ChevronRight className="size-4 text-text-subtle" />
                ) : (
                  <span className="w-4" />
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          icon={Users}
          title="You are not in a group yet"
          text="Start a group or join a community, and its activity shows here."
        />
      )}
      {open ? <GroupReport g={open} sel={sel} onClose={() => setOpen(null)} /> : null}
    </Panel>
  );
}

function GroupReport({
  g,
  sel,
  onClose,
}: {
  g: HubGroupRow;
  sel: InsightsSelection;
  onClose: () => void;
}) {
  const { data, loading } = useHubGroup(g.conversationId, sel);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={g.name}
        description="Group report, for its admins only. Members are counted, never named."
        className="w-[min(760px,calc(100vw-2rem))]"
        data-testid="group-report"
      >
        {!data ? (
          loading ? (
            <Skeleton className="h-64 rounded-xl" />
          ) : (
            <p className="py-8 text-center text-meta text-text-muted">
              This report isn’t available. Your workspace may have switched group reports off.
            </p>
          )
        ) : (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ['Members', data.members, null],
                  ['New members', data.newMembers, data.previousNewMembers],
                  ['Messages', data.messages, data.previousMessages],
                  ['People who wrote', data.posters, data.previousPosters],
                  ['Reactions', data.reactions, null],
                  ['Calls', data.calls, null],
                  [
                    'Saw the latest message',
                    data.readLatestPct === null ? '–' : `${data.readLatestPct}%`,
                    null,
                  ],
                ] as const
              ).map(([l, v, before]) => (
                <div key={l} className="rounded-lg bg-surface-raised p-2.5">
                  <dt className="text-meta text-text-subtle">{l}</dt>
                  <dd className="font-display text-h4 tabular-nums text-text">
                    {typeof v === 'number' ? fmtNum(v) : v}
                  </dd>
                  {before !== null ? (
                    <dd className="text-meta text-text-subtle">was {fmtNum(before)}</dd>
                  ) : null}
                </div>
              ))}
            </dl>
            {data.messages && data.range.days > 1 ? (
              <TrendChart
                height={180}
                labels={data.daily.map((_, i) => addDays(data.range.from, i))}
                formatLabel={(l) => dateLabel(l, 'day')}
                series={[{ label: 'Messages', values: data.daily, area: true }]}
              />
            ) : null}
            <div>
              <p className="mb-2 text-label text-text">How members take part</p>
              <HBars
                items={data.spread.map((s) => ({ key: s.key, label: s.label, value: s.count }))}
              />
            </div>
            {data.messages ? (
              <div>
                <p className="mb-2 text-label text-text">When the group is active</p>
                <HourHeatmap grid={data.heat} noun="messages" />
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

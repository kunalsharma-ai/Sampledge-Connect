'use client';
import * as React from 'react';
import {
  AlarmClock,
  CheckCircle2,
  Clock,
  Download,
  Gauge,
  ListTodo,
  Stamp,
  Timer,
  TrendingUp,
} from 'lucide-react';
import type { Board, TaskPriority, TaskStatus, WorkReport } from '@sampledge/contracts';
import { Avatar, Button, cn, PersonLink } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { useWorkApi } from '@/lib/work';
import { avatarOf, nameOf } from '../workspace/helpers';
import { CATEGORY_LABEL, selectClass } from '../workspace/work-ui';
import { Kpi, PRIORITY_META, STATUS_META, labelColor, minutesLabel, Segmented } from './hub-ui';

type Range = '7' | '30' | '90' | '365';

function csvCell(v: unknown) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Download the report as a spreadsheet-friendly CSV. */
function exportCsv(r: WorkReport, directory: Map<string, DirectoryEntry>) {
  const rows: unknown[][] = [
    ['SampConnect work report', `${r.from.slice(0, 10)} to ${r.to.slice(0, 10)}`],
    [],
    ['Tasks', 'Value'],
    ['Total', r.tasks.total],
    ['Open', r.tasks.open],
    ['Done', r.tasks.done],
    ['Overdue', r.tasks.overdue],
    ['Due this week', r.tasks.dueThisWeek],
    ['Created in range', r.tasks.createdInRange],
    ['Completed in range', r.tasks.completedInRange],
    ['On time %', r.tasks.onTimeRate ?? ''],
    ['Median hours to finish', r.tasks.medianCycleHours ?? ''],
    ['Time logged (minutes)', r.tasks.timeLoggedMinutes],
    [],
    ['Person', 'Open', 'Done', 'Overdue', 'Time logged (minutes)'],
    ...r.people.map((p) => [
      nameOf(p.userId, directory),
      p.open,
      p.done,
      p.overdue,
      p.timeLoggedMinutes,
    ]),
    [],
    ['Day', 'Created', 'Completed'],
    ...r.trend.map((t) => [t.day, t.created, t.completed]),
    [],
    ['Approvals', 'Value'],
    ['Pending', r.approvals.pending],
    ['Approved', r.approvals.approved],
    ['Rejected', r.approvals.rejected],
    ['Changes requested', r.approvals.changesRequested],
    ['Waiting on me', r.approvals.waitingOnMe],
    ['Median hours to decide', r.approvals.medianDecisionHours ?? ''],
  ];
  const blob = new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\n')], {
    type: 'text/csv',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `work-report-${r.to.slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Panel({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn('min-w-0 rounded-2xl border border-border bg-surface p-4 shadow-sm', className)}
    >
      <h3 className="mb-3 text-label font-semibold text-text">{title}</h3>
      {children}
    </section>
  );
}

/** Horizontal bars, one per row, scaled to the largest. */
function Bars({ rows }: { rows: { key: string; label: string; value: number; color: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.some((r) => r.value))
    return <p className="py-6 text-center text-meta text-text-subtle">Nothing yet</p>;
  return (
    <ul className="grid gap-2">
      {rows.map((r) => (
        <li
          key={r.key}
          className="grid grid-cols-[minmax(0,7.5rem)_1fr_2.5rem] items-center gap-2 text-meta"
        >
          <span className="truncate text-text-muted">{r.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-surface-raised">
            <span
              className="block h-full rounded-full transition-[width] duration-700"
              style={{ width: `${(r.value / max) * 100}%`, background: r.color }}
            />
          </span>
          <span className="text-right font-semibold tabular-nums text-text">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Created vs completed per day (grouped into weeks past 45 days). */
function Trend({ trend }: { trend: WorkReport['trend'] }) {
  const points = React.useMemo(() => {
    if (trend.length <= 45) return trend.map((t) => ({ ...t, label: t.day.slice(5) }));
    const out: { day: string; label: string; created: number; completed: number }[] = [];
    for (let i = 0; i < trend.length; i += 7) {
      const wk = trend.slice(i, i + 7);
      out.push({
        day: wk[0]!.day,
        label: wk[0]!.day.slice(5),
        created: wk.reduce((s, x) => s + x.created, 0),
        completed: wk.reduce((s, x) => s + x.completed, 0),
      });
    }
    return out;
  }, [trend]);
  const max = Math.max(1, ...points.map((p) => Math.max(p.created, p.completed)));
  const every = Math.ceil(points.length / 8);
  return (
    <div>
      <div className="mb-2 flex gap-4 text-meta text-text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[#0EA5E9]" /> Created
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-[#10B981]" /> Completed
        </span>
      </div>
      <div
        className="flex h-40 items-end gap-[3px]"
        role="img"
        aria-label="Tasks created and completed over time"
      >
        {points.map((p) => (
          <div
            key={p.day}
            className="group relative flex h-full min-w-0 flex-1 items-end gap-px"
            title={`${p.day}: ${p.created} created, ${p.completed} completed`}
          >
            <span
              className="w-1/2 rounded-t-sm bg-[#0EA5E9]/80 transition-all group-hover:bg-[#0EA5E9]"
              style={{ height: `${(p.created / max) * 100}%`, minHeight: p.created ? 3 : 0 }}
            />
            <span
              className="w-1/2 rounded-t-sm bg-[#10B981]/80 transition-all group-hover:bg-[#10B981]"
              style={{ height: `${(p.completed / max) * 100}%`, minHeight: p.completed ? 3 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] tabular-nums text-text-subtle">
        {points
          .filter((_, i) => i % every === 0)
          .map((p) => (
            <span key={p.day} className="whitespace-nowrap">
              {new Date(`${p.day}T12:00:00`).toLocaleDateString(undefined, {
                day: 'numeric',
                month: 'short',
              })}
            </span>
          ))}
      </div>
    </div>
  );
}

/** A donut showing the approvals outcome split. */
function Donut({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const r = 42;
  const c = 2 * Math.PI * r;
  let off = 0;
  return (
    <div className="flex items-center gap-5">
      <svg viewBox="0 0 100 100" className="size-32 shrink-0 -rotate-90" aria-hidden>
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          strokeWidth="12"
          className="stroke-surface-raised"
        />
        {total
          ? parts.map((p) => {
              const len = (p.value / total) * c;
              const el = (
                <circle
                  key={p.label}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke={p.color}
                  strokeWidth="12"
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-off}
                />
              );
              off += len;
              return el;
            })
          : null}
      </svg>
      <ul className="grid min-w-0 gap-1.5 text-meta">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
            <span className="min-w-0 truncate text-text-muted">{p.label}</span>
            <span className="ml-auto pl-2 font-semibold tabular-nums text-text">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ReportsView({
  me,
  directory,
  boards,
  onOpenPerson,
}: {
  me: string;
  directory: Map<string, DirectoryEntry>;
  boards: Board[];
  onOpenPerson?: (userId: string) => void;
}) {
  const api = useWorkApi();
  const [range, setRange] = React.useState<Range>('30');
  const [who, setWho] = React.useState<'me' | 'team'>('me');
  const [boardId, setBoardId] = React.useState('');
  const [report, setReport] = React.useState<WorkReport | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let live = true;
    setError(null);
    const q = new URLSearchParams({ days: range, who });
    if (boardId) q.set('boardId', boardId);
    api
      .report(q.toString())
      .then((r) => live && setReport(r))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [api, range, who, boardId]);

  const r = report;
  return (
    <div className="px-4 pb-10 pt-3 sm:px-6" data-testid="work-reports">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented<Range>
          label="Period"
          value={range}
          onChange={setRange}
          size="sm"
          options={[
            { id: '7', label: '7 days' },
            { id: '30', label: '30 days' },
            { id: '90', label: '90 days' },
            { id: '365', label: '1 year' },
          ]}
        />
        <Segmented<'me' | 'team'>
          label="Whose work"
          value={who}
          onChange={setWho}
          size="sm"
          options={[
            { id: 'me', label: 'My work' },
            { id: 'team', label: 'Team' },
          ]}
        />
        <select
          aria-label="Board"
          className={cn(selectClass, 'h-8 w-auto max-w-[220px]')}
          value={boardId}
          onChange={(e) => setBoardId(e.target.value)}
        >
          <option value="">All boards</option>
          {boards.map((b) => (
            <option key={b.boardId} value={b.boardId}>
              {b.name}
            </option>
          ))}
        </select>
        <span className="flex-1" />
        <Button
          size="sm"
          variant="secondary"
          disabled={!r}
          onClick={() => r && exportCsv(r, directory)}
        >
          <Download /> Export CSV
        </Button>
      </div>
      {error ? (
        <p role="alert" className="py-10 text-center text-label text-danger">
          {error}
        </p>
      ) : !r ? (
        <p className="py-16 text-center text-label text-text-subtle">Building the report…</p>
      ) : (
        <div className="grid gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi
              label="Open tasks"
              value={r.tasks.open}
              hint={`${r.tasks.dueThisWeek} due this week`}
              color="#0EA5E9"
              icon={ListTodo}
            />
            <Kpi
              label="Completed"
              value={r.tasks.completedInRange}
              hint={`${r.tasks.createdInRange} created`}
              color="#10B981"
              icon={CheckCircle2}
            />
            <Kpi
              label="Overdue"
              value={r.tasks.overdue}
              hint={r.tasks.overdue ? 'Needs attention' : 'All on track'}
              color="#F43F5E"
              icon={AlarmClock}
            />
            <Kpi
              label="On time"
              value={r.tasks.onTimeRate === null ? '—' : `${Math.round(r.tasks.onTimeRate)}%`}
              hint="Done by the due date"
              color="#8B5CF6"
              icon={Gauge}
            />
            <Kpi
              label="Time to finish"
              value={
                r.tasks.medianCycleHours === null
                  ? '—'
                  : r.tasks.medianCycleHours < 48
                    ? `${Math.round(r.tasks.medianCycleHours)}h`
                    : `${Math.round(r.tasks.medianCycleHours / 24)}d`
              }
              hint="Median, created to done"
              color="#F59E0B"
              icon={Timer}
            />
            <Kpi
              label="Time logged"
              value={minutesLabel(r.tasks.timeLoggedMinutes)}
              color="#14B8A6"
              icon={Clock}
            />
            <Kpi
              label="Approvals waiting on me"
              value={r.approvals.waitingOnMe}
              hint={`${r.approvals.pending} pending in all`}
              color="#6366F1"
              icon={Stamp}
            />
            <Kpi
              label="Time to decide"
              value={
                r.approvals.medianDecisionHours === null
                  ? '—'
                  : `${Math.round(r.approvals.medianDecisionHours)}h`
              }
              hint="Median per approval"
              color="#EC4899"
              icon={TrendingUp}
            />
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <Panel title="Created and completed" className="xl:col-span-2">
              <Trend trend={r.trend} />
            </Panel>
            <Panel title="Approvals">
              <Donut
                parts={[
                  { label: 'Pending', value: r.approvals.pending, color: '#F59E0B' },
                  { label: 'Approved', value: r.approvals.approved, color: '#10B981' },
                  { label: 'Changes asked', value: r.approvals.changesRequested, color: '#8B5CF6' },
                  { label: 'Rejected', value: r.approvals.rejected, color: '#F43F5E' },
                ]}
              />
              {r.approvals.byCategory.length ? (
                <div className="mt-4 border-t border-border pt-3">
                  <Bars
                    rows={r.approvals.byCategory.map((c) => ({
                      key: c.category,
                      label: CATEGORY_LABEL[c.category],
                      value: c.count,
                      color: '#6366F1',
                    }))}
                  />
                </div>
              ) : null}
            </Panel>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="By status">
              <Bars
                rows={(Object.keys(STATUS_META) as TaskStatus[]).map((s) => ({
                  key: s,
                  label: STATUS_META[s].label,
                  value: r.tasks.byStatus[s] ?? 0,
                  color: STATUS_META[s].color,
                }))}
              />
            </Panel>
            <Panel title="By priority">
              <Bars
                rows={(Object.keys(PRIORITY_META) as TaskPriority[]).map((p) => ({
                  key: p,
                  label: PRIORITY_META[p].label,
                  value: r.tasks.byPriority[p] ?? 0,
                  color: PRIORITY_META[p].color,
                }))}
              />
            </Panel>
            <Panel title="By label">
              <Bars
                rows={r.tasks.byLabel.slice(0, 8).map((l) => ({
                  key: l.label,
                  label: l.label,
                  value: l.count,
                  color: labelColor(l.label),
                }))}
              />
            </Panel>
          </div>
          <Panel title={who === 'me' ? 'People on my tasks' : 'Team workload'}>
            {r.people.length === 0 ? (
              <p className="py-6 text-center text-meta text-text-subtle">
                No assigned tasks in this period
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-meta">
                  <thead className="text-text-subtle">
                    <tr className="border-b border-border">
                      <th className="py-2 pr-3 font-medium">Person</th>
                      <th className="px-3 py-2 text-right font-medium">Open</th>
                      <th className="px-3 py-2 text-right font-medium">Done</th>
                      <th className="px-3 py-2 text-right font-medium">Overdue</th>
                      <th className="px-3 py-2 text-right font-medium">Time logged</th>
                      <th className="w-[28%] py-2 pl-3 font-medium">Completion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.people.map((p) => {
                      const pct =
                        p.open + p.done ? Math.round((p.done / (p.open + p.done)) * 100) : 0;
                      return (
                        <tr key={p.userId} className="border-b border-border/60 last:border-0">
                          <td className="py-2 pr-3">
                            <button
                              type="button"
                              onClick={() => onOpenPerson?.(p.userId)}
                              className="flex min-w-0 items-center gap-2 text-left hover:underline"
                            >
                              <Avatar
                                name={nameOf(p.userId, directory)}
                                src={avatarOf(p.userId, directory)}
                                size="xs"
                                userId={p.userId}
                              />
                              <span className="truncate font-medium text-text">
                                <PersonLink userId={p.userId} name={nameOf(p.userId, directory)} />
                                {p.userId === me ? ' (you)' : ''}
                              </span>
                            </button>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{p.open}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-success">
                            {p.done}
                          </td>
                          <td
                            className={cn(
                              'px-3 py-2 text-right tabular-nums',
                              p.overdue ? 'font-semibold text-danger' : '',
                            )}
                          >
                            {p.overdue}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {minutesLabel(p.timeLoggedMinutes)}
                          </td>
                          <td className="py-2 pl-3">
                            <span className="flex items-center gap-2">
                              <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-raised">
                                <span
                                  className="block h-full rounded-full bg-success"
                                  style={{ width: `${pct}%` }}
                                />
                              </span>
                              <span className="w-9 text-right tabular-nums text-text-muted">
                                {pct}%
                              </span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}

'use client';
import * as React from 'react';
import { CalendarClock, Pause, Pencil, Play, Plus, Target, Trash2 } from 'lucide-react';
import {
  GOAL_METRICS,
  metricOnSide,
  MAX_GOALS,
  addDays,
  goalTitle,
  hubMetric,
  hubValueText,
  type GoalInput,
  type GoalStatus,
  type HubMetricId,
  type HubSide,
  type InsightGoal,
} from '@sampledge/contracts';
import { Badge, Button, Card, Dialog, DialogContent, Skeleton, cn, useToast } from '@sampledge/ui';
import { useGoals, useHubAction } from '@/lib/insights';
import { Ring } from './charts';
import { hubSections, metricHere } from './here';
import { Empty, longDate } from './parts';

/** Goals & performance: targets that real activity moves (docs/insights.md → Goals). */

const STATUS: Record<
  GoalStatus,
  { label: string; tone: 'accent' | 'neutral' | 'success' | 'danger' | 'warning' }
> = {
  active: { label: 'Running', tone: 'accent' },
  paused: { label: 'Paused', tone: 'warning' },
  achieved: { label: 'Achieved', tone: 'success' },
  missed: { label: 'Ended', tone: 'neutral' },
  upcoming: { label: 'Not started', tone: 'neutral' },
};
const ORDER: GoalStatus[] = ['active', 'upcoming', 'paused', 'achieved', 'missed'];
const input =
  'h-10 w-full rounded-md border border-border bg-surface-raised px-3 text-label text-text outline-none focus-visible:ring-2 focus-visible:ring-accent';

export function GoalsSection({
  side,
  linked,
  online,
}: {
  side: HubSide;
  linked: boolean;
  online: boolean;
}) {
  const { data, loading } = useGoals(side);
  const [edit, setEdit] = React.useState<InsightGoal | 'new' | null>(null);
  const [remove, setRemove] = React.useState<InsightGoal | null>(null);
  const act = useHubAction(side);
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
      return true;
    } catch (e) {
      toast({ title: 'That didn’t work', description: (e as Error).message, tone: 'danger' });
      return false;
    } finally {
      setBusy(null);
    }
  };
  const items = [...(data?.items ?? [])].sort(
    (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.endDay.localeCompare(b.endDay),
  );
  const count = (s: GoalStatus) => items.filter((g) => g.status === s).length;
  const add = (
    <Button onClick={() => setEdit('new')} disabled={!online || items.length >= MAX_GOALS}>
      <Plus className="size-4" /> New goal
    </Button>
  );
  return (
    <div className="space-y-5" data-testid="goals">
      {!data ? (
        loading ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-44 rounded-2xl" />
            ))}
          </div>
        ) : (
          <p className="py-10 text-center text-meta text-text-muted">
            Goals need a connection the first time.
          </p>
        )
      ) : !items.length ? (
        <Empty
          icon={Target}
          title="Set your first goal"
          text="Choose something to work towards, such as 20 new followers this month. Your progress is counted from what you really do."
          action={<div className="mt-2">{add}</div>}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-label text-text-muted">
              {count('active')} running, {count('achieved')} achieved
            </p>
            {add}
          </div>
          <ul className="grid gap-4 lg:grid-cols-2">
            {items.map((g) => (
              <GoalCard
                key={g.goalId}
                g={g}
                busy={busy === g.goalId || !online}
                onEdit={() => setEdit(g)}
                onRemove={() => setRemove(g)}
                onToggle={() =>
                  void run(g.goalId, () =>
                    act('POST', `goals/${g.goalId}/${g.pausedAt ? 'resume' : 'pause'}`, undefined, [
                      'goals',
                    ]),
                  )
                }
              />
            ))}
          </ul>
        </>
      )}
      {edit ? (
        <GoalForm
          side={side}
          goal={edit === 'new' ? null : edit}
          linked={linked}
          onClose={() => setEdit(null)}
          onSave={async (body) => {
            const ok = await run('form', () =>
              edit === 'new'
                ? act('POST', 'goals', body, ['goals'])
                : act('PATCH', `goals/${edit.goalId}`, body, ['goals']),
            );
            if (ok) setEdit(null);
          }}
          busy={busy === 'form'}
        />
      ) : null}
      <Dialog open={!!remove} onOpenChange={(o) => !o && setRemove(null)}>
        <DialogContent
          title="Delete this goal?"
          description={
            remove ? `“${goalTitle(remove)}” is removed. Your activity itself is kept.` : undefined
          }
        >
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemove(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              loading={!!remove && busy === remove.goalId}
              onClick={async () => {
                const g = remove!;
                if (
                  await run(g.goalId, () =>
                    act('DELETE', `goals/${g.goalId}`, undefined, ['goals']),
                  )
                )
                  setRemove(null);
              }}
            >
              Delete goal
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function pace(g: InsightGoal): { text: string; ok: boolean } | null {
  if (g.expected === null || g.current === null) return null;
  const gap = g.current - g.expected;
  const unit = hubMetric(g.metric).unit;
  if (gap >= 0)
    return { ok: true, text: gap ? `${hubValueText(gap, unit)} ahead of an even pace` : 'On pace' };
  return { ok: false, text: `${hubValueText(-gap, unit)} behind an even pace` };
}

function GoalCard({
  g,
  busy,
  onEdit,
  onToggle,
  onRemove,
}: {
  g: InsightGoal;
  busy: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const s = STATUS[g.status];
  const p = pace(g);
  const unit = hubMetric(g.metric).unit;
  const running = g.status === 'active' || g.status === 'paused' || g.status === 'upcoming';
  const perDay =
    g.status === 'active' && g.daysLeft > 0 && !hubMetric(g.metric).level
      ? Math.ceil(g.remaining / g.daysLeft)
      : null;
  return (
    <li>
      <Card className="sc-ins-panel sc-ins-lift flex h-full gap-4 p-5" data-testid="goal-card">
        <Ring
          percent={g.percent}
          size={92}
          stroke={9}
          color={g.status === 'achieved' ? 'var(--sc-color-success)' : undefined}
          label={`${g.percent}% done`}
        >
          <span className="font-display text-h4 tabular-nums text-text">{g.percent}%</span>
        </Ring>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start gap-2">
            <h2 className="min-w-0 flex-1 font-display text-h4 text-text">{goalTitle(g)}</h2>
            <Badge tone={s.tone}>{s.label}</Badge>
          </div>
          <p className="mt-1 text-label tabular-nums text-text">
            {g.current === null
              ? 'Progress isn’t available: join SampConnect Network to count it'
              : `${hubValueText(g.current, unit)} of ${hubValueText(g.target, unit)}`}
            {g.current !== null && g.remaining && g.status !== 'missed' ? (
              <span className="text-text-muted"> · {hubValueText(g.remaining, unit)} to go</span>
            ) : null}
          </p>
          {p ? (
            <p className={cn('text-meta', p.ok ? 'text-success' : 'text-warning')}>
              {p.text}
              {perDay && !p.ok ? `: ${perDay.toLocaleString()} a day gets you there` : ''}
            </p>
          ) : null}
          <p className="mt-1 flex items-center gap-1.5 text-meta text-text-subtle">
            <CalendarClock className="size-3.5" aria-hidden />
            {g.status === 'achieved' && g.achievedAt
              ? `Reached on ${longDate(g.achievedAt.slice(0, 10))}`
              : g.status === 'missed'
                ? `Ended on ${longDate(g.endDay)}`
                : `By ${longDate(g.endDay)}, ${g.daysLeft} ${g.daysLeft === 1 ? 'day' : 'days'} left`}
          </p>
          <div className="-ml-2 mt-auto flex pt-2">
            <Button variant="ghost" size="sm" onClick={onEdit} disabled={busy}>
              <Pencil className="size-3.5" /> Edit
            </Button>
            {running ? (
              <Button variant="ghost" size="sm" onClick={onToggle} disabled={busy}>
                {g.pausedAt ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
                {g.pausedAt ? 'Resume' : 'Pause'}
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" onClick={onRemove} disabled={busy}>
              <Trash2 className="size-3.5" /> Delete
            </Button>
          </div>
        </div>
      </Card>
    </li>
  );
}

/** Sections whose figures need a SampConnect Network profile. */
const SOCIAL = new Set(['social', 'audience', 'content', 'engagement', 'stories', 'networking']);

function GoalForm({
  goal,
  linked,
  busy,
  onClose,
  onSave,
  side,
}: {
  side: HubSide;
  goal: InsightGoal | null;
  linked: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (g: GoalInput) => Promise<void>;
}) {
  const today = new Date().toLocaleDateString('en-CA');
  const metrics = GOAL_METRICS.filter(
    (m) =>
      metricHere(m) &&
      metricOnSide(m, side) &&
      (side === 'work' || linked || !SOCIAL.has(hubMetric(m).section)),
  );
  const [metric, setMetric] = React.useState<HubMetricId>(goal?.metric ?? metrics[0]!);
  const [target, setTarget] = React.useState(String(goal?.target ?? 10));
  const [startDay, setStart] = React.useState(goal?.startDay ?? today);
  const [endDay, setEnd] = React.useState(goal?.endDay ?? addDays(today, 29));
  const [title, setTitle] = React.useState(goal?.title ?? '');
  const n = Number(target);
  const bad = !Number.isInteger(n) || n < 1 || !startDay || !endDay || endDay < startDay;
  const days = [
    ['1 week', 6],
    ['30 days', 29],
    ['90 days', 89],
  ] as const;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={goal ? 'Edit goal' : 'New goal'}
        description="Progress is counted from your real activity, from the first day on."
      >
        <form
          className="space-y-4"
          data-testid="goal-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!bad) void onSave({ metric, target: n, startDay, endDay, title, side });
          }}
        >
          <label className="block space-y-1">
            <span className="text-label text-text">I want to</span>
            <select
              className={input}
              value={metric}
              onChange={(e) => setMetric(e.target.value as HubMetricId)}
            >
              {hubSections(side).map((s) => {
                const list = metrics.filter((m) => hubMetric(m).section === s.id);
                return list.length ? (
                  <optgroup key={s.id} label={s.label}>
                    {list.map((m) => (
                      <option key={m} value={m}>
                        {hubMetric(m).goal}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
            <span className="block text-meta text-text-subtle">{hubMetric(metric).how}</span>
          </label>
          <label className="block space-y-1">
            <span className="text-label text-text">
              How many{hubMetric(metric).unit === 'days' ? ' days' : ''}
            </span>
            <input
              className={input}
              type="number"
              min={1}
              max={10_000_000}
              step={1}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-label text-text">First day</span>
              <input
                className={input}
                type="date"
                value={startDay}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-label text-text">Deadline</span>
              <input
                className={input}
                type="date"
                min={startDay}
                value={endDay}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {days.map(([l, d]) => (
              <Button
                key={l}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setEnd(addDays(startDay || today, d))}
              >
                {l}
              </Button>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-label text-text">Your own name for it (optional)</span>
            <input
              className={input}
              maxLength={80}
              value={title}
              placeholder={goalTitle({ metric, target: n > 0 ? n : 1 })}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={bad} loading={busy}>
              {goal ? 'Save' : 'Set goal'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

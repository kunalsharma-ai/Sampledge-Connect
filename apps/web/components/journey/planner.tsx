'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import {
  addDays,
  dayDiff,
  journeyCalendar,
  weekStartOf,
  type DayPlan,
  type HabitDay,
  type JourneyCalendarItem,
  type JourneyChallenge,
  type JourneyReview,
  type JourneySection,
} from '@sampledge/contracts';
import { Button, Input, cn, useToast } from '@sampledge/ui';
import { useJourneyData, type Journey } from '@/lib/journey';
import { dayText } from '@/lib/calendy';
import { HabitRow } from './habits';
import {
  Card,
  Chips,
  Empty,
  Field,
  JButton,
  JDialog,
  Page,
  Tabs,
  Waiting,
  fieldClass,
  flip,
  lastDays,
  longDay,
  rowId,
  shortDay,
  weekdaysFrom,
} from './ui';

type Go = (to: JourneySection, start?: { make?: boolean; id?: string }) => void;
const range = (a: string, b: string) =>
  Array.from({ length: dayDiff(a, b) + 1 }, (_, i) => addDays(a, i));
const monthEnd = (d: string) => {
  const x = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + 1);
  return addDays(x.toISOString().slice(0, 10), -1);
};
const addMonth = (d: string, n: number) => {
  const x = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x.toISOString().slice(0, 10);
};
export function DayNav({
  date,
  onChange,
  today,
}: {
  date: string;
  onChange: (d: string) => void;
  today: string;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        size="icon"
        variant="ghost"
        aria-label="Day before"
        onClick={() => onChange(addDays(date, -1))}
      >
        <ChevronLeft className="rtl:rotate-180" />
      </Button>
      <input
        type="date"
        aria-label="Day"
        value={date}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className={cn(fieldClass, 'h-10 !w-auto py-0')}
      />
      <Button
        size="icon"
        variant="ghost"
        aria-label="Day after"
        onClick={() => onChange(addDays(date, 1))}
      >
        <ChevronRight className="rtl:rotate-180" />
      </Button>
      {date !== today ? (
        <Button size="sm" variant="secondary" onClick={() => onChange(today)}>
          Today
        </Button>
      ) : null}
    </div>
  );
}

export function PlannerPage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const [tab, setTab] = React.useState<'day' | 'week' | 'month'>('day');
  const [date, setDate] = React.useState(s.today);
  return (
    <Page
      title="Daily Planner"
      text="Choose what matters, give it a time, and look back on the week."
    >
      <div className="flex flex-wrap items-center gap-3">
        <Tabs
          label="Planner"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'day', name: 'Day' },
            { id: 'week', name: 'Weekly review' },
            { id: 'month', name: 'Monthly review' },
          ]}
        />
        {tab === 'day' ? <DayNav date={date} onChange={setDate} today={s.today} /> : null}
      </div>
      {tab === 'day' ? (
        <DayPlanner key={date} j={j} date={date} go={go} />
      ) : (
        <Review key={tab} j={j} kind={tab} />
      )}
    </Page>
  );
}
const NO_PLAN: DayPlan = { priorities: [], blocks: [], notes: '' };
function DayPlanner({ j, date, go }: { j: Journey; date: string; go: Go }) {
  const { s } = j;
  const isToday = date === s.today;
  const got = useJourneyData<DayPlan>(j, isToday ? null : `/plans/${date}`);
  const [mine, setMine] = React.useState<DayPlan | null>(null);
  const plan = mine ?? (isToday ? s.plan : got.data);
  const [text, setText] = React.useState('');
  const [block, setBlock] = React.useState({ time: '09:00', text: '' });
  const [notes, setNotes] = React.useState<string | null>(null);
  const save = (p: DayPlan) => {
    if (!isToday) setMine(p);
    void j.actions.plan(date, p);
  };
  if (!plan) return <Waiting error={got.error} retry={got.reload} />;
  const line = (
    list: 'priorities' | 'blocks',
    x: { id: string; text: string; done: boolean; time?: string },
  ) => (
    <li
      key={x.id}
      className="flex items-center gap-3 rounded-xl border border-border bg-surface/60 px-3 py-2"
    >
      <input
        type="checkbox"
        aria-label={x.text}
        checked={x.done}
        onChange={() =>
          save({
            ...plan,
            [list]: plan[list].map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)),
          })
        }
        className="size-5 accent-[var(--jy-p)]"
      />
      {x.time ? (
        <span className="w-12 text-meta tabular-nums text-text-muted">{x.time}</span>
      ) : null}
      <span
        className={cn(
          'min-w-0 flex-1 break-words text-label font-normal text-text',
          x.done && 'text-text-muted line-through',
        )}
      >
        {x.text}
      </span>
      <button
        type="button"
        aria-label={`Remove ${x.text}`}
        onClick={() => save({ ...plan, [list]: plan[list].filter((y) => y.id !== x.id) })}
      >
        <X className="size-4 text-text-muted" />
      </button>
    </li>
  );
  const habits = isToday ? j.view.today : [];
  const due = [...j.view.overdue, ...j.view.upcoming].filter(
    (u) => u.date === date || (isToday && u.date < date),
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="What matters most" hint={longDay(date)}>
        <form
          className="mb-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            save({
              ...plan,
              priorities: [...plan.priorities, { id: rowId(), text: text.trim(), done: false }],
            });
            setText('');
          }}
        >
          <Input
            aria-label="New priority"
            placeholder="Finish the first chapter"
            maxLength={200}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <JButton type="submit" disabled={!text.trim() || plan.priorities.length >= 10}>
            <Plus /> Add
          </JButton>
        </form>
        {plan.priorities.length ? (
          <ul className="flex flex-col gap-2">
            {plan.priorities.map((p) => line('priorities', p))}
          </ul>
        ) : (
          <p className="text-meta text-text-muted">Three is a good number.</p>
        )}
      </Card>
      <Card title="The day by time">
        <form
          className="mb-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!block.text.trim()) return;
            save({
              ...plan,
              blocks: [
                ...plan.blocks,
                { id: rowId(), time: block.time, text: block.text.trim(), done: false },
              ].sort((a, b) => a.time.localeCompare(b.time)),
            });
            setBlock({ ...block, text: '' });
          }}
        >
          <input
            type="time"
            required
            aria-label="Time"
            value={block.time}
            onChange={(e) => setBlock({ ...block, time: e.target.value })}
            className={cn(fieldClass, 'h-10 !w-28 py-0')}
          />
          <Input
            aria-label="What"
            placeholder="Walk in the park"
            maxLength={200}
            value={block.text}
            onChange={(e) => setBlock({ ...block, text: e.target.value })}
          />
          <Button
            type="submit"
            variant="secondary"
            disabled={!block.text.trim() || plan.blocks.length >= 40}
          >
            Add
          </Button>
        </form>
        {plan.blocks.length ? (
          <ul className="flex flex-col gap-2">{plan.blocks.map((b) => line('blocks', b))}</ul>
        ) : (
          <p className="text-meta text-text-muted">Give your day a shape, or leave it open.</p>
        )}
      </Card>
      {habits.length || due.length ? (
        <Card title="Habits and dates" className="lg:col-span-2">
          <ul className="grid gap-2 lg:grid-cols-2">
            {habits.map((h) => (
              <HabitRow
                key={h.habitId}
                j={j}
                h={h}
                date={date}
                onOpen={() => go('habits', { id: h.habitId })}
              />
            ))}
          </ul>
          <ul className="mt-2 flex flex-col gap-1">
            {due.map((u) => (
              <li key={`${u.goalId}${u.id}`}>
                <button
                  type="button"
                  onClick={() => go('goals', { id: u.goalId })}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-label font-normal text-text hover:bg-surface-raised"
                >
                  <span aria-hidden>{u.icon}</span>
                  <span className="flex-1 truncate">{u.title}</span>
                  <span
                    className={cn(
                      'text-meta',
                      u.date < s.today ? 'text-danger' : 'text-text-muted',
                    )}
                  >
                    {u.date < s.today ? `Was due ${shortDay(u.date)}` : 'Due'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Card title="Notes for the day" className="lg:col-span-2">
        <textarea
          rows={3}
          aria-label="Notes for the day"
          maxLength={4000}
          value={notes ?? plan.notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== null && notes !== plan.notes && save({ ...plan, notes })}
          className={fieldClass}
        />
      </Card>
    </div>
  );
}

const ASKS = [
  { id: 'wins', name: 'What went well?' },
  { id: 'challenges', name: 'What was hard?' },
  { id: 'learned', name: 'What did you learn?' },
  { id: 'next', name: 'What comes next?' },
] as const;
function Review({ j, kind }: { j: Journey; kind: 'week' | 'month' }) {
  const { s, view } = j;
  const { toast } = useToast();
  const [at, setAt] = React.useState(() =>
    kind === 'week' ? weekStartOf(s.today, s.prefs.weekStart) : `${s.today.slice(0, 7)}-01`,
  );
  const key = kind === 'week' ? at : at.slice(0, 7);
  const got = useJourneyData<JourneyReview>(j, `/reviews/${key}`);
  const [edit, setEdit] = React.useState<{ key: string; v: JourneyReview } | null>(null);
  const v = edit?.key === key ? edit.v : got.fresh ? got.data : null;
  const [busy, setBusy] = React.useState(false);
  const step = (n: number) => setAt(kind === 'week' ? addDays(at, n * 7) : addMonth(at, n));
  const end = kind === 'week' ? addDays(at, 6) : monthEnd(at);
  const days = view.month.filter((d) => d.date >= at && d.date <= end);
  const planned = days.reduce((n, d) => n + d.planned, 0);
  const put = (p: Partial<JourneyReview>) => v && setEdit({ key, v: { ...v, ...p } });
  return (
    <Card
      title={
        kind === 'week'
          ? `${shortDay(at)} to ${shortDay(end)}`
          : dayText(at, { month: 'long', year: 'numeric' })
      }
      hint={
        planned
          ? `${days.reduce((n, d) => n + d.done, 0)} of ${planned} planned habit days done`
          : undefined
      }
      action={
        <span className="flex">
          <Button size="icon" variant="ghost" aria-label="Earlier" onClick={() => step(-1)}>
            <ChevronLeft className="rtl:rotate-180" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Later"
            disabled={end >= s.today}
            onClick={() => step(1)}
          >
            <ChevronRight className="rtl:rotate-180" />
          </Button>
        </span>
      }
    >
      {!v ? (
        <Waiting error={got.error} retry={got.reload} />
      ) : (
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await j.request('PUT', `/reviews/${key}`, v);
              toast({ title: 'Review saved', tone: 'success' });
            } catch (err) {
              toast({ title: (err as Error).message, tone: 'danger' });
            }
            setBusy(false);
          }}
        >
          {ASKS.map((a) => (
            <Field key={a.id} label={a.name}>
              <textarea
                rows={4}
                maxLength={4000}
                value={v[a.id]}
                onChange={(e) => put({ [a.id]: e.target.value })}
                className={fieldClass}
              />
            </Field>
          ))}
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <span className="text-label text-text">How was it?</span>
            <Chips
              label="How was it?"
              value={v.rating ?? 0}
              onChange={(r) => put({ rating: v.rating === r ? null : r })}
              options={[1, 2, 3, 4, 5].map((id) => ({ id, name: '★'.repeat(id) }))}
            />
            <JButton
              type="submit"
              className="ms-auto"
              loading={busy}
              disabled={!j.online || edit?.key !== key}
            >
              Save review
            </JButton>
          </div>
        </form>
      )}
    </Card>
  );
}

// ─── calendar ────────────────────────────────────────────────────────────────

const VIEWS = [
  { id: 'day', name: 'Day' },
  { id: 'week', name: 'Week' },
  { id: 'month', name: 'Month' },
  { id: 'year', name: 'Year' },
  { id: 'agenda', name: 'Agenda' },
] as const;
type View = (typeof VIEWS)[number]['id'];
const KINDS = [
  { id: 'habit', name: 'Habits' },
  { id: 'goal', name: 'Goals' },
  { id: 'milestone', name: 'Milestones' },
  { id: 'step', name: 'Steps' },
  { id: 'challenge', name: 'Challenges' },
] as const;
const STATE = {
  done: { mark: '✓', name: 'done' },
  missed: { mark: '✕', name: 'missed' },
  rest: { mark: '☾', name: 'rest day' },
  open: { mark: '○', name: 'today' },
  upcoming: { mark: '', name: 'upcoming' },
};
export function CalendarPage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const { toast } = useToast();
  const [view, setView] = React.useState<View>('month');
  const [at, setAt] = React.useState(s.today);
  const [kinds, setKinds] = React.useState<string[]>(KINDS.map((k) => k.id));
  const [pick, setPick] = React.useState<JourneyCalendarItem | null>(null);
  const ws = s.prefs.weekStart;
  const from =
    view === 'day' || view === 'agenda'
      ? at
      : view === 'week'
        ? weekStartOf(at, ws)
        : view === 'month'
          ? weekStartOf(`${at.slice(0, 7)}-01`, ws)
          : `${at.slice(0, 4)}-01-01`;
  const to =
    view === 'day'
      ? at
      : view === 'agenda'
        ? addDays(at, 29)
        : view === 'week'
          ? addDays(from, 6)
          : view === 'month'
            ? addDays(weekStartOf(monthEnd(at), ws), 6)
            : `${at.slice(0, 4)}-12-31`;
  // The last 35 days are already here; older ones are read when they are opened.
  const old = from < lastDays(s.today, 35)[0]!;
  const past = useJourneyData<HabitDay[]>(
    j,
    old ? `/days?from=${from}&to=${to > s.today ? s.today : to}` : null,
  );
  const challenges = useJourneyData<JourneyChallenge[]>(j, '/challenges', 'both');
  const items = React.useMemo(
    () =>
      journeyCalendar({
        from,
        to,
        today: s.today,
        habits: s.habits,
        days: old
          ? [
              ...(past.data ?? []).filter(
                (d) => !s.days.some((x) => x.habitId === d.habitId && x.date === d.date),
              ),
              ...s.days,
            ]
          : s.days,
        goals: s.goals,
        challenges: challenges.data ?? [],
        prefs: s.prefs,
      }).filter((i) => kinds.includes(i.kind)),
    [from, to, s, old, past.data, challenges.data, kinds],
  );
  const on = React.useMemo(() => {
    const m = new Map<string, JourneyCalendarItem[]>();
    for (const i of items) m.set(i.date, [...(m.get(i.date) ?? []), i]);
    return m;
  }, [items]);
  const shift = (n: number) =>
    setAt(
      view === 'month'
        ? addMonth(at, n)
        : view === 'year'
          ? `${Number(at.slice(0, 4)) + n}-01-01`
          : addDays(at, n * (view === 'day' ? 1 : view === 'week' ? 7 : 30)),
    );
  const canMove = (i: JourneyCalendarItem) =>
    i.kind === 'goal' ||
    i.kind === 'milestone' ||
    i.kind === 'step' ||
    (i.kind === 'habit' && i.state !== 'done' && i.date >= s.today);
  const move = (i: JourneyCalendarItem, date: string) => {
    if (date === i.date) return;
    if (i.kind === 'habit') {
      if (date < s.today)
        return toast({ title: 'A habit can only move to today or later', tone: 'danger' });
      void j.actions.move(i.habitId!, i.date, date);
      return toast({ title: `Moved to ${shortDay(date)}`, tone: 'success' });
    }
    const g = s.goals.find((x) => x.goalId === i.goalId);
    if (!g) return;
    if (i.kind === 'goal') {
      if (date < g.startDate)
        return toast({ title: 'A goal can’t end before it starts', tone: 'danger' });
      void j.actions.updateGoal(g.goalId, { targetDate: date });
    } else if (i.kind === 'milestone')
      void j.actions.updateGoal(g.goalId, {
        milestones: g.milestones.map((m) => (m.id === i.id ? { ...m, date } : m)),
      });
    else
      void j.actions.updateGoal(g.goalId, {
        steps: g.steps.map((x) =>
          x.id === i.id
            ? { ...x, due: date, start: x.start && x.start > date ? date : x.start }
            : x,
        ),
      });
    toast({ title: `Moved to ${shortDay(date)}`, tone: 'success' });
  };
  const chip = (i: JourneyCalendarItem, wide = false) => (
    <button
      key={i.id}
      type="button"
      draggable={canMove(i)}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', i.id)}
      onClick={() => setPick(i)}
      title={`${i.title}, ${STATE[i.state].name}`}
      className={cn(
        'flex w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-start text-meta text-text',
        wide && 'gap-2 rounded-xl px-3 py-2.5 text-label font-normal',
        i.state === 'done' && 'opacity-75',
      )}
      style={{
        background: `color-mix(in srgb, ${i.state === 'missed' ? 'var(--jy-missed)' : i.color} 20%, var(--sc-color-surface))`,
        borderInlineStart: `3px solid ${i.state === 'missed' ? 'var(--jy-missed)' : i.color}`,
      }}
    >
      <span aria-hidden>{i.kind === 'milestone' ? '🚩' : i.icon}</span>
      <span className="min-w-0 flex-1 truncate">{i.title}</span>
      {wide && i.time ? <span className="text-meta text-text-muted">{i.time}</span> : null}
      <span className="sr-only">{STATE[i.state].name}</span>
      <span aria-hidden>{STATE[i.state].mark}</span>
    </button>
  );
  const drop = (date: string) => ({
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => {
      const i = items.find((x) => x.id === e.dataTransfer.getData('text/plain'));
      if (i) move(i, date);
    },
  });
  const title =
    view === 'year'
      ? at.slice(0, 4)
      : view === 'month'
        ? dayText(at, { month: 'long', year: 'numeric' })
        : view === 'day'
          ? longDay(at)
          : `${shortDay(from)} to ${shortDay(to)}`;
  return (
    <Page
      title="Calendar"
      text="Habits, goals, milestones and challenges in one place. Drag something to another day, or open it to move it."
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" aria-label="Earlier" onClick={() => shift(-1)}>
          <ChevronLeft className="rtl:rotate-180" />
        </Button>
        <h2
          className="min-w-40 text-center font-display text-body font-semibold text-text"
          aria-live="polite"
        >
          {title}
        </h2>
        <Button size="icon" variant="ghost" aria-label="Later" onClick={() => shift(1)}>
          <ChevronRight className="rtl:rotate-180" />
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setAt(s.today)}>
          Today
        </Button>
        <span className="ms-auto">
          <Tabs label="Calendar view" value={view} onChange={setView} tabs={VIEWS} />
        </span>
      </div>
      <Chips
        label="Show"
        value={kinds}
        onChange={(k) => setKinds(flip(kinds, k))}
        options={KINDS}
      />
      {old && past.error ? <Waiting error={past.error} retry={past.reload} /> : null}
      {view === 'month' ? (
        <div className="jy-card overflow-hidden">
          <div className="grid grid-cols-7 border-b border-border text-center text-meta text-text-muted">
            {weekdaysFrom(ws).map((d) => (
              <span key={d.id} className="py-2">
                {d.name}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {range(from, to).map((d) => {
              const list = on.get(d) ?? [];
              return (
                <div
                  key={d}
                  {...drop(d)}
                  className={cn(
                    'min-h-20 min-w-0 border-b border-e border-border p-1 sm:min-h-28',
                    d.slice(0, 7) !== at.slice(0, 7) && 'opacity-45',
                  )}
                >
                  <button
                    type="button"
                    aria-label={`${longDay(d)}, ${list.length} things`}
                    onClick={() => {
                      setAt(d);
                      setView('day');
                    }}
                    className={cn(
                      'mb-1 grid size-6 place-items-center rounded-full text-meta tabular-nums hover:bg-surface-raised',
                      d === s.today
                        ? 'bg-[var(--jy-p)] font-bold text-white hover:bg-[var(--jy-p)]'
                        : 'text-text-muted',
                    )}
                  >
                    {Number(d.slice(8))}
                  </button>
                  <div className="hidden flex-col gap-0.5 sm:flex">
                    {list.slice(0, 3).map((i) => chip(i))}
                    {list.length > 3 ? (
                      <span className="ps-1 text-meta text-text-subtle">
                        {list.length - 3} more
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden>
                    {list.slice(0, 6).map((i) => (
                      <span
                        key={i.id}
                        className="size-1.5 rounded-full"
                        style={{ background: i.state === 'missed' ? 'var(--jy-missed)' : i.color }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : view === 'year' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 12 }, (_, m) => {
            const first = `${at.slice(0, 4)}-${String(m + 1).padStart(2, '0')}-01`;
            const days = range(first, monthEnd(first));
            const lead = dayDiff(weekStartOf(first, ws), first);
            return (
              <button
                key={first}
                type="button"
                onClick={() => {
                  setAt(first);
                  setView('month');
                }}
                className="jy-card p-3 text-start"
              >
                <span className="mb-2 block text-label text-text">
                  {dayText(first, { month: 'long' })}
                </span>
                <span className="grid grid-cols-7 gap-1">
                  {Array.from({ length: lead }, (_, i) => (
                    <span key={i} />
                  ))}
                  {days.map((d) => {
                    const list = on.get(d) ?? [];
                    const done = list.filter((i) => i.state === 'done').length;
                    const mark = list.some((i) => i.kind !== 'habit');
                    return (
                      <span
                        key={d}
                        title={`${shortDay(d)}: ${list.length ? `${done} of ${list.length} done` : 'nothing'}`}
                        className={cn(
                          'grid aspect-square place-items-center rounded text-[10px] tabular-nums text-text-muted',
                          d === s.today && 'ring-2 ring-[var(--jy-p)]',
                          mark && 'font-bold text-text',
                        )}
                        style={{
                          background: done
                            ? `color-mix(in srgb, var(--jy-good) ${20 + (done / list.length) * 50}%, var(--sc-color-surface))`
                            : list.length
                              ? 'var(--sc-color-surface-sunken)'
                              : undefined,
                        }}
                      >
                        {Number(d.slice(8))}
                      </span>
                    );
                  })}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className={cn('grid gap-3', view === 'week' && 'md:grid-cols-7 md:gap-1.5')}>
          {range(from, to)
            .filter((d) => view !== 'agenda' || on.has(d))
            .map((d) => (
              <section
                key={d}
                {...drop(d)}
                className={cn(
                  'jy-card p-3',
                  view === 'week' && 'md:min-h-64 md:p-2',
                  d === s.today && 'ring-2 ring-[var(--jy-p)]',
                )}
              >
                <h3 className="mb-2 text-label text-text">
                  {view === 'week' ? dayText(d, { weekday: 'short', day: 'numeric' }) : longDay(d)}
                </h3>
                <div className="flex flex-col gap-1.5">
                  {(on.get(d) ?? []).map((i) => chip(i, view !== 'week'))}
                  {!on.has(d) && view === 'day' ? (
                    <p className="text-meta text-text-muted">Nothing on this day.</p>
                  ) : null}
                </div>
              </section>
            ))}
          {view === 'agenda' && !items.length ? (
            <Empty
              icon="📅"
              title="Nothing planned"
              text="Goals with dates and planned habits appear here."
            />
          ) : null}
        </div>
      )}
      <p className="text-meta text-text-muted">
        ✓ done · ✕ missed · ☾ rest day · ○ still open today. Goals and milestones also show in My
        Calendar.
      </p>
      {pick ? (
        <JDialog
          title={`${pick.icon} ${pick.title}`}
          description={`${longDay(pick.date)}, ${STATE[pick.state].name}`}
          onClose={() => setPick(null)}
        >
          {canMove(pick) ? (
            <Field label="Move it to">
              <input
                type="date"
                min={pick.kind === 'habit' ? s.today : undefined}
                defaultValue={pick.date}
                onChange={(e) => {
                  if (!e.target.value) return;
                  move(pick, e.target.value);
                  setPick(null);
                }}
                className={fieldClass}
              />
            </Field>
          ) : null}
          <div className="mt-4 flex justify-end">
            <JButton
              onClick={() => {
                if (pick.goalId) go('goals', { id: pick.goalId });
                else if (pick.habitId) go('habits', { id: pick.habitId });
                else go('challenges');
              }}
            >
              Open
            </JButton>
          </div>
        </JDialog>
      ) : null}
    </Page>
  );
}

'use client';
import * as React from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  CalendarDays,
  Check,
  Copy,
  Flame as FlameIcon,
  Minus,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  Share2,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  HABIT_IDEAS,
  HABIT_KINDS,
  HABIT_SCHEDULES,
  JOURNEY_PRIORITIES,
  addDays,
  canLogDay,
  habitDayState,
  habitProblem,
  habitShare,
  habitSum,
  habitTarget,
  isPlanned,
  journeyDays,
  newHabitFields,
  scheduleText,
  tapHabit,
  uuidv7,
  weekStartOf,
  type HabitDay,
  type HabitFields,
  type JourneyHabit,
  type LogHabit,
} from '@sampledge/contracts';
import { Button, Input, Switch, cn, useToast } from '@sampledge/ui';
import { clockText } from '@/lib/calendy';
import { useJourneyData, type Journey } from '@/lib/journey';
import {
  Bar,
  Card,
  Chips,
  ColorPick,
  Confirm,
  Empty,
  Field,
  Flame,
  Group,
  IconPick,
  JButton,
  JDialog,
  Num,
  Page,
  PicturePick,
  Ring,
  Select,
  Tabs,
  Tile,
  WEEKDAYS,
  fieldClass,
  flip,
  lastDays,
  longDay,
  plural,
  rowId,
  shortDay,
  weekdaysFrom,
} from './ui';

const STATE_WORDS = {
  done: 'Done',
  part: 'Started',
  missed: 'Missed',
  rest: 'Rest day',
  protected: 'Protected',
  open: 'To do',
  upcoming: 'Coming up',
  free: 'Not planned',
} as const;
const STATE_COLORS: Record<keyof typeof STATE_WORDS, string> = {
  done: 'var(--jy-good)',
  part: '#f59e0b',
  missed: 'var(--jy-missed)',
  rest: '#a78bfa',
  protected: '#0ea5e9',
  open: 'var(--jy-p)',
  upcoming: 'color-mix(in srgb, var(--jy-p) 40%, transparent)',
  free: 'color-mix(in srgb, var(--sc-color-text) 12%, transparent)',
};
export const dayOf = (j: Journey, h: string, date: string) => j.view.by.get(h)?.get(date);
/** "5 of 8 glasses" */
export function amount(h: JourneyHabit, day: HabitDay | undefined, date: string): string {
  const target = habitTarget(h, date);
  if (h.kind === 'yesno') return day?.answeredNo ? 'No' : day?.done ? 'Yes' : 'Yes or no?';
  if (h.kind === 'check' && target === 1) return day?.done ? 'Done' : 'Tap when done';
  const unit = h.kind === 'checklist' ? 'steps' : h.kind === 'check' ? 'times' : h.unit;
  return `${day?.value ?? 0} of ${target}${unit ? ` ${unit}` : ''}`;
}

/** One habit on one day: a tap finishes it, the rest of the row opens it. */
export function HabitRow({
  j,
  h,
  date,
  onOpen,
}: {
  j: Journey;
  h: JourneyHabit;
  date: string;
  onOpen: () => void;
}) {
  const day = dayOf(j, h.habitId, date);
  const share = habitShare(h, day, habitTarget(h, date));
  const can = canLogDay(date, j.s.today) && h.status === 'active';
  const [pop, setPop] = React.useState(false);
  const save = (l: LogHabit) => void j.actions.log(h.habitId, date, l);
  const tap = () => {
    const l = tapHabit(h, day, date);
    if (!l) return onOpen();
    if (!day?.done) {
      setPop(true);
      setTimeout(() => setPop(false), 500);
    }
    save(l);
  };
  const steps =
    h.kind === 'count' ||
    h.kind === 'quantity' ||
    h.kind === 'duration' ||
    h.kind === 'progressive';
  const step = h.kind === 'duration' ? 5 : habitTarget(h, date) >= 20 ? 5 : 1;
  const bump = (n: number) =>
    save({ value: Math.max(0, Math.round(((day?.value ?? 0) + n) * 100) / 100) });
  return (
    <li
      className="jy-card jy-lift flex items-center gap-3 p-3"
      style={{ '--jy-tone': h.color } as React.CSSProperties}
      data-testid="habit-row"
      data-done={day?.done || undefined}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 text-start"
      >
        <Tile icon={h.icon} color={h.color} size={42} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={cn('truncate text-label text-text', day?.done && 'text-text-muted')}>
              {h.name}
            </span>
            {h.priority === 'high' ? (
              <span className="shrink-0 rounded-full bg-warning/15 px-2 text-meta text-text">
                High
              </span>
            ) : null}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-meta text-text-muted">
            {day?.mark ? STATE_WORDS[day.mark] : amount(h, day, date)}
            {h.streak.current > 0 ? (
              <span className="inline-flex items-center gap-0.5">
                <FlameIcon className="size-3.5 text-[#f97316]" />
                {plural(h.streak.current, h.streak.unit)}
              </span>
            ) : null}
            {h.reminders[0] ? (
              <span className="inline-flex items-center gap-0.5">
                <Bell className="size-3" />
                {clockText(h.reminders[0])}
              </span>
            ) : null}
          </span>
          {!day?.done && share > 0 ? (
            <Bar value={share * 100} color={h.color} label={`${h.name} today`} className="mt-1.5" />
          ) : null}
        </span>
      </button>
      {can && steps && !day?.done ? (
        <span className="hidden items-center gap-0.5 sm:flex">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`Less ${h.name}`}
            onClick={() => bump(-step)}
          >
            <Minus />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`More ${h.name}`}
            onClick={() => bump(step)}
          >
            <Plus />
          </Button>
        </span>
      ) : null}
      {can && h.kind === 'yesno' && !day?.done ? (
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={`${h.name}: no`}
          aria-pressed={!!day?.answeredNo}
          onClick={() => save({ answeredNo: !day?.answeredNo })}
        >
          <X className={day?.answeredNo ? 'text-danger' : undefined} />
        </Button>
      ) : null}
      <button
        type="button"
        disabled={!can}
        onClick={tap}
        aria-pressed={!!day?.done}
        aria-label={day?.done ? `${h.name} is done. Undo` : `Complete ${h.name}`}
        className={cn(
          'grid size-11 shrink-0 place-items-center rounded-full border-2 transition-colors disabled:opacity-40',
          pop && 'jy-pop',
        )}
        style={{
          borderColor: day?.done
            ? 'var(--jy-good)'
            : `color-mix(in srgb, ${h.color} 65%, transparent)`,
          background: day?.done
            ? 'linear-gradient(150deg, #34d399, #059669)'
            : `conic-gradient(color-mix(in srgb, ${h.color} 35%, transparent) ${share * 360}deg, transparent 0)`,
        }}
      >
        <Check
          className="size-5"
          strokeWidth={3}
          color={day?.done ? '#fff' : h.color}
          opacity={day?.done ? 1 : 0.55}
        />
      </button>
    </li>
  );
}

// ─── the section ─────────────────────────────────────────────────────────────

export function HabitsPage({
  j,
  start,
  onStarted,
  onShare,
}: {
  j: Journey;
  /** Opened from elsewhere: a new habit, or one of them. */
  start: { make?: boolean; id?: string } | null;
  onStarted: () => void;
  onShare?: (h: JourneyHabit) => void;
}) {
  const { s, view } = j;
  const [date, setDate] = React.useState(s.today);
  const [tab, setTab] = React.useState<'today' | 'all' | 'paused' | 'archived'>('today');
  const [category, setCategory] = React.useState('');
  const [edit, setEdit] = React.useState<Partial<HabitFields> | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!start) return;
    if (start.make) setEdit({});
    if (start.id) setOpen(start.id);
    onStarted();
  }, [start, onStarted]);
  const planned = s.habits.filter((h) => {
    if (h.status !== 'active') return false;
    const st = habitDayState(h, date, dayOf(j, h.habitId, date), s.today, s.prefs.restDays);
    return st !== 'free';
  });
  const shown = (
    tab === 'today'
      ? date === s.today
        ? [...view.today, ...planned.filter((h) => !view.today.includes(h))]
        : planned
      : s.habits.filter((h) => (tab === 'all' ? h.status !== 'archived' : h.status === tab))
  ).filter((h) => !category || h.categoryId === category);
  const used = s.prefs.categories.filter((c) => s.habits.some((h) => h.categoryId === c.id));
  const current = open ? s.habits.find((h) => h.habitId === open) : null;
  const week = lastDays(s.today, 7);
  const stats = journeyDays(s.habits, view.by, week[0]!, s.today, s.today, s.prefs.restDays);
  return (
    <Page
      title="My Habits"
      text="Small things, done often. One tap marks them done."
      action={
        <JButton onClick={() => setEdit({})} data-testid="new-habit">
          <Plus /> New habit
        </JButton>
      }
    >
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="The last seven days">
        {week.map((d, i) => {
          const x = stats[i]!;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={date === d && tab === 'today'}
              aria-label={`${longDay(d)}, ${x.done} of ${x.planned} done`}
              onClick={() => {
                setDate(d);
                setTab('today');
              }}
              className="jy-card jy-chip flex flex-col items-center gap-1 !rounded-2xl py-2"
            >
              <span className="text-meta">{WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]}</span>
              <Ring
                value={x.planned ? Math.round((x.done / x.planned) * 100) : null}
                size={36}
                width={4}
                color="var(--jy-good)"
                label={shortDay(d)}
              >
                <span className="text-meta font-semibold text-text">{Number(d.slice(8))}</span>
              </Ring>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          label="Which habits"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'today', name: date === s.today ? 'Today' : shortDay(date) },
            { id: 'all', name: 'All' },
            { id: 'paused', name: 'Paused' },
            { id: 'archived', name: 'Archived' },
          ]}
        />
        {used.length > 1 ? (
          <Select
            label="Category"
            className="ms-auto !w-auto"
            value={category}
            onChange={setCategory}
            options={[
              { id: '', name: 'All categories' },
              ...used.map((c) => ({ id: c.id, name: c.name })),
            ]}
          />
        ) : null}
      </div>
      {shown.length ? (
        <ul className="grid gap-2.5 xl:grid-cols-2">
          {shown.map((h) =>
            tab === 'today' ? (
              <HabitRow key={h.habitId} j={j} h={h} date={date} onOpen={() => setOpen(h.habitId)} />
            ) : (
              <li key={h.habitId}>
                <button
                  type="button"
                  onClick={() => setOpen(h.habitId)}
                  className="jy-card flex w-full items-center gap-3 p-3 text-start"
                >
                  <Tile icon={h.icon} color={h.color} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-label text-text">{h.name}</span>
                    <span className="block truncate text-meta text-text-muted">
                      {scheduleText(h)} · {plural(h.streak.total, 'day')} done
                    </span>
                  </span>
                  <span className="text-meta text-text-muted">
                    {h.status === 'active'
                      ? `🔥 ${h.streak.current}`
                      : h.status === 'paused'
                        ? 'Paused'
                        : 'Archived'}
                  </span>
                </button>
              </li>
            ),
          )}
        </ul>
      ) : s.habits.length ? (
        <Card>
          <Empty
            icon={tab === 'today' ? '🌤️' : '🗂️'}
            title={tab === 'today' ? 'Nothing planned' : 'Nothing here'}
            text={
              tab === 'today' ? 'This day is free. Enjoy it.' : 'No habits match what you chose.'
            }
          />
        </Card>
      ) : (
        <Card title="Start with one" hint="Pick an idea and make it yours, or write your own.">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {HABIT_IDEAS.map((i) => (
              <li key={i.name}>
                <button
                  type="button"
                  onClick={() => setEdit(i)}
                  className="jy-card flex h-full w-full items-center gap-3 p-3 text-start"
                >
                  <Tile icon={i.icon!} color={i.color!} size={36} />
                  <span className="text-label font-normal text-text">{i.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {edit ? <HabitForm j={j} from={edit} onClose={() => setEdit(null)} /> : null}
      {current ? (
        <HabitDialog
          key={current.habitId}
          j={j}
          h={current}
          date={canLogDay(date, s.today) ? date : s.today}
          onClose={() => setOpen(null)}
          onCopy={(f) => {
            setOpen(null);
            setEdit(f);
          }}
          onShare={onShare && (() => onShare(current))}
        />
      ) : null}
    </Page>
  );
}

// ─── one habit ───────────────────────────────────────────────────────────────

const copyOf = (h: JourneyHabit): Partial<HabitFields> => {
  const f = {} as Record<string, unknown>;
  for (const k of Object.keys(newHabitFields({ name: '', startDate: '' })))
    f[k] = h[k as keyof JourneyHabit];
  return f as Partial<HabitFields>;
};

function HabitDialog({
  j,
  h,
  date: first,
  onClose,
  onCopy,
  onShare,
}: {
  j: Journey;
  h: JourneyHabit;
  date: string;
  onClose: () => void;
  onCopy: (f: Partial<HabitFields>) => void;
  onShare?: () => void;
}) {
  const { s, actions } = j;
  const [date, setDate] = React.useState(first);
  const [edit, setEdit] = React.useState(false);
  const [remove, setRemove] = React.useState(false);
  const [moving, setMoving] = React.useState('');
  const { toast } = useToast();
  const day = dayOf(j, h.habitId, date);
  const [note, setNote] = React.useState(day?.note ?? '');
  React.useEffect(() => setNote(day?.note ?? ''), [date, day?.note]);
  const target = habitTarget(h, date);
  const state = habitDayState(h, date, day, s.today, s.prefs.restDays);
  const log = (l: LogHabit) => void actions.log(h.habitId, date, l);
  const can = canLogDay(date, s.today) && h.status === 'active';
  const from = weekStartOf(s.today, s.prefs.weekStart);
  const mine = [...(j.view.by.get(h.habitId)?.values() ?? [])];
  const sums = [
    { name: 'This week', goal: h.weeklyTarget, n: habitSum(h, mine, from, s.today) },
    {
      name: 'This month',
      goal: h.monthlyTarget,
      n: habitSum(h, mine, `${s.today.slice(0, 7)}-01`, s.today),
    },
  ].filter((x) => x.goal);
  const category = s.prefs.categories.find((c) => c.id === h.categoryId);
  const goal = s.goals.find((g) => g.goalId === h.goalId);
  if (edit)
    return <HabitForm j={j} from={copyOf(h)} id={h.habitId} onClose={() => setEdit(false)} />;
  return (
    <JDialog
      title={h.name}
      description={h.description || undefined}
      onClose={onClose}
      testId="habit-dialog"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <Tile icon={h.icon} color={h.color} size={56} />
          <div className="min-w-0 flex-1 text-meta text-text-muted">
            <p>
              {scheduleText(h)}
              {category ? ` · ${category.name}` : ''}
            </p>
            <p>
              🔥 {plural(h.streak.current, h.streak.unit)} now, longest {h.streak.longest}, done{' '}
              {plural(h.streak.total, 'time')}
            </p>
            {goal ? <p>For the goal “{goal.title}”</p> : null}
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Last four weeks">
          {lastDays(s.today, 28).map((d) => {
            const st = habitDayState(h, d, dayOf(j, h.habitId, d), s.today, s.prefs.restDays);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={date === d}
                aria-label={`${longDay(d)}: ${STATE_WORDS[st]}`}
                title={`${shortDay(d)}: ${STATE_WORDS[st]}`}
                onClick={() => setDate(d)}
                className={cn(
                  'grid h-9 place-items-center rounded-lg text-meta font-medium',
                  date === d && 'ring-2 ring-text ring-offset-1 ring-offset-surface',
                )}
                style={{
                  background:
                    st === 'done'
                      ? STATE_COLORS.done
                      : `color-mix(in srgb, ${STATE_COLORS[st]} 26%, transparent)`,
                  color: st === 'done' ? '#fff' : undefined,
                }}
              >
                {st === 'missed'
                  ? '×'
                  : st === 'rest'
                    ? '☾'
                    : st === 'protected'
                      ? '🛡'
                      : Number(d.slice(8))}
              </button>
            );
          })}
        </div>

        <section className="rounded-xl bg-surface-sunken p-3">
          <p className="mb-2 flex items-center justify-between text-label text-text">
            {longDay(date)}{' '}
            <span className="text-meta font-normal text-text-muted">{STATE_WORDS[state]}</span>
          </p>
          {can ? (
            <>
              {h.kind === 'checklist' ? (
                <ul className="flex flex-col gap-1">
                  {h.checklist.map((c) => {
                    const checks = day?.checks ?? [];
                    return (
                      <li key={c.id}>
                        <label className="flex items-center gap-2 py-1 text-label font-normal text-text">
                          <input
                            type="checkbox"
                            className="size-4 accent-[var(--jy-p)]"
                            checked={checks.includes(c.id)}
                            onChange={() => log({ checks: flip(checks, c.id) })}
                          />
                          {c.text}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : h.kind === 'yesno' ? (
                <Chips
                  label={h.name}
                  value={day?.done ? 'yes' : day?.answeredNo ? 'no' : ''}
                  onChange={(v) =>
                    log(v === 'yes' ? { value: 1, answeredNo: false } : { answeredNo: true })
                  }
                  options={[
                    { id: 'yes', name: 'Yes' },
                    { id: 'no', name: 'No' },
                  ]}
                />
              ) : h.kind === 'rating' ? (
                <Chips
                  label="Your score"
                  value={day?.value ?? 0}
                  onChange={(value) => log({ value: value === day?.value ? 0 : value })}
                  options={Array.from({ length: h.ratingMax }, (_, i) => ({
                    id: i + 1,
                    name: String(i + 1),
                  }))}
                />
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label="Less"
                    onClick={() => log({ value: Math.max(0, (day?.value ?? 0) - 1) })}
                  >
                    <Minus />
                  </Button>
                  <AmountInput value={day?.value ?? 0} onSave={(value) => log({ value })} />
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label="More"
                    onClick={() => log({ value: (day?.value ?? 0) + 1 })}
                  >
                    <Plus />
                  </Button>
                  <span className="text-meta text-text-muted">
                    of {target} {h.kind === 'check' ? 'times' : h.unit}
                  </span>
                  {!day?.done ? (
                    <JButton size="sm" className="ms-auto" onClick={() => log({ value: target })}>
                      <Check /> Done
                    </JButton>
                  ) : null}
                </div>
              )}
              <input
                aria-label="Note for this day"
                placeholder="A note for this day"
                value={note}
                maxLength={500}
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => note !== (day?.note ?? '') && log({ note })}
                className={cn(fieldClass, 'mt-2')}
              />
            </>
          ) : (
            <p className="text-meta text-text-muted">
              {date > s.today
                ? 'This day has not come yet.'
                : 'Days can be filled in for a week. After that they stay as they were.'}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {date === s.today && !day?.done && isPlanned(h, date) ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void actions.mark(h.habitId, date, day?.mark ? null : 'rest')}
              >
                <Moon /> {day?.mark ? 'No rest today' : 'Rest today'}
              </Button>
            ) : null}
            {s.prefs.protection &&
            canLogDay(date, s.today) &&
            date < s.today &&
            (state === 'missed' || state === 'part') ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={!s.protection.left}
                onClick={() => void actions.mark(h.habitId, date, 'protected')}
              >
                <Shield /> Protect this day ({s.protection.left} left)
              </Button>
            ) : null}
            {date === s.today && isPlanned(h, date) && !day?.done && h.schedule.type !== 'daily' ? (
              <label className="flex items-center gap-2 text-meta text-text-muted">
                <CalendarDays className="size-4" /> Move to
                <input
                  type="date"
                  min={addDays(s.today, 1)}
                  value={moving}
                  onChange={(e) => {
                    setMoving(e.target.value);
                    if (e.target.value > s.today)
                      void actions.move(h.habitId, date, e.target.value);
                  }}
                  className={cn(fieldClass, '!w-auto py-1')}
                />
              </label>
            ) : null}
            {h.reminders.length && date === s.today && !day?.done ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  void actions.snooze(h.habitId, 30);
                  toast({ title: 'I’ll remind you in 30 minutes', tone: 'success' });
                }}
              >
                <Bell /> Remind me in 30 min
              </Button>
            ) : null}
          </div>
        </section>
        {sums.map((x) => (
          <div key={x.name}>
            <p className="mb-1 flex justify-between text-meta text-text-muted">
              <span>{x.name}</span>
              <span>
                {x.n} of {x.goal} {h.unit || 'days'}
              </span>
            </p>
            <Bar value={(x.n / x.goal!) * 100} color={h.color} label={x.name} />
          </div>
        ))}
        {h.notes ? (
          <p className="whitespace-pre-wrap text-label font-normal text-text-muted">{h.notes}</p>
        ) : null}

        <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
          <Button size="sm" variant="secondary" onClick={() => setEdit(true)}>
            <Pencil /> Edit
          </Button>
          {h.status !== 'archived' ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void actions.updateHabit(h.habitId, {
                  status: h.status === 'paused' ? 'active' : 'paused',
                })
              }
            >
              {h.status === 'paused' ? <Play /> : <Pause />}{' '}
              {h.status === 'paused' ? 'Continue' : 'Pause'}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              onCopy({ ...copyOf(h), name: `${h.name} (copy)`, startDate: s.today, imageId: null })
            }
          >
            <Copy /> Duplicate
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void actions.updateHabit(h.habitId, {
                status: h.status === 'archived' ? 'active' : 'archived',
              })
            }
          >
            {h.status === 'archived' ? <ArchiveRestore /> : <Archive />}{' '}
            {h.status === 'archived' ? 'Restore' : 'Archive'}
          </Button>
          {onShare ? (
            <Button size="sm" variant="secondary" onClick={onShare}>
              <Share2 /> Share
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="ms-auto text-danger"
            onClick={() => setRemove(true)}
          >
            <Trash2 /> Delete
          </Button>
        </div>
      </div>
      {remove ? (
        <Confirm
          title={`Delete “${h.name}”?`}
          text="Its history goes too and can’t be brought back. What it grew in your Growth Garden stays. To keep the history, archive it instead."
          yes="Delete habit"
          onYes={() => {
            void actions.removeHabit(h.habitId);
            onClose();
          }}
          onClose={() => setRemove(false)}
        />
      ) : null}
    </JDialog>
  );
}
function AmountInput({ value, onSave }: { value: number; onSave: (n: number) => void }) {
  const [v, setV] = React.useState(String(value));
  React.useEffect(() => setV(String(value)), [value]);
  return (
    <input
      type="number"
      min={0}
      step="any"
      aria-label="Amount"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => Number(v) !== value && onSave(Math.max(0, Number(v) || 0))}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={cn(fieldClass, '!w-24 text-center')}
    />
  );
}

// ─── making and changing one ─────────────────────────────────────────────────

const UNITS: Partial<Record<HabitFields['kind'], string[]>> = {
  count: ['pages', 'steps', 'glasses', 'times'],
  duration: ['min'],
  progressive: ['min', 'pages', 'steps', 'times'],
};
export function HabitForm({
  j,
  from,
  id,
  onClose,
}: {
  j: Journey;
  from: Partial<HabitFields>;
  id?: string;
  onClose: () => void;
}) {
  const { s } = j;
  const [f, setF] = React.useState<HabitFields>(() =>
    newHabitFields({ name: '', startDate: s.today, ...from }),
  );
  const [more, setMore] = React.useState(!!id);
  const [problem, setProblem] = React.useState<string | null>(null);
  const set = (p: Partial<HabitFields>) => {
    setF((x) => ({ ...x, ...p }));
    setProblem(null);
  };
  const sched = (p: Partial<HabitFields['schedule']>) => set({ schedule: { ...f.schedule, ...p } });
  const u = s.prefs.units;
  const units =
    f.kind === 'quantity' ? [u.volume, u.distance, u.weight, 'reps'] : (UNITS[f.kind] ?? []);
  const save = () => {
    const v = { ...f, name: f.name.trim(), checklist: f.checklist.filter((c) => c.text.trim()) };
    const bad =
      (!v.name && 'Give the habit a name') ||
      (v.schedule.type === 'days' &&
        !v.schedule.days.length &&
        'Pick at least one day of the week') ||
      (v.schedule.type === 'dates' && !v.schedule.dates.length && 'Pick at least one date') ||
      (v.schedule.type === 'monthdays' &&
        !v.schedule.monthDays.length &&
        'Pick at least one day of the month') ||
      habitProblem(v);
    if (bad) return setProblem(bad);
    const active = s.habits.filter((h) => h.status !== 'archived').length;
    if (!id && active >= s.limits.habits)
      return setProblem(
        `You can keep up to ${s.limits.habits} habits. Archive one you no longer need.`,
      );
    if (id) void j.actions.updateHabit(id, v);
    else void j.actions.createHabit({ ...v, habitId: uuidv7() });
    onClose();
  };
  return (
    <JDialog title={id ? 'Edit habit' : 'New habit'} onClose={onClose} testId="habit-form">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex items-end gap-3">
          <IconPick value={f.icon} color={f.color} onChange={(icon) => set({ icon })} />
          <Field label="Name" className="flex-1">
            <Input
              autoFocus
              maxLength={80}
              value={f.name}
              placeholder="Read 20 pages"
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
        </div>
        <Group label="Category">
          <Chips
            label="Category"
            value={f.categoryId}
            onChange={(categoryId) => {
              const c = s.prefs.categories.find((x) => x.id === categoryId)!;
              const was = s.prefs.categories.find((x) => x.id === f.categoryId);
              set({ categoryId, ...(f.color === was?.color ? { color: c.color } : {}) });
            }}
            options={s.prefs.categories.map((c) => ({ id: c.id, name: `${c.icon} ${c.name}` }))}
          />
        </Group>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="How to track it" hint={HABIT_KINDS.find((k) => k.id === f.kind)!.hint}>
            <Select
              value={f.kind}
              onChange={(kind) =>
                set({
                  kind,
                  unit:
                    kind === 'duration'
                      ? 'min'
                      : (UNITS[kind]?.[0] ?? (kind === 'quantity' ? u.volume : '')),
                  target: {
                    check: 1,
                    yesno: 1,
                    checklist: 1,
                    count: 10,
                    quantity: 3,
                    duration: 20,
                    rating: 3,
                    progressive: 10,
                  }[kind],
                  progressive: kind === 'progressive' ? { to: 30, step: 5, everyDays: 7 } : null,
                  checklist:
                    kind === 'checklist' && !f.checklist.length
                      ? [{ id: rowId(), text: '' }]
                      : f.checklist,
                })
              }
              options={HABIT_KINDS}
            />
          </Field>
          {f.kind === 'yesno' || f.kind === 'checklist' ? null : (
            <Field
              label={
                f.kind === 'check'
                  ? 'Times a day'
                  : f.kind === 'rating'
                    ? 'Done from a score of'
                    : f.kind === 'progressive'
                      ? 'Start at'
                      : 'Daily target'
              }
            >
              <div className="flex gap-2">
                <Num value={f.target} min={0} onChange={(v) => set({ target: v ?? 1 })} />
                {units.length ? (
                  <>
                    <input
                      aria-label="Unit"
                      list="jy-units"
                      value={f.unit}
                      maxLength={20}
                      placeholder="unit"
                      onChange={(e) => set({ unit: e.target.value })}
                      className={cn(fieldClass, '!w-28')}
                    />
                    <datalist id="jy-units">
                      {units.map((x) => (
                        <option key={x} value={x} />
                      ))}
                    </datalist>
                  </>
                ) : null}
              </div>
            </Field>
          )}
        </div>
        {f.kind === 'rating' ? (
          <Chips
            label="Highest score"
            value={f.ratingMax}
            onChange={(ratingMax) => set({ ratingMax: ratingMax as 5 | 10 })}
            options={[
              { id: 5, name: '1 to 5' },
              { id: 10, name: '1 to 10' },
            ]}
          />
        ) : null}
        {f.kind === 'checklist' ? (
          <Group label="Steps">
            <div className="flex flex-col gap-2">
              {f.checklist.map((c, i) => (
                <div key={c.id} className="flex gap-2">
                  <Input
                    aria-label={`Step ${i + 1}`}
                    value={c.text}
                    maxLength={120}
                    onChange={(e) =>
                      set({
                        checklist: f.checklist.map((x) =>
                          x === c ? { ...x, text: e.target.value } : x,
                        ),
                      })
                    }
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Remove step"
                    onClick={() => set({ checklist: f.checklist.filter((x) => x !== c) })}
                  >
                    <X />
                  </Button>
                </div>
              ))}
              {f.checklist.length < 20 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="self-start"
                  onClick={() => set({ checklist: [...f.checklist, { id: rowId(), text: '' }] })}
                >
                  <Plus /> Add a step
                </Button>
              ) : null}
            </div>
          </Group>
        ) : null}
        {f.kind === 'progressive' && f.progressive ? (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Until">
              <Num
                value={f.progressive.to}
                onChange={(v) => set({ progressive: { ...f.progressive!, to: v || 1 } })}
              />
            </Field>
            <Field label="Change by">
              <Num
                value={f.progressive.step}
                onChange={(v) => set({ progressive: { ...f.progressive!, step: v || 1 } })}
              />
            </Field>
            <Field label="Every (days)">
              <Num
                value={f.progressive.everyDays}
                min={1}
                step={1}
                onChange={(v) =>
                  set({
                    progressive: { ...f.progressive!, everyDays: Math.max(1, Math.round(v ?? 1)) },
                  })
                }
              />
            </Field>
          </div>
        ) : null}
        <Field label="How often">
          <Select
            value={f.schedule.type}
            onChange={(type) => sched({ type })}
            options={HABIT_SCHEDULES}
          />
        </Field>
        {f.schedule.type === 'days' ? (
          <Chips
            label="Days"
            value={f.schedule.days}
            onChange={(d) => sched({ days: flip(f.schedule.days, d) })}
            options={weekdaysFrom(s.prefs.weekStart)}
          />
        ) : f.schedule.type === 'interval' ? (
          <div className="flex items-center gap-2 text-label font-normal text-text">
            Every
            <span className="w-20">
              <Num
                label="Every"
                value={f.schedule.every}
                min={1}
                max={90}
                step={1}
                onChange={(v) => sched({ every: Math.max(1, Math.round(v ?? 1)) })}
              />
            </span>
            <Select
              label="Days or weeks"
              className="!w-auto"
              value={f.schedule.unit}
              onChange={(unit) => sched({ unit })}
              options={[
                { id: 'day', name: 'days' },
                { id: 'week', name: 'weeks' },
              ]}
            />
          </div>
        ) : f.schedule.type === 'weekly' || f.schedule.type === 'monthly' ? (
          <div className="flex items-center gap-2 text-label font-normal text-text">
            <span className="w-20">
              <Num
                label="Times"
                value={f.schedule.times}
                min={1}
                max={f.schedule.type === 'weekly' ? 7 : 31}
                step={1}
                onChange={(v) =>
                  sched({
                    times: Math.max(
                      1,
                      Math.min(f.schedule.type === 'weekly' ? 7 : 31, Math.round(v ?? 1)),
                    ),
                  })
                }
              />
            </span>
            {f.schedule.type === 'weekly' ? 'days a week, any days' : 'days a month, any days'}
          </div>
        ) : f.schedule.type === 'monthdays' ? (
          <Chips
            label="Days of the month"
            value={f.schedule.monthDays}
            onChange={(d) => sched({ monthDays: flip(f.schedule.monthDays, d) })}
            options={Array.from({ length: 31 }, (_, i) => ({ id: i + 1, name: String(i + 1) }))}
          />
        ) : f.schedule.type === 'dates' ? (
          <Group label="Dates">
            <div className="flex flex-wrap items-center gap-1.5">
              {[...f.schedule.dates].sort().map((d) => (
                <button
                  key={d}
                  type="button"
                  className="jy-chip rounded-full px-3 py-1 text-meta"
                  aria-label={`Remove ${shortDay(d)}`}
                  onClick={() => sched({ dates: f.schedule.dates.filter((x) => x !== d) })}
                >
                  {shortDay(d)} ×
                </button>
              ))}
              <input
                type="date"
                aria-label="Add a date"
                min={f.startDate}
                value=""
                onChange={(e) =>
                  e.target.value &&
                  sched({ dates: [...new Set([...f.schedule.dates, e.target.value])] })
                }
                className={cn(fieldClass, '!w-auto')}
              />
            </div>
          </Group>
        ) : null}
        <Group
          label="Reminders"
          hint="Sent in the app, and to your devices when notifications are on."
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {f.reminders.map((r) => (
              <button
                key={r}
                type="button"
                aria-label={`Remove the reminder at ${r}`}
                className="jy-chip rounded-full px-3 py-1 text-meta"
                onClick={() => set({ reminders: f.reminders.filter((x) => x !== r) })}
              >
                {clockText(r)} ×
              </button>
            ))}
            {f.reminders.length < 6 ? (
              <TimeAdd
                onAdd={(t) => set({ reminders: [...new Set([...f.reminders, t])].sort() })}
              />
            ) : null}
          </div>
        </Group>

        <button
          type="button"
          className="self-start text-label text-text underline-offset-4 hover:underline"
          aria-expanded={more}
          onClick={() => setMore(!more)}
        >
          {more ? 'Fewer choices' : 'More choices'}
        </button>
        {more ? (
          <>
            <Group label="Colour">
              <ColorPick value={f.color} onChange={(color) => set({ color })} />
            </Group>
            <Field label="Description">
              <textarea
                rows={2}
                maxLength={500}
                value={f.description}
                onChange={(e) => set({ description: e.target.value })}
                className={fieldClass}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Starts">
                <input
                  type="date"
                  value={f.startDate}
                  onChange={(e) => e.target.value && set({ startDate: e.target.value })}
                  className={fieldClass}
                />
              </Field>
              <Field label="Ends (optional)">
                <input
                  type="date"
                  min={f.startDate}
                  value={f.endDate ?? ''}
                  onChange={(e) => set({ endDate: e.target.value || null })}
                  className={fieldClass}
                />
              </Field>
              <Field label="Weekly target" hint={f.unit ? `In ${f.unit}` : 'In completed days'}>
                <Num value={f.weeklyTarget} onChange={(v) => set({ weeklyTarget: v || null })} />
              </Field>
              <Field label="Monthly target" hint={f.unit ? `In ${f.unit}` : 'In completed days'}>
                <Num value={f.monthlyTarget} onChange={(v) => set({ monthlyTarget: v || null })} />
              </Field>
              <Field label="Priority">
                <Select
                  value={f.priority}
                  onChange={(priority) => set({ priority })}
                  options={JOURNEY_PRIORITIES.map((id) => ({
                    id,
                    name: id[0]!.toUpperCase() + id.slice(1),
                  }))}
                />
              </Field>
              <Field label="Part of a goal">
                <Select
                  value={f.goalId ?? ''}
                  onChange={(g) => set({ goalId: g || null })}
                  options={[
                    { id: '', name: 'None' },
                    ...s.goals
                      .filter((g) => g.status === 'active' || g.goalId === f.goalId)
                      .map((g) => ({ id: g.goalId, name: g.title })),
                  ]}
                />
              </Field>
            </div>
            <Group label="Rest days" hint="They never break a streak or lower your score.">
              <Chips
                label="Rest days"
                value={f.restDays}
                onChange={(d) =>
                  (f.restDays.includes(d) || f.restDays.length < 6) &&
                  set({ restDays: flip(f.restDays, d) })
                }
                options={weekdaysFrom(s.prefs.weekStart)}
              />
            </Group>
            <Group label="Picture">
              <PicturePick value={f.imageId} onChange={(imageId) => set({ imageId })} />
            </Group>
            <Field label="Notes">
              <textarea
                rows={3}
                maxLength={2000}
                value={f.notes}
                onChange={(e) => set({ notes: e.target.value })}
                className={fieldClass}
              />
            </Field>
            <div className="flex items-center gap-3">
              <span className="flex-1">
                <span className="block text-label text-text">Can be shared</span>
                <span className="block text-meta text-text-muted">
                  Only people you share it with see it. Off makes it private again at once.
                </span>
              </span>
              <Switch
                label="Can be shared"
                checked={f.visibility === 'shared'}
                onChange={(on) => set({ visibility: on ? 'shared' : 'private' })}
              />
            </div>
          </>
        ) : null}
        {problem ? (
          <p role="alert" className="text-label font-normal text-danger">
            {problem}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <JButton type="submit">{id ? 'Save' : 'Add habit'}</JButton>
        </div>
      </form>
    </JDialog>
  );
}
function TimeAdd({ onAdd }: { onAdd: (t: string) => void }) {
  const [t, setT] = React.useState('08:00');
  return (
    <span className="flex items-center gap-1">
      <input
        type="time"
        aria-label="Reminder time"
        value={t}
        onChange={(e) => setT(e.target.value)}
        className={cn(fieldClass, '!w-auto py-1')}
      />
      <Button type="button" size="sm" variant="ghost" onClick={() => t && onAdd(t)}>
        <Plus /> Add
      </Button>
    </span>
  );
}

// ─── Streak Center ───────────────────────────────────────────────────────────

export function StreaksPage({ j, onOpenHabit }: { j: Journey; onOpenHabit: (id: string) => void }) {
  const { s, view, actions } = j;
  const [month, setMonth] = React.useState(s.today.slice(0, 7));
  const [pick, setPick] = React.useState(s.today);
  const first = `${month}-01`;
  const start = weekStartOf(first, s.prefs.weekStart);
  const dates = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const { data } = useJourneyData<HabitDay[]>(j, `/days?from=${dates[0]}&to=${dates[41]}`);
  const by = React.useMemo(() => {
    const m = new Map<string, HabitDay>();
    for (const d of data ?? []) m.set(`${d.habitId}|${d.date}`, d);
    for (const d of s.days) m.set(`${d.habitId}|${d.date}`, d);
    return m;
  }, [data, s.days]);
  const stateOf = (date: string) => {
    const all = s.habits
      .filter((h) => h.status !== 'archived' || date <= h.updatedAt.slice(0, 10))
      .map((h) =>
        habitDayState(h, date, by.get(`${h.habitId}|${date}`), s.today, s.prefs.restDays),
      );
    if (all.includes('done'))
      return all.some((x) => x === 'missed' || x === 'open' || x === 'part') ? 'part' : 'done';
    if (all.includes('protected')) return 'protected';
    if (all.some((x) => x === 'missed' || x === 'part'))
      return date === s.today ? 'open' : 'missed';
    if (all.includes('open')) return 'open';
    if (all.includes('rest')) return 'rest';
    return all.includes('upcoming') ? 'upcoming' : 'free';
  };
  const weeks = s.habits.filter((h) => h.status === 'active');
  const next = [3, 7, 14, 30, 50, 100, 200, 365, 500, 1000].find((n) => n > s.streak.current)!;
  const missed = s.habits.filter((h) => {
    const st = habitDayState(h, pick, by.get(`${h.habitId}|${pick}`), s.today, s.prefs.restDays);
    return (
      h.status === 'active' &&
      canLogDay(pick, s.today) &&
      pick < s.today &&
      (st === 'missed' || st === 'part')
    );
  });
  const resting = weeks.some((h) => by.get(`${h.habitId}|${pick}`)?.mark === 'rest');
  const shift = (n: number) => {
    const d = new Date(`${month}-15T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + n);
    setMonth(d.toISOString().slice(0, 7));
  };
  const plannedWeek = view.week.filter((d) => d.planned > 0);
  return (
    <Page
      title="Streak Center"
      text="Days in a row with at least one habit done. Rest days never break it."
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="flex flex-col gap-4">
          <section className="jy-card jy-hero flex items-center gap-5 p-5">
            <Flame size={84} cold={!s.streak.current} />
            <div>
              <p className="font-display text-[3rem] font-extrabold leading-none tabular-nums">
                {s.streak.current}
              </p>
              <p className="text-body">day streak</p>
              <p className="mt-1 text-meta text-white/85">
                {s.streak.current && !s.streak.doneToday
                  ? 'Finish one habit today to keep it.'
                  : `${plural(next - s.streak.current, 'day')} to ${next}`}
              </p>
            </div>
          </section>
          <div className="grid grid-cols-2 gap-3">
            {[
              ['Longest', plural(s.streak.longest, 'day')],
              [
                'Active this week',
                `${view.week.filter((d) => d.done > 0).length} of ${plannedWeek.length} days`,
              ],
              ['Active in 30 days', plural(view.month.filter((d) => d.done > 0).length, 'day')],
              [
                'Protection left',
                s.prefs.protection ? `${s.protection.left} of ${s.protection.perMonth}` : 'Off',
              ],
            ].map(([a, b]) => (
              <div key={a} className="jy-card p-3">
                <p className="text-meta text-text-muted">{a}</p>
                <p className="text-body font-semibold text-text">{b}</p>
              </div>
            ))}
          </div>
        </div>
        <Card
          title={new Date(`${first}T00:00:00Z`).toLocaleDateString(undefined, {
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          })}
          action={
            <span className="flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => shift(-1)}
                aria-label="Previous month"
              >
                ‹
              </Button>
              <Button size="sm" variant="ghost" onClick={() => shift(1)} aria-label="Next month">
                ›
              </Button>
            </span>
          }
        >
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {weekdaysFrom(s.prefs.weekStart).map((d) => (
              <span key={d.id} className="text-meta text-text-subtle">
                {d.name}
              </span>
            ))}
            {dates.map((d) => {
              const st = stateOf(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={pick === d}
                  aria-label={`${longDay(d)}: ${STATE_WORDS[st]}`}
                  onClick={() => setPick(d)}
                  className={cn(
                    'relative grid h-10 place-items-center rounded-xl text-label font-normal',
                    !d.startsWith(month) && 'opacity-35',
                    pick === d && 'ring-2 ring-text ring-offset-1 ring-offset-surface',
                  )}
                  style={{
                    background:
                      st === 'done'
                        ? STATE_COLORS.done
                        : `color-mix(in srgb, ${STATE_COLORS[st]} 24%, transparent)`,
                    color: st === 'done' ? '#fff' : undefined,
                    outline: d === s.today ? '2px dashed var(--jy-p)' : undefined,
                  }}
                >
                  {st === 'missed'
                    ? '×'
                    : st === 'rest'
                      ? '☾'
                      : st === 'protected'
                        ? '🛡'
                        : Number(d.slice(8))}
                </button>
              );
            })}
          </div>
          <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-meta text-text-muted">
            {(['done', 'part', 'missed', 'rest', 'protected', 'upcoming'] as const).map((k) => (
              <span key={k} className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full" style={{ background: STATE_COLORS[k] }} />
                {k === 'part' ? 'Some done' : STATE_WORDS[k]}
              </span>
            ))}
          </p>
          <div className="mt-3 rounded-xl bg-surface-sunken p-3">
            <p className="text-label text-text">{longDay(pick)}</p>
            {pick >= s.today && weeks.length ? (
              <Button
                size="sm"
                variant="secondary"
                className="mt-2"
                onClick={() => void actions.rest(pick, !resting)}
              >
                <Moon /> {resting ? 'No rest on this day' : 'Plan this as a rest day'}
              </Button>
            ) : missed.length ? (
              <ul className="mt-2 flex flex-col gap-2">
                {missed.map((h) => (
                  <li
                    key={h.habitId}
                    className="flex flex-wrap items-center gap-2 text-label font-normal text-text"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {h.icon} {h.name}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const l = tapHabit(h, by.get(`${h.habitId}|${pick}`), pick);
                        if (l) void actions.log(h.habitId, pick, l);
                        else onOpenHabit(h.habitId);
                      }}
                    >
                      I did it
                    </Button>
                    {s.prefs.protection ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!s.protection.left}
                        onClick={() => void actions.mark(h.habitId, pick, 'protected')}
                      >
                        <Shield /> Protect
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta text-text-muted">{STATE_WORDS[stateOf(pick)]}</p>
            )}
          </div>
        </Card>
      </div>
      <Card title="Each habit">
        {weeks.length ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {[...weeks]
              .sort((a, b) => b.streak.current - a.streak.current)
              .map((h) => (
                <li key={h.habitId}>
                  <button
                    type="button"
                    onClick={() => onOpenHabit(h.habitId)}
                    className="flex w-full items-center gap-3 rounded-xl p-2 text-start hover:bg-surface-raised"
                  >
                    <Tile icon={h.icon} color={h.color} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-label text-text">{h.name}</span>
                      <Bar
                        value={h.streak.longest ? (h.streak.current / h.streak.longest) * 100 : 0}
                        color="#f97316"
                        label={`${h.name} against its longest streak`}
                        className="mt-1"
                      />
                    </span>
                    <span className="text-end text-meta text-text-muted">
                      <b className="block text-label text-text">
                        🔥 {plural(h.streak.current, h.streak.unit)}
                      </b>
                      longest {h.streak.longest}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        ) : (
          <Empty
            icon="🔥"
            title="No streaks yet"
            text="Add a habit and finish it today. That is day one."
          />
        )}
      </Card>
    </Page>
  );
}

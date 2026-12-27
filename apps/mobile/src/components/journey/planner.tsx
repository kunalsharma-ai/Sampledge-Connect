import { Ionicons } from '@expo/vector-icons';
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
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { clockText, dayText } from '../../state/useCalendy';
import { useJourneyData, type Journey } from '../../state/useJourney';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { TimePick } from '../Calendy';
import { Text } from '../Text';
import { AddRow } from './goals';
import { HabitRow } from './habits';
import {
  Card,
  Choose,
  DraftInput,
  Empty,
  Field,
  GOOD,
  Input,
  JDate,
  Line,
  Page,
  Problem,
  SaveRow,
  Sheet,
  Small,
  Tabs,
  Waiting,
  flip,
  lastDays,
  longDay,
  rowId,
  shortDay,
  useCardStyle,
  useRun,
  useSay,
  weekdaysFrom,
} from './kit';

export type Go = (to: JourneySection, start?: { make?: boolean; id?: string }) => void;
const range = (a: string, b: string) =>
  Array.from({ length: dayDiff(a, b) + 1 }, (_, i) => addDays(a, i));
const addMonth = (d: string, n: number) => {
  const x = new Date(`${d.slice(0, 7)}-01T00:00:00Z`);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x.toISOString().slice(0, 10);
};
const monthEnd = (d: string) => addDays(addMonth(d, 1), -1);

export function DayNav({
  date,
  today,
  weekStart,
  onChange,
}: {
  date: string;
  today: string;
  weekStart: Journey['s']['prefs']['weekStart'];
  onChange: (d: string) => void;
}) {
  return (
    <Line style={{ alignItems: 'flex-start' }}>
      <Small icon="chevron-back" label="Day before" onPress={() => onChange(addDays(date, -1))} />
      <View style={{ flex: 1 }}>
        <JDate label="Day" value={date} weekStart={weekStart} onChange={onChange} />
      </View>
      <Small icon="chevron-forward" label="Day after" onPress={() => onChange(addDays(date, 1))} />
      {date !== today ? <Small title="Today" onPress={() => onChange(today)} /> : null}
    </Line>
  );
}

export function PlannerPage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const [tab, setTab] = useState<'day' | 'week' | 'month'>('day');
  const [date, setDate] = useState(s.today);
  return (
    <Page
      title="Daily Planner"
      text="Choose what matters, give it a time, and look back on the week."
    >
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'day', name: 'Day' },
          { id: 'week', name: 'Weekly review' },
          { id: 'month', name: 'Monthly review' },
        ]}
      />
      {tab === 'day' ? (
        <>
          <DayNav date={date} today={s.today} weekStart={s.prefs.weekStart} onChange={setDate} />
          <DayPlanner key={date} j={j} date={date} go={go} />
        </>
      ) : (
        <Review key={tab} j={j} kind={tab} />
      )}
    </Page>
  );
}
function DayPlanner({ j, date, go }: { j: Journey; date: string; go: Go }) {
  const { s } = j;
  const c = useTheme().theme.colors;
  const isToday = date === s.today;
  const got = useJourneyData<DayPlan>(j, isToday ? null : `/plans/${date}`);
  const [mine, setMine] = useState<DayPlan | null>(null);
  const plan = mine ?? (isToday ? s.plan : got.data);
  const [time, setTime] = useState('09:00');
  const save = (p: DayPlan) => {
    if (!isToday) setMine(p);
    void j.actions.plan(date, p);
  };
  if (!plan) return <Waiting error={got.error} retry={() => void got.reload()} />;
  const line = (
    list: 'priorities' | 'blocks',
    x: { id: string; text: string; done: boolean; time?: string },
  ) => (
    <Line key={x.id}>
      <Pressable
        onPress={() =>
          save({
            ...plan,
            [list]: plan[list].map((y) => (y.id === x.id ? { ...y, done: !y.done } : y)),
          })
        }
        accessibilityRole="checkbox"
        accessibilityState={{ checked: x.done }}
        aria-checked={x.done}
        accessibilityLabel={x.text}
        style={{ flex: 1, paddingVertical: 6 }}
      >
        <Line>
          <Ionicons
            name={x.done ? 'checkbox' : 'square-outline'}
            size={24}
            color={x.done ? GOOD : c.textSubtle}
          />
          {x.time ? (
            <Text variant="meta" tone="muted">
              {clockText(x.time)}
            </Text>
          ) : null}
          <Text
            variant="label"
            tone={x.done ? 'muted' : 'default'}
            style={[{ flex: 1 }, x.done && { textDecorationLine: 'line-through' }]}
          >
            {x.text}
          </Text>
        </Line>
      </Pressable>
      <Small
        icon="close"
        label={`Remove ${x.text}`}
        onPress={() => save({ ...plan, [list]: plan[list].filter((y) => y.id !== x.id) })}
      />
    </Line>
  );
  const habits = isToday ? j.view.today : [];
  const due = [...j.view.overdue, ...j.view.upcoming].filter(
    (u) => u.date === date || (isToday && u.date < date),
  );
  return (
    <>
      <Card title="What matters most" hint={longDay(date)}>
        {plan.priorities.length ? (
          <View>{plan.priorities.map((p) => line('priorities', p))}</View>
        ) : (
          <Text variant="meta" tone="muted">
            Three is a good number.
          </Text>
        )}
        <AddRow
          label="New priority"
          placeholder="Finish the first chapter"
          max={200}
          disabled={plan.priorities.length >= 10}
          onAdd={(text) =>
            save({ ...plan, priorities: [...plan.priorities, { id: rowId(), text, done: false }] })
          }
        />
      </Card>
      <Card title="The day by time">
        {plan.blocks.length ? (
          <View>{plan.blocks.map((b) => line('blocks', b))}</View>
        ) : (
          <Text variant="meta" tone="muted">
            Give your day a shape, or leave it open.
          </Text>
        )}
        <TimePick label="Time" value={time} onChange={setTime} />
        <AddRow
          label="What"
          placeholder="Walk in the park"
          max={200}
          disabled={plan.blocks.length >= 40}
          onAdd={(text) =>
            save({
              ...plan,
              blocks: [...plan.blocks, { id: rowId(), time, text, done: false }].sort((a, b) =>
                a.time.localeCompare(b.time),
              ),
            })
          }
        />
      </Card>
      {habits.length || due.length ? (
        <Card title="Habits and dates">
          {habits.map((h) => (
            <HabitRow
              key={h.habitId}
              j={j}
              h={h}
              date={date}
              onOpen={() => go('habits', { id: h.habitId })}
            />
          ))}
          {due.map((u) => (
            <Pressable
              key={`${u.goalId}${u.id}`}
              onPress={() => go('goals', { id: u.goalId })}
              accessibilityRole="button"
              style={{ minHeight: 40, justifyContent: 'center' }}
            >
              <Line>
                <Text>{u.icon}</Text>
                <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                  {u.title}
                </Text>
                <Text variant="meta" tone={u.date < s.today ? 'danger' : 'muted'}>
                  {u.date < s.today ? `Was due ${shortDay(u.date)}` : 'Due'}
                </Text>
              </Line>
            </Pressable>
          ))}
        </Card>
      ) : null}
      <Card title="Notes for the day">
        <DraftInput
          label="Notes for the day"
          placeholder="Anything to remember"
          multiline
          maxLength={4000}
          value={plan.notes}
          onSave={(notes) => save({ ...plan, notes })}
        />
      </Card>
    </>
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
  const { run, busy, problem } = useRun();
  const [at, setAt] = useState(() =>
    kind === 'week' ? weekStartOf(s.today, s.prefs.weekStart) : `${s.today.slice(0, 7)}-01`,
  );
  const key = kind === 'week' ? at : at.slice(0, 7);
  const got = useJourneyData<JourneyReview>(j, `/reviews/${key}`);
  const [edit, setEdit] = useState<{ key: string; v: JourneyReview } | null>(null);
  const v = edit?.key === key ? edit.v : got.fresh ? got.data : null;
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
        <Line>
          <Small icon="chevron-back" label="Earlier" onPress={() => step(-1)} />
          <Small
            icon="chevron-forward"
            label="Later"
            disabled={end >= s.today}
            onPress={() => step(1)}
          />
        </Line>
      }
    >
      {!v ? (
        <Waiting error={got.error} retry={() => void got.reload()} />
      ) : (
        <>
          {ASKS.map((a) => (
            <Field key={a.id} label={a.name}>
              <Input
                label={a.name}
                multiline
                maxLength={4000}
                value={v[a.id]}
                onChangeText={(t) => put({ [a.id]: t })}
              />
            </Field>
          ))}
          <Field label="How was it?">
            <Choose
              label="How was it?"
              value={v.rating ?? 0}
              onChange={(r) => put({ rating: v.rating === r ? null : r })}
              options={[1, 2, 3, 4, 5].map((id) => ({ id, name: '★'.repeat(id) }))}
            />
          </Field>
          <Problem text={problem} />
          <SaveRow
            title="Save review"
            busy={busy}
            disabled={!j.online || edit?.key !== key}
            onSave={() => void run(j.request('PUT', `/reviews/${key}`, v), 'Review saved')}
          />
        </>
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
const KINDS = [
  { id: 'habit', name: 'Habits' },
  { id: 'goal', name: 'Goals' },
  { id: 'milestone', name: 'Milestones' },
  { id: 'step', name: 'Steps' },
  { id: 'challenge', name: 'Challenges' },
] as const;
const MISSED = '#ef4444';
const STATE = {
  done: { mark: '✓', name: 'done' },
  missed: { mark: '✕', name: 'missed' },
  rest: { mark: '☾', name: 'rest day' },
  open: { mark: '○', name: 'today' },
  upcoming: { mark: '', name: 'upcoming' },
};
export function CalendarPage({ j, go }: { j: Journey; go: Go }) {
  const { s } = j;
  const say = useSay();
  const c = useTheme().theme.colors;
  const box = useCardStyle();
  const [view, setView] = useState<(typeof VIEWS)[number]['id']>('month');
  const [at, setAt] = useState(s.today);
  const [kinds, setKinds] = useState<string[]>(KINDS.map((k) => k.id));
  const [pick, setPick] = useState<JourneyCalendarItem | null>(null);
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
  const items = useMemo(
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
  const on = useMemo(() => {
    const m = new Map<string, JourneyCalendarItem[]>();
    for (const i of items) {
      const l = m.get(i.date);
      if (l) l.push(i);
      else m.set(i.date, [i]);
    }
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
      if (date < s.today) return say('A habit can only move to today or later');
      void j.actions.move(i.habitId!, i.date, date);
      return say(`Moved to ${shortDay(date)}`);
    }
    const g = s.goals.find((x) => x.goalId === i.goalId);
    if (!g) return;
    if (i.kind === 'goal') {
      if (date < g.startDate) return say('A goal can’t end before it starts');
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
    say(`Moved to ${shortDay(date)}`);
  };
  const tint = (i: JourneyCalendarItem) => (i.state === 'missed' ? MISSED : i.color);
  const row = (i: JourneyCalendarItem) => (
    <Pressable
      key={i.id}
      onPress={() => setPick(i)}
      accessibilityRole="button"
      accessibilityLabel={`${i.title}, ${STATE[i.state].name}`}
      style={[
        styles.item,
        {
          backgroundColor: alpha(tint(i), 0.16),
          borderLeftColor: tint(i),
          opacity: i.state === 'done' ? 0.75 : 1,
        },
      ]}
    >
      <Text>{i.kind === 'milestone' ? '🚩' : i.icon}</Text>
      <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
        {i.title}
      </Text>
      {i.time ? (
        <Text variant="meta" tone="muted">
          {clockText(i.time)}
        </Text>
      ) : null}
      <Text variant="label">{STATE[i.state].mark}</Text>
    </Pressable>
  );
  const title =
    view === 'year'
      ? at.slice(0, 4)
      : view === 'month'
        ? dayText(at, { month: 'long', year: 'numeric' })
        : view === 'day'
          ? dayText(at, { weekday: 'long', day: 'numeric', month: 'long' })
          : `${shortDay(from)} to ${shortDay(to)}`;
  return (
    <Page
      title="Calendar"
      text="Habits, goals, milestones and challenges in one place. Open something to move it to another day."
    >
      <Tabs value={view} onChange={setView} tabs={VIEWS} />
      <Line>
        <Small icon="chevron-back" label="Earlier" onPress={() => shift(-1)} />
        <Text
          variant="heading"
          style={{ flex: 1, textAlign: 'center' }}
          accessibilityLiveRegion="polite"
        >
          {title}
        </Text>
        <Small title="Today" onPress={() => setAt(s.today)} />
        <Small icon="chevron-forward" label="Later" onPress={() => shift(1)} />
      </Line>
      <Choose
        label="Show"
        value={kinds}
        onChange={(k) => setKinds(flip(kinds, k))}
        options={KINDS}
      />
      {old && past.error ? <Waiting error={past.error} retry={() => void past.reload()} /> : null}
      {view === 'month' ? (
        <View style={[box, { padding: space.sm }]}>
          <View style={styles.week}>
            {weekdaysFrom(ws).map((d) => (
              <Text key={d.id} variant="meta" tone="subtle" style={styles.weekday}>
                {d.name.slice(0, 2)}
              </Text>
            ))}
          </View>
          <View style={styles.week}>
            {range(from, to).map((d) => {
              const list = on.get(d) ?? [];
              const now = d === s.today;
              return (
                <Pressable
                  key={d}
                  onPress={() => {
                    setAt(d);
                    setView('day');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${longDay(d)}, ${list.length} things`}
                  style={[styles.day, { opacity: d.slice(0, 7) === at.slice(0, 7) ? 1 : 0.4 }]}
                >
                  <View style={[styles.num, now && { backgroundColor: c.accent }]}>
                    <Text variant="label" style={now ? { color: c.onAccent } : undefined}>
                      {Number(d.slice(8))}
                    </Text>
                  </View>
                  <View style={styles.dots}>
                    {list.slice(0, 6).map((i) => (
                      <View key={i.id} style={[styles.dot, { backgroundColor: tint(i) }]} />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : view === 'year' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
          {Array.from({ length: 12 }, (_, m) => {
            const first = `${at.slice(0, 4)}-${String(m + 1).padStart(2, '0')}-01`;
            return (
              <PressableScale
                key={first}
                onPress={() => {
                  setAt(first);
                  setView('month');
                }}
                accessibilityRole="button"
                accessibilityLabel={dayText(first, { month: 'long' })}
                style={[box, { padding: space.md, flexBasis: '45%', flexGrow: 1 }]}
              >
                <Text variant="label" style={{ marginBottom: 6 }}>
                  {dayText(first, { month: 'long' })}
                </Text>
                <View style={styles.week}>
                  {Array.from({ length: dayDiff(weekStartOf(first, ws), first) }, (_, i) => (
                    <View key={`x${i}`} style={styles.tiny} />
                  ))}
                  {range(first, monthEnd(first)).map((d) => {
                    const list = on.get(d) ?? [];
                    const done = list.filter((i) => i.state === 'done').length;
                    return (
                      <View key={d} style={styles.tiny}>
                        <View
                          style={[
                            styles.tinyIn,
                            {
                              backgroundColor: done
                                ? alpha(GOOD, 0.25 + (done / list.length) * 0.6)
                                : list.length
                                  ? c.border
                                  : c.surfaceSunken,
                            },
                            d === s.today && { borderWidth: 1.5, borderColor: c.accent },
                          ]}
                        />
                      </View>
                    );
                  })}
                </View>
              </PressableScale>
            );
          })}
        </View>
      ) : (
        <>
          {range(from, to)
            .filter((d) => view !== 'agenda' || on.has(d))
            .map((d) => (
              <Card
                key={d}
                title={
                  view === 'day'
                    ? 'On this day'
                    : dayText(d, { weekday: 'long', day: 'numeric', month: 'short' })
                }
                style={d === s.today ? { borderWidth: 2, borderColor: c.accent } : undefined}
              >
                {(on.get(d) ?? []).map(row)}
                {!on.has(d) ? (
                  <Text variant="meta" tone="muted">
                    Nothing on this day.
                  </Text>
                ) : null}
              </Card>
            ))}
          {view === 'agenda' && !items.length ? (
            <Empty
              icon="📅"
              title="Nothing planned"
              text="Goals with dates and planned habits appear here."
            />
          ) : null}
        </>
      )}
      <Text variant="meta" tone="muted">
        ✓ done · ✕ missed · ☾ rest day · ○ still open today. Goals and milestones also show in My
        Calendar.
      </Text>
      {pick ? (
        <Sheet
          title={`${pick.icon} ${pick.title}`}
          text={`${longDay(pick.date)}, ${STATE[pick.state].name}`}
          onClose={() => setPick(null)}
        >
          {canMove(pick) ? (
            <JDate
              label="Move it to"
              value={pick.date}
              min={pick.kind === 'habit' ? s.today : undefined}
              weekStart={ws}
              onChange={(d) => {
                move(pick, d);
                setPick(null);
              }}
            />
          ) : null}
          <SaveRow
            title="Open"
            onSave={() => {
              const p = pick;
              setPick(null);
              if (p.goalId) go('goals', { id: p.goalId });
              else if (p.habitId) go('habits', { id: p.habitId });
              else go('challenges');
            }}
          />
        </Sheet>
      ) : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 44,
    paddingHorizontal: space.md,
    borderLeftWidth: 3,
    borderRadius: radius.md,
  },
  week: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: `${100 / 7}%`, textAlign: 'center', paddingVertical: 4 },
  day: { width: `${100 / 7}%`, minHeight: 56, alignItems: 'center', paddingVertical: 4, gap: 3 },
  num: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
    justifyContent: 'center',
    maxWidth: 26,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  tiny: { width: `${100 / 7}%`, aspectRatio: 1, padding: 1.5 },
  tinyIn: { flex: 1, borderRadius: 4 },
});

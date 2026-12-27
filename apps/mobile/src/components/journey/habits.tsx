import { Ionicons } from '@expo/vector-icons';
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
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { clockText, dayText } from '../../state/useCalendy';
import { useJourneyData, type Journey } from '../../state/useJourney';
import { alpha, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { SwitchRow } from '../Calendy';
import { Text } from '../Text';
import {
  Bar,
  Card,
  Choose,
  ColorPick,
  DraftInput,
  Empty,
  Field,
  Flame,
  GOOD,
  Hero,
  IconPick,
  Input,
  JDate,
  Line,
  MaybeDate,
  Num,
  Page,
  PicturePick,
  Problem,
  Ring,
  SaveRow,
  Sheet,
  Small,
  Tabs,
  Tile,
  Times,
  WEEKDAYS,
  confirmDelete,
  flip,
  lastDays,
  longDay,
  plural,
  rowId,
  shortDay,
  useCardStyle,
  weekdaysFrom,
} from './kit';

export interface Start {
  make?: boolean;
  id?: string;
}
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
type State = keyof typeof STATE_WORDS;
const STATE_COLORS: Record<State, string> = {
  done: GOOD,
  part: '#f59e0b',
  missed: '#ef4444',
  rest: '#a78bfa',
  protected: '#0ea5e9',
  open: '#8b5cf6',
  upcoming: '#8b5cf6',
  free: '#94a3b8',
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

/** A day as a small square: its state in colour, and in a sign when it isn't a plain day. */
function DaySquare({
  date,
  state,
  picked,
  today,
  dim,
  onPress,
}: {
  date: string;
  state: State;
  picked: boolean;
  today: boolean;
  dim?: boolean;
  onPress: () => void;
}) {
  const c = useTheme().theme.colors;
  const tint = STATE_COLORS[state];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: picked }}
      accessibilityLabel={`${longDay(date)}: ${STATE_WORDS[state]}`}
      style={{ width: `${100 / 7}%`, padding: 2, opacity: dim ? 0.35 : 1 }}
    >
      <View
        style={[
          styles.square,
          {
            backgroundColor: state === 'done' ? tint : alpha(tint, state === 'free' ? 0.12 : 0.24),
            borderColor: picked ? c.text : today ? c.accent : 'transparent',
          },
        ]}
      >
        <Text variant="label" style={state === 'done' ? { color: '#FFFFFF' } : undefined}>
          {state === 'missed'
            ? '×'
            : state === 'rest'
              ? '☾'
              : state === 'protected'
                ? '🛡'
                : Number(date.slice(8))}
        </Text>
      </View>
    </Pressable>
  );
}

/** One habit on one day: a tap on the circle finishes it, the rest of the row opens it. */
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
  const box = useCardStyle(h.color);
  const day = dayOf(j, h.habitId, date);
  const target = habitTarget(h, date);
  const share = habitShare(h, day, target);
  const can = canLogDay(date, j.s.today) && h.status === 'active';
  const save = (l: LogHabit) => void j.actions.log(h.habitId, date, l);
  const steps = ['count', 'quantity', 'duration', 'progressive'].includes(h.kind);
  const step = h.kind === 'duration' ? 5 : target >= 20 ? 5 : 1;
  return (
    <Line style={[box, styles.row]} testID="habit-row">
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${h.name}, ${amount(h, day, date)}`}
        style={styles.rowMain}
      >
        <Tile icon={h.icon} color={h.color} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text variant="bodyStrong" numberOfLines={1} tone={day?.done ? 'muted' : 'default'}>
            {h.name}
          </Text>
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {[
              day?.mark ? STATE_WORDS[day.mark] : amount(h, day, date),
              h.streak.current > 0 ? `🔥 ${plural(h.streak.current, h.streak.unit)}` : '',
              h.priority === 'high' ? 'High' : '',
            ]
              .filter(Boolean)
              .join('  ')}
          </Text>
          {!day?.done && share > 0 ? (
            <Bar value={share * 100} color={h.color} label={`${h.name} today`} height={5} />
          ) : null}
        </View>
      </Pressable>
      {can && steps && !day?.done ? (
        <Small
          icon="add"
          label={`${step} more: ${h.name}`}
          onPress={() => save({ value: Math.round(((day?.value ?? 0) + step) * 100) / 100 })}
        />
      ) : null}
      {can && h.kind === 'yesno' && !day?.done ? (
        <Small
          icon="close"
          tone={day?.answeredNo ? 'danger' : undefined}
          label={`${h.name}: no`}
          onPress={() => save({ answeredNo: !day?.answeredNo })}
        />
      ) : null}
      <PressableScale
        haptic="medium"
        scaleTo={0.85}
        disabled={!can}
        onPress={() => {
          const l = tapHabit(h, day, date);
          if (l) save(l);
          else onOpen();
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: !!day?.done, disabled: !can }}
        aria-checked={!!day?.done}
        accessibilityLabel={day?.done ? `${h.name} is done. Undo` : `Complete ${h.name}`}
        hitSlop={6}
        style={[
          styles.check,
          {
            borderColor: day?.done ? GOOD : alpha(h.color, 0.7),
            backgroundColor: day?.done ? GOOD : alpha(h.color, share * 0.4),
            opacity: can ? 1 : 0.4,
          },
        ]}
      >
        <Ionicons name="checkmark" size={24} color={day?.done ? '#FFFFFF' : h.color} />
      </PressableScale>
    </Line>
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
  start: Start | null;
  onStarted: () => void;
  onShare?: (h: JourneyHabit) => void;
}) {
  const { s, view } = j;
  const c = useTheme().theme.colors;
  const box = useCardStyle();
  const [date, setDate] = useState(s.today);
  const [tab, setTab] = useState<'today' | 'all' | 'paused' | 'archived'>('today');
  const [category, setCategory] = useState('');
  const [edit, setEdit] = useState<Partial<HabitFields> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!start) return;
    if (start.make) setEdit({});
    if (start.id) setOpen(start.id);
    onStarted();
  }, [start, onStarted]);
  const planned = s.habits.filter(
    (h) =>
      h.status === 'active' &&
      habitDayState(h, date, dayOf(j, h.habitId, date), s.today, s.prefs.restDays) !== 'free',
  );
  const shown = (
    tab === 'today'
      ? date === s.today
        ? [...view.today, ...planned.filter((h) => !view.today.includes(h))]
        : planned
      : s.habits.filter((h) => (tab === 'all' ? h.status !== 'archived' : h.status === tab))
  ).filter((h) => !category || h.categoryId === category);
  const used = s.prefs.categories.filter((x) => s.habits.some((h) => h.categoryId === x.id));
  const current = open ? s.habits.find((h) => h.habitId === open) : null;
  const week = lastDays(s.today, 7);
  const stats = journeyDays(s.habits, view.by, week[0]!, s.today, s.today, s.prefs.restDays);
  return (
    <Page
      title="My Habits"
      text="One tap marks them done."
      action={<Small fill title="New habit" icon="add" onPress={() => setEdit({})} />}
    >
      <View style={{ flexDirection: 'row', gap: 5 }}>
        {week.map((d, i) => {
          const x = stats[i]!;
          const on = d === date && tab === 'today';
          return (
            <Pressable
              key={d}
              onPress={() => {
                setDate(d);
                setTab('today');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${longDay(d)}, ${x.done} of ${x.planned} done`}
              style={[box, styles.weekDay, on && { borderColor: c.accent, borderWidth: 2 }]}
            >
              <Text variant="meta" tone="muted">
                {WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]}
              </Text>
              <Ring
                value={x.planned ? Math.round((x.done / x.planned) * 100) : null}
                size={34}
                width={4}
                color={GOOD}
                label={shortDay(d)}
              >
                <Text variant="meta">{Number(d.slice(8))}</Text>
              </Ring>
            </Pressable>
          );
        })}
      </View>
      <Tabs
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
        <Tabs
          value={category}
          onChange={setCategory}
          tabs={[
            { id: '', name: 'All categories' },
            ...used.map((x) => ({ id: x.id, name: `${x.icon} ${x.name}` })),
          ]}
        />
      ) : null}
      {shown.length ? (
        shown.map((h) =>
          tab === 'today' ? (
            <HabitRow key={h.habitId} j={j} h={h} date={date} onOpen={() => setOpen(h.habitId)} />
          ) : (
            <Pressable
              key={h.habitId}
              onPress={() => setOpen(h.habitId)}
              accessibilityRole="button"
              accessibilityLabel={h.name}
              style={[box, styles.row]}
            >
              <Tile icon={h.icon} color={h.color} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {h.name}
                </Text>
                <Text variant="meta" tone="muted" numberOfLines={1}>
                  {scheduleText(h)} · {plural(h.streak.total, 'day')} done
                </Text>
              </View>
              <Text variant="label" tone="muted">
                {h.status === 'active'
                  ? `🔥 ${h.streak.current}`
                  : h.status === 'paused'
                    ? 'Paused'
                    : 'Archived'}
              </Text>
            </Pressable>
          ),
        )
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
          {HABIT_IDEAS.map((i) => (
            <Pressable
              key={i.name}
              onPress={() => setEdit(i)}
              accessibilityRole="button"
              accessibilityLabel={i.name}
            >
              <Line>
                <Tile icon={i.icon!} color={i.color!} size={36} />
                <Text style={{ flex: 1 }}>{i.name}</Text>
                <Ionicons name="add" size={20} color={c.textMuted} />
              </Line>
            </Pressable>
          ))}
        </Card>
      )}
      {edit ? <HabitForm j={j} from={edit} onClose={() => setEdit(null)} /> : null}
      {current ? (
        <HabitSheet
          key={current.habitId}
          j={j}
          h={current}
          date={canLogDay(date, s.today) ? date : s.today}
          onClose={() => setOpen(null)}
          onCopy={(f) => {
            setOpen(null);
            setEdit(f);
          }}
          onShare={
            onShare &&
            (() => {
              setOpen(null);
              onShare(current);
            })
          }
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

function HabitSheet({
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
  const c = useTheme().theme.colors;
  const [date, setDate] = useState(first);
  const [edit, setEdit] = useState(false);
  const [moving, setMoving] = useState(false);
  const [said, setSaid] = useState('');
  const day = dayOf(j, h.habitId, date);
  const target = habitTarget(h, date);
  const state = habitDayState(h, date, day, s.today, s.prefs.restDays);
  const log = (l: LogHabit) => void actions.log(h.habitId, date, l);
  const can = canLogDay(date, s.today) && h.status === 'active';
  const mine = [...(j.view.by.get(h.habitId)?.values() ?? [])];
  const sums = [
    {
      name: 'This week',
      goal: h.weeklyTarget,
      n: habitSum(h, mine, weekStartOf(s.today, s.prefs.weekStart), s.today),
    },
    {
      name: 'This month',
      goal: h.monthlyTarget,
      n: habitSum(h, mine, `${s.today.slice(0, 7)}-01`, s.today),
    },
  ].filter((x) => x.goal);
  const category = s.prefs.categories.find((x) => x.id === h.categoryId);
  const goal = s.goals.find((g) => g.goalId === h.goalId);
  if (edit)
    return <HabitForm j={j} from={copyOf(h)} id={h.habitId} onClose={() => setEdit(false)} />;
  const open = date === s.today && isPlanned(h, date) && !day?.done;
  return (
    <Sheet title={h.name} text={h.description || undefined} onClose={onClose} testID="habit-sheet">
      <Line>
        <Tile icon={h.icon} color={h.color} size={56} />
        <View style={{ flex: 1 }}>
          <Text variant="label">
            {scheduleText(h)}
            {category ? ` · ${category.name}` : ''}
          </Text>
          <Text variant="meta" tone="muted">
            🔥 {plural(h.streak.current, h.streak.unit)} now, longest {h.streak.longest}, done{' '}
            {plural(h.streak.total, 'time')}
          </Text>
          {goal ? (
            <Text variant="meta" tone="muted">
              For the goal “{goal.title}”
            </Text>
          ) : null}
        </View>
      </Line>
      <View style={styles.grid}>
        {lastDays(s.today, 28).map((d) => (
          <DaySquare
            key={d}
            date={d}
            state={habitDayState(h, d, dayOf(j, h.habitId, d), s.today, s.prefs.restDays)}
            picked={d === date}
            today={d === s.today}
            onPress={() => setDate(d)}
          />
        ))}
      </View>
      <View style={[styles.sunken, { backgroundColor: c.surfaceSunken }]}>
        <Line>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            {longDay(date)}
          </Text>
          <Text variant="meta" tone="muted">
            {STATE_WORDS[state]}
          </Text>
        </Line>
        {can ? (
          <>
            {h.kind === 'checklist' ? (
              h.checklist.map((x) => {
                const checks = day?.checks ?? [];
                const on = checks.includes(x.id);
                return (
                  <Pressable
                    key={x.id}
                    onPress={() => log({ checks: flip(checks, x.id) })}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    aria-checked={on}
                    accessibilityLabel={x.text}
                  >
                    <Line>
                      <Ionicons
                        name={on ? 'checkbox' : 'square-outline'}
                        size={24}
                        color={on ? GOOD : c.textSubtle}
                      />
                      <Text style={{ flex: 1 }}>{x.text}</Text>
                    </Line>
                  </Pressable>
                );
              })
            ) : h.kind === 'yesno' ? (
              <Choose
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
              <Choose
                label="Your score"
                value={day?.value ?? 0}
                onChange={(value) => log({ value: value === day?.value ? 0 : value })}
                options={Array.from({ length: h.ratingMax }, (_, i) => ({
                  id: i + 1,
                  name: String(i + 1),
                }))}
              />
            ) : (
              <Line wrap>
                <Small
                  icon="remove"
                  label="Less"
                  onPress={() => log({ value: Math.max(0, (day?.value ?? 0) - 1) })}
                />
                <DraftInput
                  label="Amount"
                  keyboardType="decimal-pad"
                  value={String(day?.value ?? 0)}
                  onSave={(v) => log({ value: Math.max(0, Number(v.replace(',', '.')) || 0) })}
                  style={{ width: 76, textAlign: 'center' }}
                />
                <Small
                  icon="add"
                  label="More"
                  onPress={() => log({ value: (day?.value ?? 0) + 1 })}
                />
                <Text variant="label" tone="muted">
                  of {target} {h.kind === 'check' ? 'times' : h.unit}
                </Text>
                {!day?.done ? (
                  <Small
                    fill
                    title="Done"
                    icon="checkmark"
                    onPress={() => log({ value: target })}
                  />
                ) : null}
              </Line>
            )}
            <DraftInput
              label="Note for this day"
              placeholder="A note for this day"
              maxLength={500}
              value={day?.note ?? ''}
              onSave={(note) => log({ note })}
            />
          </>
        ) : (
          <Text variant="label" tone="muted">
            {date > s.today
              ? 'This day has not come yet.'
              : 'Days can be filled in for a week. After that they stay as they were.'}
          </Text>
        )}
        <Line wrap>
          {open ? (
            <Small
              icon="moon-outline"
              title={day?.mark ? 'No rest today' : 'Rest today'}
              onPress={() => void actions.mark(h.habitId, date, day?.mark ? null : 'rest')}
            />
          ) : null}
          {s.prefs.protection &&
          can &&
          date < s.today &&
          (state === 'missed' || state === 'part') ? (
            <Small
              icon="shield-outline"
              title={`Protect this day (${s.protection.left} left)`}
              disabled={!s.protection.left}
              onPress={() => void actions.mark(h.habitId, date, 'protected')}
            />
          ) : null}
          {open && h.schedule.type !== 'daily' ? (
            <Small
              icon="calendar-outline"
              title="Move to another day"
              onPress={() => setMoving(!moving)}
            />
          ) : null}
          {open && h.reminders.length ? (
            <Small
              icon="alarm-outline"
              title="Remind me in 30 min"
              onPress={() => {
                void actions.snooze(h.habitId, 30);
                setSaid('I’ll remind you in 30 minutes.');
              }}
            />
          ) : null}
        </Line>
        {moving ? (
          <JDate
            label="Move to"
            value={addDays(s.today, 1)}
            min={addDays(s.today, 1)}
            weekStart={s.prefs.weekStart}
            onChange={(d) => {
              setMoving(false);
              setSaid(`Moved to ${shortDay(d)}.`);
              void actions.move(h.habitId, date, d);
            }}
          />
        ) : null}
        {said ? (
          <Text variant="meta" tone="muted" accessibilityLiveRegion="polite">
            {said}
          </Text>
        ) : null}
      </View>
      {sums.map((x) => (
        <View key={x.name} style={{ gap: 4 }}>
          <Line>
            <Text variant="meta" tone="muted" style={{ flex: 1 }}>
              {x.name}
            </Text>
            <Text variant="meta" tone="muted">
              {x.n} of {x.goal} {h.unit || 'days'}
            </Text>
          </Line>
          <Bar value={(x.n / x.goal!) * 100} color={h.color} label={x.name} />
        </View>
      ))}
      {h.notes ? (
        <Text variant="label" tone="muted">
          {h.notes}
        </Text>
      ) : null}
      <Line wrap>
        <Small title="Edit" icon="create-outline" onPress={() => setEdit(true)} />
        {h.status !== 'archived' ? (
          <Small
            title={h.status === 'paused' ? 'Continue' : 'Pause'}
            icon={h.status === 'paused' ? 'play-outline' : 'pause-outline'}
            onPress={() =>
              void actions.updateHabit(h.habitId, {
                status: h.status === 'paused' ? 'active' : 'paused',
              })
            }
          />
        ) : null}
        <Small
          title="Duplicate"
          icon="copy-outline"
          onPress={() =>
            onCopy({ ...copyOf(h), name: `${h.name} (copy)`, startDate: s.today, imageId: null })
          }
        />
        <Small
          title={h.status === 'archived' ? 'Restore' : 'Archive'}
          icon="archive-outline"
          onPress={() =>
            void actions.updateHabit(h.habitId, {
              status: h.status === 'archived' ? 'active' : 'archived',
            })
          }
        />
        {onShare ? <Small title="Share" icon="share-social-outline" onPress={onShare} /> : null}
        <Small
          title="Delete"
          icon="trash-outline"
          tone="danger"
          onPress={() =>
            confirmDelete(
              `Delete “${h.name}”?`,
              'Its history goes too and can’t be brought back. What it grew in your Growth Garden stays. To keep the history, archive it instead.',
              'Delete habit',
              () => {
                void actions.removeHabit(h.habitId);
                onClose();
              },
            )
          }
        />
      </Line>
    </Sheet>
  );
}

// ─── making and changing one ─────────────────────────────────────────────────

const UNITS: Partial<Record<HabitFields['kind'], string[]>> = {
  count: ['pages', 'steps', 'glasses', 'times'],
  duration: ['min'],
  progressive: ['min', 'pages', 'steps', 'times'],
};
const FIRST_TARGET: Record<HabitFields['kind'], number> = {
  check: 1,
  yesno: 1,
  checklist: 1,
  count: 10,
  quantity: 3,
  duration: 20,
  rating: 3,
  progressive: 10,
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
  const { weekStart } = s.prefs;
  const [f, setF] = useState<HabitFields>(() =>
    newHabitFields({ name: '', startDate: s.today, ...from }),
  );
  const [more, setMore] = useState(!!id);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (p: Partial<HabitFields>) => {
    setF((x) => ({ ...x, ...p }));
    setProblem(null);
  };
  const sched = (p: Partial<HabitFields['schedule']>) => set({ schedule: { ...f.schedule, ...p } });
  const u = s.prefs.units;
  const units =
    f.kind === 'quantity' ? [u.volume, u.distance, u.weight, 'reps'] : (UNITS[f.kind] ?? []);
  const most = f.schedule.type === 'weekly' ? 7 : 31;
  const whole = (v: number | null, max = 1e6) => Math.max(1, Math.min(max, Math.round(v ?? 1)));
  const save = () => {
    const v = { ...f, name: f.name.trim(), checklist: f.checklist.filter((x) => x.text.trim()) };
    const { type, days, dates, monthDays } = v.schedule;
    const bad =
      (!v.name && 'Give the habit a name') ||
      (type === 'days' && !days.length && 'Pick at least one day of the week') ||
      (type === 'dates' && !dates.length && 'Pick at least one date') ||
      (type === 'monthdays' && !monthDays.length && 'Pick at least one day of the month') ||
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
    <Sheet title={id ? 'Edit habit' : 'New habit'} onClose={onClose} testID="habit-form">
      <Line>
        <IconPick value={f.icon} color={f.color} onChange={(icon) => set({ icon })} />
        <Input
          label="Name"
          placeholder="Read 20 pages"
          maxLength={80}
          value={f.name}
          onChangeText={(name) => set({ name })}
          style={{ flex: 1 }}
        />
      </Line>
      <Field label="Category">
        <Choose
          label="Category"
          value={f.categoryId}
          onChange={(categoryId) => {
            const c = s.prefs.categories.find((x) => x.id === categoryId)!;
            const was = s.prefs.categories.find((x) => x.id === f.categoryId);
            set({ categoryId, ...(f.color === was?.color ? { color: c.color } : {}) });
          }}
          options={s.prefs.categories.map((c) => ({ id: c.id, name: `${c.icon} ${c.name}` }))}
        />
      </Field>
      <Field label="How to track it" hint={HABIT_KINDS.find((k) => k.id === f.kind)!.hint}>
        <Choose
          label="How to track it"
          value={f.kind}
          options={HABIT_KINDS}
          onChange={(kind) =>
            set({
              kind,
              unit:
                kind === 'duration'
                  ? 'min'
                  : (UNITS[kind]?.[0] ?? (kind === 'quantity' ? u.volume : '')),
              target: FIRST_TARGET[kind],
              progressive: kind === 'progressive' ? { to: 30, step: 5, everyDays: 7 } : null,
              checklist:
                kind === 'checklist' && !f.checklist.length
                  ? [{ id: rowId(), text: '' }]
                  : f.checklist,
            })
          }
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
          <Line>
            <Num
              label="Target"
              value={f.target}
              onChange={(v) => set({ target: v || 1 })}
              width={90}
            />
            {units.length ? (
              <Input
                label="Unit"
                placeholder="unit"
                maxLength={20}
                value={f.unit}
                onChangeText={(unit) => set({ unit })}
                style={{ flex: 1 }}
              />
            ) : null}
          </Line>
          {units.length > 1 ? (
            <Choose
              label="Unit"
              value={f.unit}
              onChange={(unit) => set({ unit })}
              options={units.map((x) => ({ id: x, name: x }))}
            />
          ) : null}
        </Field>
      )}
      {f.kind === 'rating' ? (
        <Choose
          label="Highest score"
          value={f.ratingMax as number}
          onChange={(ratingMax) => set({ ratingMax: ratingMax as 5 | 10 })}
          options={[
            { id: 5, name: '1 to 5' },
            { id: 10, name: '1 to 10' },
          ]}
        />
      ) : null}
      {f.kind === 'checklist' ? (
        <Field label="Steps">
          {f.checklist.map((x, i) => (
            <Line key={x.id}>
              <Input
                label={`Step ${i + 1}`}
                placeholder={`Step ${i + 1}`}
                maxLength={120}
                value={x.text}
                onChangeText={(text) =>
                  set({ checklist: f.checklist.map((y) => (y === x ? { ...y, text } : y)) })
                }
                style={{ flex: 1 }}
              />
              <Small
                icon="close"
                label="Remove step"
                onPress={() => set({ checklist: f.checklist.filter((y) => y !== x) })}
              />
            </Line>
          ))}
          {f.checklist.length < 20 ? (
            <Small
              title="Add a step"
              icon="add"
              onPress={() => set({ checklist: [...f.checklist, { id: rowId(), text: '' }] })}
            />
          ) : null}
        </Field>
      ) : null}
      {f.kind === 'progressive' && f.progressive ? (
        <Line style={{ alignItems: 'flex-start' }}>
          {(
            [
              ['to', 'Until'],
              ['step', 'Change by'],
              ['everyDays', 'Every (days)'],
            ] as const
          ).map(([k, name]) => (
            <View key={k} style={{ flex: 1 }}>
              <Field label={name}>
                <Num
                  label={name}
                  value={f.progressive![k]}
                  onChange={(v) =>
                    set({
                      progressive: {
                        ...f.progressive!,
                        [k]: k === 'everyDays' ? whole(v, 365) : v || 1,
                      },
                    })
                  }
                />
              </Field>
            </View>
          ))}
        </Line>
      ) : null}
      <Field label="How often">
        <Choose
          label="How often"
          value={f.schedule.type}
          onChange={(type) => sched({ type })}
          options={HABIT_SCHEDULES}
        />
        {f.schedule.type === 'days' ? (
          <Choose
            label="Days"
            value={f.schedule.days}
            onChange={(d) => sched({ days: flip(f.schedule.days, d) })}
            options={weekdaysFrom(weekStart)}
          />
        ) : f.schedule.type === 'interval' ? (
          <Line>
            <Text>Every</Text>
            <Num
              label="Every"
              value={f.schedule.every}
              onChange={(v) => sched({ every: whole(v, 90) })}
              width={70}
            />
            <Choose
              label="Days or weeks"
              value={f.schedule.unit}
              onChange={(unit) => sched({ unit })}
              options={[
                { id: 'day', name: 'days' },
                { id: 'week', name: 'weeks' },
              ]}
            />
          </Line>
        ) : f.schedule.type === 'weekly' || f.schedule.type === 'monthly' ? (
          <Line>
            <Num
              label="Times"
              value={f.schedule.times}
              onChange={(v) => sched({ times: whole(v, most) })}
              width={70}
            />
            <Text>
              {f.schedule.type === 'weekly' ? 'days a week, any days' : 'days a month, any days'}
            </Text>
          </Line>
        ) : f.schedule.type === 'monthdays' ? (
          <Choose
            label="Days of the month"
            value={f.schedule.monthDays}
            onChange={(d) => sched({ monthDays: flip(f.schedule.monthDays, d) })}
            options={Array.from({ length: 31 }, (_, i) => ({ id: i + 1, name: String(i + 1) }))}
          />
        ) : f.schedule.type === 'dates' ? (
          <>
            <Line wrap>
              {[...f.schedule.dates].sort().map((d) => (
                <Small
                  key={d}
                  title={shortDay(d)}
                  icon="close"
                  label={`Remove ${shortDay(d)}`}
                  onPress={() => sched({ dates: f.schedule.dates.filter((x) => x !== d) })}
                />
              ))}
            </Line>
            <JDate
              label="Add a date"
              value={f.schedule.dates.at(-1) ?? f.startDate}
              min={f.startDate}
              weekStart={weekStart}
              onChange={(d) => sched({ dates: [...new Set([...f.schedule.dates, d])] })}
            />
          </>
        ) : null}
      </Field>
      <Field
        label="Reminders"
        hint="Sent in the app, and to your devices when notifications are on."
      >
        <Times
          label="Reminder"
          max={6}
          value={f.reminders}
          onChange={(reminders) => set({ reminders: [...new Set(reminders)] })}
        />
      </Field>
      <Small
        title={more ? 'Fewer choices' : 'More choices'}
        icon={more ? 'chevron-up' : 'chevron-down'}
        onPress={() => setMore(!more)}
      />
      {more ? (
        <>
          <Field label="Colour">
            <ColorPick value={f.color} onChange={(color) => set({ color })} />
          </Field>
          <Field label="Description">
            <Input
              label="Description"
              multiline
              maxLength={500}
              value={f.description}
              onChangeText={(description) => set({ description })}
            />
          </Field>
          <JDate
            label="Starts"
            value={f.startDate}
            weekStart={weekStart}
            onChange={(startDate) => set({ startDate })}
          />
          <MaybeDate
            label="Ends"
            value={f.endDate}
            min={f.startDate}
            weekStart={weekStart}
            onChange={(endDate) => set({ endDate })}
          />
          <Line style={{ alignItems: 'flex-start' }}>
            {(
              [
                ['weeklyTarget', 'Weekly target'],
                ['monthlyTarget', 'Monthly target'],
              ] as const
            ).map(([k, name]) => (
              <View key={k} style={{ flex: 1 }}>
                <Field label={name} hint={f.unit ? `In ${f.unit}` : 'In completed days'}>
                  <Num label={name} value={f[k]} onChange={(v) => set({ [k]: v || null })} />
                </Field>
              </View>
            ))}
          </Line>
          <Field label="Priority">
            <Choose
              label="Priority"
              value={f.priority}
              onChange={(priority) => set({ priority })}
              options={JOURNEY_PRIORITIES.map((x) => ({
                id: x,
                name: x[0]!.toUpperCase() + x.slice(1),
              }))}
            />
          </Field>
          {s.goals.length ? (
            <Field label="Part of a goal">
              <Choose
                label="Part of a goal"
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
          ) : null}
          <Field label="Rest days" hint="They never break a streak or lower your score.">
            <Choose
              label="Rest days"
              value={f.restDays}
              onChange={(d) =>
                (f.restDays.includes(d) || f.restDays.length < 6) &&
                set({ restDays: flip(f.restDays, d) })
              }
              options={weekdaysFrom(weekStart)}
            />
          </Field>
          <Field label="Picture">
            <PicturePick value={f.imageId} onChange={(imageId) => set({ imageId })} />
          </Field>
          <Field label="Notes">
            <Input
              label="Notes"
              multiline
              maxLength={2000}
              value={f.notes}
              onChangeText={(notes) => set({ notes })}
            />
          </Field>
          <SwitchRow
            title="Can be shared"
            hint="Only people you share it with see it. Off makes it private again at once."
            value={f.visibility === 'shared'}
            onChange={(on) => set({ visibility: on ? 'shared' : 'private' })}
          />
        </>
      ) : null}
      <Problem text={problem} />
      <SaveRow title={id ? 'Save' : 'Add habit'} onSave={save} />
    </Sheet>
  );
}

// ─── Streak Center ───────────────────────────────────────────────────────────

export const shiftMonth = (month: string, n: number) => {
  const d = new Date(`${month}-15T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
/** ‹ December 2026 › */
export function MonthNav({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <Line>
      <Small
        icon="chevron-back"
        label="Previous month"
        onPress={() => onChange(shiftMonth(month, -1))}
      />
      <Text variant="heading" style={{ flex: 1, textAlign: 'center' }}>
        {dayText(`${month}-01`, { month: 'long', year: 'numeric' })}
      </Text>
      <Small
        icon="chevron-forward"
        label="Next month"
        onPress={() => onChange(shiftMonth(month, 1))}
      />
    </Line>
  );
}

export function StreaksPage({ j, onOpenHabit }: { j: Journey; onOpenHabit: (id: string) => void }) {
  const { s, view, actions } = j;
  const c = useTheme().theme.colors;
  const box = useCardStyle();
  const [month, setMonth] = useState(s.today.slice(0, 7));
  const [pick, setPick] = useState(s.today);
  const start = weekStartOf(`${month}-01`, s.prefs.weekStart);
  const dates = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const { data } = useJourneyData<HabitDay[]>(j, `/days?from=${dates[0]}&to=${dates[41]}`);
  const by = useMemo(() => {
    const m = new Map<string, HabitDay>();
    for (const d of data ?? []) m.set(`${d.habitId}|${d.date}`, d);
    for (const d of s.days) m.set(`${d.habitId}|${d.date}`, d);
    return m;
  }, [data, s.days]);
  const of = (h: JourneyHabit, date: string) =>
    habitDayState(h, date, by.get(`${h.habitId}|${date}`), s.today, s.prefs.restDays);
  const stateOf = (date: string): State => {
    const all = s.habits
      .filter((h) => h.status !== 'archived' || date <= h.updatedAt.slice(0, 10))
      .map((h) => of(h, date));
    if (all.includes('done'))
      return all.some((x) => x === 'missed' || x === 'open' || x === 'part') ? 'part' : 'done';
    if (all.includes('protected')) return 'protected';
    if (all.some((x) => x === 'missed' || x === 'part'))
      return date === s.today ? 'open' : 'missed';
    if (all.includes('open')) return 'open';
    if (all.includes('rest')) return 'rest';
    return all.includes('upcoming') ? 'upcoming' : 'free';
  };
  const active = s.habits.filter((h) => h.status === 'active');
  const next = [3, 7, 14, 30, 50, 100, 200, 365, 500, 1000].find((n) => n > s.streak.current) ?? 0;
  const missed = active.filter(
    (h) => canLogDay(pick, s.today) && pick < s.today && ['missed', 'part'].includes(of(h, pick)),
  );
  const resting = active.some((h) => by.get(`${h.habitId}|${pick}`)?.mark === 'rest');
  const facts = [
    ['Longest', plural(s.streak.longest, 'day')],
    [
      'Active this week',
      `${view.week.filter((d) => d.done > 0).length} of ${view.week.filter((d) => d.planned > 0).length} days`,
    ],
    ['Active in 30 days', plural(view.month.filter((d) => d.done > 0).length, 'day')],
    [
      'Protection left',
      s.prefs.protection ? `${s.protection.left} of ${s.protection.perMonth}` : 'Off',
    ],
  ];
  return (
    <Page
      title="Streak Center"
      text="Days in a row with at least one habit done. Rest days never break it."
    >
      <Hero>
        <Line style={{ gap: space.lg }}>
          <Flame size={78} cold={!s.streak.current} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 44, lineHeight: 50, fontWeight: '800' }}>
              {s.streak.current}
            </Text>
            <Text variant="bodyStrong" style={{ color: '#FFFFFF' }}>
              day streak
            </Text>
            <Text variant="meta" style={{ color: 'rgba(255,255,255,0.88)' }}>
              {s.streak.current && !s.streak.doneToday
                ? 'Finish one habit today to keep it.'
                : next
                  ? `${plural(next - s.streak.current, 'day')} to ${next}`
                  : 'More than a thousand days'}
            </Text>
          </View>
        </Line>
      </Hero>
      <View style={styles.two}>
        {facts.map(([a, b]) => (
          <View key={a} style={[box, styles.fact]}>
            <Text variant="meta" tone="muted">
              {a}
            </Text>
            <Text variant="bodyStrong">{b}</Text>
          </View>
        ))}
      </View>
      <Card>
        <MonthNav month={month} onChange={setMonth} />
        <View style={styles.grid}>
          {weekdaysFrom(s.prefs.weekStart).map((d) => (
            <Text key={d.id} variant="meta" tone="subtle" style={styles.gridHead}>
              {d.name}
            </Text>
          ))}
          {dates.map((d) => (
            <DaySquare
              key={d}
              date={d}
              state={stateOf(d)}
              picked={d === pick}
              today={d === s.today}
              dim={!d.startsWith(month)}
              onPress={() => setPick(d)}
            />
          ))}
        </View>
        <Line wrap>
          {(['done', 'part', 'missed', 'rest', 'protected', 'upcoming'] as const).map((k) => (
            <Line key={k} style={{ gap: 4 }}>
              <View
                style={{ width: 9, height: 9, borderRadius: 9, backgroundColor: STATE_COLORS[k] }}
              />
              <Text variant="meta" tone="muted">
                {k === 'part' ? 'Some done' : STATE_WORDS[k]}
              </Text>
            </Line>
          ))}
        </Line>
        <View style={[styles.sunken, { backgroundColor: c.surfaceSunken }]}>
          <Text variant="bodyStrong">{longDay(pick)}</Text>
          {pick >= s.today && active.length ? (
            <Small
              icon="moon-outline"
              title={resting ? 'No rest on this day' : 'Plan this as a rest day'}
              onPress={() => void actions.rest(pick, !resting)}
            />
          ) : missed.length ? (
            missed.map((h) => (
              <View key={h.habitId} style={{ gap: 6 }}>
                <Text numberOfLines={1}>
                  {h.icon} {h.name}
                </Text>
                <Line>
                  <Small
                    title="I did it"
                    icon="checkmark"
                    onPress={() => {
                      const l = tapHabit(h, by.get(`${h.habitId}|${pick}`), pick);
                      if (l) void actions.log(h.habitId, pick, l);
                      else onOpenHabit(h.habitId);
                    }}
                  />
                  {s.prefs.protection ? (
                    <Small
                      title="Protect"
                      icon="shield-outline"
                      disabled={!s.protection.left}
                      onPress={() => void actions.mark(h.habitId, pick, 'protected')}
                    />
                  ) : null}
                </Line>
              </View>
            ))
          ) : (
            <Text variant="label" tone="muted">
              {STATE_WORDS[stateOf(pick)]}
            </Text>
          )}
        </View>
      </Card>
      <Card title="Each habit">
        {active.length ? (
          [...active]
            .sort((a, b) => b.streak.current - a.streak.current)
            .map((h) => (
              <Pressable
                key={h.habitId}
                onPress={() => onOpenHabit(h.habitId)}
                accessibilityRole="button"
                accessibilityLabel={`${h.name}, streak ${plural(h.streak.current, h.streak.unit)}`}
              >
                <Line>
                  <Tile icon={h.icon} color={h.color} size={36} />
                  <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
                    <Text variant="label" numberOfLines={1}>
                      {h.name}
                    </Text>
                    <Bar
                      value={h.streak.longest ? (h.streak.current / h.streak.longest) * 100 : 0}
                      color="#f97316"
                      label={`${h.name} against its longest streak`}
                      height={5}
                    />
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text variant="label">🔥 {plural(h.streak.current, h.streak.unit)}</Text>
                    <Text variant="meta" tone="muted">
                      longest {h.streak.longest}
                    </Text>
                  </View>
                </Line>
              </Pressable>
            ))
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

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.md },
  check: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekDay: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  gridHead: { width: `${100 / 7}%`, textAlign: 'center', paddingBottom: 4 },
  square: {
    height: 38,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sunken: { borderRadius: 16, padding: space.md, gap: space.md },
  two: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fact: { flexBasis: '47%', flexGrow: 1, padding: space.md },
});

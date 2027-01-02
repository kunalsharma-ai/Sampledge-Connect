import { Ionicons } from '@expo/vector-icons';
import {
  GOAL_MEASURES,
  GOAL_TERMS,
  JOURNEY_PRIORITIES,
  SMART_PARTS,
  STEP_STATUSES,
  addDays,
  blockedBy,
  dayDiff,
  goalProblem,
  goalTerm,
  newGoalFields,
  uuidv7,
  type GoalFields,
  type GoalLogEntry,
  type GoalStep,
  type JourneyFile,
  type JourneyGoal,
  type JourneyMilestone,
  type SmartPlan,
  type StepStatus,
} from '@sampledge/contracts';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useWorkspace } from '../../state/AppProvider';
import { useJourneyData, type Journey } from '../../state/useJourney';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { PressableScale } from '../../ui/PressableScale';
import { SwitchRow } from '../Calendy';
import { Slider } from '../Slider';
import { Text } from '../Text';
import type { Start } from './habits';
import {
  AddFile,
  Bar,
  Card,
  Choose,
  ColorPick,
  DraftInput,
  Empty,
  Field,
  FileList,
  GOOD,
  IconPick,
  Input,
  JDate,
  Line,
  MaybeDate,
  Num,
  Page,
  Picture,
  PicturePick,
  Problem,
  Ring,
  SaveRow,
  Sheet,
  Small,
  Tabs,
  Tile,
  Waiting,
  confirmDelete,
  flip,
  plural,
  rowId,
  shortDay,
  useCardStyle,
  whenIn,
  whenText,
} from './kit';

const STEP_NAMES: Record<StepStatus, string> = { todo: 'To do', doing: 'Doing', done: 'Done' };
const STATUS_NAMES = { active: 'Active', paused: 'Paused', done: 'Reached', archived: 'Archived' };
const priorities = JOURNEY_PRIORITIES.map((id) => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
}));
const GOLD = '#d4a017';

/** A line with a field and an Add button. */
export function AddRow({
  label,
  placeholder,
  max,
  disabled,
  onAdd,
}: {
  label: string;
  placeholder: string;
  max: number;
  disabled?: boolean;
  onAdd: (text: string) => void;
}) {
  const [v, setV] = useState('');
  const add = () => {
    if (!v.trim() || disabled) return;
    onAdd(v.trim());
    setV('');
  };
  return (
    <Line>
      <Input
        label={label}
        placeholder={placeholder}
        maxLength={max}
        value={v}
        onChangeText={setV}
        onSubmitEditing={add}
        style={{ flex: 1 }}
      />
      <Small fill title="Add" onPress={add} disabled={!v.trim() || disabled} />
    </Line>
  );
}

export function GoalsPage({
  j,
  start,
  onStarted,
  onShare,
}: {
  j: Journey;
  start: Start | null;
  onStarted: () => void;
  onShare?: (g: JourneyGoal) => void;
}) {
  const { s, view } = j;
  const box = useCardStyle();
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ from: Partial<GoalFields>; id?: string } | null>(null);
  const [status, setStatus] = useState<'active' | 'done' | 'paused' | 'archived'>('active');
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState('');
  const [cats, setCats] = useState(false);
  useEffect(() => {
    if (!start) return;
    if (start.make) setEdit({ from: {} });
    if (start.id) setOpen(start.id);
    onStarted();
  }, [start, onStarted]);
  const current = open ? s.goals.find((g) => g.goalId === open) : null;
  const form = edit ? (
    <GoalForm
      j={j}
      from={edit.from}
      id={edit.id}
      onClose={() => setEdit(null)}
      onMade={(id) => setOpen(id)}
    />
  ) : null;
  if (current)
    return (
      <>
        <GoalView
          key={current.goalId}
          j={j}
          g={current}
          onBack={() => setOpen(null)}
          onOpen={setOpen}
          onEdit={() => setEdit({ from: fieldsOf(current), id: current.goalId })}
          onSub={() =>
            setEdit({
              from: {
                parentId: current.goalId,
                categoryId: current.categoryId,
                color: current.color,
              },
            })
          }
          onShare={onShare && (() => onShare(current))}
        />
        {form}
      </>
    );
  const terms = GOAL_TERMS.filter((t) => s.goals.some((g) => g.term === t.id));
  const used = s.prefs.categories.filter((c) => s.goals.some((g) => g.categoryId === c.id));
  const shown = s.goals
    .filter(
      (g) =>
        g.status === status &&
        (!term || g.term === term) &&
        (!category || g.categoryId === category),
    )
    .sort((a, b) => (a.targetDate ?? '9').localeCompare(b.targetDate ?? '9'));
  return (
    <Page
      title="Goal Studio"
      text="From today’s plan to a five-year dream."
      action={
        <Line>
          <Small icon="pricetags-outline" label="Categories" onPress={() => setCats(true)} />
          <Small fill title="New goal" icon="add" onPress={() => setEdit({ from: {} })} />
        </Line>
      }
    >
      <Tabs
        value={status}
        onChange={setStatus}
        tabs={(['active', 'done', 'paused', 'archived'] as const).map((id) => ({
          id,
          name: `${STATUS_NAMES[id]} ${s.goals.filter((g) => g.status === id).length || ''}`.trim(),
        }))}
      />
      {terms.length > 1 ? (
        <Tabs
          value={term}
          onChange={setTerm}
          tabs={[{ id: '', name: 'Any time frame' }, ...terms]}
        />
      ) : null}
      {used.length > 1 ? (
        <Tabs
          value={category}
          onChange={setCategory}
          tabs={[
            { id: '', name: 'All categories' },
            ...used.map((c) => ({ id: c.id, name: `${c.icon} ${c.name}` })),
          ]}
        />
      ) : null}
      {shown.map((g) => {
        const next = view.upcoming.find((u) => u.goalId === g.goalId);
        const late = view.overdue.filter((u) => u.goalId === g.goalId).length;
        const reached = g.status === 'done';
        return (
          <PressableScale
            key={g.goalId}
            onPress={() => setOpen(g.goalId)}
            scaleTo={0.98}
            accessibilityRole="button"
            accessibilityLabel={`${g.title}, ${g.progress}%`}
            testID="goal-card"
            style={[box, { overflow: 'hidden' }]}
          >
            {g.imageId ? (
              <Picture fileId={g.imageId} alt="" style={{ height: 110, width: '100%' }} />
            ) : (
              <View style={{ height: 5, backgroundColor: reached ? GOLD : g.color }} />
            )}
            <Line style={{ padding: space.lg }}>
              <Tile icon={g.icon} color={g.color} size={44} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {g.title}
                </Text>
                <Text variant="meta" tone="muted">
                  {goalTerm(g.term).name}
                  {g.targetDate ? ` · ${whenText(g.targetDate, s.today)}` : ''}
                </Text>
                <Text variant="meta" tone={late ? 'danger' : 'muted'} numberOfLines={1}>
                  {late
                    ? `${plural(late, 'date')} passed`
                    : next
                      ? `Next: ${next.title}, ${whenIn(next.date, s.today)}`
                      : g.milestones.length
                        ? `${g.milestones.filter((m) => m.done).length} of ${plural(g.milestones.length, 'milestone')}`
                        : 'Add milestones to see the way'}
                </Text>
              </View>
              <Ring
                value={g.progress}
                size={54}
                width={6}
                color={reached ? GOLD : g.color}
                to={reached ? '#10b981' : undefined}
                label={g.title}
              >
                <Text variant="meta">{g.progress}%</Text>
              </Ring>
            </Line>
          </PressableScale>
        );
      })}
      {!shown.length ? (
        <Card>
          <Empty
            icon="🎯"
            title={status === 'active' ? 'What do you want to reach?' : 'Nothing here yet'}
            text={
              status === 'active'
                ? 'A goal can be for today or for the next five years. Start with one that matters to you.'
                : 'Goals with this status appear here.'
            }
          />
        </Card>
      ) : null}
      {form}
      {cats ? <Categories j={j} onClose={() => setCats(false)} /> : null}
    </Page>
  );
}
const fieldsOf = (g: JourneyGoal): Partial<GoalFields> => {
  const f = {} as Record<string, unknown>;
  for (const k of Object.keys(newGoalFields({ title: '', startDate: '' })))
    f[k] = g[k as keyof JourneyGoal];
  return f as Partial<GoalFields>;
};

/** Everyone's own list: rename, recolour, reorder, add and delete. */
export function Categories({ j, onClose }: { j: Journey; onClose: () => void }) {
  const [list, setList] = useState(j.s.prefs.categories);
  const [open, setOpen] = useState<string | null>(null);
  const put = (id: string, p: Partial<(typeof list)[number]>) =>
    setList(list.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const up = (i: number) => {
    const l = [...list];
    [l[i], l[i - 1]] = [l[i - 1]!, l[i]!];
    setList(l);
  };
  const used = (id: string) =>
    j.s.habits.some((h) => h.categoryId === id) || j.s.goals.some((g) => g.categoryId === id);
  return (
    <Sheet
      title="Categories"
      text="Used by your habits and goals. One in use can be renamed, not deleted."
      onClose={onClose}
    >
      {list.map((c, i) => (
        <View key={c.id} style={{ gap: space.sm }}>
          <Line>
            <IconPick value={c.icon} color={c.color} onChange={(icon) => put(c.id, { icon })} />
            <Input
              label="Name"
              placeholder="Name"
              maxLength={40}
              value={c.name}
              onChangeText={(name) => put(c.id, { name })}
              style={{ flex: 1 }}
            />
            <Small
              icon="color-palette-outline"
              label={`Colour of ${c.name}`}
              onPress={() => setOpen(open === c.id ? null : c.id)}
            />
            <Small
              icon="arrow-up"
              label={`Move ${c.name} up`}
              disabled={!i}
              onPress={() => up(i)}
            />
            <Small
              icon="trash-outline"
              label={`Delete ${c.name}`}
              disabled={list.length < 2 || used(c.id)}
              onPress={() => setList(list.filter((x) => x !== c))}
            />
          </Line>
          {open === c.id ? (
            <ColorPick value={c.color} onChange={(color) => put(c.id, { color })} />
          ) : null}
        </View>
      ))}
      <Small
        title="Add a category"
        icon="add"
        disabled={list.length >= 40}
        onPress={() => setList([...list, { id: rowId(), name: '', icon: '⭐', color: '#bd6236' }])}
      />
      <SaveRow
        title="Save"
        disabled={list.some((c) => !c.name.trim())}
        onSave={() => {
          void j.actions.prefs({ categories: list });
          onClose();
        }}
      />
    </Sheet>
  );
}

// ─── making and changing a goal ──────────────────────────────────────────────

const REMIND = [0, 1, 3, 7, 14, 30].map((id) => ({
  id,
  name: id ? `${plural(id, 'day')} before` : 'On the day',
}));
const emptySmart: SmartPlan = {
  specific: '',
  measurable: '',
  achievable: '',
  relevant: '',
  timeBound: '',
  criteria: [],
};
const newMilestone = (title = ''): JourneyMilestone => ({
  id: rowId(),
  title,
  date: null,
  notes: '',
  fileIds: [],
  weight: 1,
  done: false,
  doneAt: null,
});
function GoalForm({
  j,
  from,
  id,
  onClose,
  onMade,
}: {
  j: Journey;
  from: Partial<GoalFields>;
  id?: string;
  onClose: () => void;
  onMade: (id: string) => void;
}) {
  const { s } = j;
  const { weekStart } = s.prefs;
  const [f, setF] = useState<GoalFields>(() => {
    const t = goalTerm(from.term ?? 'monthly');
    return newGoalFields({
      title: '',
      startDate: s.today,
      term: t.id,
      targetDate: addDays(s.today, t.days),
      remindDays: [1, 7],
      ...from,
    });
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [more, setMore] = useState(!!id);
  const set = (p: Partial<GoalFields>) => {
    setF((x) => ({ ...x, ...p }));
    setProblem(null);
  };
  const { smart } = f;
  const setSmart = (p: Partial<SmartPlan>) => set({ smart: { ...(smart ?? emptySmart), ...p } });
  const put = (m: JourneyMilestone, p: Partial<JourneyMilestone>) =>
    set({ milestones: f.milestones.map((x) => (x === m ? { ...x, ...p } : x)) });
  /** What is really filled in, not a guess about quality. */
  const checks = [
    { name: 'Specific', ok: !!(smart?.specific.trim() && f.title.trim()) },
    {
      name: 'Measurable',
      ok: !!smart?.measurable.trim() || f.targetValue !== null || f.milestones.length > 0,
    },
    { name: 'Achievable', ok: !!smart?.achievable.trim() },
    { name: 'Relevant', ok: !!smart?.relevant.trim() },
    { name: 'Time-bound', ok: !!f.targetDate },
    { name: 'Success criteria', ok: !!smart?.criteria.some((c) => c.trim()) },
    { name: 'Milestones', ok: f.milestones.length > 0 },
    { name: 'Action plan', ok: f.steps.length > 0 },
  ];
  const save = () => {
    const v: GoalFields = {
      ...f,
      title: f.title.trim(),
      milestones: f.milestones.filter((m) => m.title.trim()),
      steps: f.steps.filter((x) => x.title.trim()),
      smart: smart && { ...smart, criteria: smart.criteria.filter((c) => c.trim()) },
    };
    const bad = (!v.title && 'Give the goal a name') || goalProblem(v);
    if (bad) return setProblem(bad);
    const going = s.goals.filter((g) => g.status === 'active' || g.status === 'paused').length;
    if (!id && going >= s.limits.goals)
      return setProblem(
        `You can work on up to ${s.limits.goals} goals at once. Finish or archive one first.`,
      );
    if (id) void j.actions.updateGoal(id, v);
    else {
      const goalId = uuidv7();
      void j.actions.createGoal({ ...v, goalId });
      onMade(goalId);
    }
    onClose();
  };
  const parents = s.goals.filter(
    (g) => g.goalId !== id && g.parentId !== id && g.status !== 'archived',
  );
  return (
    <Sheet title={id ? 'Edit goal' : 'New goal'} onClose={onClose} testID="goal-form">
      <Line>
        <IconPick value={f.icon} color={f.color} onChange={(icon) => set({ icon })} />
        <Input
          label="What do you want to reach?"
          placeholder="Run a half marathon"
          maxLength={120}
          value={f.title}
          onChangeText={(title) => set({ title })}
          style={{ flex: 1 }}
        />
      </Line>
      <Field label="Time frame">
        <Choose
          label="Time frame"
          value={f.term}
          options={GOAL_TERMS}
          onChange={(term) =>
            set({
              term,
              ...(goalTerm(term).days
                ? { targetDate: addDays(f.startDate, goalTerm(term).days) }
                : {}),
            })
          }
        />
      </Field>
      <JDate
        label="Starts"
        value={f.startDate}
        weekStart={weekStart}
        onChange={(startDate) => set({ startDate })}
      />
      <MaybeDate
        label="Target date"
        value={f.targetDate}
        min={f.startDate}
        weekStart={weekStart}
        onChange={(targetDate) => set({ targetDate })}
      />
      <Field label="Category">
        <Choose
          label="Category"
          value={f.categoryId}
          onChange={(categoryId) => {
            const c = s.prefs.categories.find((x) => x.id === categoryId)!;
            set({ categoryId, color: c.color, ...(f.icon === '🎯' ? { icon: c.icon } : {}) });
          }}
          options={s.prefs.categories.map((c) => ({ id: c.id, name: `${c.icon} ${c.name}` }))}
        />
      </Field>
      <Field label="Priority">
        <Choose
          label="Priority"
          value={f.priority}
          onChange={(priority) => set({ priority })}
          options={priorities}
        />
      </Field>
      <Field
        label="How to measure progress"
        hint={GOAL_MEASURES.find((m) => m.id === f.measure)!.hint}
      >
        <Choose
          label="How to measure progress"
          value={f.measure}
          onChange={(measure) => set({ measure })}
          options={GOAL_MEASURES}
        />
      </Field>
      {f.measure === 'number' || f.targetValue !== null ? (
        <Line style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Field label="From">
              <Num
                label="From"
                value={f.startValue}
                onChange={(v) =>
                  set({ startValue: v ?? 0, ...(id ? {} : { currentValue: v ?? 0 }) })
                }
              />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="To">
              <Num
                label="To"
                value={f.targetValue}
                onChange={(targetValue) => set({ targetValue })}
              />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Unit">
              <Input
                label="Unit"
                placeholder="km"
                maxLength={20}
                value={f.unit}
                onChangeText={(unit) => set({ unit })}
              />
            </Field>
          </View>
        </Line>
      ) : null}
      {f.measure === 'habits' ? (
        <Field label="Habit days that make 100%">
          <Num
            label="Habit days"
            value={f.habitDays}
            onChange={(v) => set({ habitDays: Math.max(1, Math.round(v ?? 1)) })}
            width={100}
          />
        </Field>
      ) : null}
      <Field label="Milestones" hint="The points on the way that show you are getting there.">
        {f.milestones.map((m, i) => (
          <View key={m.id} style={{ gap: 6 }}>
            <Line>
              <Input
                label={`Milestone ${i + 1}`}
                placeholder={`Milestone ${i + 1}`}
                maxLength={120}
                value={m.title}
                onChangeText={(title) => put(m, { title })}
                style={{ flex: 1 }}
              />
              <Small
                icon="close"
                label="Remove milestone"
                onPress={() => set({ milestones: f.milestones.filter((x) => x !== m) })}
              />
            </Line>
            <MaybeDate
              label="Date"
              value={m.date}
              min={f.startDate}
              weekStart={weekStart}
              onChange={(date) => put(m, { date })}
            />
          </View>
        ))}
        {f.milestones.length < 50 ? (
          <Small
            title="Add a milestone"
            icon="add"
            onPress={() => set({ milestones: [...f.milestones, newMilestone()] })}
          />
        ) : null}
      </Field>
      <SwitchRow
        title="SMART goal guide"
        hint="Optional questions that make a goal clearer."
        value={!!smart}
        onChange={(on) => set({ smart: on ? emptySmart : null })}
      />
      {smart ? (
        <>
          {SMART_PARTS.map((p) => (
            <Field key={p.id} label={`${p.name}: ${p.ask}`}>
              <Input
                label={p.ask}
                multiline
                maxLength={500}
                value={smart[p.id]}
                onChangeText={(v) => setSmart({ [p.id]: v })}
              />
            </Field>
          ))}
          <Field label="Success criteria" hint="One on each line">
            <Input
              label="Success criteria"
              multiline
              value={smart.criteria.join('\n')}
              onChangeText={(v) =>
                setSmart({
                  criteria: v
                    .split('\n')
                    .slice(0, 10)
                    .map((x) => x.slice(0, 200)),
                })
              }
            />
          </Field>
          <Field label={`${checks.filter((c) => c.ok).length} of ${checks.length} filled in`}>
            <Line wrap>
              {checks.map((c) => (
                <Line key={c.name} style={{ gap: 4 }}>
                  <Ionicons
                    name={c.ok ? 'checkmark-circle' : 'ellipse-outline'}
                    size={18}
                    color={c.ok ? GOOD : '#8fa99b'}
                    accessibilityLabel={c.ok ? 'Filled in' : 'Still empty'}
                  />
                  <Text variant="meta" tone={c.ok ? 'default' : 'subtle'}>
                    {c.name}
                  </Text>
                </Line>
              ))}
            </Line>
          </Field>
        </>
      ) : null}
      <Small
        title={more ? 'Fewer choices' : 'More choices'}
        icon={more ? 'chevron-up' : 'chevron-down'}
        onPress={() => setMore(!more)}
      />
      {more ? (
        <>
          <Field label="Description">
            <Input
              label="Description"
              multiline
              maxLength={2000}
              value={f.description}
              onChangeText={(description) => set({ description })}
            />
          </Field>
          <Field label="Cover picture">
            <PicturePick value={f.imageId} onChange={(imageId) => set({ imageId })} />
          </Field>
          <Field label="Colour">
            <ColorPick value={f.color} onChange={(color) => set({ color })} />
          </Field>
          <Field
            label="Remind me"
            hint="Before the target date, and before each milestone and step with a date."
          >
            <Choose
              label="Remind me"
              value={f.remindDays}
              onChange={(d) =>
                (f.remindDays.includes(d) || f.remindDays.length < 5) &&
                set({ remindDays: flip(f.remindDays, d) })
              }
              options={REMIND}
            />
          </Field>
          {parents.length ? (
            <Field label="Inside a bigger goal">
              <Choose
                label="Inside a bigger goal"
                value={f.parentId ?? ''}
                onChange={(g) => set({ parentId: g || null })}
                options={[
                  { id: '', name: 'No' },
                  ...parents.map((g) => ({ id: g.goalId, name: g.title })),
                ]}
              />
            </Field>
          ) : null}
          <SwitchRow
            title="Can be shared"
            hint="Only people you share it with see it. Off makes it private again at once."
            value={f.visibility === 'shared'}
            onChange={(on) => set({ visibility: on ? 'shared' : 'private' })}
          />
        </>
      ) : null}
      <Problem text={problem} />
      <SaveRow title={id ? 'Save' : 'Create goal'} onSave={save} />
    </Sheet>
  );
}

// ─── one goal ────────────────────────────────────────────────────────────────

function GoalView({
  j,
  g,
  onBack,
  onOpen,
  onEdit,
  onSub,
  onShare,
}: {
  j: Journey;
  g: JourneyGoal;
  onBack: () => void;
  onOpen: (id: string) => void;
  onEdit: () => void;
  onSub: () => void;
  onShare?: () => void;
}) {
  const { s, actions } = j;
  const [tab, setTab] = useState<'way' | 'plan' | 'notes' | 'history'>('way');
  const [manual, setManual] = useState(g.manual);
  const subs = s.goals.filter((x) => x.parentId === g.goalId);
  const habits = s.habits.filter((h) => h.goalId === g.goalId);
  const parent = s.goals.find((x) => x.goalId === g.parentId);
  const left = g.targetDate ? dayDiff(s.today, g.targetDate) : null;
  const reached = g.status === 'done';
  const update = (p: Parameters<typeof actions.updateGoal>[1]) =>
    void actions.updateGoal(g.goalId, p);
  const stepsDone = g.steps.filter((x) => x.status === 'done').length;
  return (
    <View style={{ gap: space.md }} testID="goal-view">
      <Small title="Goal Studio" icon="chevron-back" onPress={onBack} />
      <Card tone={g.color}>
        {g.imageId ? (
          <Picture
            fileId={g.imageId}
            alt=""
            style={{ height: 150, width: '100%', borderRadius: radius.md }}
          />
        ) : null}
        <Line>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="title">
              {g.icon} {g.title}
            </Text>
            <Text variant="label" tone="muted">
              {goalTerm(g.term).name} · {STATUS_NAMES[g.status]}
              {left !== null && g.status === 'active'
                ? left < 0
                  ? ` · ${plural(-left, 'day')} over`
                  : ` · ${plural(left, 'day')} left`
                : ''}
              {parent ? ` · part of “${parent.title}”` : ''}
            </Text>
          </View>
          <Ring
            value={g.progress}
            size={84}
            width={9}
            color={reached ? GOLD : g.color}
            to={reached ? '#10b981' : undefined}
            label="Progress"
          >
            <Text variant="heading">{g.progress}%</Text>
          </Ring>
        </Line>
        {g.description ? <Text variant="label">{g.description}</Text> : null}
        <Line wrap>
          {reached ? (
            <Small title="Not reached yet" onPress={() => update({ status: 'active' })} />
          ) : (
            <Small
              fill
              title="I reached it"
              icon="checkmark-done"
              onPress={() => update({ status: 'done' })}
            />
          )}
          {g.status === 'active' || g.status === 'paused' ? (
            <Small
              title={g.status === 'paused' ? 'Continue' : 'Pause'}
              icon={g.status === 'paused' ? 'play-outline' : 'pause-outline'}
              onPress={() => update({ status: g.status === 'paused' ? 'active' : 'paused' })}
            />
          ) : null}
          <Small title="Edit" icon="create-outline" onPress={onEdit} />
          <Small title="Smaller goal" icon="add" onPress={onSub} />
          {onShare ? <Small title="Share" icon="share-social-outline" onPress={onShare} /> : null}
          <Small
            title={g.status === 'archived' ? 'Restore' : 'Archive'}
            icon="archive-outline"
            onPress={() => update({ status: g.status === 'archived' ? 'active' : 'archived' })}
          />
          <Small
            title="Delete"
            icon="trash-outline"
            tone="danger"
            onPress={() =>
              confirmDelete(
                `Delete “${g.title}”?`,
                'Its milestones, steps, notes and files go too and can’t be brought back. Smaller goals inside it stay as goals of their own.',
                'Delete goal',
                () => {
                  void actions.removeGoal(g.goalId);
                  onBack();
                },
              )
            }
          />
        </Line>
      </Card>
      {g.measure === 'number' || g.targetValue !== null ? (
        <NumberNow g={g} onSave={(currentValue) => update({ currentValue })} />
      ) : null}
      {g.measure === 'manual' ? (
        <Card title="Where are you now?" hint={`${manual}%`}>
          <Slider
            value={manual}
            min={0}
            max={100}
            step={5}
            label="Progress"
            valueText={`${manual}%`}
            onChange={setManual}
          />
          {manual !== g.manual ? (
            <Small fill title="Save" onPress={() => update({ manual })} />
          ) : null}
        </Card>
      ) : null}
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'way', name: 'Milestones' },
          {
            id: 'plan',
            name: `Action plan${g.steps.length ? ` ${stepsDone}/${g.steps.length}` : ''}`,
          },
          { id: 'notes', name: 'Notes and files' },
          { id: 'history', name: 'History' },
        ]}
      />
      {tab === 'way' ? (
        <>
          <MilestoneTracker j={j} g={g} />
          {subs.length || habits.length ? (
            <Card title="Smaller goals and habits">
              {subs.map((x) => (
                <Pressable
                  key={x.goalId}
                  onPress={() => onOpen(x.goalId)}
                  accessibilityRole="button"
                  accessibilityLabel={`${x.title}, ${x.progress}%`}
                >
                  <Line>
                    <Tile icon={x.icon} color={x.color} size={34} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text variant="label" numberOfLines={1}>
                        {x.title}
                      </Text>
                      <Bar value={x.progress} color={x.color} label={x.title} height={5} />
                    </View>
                    <Text variant="meta" tone="muted">
                      {x.progress}%
                    </Text>
                  </Line>
                </Pressable>
              ))}
              {habits.map((h) => (
                <Line key={h.habitId}>
                  <Tile icon={h.icon} color={h.color} size={34} />
                  <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                    {h.name}
                  </Text>
                  <Text variant="meta" tone="muted">
                    {plural(h.streak.total, 'day')} done
                  </Text>
                </Line>
              ))}
            </Card>
          ) : null}
          {g.smart ? (
            <Card title="Why and how">
              {SMART_PARTS.filter((p) => g.smart![p.id]).map((p) => (
                <View key={p.id}>
                  <Text variant="meta" tone="muted">
                    {p.name}
                  </Text>
                  <Text variant="label">{g.smart![p.id]}</Text>
                </View>
              ))}
              {g.smart.criteria.length ? (
                <View>
                  <Text variant="meta" tone="muted">
                    Success looks like
                  </Text>
                  {g.smart.criteria.map((c, i) => (
                    <Text key={i} variant="label">
                      • {c}
                    </Text>
                  ))}
                </View>
              ) : null}
            </Card>
          ) : null}
        </>
      ) : tab === 'plan' ? (
        <ActionPlan j={j} g={g} />
      ) : tab === 'notes' ? (
        <Notes j={j} g={g} />
      ) : (
        <History j={j} g={g} />
      )}
    </View>
  );
}
function NumberNow({ g, onSave }: { g: JourneyGoal; onSave: (n: number) => void }) {
  const [v, setV] = useState<number | null>(g.currentValue);
  useEffect(() => setV(g.currentValue), [g.currentValue]);
  return (
    <Card title="The number" hint={`From ${g.startValue} to ${g.targetValue} ${g.unit}`}>
      <Line>
        <Num label="Now" value={v} onChange={setV} width={120} />
        <Text variant="label" tone="muted" style={{ flex: 1 }}>
          {g.unit}
        </Text>
        <Small
          fill
          title="Update"
          disabled={v === null || v === g.currentValue}
          onPress={() => v !== null && onSave(v)}
        />
      </Line>
    </Card>
  );
}

function MilestoneTracker({ j, g }: { j: Journey; g: JourneyGoal }) {
  const { s, actions } = j;
  const c = useTheme().theme.colors;
  const [open, setOpen] = useState<string | null>(null);
  const list = [...g.milestones].sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'));
  const now = list.find((m) => !m.done)?.id;
  const save = (milestones: JourneyMilestone[]) =>
    void actions.updateGoal(g.goalId, { milestones });
  const put = (id: string, p: Partial<JourneyMilestone>) =>
    save(g.milestones.map((m) => (m.id === id ? { ...m, ...p } : m)));
  const files = useJourneyData<JourneyFile[]>(j, open ? `/goals/${g.goalId}/files` : null);
  return (
    <Card title="The way there" hint="Touch the flag when you get there. Open one to add details.">
      <View>
        {list.map((m) => {
          const tint = m.done ? GOLD : m.id === now ? g.color : c.textSubtle;
          const late = !m.done && !!m.date && m.date < s.today;
          return (
            <View key={m.id} style={{ flexDirection: 'row', gap: space.md }}>
              <View style={{ alignItems: 'center' }}>
                <Pressable
                  onPress={() => void actions.tick(g.goalId, { milestoneId: m.id, done: !m.done })}
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: m.done }}
                  aria-checked={m.done}
                  accessibilityLabel={`${m.done ? 'Reopen' : 'Reach'} ${m.title}`}
                  style={[
                    styles.flag,
                    { borderColor: tint, backgroundColor: m.done ? GOLD : c.surface },
                  ]}
                >
                  <Ionicons name="flag" size={16} color={m.done ? '#FFFFFF' : tint} />
                </Pressable>
                <View style={[styles.road, { backgroundColor: m.done ? GOLD : c.border }]} />
              </View>
              <View style={{ flex: 1, paddingBottom: space.lg, gap: space.sm }}>
                <Pressable
                  onPress={() => setOpen(open === m.id ? null : m.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open === m.id }}
                >
                  <Text variant="bodyStrong" tone={m.done ? 'muted' : 'default'}>
                    {m.title}
                  </Text>
                  <Text variant="meta" tone={late ? 'danger' : 'muted'}>
                    {m.done && m.doneAt
                      ? `Reached ${shortDay(m.doneAt.slice(0, 10))}`
                      : m.date
                        ? whenText(m.date, s.today)
                        : 'No date'}
                  </Text>
                  {open !== m.id && m.notes ? (
                    <Text variant="meta" tone="muted" numberOfLines={2}>
                      {m.notes}
                    </Text>
                  ) : null}
                </Pressable>
                {open === m.id ? (
                  <View style={[styles.sunken, { backgroundColor: c.surfaceSunken }]}>
                    <DraftInput
                      label="Name"
                      maxLength={120}
                      value={m.title}
                      onSave={(t) => t.trim() && put(m.id, { title: t.trim() })}
                    />
                    <MaybeDate
                      label="Date"
                      value={m.date}
                      weekStart={s.prefs.weekStart}
                      onChange={(date) => put(m.id, { date })}
                    />
                    <Field label="Weight" hint="Its share of the goal">
                      <Choose
                        label="Weight"
                        value={m.weight}
                        onChange={(weight) => put(m.id, { weight })}
                        options={[1, 2, 3, 5, 10].map((n) => ({ id: n, name: String(n) }))}
                      />
                    </Field>
                    <DraftInput
                      label="Notes"
                      placeholder="Notes"
                      multiline
                      maxLength={1000}
                      value={m.notes}
                      onSave={(notes) => put(m.id, { notes })}
                    />
                    <FileList
                      files={(files.data ?? []).filter((f) => m.fileIds.includes(f.fileId))}
                      onRemove={(id) => put(m.id, { fileIds: m.fileIds.filter((x) => x !== id) })}
                    />
                    <Line wrap>
                      {m.fileIds.length < 10 ? (
                        <AddFile
                          kind="file"
                          title="Attach"
                          onDone={(f) => put(m.id, { fileIds: [...m.fileIds, f.fileId] })}
                        />
                      ) : null}
                      <Small
                        title="Remove"
                        icon="trash-outline"
                        tone="danger"
                        onPress={() => save(g.milestones.filter((x) => x.id !== m.id))}
                      />
                    </Line>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
        <Text style={{ fontSize: 22, paddingLeft: 5, paddingBottom: space.sm }}>🏁</Text>
      </View>
      <AddRow
        label="New milestone"
        placeholder="Add a milestone"
        max={120}
        disabled={g.milestones.length >= 50}
        onAdd={(title) => save([...g.milestones, newMilestone(title)])}
      />
    </Card>
  );
}

const PLAN_VIEWS = [
  { id: 'list', name: 'List' },
  { id: 'board', name: 'Board' },
  { id: 'calendar', name: 'By date' },
  { id: 'timeline', name: 'Timeline' },
] as const;
const newStep = (title: string): GoalStep => ({
  id: rowId(),
  title,
  notes: '',
  start: null,
  due: null,
  priority: 'normal',
  status: 'todo',
  subtasks: [],
  dependsOn: [],
  fileIds: [],
  taskId: null,
  doneAt: null,
});
function ActionPlan({ j, g }: { j: Journey; g: JourneyGoal }) {
  const { s, actions } = j;
  const c = useTheme().theme.colors;
  const [view, setView] = useState<(typeof PLAN_VIEWS)[number]['id']>('list');
  const [open, setOpen] = useState<string | null>(null);
  const current = g.steps.find((x) => x.id === open);
  const late = (x: GoalStep) => x.status !== 'done' && !!x.due && x.due < s.today;
  const setStatus = (x: GoalStep, status: StepStatus) =>
    void actions.tick(g.goalId, { stepId: x.id, status });
  const row = (x: GoalStep) => {
    const wait = blockedBy(g, x.id);
    const done = x.status === 'done';
    const locked = wait.length > 0 && !done;
    const facts = [
      x.due ? `${late(x) ? 'Overdue, ' : ''}${whenText(x.due, s.today)}` : '',
      x.priority === 'high' ? 'High priority' : '',
      x.subtasks.length
        ? `${x.subtasks.filter((t) => t.done).length}/${x.subtasks.length} parts`
        : '',
      x.taskId ? 'In Tasks' : '',
      wait.length ? `after ${wait.map((w) => w.title).join(', ')}` : '',
    ].filter(Boolean);
    return (
      <View
        key={x.id}
        style={[styles.step, { borderColor: c.border, borderLeftColor: g.color }]}
        testID="goal-step"
      >
        <Pressable
          disabled={locked}
          onPress={() => setStatus(x, done ? 'todo' : 'done')}
          hitSlop={8}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: done, disabled: locked }}
          aria-checked={done}
          accessibilityLabel={`${x.title} is done`}
        >
          <Ionicons
            name={locked ? 'lock-closed-outline' : done ? 'checkbox' : 'square-outline'}
            size={24}
            color={done ? GOOD : c.textSubtle}
          />
        </Pressable>
        <Pressable onPress={() => setOpen(x.id)} accessibilityRole="button" style={{ flex: 1 }}>
          <Text
            variant="label"
            tone={done ? 'muted' : 'default'}
            style={done ? { textDecorationLine: 'line-through' } : undefined}
          >
            {x.title}
          </Text>
          {facts.length ? (
            <Text variant="meta" tone={late(x) ? 'danger' : 'muted'}>
              {facts.join(' · ')}
            </Text>
          ) : null}
        </Pressable>
        {view === 'board' && x.status !== 'done' ? (
          <Small
            icon="arrow-forward"
            label={`Move ${x.title} on`}
            disabled={x.status === 'doing' && locked}
            onPress={() => setStatus(x, x.status === 'todo' ? 'doing' : 'done')}
          />
        ) : null}
        {view === 'board' && x.status !== 'todo' ? (
          <Small
            icon="arrow-back"
            label={`Move ${x.title} back`}
            onPress={() => setStatus(x, x.status === 'done' ? 'doing' : 'todo')}
          />
        ) : null}
      </View>
    );
  };
  const dated = [...g.steps].sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9'));
  const spans = dated.filter((x) => x.due);
  const lo = [g.startDate, ...spans.map((x) => x.start ?? x.due!)].sort()[0]!;
  const hi = [g.targetDate ?? g.startDate, ...spans.map((x) => x.due!), s.today].sort().at(-1)!;
  const range = Math.max(1, dayDiff(lo, hi));
  const at = (d: string) => (dayDiff(lo, d) / range) * 100;
  return (
    <Card
      title="Action plan"
      hint="Finishing a step moves the goal by its share. You decide when the goal itself is reached."
    >
      <Tabs value={view} onChange={setView} tabs={PLAN_VIEWS} />
      <AddRow
        label="New step"
        placeholder="Add a step"
        max={160}
        disabled={g.steps.length >= 100}
        onAdd={(t) => void actions.updateGoal(g.goalId, { steps: [...g.steps, newStep(t)] })}
      />
      {!g.steps.length ? (
        <Empty
          icon="🪜"
          title="No steps yet"
          text="Break the goal into things you can do this week."
        />
      ) : view === 'board' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Line style={{ alignItems: 'flex-start' }}>
            {STEP_STATUSES.map((st) => {
              const mine = g.steps.filter((x) => x.status === st);
              return (
                <View key={st} style={[styles.column, { backgroundColor: c.surfaceSunken }]}>
                  <Text variant="label">
                    {STEP_NAMES[st]} {mine.length}
                  </Text>
                  {mine.map(row)}
                </View>
              );
            })}
          </Line>
        </ScrollView>
      ) : view === 'calendar' ? (
        [...new Set(dated.map((x) => x.due))].map((d) => (
          <View key={d ?? 'none'} style={{ gap: space.sm }}>
            <Text variant="meta" tone={d && d < s.today ? 'danger' : 'muted'}>
              {d ? `${shortDay(d)} · ${whenText(d, s.today)}` : 'No date'}
            </Text>
            {dated.filter((x) => x.due === d).map(row)}
          </View>
        ))
      ) : view === 'timeline' ? (
        spans.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={{ width: 620, gap: space.sm }}>
              <Line style={{ justifyContent: 'space-between' }}>
                <Text variant="meta" tone="subtle">
                  {shortDay(lo)}
                </Text>
                <Text variant="meta" tone="subtle">
                  {shortDay(hi)}
                </Text>
              </Line>
              <View
                pointerEvents="none"
                accessibilityLabel="Today"
                style={{
                  position: 'absolute',
                  top: 20,
                  bottom: 0,
                  width: 2,
                  left: `${at(s.today)}%`,
                  backgroundColor: c.danger,
                }}
              />
              {spans.map((x) => {
                const a = at(x.start ?? x.due!);
                const tint = x.status === 'done' ? GOOD : late(x) ? '#ef4444' : g.color;
                return (
                  <Pressable
                    key={x.id}
                    onPress={() => setOpen(x.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${x.title}: ${x.start ? `${shortDay(x.start)} to ` : ''}${shortDay(x.due!)}`}
                    style={{ height: 36 }}
                  >
                    <View
                      style={{
                        position: 'absolute',
                        left: `${Math.min(a, 80)}%`,
                        width: `${Math.max(3, at(x.due!) - a)}%`,
                        height: 36,
                        borderRadius: 10,
                        backgroundColor: alpha(tint, 0.35),
                      }}
                    />
                    <Text
                      variant="label"
                      numberOfLines={1}
                      style={{ marginLeft: `${Math.min(a, 70) + 1}%`, lineHeight: 36 }}
                    >
                      {x.title}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        ) : (
          <Text variant="label" tone="muted">
            Give steps a date to see them on the timeline.
          </Text>
        )
      ) : (
        g.steps.map(row)
      )}
      {current ? <StepSheet j={j} g={g} x={current} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}
function StepSheet({
  j,
  g,
  x,
  onClose,
}: {
  j: Journey;
  g: JourneyGoal;
  x: GoalStep;
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const c = useTheme().theme.colors;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const files = useJourneyData<JourneyFile[]>(
    j,
    x.fileIds.length ? `/goals/${g.goalId}/files` : null,
  );
  const put = (p: Partial<GoalStep>) =>
    void j.actions.updateGoal(g.goalId, {
      steps: g.steps.map((y) => (y.id === x.id ? { ...y, ...p } : y)),
    });
  const send = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const t = await engine.createTaskNow({
        title: x.title,
        description: x.notes,
        priority: x.priority,
        dueAt: x.due ? new Date(`${x.due}T17:00:00`).toISOString() : null,
      });
      await j.actions.tick(g.goalId, { stepId: x.id, taskId: t.taskId });
    } catch (e) {
      setProblem((e as Error).message);
    }
    setBusy(false);
  };
  const { weekStart } = j.s.prefs;
  return (
    <Sheet title={x.title} onClose={onClose} testID="step-sheet">
      <DraftInput
        label="Step"
        maxLength={160}
        value={x.title}
        onSave={(t) => t.trim() && put({ title: t.trim() })}
      />
      <Field label="Status">
        <Choose
          label="Status"
          value={x.status}
          onChange={(status) => void j.actions.tick(g.goalId, { stepId: x.id, status })}
          options={STEP_STATUSES.map((id) => ({ id, name: STEP_NAMES[id] }))}
        />
      </Field>
      <Field label="Priority">
        <Choose
          label="Priority"
          value={x.priority}
          onChange={(priority) => put({ priority })}
          options={priorities}
        />
      </Field>
      <MaybeDate
        label="Starts"
        value={x.start}
        weekStart={weekStart}
        onChange={(start) => put({ start })}
      />
      <MaybeDate label="Due" value={x.due} weekStart={weekStart} onChange={(due) => put({ due })} />
      <Field label="Smaller parts">
        {x.subtasks.map((t) => (
          <Line key={t.id}>
            <Pressable
              onPress={() =>
                void j.actions.tick(g.goalId, { stepId: x.id, subtaskId: t.id, done: !t.done })
              }
              accessibilityRole="checkbox"
              accessibilityState={{ checked: t.done }}
              aria-checked={t.done}
              accessibilityLabel={t.text}
              style={{ flex: 1 }}
            >
              <Line>
                <Ionicons
                  name={t.done ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={t.done ? GOOD : c.textSubtle}
                />
                <Text variant="label" style={{ flex: 1 }} tone={t.done ? 'muted' : 'default'}>
                  {t.text}
                </Text>
              </Line>
            </Pressable>
            <Small
              icon="close"
              label={`Remove ${t.text}`}
              onPress={() => put({ subtasks: x.subtasks.filter((y) => y.id !== t.id) })}
            />
          </Line>
        ))}
        <AddRow
          label="New part"
          placeholder="Add a part"
          max={160}
          disabled={x.subtasks.length >= 30}
          onAdd={(text) => put({ subtasks: [...x.subtasks, { id: rowId(), text, done: false }] })}
        />
      </Field>
      {g.steps.length > 1 ? (
        <Field label="Can only start after">
          <Choose
            label="Can only start after"
            value={x.dependsOn}
            onChange={(id) => {
              const dependsOn = flip(x.dependsOn, id).slice(0, 10);
              const bad = goalProblem({
                ...g,
                steps: g.steps.map((y) => (y.id === x.id ? { ...y, dependsOn } : y)),
              });
              setProblem(bad);
              if (!bad) put({ dependsOn });
            }}
            options={g.steps.filter((y) => y.id !== x.id).map((y) => ({ id: y.id, name: y.title }))}
          />
        </Field>
      ) : null}
      <DraftInput
        label="Notes"
        placeholder="Notes"
        multiline
        maxLength={1000}
        value={x.notes}
        onSave={(notes) => put({ notes })}
      />
      <FileList
        files={(files.data ?? []).filter((f) => x.fileIds.includes(f.fileId))}
        onRemove={(id) => put({ fileIds: x.fileIds.filter((y) => y !== id) })}
      />
      <Problem text={problem} />
      <Line wrap>
        {x.fileIds.length < 10 ? (
          <AddFile
            kind="file"
            title="Attach"
            onDone={(f) => put({ fileIds: [...x.fileIds, f.fileId] })}
          />
        ) : null}
        {x.taskId ? (
          <Text variant="meta" tone="muted">
            This is in Tasks too
          </Text>
        ) : (
          <Small
            title="Send to Tasks"
            icon="checkbox-outline"
            busy={busy}
            disabled={!j.online}
            onPress={() => void send()}
          />
        )}
        <Small
          title="Remove"
          icon="trash-outline"
          tone="danger"
          onPress={() => {
            void j.actions.updateGoal(g.goalId, {
              steps: g.steps
                .filter((y) => y.id !== x.id)
                .map((y) => ({ ...y, dependsOn: y.dependsOn.filter((d) => d !== x.id) })),
            });
            onClose();
          }}
        />
      </Line>
    </Sheet>
  );
}
function Notes({ j, g }: { j: Journey; g: JourneyGoal }) {
  const files = useJourneyData<JourneyFile[]>(j, `/goals/${g.goalId}/files`);
  const mine = (files.data ?? []).filter((f) => g.fileIds.includes(f.fileId));
  const put = (fileIds: string[]) => void j.actions.updateGoal(g.goalId, { fileIds });
  return (
    <>
      <Card title="Notes" hint="Only you see these">
        <DraftInput
          label="Notes"
          placeholder="Write anything about this goal"
          multiline
          maxLength={10_000}
          value={g.notes}
          onSave={(notes) => void j.actions.updateGoal(g.goalId, { notes })}
          style={{ minHeight: 130 }}
        />
      </Card>
      <Card title="Files" hint="Pictures, PDF, Word, Excel or PowerPoint, up to 10 MB each.">
        <FileList files={mine} onRemove={(id) => put(g.fileIds.filter((x) => x !== id))} />
        {g.fileIds.length < 10 ? (
          <Line wrap>
            <AddFile title="Photo" onDone={(f) => put([...g.fileIds, f.fileId])} />
            <AddFile kind="file" title="File" onDone={(f) => put([...g.fileIds, f.fileId])} />
          </Line>
        ) : null}
      </Card>
    </>
  );
}
const LOG_ICONS: Record<GoalLogEntry['kind'], string> = {
  created: '🌱',
  progress: '📈',
  milestone: '🚩',
  step: '✅',
  status: '🎯',
  dates: '📅',
  note: '💬',
};
function History({ j, g }: { j: Journey; g: JourneyGoal }) {
  const { data, error, reload } = useJourneyData<GoalLogEntry[]>(j, `/goals/${g.goalId}/log`);
  const [older, setOlder] = useState<GoalLogEntry[]>([]);
  const all = [...(data ?? []), ...older.filter((o) => !data?.some((d) => d.id === o.id))];
  return (
    <Card title="History" hint="What changed and when, with your own comments.">
      <AddRow
        label="Comment"
        placeholder="Write a comment"
        max={1000}
        onAdd={(t) => void j.actions.note(g.goalId, t)}
      />
      {!data ? (
        <Waiting error={error} retry={() => void reload()} />
      ) : (
        all.map((e) => (
          <Line key={e.id} style={{ alignItems: 'flex-start' }}>
            <Text>{LOG_ICONS[e.kind]}</Text>
            <Text variant="label" style={{ flex: 1 }}>
              {e.text}
            </Text>
            <Text variant="meta" tone="subtle">
              {new Date(e.at).toLocaleDateString([], { day: 'numeric', month: 'short' })}
            </Text>
          </Line>
        ))
      )}
      {all.length >= 50 && all.length % 50 === 0 ? (
        <Small
          title="Show older"
          onPress={() =>
            void j
              .request<GoalLogEntry[]>(
                'GET',
                `/goals/${g.goalId}/log?before=${encodeURIComponent(all.at(-1)!.at)}`,
              )
              .then((l) => setOlder([...older, ...l]))
              .catch(() => undefined)
          }
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flag: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  road: { flex: 1, width: 2, minHeight: 14 },
  sunken: { borderRadius: 16, padding: space.md, gap: space.md },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderLeftWidth: 3,
    borderRadius: radius.md,
    padding: space.md,
  },
  column: { width: 260, borderRadius: radius.md, padding: space.sm, gap: space.sm },
});

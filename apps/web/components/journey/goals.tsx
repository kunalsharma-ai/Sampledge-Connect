'use client';
import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCheck,
  CheckSquare,
  Flag,
  Lock,
  Paperclip,
  Pause,
  Pencil,
  Play,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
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
  type Task,
} from '@sampledge/contracts';
import { Button, Input, Switch, cn, useToast } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useJourneyData, type Journey } from '@/lib/journey';
import {
  Bar,
  Card,
  Chips,
  ColorPick,
  Confirm,
  Empty,
  Field,
  FileList,
  Group,
  IconPick,
  JButton,
  JDialog,
  Num,
  Page,
  Picture,
  PicturePick,
  Ring,
  Select,
  Tabs,
  Tile,
  UploadButton,
  Waiting,
  fieldClass,
  flip,
  plural,
  rowId,
  shortDay,
  whenText,
} from './ui';

const STEP_NAMES: Record<StepStatus, string> = { todo: 'To do', doing: 'Doing', done: 'Done' };
const STATUS_NAMES = { active: 'Active', paused: 'Paused', done: 'Reached', archived: 'Archived' };
const priorities = JOURNEY_PRIORITIES.map((id) => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
}));

export function GoalsPage({
  j,
  start,
  onStarted,
  onShare,
}: {
  j: Journey;
  start: { make?: boolean; id?: string } | null;
  onStarted: () => void;
  onShare?: (g: JourneyGoal) => void;
}) {
  const { s, view } = j;
  const [open, setOpen] = React.useState<string | null>(null);
  const [edit, setEdit] = React.useState<{ from: Partial<GoalFields>; id?: string } | null>(null);
  const [status, setStatus] = React.useState<'active' | 'done' | 'paused' | 'archived'>('active');
  const [term, setTerm] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [cats, setCats] = React.useState(false);
  React.useEffect(() => {
    if (!start) return;
    if (start.make) setEdit({ from: {} });
    if (start.id) setOpen(start.id);
    onStarted();
  }, [start, onStarted]);
  const current = open ? s.goals.find((g) => g.goalId === open) : null;
  const shown = s.goals
    .filter(
      (g) =>
        g.status === status &&
        (!term || g.term === term) &&
        (!category || g.categoryId === category),
    )
    .sort((a, b) => (a.targetDate ?? '9').localeCompare(b.targetDate ?? '9'));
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
  return (
    <Page
      title="Goal Studio"
      text="From today’s plan to a five-year dream, with the steps to get there."
      action={
        <span className="flex gap-2">
          <Button variant="secondary" onClick={() => setCats(true)}>
            Categories
          </Button>
          <JButton onClick={() => setEdit({ from: {} })} data-testid="new-goal">
            <Plus /> New goal
          </JButton>
        </span>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          label="Which goals"
          value={status}
          onChange={setStatus}
          tabs={(['active', 'done', 'paused', 'archived'] as const).map((id) => ({
            id,
            name: `${STATUS_NAMES[id]} ${s.goals.filter((g) => g.status === id).length || ''}`.trim(),
          }))}
        />
        <span className="ms-auto flex flex-wrap gap-2">
          <Select
            label="Time frame"
            className="!w-auto"
            value={term}
            onChange={setTerm}
            options={[
              { id: '', name: 'Any time frame' },
              ...GOAL_TERMS.map((t) => ({ id: t.id as string, name: t.name })),
            ]}
          />
          <Select
            label="Category"
            className="!w-auto"
            value={category}
            onChange={setCategory}
            options={[
              { id: '', name: 'All categories' },
              ...s.prefs.categories.map((c) => ({ id: c.id, name: c.name })),
            ]}
          />
        </span>
      </div>
      {shown.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {shown.map((g) => {
            const done = g.milestones.filter((m) => m.done).length;
            const next = view.upcoming.find((u) => u.goalId === g.goalId);
            const late = view.overdue.filter((u) => u.goalId === g.goalId).length;
            return (
              <li key={g.goalId}>
                <button
                  type="button"
                  onClick={() => setOpen(g.goalId)}
                  data-testid="goal-card"
                  className="jy-card h-full w-full overflow-hidden text-start"
                  style={{ '--jy-tone': g.color } as React.CSSProperties}
                >
                  {g.imageId ? (
                    <Picture fileId={g.imageId} alt="" className="h-28 w-full object-cover" />
                  ) : (
                    <span
                      className="block h-1.5"
                      style={{
                        background:
                          g.status === 'done'
                            ? 'linear-gradient(90deg, #d4a017, #10b981)'
                            : g.color,
                      }}
                    />
                  )}
                  <span className="flex items-center gap-3 p-4">
                    <Tile icon={g.icon} color={g.color} size={44} />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-label text-text">{g.title}</span>
                      <span className="block text-meta text-text-muted">
                        {goalTerm(g.term).name}
                        {g.targetDate ? ` · ${whenText(g.targetDate, s.today)}` : ''}
                      </span>
                    </span>
                    <Ring
                      value={g.progress}
                      size={54}
                      width={6}
                      color={g.status === 'done' ? '#d4a017' : g.color}
                      to={g.status === 'done' ? '#10b981' : undefined}
                      label={g.title}
                    >
                      <span className="text-meta font-semibold tabular-nums text-text">
                        {g.progress}%
                      </span>
                    </Ring>
                  </span>
                  <span className="block border-t border-border px-4 py-2 text-meta text-text-muted">
                    {late ? (
                      <span className="text-danger">{plural(late, 'date')} passed</span>
                    ) : next ? (
                      `Next: ${next.title}, ${whenText(next.date, s.today).toLowerCase()}`
                    ) : g.milestones.length ? (
                      `${done} of ${plural(g.milestones.length, 'milestone')}`
                    ) : (
                      'Add milestones to see the way'
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <Card>
          <Empty
            icon="🎯"
            title={status === 'active' ? 'What do you want to reach?' : 'Nothing here yet'}
            text={
              status === 'active'
                ? 'A goal can be for today or for the next five years. Start with one that matters to you.'
                : 'Goals with this status appear here.'
            }
            action={
              status === 'active' ? (
                <JButton onClick={() => setEdit({ from: {} })}>
                  <Plus /> New goal
                </JButton>
              ) : null
            }
          />
        </Card>
      )}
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
  const [list, setList] = React.useState(j.s.prefs.categories);
  const put = (i: number, p: Partial<(typeof list)[number]>) =>
    setList(list.map((c, k) => (k === i ? { ...c, ...p } : c)));
  const move = (i: number, by: number) => {
    const l = [...list];
    [l[i], l[i + by]] = [l[i + by]!, l[i]!];
    setList(l);
  };
  const used = (id: string) =>
    j.s.habits.some((h) => h.categoryId === id) || j.s.goals.some((g) => g.categoryId === id);
  return (
    <JDialog title="Categories" description="Used by your habits and goals." onClose={onClose}>
      <ul className="flex flex-col gap-2">
        {list.map((c, i) => (
          <li key={c.id} className="flex items-center gap-2">
            <input
              aria-label={`Icon of ${c.name}`}
              value={c.icon}
              maxLength={8}
              onChange={(e) => put(i, { icon: e.target.value })}
              className={cn(fieldClass, '!w-12 px-1 text-center')}
            />
            <input
              type="color"
              aria-label={`Colour of ${c.name}`}
              value={c.color}
              onChange={(e) => put(i, { color: e.target.value })}
              className="h-9 w-10 rounded border border-border bg-transparent"
            />
            <Input
              aria-label="Name"
              value={c.name}
              maxLength={40}
              onChange={(e) => put(i, { name: e.target.value })}
            />
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Move ${c.name} up`}
              disabled={!i}
              onClick={() => move(i, -1)}
            >
              <ArrowUp />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Move ${c.name} down`}
              disabled={i === list.length - 1}
              onClick={() => move(i, 1)}
            >
              <ArrowDown />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`Delete ${c.name}`}
              title={used(c.id) ? 'Something still uses it' : undefined}
              disabled={list.length < 2 || used(c.id)}
              onClick={() => setList(list.filter((x) => x !== c))}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-meta text-text-muted">
        A category in use can be renamed, not deleted.
      </p>
      <div className="mt-4 flex justify-between gap-2">
        <Button
          variant="secondary"
          disabled={list.length >= 40}
          onClick={() =>
            setList([...list, { id: rowId(), name: '', icon: '⭐', color: '#8b5cf6' }])
          }
        >
          <Plus /> Add
        </Button>
        <JButton
          disabled={list.some((c) => !c.name.trim() || !c.icon.trim())}
          onClick={() => {
            void j.actions.prefs({ categories: list });
            onClose();
          }}
        >
          Save
        </JButton>
      </div>
    </JDialog>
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
  const [f, setF] = React.useState<GoalFields>(() => {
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
  const [problem, setProblem] = React.useState<string | null>(null);
  const [more, setMore] = React.useState(!!id);
  const set = (p: Partial<GoalFields>) => {
    setF((x) => ({ ...x, ...p }));
    setProblem(null);
  };
  const smart = f.smart;
  const setSmart = (p: Partial<SmartPlan>) => set({ smart: { ...(smart ?? emptySmart), ...p } });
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
    if (
      !id &&
      s.goals.filter((g) => g.status === 'active' || g.status === 'paused').length >= s.limits.goals
    )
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
    <JDialog title={id ? 'Edit goal' : 'New goal'} onClose={onClose} wide testId="goal-form">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex items-end gap-3">
          <IconPick value={f.icon} color={f.color} onChange={(icon) => set({ icon })} />
          <Field label="What do you want to reach?" className="flex-1">
            <Input
              autoFocus
              maxLength={120}
              value={f.title}
              placeholder="Run a half marathon"
              onChange={(e) => set({ title: e.target.value })}
            />
          </Field>
        </div>
        <Group label="Time frame">
          <Chips
            label="Time frame"
            value={f.term}
            onChange={(term) =>
              set({
                term,
                ...(goalTerm(term).days
                  ? { targetDate: addDays(f.startDate, goalTerm(term).days) }
                  : {}),
              })
            }
            options={GOAL_TERMS}
          />
        </Group>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Starts">
            <input
              type="date"
              value={f.startDate}
              onChange={(e) => e.target.value && set({ startDate: e.target.value })}
              className={fieldClass}
            />
          </Field>
          <Field label="Target date">
            <input
              type="date"
              min={f.startDate}
              value={f.targetDate ?? ''}
              onChange={(e) => set({ targetDate: e.target.value || null })}
              className={fieldClass}
            />
          </Field>
          <Field label="Priority">
            <Select
              value={f.priority}
              onChange={(priority) => set({ priority })}
              options={priorities}
            />
          </Field>
        </div>
        <Group label="Category">
          <Chips
            label="Category"
            value={f.categoryId}
            onChange={(categoryId) => {
              const c = s.prefs.categories.find((x) => x.id === categoryId)!;
              set({ categoryId, color: c.color, ...(f.icon === '🎯' ? { icon: c.icon } : {}) });
            }}
            options={s.prefs.categories.map((c) => ({ id: c.id, name: `${c.icon} ${c.name}` }))}
          />
        </Group>
        <Field
          label="How to measure progress"
          hint={GOAL_MEASURES.find((m) => m.id === f.measure)!.hint}
        >
          <Select
            value={f.measure}
            onChange={(measure) => set({ measure })}
            options={GOAL_MEASURES}
          />
        </Field>
        {f.measure === 'number' || f.targetValue !== null ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="From">
              <Num
                value={f.startValue}
                min={-1e9}
                onChange={(v) =>
                  set({ startValue: v ?? 0, ...(id ? {} : { currentValue: v ?? 0 }) })
                }
              />
            </Field>
            <Field label="To">
              <Num
                value={f.targetValue}
                min={-1e9}
                onChange={(targetValue) => set({ targetValue })}
              />
            </Field>
            <Field label="Now">
              <Num
                value={f.currentValue}
                min={-1e9}
                onChange={(v) => set({ currentValue: v ?? 0 })}
              />
            </Field>
            <Field label="Unit">
              <Input
                value={f.unit}
                maxLength={20}
                placeholder="km"
                onChange={(e) => set({ unit: e.target.value })}
              />
            </Field>
          </div>
        ) : null}
        {f.measure === 'habits' ? (
          <Field label="Habit days that make 100%">
            <Num
              value={f.habitDays}
              min={1}
              step={1}
              onChange={(v) => set({ habitDays: Math.max(1, Math.round(v ?? 1)) })}
            />
          </Field>
        ) : null}
        <Milestones
          list={f.milestones}
          onChange={(milestones) => set({ milestones })}
          max={f.targetDate}
        />

        <section className="rounded-xl border border-border p-3">
          <div className="flex items-center gap-3">
            <Sparkles className="size-5 text-text-muted" />
            <span className="flex-1">
              <span className="block text-label text-text">SMART goal guide</span>
              <span className="block text-meta text-text-muted">
                Optional questions that make a goal clearer.
              </span>
            </span>
            <Switch
              label="SMART goal guide"
              checked={!!smart}
              onChange={(on) => set({ smart: on ? emptySmart : null })}
            />
          </div>
          {smart ? (
            <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_200px]">
              <div className="flex flex-col gap-3">
                {SMART_PARTS.map((p) => (
                  <Field key={p.id} label={`${p.name}: ${p.ask}`}>
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={smart[p.id]}
                      onChange={(e) => setSmart({ [p.id]: e.target.value })}
                      className={fieldClass}
                    />
                  </Field>
                ))}
                <Field label="Success criteria" hint="One on each line">
                  <textarea
                    rows={3}
                    value={smart.criteria.join('\n')}
                    onChange={(e) =>
                      setSmart({
                        criteria: e.target.value
                          .split('\n')
                          .slice(0, 10)
                          .map((x) => x.slice(0, 200)),
                      })
                    }
                    className={fieldClass}
                  />
                </Field>
              </div>
              <ul
                className="flex flex-col gap-1.5 self-start rounded-xl bg-surface-sunken p-3"
                aria-label="What is filled in"
              >
                <li className="mb-1 text-label text-text">
                  {checks.filter((c) => c.ok).length} of {checks.length} filled in
                </li>
                {checks.map((c) => (
                  <li
                    key={c.name}
                    className={cn(
                      'flex items-center gap-2 text-meta',
                      c.ok ? 'text-text' : 'text-text-subtle',
                    )}
                  >
                    <span
                      aria-hidden
                      className="grid size-5 place-items-center rounded-full text-white"
                      style={{
                        background: c.ok ? 'var(--jy-good)' : 'var(--sc-color-border-strong)',
                      }}
                    >
                      {c.ok ? '✓' : ''}
                    </span>
                    {c.name}
                    <span className="sr-only">{c.ok ? 'filled in' : 'still empty'}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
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
            <Field label="Description">
              <textarea
                rows={3}
                maxLength={2000}
                value={f.description}
                onChange={(e) => set({ description: e.target.value })}
                className={fieldClass}
              />
            </Field>
            <Group label="Cover picture">
              <PicturePick value={f.imageId} onChange={(imageId) => set({ imageId })} />
            </Group>
            <Group label="Colour">
              <ColorPick value={f.color} onChange={(color) => set({ color })} />
            </Group>
            <Group
              label="Remind me"
              hint="Before the target date, and before each milestone and step with a date."
            >
              <Chips
                label="Remind me"
                value={f.remindDays}
                onChange={(d) =>
                  (f.remindDays.includes(d) || f.remindDays.length < 5) &&
                  set({ remindDays: flip(f.remindDays, d) })
                }
                options={REMIND}
              />
            </Group>
            <Field label="Inside a bigger goal">
              <Select
                value={f.parentId ?? ''}
                onChange={(g) => set({ parentId: g || null })}
                options={[
                  { id: '', name: 'No' },
                  ...parents.map((g) => ({ id: g.goalId, name: g.title })),
                ]}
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
          <JButton type="submit">{id ? 'Save' : 'Create goal'}</JButton>
        </div>
      </form>
    </JDialog>
  );
}
const newMilestone = (): JourneyMilestone => ({
  id: rowId(),
  title: '',
  date: null,
  notes: '',
  fileIds: [],
  weight: 1,
  done: false,
  doneAt: null,
});
function Milestones({
  list,
  onChange,
  max,
}: {
  list: JourneyMilestone[];
  onChange: (l: JourneyMilestone[]) => void;
  max: string | null;
}) {
  const put = (m: JourneyMilestone, p: Partial<JourneyMilestone>) =>
    onChange(list.map((x) => (x === m ? { ...x, ...p } : x)));
  return (
    <Group label="Milestones" hint="The points on the way that show you are getting there.">
      <div className="flex flex-col gap-2">
        {list.map((m, i) => (
          <div key={m.id} className="flex flex-wrap gap-2 sm:flex-nowrap">
            <Input
              aria-label={`Milestone ${i + 1}`}
              value={m.title}
              maxLength={120}
              placeholder={`Milestone ${i + 1}`}
              onChange={(e) => put(m, { title: e.target.value })}
            />
            <input
              type="date"
              aria-label={`Date of milestone ${i + 1}`}
              max={max ?? undefined}
              value={m.date ?? ''}
              onChange={(e) => put(m, { date: e.target.value || null })}
              className={cn(fieldClass, '!w-auto')}
            />
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Remove milestone"
              onClick={() => onChange(list.filter((x) => x !== m))}
            >
              <X />
            </Button>
          </div>
        ))}
        {list.length < 50 ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="self-start"
            onClick={() => onChange([...list, newMilestone()])}
          >
            <Plus /> Add a milestone
          </Button>
        ) : null}
      </div>
    </Group>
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
  const [tab, setTab] = React.useState<'way' | 'plan' | 'notes' | 'history'>('way');
  const [remove, setRemove] = React.useState(false);
  const subs = s.goals.filter((x) => x.parentId === g.goalId);
  const habits = s.habits.filter((h) => h.goalId === g.goalId);
  const parent = s.goals.find((x) => x.goalId === g.parentId);
  const left = g.targetDate ? dayDiff(s.today, g.targetDate) : null;
  return (
    <div className="flex flex-col gap-4" data-testid="goal-view">
      <button
        type="button"
        onClick={onBack}
        className="self-start text-label text-text-muted hover:text-text"
      >
        ‹ Goal Studio
      </button>
      <section className="jy-card overflow-hidden">
        {g.imageId ? (
          <Picture fileId={g.imageId} alt="" className="h-40 w-full object-cover" />
        ) : null}
        <div className="flex flex-wrap items-center gap-4 p-5">
          <Tile icon={g.icon} color={g.color} size={64} />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-h2 text-text">{g.title}</h1>
            <p className="text-label font-normal text-text-muted">
              {goalTerm(g.term).name} · {STATUS_NAMES[g.status]}
              {left !== null && g.status === 'active'
                ? left < 0
                  ? ` · ${plural(-left, 'day')} over`
                  : ` · ${plural(left, 'day')} left`
                : ''}
              {parent ? ` · part of “${parent.title}”` : ''}
            </p>
            {g.description ? (
              <p className="mt-1 whitespace-pre-wrap text-label font-normal text-text">
                {g.description}
              </p>
            ) : null}
          </div>
          <Ring
            value={g.progress}
            size={92}
            width={9}
            color={g.status === 'done' ? '#d4a017' : g.color}
            to={g.status === 'done' ? '#10b981' : undefined}
            label="Progress"
          >
            <span className="text-h3 font-bold tabular-nums text-text">{g.progress}%</span>
          </Ring>
        </div>
        <div className="flex flex-wrap gap-2 border-t border-border px-5 py-3">
          {g.status === 'done' ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void actions.updateGoal(g.goalId, { status: 'active' })}
            >
              Not reached yet
            </Button>
          ) : (
            <JButton
              size="sm"
              onClick={() => void actions.updateGoal(g.goalId, { status: 'done' })}
            >
              <CheckCheck /> I reached it
            </JButton>
          )}
          {g.status === 'active' || g.status === 'paused' ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void actions.updateGoal(g.goalId, {
                  status: g.status === 'paused' ? 'active' : 'paused',
                })
              }
            >
              {g.status === 'paused' ? <Play /> : <Pause />}{' '}
              {g.status === 'paused' ? 'Continue' : 'Pause'}
            </Button>
          ) : null}
          <Button size="sm" variant="secondary" onClick={onEdit}>
            <Pencil /> Edit
          </Button>
          <Button size="sm" variant="secondary" onClick={onSub}>
            <Plus /> Smaller goal
          </Button>
          {onShare ? (
            <Button size="sm" variant="secondary" onClick={onShare}>
              <Share2 /> Share
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void actions.updateGoal(g.goalId, {
                status: g.status === 'archived' ? 'active' : 'archived',
              })
            }
          >
            {g.status === 'archived' ? 'Restore' : 'Archive'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="ms-auto text-danger"
            onClick={() => setRemove(true)}
          >
            <Trash2 /> Delete
          </Button>
        </div>
      </section>
      {g.measure === 'number' || g.targetValue !== null ? (
        <Card title="The number" hint={`From ${g.startValue} to ${g.targetValue} ${g.unit}`}>
          <NumberNow
            key={g.currentValue}
            value={g.currentValue}
            unit={g.unit}
            onSave={(currentValue) => void actions.updateGoal(g.goalId, { currentValue })}
          />
        </Card>
      ) : null}
      {g.measure === 'manual' ? (
        <Card title="Where are you now?">
          <Slider
            value={g.manual}
            onSave={(manual) => void actions.updateGoal(g.goalId, { manual })}
          />
        </Card>
      ) : null}
      <Tabs
        label="Parts of the goal"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'way', name: 'Milestones' },
          {
            id: 'plan',
            name: `Action plan${g.steps.length ? ` ${g.steps.filter((x) => x.status === 'done').length}/${g.steps.length}` : ''}`,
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
              <ul className="flex flex-col gap-3">
                {subs.map((x) => (
                  <li key={x.goalId}>
                    <button
                      type="button"
                      onClick={() => onOpen(x.goalId)}
                      className="flex w-full items-center gap-3 text-start"
                    >
                      <Tile icon={x.icon} color={x.color} size={32} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-label font-normal text-text">
                          {x.title}
                        </span>
                        <Bar value={x.progress} color={x.color} label={x.title} className="mt-1" />
                      </span>
                      <span className="text-meta tabular-nums text-text-muted">{x.progress}%</span>
                    </button>
                  </li>
                ))}
                {habits.map((h) => (
                  <li key={h.habitId} className="flex items-center gap-3">
                    <Tile icon={h.icon} color={h.color} size={32} />
                    <span className="min-w-0 flex-1 truncate text-label font-normal text-text">
                      {h.name}
                    </span>
                    <span className="text-meta text-text-muted">
                      {plural(h.streak.total, 'day')} done
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {g.smart ? (
            <Card title="Why and how">
              <dl className="grid gap-3 sm:grid-cols-2">
                {SMART_PARTS.filter((p) => g.smart![p.id]).map((p) => (
                  <div key={p.id}>
                    <dt className="text-meta text-text-muted">{p.name}</dt>
                    <dd className="whitespace-pre-wrap text-label font-normal text-text">
                      {g.smart![p.id]}
                    </dd>
                  </div>
                ))}
                {g.smart.criteria.length ? (
                  <div>
                    <dt className="text-meta text-text-muted">Success looks like</dt>
                    {g.smart.criteria.map((c, i) => (
                      <dd key={i} className="text-label font-normal text-text">
                        • {c}
                      </dd>
                    ))}
                  </div>
                ) : null}
              </dl>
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
      {remove ? (
        <Confirm
          title={`Delete “${g.title}”?`}
          text="Its milestones, steps, notes and files go too and can’t be brought back. Smaller goals inside it stay as goals of their own."
          yes="Delete goal"
          onYes={() => {
            void actions.removeGoal(g.goalId);
            onBack();
          }}
          onClose={() => setRemove(false)}
        />
      ) : null}
    </div>
  );
}
function NumberNow({
  value,
  unit,
  onSave,
}: {
  value: number;
  unit: string;
  onSave: (n: number) => void;
}) {
  const [v, setV] = React.useState<number | null>(value);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (v !== null) onSave(v);
      }}
    >
      <span className="w-36">
        <Num label="Now" min={-1e9} value={v} onChange={setV} />
      </span>
      <span className="text-label font-normal text-text-muted">{unit}</span>
      <JButton size="sm" type="submit" disabled={v === null || v === value}>
        Update
      </JButton>
    </form>
  );
}
function Slider({ value, onSave }: { value: number; onSave: (n: number) => void }) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => setV(value), [value]);
  const save = () => v !== value && onSave(v);
  return (
    <label className="flex items-center gap-3 text-label text-text">
      <input
        type="range"
        min={0}
        max={100}
        value={v}
        aria-label="Progress"
        onChange={(e) => setV(Number(e.target.value))}
        onPointerUp={save}
        onKeyUp={save}
        onBlur={save}
        className="w-full accent-[var(--jy-p)]"
      />
      <span className="w-12 text-end tabular-nums">{v}%</span>
    </label>
  );
}

function MilestoneTracker({ j, g }: { j: Journey; g: JourneyGoal }) {
  const { s, actions } = j;
  const [open, setOpen] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const list = [...g.milestones].sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'));
  const now = list.findIndex((m) => !m.done);
  const put = (id: string, p: Partial<JourneyMilestone>) =>
    void actions.updateGoal(g.goalId, {
      milestones: g.milestones.map((m) => (m.id === id ? { ...m, ...p } : m)),
    });
  const files = useJourneyData<JourneyFile[]>(j, open ? `/goals/${g.goalId}/files` : null);
  return (
    <Card
      title="The way there"
      hint="Tick a milestone when you get there. Add details by opening it."
    >
      <ol className="relative ms-4 border-s-2 border-dashed border-border-strong">
        {list.map((m, i) => (
          <li
            key={m.id}
            className="jy-in relative pb-5 ps-7"
            style={{ animationDelay: `${i * 60}ms` }}
          >
            <button
              type="button"
              aria-pressed={m.done}
              aria-label={`${m.done ? 'Reopen' : 'Reach'} ${m.title}`}
              onClick={() => void actions.tick(g.goalId, { milestoneId: m.id, done: !m.done })}
              className={cn(
                'absolute -start-[17px] top-0 grid size-8 place-items-center rounded-full border-2 bg-surface',
                m.done && 'jy-pop',
              )}
              style={{
                borderColor: m.done
                  ? '#d4a017'
                  : i === now
                    ? g.color
                    : 'var(--sc-color-border-strong)',
                background: m.done ? 'linear-gradient(150deg, #facc15, #10b981)' : undefined,
              }}
            >
              <Flag
                className="size-4"
                color={m.done ? '#fff' : i === now ? g.color : 'var(--sc-color-text-subtle)'}
              />
            </button>
            <button
              type="button"
              aria-expanded={open === m.id}
              onClick={() => setOpen(open === m.id ? null : m.id)}
              className="flex w-full items-baseline gap-3 text-start"
            >
              <span className={cn('text-label', m.done ? 'text-text-muted' : 'text-text')}>
                {m.title}
              </span>
              <span
                className={cn(
                  'ms-auto shrink-0 text-meta',
                  !m.done && m.date && m.date < s.today ? 'text-danger' : 'text-text-muted',
                )}
              >
                {m.done && m.doneAt
                  ? `Reached ${shortDay(m.doneAt.slice(0, 10))}`
                  : m.date
                    ? whenText(m.date, s.today)
                    : 'No date'}
              </span>
            </button>
            {open === m.id ? (
              <div className="mt-2 flex flex-col gap-2 rounded-xl bg-surface-sunken p-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <Lazy
                    label="Name"
                    value={m.title}
                    max={120}
                    onSave={(title) => title && put(m.id, { title })}
                  />
                  <Field label="Date">
                    <input
                      type="date"
                      value={m.date ?? ''}
                      onChange={(e) => put(m.id, { date: e.target.value || null })}
                      className={fieldClass}
                    />
                  </Field>
                  <Field label="Weight" hint="Its share of the goal">
                    <Select
                      value={m.weight}
                      onChange={(weight) => put(m.id, { weight })}
                      options={Array.from({ length: 10 }, (_, k) => ({
                        id: k + 1,
                        name: String(k + 1),
                      }))}
                    />
                  </Field>
                </div>
                <Lazy
                  label="Notes"
                  area
                  value={m.notes}
                  max={1000}
                  onSave={(notes) => put(m.id, { notes })}
                />
                <FileList
                  files={(files.data ?? []).filter((f) => m.fileIds.includes(f.fileId))}
                  onRemove={(id) => put(m.id, { fileIds: m.fileIds.filter((x) => x !== id) })}
                />
                <div className="flex gap-2">
                  {m.fileIds.length < 10 ? (
                    <UploadButton onDone={(f) => put(m.id, { fileIds: [...m.fileIds, f.fileId] })}>
                      <Paperclip /> Attach
                    </UploadButton>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ms-auto text-danger"
                    onClick={() =>
                      void actions.updateGoal(g.goalId, {
                        milestones: g.milestones.filter((x) => x.id !== m.id),
                      })
                    }
                  >
                    <Trash2 /> Remove
                  </Button>
                </div>
              </div>
            ) : m.notes ? (
              <p className="line-clamp-2 text-meta text-text-muted">{m.notes}</p>
            ) : null}
          </li>
        ))}
        <li className="relative ps-7">
          <span
            className="absolute -start-[13px] top-1 grid size-6 place-items-center rounded-full bg-surface text-base"
            aria-hidden
          >
            🏁
          </span>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              void actions.updateGoal(g.goalId, {
                milestones: [...g.milestones, { ...newMilestone(), title: name.trim() }],
              });
              setName('');
            }}
          >
            <Input
              aria-label="New milestone"
              placeholder="Add a milestone"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button
              type="submit"
              variant="secondary"
              disabled={!name.trim() || g.milestones.length >= 50}
            >
              Add
            </Button>
          </form>
        </li>
      </ol>
    </Card>
  );
}
/** Saved when the person leaves the field, not at every letter. */
function Lazy({
  label,
  value,
  onSave,
  area,
  max,
}: {
  label: string;
  value: string;
  onSave: (v: string) => void;
  area?: boolean;
  max: number;
}) {
  const [v, setV] = React.useState(value);
  React.useEffect(() => setV(value), [value]);
  const p = {
    value: v,
    maxLength: max,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setV(e.target.value),
    onBlur: () => v.trim() !== value && onSave(v.trim()),
    className: fieldClass,
  };
  return <Field label={label}>{area ? <textarea rows={3} {...p} /> : <input {...p} />}</Field>;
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
  const [view, setView] = React.useState<(typeof PLAN_VIEWS)[number]['id']>('list');
  const [name, setName] = React.useState('');
  const [open, setOpen] = React.useState<string | null>(null);
  const current = g.steps.find((x) => x.id === open);
  const late = (x: GoalStep) => x.status !== 'done' && !!x.due && x.due < s.today;
  const setStatus = (x: GoalStep, status: StepStatus) =>
    void actions.tick(g.goalId, { stepId: x.id, status });
  const row = (x: GoalStep) => {
    const wait = blockedBy(g, x.id);
    return (
      <div
        className="flex items-center gap-3 rounded-xl border border-border bg-surface/60 p-3"
        style={{ borderInlineStart: `3px solid ${g.color}` }}
      >
        <input
          type="checkbox"
          aria-label={`${x.title} is done`}
          checked={x.status === 'done'}
          disabled={wait.length > 0 && x.status !== 'done'}
          onChange={() => setStatus(x, x.status === 'done' ? 'todo' : 'done')}
          className="size-5 accent-[var(--jy-p)]"
        />
        <button type="button" onClick={() => setOpen(x.id)} className="min-w-0 flex-1 text-start">
          <span
            className={cn(
              'block text-label font-normal text-text',
              x.status === 'done' && 'text-text-muted line-through',
            )}
          >
            {x.title}
          </span>
          <span className="flex flex-wrap gap-x-2 text-meta text-text-muted">
            {x.due ? (
              <span className={late(x) ? 'text-danger' : undefined}>
                {late(x) ? 'Overdue, ' : ''}
                {whenText(x.due, s.today)}
              </span>
            ) : null}
            {x.priority === 'high' ? <span>High priority</span> : null}
            {x.subtasks.length ? (
              <span>
                {x.subtasks.filter((t) => t.done).length}/{x.subtasks.length} parts
              </span>
            ) : null}
            {x.taskId ? <span>In Tasks</span> : null}
            {wait.length ? (
              <span className="inline-flex items-center gap-1">
                <Lock className="size-3" /> after {wait.map((w) => w.title).join(', ')}
              </span>
            ) : null}
          </span>
        </button>
      </div>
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
      hint="Finishing one step moves the goal by that step’s share. You decide when the goal itself is reached."
      action={<Tabs label="View" value={view} onChange={setView} tabs={PLAN_VIEWS} />}
    >
      <form
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void actions.updateGoal(g.goalId, { steps: [...g.steps, newStep(name.trim())] });
          setName('');
        }}
      >
        <Input
          aria-label="New step"
          placeholder="Add a step"
          maxLength={160}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <JButton type="submit" disabled={!name.trim() || g.steps.length >= 100}>
          <Plus /> Add
        </JButton>
      </form>
      {!g.steps.length ? (
        <Empty
          icon="🪜"
          title="No steps yet"
          text="Break the goal into things you can do this week."
        />
      ) : view === 'board' ? (
        <div className="grid gap-3 md:grid-cols-3">
          {STEP_STATUSES.map((st) => (
            <div
              key={st}
              className="rounded-xl bg-surface-sunken p-2"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const x = g.steps.find((y) => y.id === e.dataTransfer.getData('text/plain'));
                if (x && x.status !== st && !(st === 'done' && blockedBy(g, x.id).length))
                  setStatus(x, st);
              }}
            >
              <p className="px-1 pb-2 text-label text-text">
                {STEP_NAMES[st]}{' '}
                <span className="text-text-subtle">
                  {g.steps.filter((x) => x.status === st).length}
                </span>
              </p>
              <ul className="flex flex-col gap-2">
                {g.steps
                  .filter((x) => x.status === st)
                  .map((x) => (
                    <li
                      key={x.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', x.id)}
                    >
                      {row(x)}
                      <Select
                        label={`Move ${x.title}`}
                        className="mt-1 !h-8 text-meta"
                        value={st}
                        onChange={(v) => setStatus(x, v)}
                        options={STEP_STATUSES.map((id) => ({ id, name: STEP_NAMES[id] }))}
                      />
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      ) : view === 'calendar' ? (
        <ul className="flex flex-col gap-3">
          {[...new Set(dated.map((x) => x.due))].map((d) => (
            <li key={d ?? 'none'}>
              <p
                className={cn(
                  'mb-1 text-meta',
                  d && d < s.today ? 'text-danger' : 'text-text-muted',
                )}
              >
                {d ? `${shortDay(d)} · ${whenText(d, s.today)}` : 'No date'}
              </p>
              <ul className="flex flex-col gap-2">
                {dated
                  .filter((x) => x.due === d)
                  .map((x) => (
                    <li key={x.id}>{row(x)}</li>
                  ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : view === 'timeline' ? (
        spans.length ? (
          <div className="overflow-x-auto">
            <div className="relative min-w-[560px]">
              <span
                className="absolute bottom-0 top-6 w-px bg-danger"
                style={{ left: `${at(s.today)}%` }}
                title="Today"
              />
              <div className="mb-2 flex justify-between text-meta text-text-subtle">
                <span>{shortDay(lo)}</span>
                <span>{shortDay(hi)}</span>
              </div>
              <ul className="flex flex-col gap-2">
                {spans.map((x) => {
                  const a = at(x.start ?? x.due!);
                  return (
                    <li key={x.id} className="relative h-9">
                      <button
                        type="button"
                        onClick={() => setOpen(x.id)}
                        title={`${x.title}: ${x.start ? `${shortDay(x.start)} to ` : ''}${shortDay(x.due!)}`}
                        className="absolute flex h-9 min-w-9 items-center overflow-visible whitespace-nowrap rounded-lg px-2 text-meta text-text"
                        style={{
                          left: `min(${a}%, calc(100% - 2.25rem))`,
                          width: `${Math.max(0, at(x.due!) - a)}%`,
                          background: `color-mix(in srgb, ${x.status === 'done' ? 'var(--jy-good)' : late(x) ? 'var(--jy-missed)' : g.color} 38%, var(--sc-color-surface))`,
                        }}
                      >
                        {x.title}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : (
          <p className="text-meta text-text-muted">
            Give steps a date to see them on the timeline.
          </p>
        )
      ) : (
        <ul className="flex flex-col gap-2">
          {g.steps.map((x) => (
            <li key={x.id}>{row(x)}</li>
          ))}
        </ul>
      )}
      {current ? <StepDialog j={j} g={g} x={current} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}
function StepDialog({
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
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [sub, setSub] = React.useState('');
  const [busy, setBusy] = React.useState(false);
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
    try {
      const t = await apiRequest<Task>('POST', '/v1/tasks', {
        token: await getAccessToken(),
        body: {
          title: x.title,
          description: x.notes,
          priority: x.priority,
          dueAt: x.due ? new Date(`${x.due}T17:00:00`).toISOString() : null,
          source: { kind: 'manual' },
        },
      });
      void j.actions.tick(g.goalId, { stepId: x.id, taskId: t.taskId });
      toast({ title: 'Added to Tasks', tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
    setBusy(false);
  };
  return (
    <JDialog title={x.title} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <Lazy label="Step" value={x.title} max={160} onSave={(title) => title && put({ title })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Status">
            <Select
              value={x.status}
              onChange={(status) => void j.actions.tick(g.goalId, { stepId: x.id, status })}
              options={STEP_STATUSES.map((id) => ({ id, name: STEP_NAMES[id] }))}
            />
          </Field>
          <Field label="Priority">
            <Select
              value={x.priority}
              onChange={(priority) => put({ priority })}
              options={priorities}
            />
          </Field>
          <Field label="Starts">
            <input
              type="date"
              value={x.start ?? ''}
              onChange={(e) => put({ start: e.target.value || null })}
              className={fieldClass}
            />
          </Field>
          <Field label="Due">
            <input
              type="date"
              value={x.due ?? ''}
              onChange={(e) => put({ due: e.target.value || null })}
              className={fieldClass}
            />
          </Field>
        </div>
        <Group label="Smaller parts">
          <ul className="flex flex-col gap-1">
            {x.subtasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-label font-normal text-text">
                <input
                  type="checkbox"
                  aria-label={t.text}
                  checked={t.done}
                  onChange={() =>
                    void j.actions.tick(g.goalId, { stepId: x.id, subtaskId: t.id, done: !t.done })
                  }
                  className="size-4 accent-[var(--jy-p)]"
                />
                <span className={cn('flex-1', t.done && 'text-text-muted line-through')}>
                  {t.text}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${t.text}`}
                  onClick={() => put({ subtasks: x.subtasks.filter((y) => y.id !== t.id) })}
                >
                  <X className="size-4 text-text-muted" />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-1 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!sub.trim()) return;
              put({ subtasks: [...x.subtasks, { id: rowId(), text: sub.trim(), done: false }] });
              setSub('');
            }}
          >
            <Input
              aria-label="New part"
              placeholder="Add a part"
              maxLength={160}
              value={sub}
              onChange={(e) => setSub(e.target.value)}
            />
            <Button
              type="submit"
              variant="secondary"
              disabled={!sub.trim() || x.subtasks.length >= 30}
            >
              Add
            </Button>
          </form>
        </Group>
        {g.steps.length > 1 ? (
          <Group label="Can only start after">
            <Chips
              label="Can only start after"
              value={x.dependsOn}
              onChange={(id) => {
                const dependsOn = flip(x.dependsOn, id).slice(0, 10);
                const bad = goalProblem({
                  ...g,
                  steps: g.steps.map((y) => (y.id === x.id ? { ...y, dependsOn } : y)),
                });
                if (bad) toast({ title: bad, tone: 'danger' });
                else put({ dependsOn });
              }}
              options={g.steps
                .filter((y) => y.id !== x.id)
                .map((y) => ({ id: y.id, name: y.title }))}
            />
          </Group>
        ) : null}
        <Lazy label="Notes" area value={x.notes} max={1000} onSave={(notes) => put({ notes })} />
        <FileList
          files={(files.data ?? []).filter((f) => x.fileIds.includes(f.fileId))}
          onRemove={(id) => put({ fileIds: x.fileIds.filter((y) => y !== id) })}
        />
        <div className="flex flex-wrap gap-2 border-t border-border pt-3">
          {x.fileIds.length < 10 ? (
            <UploadButton onDone={(f) => put({ fileIds: [...x.fileIds, f.fileId] })}>
              <Paperclip /> Attach
            </UploadButton>
          ) : null}
          {x.taskId ? (
            <span className="self-center text-meta text-text-muted">This is in Tasks too</span>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              disabled={!j.online}
              onClick={() => void send()}
            >
              <CheckSquare /> Send to Tasks
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="ms-auto text-danger"
            onClick={() => {
              void j.actions.updateGoal(g.goalId, {
                steps: g.steps
                  .filter((y) => y.id !== x.id)
                  .map((y) => ({ ...y, dependsOn: y.dependsOn.filter((d) => d !== x.id) })),
              });
              onClose();
            }}
          >
            <Trash2 /> Remove
          </Button>
        </div>
      </div>
    </JDialog>
  );
}
function Notes({ j, g }: { j: Journey; g: JourneyGoal }) {
  const files = useJourneyData<JourneyFile[]>(j, `/goals/${g.goalId}/files`);
  const mine = (files.data ?? []).filter((f) => g.fileIds.includes(f.fileId));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Notes">
        <Lazy
          label="Only you see these"
          area
          value={g.notes}
          max={10_000}
          onSave={(notes) => void j.actions.updateGoal(g.goalId, { notes })}
        />
      </Card>
      <Card
        title="Files"
        action={
          g.fileIds.length < 10 ? (
            <UploadButton
              onDone={(f) =>
                void j.actions.updateGoal(g.goalId, { fileIds: [...g.fileIds, f.fileId] })
              }
            >
              <Paperclip /> Add a file
            </UploadButton>
          ) : null
        }
      >
        {mine.length ? (
          <FileList
            files={mine}
            onRemove={(id) =>
              void j.actions.updateGoal(g.goalId, { fileIds: g.fileIds.filter((x) => x !== id) })
            }
          />
        ) : (
          <p className="text-meta text-text-muted">
            Pictures, PDF, Word, Excel or PowerPoint, up to 10 MB each.
          </p>
        )}
      </Card>
    </div>
  );
}
function History({ j, g }: { j: Journey; g: JourneyGoal }) {
  const { data, error, reload } = useJourneyData<GoalLogEntry[]>(j, `/goals/${g.goalId}/log`);
  const [text, setText] = React.useState('');
  const [older, setOlder] = React.useState<GoalLogEntry[]>([]);
  const all = [...(data ?? []), ...older.filter((o) => !data?.some((d) => d.id === o.id))];
  return (
    <Card title="History" hint="What changed and when, with your own comments.">
      <form
        className="mb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          void j.actions.note(g.goalId, text.trim());
          setText('');
        }}
      >
        <Input
          aria-label="Comment"
          placeholder="Write a comment"
          maxLength={1000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" variant="secondary" disabled={!text.trim()}>
          Add
        </Button>
      </form>
      {!data ? (
        <Waiting error={error} retry={reload} />
      ) : (
        <ul className="flex flex-col gap-2">
          {all.map((e) => (
            <li key={e.id} className="flex gap-3 text-label font-normal">
              <span aria-hidden>
                {
                  {
                    created: '🌱',
                    progress: '📈',
                    milestone: '🚩',
                    step: '✅',
                    status: '🎯',
                    dates: '📅',
                    note: '💬',
                  }[e.kind]
                }
              </span>
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-text">
                {e.text}
              </span>
              <time className="shrink-0 text-meta text-text-subtle" dateTime={e.at}>
                {new Date(e.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
              </time>
            </li>
          ))}
          {all.length >= 50 && all.length % 50 === 0 ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={async () =>
                setOlder([
                  ...older,
                  ...(await j.request<GoalLogEntry[]>(
                    'GET',
                    `/goals/${g.goalId}/log?before=${encodeURIComponent(all.at(-1)!.at)}`,
                  )),
                ])
              }
            >
              Show older
            </Button>
          ) : null}
        </ul>
      )}
    </Card>
  );
}

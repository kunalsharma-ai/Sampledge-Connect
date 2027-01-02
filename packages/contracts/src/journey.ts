import { z } from 'zod';

/**
 * My Journey (docs/my-journey.md): habits, goals, planning, reflection and growth on the Connect
 * side. Everything belongs to one person and is private until they share that one thing. The rules
 * that decide what counts live in journey-logic.ts and are run by the server; the apps use the same
 * functions to draw a change at once while it is being saved.
 */

const YMD = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => {
    const t = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
  }, 'Pick a real date');
const HM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Pick a time');
const HEX = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const ID = z.string().min(8).max(64);
/** Ids of rows inside a goal, a habit or a board, made by the device. */
const ROW = z.string().min(1).max(40);
const line = (max: number) => z.string().trim().max(max);
const need = (max: number, what: string) =>
  z.string().trim().min(1, `Give the ${what} a name`).max(max);
const ICON = z.string().trim().min(1).max(16);

// ─── categories ──────────────────────────────────────────────────────────────

export const JourneyCategorySchema = z
  .object({ id: ROW, name: need(40, 'category'), icon: ICON, color: HEX })
  .strict();
export type JourneyCategory = z.infer<typeof JourneyCategorySchema>;
export const JOURNEY_CATEGORIES: readonly JourneyCategory[] = [
  { id: 'personal', name: 'Personal development', icon: '🌱', color: '#10b981' },
  { id: 'career', name: 'Career and professional growth', icon: '💼', color: '#0b7a54' },
  { id: 'business', name: 'Business and entrepreneurship', icon: '🚀', color: '#b45309' },
  { id: 'finance', name: 'Financial freedom', icon: '💰', color: '#d4a017' },
  { id: 'health', name: 'Health and fitness', icon: '💪', color: '#f9703e' },
  { id: 'learning', name: 'Education and learning', icon: '📚', color: '#2dd4bf' },
  { id: 'family', name: 'Relationships and family', icon: '❤️', color: '#e0457b' },
  { id: 'travel', name: 'Travel and experiences', icon: '✈️', color: '#65a30d' },
  { id: 'creativity', name: 'Creativity and hobbies', icon: '🎨', color: '#ec4899' },
  { id: 'wellness', name: 'Mental wellness', icon: '🧘', color: '#a3be3c' },
  { id: 'social', name: 'Social contribution', icon: '🤝', color: '#0d9488' },
];

// ─── habits ──────────────────────────────────────────────────────────────────

export const HABIT_KINDS = [
  { id: 'check', name: 'Done or not done', hint: 'One tap when it is done' },
  { id: 'count', name: 'Number', hint: 'Pages, steps, glasses of water' },
  { id: 'duration', name: 'Time', hint: 'Minutes spent' },
  { id: 'quantity', name: 'Amount', hint: 'Units, repetitions or money' },
  { id: 'yesno', name: 'Yes or no', hint: 'Answer a question each day' },
  { id: 'rating', name: 'Rating', hint: 'Score it from 1 to 5 or 1 to 10' },
  { id: 'checklist', name: 'Checklist', hint: 'Several small steps' },
  { id: 'progressive', name: 'Step by step', hint: 'The target grows over time' },
] as const;
export type HabitKind = (typeof HABIT_KINDS)[number]['id'];
const HabitKindSchema = z.enum(HABIT_KINDS.map((k) => k.id) as [HabitKind, ...HabitKind[]]);

export const HABIT_SCHEDULES = [
  { id: 'daily', name: 'Every day' },
  { id: 'weekdays', name: 'Weekdays' },
  { id: 'weekends', name: 'Weekends' },
  { id: 'days', name: 'Chosen days of the week' },
  { id: 'alternate', name: 'Every other day' },
  { id: 'interval', name: 'Every few days or weeks' },
  { id: 'dates', name: 'Chosen dates' },
  { id: 'monthdays', name: 'Days of the month' },
  { id: 'weekly', name: 'Times a week' },
  { id: 'monthly', name: 'Times a month' },
] as const;
export type HabitScheduleType = (typeof HABIT_SCHEDULES)[number]['id'];
export const HabitScheduleSchema = z
  .object({
    type: z.enum(HABIT_SCHEDULES.map((k) => k.id) as [HabitScheduleType, ...HabitScheduleType[]]),
    /** `days`: weekdays, 0 = Sunday. */
    days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
    /** `dates`. */
    dates: z.array(YMD).max(366).default([]),
    /** `monthdays`; 31 means the last day of a shorter month too. */
    monthDays: z.array(z.number().int().min(1).max(31)).max(31).default([]),
    /** `interval`: every this many days or weeks from the start date. */
    every: z.number().int().min(1).max(90).default(1),
    unit: z.enum(['day', 'week']).default('day'),
    /** `weekly` and `monthly`: how many days in the period, any days. */
    times: z.number().int().min(1).max(31).default(1),
  })
  .strict()
  .superRefine((s, c) => {
    const bad = (message: string) => c.addIssue({ code: 'custom', message });
    if (s.type === 'days' && !s.days.length) bad('Pick at least one day of the week');
    if (s.type === 'dates' && !s.dates.length) bad('Pick at least one date');
    if (s.type === 'monthdays' && !s.monthDays.length) bad('Pick at least one day of the month');
    if (s.type === 'weekly' && s.times > 7) bad('A week has 7 days');
  });
export type HabitSchedule = z.infer<typeof HabitScheduleSchema>;

export const JOURNEY_PRIORITIES = ['low', 'normal', 'high'] as const;
export type JourneyPriority = (typeof JOURNEY_PRIORITIES)[number];
export const HABIT_STATUSES = ['active', 'paused', 'archived'] as const;
export type HabitStatus = (typeof HABIT_STATUSES)[number];

const HabitFields = z
  .object({
    name: need(80, 'habit'),
    description: line(500),
    categoryId: ROW,
    icon: ICON,
    color: HEX,
    imageId: ID.nullable(),
    startDate: YMD,
    endDate: YMD.nullable(),
    kind: HabitKindSchema,
    unit: line(20),
    /** What makes a day complete: a number, minutes, an amount, a rating, or times a day. */
    target: z.number().positive().max(1_000_000),
    /** Optional totals, in the habit's own unit (or completed days for done / not done). */
    weeklyTarget: z.number().positive().max(10_000_000).nullable(),
    monthlyTarget: z.number().positive().max(10_000_000).nullable(),
    ratingMax: z.union([z.literal(5), z.literal(10)]),
    checklist: z.array(z.object({ id: ROW, text: need(120, 'step') }).strict()).max(20),
    /** `progressive`: from `target`, up or down by `step` every `everyDays`, until `to`. */
    progressive: z
      .object({
        to: z.number().positive().max(1_000_000),
        step: z.number().positive().max(1_000_000),
        everyDays: z.number().int().min(1).max(365),
      })
      .strict()
      .nullable(),
    schedule: HabitScheduleSchema,
    /** Weekdays that never count against you, 0 = Sunday. */
    restDays: z.array(z.number().int().min(0).max(6)).max(6),
    reminders: z.array(HM).max(6),
    priority: z.enum(JOURNEY_PRIORITIES),
    notes: line(2000),
    visibility: z.enum(['private', 'shared']),
    goalId: ID.nullable(),
  })
  .strict();
const HABIT_DEFAULTS = {
  description: '',
  categoryId: 'personal',
  icon: '✨',
  color: '#10b981',
  imageId: null,
  endDate: null,
  kind: 'check',
  unit: '',
  target: 1,
  weeklyTarget: null,
  monthlyTarget: null,
  ratingMax: 5,
  checklist: [],
  progressive: null,
  restDays: [],
  reminders: [],
  priority: 'normal',
  notes: '',
  visibility: 'private',
  goalId: null,
} as const;
export type HabitFields = z.infer<typeof HabitFields>;

/** Rules that need more than one field; run on the whole habit after every change. */
export function habitProblem(h: HabitFields): string | null {
  if (h.endDate && h.endDate < h.startDate) return 'It can’t end before it starts';
  if (h.kind === 'checklist' && !h.checklist.length) return 'Add at least one step';
  if (h.kind === 'progressive' && !h.progressive) return 'Say where the target should end up';
  if (h.kind === 'rating' && h.target > h.ratingMax) return 'The target is above the highest score';
  if (h.kind === 'check' && (h.target > 24 || h.target % 1)) return 'Choose 1 to 24 times a day';
  return null;
}
export const newHabitFields = (o: Partial<HabitFields> & Pick<HabitFields, 'name' | 'startDate'>) =>
  ({
    ...structuredClone(HABIT_DEFAULTS),
    schedule: {
      type: 'daily',
      days: [],
      dates: [],
      monthDays: [],
      every: 1,
      unit: 'day',
      times: 1,
    },
    ...o,
  }) as HabitFields;

export const CreateHabitSchema = HabitFields.partial()
  .required({ name: true, startDate: true })
  .extend({ habitId: ID })
  .strict();
export type CreateHabit = z.input<typeof CreateHabitSchema>;
export const UpdateHabitSchema = HabitFields.partial()
  .extend({ status: z.enum(HABIT_STATUSES).optional(), order: z.number().optional() })
  .strict();
export type UpdateHabit = z.input<typeof UpdateHabitSchema>;

/** How a habit was planned until a day; what was expected in the past never changes. */
export interface HabitPast {
  until: string;
  schedule: HabitSchedule;
  restDays: number[];
  startDate: string;
}
export interface HabitStreak {
  current: number;
  longest: number;
  /** Completed days in all. */
  total: number;
  /** Counted in days, or in weeks or months for "times a week" and "times a month". */
  unit: 'day' | 'week' | 'month';
}
export interface JourneyHabit extends HabitFields {
  habitId: string;
  status: HabitStatus;
  order: number;
  past: HabitPast[];
  /** Days it was paused; `to` null while it still is. */
  pauses: { from: string; to: string | null }[];
  /** One day moved to another. */
  moves: { from: string; to: string }[];
  challengeIds: string[];
  streak: HabitStreak;
  createdAt: string;
  updatedAt: string;
}

/** `rest`: planned in time; `protected`: a missed day covered with a protection credit. */
export const HABIT_MARKS = ['rest', 'protected'] as const;
export type HabitMark = (typeof HABIT_MARKS)[number];
export interface HabitDay {
  habitId: string;
  date: string;
  value: number;
  checks: string[];
  /** Yes / no habits: answered No. */
  answeredNo: boolean;
  note: string;
  done: boolean;
  /** What the day needed when it was recorded. */
  target: number;
  mark: HabitMark | null;
  at: string;
}
/** Sets one day (never "adds"), so a repeated request changes nothing. */
export const LogHabitSchema = z
  .object({
    value: z.number().min(0).max(10_000_000).optional(),
    checks: z.array(ROW).max(20).optional(),
    answeredNo: z.boolean().optional(),
    note: line(500).optional(),
  })
  .strict();
export type LogHabit = z.input<typeof LogHabitSchema>;
export const MarkHabitSchema = z.object({ mark: z.enum(HABIT_MARKS).nullable() }).strict();
export const RestDaySchema = z.object({ rest: z.boolean() }).strict();
export const MoveHabitDaySchema = z.object({ from: YMD, to: YMD }).strict();
export const SnoozeSchema = z.object({ minutes: z.number().int().min(5).max(1440) }).strict();
/** A past day can be filled in this far back; points only count for today and yesterday. */
export const JOURNEY_BACKFILL_DAYS = 7;

export const HABIT_IDEAS: readonly (Partial<HabitFields> & { name: string })[] = [
  {
    name: 'Wake up at 6 AM',
    icon: '🌅',
    color: '#f59e0b',
    categoryId: 'personal',
    reminders: ['06:00'],
  },
  {
    name: 'Drink 3 litres of water',
    icon: '💧',
    color: '#63ab89',
    categoryId: 'health',
    kind: 'quantity',
    unit: 'litres',
    target: 3,
  },
  {
    name: 'Read 20 pages',
    icon: '📖',
    color: '#2dd4bf',
    categoryId: 'learning',
    kind: 'count',
    unit: 'pages',
    target: 20,
  },
  {
    name: 'Exercise for 45 minutes',
    icon: '🏋️',
    color: '#f9703e',
    categoryId: 'health',
    kind: 'duration',
    unit: 'min',
    target: 45,
  },
  {
    name: 'Practise meditation',
    icon: '🧘',
    color: '#a3be3c',
    categoryId: 'wellness',
    kind: 'duration',
    unit: 'min',
    target: 10,
  },
  {
    name: 'Learn a new language',
    icon: '🗣️',
    color: '#2dd4bf',
    categoryId: 'learning',
    kind: 'duration',
    unit: 'min',
    target: 15,
  },
  { name: 'Finish my work targets', icon: '🎯', color: '#0b7a54', categoryId: 'career' },
  {
    name: 'Save money',
    icon: '🐖',
    color: '#d4a017',
    categoryId: 'finance',
    kind: 'quantity',
    target: 100,
  },
];

// ─── goals ───────────────────────────────────────────────────────────────────

export const GOAL_TERMS = [
  { id: 'daily', name: 'Daily', days: 1, xp: 10 },
  { id: 'weekly', name: 'Weekly', days: 7, xp: 25 },
  { id: 'monthly', name: 'Monthly', days: 30, xp: 60 },
  { id: 'quarterly', name: 'Quarterly', days: 91, xp: 120 },
  { id: 'half', name: 'Half-yearly', days: 182, xp: 160 },
  { id: 'yearly', name: 'Yearly', days: 365, xp: 250 },
  { id: 'long', name: 'Long term', days: 1095, xp: 300 },
  { id: 'custom', name: 'Own dates', days: 0, xp: 60 },
] as const;
export type GoalTerm = (typeof GOAL_TERMS)[number]['id'];
export const goalTerm = (id: string) => GOAL_TERMS.find((t) => t.id === id) ?? GOAL_TERMS[7];

export const GOAL_MEASURES = [
  { id: 'milestones', name: 'Milestones', hint: 'The share of milestones you have reached' },
  { id: 'number', name: 'A number', hint: 'From a starting value to a target value' },
  { id: 'steps', name: 'Action plan', hint: 'The share of action steps finished' },
  { id: 'habits', name: 'Linked habits', hint: 'How many linked habit days are done' },
  { id: 'subgoals', name: 'Smaller goals', hint: 'The average of the goals inside it' },
  { id: 'mixed', name: 'Everything together', hint: 'The average of every part the goal has' },
  { id: 'manual', name: 'I decide', hint: 'You move the progress yourself' },
] as const;
export type GoalMeasure = (typeof GOAL_MEASURES)[number]['id'];
export const GOAL_STATUSES = ['active', 'paused', 'done', 'archived'] as const;
export type JourneyGoalStatus = (typeof GOAL_STATUSES)[number];

const FileIds = z.array(ID).max(10);
export const JourneyMilestoneSchema = z
  .object({
    id: ROW,
    title: need(120, 'milestone'),
    date: YMD.nullable().default(null),
    notes: line(1000).default(''),
    fileIds: FileIds.default([]),
    /** Share of the goal compared with the other milestones. */
    weight: z.number().int().min(1).max(10).default(1),
    done: z.boolean().default(false),
    /** Set by the server. */
    doneAt: z.string().nullable().default(null),
  })
  .strict();
export type JourneyMilestone = z.infer<typeof JourneyMilestoneSchema>;
export const STEP_STATUSES = ['todo', 'doing', 'done'] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];
export const GoalStepSchema = z
  .object({
    id: ROW,
    title: need(160, 'step'),
    notes: line(1000).default(''),
    start: YMD.nullable().default(null),
    due: YMD.nullable().default(null),
    priority: z.enum(JOURNEY_PRIORITIES).default('normal'),
    status: z.enum(STEP_STATUSES).default('todo'),
    subtasks: z
      .array(z.object({ id: ROW, text: need(160, 'subtask'), done: z.boolean() }).strict())
      .max(30)
      .default([]),
    /** Steps to finish first. */
    dependsOn: z.array(ROW).max(10).default([]),
    fileIds: FileIds.default([]),
    /** The same thing in Tasks, when the person sent it there. */
    taskId: ID.nullable().default(null),
    doneAt: z.string().nullable().default(null),
  })
  .strict();
export type GoalStep = z.infer<typeof GoalStepSchema>;
export const SMART_PARTS = [
  { id: 'specific', name: 'Specific', ask: 'What exactly do you want to reach?' },
  { id: 'measurable', name: 'Measurable', ask: 'How will you know it is done?' },
  { id: 'achievable', name: 'Achievable', ask: 'What makes it possible for you?' },
  { id: 'relevant', name: 'Relevant', ask: 'Why does it matter to you?' },
  { id: 'timeBound', name: 'Time-bound', ask: 'When should it be done?' },
] as const;
export const SmartSchema = z
  .object({
    specific: line(500).default(''),
    measurable: line(500).default(''),
    achievable: line(500).default(''),
    relevant: line(500).default(''),
    timeBound: line(500).default(''),
    /** What success looks like. */
    criteria: z.array(line(200)).max(10).default([]),
  })
  .strict();
export type SmartPlan = z.infer<typeof SmartSchema>;

const GoalFields = z
  .object({
    title: need(120, 'goal'),
    description: line(2000),
    categoryId: ROW,
    imageId: ID.nullable(),
    icon: ICON,
    color: HEX,
    priority: z.enum(JOURNEY_PRIORITIES),
    term: z.enum(GOAL_TERMS.map((t) => t.id) as [GoalTerm, ...GoalTerm[]]),
    startDate: YMD,
    targetDate: YMD.nullable(),
    measure: z.enum(GOAL_MEASURES.map((t) => t.id) as [GoalMeasure, ...GoalMeasure[]]),
    unit: line(20),
    startValue: z.number().min(-1e9).max(1e9),
    targetValue: z.number().min(-1e9).max(1e9).nullable(),
    currentValue: z.number().min(-1e9).max(1e9),
    /** `manual`: 0 to 100. */
    manual: z.number().min(0).max(100),
    /** `habits`: completed linked habit days that make 100%. */
    habitDays: z.number().int().min(1).max(5000),
    milestones: z.array(JourneyMilestoneSchema).max(50),
    steps: z.array(GoalStepSchema).max(100),
    parentId: ID.nullable(),
    notes: line(10_000),
    fileIds: FileIds,
    /** Days before the target date (and each milestone's and step's) to remind. */
    remindDays: z.array(z.number().int().min(0).max(60)).max(5),
    visibility: z.enum(['private', 'shared']),
    smart: SmartSchema.nullable(),
  })
  .strict();
export type GoalFields = z.infer<typeof GoalFields>;
export const newGoalFields = (o: Partial<GoalFields> & Pick<GoalFields, 'title' | 'startDate'>) =>
  ({
    description: '',
    categoryId: 'personal',
    imageId: null,
    icon: '🎯',
    color: '#bd6236',
    priority: 'normal',
    term: 'custom',
    targetDate: null,
    measure: 'mixed',
    unit: '',
    startValue: 0,
    targetValue: null,
    currentValue: 0,
    manual: 0,
    habitDays: 30,
    milestones: [],
    steps: [],
    parentId: null,
    notes: '',
    fileIds: [],
    remindDays: [],
    visibility: 'private',
    smart: null,
    ...o,
  }) as GoalFields;
export function goalProblem(g: GoalFields): string | null {
  if (g.targetDate && g.targetDate < g.startDate) return 'It can’t end before it starts';
  if (g.measure === 'number' && g.targetValue === null) return 'Set a target value';
  if (g.targetValue !== null && g.targetValue === g.startValue)
    return 'The target must differ from the starting value';
  const ids = new Set(g.steps.map((s) => s.id));
  if (ids.size !== g.steps.length) return 'Two steps have the same id';
  if (new Set(g.milestones.map((s) => s.id)).size !== g.milestones.length)
    return 'Two milestones have the same id';
  // Steps can't wait for each other in a circle.
  const by = new Map(g.steps.map((s) => [s.id, s]));
  const state = new Map<string, 1 | 2>();
  const loops = (id: string): boolean => {
    if (state.get(id) === 2) return false;
    if (state.get(id) === 1) return true;
    state.set(id, 1);
    const hit = (by.get(id)?.dependsOn ?? []).some((d) => by.has(d) && loops(d));
    state.set(id, 2);
    return hit;
  };
  if (g.steps.some((s) => loops(s.id))) return 'Steps can’t wait for each other in a circle';
  return null;
}
export const CreateGoalSchema = GoalFields.partial()
  .required({ title: true, startDate: true })
  .extend({ goalId: ID })
  .strict();
export type CreateGoal = z.input<typeof CreateGoalSchema>;
export const UpdateGoalSchema = GoalFields.partial()
  .extend({ status: z.enum(GOAL_STATUSES).optional(), order: z.number().optional() })
  .strict();
export type UpdateGoal = z.input<typeof UpdateGoalSchema>;
/** Ticks one milestone or moves one step, without sending the whole goal. */
export const GoalTickSchema = z
  .object({
    milestoneId: ROW.optional(),
    stepId: ROW.optional(),
    subtaskId: ROW.optional(),
    done: z.boolean().optional(),
    status: z.enum(STEP_STATUSES).optional(),
    date: YMD.nullable().optional(),
    taskId: ID.nullable().optional(),
  })
  .strict()
  .refine((v) => !!v.milestoneId !== !!v.stepId, 'Choose a milestone or a step');
export type GoalTick = z.input<typeof GoalTickSchema>;
export const GoalNoteSchema = z
  .object({ noteId: ID, text: line(1000).min(1), milestoneId: ROW.nullable().optional() })
  .strict();

export interface JourneyGoal extends GoalFields {
  goalId: string;
  status: JourneyGoalStatus;
  order: number;
  /** 0 to 100, worked out by the server from the goal's own parts. */
  progress: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface GoalLogEntry {
  id: string;
  kind: 'created' | 'progress' | 'milestone' | 'step' | 'status' | 'dates' | 'note';
  text: string;
  /** Progress after it, when it moved. */
  progress: number | null;
  milestoneId: string | null;
  at: string;
}

// ─── planner, journal, reviews ───────────────────────────────────────────────

export const JOURNEY_MOODS = [
  { id: 'great', name: 'Great', emoji: '😄', value: 5 },
  { id: 'good', name: 'Good', emoji: '🙂', value: 4 },
  { id: 'okay', name: 'Okay', emoji: '😐', value: 3 },
  { id: 'low', name: 'Low', emoji: '😔', value: 2 },
  { id: 'hard', name: 'Hard', emoji: '😣', value: 1 },
] as const;
export type JourneyMood = (typeof JOURNEY_MOODS)[number]['id'];
export const JOURNAL_PROMPTS = [
  { id: 'achieved', name: 'What I achieved today' },
  { id: 'wentWell', name: 'What went well' },
  { id: 'improve', name: 'What I could improve' },
  { id: 'learned', name: 'What I learned' },
  { id: 'challenged', name: 'What challenged me' },
  { id: 'tomorrow', name: 'Tomorrow’s priorities' },
  { id: 'reflection', name: 'Personal reflections' },
  { id: 'highlight', name: 'Highlight of the day' },
  { id: 'notes', name: 'Private notes' },
] as const;
export type JournalPrompt = (typeof JOURNAL_PROMPTS)[number]['id'];
const text = line(5000).default('');
export const JournalSchema = z
  .object({
    mood: z
      .enum(JOURNEY_MOODS.map((m) => m.id) as [JourneyMood, ...JourneyMood[]])
      .nullable()
      .default(null),
    energy: z.number().int().min(1).max(5).nullable().default(null),
    achieved: text,
    wentWell: text,
    improve: text,
    learned: text,
    challenged: text,
    tomorrow: text,
    reflection: text,
    highlight: text,
    notes: text,
    gratitude: z.array(line(300)).max(5).default([]),
    photoIds: z.array(ID).max(6).default([]),
  })
  .strict();
export type JournalFields = z.infer<typeof JournalSchema>;
export interface JournalEntry extends JournalFields {
  date: string;
  updatedAt: string;
}
export const journalIsEmpty = (j: JournalFields) =>
  !j.mood &&
  !j.energy &&
  !j.photoIds.length &&
  !j.gratitude.some(Boolean) &&
  JOURNAL_PROMPTS.every((p) => !j[p.id].trim());

const Row = z.object({ id: ROW, text: need(200, 'line'), done: z.boolean() }).strict();
export const PlanSchema = z
  .object({
    priorities: z.array(Row).max(10).default([]),
    blocks: z
      .array(Row.extend({ time: HM }).strict())
      .max(40)
      .default([]),
    notes: line(4000).default(''),
  })
  .strict();
export type DayPlan = z.infer<typeof PlanSchema>;
export const JourneyReviewSchema = z
  .object({
    wins: line(4000).default(''),
    challenges: line(4000).default(''),
    learned: line(4000).default(''),
    next: line(4000).default(''),
    rating: z.number().int().min(1).max(5).nullable().default(null),
  })
  .strict();
export type JourneyReview = z.infer<typeof JourneyReviewSchema>;
/** `2026-12-21` (a Monday or Sunday) for a week, `2026-12` for a month. */
export const ReviewKeySchema = z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/);

// ─── focus ───────────────────────────────────────────────────────────────────

export const StartFocusSchema = z
  .object({
    sessionId: ID,
    minutes: z.number().int().min(1).max(240),
    label: line(120).default(''),
    goalId: ID.nullable().default(null),
    habitId: ID.nullable().default(null),
  })
  .strict();
export type StartFocus = z.input<typeof StartFocusSchema>;
export interface FocusSession {
  sessionId: string;
  label: string;
  goalId: string | null;
  habitId: string | null;
  /** Planned minutes. */
  minutes: number;
  /** Focused seconds, measured by the server; pauses don't count. */
  seconds: number;
  status: 'running' | 'paused' | 'done' | 'stopped';
  startedAt: string;
  /** When the running one ends if nothing changes. */
  endsAt: string | null;
  date: string;
}

// ─── balance wheel, future me, vision board ──────────────────────────────────

export const BALANCE_AREAS = [
  {
    id: 'career',
    name: 'Career',
    icon: '💼',
    color: '#068456',
    tip: 'Set one goal for work that you care about.',
  },
  {
    id: 'health',
    name: 'Health',
    icon: '💪',
    color: '#f9703e',
    tip: 'A small daily habit helps more than a big plan.',
  },
  {
    id: 'finances',
    name: 'Finances',
    icon: '💰',
    color: '#d4a017',
    tip: 'Start by writing down one money goal.',
  },
  {
    id: 'relationships',
    name: 'Relationships',
    icon: '🤝',
    color: '#0d9488',
    tip: 'Plan time with someone you miss.',
  },
  {
    id: 'learning',
    name: 'Learning',
    icon: '📚',
    color: '#fdc943',
    tip: 'Fifteen minutes a day adds up quickly.',
  },
  {
    id: 'family',
    name: 'Family',
    icon: '🏡',
    color: '#e0457b',
    tip: 'Put one family moment in your week.',
  },
  {
    id: 'growth',
    name: 'Personal growth',
    icon: '🌱',
    color: '#bd6236',
    tip: 'Write a few lines in your journal tonight.',
  },
] as const;
export type BalanceArea = (typeof BALANCE_AREAS)[number]['id'];
const score = z.number().int().min(1).max(10);
export const BalanceSchema = z
  .object({
    scores: z
      .object({
        career: score,
        health: score,
        finances: score,
        relationships: score,
        learning: score,
        family: score,
        growth: score,
      })
      .strict(),
    note: line(1000).default(''),
  })
  .strict();
export type BalanceFields = z.infer<typeof BalanceSchema>;
export interface BalanceCheck extends BalanceFields {
  date: string;
}

export const FUTURE_HORIZONS = [
  { id: 'm3', name: '3 months', months: 3 },
  { id: 'm6', name: '6 months', months: 6 },
  { id: 'y1', name: '1 year', months: 12 },
  { id: 'y3', name: '3 years', months: 36 },
  { id: 'y5', name: '5 years', months: 60 },
] as const;
export type FutureHorizon = (typeof FUTURE_HORIZONS)[number]['id'];
export const FutureSchema = z
  .object({ text: line(2000), goalIds: z.array(ID).max(20).default([]) })
  .strict();
export interface FutureStop {
  text: string;
  goalIds: string[];
  /** The day it was written; the stop is that day plus the horizon. */
  setOn: string;
}

export const BOARD_LAYOUTS = ['masonry', 'grid', 'collage', 'minimal', 'wall'] as const;
export type BoardLayout = (typeof BOARD_LAYOUTS)[number];
export const BoardItemSchema = z
  .object({
    id: ROW,
    kind: z.enum(['image', 'quote', 'statement']),
    text: line(400).default(''),
    author: line(80).default(''),
    imageId: ID.nullable().default(null),
    color: HEX.default('#bd6236'),
    goalId: ID.nullable().default(null),
    big: z.boolean().default(false),
  })
  .strict()
  .refine(
    (i) => (i.kind === 'image' ? !!i.imageId : !!i.text.trim()),
    'Add a picture or some words',
  );
export type BoardItem = z.infer<typeof BoardItemSchema>;
export const VisionBoardSchema = z
  .object({
    title: need(80, 'board'),
    layout: z.enum(BOARD_LAYOUTS).default('masonry'),
    items: z.array(BoardItemSchema).max(60).default([]),
    visibility: z.enum(['private', 'shared']).default('private'),
  })
  .strict();
export type BoardFields = z.infer<typeof VisionBoardSchema>;
export interface VisionBoard extends BoardFields {
  boardId: string;
  createdAt: string;
  updatedAt: string;
}

// ─── challenges, circles, sharing ────────────────────────────────────────────

/** A person in My Journey's social parts: their owner key, a name and a picture. */
export interface JourneyPerson {
  key: string;
  name: string;
  avatarUrl: string | null;
}
const KEY = z.string().regex(/^[^:\s]{1,64}:[^:\s]{1,64}$/);
export const CHALLENGE_IDEAS = [
  {
    title: '7-Day Reading Challenge',
    icon: '📚',
    color: '#fdc943',
    days: 7,
    habit: { name: 'Read 20 pages', kind: 'count', unit: 'pages', target: 20 },
  },
  {
    title: '21-Day Fitness Challenge',
    icon: '🏃',
    color: '#f9703e',
    days: 21,
    habit: { name: 'Exercise for 30 minutes', kind: 'duration', unit: 'min', target: 30 },
  },
  {
    title: '30-Day Meditation Challenge',
    icon: '🧘',
    color: '#febd56',
    days: 30,
    habit: { name: 'Meditate for 10 minutes', kind: 'duration', unit: 'min', target: 10 },
  },
  {
    title: '30-Day Learning Challenge',
    icon: '🎓',
    color: '#068456',
    days: 30,
    habit: { name: 'Learn something new', kind: 'check', unit: '', target: 1 },
  },
  {
    title: '100-Day Consistency Challenge',
    icon: '💯',
    color: '#d4a017',
    days: 100,
    habit: { name: 'Show up today', kind: 'check', unit: '', target: 1 },
  },
] as const;
export const CreateChallengeSchema = z
  .object({
    challengeId: ID,
    title: need(80, 'challenge'),
    description: line(600).default(''),
    icon: ICON.default('🏆'),
    color: HEX.default('#f59e0b'),
    days: z.number().int().min(3).max(366),
    startDate: YMD,
    /** Days that have to be done to finish it; at most `days`. */
    needDays: z.number().int().min(1).max(366),
    habit: z
      .object({
        name: need(80, 'habit'),
        kind: z.enum(['check', 'count', 'duration', 'quantity']),
        unit: line(20).default(''),
        target: z.number().positive().max(1_000_000),
      })
      .strict(),
    leaderboard: z.boolean().default(true),
    /** Your own habit to use instead of a new one. */
    habitId: ID.nullable().default(null),
    anonymous: z.boolean().default(false),
    invite: z.array(KEY).max(100).default([]),
  })
  .strict()
  .refine((c) => c.needDays <= c.days, 'It needs more days than it lasts');
export type CreateChallenge = z.input<typeof CreateChallengeSchema>;
export const JoinChallengeSchema = z
  .object({
    answer: z.enum(['join', 'decline', 'leave']),
    habitId: ID.nullable().default(null),
    anonymous: z.boolean().default(false),
  })
  .strict();
export const InviteSchema = z.object({ people: z.array(KEY).min(1).max(100) }).strict();
export interface ChallengePerson {
  /** Null for somebody taking part without their name. */
  key: string | null;
  name: string;
  avatarUrl: string | null;
  me: boolean;
  days: number;
  finished: boolean;
  status: 'invited' | 'joined' | 'declined' | 'left';
}
export interface JourneyChallenge {
  challengeId: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  days: number;
  startDate: string;
  endDate: string;
  needDays: number;
  habit: { name: string; kind: HabitKind; unit: string; target: number };
  leaderboard: boolean;
  mine: boolean;
  /** Where I stand. */
  status: 'invited' | 'joined' | 'declined' | 'left';
  habitId: string | null;
  anonymous: boolean;
  myDays: number;
  finished: boolean;
  /** Everyone when the leaderboard is on, the best first; otherwise only me. */
  people: ChallengePerson[];
  joined: number;
}
export const JourneyCircleSchema = z
  .object({ name: need(60, 'group'), icon: ICON.default('🤝'), people: z.array(KEY).max(30) })
  .strict();
export interface JourneyCircle {
  circleId: string;
  name: string;
  icon: string;
  mine: boolean;
  status: 'invited' | 'joined';
  people: (JourneyPerson & { status: 'invited' | 'joined' })[];
}
export const SHARE_KINDS = [
  'habit',
  'goal',
  'board',
  'badge',
  'streak',
  'progress',
  'wrapped',
] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];
export const ShareSchema = z
  .object({
    shareId: ID,
    kind: z.enum(SHARE_KINDS),
    /** The habit, goal, board, badge or year; empty for the streak and this week's progress. */
    ref: z.string().max(64).default(''),
    message: line(300).default(''),
    people: z.array(KEY).max(50).default([]),
    circles: z.array(ID).max(20).default([]),
  })
  .strict()
  .refine((s) => s.people.length + s.circles.length > 0, 'Choose who sees it');
export type ShareInput = z.input<typeof ShareSchema>;
export const CHEERS = ['👏', '🔥', '💪', '🎉', '❤️', '🌟'] as const;
export const CheerSchema = z
  .object({ emoji: z.enum(CHEERS).nullable(), text: line(200).default('') })
  .strict();
export interface JourneyShare {
  shareId: string;
  kind: ShareKind;
  ref: string;
  from: JourneyPerson;
  mine: boolean;
  message: string;
  /** Read from the real thing each time it is opened. */
  title: string;
  detail: string;
  icon: string;
  color: string;
  percent: number | null;
  cheers: { person: JourneyPerson; emoji: string; text: string; me: boolean }[];
  /** Only for the person who shared it. */
  sentTo: number;
  createdAt: string;
}

// ─── look and settings ───────────────────────────────────────────────────────

export interface JourneyTheme {
  id: string;
  name: string;
  premium: boolean;
  primary: string;
  secondary: string;
  accent: string;
  /** Background gradient, two soft colours. */
  sky: [string, string];
}
const theme = (
  id: string,
  name: string,
  primary: string,
  secondary: string,
  accent: string,
  sky: [string, string],
  premium = false,
): JourneyTheme => ({ id, name, premium, primary, secondary, accent, sky });
export const JOURNEY_THEMES: readonly JourneyTheme[] = [
  theme('sunrise', 'Sunrise', '#0b7a54', '#f59e0b', '#f9703e', ['#0f9f6e', '#f59e0b']),
  theme('meadow', 'Meadow', '#059669', '#14b8b8', '#d4a017', ['#10b981', '#0ea5e9']),
  theme('ocean', 'Ocean', '#2563eb', '#0891b2', '#14b8b8', ['#2563eb', '#14b8b8']),
  theme('blossom', 'Blossom', '#db2777', '#8b5cf6', '#f59e0b', ['#ec4899', '#a78bfa']),
  theme('aurora', 'Aurora', '#7c3aed', '#059669', '#0ea5e9', ['#7c3aed', '#10b981'], true),
  theme('royal-gold', 'Royal gold', '#a16207', '#4f46e5', '#d4a017', ['#d4a017', '#4f46e5'], true),
  theme('nebula', 'Nebula', '#6d28d9', '#db2777', '#0ea5e9', ['#4338ca', '#db2777'], true),
  theme('glacier', 'Glacier', '#0369a1', '#6366f1', '#0d9488', ['#38bdf8', '#818cf8'], true),
  theme('ember', 'Ember', '#c2410c', '#be123c', '#d4a017', ['#f97316', '#e11d48'], true),
];
export const journeyTheme = (id: string) =>
  JOURNEY_THEMES.find((t) => t.id === id) ?? JOURNEY_THEMES[0]!;

export const JOURNEY_SECTIONS = [
  { id: 'overview', name: 'Overview', feature: 'journey.hub' },
  { id: 'habits', name: 'My Habits', feature: 'journey.habits' },
  { id: 'goals', name: 'Goal Studio', feature: 'journey.goals' },
  { id: 'planner', name: 'Daily Planner', feature: 'journey.planner' },
  { id: 'calendar', name: 'Calendar', feature: 'journey.planner' },
  { id: 'streaks', name: 'Streak Center', feature: 'journey.habits' },
  { id: 'focus', name: 'Focus Zone', feature: 'journey.focus' },
  { id: 'garden', name: 'Growth Garden', feature: 'journey.growth' },
  { id: 'analytics', name: 'Progress Analytics', feature: 'journey.analytics' },
  { id: 'balance', name: 'Life Balance', feature: 'journey.growth' },
  { id: 'future', name: 'Future Me', feature: 'journey.growth' },
  { id: 'vision', name: 'Vision Board', feature: 'journey.vision' },
  { id: 'journal', name: 'My Journal', feature: 'journey.journal' },
  { id: 'challenges', name: 'Challenges', feature: 'journey.challenges' },
  { id: 'achievements', name: 'Achievements', feature: 'journey.hub' },
  { id: 'circle', name: 'Accountability', feature: 'journey.sharing' },
  { id: 'wrapped', name: 'My Year', feature: 'journey.growth' },
  { id: 'reports', name: 'Reports', feature: 'journey.export' },
  { id: 'settings', name: 'Settings', feature: 'journey.hub' },
] as const;
export type JourneySection = (typeof JOURNEY_SECTIONS)[number]['id'];
export const JOURNEY_CARDS = [
  { id: 'focus', name: 'Today’s Focus', opens: 'planner' },
  { id: 'habits', name: 'Daily Habit Progress', opens: 'habits' },
  { id: 'goals', name: 'My Active Goals', opens: 'goals' },
  { id: 'week', name: 'Weekly Performance', opens: 'analytics' },
  { id: 'achievements', name: 'Monthly Achievements', opens: 'achievements' },
  { id: 'streak', name: 'Current Streak', opens: 'streaks' },
  { id: 'milestones', name: 'Upcoming Milestones', opens: 'calendar' },
  { id: 'completion', name: 'Goal Completion Rate', opens: 'goals' },
  { id: 'score', name: 'Personal Growth Score', opens: 'analytics' },
  { id: 'recent', name: 'Recently Completed', opens: 'achievements' },
] as const satisfies readonly { id: string; name: string; opens: JourneySection }[];
export type JourneyCard = (typeof JOURNEY_CARDS)[number]['id'];
/** What the My Journey card on MySpace can show. */
export const JOURNEY_WIDGETS = ['habits', 'goals', 'streak', 'progress'] as const;
export type JourneyWidget = (typeof JOURNEY_WIDGETS)[number];

export const SCORE_PARTS = [
  {
    id: 'habits',
    name: 'Habit consistency',
    how: 'Planned habit days you finished in the last 30 days',
  },
  {
    id: 'goals',
    name: 'Goals on pace',
    how: 'Progress of active goals compared with the time that has passed',
  },
  {
    id: 'milestones',
    name: 'Milestones reached',
    how: 'Milestones due in the last 90 days that are done',
  },
  { id: 'weekly', name: 'This week', how: 'Planned habit days finished in the last 7 days' },
  {
    id: 'monthly',
    name: 'Active days',
    how: 'Days in the last 30 with something finished, 20 or more is full',
  },
  { id: 'challenges', name: 'Challenges', how: 'Days done in the challenges you are in' },
] as const;
export type ScorePart = (typeof SCORE_PARTS)[number]['id'];
const weight = z.number().int().min(0).max(100);
const sw = z.boolean();

export const JourneyPrefsSchema = z
  .object({
    look: z
      .object({
        theme: z.string().max(40),
        /** Own colours over the theme's; null = the theme's. */
        primary: HEX.nullable(),
        secondary: HEX.nullable(),
        accent: HEX.nullable(),
        cards: z.enum(['glass', 'solid', 'soft']),
        background: z.enum(['gradient', 'soft', 'plain']),
        mode: z.enum(['app', 'light', 'dark']),
      })
      .strict(),
    categories: z.array(JourneyCategorySchema).min(1).max(40),
    cards: z.array(z.string().max(20)).max(20),
    hiddenCards: z.array(z.string().max(20)).max(20),
    hiddenSections: z.array(z.string().max(20)).max(20),
    widgets: z.array(z.enum(JOURNEY_WIDGETS)).max(4),
    weekStart: z.union([z.literal(0), z.literal(1), z.literal(6)]),
    units: z
      .object({
        distance: z.enum(['km', 'mi']),
        weight: z.enum(['kg', 'lb']),
        volume: z.enum(['l', 'fl oz']),
      })
      .strict(),
    /** null: the device's zone. */
    timeZone: z.string().max(64).nullable(),
    /** Weekdays that are rest for every habit, 0 = Sunday. */
    restDays: z.array(z.number().int().min(0).max(6)).max(6),
    protection: sw,
    notify: z
      .object({
        habits: sw,
        goals: sw,
        milestones: sw,
        weekly: sw,
        monthly: sw,
        streaks: sw,
        achievements: sw,
        social: sw,
      })
      .strict(),
    /** Also by email. Off until switched on. */
    email: z.object({ goals: sw, reviews: sw }).strict(),
    /** Hour of goal reminders, reviews and the evening streak check. */
    morningHour: z.number().int().min(0).max(23),
    eveningHour: z.number().int().min(0).max(23),
    score: z
      .object({
        habits: weight,
        goals: weight,
        milestones: weight,
        weekly: weight,
        monthly: weight,
        challenges: weight,
      })
      .strict(),
    pomodoro: z
      .object({
        focus: z.number().int().min(1).max(240),
        short: z.number().int().min(1).max(60),
        long: z.number().int().min(1).max(120),
        rounds: z.number().int().min(1).max(12),
        sound: sw,
      })
      .strict(),
  })
  .strict();
export type JourneyPrefs = z.infer<typeof JourneyPrefsSchema>;
export const DEFAULT_JOURNEY_PREFS: JourneyPrefs = {
  look: {
    theme: 'sunrise',
    primary: null,
    secondary: null,
    accent: null,
    cards: 'glass',
    background: 'gradient',
    mode: 'app',
  },
  categories: JOURNEY_CATEGORIES.map((c) => ({ ...c })),
  cards: JOURNEY_CARDS.map((c) => c.id),
  hiddenCards: [],
  hiddenSections: [],
  widgets: ['habits', 'streak', 'progress'],
  weekStart: 1,
  units: { distance: 'km', weight: 'kg', volume: 'l' },
  timeZone: null,
  restDays: [],
  protection: true,
  notify: {
    habits: true,
    goals: true,
    milestones: true,
    weekly: true,
    monthly: true,
    streaks: true,
    achievements: true,
    social: true,
  },
  email: { goals: false, reviews: false },
  morningHour: 9,
  eveningHour: 20,
  score: { habits: 35, goals: 20, milestones: 15, weekly: 10, monthly: 10, challenges: 10 },
  pomodoro: { focus: 25, short: 5, long: 15, rounds: 4, sound: true },
};
const P = JourneyPrefsSchema.shape;
export const UpdateJourneyPrefsSchema = z
  .object({
    ...P,
    look: P.look.partial(),
    units: P.units.partial(),
    notify: P.notify.partial(),
    email: P.email.partial(),
    score: P.score.partial(),
    pomodoro: P.pomodoro.partial(),
  })
  .partial()
  .strict();
export type UpdateJourneyPrefs = z.input<typeof UpdateJourneyPrefsSchema>;
export function mergeJourneyPrefs(
  had: JourneyPrefs,
  patch: z.infer<typeof UpdateJourneyPrefsSchema>,
): JourneyPrefs {
  return {
    ...had,
    ...patch,
    look: { ...had.look, ...patch.look },
    units: { ...had.units, ...patch.units },
    notify: { ...had.notify, ...patch.notify },
    email: { ...had.email, ...patch.email },
    score: { ...had.score, ...patch.score },
    pomodoro: { ...had.pomodoro, ...patch.pomodoro },
  };
}
/** Saved settings read by a newer version: what they don't know yet comes from the defaults. */
export function readJourneyPrefs(raw: unknown): JourneyPrefs {
  const patch = UpdateJourneyPrefsSchema.safeParse(raw ?? {});
  return mergeJourneyPrefs(DEFAULT_JOURNEY_PREFS, patch.success ? patch.data : {});
}

// ─── achievements ────────────────────────────────────────────────────────────

/** Running totals, moved only when something is newly counted (or taken back) on the server. */
export const JOURNEY_COUNTS = [
  'habit',
  'learning',
  'early',
  'perfect',
  'milestone',
  'goal',
  'goal_weekly',
  'goal_monthly',
  'goal_yearly',
  'journal',
  'focus',
  'focus_minutes',
  'balance',
  'challenge',
] as const;
export type JourneyCount = (typeof JOURNEY_COUNTS)[number];
export type JourneyCounts = Partial<Record<JourneyCount, number>>;
export interface JourneyBadge {
  id: string;
  name: string;
  icon: string;
  how: string;
  color: string;
  need: number;
  of: JourneyCount | 'streak';
}
const badge = (
  id: string,
  name: string,
  icon: string,
  of: JourneyBadge['of'],
  need: number,
  how: string,
  color: string,
): JourneyBadge => ({ id, name, icon, of, need, how, color });
export const JOURNEY_BADGES: readonly JourneyBadge[] = [
  badge('first-step', 'First Step', '👣', 'habit', 1, 'Complete your first habit', '#10b981'),
  badge(
    'seven-day',
    'Seven-Day Warrior',
    '⚔️',
    'streak',
    7,
    'Keep your streak for 7 days',
    '#f97316',
  ),
  badge(
    'thirty-day',
    '30-Day Legend',
    '🏔️',
    'streak',
    30,
    'Keep your streak for 30 days',
    '#e11d48',
  ),
  badge(
    'hundred-day',
    '100-Day Icon',
    '💯',
    'streak',
    100,
    'Keep your streak for 100 days',
    '#a74f21',
  ),
  badge(
    'consistency',
    'Consistency Champion',
    '🎖️',
    'perfect',
    20,
    'Finish everything planned on 20 days',
    '#d4a017',
  ),
  badge(
    'early-bird',
    'Early Bird',
    '🐦',
    'early',
    10,
    'Complete 10 habits before 8 in the morning',
    '#63ab89',
  ),
  badge('goal-crusher', 'Goal Crusher', '🥊', 'goal', 5, 'Reach 5 goals', '#bd6236'),
  badge(
    'weekly-winner',
    'Weekly Winner',
    '🗓️',
    'goal_weekly',
    4,
    'Reach 4 weekly goals',
    '#068456',
  ),
  badge(
    'monthly-master',
    'Monthly Master',
    '🌙',
    'goal_monthly',
    3,
    'Reach 3 monthly goals',
    '#05784e',
  ),
  badge(
    'yearly-achiever',
    'Yearly Achiever',
    '🏆',
    'goal_yearly',
    1,
    'Reach a yearly goal',
    '#d4a017',
  ),
  badge('milestones', 'Milestone Maker', '🚩', 'milestone', 10, 'Reach 10 milestones', '#ec4899'),
  badge(
    'focus-champion',
    'Focus Champion',
    '⏱️',
    'focus_minutes',
    600,
    'Focus for 10 hours',
    '#249867',
  ),
  badge(
    'learning-explorer',
    'Learning Explorer',
    '🔭',
    'learning',
    25,
    'Complete 25 learning habits',
    '#fdc943',
  ),
  badge('hundred-habits', 'Century Club', '💎', 'habit', 100, 'Complete 100 habit days', '#059669'),
  badge(
    'thousand-habits',
    'Thousand Steps',
    '🌍',
    'habit',
    1000,
    'Complete 1,000 habit days',
    '#be123c',
  ),
  badge(
    'storyteller',
    'Storyteller',
    '📔',
    'journal',
    14,
    'Write in your journal on 14 days',
    '#febd56',
  ),
  badge('challenger', 'Challenger', '🏁', 'challenge', 1, 'Finish a challenge', '#f59e0b'),
  badge(
    'balanced',
    'Balanced Life',
    '☯️',
    'balance',
    3,
    'Check your life balance 3 times',
    '#0d9488',
  ),
];
export const journeyBadge = (id: string) => JOURNEY_BADGES.find((b) => b.id === id) ?? null;

export const JOURNEY_XP = {
  habit: 5,
  perfect: 10,
  milestone: 20,
  journal: 5,
  /** For every 25 focused minutes. */
  focus: 5,
  challenge: 50,
  /** At 7, 30, 100 and 365 days. */
  streak: 25,
  /** The most in one day, so making a hundred tiny habits earns nothing extra. */
  dailyCap: 200,
} as const;
/** Level `l` starts at 40·l·(l−1) XP. */
export const journeyXpFor = (level: number) => 40 * level * (level - 1);
export const journeyLevel = (xp: number) =>
  Math.max(1, Math.floor((1 + Math.sqrt(1 + xp / 10)) / 2));
export const JOURNEY_TITLES = [
  [1, 'Beginner'],
  [3, 'Explorer'],
  [6, 'Builder'],
  [10, 'Achiever'],
  [15, 'Trailblazer'],
  [22, 'Master'],
  [30, 'Legend'],
] as const;
export const journeyTitle = (level: number) =>
  [...JOURNEY_TITLES].reverse().find(([l]) => level >= l)![1];
/** Frames around your picture inside My Journey and on what you share there. */
export const JOURNEY_FRAMES = [
  { id: 'leaf', name: 'Leaf ring', level: 2, colors: ['#10b981', '#a3e635'] },
  { id: 'wave', name: 'Wave ring', level: 5, colors: ['#63ab89', '#189060'] },
  { id: 'flame', name: 'Flame ring', level: 9, colors: ['#f97316', '#e11d48'] },
  { id: 'crown', name: 'Golden ring', level: 14, colors: ['#d4a017', '#fde68a'] },
  { id: 'cosmos', name: 'Cosmos ring', level: 20, colors: ['#a74f21', '#ec4899'] },
] as const;

// ─── what the server answers ─────────────────────────────────────────────────

export interface JourneyMoment {
  id: string;
  kind: 'badge' | 'level' | 'streak' | 'goal' | 'milestone' | 'perfect' | 'challenge';
  title: string;
  text: string;
  icon: string;
}
export interface JourneyLimits {
  habits: number;
  goals: number;
  boards: number;
  challenges: number;
  people: number;
  storageMb: number;
}
export interface JourneyScore {
  /** Null until there is something to measure. */
  total: number | null;
  parts: { id: ScorePart; value: number | null; weight: number }[];
}
export interface JourneyState {
  today: string;
  timeZone: string;
  me: JourneyPerson;
  prefs: JourneyPrefs;
  /** Chosen frame. */
  frame: string | null;
  xp: number;
  counts: JourneyCounts;
  badges: { id: string; at: string }[];
  streak: { current: number; longest: number; doneToday: boolean };
  protection: { left: number; perMonth: number };
  habits: JourneyHabit[];
  /** The last 35 days, for every habit. */
  days: HabitDay[];
  goals: JourneyGoal[];
  plan: DayPlan;
  /** Whether today's journal has something in it (never what). */
  journalToday: boolean;
  focus: FocusSession | null;
  focusToday: number;
  future: Partial<Record<FutureHorizon, FutureStop>>;
  /** Plants of habits that were deleted; the garden never loses anything. */
  garden: GardenPast[];
  score: JourneyScore;
  /** The last finished things, newest first. */
  recent: { id: string; title: string; icon: string; xp: number; at: string }[];
  invites: number;
  moments: JourneyMoment[];
  limits: JourneyLimits;
  /** Bytes of pictures and files. */
  storageUsed: number;
}
export interface GardenPast {
  name: string;
  icon: string;
  color: string;
  total: number;
}
export interface JourneyChangedEvent {
  scope: 'me' | 'social';
}
export interface JourneyFile {
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}
export const JOURNEY_FILE_MAX_BYTES = 10 * 1024 * 1024;

export interface JourneyDayStat {
  date: string;
  planned: number;
  done: number;
}
export interface JourneyAnalytics {
  from: string;
  to: string;
  days: JourneyDayStat[];
  planned: number;
  done: number;
  /** The period of the same length before it. */
  before: { planned: number; done: number };
  bestWeekday: { day: number; rate: number } | null;
  habits: {
    habitId: string;
    name: string;
    icon: string;
    color: string;
    planned: number;
    done: number;
    longest: number;
  }[];
  categories: { id: string; name: string; color: string; planned: number; done: number }[];
  goals: { reached: number; active: number; milestones: number };
  focusMinutes: number;
  xp: number;
  moods: { date: string; mood: number | null; energy: number | null }[];
  longest: number;
}
export interface JourneyWrapped {
  year: number;
  /** False while the year is still going. */
  complete: boolean;
  habitsDone: number;
  activeDays: number;
  longestStreak: number;
  goalsReached: number;
  milestones: number;
  focusMinutes: number;
  journalDays: number;
  xp: number;
  badges: string[];
  months: { month: number; done: number; planned: number }[];
  bestMonth: number | null;
  topHabits: { name: string; icon: string; color: string; done: number }[];
  bigMoments: { title: string; date: string; icon: string }[];
  lastYear: { habitsDone: number; goalsReached: number } | null;
}
export interface JourneyCalendarItem {
  id: string;
  kind: 'habit' | 'goal' | 'milestone' | 'step' | 'challenge' | 'review';
  date: string;
  title: string;
  icon: string;
  color: string;
  state: 'done' | 'missed' | 'rest' | 'upcoming' | 'open';
  goalId?: string;
  habitId?: string;
  time?: string;
}

// ─── Console ─────────────────────────────────────────────────────────────────

const limit = z.number().int().min(1).max(10_000);
const LimitsSchema = z
  .object({
    habits: limit,
    goals: limit,
    boards: limit,
    challenges: limit,
    people: z.number().int().min(1).max(100),
    storageMb: z.number().int().min(1).max(100_000),
  })
  .strict();
/** Console → Features & modules → My Journey. Which plan has what is in the plans themselves. */
export const JourneyPolicySchema = z
  .object({
    /** For whoever has My Journey Plus. */
    plus: LimitsSchema,
    /** For everyone else. */
    standard: LimitsSchema,
    /** Protection credits a month. */
    protection: z.number().int().min(0).max(31),
    /** SampConnect points for a day with everything planned done; 0 = none. */
    dayPoints: z.number().int().min(0).max(50),
  })
  .strict();
export type JourneyPolicy = z.infer<typeof JourneyPolicySchema>;
export const DEFAULT_JOURNEY_POLICY: JourneyPolicy = {
  plus: { habits: 200, goals: 300, boards: 20, challenges: 20, people: 50, storageMb: 500 },
  standard: { habits: 10, goals: 10, boards: 2, challenges: 3, people: 10, storageMb: 50 },
  protection: 2,
  dayPoints: 10,
};
export interface JourneyPolicyView {
  policy: JourneyPolicy;
  updatedAt: string | null;
  /** How much it is used. Never who, or what they wrote. */
  use: { people: number; activeWeek: number; habits: number; goals: number; challenges: number };
}

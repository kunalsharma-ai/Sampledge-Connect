/**
 * Brain Performance Center scoring engine (docs/brain-performance.md).
 *
 * Pure and deterministic: the API feeds it the verified runs it stored after replaying each
 * Brain & Skills Arena game, and the dashboard shows what comes out. Nothing here trusts a
 * number the player's device sent: runs only exist once the server has replayed the moves.
 *
 * Five separate records, never mixed:
 *  1. Game points       - the ONE reward wallet (docs/game-competition.md), not computed here.
 *  2. Category scores   - 0-100 per dashboard category, from normalised runs.
 *  3. Brain Performance Index (BPI) - 0-100, from category scores and how many were played.
 *  4. IQ-style score    - 70-130, a fixed linear restyle of the BPI. Entertainment only.
 *  5. Ranking           - position among people who opted in, worked out when a board is read.
 *
 * These are game scores. They are not a clinical or validated IQ measure and must never be the
 * basis for hiring, promotion, appraisal, pay or discipline (BRAIN_PERFORMANCE_DISCLAIMER).
 */
import { z } from 'zod';
import { brainGame } from './brain-registry.js';
import type { Difficulty } from './games-solo.js';

export const BRAIN_PERFORMANCE_DISCLAIMER =
  'Game-based performance score for practice and friendly competition. It is not a clinical or ' +
  'validated IQ result and must not be used for hiring, promotion, appraisal, pay or discipline.';
export const IQ_STYLE_LABEL = 'Illustrative score – not a validated IQ result';

// ------------------------------------------------------------------ categories

export const PERF_CATEGORIES = [
  'typing',
  'math',
  'geography',
  'memory',
  'attention',
  'logic',
  'language',
] as const;
export type PerfCategory = (typeof PERF_CATEGORIES)[number];

export interface PerfCategoryInfo {
  id: PerfCategory;
  label: string;
  emoji: string;
  /** Gradient for the card and ring. */
  colors: [string, string];
  /** What the card shows (metric keys the API fills). */
  metrics: string[];
  /** Expected good pace (correct answers per minute) by mode, for the speed part of a run. */
  pace: Record<PerfMode, number>;
}

/** Arena categories (BRAIN_CATEGORIES of the arena shell) folded into the 7 dashboard ones. */
export const ARENA_TO_PERF: Record<string, PerfCategory | null> = {
  typing: 'typing',
  math: 'math',
  geography: 'geography',
  flags: 'geography',
  memory: 'memory',
  attention: 'attention',
  reaction: 'attention',
  logic: 'logic',
  tricky: 'logic',
  iq: 'logic',
  language: 'language',
  knowledge: 'language',
  logos: 'attention',
  // Mixed collections count under the category of the game they wrap (or not at all).
  training: null,
  daily: null,
  battles: null,
};

export const PERF_CATEGORY_INFO: Record<PerfCategory, PerfCategoryInfo> = {
  typing: {
    id: 'typing',
    label: 'Typing',
    emoji: '⌨️',
    colors: ['#FDC943', '#189060'],
    metrics: ['wpm', 'accuracy', 'consistency', 'errorPct', 'improvement'],
    // Typing pace is words per minute.
    pace: { easy: 30, medium: 45, hard: 60, impossible: 80 },
  },
  math: {
    id: 'math',
    label: 'Mathematics',
    emoji: '➗',
    colors: ['#F59E0B', '#EF4444'],
    metrics: ['accuracy', 'avgSolveMs', 'correct', 'hardestMode', 'consistency'],
    pace: { easy: 14, medium: 11, hard: 8, impossible: 5 },
  },
  geography: {
    id: 'geography',
    label: 'Geography',
    emoji: '🌍',
    colors: ['#10B981', '#63AB89'],
    metrics: ['correct', 'accuracy', 'avgSolveMs', 'hardestMode', 'consistency'],
    pace: { easy: 12, medium: 10, hard: 8, impossible: 6 },
  },
  memory: {
    id: 'memory',
    label: 'Memory',
    emoji: '🧠',
    colors: ['#C4693D', '#EC4899'],
    metrics: ['accuracy', 'completionPct', 'avgSolveMs', 'hardestMode'],
    pace: { easy: 8, medium: 7, hard: 6, impossible: 5 },
  },
  attention: {
    id: 'attention',
    label: 'Attention',
    emoji: '🎯',
    colors: ['#F43F5E', '#F97316'],
    metrics: ['accuracy', 'correct', 'avgSolveMs', 'consistency', 'hardestMode'],
    pace: { easy: 16, medium: 14, hard: 12, impossible: 10 },
  },
  logic: {
    id: 'logic',
    label: 'Logic',
    emoji: '🧩',
    colors: ['#189060', '#FDC943'],
    metrics: ['accuracy', 'correct', 'avgSolveMs', 'hardestMode', 'completionPct'],
    pace: { easy: 6, medium: 5, hard: 4, impossible: 3 },
  },
  language: {
    id: 'language',
    label: 'Language',
    emoji: '📚',
    colors: ['#84CC16', '#14B8A6'],
    metrics: ['accuracy', 'correct', 'avgSolveMs', 'completionPct', 'consistency'],
    pace: { easy: 12, medium: 10, hard: 8, impossible: 6 },
  },
};

// ------------------------------------------------------------------ modes and timers

/** The four modes the dashboard shows. The six-level game ladder folds into them. */
export const PERF_MODES = ['easy', 'medium', 'hard', 'impossible'] as const;
export type PerfMode = (typeof PERF_MODES)[number];
export const PERF_MODE_LABELS: Record<PerfMode, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  impossible: 'Impossible',
};
export const PERF_MODE_COLORS: Record<PerfMode, [string, string]> = {
  easy: ['#22C55E', '#14B8A6'],
  medium: ['#FDC943', '#189060'],
  hard: ['#F97316', '#EF4444'],
  impossible: ['#A74F21', '#0F1D17'],
};
export function perfMode(d: Difficulty | null | undefined): PerfMode {
  switch (d) {
    case 'medium':
      return 'medium';
    case 'hard':
    case 'expert':
      return 'hard';
    case 'impossible':
      return 'impossible';
    default:
      return 'easy';
  }
}

/**
 * Highest score a run can reach on each level. Mastering Easy can't beat a good Hard run, so the
 * index rewards stepping up. Beginner/Expert sit between their neighbours.
 */
export const DIFFICULTY_CEILING: Record<Difficulty, number> = {
  beginner: 62,
  easy: 70,
  medium: 82,
  hard: 92,
  expert: 96,
  impossible: 100,
};

/** Standard timer presets per mode (seconds). Admins override per game. */
export const TIMER_PRESETS: Record<PerfMode, number> = {
  easy: 120,
  medium: 90,
  hard: 60,
  impossible: 30,
};
/** Challenge lengths offered next to the presets (seconds; 0 = unlimited practice). */
export const CHALLENGE_LENGTHS = [15, 30, 60, 120, 300, 600, 0] as const;
export type ChallengeLength = (typeof CHALLENGE_LENGTHS)[number];
export function challengeLabel(s: number): string {
  if (s === 0) return 'Unlimited practice';
  if (s < 60) return s === 15 ? '15-second speed round' : `${s}-second challenge`;
  if (s === 600) return '10-minute practice';
  return `${s / 60}-minute challenge`;
}

// ------------------------------------------------------------------ settings

const LevelRuleSchema = z.object({
  minIndex: z.number().min(0).max(100),
  minRuns: z.number().int().min(0).max(10_000),
  minPoints: z.number().int().min(0).max(10_000_000),
  minCategories: z.number().int().min(0).max(7),
});
export type LevelRule = z.infer<typeof LevelRuleSchema>;

export const PERF_LEVELS = [
  'beginner',
  'developing',
  'intermediate',
  'advanced',
  'expert',
  'master',
  'genius',
] as const;
export type PerfLevel = (typeof PERF_LEVELS)[number];

export interface PerfLevelInfo {
  id: PerfLevel;
  label: string;
  badge: string;
  colors: [string, string];
}
export const PERF_LEVEL_INFO: Record<PerfLevel, PerfLevelInfo> = {
  beginner: { id: 'beginner', label: 'Beginner', badge: '🌱', colors: ['#8FA99B', '#5F776B'] },
  developing: {
    id: 'developing',
    label: 'Developing',
    badge: '🌿',
    colors: ['#22C55E', '#16A34A'],
  },
  intermediate: {
    id: 'intermediate',
    label: 'Intermediate',
    badge: '🔷',
    colors: ['#FDC943', '#068456'],
  },
  advanced: { id: 'advanced', label: 'Advanced', badge: '🚀', colors: ['#BD6236', '#EC4899'] },
  expert: { id: 'expert', label: 'Expert', badge: '💎', colors: ['#FDC943', '#A74F21'] },
  master: { id: 'master', label: 'Master', badge: '👑', colors: ['#F59E0B', '#DC2626'] },
  genius: {
    id: 'genius',
    label: 'Genius-Level Game Achievement',
    badge: '🌟',
    colors: ['#FDE047', '#C4693D'],
  },
};

export const DEFAULT_LEVEL_RULES: Record<PerfLevel, LevelRule> = {
  beginner: { minIndex: 0, minRuns: 0, minPoints: 0, minCategories: 0 },
  developing: { minIndex: 30, minRuns: 5, minPoints: 100, minCategories: 1 },
  intermediate: { minIndex: 50, minRuns: 12, minPoints: 400, minCategories: 2 },
  advanced: { minIndex: 70, minRuns: 25, minPoints: 1000, minCategories: 3 },
  expert: { minIndex: 85, minRuns: 50, minPoints: 2500, minCategories: 5 },
  master: { minIndex: 92, minRuns: 90, minPoints: 5000, minCategories: 6 },
  genius: { minIndex: 97, minRuns: 150, minPoints: 10000, minCategories: 7 },
};

export const PERF_BOARD_SCOPES = ['off', 'team', 'department', 'org'] as const;
export type PerfBoardScope = (typeof PERF_BOARD_SCOPES)[number];
export const MANAGER_VIEWS = ['none', 'aggregate', 'team'] as const;
export type ManagerView = (typeof MANAGER_VIEWS)[number];

const ModeSecondsSchema = z.object({
  easy: z.number().int().min(0).max(3600),
  medium: z.number().int().min(0).max(3600),
  hard: z.number().int().min(0).max(3600),
  impossible: z.number().int().min(0).max(3600),
});

export const BrainPerfSettingsSchema = z.object({
  /** Off = no new runs are scored and the dashboard says tracking is paused. */
  enabled: z.boolean().default(true),
  /** Weight of accuracy vs speed inside one run (they add to 100). */
  accuracyWeight: z.number().int().min(40).max(90).default(60),
  /** Days of play that count (older runs drop out, so no label is permanent). */
  windowDays: z.number().int().min(14).max(365).default(90),
  /** Runs per category that count (most recent first). */
  runsPerCategory: z.number().int().min(5).max(100).default(30),
  /** Default timers per mode, and overrides per game id. */
  timers: ModeSecondsSchema.default(TIMER_PRESETS),
  gameTimers: z.record(z.string().max(80), ModeSecondsSchema.partial()).default({}),
  /** Levels: thresholds people can read (Admin → Brain performance). */
  levels: z
    .object({
      beginner: LevelRuleSchema,
      developing: LevelRuleSchema,
      intermediate: LevelRuleSchema,
      advanced: LevelRuleSchema,
      expert: LevelRuleSchema,
      master: LevelRuleSchema,
      genius: LevelRuleSchema,
    })
    .default(DEFAULT_LEVEL_RULES),
  /** Widest leaderboard people may opt into. Individual entries always need the person's opt-in. */
  leaderboard: z.enum(PERF_BOARD_SCOPES).default('org'),
  /** What managers see about their reports: nothing, aggregates only, or opted-in team detail. */
  managerView: z.enum(MANAGER_VIEWS).default('aggregate'),
  /** Smallest group an aggregate report may describe (keeps reports anonymous). */
  minGroupSize: z.number().int().min(3).max(50).default(5),
});
export type BrainPerfSettings = z.infer<typeof BrainPerfSettingsSchema>;
export const DEFAULT_BRAIN_PERF_SETTINGS: BrainPerfSettings = BrainPerfSettingsSchema.parse({});

/** Time limit for one game and level: game override, else the mode default (0 = unlimited). */
export function timerFor(s: BrainPerfSettings, game: string, d: Difficulty | null): number {
  const m = perfMode(d);
  return s.gameTimers[game]?.[m] ?? s.timers[m];
}

// ------------------------------------------------------------------ runs

/** One verified, finished arena game (stored by the API after server replay). */
export interface BrainRun {
  id: string;
  game: string;
  category: PerfCategory;
  difficulty: Difficulty;
  /** Correct and wrong answers (typing: words right / words with errors). */
  right: number;
  wrong: number;
  elapsedMs: number;
  /** Typing only: net words per minute the server worked out from the replay. */
  wpm?: number | null;
  /** Reached the end (won / cleared) rather than ran out of lives. */
  completed: boolean;
  /** Wallet points the run earned (record 1, shown, not scored). */
  points: number;
  at: Date | string;
}

/** Pieces of a run's normalised score, shown on "How is this worked out?". */
export interface RunScore {
  accuracy: number; // 0-1
  speed: number; // 0-1
  /** How much this run counts (short or tiny runs count less), 0.2-1. */
  weight: number;
  ceiling: number;
  score: number; // 0-100
}

export function runAccuracy(r: Pick<BrainRun, 'right' | 'wrong' | 'completed'>): number {
  const n = r.right + r.wrong;
  if (n > 0) return r.right / n;
  return r.completed ? 1 : 0;
}

/**
 * Normalised score of one run. Speed is measured as pace (answers or words per minute against the
 * category's expected pace for that mode), so a 30-second round and a 10-minute session land on the
 * same scale. A run's weight grows with answers given and saturates at 12, so long sessions don't
 * outweigh short ones beyond a point.
 */
export function scoreRun(
  r: BrainRun,
  s: BrainPerfSettings = DEFAULT_BRAIN_PERF_SETTINGS,
): RunScore {
  const info = PERF_CATEGORY_INFO[r.category];
  const mode = perfMode(r.difficulty);
  const accuracy = clamp01(runAccuracy(r));
  const minutes = Math.max(r.elapsedMs, 5_000) / 60_000;
  const pace = r.category === 'typing' && r.wpm != null ? r.wpm : r.right / minutes;
  const speed = clamp01(pace / info.pace[mode]);
  const items =
    r.category === 'typing'
      ? Math.max(r.right + r.wrong, (r.wpm ?? 0) * minutes)
      : r.right + r.wrong;
  const weight = Math.max(0.2, Math.min(1, items / 12));
  const aw = s.accuracyWeight / 100;
  const raw = (aw * accuracy + (1 - aw) * speed) * (r.completed ? 1 : 0.9);
  const ceiling = DIFFICULTY_CEILING[r.difficulty] ?? 70;
  return { accuracy, speed, weight, ceiling, score: round1(raw * ceiling) };
}

// ------------------------------------------------------------------ category scores

export interface CategoryScore {
  category: PerfCategory;
  /** 0-100, null when nothing played in the window. */
  score: number | null;
  runs: number;
  /** Fewer than 3 runs: shown as "early estimate". */
  provisional: boolean;
  accuracy: number | null; // 0-1
  /** Average time per answer (ms). */
  avgSolveMs: number | null;
  correct: number;
  /** 0-100: how steady run scores are (100 = identical every time). */
  consistency: number | null;
  best: number | null;
  wpm: number | null;
  bestWpm: number | null;
  errorPct: number | null;
  completionPct: number | null;
  hardestMode: PerfMode | null;
  /** Change vs the previous window half, in points (null when no earlier runs). */
  improvement: number | null;
}

const HALF_LIFE_DAYS = 21;

function at(r: BrainRun): number {
  return typeof r.at === 'string' ? Date.parse(r.at) : r.at.getTime();
}

/** Recent runs inside the settings window, newest first. */
export function windowRuns(runs: BrainRun[], now: Date, s: BrainPerfSettings): BrainRun[] {
  const from = now.getTime() - s.windowDays * 86_400_000;
  return runs
    .filter((r) => at(r) >= from && at(r) <= now.getTime() + 60_000)
    .sort((a, b) => at(b) - at(a));
}

export function categoryScore(
  category: PerfCategory,
  allRuns: BrainRun[],
  now: Date,
  s: BrainPerfSettings = DEFAULT_BRAIN_PERF_SETTINGS,
): CategoryScore {
  const runs = windowRuns(
    allRuns.filter((r) => r.category === category),
    now,
    s,
  ).slice(0, s.runsPerCategory);
  const empty: CategoryScore = {
    category,
    score: null,
    runs: 0,
    provisional: true,
    accuracy: null,
    avgSolveMs: null,
    correct: 0,
    consistency: null,
    best: null,
    wpm: null,
    bestWpm: null,
    errorPct: null,
    completionPct: null,
    hardestMode: null,
    improvement: null,
  };
  if (!runs.length) return empty;
  const scored = runs.map((r) => ({ r, x: scoreRun(r, s) }));
  let wsum = 0;
  let total = 0;
  for (const { r, x } of scored) {
    const ageDays = (now.getTime() - at(r)) / 86_400_000;
    const w = x.weight * Math.pow(0.5, Math.max(0, ageDays) / HALF_LIFE_DAYS);
    wsum += w;
    total += w * x.score;
  }
  const score = wsum > 0 ? round1(total / wsum) : 0;
  const right = sum(runs.map((r) => r.right));
  const answered = right + sum(runs.map((r) => r.wrong));
  const ms = sum(runs.map((r) => r.elapsedMs));
  const scores = scored.map((x) => x.x.score);
  const mean = sum(scores) / scores.length;
  const sd = Math.sqrt(sum(scores.map((v) => (v - mean) ** 2)) / scores.length);
  const typed = runs.filter((r) => r.wpm != null);
  const order: PerfMode[] = [...PERF_MODES];
  const hardest = runs
    .filter((r) => r.completed || runAccuracy(r) >= 0.7)
    .map((r) => perfMode(r.difficulty))
    .sort((a, b) => order.indexOf(b) - order.indexOf(a))[0];
  // Improvement: newer half vs older half of the window (by run order).
  const half = Math.floor(scores.length / 2);
  const improvement =
    half >= 1 ? round1(avg(scores.slice(0, half)) - avg(scores.slice(half, half * 2))) : null;
  return {
    category,
    score,
    runs: runs.length,
    provisional: runs.length < 3,
    accuracy: answered ? right / answered : avg(runs.map((r) => runAccuracy(r))),
    avgSolveMs: answered ? Math.round(ms / answered) : null,
    correct: right,
    consistency: scores.length >= 2 ? Math.round(Math.max(0, 100 - sd * 2.5)) : null,
    best: Math.max(...scores),
    wpm: typed.length ? round1(avg(typed.map((r) => r.wpm ?? 0))) : null,
    bestWpm: typed.length ? Math.max(...typed.map((r) => r.wpm ?? 0)) : null,
    errorPct:
      category === 'typing' && answered ? round1((100 * (answered - right)) / answered) : null,
    completionPct: Math.round((100 * runs.filter((r) => r.completed).length) / runs.length),
    hardestMode: hardest ?? null,
    improvement,
  };
}

// ------------------------------------------------------------------ index, IQ-style, level

/** Coverage factor: playing fewer categories caps the index (1 category = 0.7, 4+ = 1). */
export function coverageFactor(played: number): number {
  return played <= 0 ? 0 : Math.min(1, 0.6 + 0.1 * played);
}

export function brainIndex(cats: CategoryScore[]): number | null {
  const played = cats.filter((c) => c.score != null);
  if (!played.length) return null;
  return round1(avg(played.map((c) => c.score ?? 0)) * coverageFactor(played.length));
}

/** IQ-style score: 70 + 0.6 × index, so 0-100 maps to 70-130. Entertainment scale only. */
export function iqStyleScore(index: number | null): number | null {
  return index == null ? null : Math.round(70 + 0.6 * index);
}

export interface LevelProgress {
  level: PerfLevel;
  next: PerfLevel | null;
  /** 0-1 towards the next level (the slowest requirement). */
  progress: number;
  /** What's still missing for the next level, in plain words. */
  needs: string[];
}

export function perfLevelFor(
  input: { index: number | null; runs: number; points: number; categories: number },
  rules: Record<PerfLevel, LevelRule> = DEFAULT_LEVEL_RULES,
): LevelProgress {
  const meets = (l: PerfLevel) => {
    const r = rules[l];
    return (
      (input.index ?? 0) >= r.minIndex &&
      input.runs >= r.minRuns &&
      input.points >= r.minPoints &&
      input.categories >= r.minCategories
    );
  };
  let i = 0;
  while (i + 1 < PERF_LEVELS.length && meets(PERF_LEVELS[i + 1]!)) i++;
  const level = PERF_LEVELS[i]!;
  const next = PERF_LEVELS[i + 1] ?? null;
  if (!next) return { level, next: null, progress: 1, needs: [] };
  const r = rules[next];
  const parts: [number, number, string][] = [
    [input.index ?? 0, r.minIndex, `index ${r.minIndex}`],
    [input.runs, r.minRuns, `${r.minRuns} games in the last window`],
    [input.points, r.minPoints, `${r.minPoints.toLocaleString('en')} SC`],
    [input.categories, r.minCategories, `${r.minCategories} categories played`],
  ];
  const ratios = parts.map(([v, need]) => (need <= 0 ? 1 : Math.min(1, v / need)));
  return {
    level,
    next,
    progress: Math.min(...ratios),
    needs: parts.filter(([v, need]) => v < need).map(([, , label]) => label),
  };
}

// ------------------------------------------------------------------ difficulty progression

export interface ModeProgress {
  mode: PerfMode;
  /** Distinct games cleared on this mode (accuracy ≥ 70% or completed). */
  cleared: number;
  total: number;
  pct: number;
  runs: number;
}

export function modeProgress(runs: BrainRun[], catalogueSize: number): ModeProgress[] {
  return PERF_MODES.map((mode) => {
    const here = runs.filter((r) => perfMode(r.difficulty) === mode);
    const cleared = new Set(
      here.filter((r) => r.completed && runAccuracy(r) >= 0.7).map((r) => r.game.split('/')[0]),
    ).size;
    const total = Math.max(catalogueSize, cleared, 1);
    return { mode, cleared, total, pct: Math.round((100 * cleared) / total), runs: here.length };
  });
}

// ------------------------------------------------------------------ achievements

export interface PerfAchievement {
  id: string;
  title: string;
  emoji: string;
  description: string;
  earned: boolean;
  /** 0-1 towards it. */
  progress: number;
}

const PERF_ACHIEVEMENTS: {
  id: string;
  title: string;
  emoji: string;
  description: string;
  need: number;
  value: (x: AchievementInput) => number;
}[] = [
  {
    id: 'first',
    title: 'First steps',
    emoji: '👣',
    description: 'Finish your first arena game',
    need: 1,
    value: (x) => x.totalRuns,
  },
  {
    id: 'ten',
    title: 'Warming up',
    emoji: '🔥',
    description: 'Finish 10 arena games',
    need: 10,
    value: (x) => x.totalRuns,
  },
  {
    id: 'hundred',
    title: 'Centurion',
    emoji: '💯',
    description: 'Finish 100 arena games',
    need: 100,
    value: (x) => x.totalRuns,
  },
  {
    id: 'all7',
    title: 'All-rounder',
    emoji: '🌈',
    description: 'Play all 7 categories',
    need: 7,
    value: (x) => x.categories,
  },
  {
    id: 'hard',
    title: 'Up a gear',
    emoji: '⚙️',
    description: 'Clear a game on Hard',
    need: 1,
    value: (x) => x.clearedHard,
  },
  {
    id: 'impossible',
    title: 'Impossible made possible',
    emoji: '💀',
    description: 'Clear a game on Impossible',
    need: 1,
    value: (x) => x.clearedImpossible,
  },
  {
    id: 'perfect',
    title: 'Flawless',
    emoji: '✨',
    description: 'A run with 100% accuracy (10+ answers)',
    need: 1,
    value: (x) => x.perfectRuns,
  },
  {
    id: 'streak7',
    title: 'Week of practice',
    emoji: '📅',
    description: 'Practise 7 days in a row',
    need: 7,
    value: (x) => x.bestStreak,
  },
  {
    id: 'wpm60',
    title: 'Swift fingers',
    emoji: '⌨️',
    description: 'Type 60 WPM in a test',
    need: 60,
    value: (x) => x.bestWpm,
  },
  {
    id: 'index70',
    title: 'Advanced mind',
    emoji: '🚀',
    description: 'Reach an index of 70',
    need: 70,
    value: (x) => x.index,
  },
  {
    id: 'index85',
    title: 'Expert mind',
    emoji: '💎',
    description: 'Reach an index of 85',
    need: 85,
    value: (x) => x.index,
  },
  {
    id: 'hours10',
    title: 'Dedicated',
    emoji: '⏱️',
    description: 'Practise for 10 hours',
    need: 10,
    value: (x) => x.hours,
  },
];

export interface AchievementInput {
  totalRuns: number;
  categories: number;
  clearedHard: number;
  clearedImpossible: number;
  perfectRuns: number;
  bestStreak: number;
  bestWpm: number;
  index: number;
  hours: number;
}

export function perfAchievements(x: AchievementInput): PerfAchievement[] {
  return PERF_ACHIEVEMENTS.map((a) => {
    const v = a.value(x);
    return {
      id: a.id,
      title: a.title,
      emoji: a.emoji,
      description: a.description,
      earned: v >= a.need,
      progress: Math.min(1, v / a.need),
    };
  });
}

// ------------------------------------------------------------------ streak and trends

/** Days in a row with at least one run, ending today or yesterday (tzOffsetMin = local - UTC). */
export function practiceStreak(
  runs: BrainRun[],
  now: Date,
  tzOffsetMin = 0,
): { current: number; best: number } {
  const day = (t: number) => Math.floor((t + tzOffsetMin * 60_000) / 86_400_000);
  const days = [...new Set(runs.map((r) => day(at(r))))].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && days[i] === days[i - 1]! + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  const today = day(now.getTime());
  const last = days[days.length - 1];
  const current = last === today || last === today - 1 ? run : 0;
  return { current, best };
}

export interface TrendPoint {
  /** Week or month start (ISO date). */
  from: string;
  score: number | null;
  accuracy: number | null;
  avgSolveMs: number | null;
  runs: number;
}

/** Average run score per bucket (7 days for weekly, 30 for monthly), oldest first. */
export function perfTrend(
  runs: BrainRun[],
  now: Date,
  bucketDays: 7 | 30,
  buckets: number,
  s: BrainPerfSettings = DEFAULT_BRAIN_PERF_SETTINGS,
): TrendPoint[] {
  const out: TrendPoint[] = [];
  const end = now.getTime();
  for (let i = buckets - 1; i >= 0; i--) {
    const to = end - i * bucketDays * 86_400_000;
    const from = to - bucketDays * 86_400_000;
    const here = runs.filter((r) => at(r) > from && at(r) <= to);
    const right = sum(here.map((r) => r.right));
    const answered = right + sum(here.map((r) => r.wrong));
    out.push({
      from: new Date(from).toISOString().slice(0, 10),
      score: here.length ? round1(avg(here.map((r) => scoreRun(r, s).score))) : null,
      accuracy: answered ? right / answered : null,
      avgSolveMs: answered ? Math.round(sum(here.map((r) => r.elapsedMs)) / answered) : null,
      runs: here.length,
    });
  }
  return out;
}

/**
 * Improvement %: last 30 days' average run score vs the 30 days before. Null when there is no
 * earlier score to compare with (never an invented percentage).
 */
export function improvementPct(
  runs: BrainRun[],
  now: Date,
  s = DEFAULT_BRAIN_PERF_SETTINGS,
): number | null {
  const [prev, cur] = perfTrend(runs, now, 30, 2, s);
  if (!prev?.score || cur?.score == null) return null;
  return Math.round((100 * (cur.score - prev.score)) / prev.score);
}

// ------------------------------------------------------------------ recommendations

export interface PracticeTip {
  category: PerfCategory;
  mode: PerfMode;
  reason: string;
}

/** Up to 3 suggestions: categories never played, then the weakest, then one to step up a mode. */
export function perfRecommend(cats: CategoryScore[]): PracticeTip[] {
  const tips: PracticeTip[] = [];
  for (const c of cats.filter((c) => c.score == null))
    tips.push({ category: c.category, mode: 'easy', reason: 'Not played yet: try it on Easy' });
  const played = cats
    .filter((c) => c.score != null)
    .sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
  const weakest = played[0];
  if (weakest)
    tips.push({
      category: weakest.category,
      mode: weakest.hardestMode ?? 'easy',
      reason:
        weakest.accuracy != null && weakest.accuracy < 0.75
          ? `Accuracy is ${Math.round(weakest.accuracy * 100)}%: slow down and aim for 80%+`
          : 'Your lowest category right now',
    });
  const order: PerfMode[] = [...PERF_MODES];
  const ready = played
    .filter((c) => (c.accuracy ?? 0) >= 0.85 && c.hardestMode && c.hardestMode !== 'impossible')
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
  if (ready?.hardestMode)
    tips.push({
      category: ready.category,
      mode: order[order.indexOf(ready.hardestMode) + 1]!,
      reason: `${Math.round((ready.accuracy ?? 0) * 100)}% accurate on ${PERF_MODE_LABELS[ready.hardestMode]}: step up`,
    });
  const seen = new Set<string>();
  return tips.filter((t) => !seen.has(t.category) && !!seen.add(t.category)).slice(0, 3);
}

// ------------------------------------------------------------------ whole snapshot

export interface PerfSnapshot {
  enabled: boolean;
  index: number | null;
  iqStyle: number | null;
  provisional: boolean;
  level: LevelProgress;
  categories: CategoryScore[];
  modes: ModeProgress[];
  totals: {
    runs: number;
    hours: number;
    accuracy: number | null;
    avgResponseMs: number | null;
    points: number;
    personalBest: number | null;
    streak: number;
    bestStreak: number;
    improvementPct: number | null;
  };
  weekly: TrendPoint[];
  monthly: TrendPoint[];
  achievements: PerfAchievement[];
  highestAchievement: PerfAchievement | null;
  recommended: PracticeTip[];
  rulesVersion: number;
  computedAt: string;
}

/**
 * Everything the dashboard shows for one person, from their verified runs. `points` is their
 * Brain Arena wallet total (record 1); `catalogueSize` is how many distinct arena games exist.
 */
export function buildSnapshot(input: {
  runs: BrainRun[];
  points: number;
  now: Date;
  settings?: BrainPerfSettings;
  catalogueSize: number;
  tzOffsetMin?: number;
  rulesVersion?: number;
}): PerfSnapshot {
  const s = input.settings ?? DEFAULT_BRAIN_PERF_SETTINGS;
  const { now } = input;
  const all = [...input.runs].sort((a, b) => at(b) - at(a));
  const recent = windowRuns(all, now, s);
  const categories = PERF_CATEGORIES.map((c) => categoryScore(c, all, now, s));
  const played = categories.filter((c) => c.score != null).length;
  const index = brainIndex(categories);
  const level = perfLevelFor(
    { index, runs: recent.length, points: input.points, categories: played },
    s.levels,
  );
  const right = sum(all.map((r) => r.right));
  const answered = right + sum(all.map((r) => r.wrong));
  const ms = sum(all.map((r) => r.elapsedMs));
  const streak = practiceStreak(all, now, input.tzOffsetMin ?? 0);
  const cleared = (m: PerfMode) =>
    all.filter((r) => perfMode(r.difficulty) === m && r.completed && runAccuracy(r) >= 0.7).length;
  const ach = perfAchievements({
    totalRuns: all.length,
    categories: new Set(all.map((r) => r.category)).size,
    clearedHard: cleared('hard'),
    clearedImpossible: cleared('impossible'),
    perfectRuns: all.filter((r) => r.wrong === 0 && r.right >= 10).length,
    bestStreak: streak.best,
    bestWpm: Math.max(0, ...all.map((r) => r.wpm ?? 0)),
    index: index ?? 0,
    hours: ms / 3_600_000,
  });
  const earned = ach.filter((a) => a.earned);
  return {
    enabled: s.enabled,
    index,
    iqStyle: iqStyleScore(index),
    provisional: played < 3 || recent.length < 10,
    level,
    categories,
    modes: modeProgress(recent, input.catalogueSize),
    totals: {
      runs: all.length,
      hours: round1(ms / 3_600_000),
      accuracy: answered ? right / answered : null,
      avgResponseMs: answered ? Math.round(ms / answered) : null,
      points: input.points,
      personalBest: all.length ? Math.max(...all.map((r) => scoreRun(r, s).score)) : null,
      streak: streak.current,
      bestStreak: streak.best,
      improvementPct: improvementPct(all, now, s),
    },
    weekly: perfTrend(all, now, 7, 8, s),
    monthly: perfTrend(all, now, 30, 6, s),
    achievements: ach,
    highestAchievement: earned[earned.length - 1] ?? null,
    recommended: perfRecommend(categories),
    rulesVersion: input.rulesVersion ?? 1,
    computedAt: now.toISOString(),
  };
}

// ------------------------------------------------------------------ leaderboard + prefs wire types

export const PERF_BOARDS = ['overall', ...PERF_CATEGORIES] as const;
export type PerfBoard = (typeof PERF_BOARDS)[number];
export const PERF_BOARD_PERIODS = ['week', 'month', 'all'] as const;
export type PerfBoardPeriod = (typeof PERF_BOARD_PERIODS)[number];

export const BrainPerfPrefsSchema = z.object({
  /** Opt-in: off by default. 'team' / 'department' / 'org' = widest board you appear on. */
  leaderboard: z.enum(PERF_BOARD_SCOPES).default('off'),
});
export type BrainPerfPrefs = z.infer<typeof BrainPerfPrefsSchema>;

export interface PerfBoardEntry {
  rank: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  department: string | null;
  team: string | null;
  score: number;
  level: PerfLevel;
  /** Brain Arena rank 1-10 (docs/player-ranks.md). */
  brainLevel: number;
  points: number;
  games: number;
  me: boolean;
}

export interface PerfBoardResponse {
  board: PerfBoard;
  period: PerfBoardPeriod;
  scope: Exclude<PerfBoardScope, 'off'>;
  entries: PerfBoardEntry[];
  /** Your own place even when you're not opted in (only you see it). */
  mine: { rank: number | null; score: number | null; optedIn: boolean };
  departments: string[];
  teams: string[];
}

// ------------------------------------------------------------------ helpers

function clamp01(v: number) {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}
function round1(v: number) {
  return Math.round(v * 10) / 10;
}
function sum(xs: number[]) {
  return xs.reduce((a, b) => a + b, 0);
}
function avg(xs: number[]) {
  return xs.length ? sum(xs) / xs.length : 0;
}

// ------------------------------------------------------------------ game → category

/**
 * Dashboard category of an arena game: from its arena category when known (the arena registry),
 * else from words in its id ('brain-typing-…', 'brain-flags-…'). Null = not a scored brain game.
 */
export function perfCategoryForGame(game: string, arena?: string | null): PerfCategory | null {
  const a = arena ?? brainGame(game.split('/')[0]!)?.arena ?? null;
  if (a && a in ARENA_TO_PERF) return ARENA_TO_PERF[a] ?? null;
  if (!game.startsWith('brain-')) return null;
  const id = game.toLowerCase();
  const rules: [RegExp, PerfCategory][] = [
    [/typ|keyboard|wpm/, 'typing'],
    [/math|arith|calc|number|sum|equation|percent|fraction/, 'math'],
    [/geo|flag|capital|map|country|landmark|continent/, 'geography'],
    [/memor|recall|sequence|simon|pairs/, 'memory'],
    [/attent|logo|reaction|spot|differen|focus|observ|odd-one|stroop/, 'attention'],
    [/logic|tricky|iq|puzzle|pattern|reason|riddle|matrix/, 'logic'],
    [/lang|word|vocab|spell|grammar|knowledge|synonym|idiom/, 'language'],
  ];
  return rules.find(([re]) => re.test(id))?.[1] ?? null;
}

/** GET /v1/brain/performance/me */
export interface BrainPerfMe {
  snapshot: PerfSnapshot;
  /** Lifetime Brain XP, the ten challenge levels and the eight skill scores. */
  progress: import('./brain-progress.js').BrainProgress;
  history: { day: string; index: number | null; iqStyle: number | null }[];
  prefs: BrainPerfPrefs;
  rank: { rank: number; of: number; optedIn: boolean } | null;
  rules: Pick<
    BrainPerfSettings,
    | 'enabled'
    | 'accuracyWeight'
    | 'windowDays'
    | 'runsPerCategory'
    | 'timers'
    | 'levels'
    | 'leaderboard'
  > & { version: number };
  disclaimer: string;
  iqStyleLabel: string;
  canManage: boolean;
  canReport: boolean;
}

/** GET /v1/brain/performance/report */
export interface BrainPerfReportRow {
  name: string;
  people: number;
  avgIndex: number | null;
  games: number;
  categories: Record<string, number | null>;
  levels: Record<string, number>;
}
export interface BrainPerfReport {
  generatedAt: string;
  participation: { active: number; playing: number };
  overall: BrainPerfReportRow | null;
  departments: BrainPerfReportRow[];
  hiddenSmallGroups: number;
  minGroupSize: number;
  managerView: ManagerView;
  individuals: {
    name: string;
    department: string | null;
    index: number | null;
    level: PerfLevel;
    games: number;
  }[];
  disclaimer: string;
}
/** GET /v1/brain/performance/settings (owner) */
export interface BrainPerfAdminSettings {
  settings: BrainPerfSettings;
  version: number;
  defaults: BrainPerfSettings;
  history: { version: number; by: string; at: string }[];
}

/**
 * Brain Arena progression (docs/brain-performance.md → Levels and skills): lifetime Brain XP,
 * ten named challenge levels and eight cognitive skill scores.
 *
 * Pure and deterministic. The API folds each verified run (replayed by the server) into a small
 * running total, once. XP only grows, so a level is never taken away. Skill scores describe
 * recent play and can go down.
 *
 * These describe how someone plays the arena games. They don't measure intelligence, and nothing
 * here claims that playing raises an IQ (BRAIN_PROGRESS_NOTE is shown next to them).
 */
import {
  ARENA_TO_PERF,
  DEFAULT_BRAIN_PERF_SETTINGS,
  runAccuracy,
  scoreRun,
} from './brain-performance.js';
import type { BrainPerfSettings, BrainRun } from './brain-performance.js';
import { BRAIN_GAMES, brainGame } from './brain-registry.js';
import type { Difficulty } from './games-solo.js';

export const BRAIN_PROGRESS_NOTE =
  'Levels and skill scores are game-based performance indicators. They show how you play these ' +
  'games, not your intelligence, and are not a scientific IQ test.';

// ------------------------------------------------------------------ skills

export const COGNITIVE_SKILLS = [
  'memory',
  'logic',
  'mathematics',
  'observation',
  'reasoning',
  'verbal',
  'spatial',
  'reaction',
] as const;
export type CognitiveSkill = (typeof COGNITIVE_SKILLS)[number];

export interface CognitiveSkillInfo {
  id: CognitiveSkill;
  label: string;
  emoji: string;
  colors: [string, string];
  about: string;
  /** Where practice starts from the dashboard. */
  practice: string;
}
export const COGNITIVE_SKILL_INFO: Record<CognitiveSkill, CognitiveSkillInfo> = {
  memory: {
    id: 'memory',
    label: 'Memory',
    emoji: '🧠',
    colors: ['#A855F7', '#EC4899'],
    about: 'Holding and recalling numbers, words, pictures and positions',
    practice: 'brain-digits',
  },
  logic: {
    id: 'logic',
    label: 'Logic',
    emoji: '🧩',
    colors: ['#6366F1', '#22D3EE'],
    about: 'Finding rules, sequences and what must be true',
    practice: 'brain-sequences',
  },
  mathematics: {
    id: 'mathematics',
    label: 'Mathematics',
    emoji: '➗',
    colors: ['#F59E0B', '#EF4444'],
    about: 'Working with numbers quickly and correctly',
    practice: 'brain-quickcalc',
  },
  observation: {
    id: 'observation',
    label: 'Observation',
    emoji: '🔎',
    colors: ['#F43F5E', '#F97316'],
    about: 'Spotting details, differences and hidden things',
    practice: 'brain-differences',
  },
  reasoning: {
    id: 'reasoning',
    label: 'Reasoning',
    emoji: '💡',
    colors: ['#EAB308', '#F97316'],
    about: 'Weighing clues, choices and tricky questions',
    practice: 'brain-reasoning',
  },
  verbal: {
    id: 'verbal',
    label: 'Verbal Ability',
    emoji: '📚',
    colors: ['#84CC16', '#14B8A6'],
    about: 'Words, spelling, grammar and typing',
    practice: 'brain-synonyms',
  },
  spatial: {
    id: 'spatial',
    label: 'Spatial Intelligence',
    emoji: '📐',
    colors: ['#0EA5E9', '#10B981'],
    about: 'Turning, folding and placing shapes, maps and flags',
    practice: 'brain-rotate',
  },
  reaction: {
    id: 'reaction',
    label: 'Reaction Speed',
    emoji: '⚡',
    colors: ['#38BDF8', '#6366F1'],
    about: 'Answering correctly under time pressure',
    practice: 'brain-gonogo',
  },
};

/** Games that train something other than (or besides) their arena section's usual skill. */
const GAME_SKILLS: Record<string, CognitiveSkill[]> = {
  'brain-patternmem': ['memory', 'spatial'],
  'brain-spatial': ['memory', 'spatial'],
  'brain-position': ['memory', 'spatial'],
  'brain-rapid': ['memory', 'reaction'],
  'brain-visualmem': ['memory', 'observation'],
  'brain-stroop': ['observation', 'reaction'],
  'brain-flanker': ['observation', 'reaction'],
  'brain-nextpattern': ['observation', 'logic'],
  'brain-gonogo': ['reaction'],
  'brain-reasoning': ['reasoning', 'logic'],
  'brain-decisions': ['reasoning'],
  'brain-truthlie': ['logic', 'reasoning'],
  'brain-matchstick': ['logic', 'spatial'],
  'brain-oddword': ['logic', 'verbal'],
  'brain-mathtricks': ['reasoning', 'mathematics'],
  'brain-wordpuzzles': ['reasoning', 'verbal'],
  'brain-detective': ['reasoning', 'observation'],
  'brain-beatclock': ['reasoning', 'reaction'],
  'brain-patternid': ['logic'],
  'brain-visuallogic': ['logic', 'spatial'],
  'brain-rotate': ['spatial'],
  'brain-fold': ['spatial'],
  'brain-switch': ['reaction', 'logic'],
  'brain-multitask': ['reaction', 'observation'],
  'brain-risk': ['reasoning', 'mathematics'],
  'brain-geo-map': ['spatial'],
  'brain-geo-outline': ['spatial'],
  'brain-geo-neighbours': ['spatial'],
  'brain-geo-country': ['spatial'],
  'brain-flag-sprint': ['observation', 'reaction'],
  'brain-flag-pairs': ['memory'],
};
/**
 * Usual skill of each arena section. Quizzes that test what someone knows (capitals, history,
 * science, brands) measure recall, so they count towards Memory.
 */
const ARENA_SKILL: Record<string, CognitiveSkill[]> = {
  typing: ['verbal'],
  math: ['mathematics'],
  geography: ['memory'],
  flags: ['observation'],
  memory: ['memory'],
  attention: ['observation'],
  reaction: ['reaction'],
  logic: ['logic'],
  tricky: ['reasoning'],
  iq: ['reasoning'],
  language: ['verbal'],
  knowledge: ['memory'],
  logos: ['observation'],
};
/** Skills a game counts for, main skill first. */
export function skillsForGame(game: string): CognitiveSkill[] {
  const id = game.split('/')[0]!;
  return GAME_SKILLS[id] ?? ARENA_SKILL[brainGame(id)?.arena ?? ''] ?? [];
}
export function gamesForSkill(skill: CognitiveSkill): string[] {
  return BRAIN_GAMES.filter((g) => g.arena in ARENA_TO_PERF && skillsForGame(g.id).includes(skill))
    .sort((a, b) => skillsForGame(a.id).indexOf(skill) - skillsForGame(b.id).indexOf(skill))
    .map((g) => g.id);
}

export interface SkillScore {
  skill: CognitiveSkill;
  /** 0-100, null until something that uses it was played in the window. */
  score: number | null;
  runs: number;
  /** Fewer than 3 games: an early estimate. */
  provisional: boolean;
  /** Newer half of the games against the older half, in points. */
  change: number | null;
}

const at = (r: BrainRun) => (typeof r.at === 'string' ? Date.parse(r.at) : r.at.getTime());
const round1 = (v: number) => Math.round(v * 10) / 10;
const HALF_LIFE_DAYS = 21;
const SECOND_SKILL_WEIGHT = 0.5;

/** The eight skill scores from recent verified runs (same run scoring as the categories). */
export function skillScores(
  runs: BrainRun[],
  now: Date,
  s: BrainPerfSettings = DEFAULT_BRAIN_PERF_SETTINGS,
): SkillScore[] {
  const from = now.getTime() - s.windowDays * 86_400_000;
  const recent = runs.filter((r) => at(r) >= from).sort((a, b) => at(b) - at(a));
  return COGNITIVE_SKILLS.map((skill) => {
    const mine = recent
      .map((r) => ({ r, rank: skillsForGame(r.game).indexOf(skill) }))
      .filter((x) => x.rank >= 0)
      .slice(0, s.runsPerCategory)
      .map(({ r, rank }) => {
        const x = scoreRun(r, s);
        // Reaction Speed looks at pace first; every other skill keeps the usual balance.
        const score =
          skill === 'reaction'
            ? (0.4 * x.accuracy + 0.6 * x.speed * x.accuracy) * x.ceiling
            : x.score;
        const age = Math.max(0, now.getTime() - at(r)) / 86_400_000;
        return {
          score,
          w: x.weight * (rank ? SECOND_SKILL_WEIGHT : 1) * Math.pow(0.5, age / HALF_LIFE_DAYS),
        };
      });
    if (!mine.length) return { skill, score: null, runs: 0, provisional: true, change: null };
    const w = mine.reduce((a, x) => a + x.w, 0);
    const half = Math.floor(mine.length / 2);
    const mean = (xs: typeof mine) => xs.reduce((a, x) => a + x.score, 0) / xs.length;
    return {
      skill,
      score: w > 0 ? round1(mine.reduce((a, x) => a + x.w * x.score, 0) / w) : 0,
      runs: mine.length,
      provisional: mine.length < 3,
      change:
        half >= 2 ? round1(mean(mine.slice(0, half)) - mean(mine.slice(half, half * 2))) : null,
    };
  });
}

// ------------------------------------------------------------------ Brain XP

/** A verified run plus whether it was one of the day's challenges. */
export interface ProgressRun extends BrainRun {
  daily?: boolean;
}

export const BRAIN_XP_DIFFICULTY: Record<Difficulty, number> = {
  beginner: 0.8,
  easy: 1,
  medium: 1.3,
  hard: 1.7,
  expert: 2,
  impossible: 2.4,
};
/** Most Brain XP one day can give, so levels reflect weeks of play and not one long night. */
export const BRAIN_XP_DAILY_CAP = 400;

/** The running total the API stores per person. */
export interface BrainXpState {
  xp: number;
  runs: number;
  /** Successful games in a row. */
  streak: number;
  bestStreak: number;
  /** Best run score per game and level (for the improvement bonus). */
  best: Record<string, number>;
  /** Skills ever practised. */
  skills: CognitiveSkill[];
  day: string;
  dayXp: number;
  /** `at` of the last run counted (ms). */
  upTo: number;
}
export const EMPTY_BRAIN_XP: BrainXpState = {
  xp: 0,
  runs: 0,
  streak: 0,
  bestStreak: 0,
  best: {},
  skills: [],
  day: '',
  dayXp: 0,
  upTo: 0,
};

export interface BrainXpParts {
  answers: number;
  accuracy: number;
  speed: number;
  streak: number;
  daily: number;
  improvement: number;
  total: number;
}
export const isSuccess = (r: BrainRun) => r.completed && runAccuracy(r) >= 0.7;

/**
 * XP of one run: correct answers, accuracy and pace (all three scaled by difficulty), plus
 * bonuses for wins in a row, a daily challenge and beating your own best.
 */
export function runXp(
  r: ProgressRun,
  prev: BrainXpState,
  s = DEFAULT_BRAIN_PERF_SETTINGS,
): BrainXpParts {
  const x = scoreRun(r, s);
  const k = BRAIN_XP_DIFFICULTY[r.difficulty] ?? 1;
  const ok = isSuccess(r);
  const before = prev.best[`${r.game}:${r.difficulty}`];
  const parts = {
    answers: Math.round(Math.min(r.right, 20) * k),
    accuracy:
      r.right > 0 && x.accuracy >= 0.7 ? Math.round(((x.accuracy - 0.7) / 0.3) * 10 * k) : 0,
    speed: ok ? Math.round(x.speed * 8 * k) : 0,
    streak: ok ? Math.min(10, prev.streak * 2) : 0,
    daily: ok && r.daily ? 20 : 0,
    improvement: ok && before != null && x.score > before + 0.5 ? 10 : 0,
  };
  return { ...parts, total: Object.values(parts).reduce((a, b) => a + b, 0) };
}

/** Adds runs (oldest first, any already counted are skipped) to a running total. */
export function foldXp(
  state: BrainXpState,
  runs: ProgressRun[],
  s: BrainPerfSettings = DEFAULT_BRAIN_PERF_SETTINGS,
): BrainXpState {
  const out: BrainXpState = { ...state, best: { ...state.best }, skills: [...state.skills] };
  for (const r of [...runs].sort((a, b) => at(a) - at(b))) {
    const t = at(r);
    if (t <= state.upTo) continue;
    const day = new Date(t).toISOString().slice(0, 10);
    if (day !== out.day) {
      out.day = day;
      out.dayXp = 0;
    }
    const add = Math.min(runXp(r, out, s).total, BRAIN_XP_DAILY_CAP - out.dayXp);
    out.xp += add;
    out.dayXp += add;
    out.runs++;
    out.streak = isSuccess(r) ? out.streak + 1 : 0;
    out.bestStreak = Math.max(out.bestStreak, out.streak);
    const key = `${r.game}:${r.difficulty}`;
    out.best[key] = Math.max(out.best[key] ?? 0, scoreRun(r, s).score);
    if (r.right > 0)
      for (const k of skillsForGame(r.game)) if (!out.skills.includes(k)) out.skills.push(k);
    out.upTo = t;
  }
  return out;
}

// ------------------------------------------------------------------ the ten levels

export interface BrainLevel {
  /** 1-10. */
  n: number;
  id: string;
  label: string;
  badge: string;
  colors: [string, string];
  minXp: number;
  /** Different skills practised at least once. */
  minSkills: number;
}
const lvl = (
  n: number,
  id: string,
  label: string,
  badge: string,
  colors: [string, string],
  minXp: number,
  minSkills: number,
): BrainLevel => ({ n, id, label, badge, colors, minXp, minSkills });

export const BRAIN_LEVELS: BrainLevel[] = [
  lvl(1, 'beginner', 'Beginner', '🌱', ['#94A3B8', '#64748B'], 0, 0),
  lvl(2, 'explorer', 'Explorer', '🧭', ['#22C55E', '#16A34A'], 150, 1),
  lvl(3, 'thinker', 'Thinker', '💭', ['#14B8A6', '#0EA5E9'], 500, 2),
  lvl(4, 'strategist', 'Strategist', '♟️', ['#38BDF8', '#2563EB'], 1200, 3),
  lvl(5, 'analyst', 'Analyst', '📊', ['#6366F1', '#4338CA'], 2500, 4),
  lvl(6, 'genius', 'Genius', '💡', ['#8B5CF6', '#EC4899'], 4500, 5),
  lvl(7, 'mastermind', 'Mastermind', '🧠', ['#D946EF', '#7C3AED'], 7500, 6),
  lvl(8, 'grandmaster', 'Grandmaster', '👑', ['#F59E0B', '#DC2626'], 12_000, 7),
  lvl(9, 'elite', 'Elite Intelligence', '💎', ['#06B6D4', '#7C3AED'], 18_000, 8),
  lvl(10, 'champion', 'Brain Champion', '🏆', ['#FACC15', '#F97316'], 27_000, 8),
];

export interface BrainLevelProgress {
  level: number;
  next: number | null;
  /** 0-1 of the way from this level's XP to the next one's. */
  progress: number;
  needs: string[];
}
export function brainLevelFor(xp: number, skills: number): BrainLevelProgress {
  let i = 0;
  while (
    i + 1 < BRAIN_LEVELS.length &&
    xp >= BRAIN_LEVELS[i + 1]!.minXp &&
    skills >= BRAIN_LEVELS[i + 1]!.minSkills
  )
    i++;
  const here = BRAIN_LEVELS[i]!;
  const next = BRAIN_LEVELS[i + 1];
  if (!next) return { level: here.n, next: null, progress: 1, needs: [] };
  const needs: string[] = [];
  if (xp < next.minXp) needs.push(`${(next.minXp - xp).toLocaleString('en')} more Brain XP`);
  if (skills < next.minSkills) {
    const n = next.minSkills - skills;
    needs.push(`${n} more skill${n === 1 ? '' : 's'} to try`);
  }
  return {
    level: here.n,
    next: next.n,
    progress: Math.min(1, Math.max(0, (xp - here.minXp) / (next.minXp - here.minXp))),
    needs,
  };
}

/** What the dashboards show (part of GET /v1/brain/performance/me). */
export interface BrainProgress {
  xp: number;
  xpToday: number;
  dailyCap: number;
  streak: number;
  bestStreak: number;
  level: BrainLevelProgress;
  skills: SkillScore[];
  /** Strongest skill with at least 3 games, null while there isn't one. */
  strongest: CognitiveSkill | null;
  /** Up to three skills to work on: the weakest played, then ones not tried yet. */
  improve: { skill: CognitiveSkill; score: number | null; game: string; why: string }[];
  note: string;
}
export function buildProgress(input: {
  state: BrainXpState;
  runs: BrainRun[];
  now: Date;
  settings?: BrainPerfSettings;
}): BrainProgress {
  const { state, now } = input;
  const skills = skillScores(input.runs, now, input.settings);
  const played = skills
    .filter((k) => k.score != null)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const strongest = played.find((k) => !k.provisional) ?? null;
  const weak = played
    .filter((k) => k.skill !== strongest?.skill && (k.score ?? 0) < 85)
    .reverse()
    .slice(0, 2);
  const untried = skills.filter((k) => k.score == null);
  const improve = [...weak, ...untried].slice(0, 3).map((k) => ({
    skill: k.skill,
    score: k.score,
    game: COGNITIVE_SKILL_INFO[k.skill].practice,
    why:
      k.score == null
        ? 'Not tried recently'
        : (k.change ?? 0) >= 3
          ? `Improving, up ${k.change} points`
          : `Your score here is ${Math.round(k.score)}`,
  }));
  return {
    xp: state.xp,
    xpToday: state.day === now.toISOString().slice(0, 10) ? state.dayXp : 0,
    dailyCap: BRAIN_XP_DAILY_CAP,
    streak: state.streak,
    bestStreak: state.bestStreak,
    level: brainLevelFor(state.xp, state.skills.length),
    skills,
    strongest: strongest?.skill ?? null,
    improve,
    note: BRAIN_PROGRESS_NOTE,
  };
}

// ------------------------------------------------------------------ gaming + brain dashboard

export interface PlayWeek {
  /** Monday, `YYYY-MM-DD`. */
  from: string;
  games: number;
  brain: number;
  minutes: number;
  points: number;
}
export interface PersonalRecord {
  game: string;
  title: string;
  played: number;
  wins: number;
  bestScore: number;
  /** Fastest win, when the game was timed. */
  fastestMs: number | null;
}
/** GET /v1/brain/performance/overview: the Gaming & Brain Performance Dashboard. */
export interface PerformanceOverview {
  totals: {
    games: number;
    brainGames: number;
    wins: number;
    /** Verified play time of finished games. */
    hours: number;
    points: number;
    achievements: number;
  };
  progress: BrainProgress;
  weekly: PlayWeek[];
  records: PersonalRecord[];
  achievements: { id: string; title: string; emoji: string; at: string }[];
  /** This month's points among the people you can play with. */
  people: {
    kind: 'colleagues' | 'friends';
    rows: {
      rank: number;
      userId: string;
      name: string;
      avatarUrl: string | null;
      points: number;
      played: number;
      wins: number;
      me: boolean;
    }[];
  };
}

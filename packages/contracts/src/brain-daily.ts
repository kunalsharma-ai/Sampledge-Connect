/**
 * Daily Practice and rule-based adaptive levels (docs/brain-arena.md → Daily Practice).
 *
 * Nothing here is AI: the daily set is picked from a seed (person + day) so every device and the
 * server agree on it without storing anything, and the suggested level per game follows three
 * plain rules over your recent checked results (said on screen as "picked by simple rules").
 */
import { z } from 'zod';
import type { BrainCategoryId, BrainGame } from './brain-arena.js';
import { seededRandom } from './games-rules.js';
import { DIFFICULTIES, DIFFICULTY_LABELS, type Difficulty } from './games-solo.js';

/** How many games a day's practice holds. */
export const DAILY_SIZE = 4;
/** Points paid once when the whole day's set is done (the one rewards wallet, bonus). */
export const DAILY_BONUS = 20;

/** One past run of a game, newest first, as the server checked it. */
export interface AdaptiveRun {
  difficulty: string | null;
  won: boolean;
}
export interface AdaptiveLevel {
  level: Difficulty;
  /** Why this level, in plain words. */
  reason: string;
}

const asLevel = (d: string | null): Difficulty | null =>
  (DIFFICULTIES as readonly string[]).includes(d ?? '') ? (d as Difficulty) : null;

/**
 * The suggested level for your next run of one game (runs newest first):
 * 1. No runs yet → Easy.
 * 2. Passed your last two runs at your current level → one level up.
 * 3. Missed your last two runs at your current level → one level down.
 * Otherwise stay where you are.
 */
export function adaptiveLevel(runs: AdaptiveRun[]): AdaptiveLevel {
  const cur = runs.map((r) => asLevel(r.difficulty)).find((x) => x !== null) ?? null;
  if (!cur) return { level: 'easy', reason: 'New to you: start on Easy' };
  const i = DIFFICULTIES.indexOf(cur);
  const atCur = runs.filter((r) => asLevel(r.difficulty) === cur).slice(0, 2);
  const label = DIFFICULTY_LABELS[cur];
  if (atCur.length === 2 && atCur.every((r) => r.won)) {
    if (i === DIFFICULTIES.length - 1)
      return { level: cur, reason: `You keep passing ${label}: the top level` };
    const up = DIFFICULTIES[i + 1]!;
    return { level: up, reason: `Passed ${label} twice in a row: try ${DIFFICULTY_LABELS[up]}` };
  }
  if (atCur.length === 2 && atCur.every((r) => !r.won) && i > 0) {
    const down = DIFFICULTIES[i - 1]!;
    return {
      level: down,
      reason: `Missed ${label} twice: practise on ${DIFFICULTY_LABELS[down]} first`,
    };
  }
  return { level: cur, reason: `Keep practising on ${label}` };
}

/** A whole-number hash of a string (FNV-1a). */
function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Arenas the daily set draws from, in order: typing and maths first, then the rest. */
const DAILY_ARENAS: BrainCategoryId[] = [
  'typing',
  'math',
  'memory',
  'attention',
  'logic',
  'language',
  'geography',
  'flags',
  'logos',
  'tricky',
  'iq',
  'training',
  'knowledge',
  'reaction',
];

/**
 * The day's practice for one person: typing, maths and two other arenas, one game each, picked
 * from a seed (person + local day). `games` = the arena games available in the workspace.
 */
export function dailyGames(userId: string, day: string, games: BrainGame[]): BrainGame[] {
  const rand = seededRandom(hashText(`${userId}:${day}`));
  const byArena = new Map<string, BrainGame[]>();
  for (const g of games) {
    if (!byArena.has(g.arena)) byArena.set(g.arena, []);
    byArena.get(g.arena)!.push(g);
  }
  const pick = (a: string) => {
    const list = byArena.get(a);
    return list?.length ? list[Math.floor(rand() * list.length)]! : null;
  };
  const out: BrainGame[] = [];
  for (const a of ['typing', 'math']) {
    const g = pick(a);
    if (g) out.push(g);
  }
  const rest = DAILY_ARENAS.slice(2).filter((a) => byArena.get(a)?.length);
  // Shuffle the other arenas with the same seed, then take as many as needed.
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [rest[i], rest[j]] = [rest[j]!, rest[i]!];
  }
  for (const a of rest) {
    if (out.length >= DAILY_SIZE) break;
    const g = pick(a);
    if (g && !out.includes(g)) out.push(g);
  }
  // Small catalogues: fill with any game not used yet.
  for (const g of games) {
    if (out.length >= DAILY_SIZE) break;
    if (!out.includes(g)) out.push(g);
  }
  return out.slice(0, DAILY_SIZE);
}

/** `YYYY-MM-DD`, the person's local day (sent by the device, checked by the server). */
export const DailyQuerySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Minutes the device's clock is ahead of UTC (e.g. 330 in India). */
  tz: z.coerce.number().int().min(-840).max(840).default(0),
});

export interface DailyItem {
  game: string;
  difficulty: Difficulty;
  variant: string | null;
  /** Why this level (the adaptive rule that picked it). */
  reason: string;
  done: boolean;
  /** Summary of today's best run of this game. */
  summary: string | null;
  won: boolean;
}
export interface DailyPractice {
  day: string;
  items: DailyItem[];
  done: number;
  /** Days in a row (ending today or yesterday) with the whole set done. */
  streak: number;
  bonus: { points: number; claimed: boolean; claimable: boolean };
  /** Each game's suggested next level (for every game you've played). */
  levels: Record<string, AdaptiveLevel>;
}

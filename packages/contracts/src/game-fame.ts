import { z } from 'zod';

/**
 * Trophy room, weekly mystery box, games activity feed with cheers, and the Hall of Fame
 * (docs/game-fame.md). Everything is read from verified results (scores, matches, battles,
 * tournaments, seasons, achievements); only cheers, showcase pins and box openings are stored.
 *
 * The mystery box is fair and transparent: no purchase, no re-roll. One box a week unlocks when
 * you play on enough different days; its prize is fixed by a seed of workspace + person + week,
 * drawn from a published table, and paid once into the one wallet.
 */

export const MYSTERY_TABLE: { points: number; weight: number; label: string; emoji: string }[] = [
  { points: 10, weight: 40, label: 'Small surprise', emoji: '🎈' },
  { points: 20, weight: 30, label: 'Nice find', emoji: '🎁' },
  { points: 35, weight: 18, label: 'Lucky box', emoji: '🍀' },
  { points: 60, weight: 9, label: 'Big prize', emoji: '💎' },
  { points: 100, weight: 3, label: 'Jackpot', emoji: '👑' },
];

export const FameSettingsSchema = z.object({
  trophyRoom: z.boolean().default(true),
  feed: z.boolean().default(true),
  cheers: z.boolean().default(true),
  hallOfFame: z.boolean().default(true),
  mystery: z
    .object({
      enabled: z.boolean().default(true),
      /** Different days played in the week (Monday to Sunday, UTC) to unlock the box. */
      days: z.number().int().min(1).max(7).default(3),
      /** Scales every prize in the table (%). */
      percent: z.number().int().min(0).max(300).default(100),
    })
    .default({ enabled: true, days: 3, percent: 100 }),
});
export type FameSettings = z.infer<typeof FameSettingsSchema>;
export const DEFAULT_FAME_SETTINGS: FameSettings = FameSettingsSchema.parse({});

/** An owner can make the prizes smaller, never bigger, also for what was saved earlier. Pure. */
export const lockFame = (s: FameSettings): FameSettings => ({
  ...s,
  mystery: { ...s.mystery, percent: Math.min(100, s.mystery.percent) },
});

export const ShowcaseSchema = z.object({ ids: z.array(z.string().max(80)).max(3) });

/** FNV-1a 32-bit: stable across runtimes. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** The week's prize for a seed. Pure and stable: the same box always holds the same prize. */
export function mysteryPick(seed: string): (typeof MYSTERY_TABLE)[number] {
  const total = MYSTERY_TABLE.reduce((a, x) => a + x.weight, 0);
  let roll = hash(seed) % total;
  for (const x of MYSTERY_TABLE) {
    if (roll < x.weight) return x;
    roll -= x.weight;
  }
  return MYSTERY_TABLE[0]!;
}

export function mysteryOdds(percent = 100) {
  const total = MYSTERY_TABLE.reduce((a, x) => a + x.weight, 0);
  return MYSTERY_TABLE.map((x) => ({
    points: Math.round((x.points * percent) / 100),
    label: x.label,
    emoji: x.emoji,
    chance: Math.round((x.weight / total) * 1000) / 10,
  }));
}

export const TROPHY_KINDS = [
  'tournament',
  'season',
  'battle',
  'challenge',
  'achievement',
  'record',
] as const;
export type TrophyKind = (typeof TROPHY_KINDS)[number];

export interface TrophyView {
  /** Stable id (`tournament:<id>`, `season:<key>`, `battle:<id>`, `achievement:<id>`…). */
  id: string;
  kind: TrophyKind;
  emoji: string;
  title: string;
  detail: string;
  /** 1–3 for podium trophies. */
  place: number | null;
  at: string;
}

export interface TrophyRoomView {
  userId: string;
  name: string;
  /** The person hides from leaderboards: others see nothing. */
  hidden: boolean;
  mine: boolean;
  counts: {
    gold: number;
    silver: number;
    bronze: number;
    battles: number;
    challenges: number;
    achievements: number;
  };
  showcase: TrophyView[];
  trophies: TrophyView[];
  records: { game: string; best: number; at: string }[];
}

export interface MysteryView {
  enabled: boolean;
  week: string;
  daysPlayed: number;
  daysNeeded: number;
  status: 'locked' | 'ready' | 'opened';
  reward: { points: number; label: string; emoji: string } | null;
  endsAt: string;
  odds: ReturnType<typeof mysteryOdds>;
}

export interface GamesFeedItem {
  id: string;
  kind: 'tournament' | 'season' | 'battle' | 'achievement' | 'record';
  at: string;
  userId: string | null;
  emoji: string;
  text: string;
  cheers: number;
  cheered: boolean;
  /** Whether you can cheer (not your own item, cheers on). */
  canCheer: boolean;
}

export interface FameRow {
  userId: string;
  name: string;
  value: number;
}

export interface HallOfFameView {
  seasons: {
    key: string;
    label: string;
    champions: { place: number; userId: string; name: string; points: number }[];
  }[];
  tournaments: FameRow[];
  points: FameRow[];
  winStreaks: FameRow[];
  achievers: FameRow[];
  cheered: FameRow[];
  teams: {
    teamId: string;
    name: string;
    emoji: string;
    color: string;
    wins: number;
    bestRun: number;
  }[];
}

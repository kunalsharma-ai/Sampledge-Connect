import { z } from 'zod';
import { ClientIdSchema } from './ids.js';
import { STAKES, type Stakes } from './game-competition.js';

/**
 * Teams and team-vs-team battles (docs/game-teams.md).
 *
 * - A team is a lasting group of colleagues with a name, emoji, colour and description; public
 *   teams anyone can join, private teams by the captain's invite. One captain, who can hand over.
 * - Team points are the members' verified game points earned while they were in the team (no
 *   separate wallet, nothing to farm). Boards rank teams by points, then wins, then who got
 *   there first.
 * - A battle is one team challenging another for a set time. The score is the points each
 *   side's members (frozen when the battle starts) earn in that window, optionally in one game.
 *   It settles once, on the server, as a `team` match on the one rewards wallet: the
 *   competitive rules (stakes, deductions on/off, zero-balance policy) apply as for 1v1.
 */

export const TEAM_VISIBILITIES = ['public', 'private'] as const;
export type TeamVisibility = (typeof TEAM_VISIBILITIES)[number];

/** Team colours (readable with white text). */
export const TEAM_COLORS = [
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#DC2626',
  '#EA580C',
  '#B45309',
  '#15803D',
  '#0F766E',
  '#0369A1',
  '#334155',
] as const;
export const TEAM_EMOJIS = ['🦁', '🐺', '🦅', '🐉', '🚀', '⚡', '🔥', '🌊', '🧠', '🎯', '🛡️', '👑'];

export const TeamSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Who can start a team. */
  whoCanCreate: z.enum(['everyone', 'admins']).default('everyone'),
  maxSize: z.number().int().min(2).max(50).default(10),
  /** Teams one person can be in. */
  maxTeamsPerPerson: z.number().int().min(1).max(5).default(1),
  battles: z.boolean().default(true),
  /** Members each side needs before it can battle. */
  battleMinMembers: z.number().int().min(1).max(20).default(2),
  /** Battles one team can have running at once. */
  maxActiveBattles: z.number().int().min(1).max(10).default(3),
});
export type TeamSettings = z.infer<typeof TeamSettingsSchema>;
export const DEFAULT_TEAM_SETTINGS: TeamSettings = TeamSettingsSchema.parse({});

const NameSchema = z.string().trim().min(3).max(20);
export const CreateTeamSchema = z.object({
  clientId: ClientIdSchema,
  name: NameSchema,
  emoji: z.string().min(1).max(8).default('🦁'),
  color: z.enum(TEAM_COLORS).default('#4F46E5'),
  description: z.string().trim().max(200).default(''),
  visibility: z.enum(TEAM_VISIBILITIES).default('public'),
});
export type CreateTeamRequest = z.input<typeof CreateTeamSchema>;
export const UpdateTeamSchema = CreateTeamSchema.omit({ clientId: true }).partial();
export const TeamPeopleSchema = z.object({ userIds: z.array(z.string()).min(1).max(50) });
export const TeamPersonSchema = z.object({ userId: z.string() });

export const BATTLE_HOURS = [24, 48, 72, 168] as const;
export const CreateBattleSchema = z.object({
  clientId: ClientIdSchema,
  fromTeamId: z.string(),
  toTeamId: z.string(),
  /** One game only, or null for every game. */
  game: z.string().nullable().default(null),
  stakes: z.enum(STAKES).default('medium'),
  hours: z
    .number()
    .int()
    .refine((h) => (BATTLE_HOURS as readonly number[]).includes(h))
    .default(48),
  message: z.string().trim().max(200).default(''),
});
export type CreateBattleRequest = z.input<typeof CreateBattleSchema>;

export const BATTLE_STATUSES = [
  'pending',
  'active',
  'finished',
  'declined',
  'cancelled',
  'expired',
] as const;
export type BattleStatus = (typeof BATTLE_STATUSES)[number];

// ---------------------------------------------------------------- badges

export interface TeamFacts {
  members: number;
  played: number;
  battleWins: number;
  bestRun: number;
}
export const TEAM_BADGES: {
  id: string;
  title: string;
  emoji: string;
  description: string;
  test: (f: TeamFacts) => boolean;
}[] = [
  {
    id: 'full-squad',
    title: 'Full squad',
    emoji: '👥',
    description: 'Five or more members.',
    test: (f) => f.members >= 5,
  },
  {
    id: 'busy-bees',
    title: 'Busy bees',
    emoji: '🐝',
    description: 'Members finished 100 games together.',
    test: (f) => f.played >= 100,
  },
  {
    id: 'first-blood',
    title: 'First victory',
    emoji: '⚔️',
    description: 'Won a team battle.',
    test: (f) => f.battleWins >= 1,
  },
  {
    id: 'battle-hardened',
    title: 'Battle-hardened',
    emoji: '🛡️',
    description: 'Won five team battles.',
    test: (f) => f.battleWins >= 5,
  },
  {
    id: 'unstoppable',
    title: 'Unstoppable',
    emoji: '🔥',
    description: 'Won three battles in a row.',
    test: (f) => f.bestRun >= 3,
  },
];
export function teamBadges(f: TeamFacts) {
  return TEAM_BADGES.filter((b) => b.test(f)).map(({ id, title, emoji, description }) => ({
    id,
    title,
    emoji,
    description,
  }));
}

// ---------------------------------------------------------------- views

export interface TeamMemberView {
  userId: string;
  name: string;
  role: 'captain' | 'member';
  joinedAt: string;
  /** Points earned for the team this week. */
  pointsWeek: number;
}

export interface TeamStats {
  points: { week: number; month: number; all: number };
  played: number;
  wins: number;
  /** Members who played this week, of all members (%). */
  participation: number;
  /** Days in a row at least one member played. */
  streak: number;
  battles: { wins: number; losses: number; draws: number; run: number; bestRun: number };
  rank: { week: number | null; month: number | null };
}

export interface TeamView {
  id: string;
  name: string;
  emoji: string;
  color: string;
  description: string;
  visibility: TeamVisibility;
  captainId: string;
  memberCount: number;
  /** Your role, or null when you aren't in it. */
  mine: 'captain' | 'member' | null;
  invited: boolean;
  createdAt: string;
  /** Members and stats are filled in for a team's own page. */
  members?: TeamMemberView[];
  stats?: TeamStats;
  badges?: { id: string; title: string; emoji: string; description: string }[];
  /** Points this week (lists). */
  pointsWeek: number;
}

export interface TeamBoardRow {
  rank: number;
  teamId: string;
  name: string;
  emoji: string;
  color: string;
  points: number;
  played: number;
  wins: number;
  members: number;
  /** Members who played in the period. */
  active: number;
  mine: boolean;
}
export const TEAM_BOARD_PERIODS = ['week', 'month', 'all'] as const;
export type TeamBoardPeriod = (typeof TEAM_BOARD_PERIODS)[number];
export const TEAM_TIE_BREAKS = ['more SampCoins', 'more wins', 'the team that was formed first'];

export interface BattleSide {
  teamId: string;
  name: string;
  emoji: string;
  color: string;
  score: number;
  members: number;
  /** Best contributors on this side (verified points in the battle window). */
  top: { userId: string; name: string; points: number }[];
}

export interface BattleView {
  id: string;
  status: BattleStatus;
  from: BattleSide;
  to: BattleSide;
  game: string | null;
  stakes: Stakes;
  hours: number;
  message: string;
  /** Answer by (pending), or the battle window (active/finished). */
  deadlineAt: string;
  startsAt: string | null;
  endsAt: string | null;
  /** What each member wins or can lose, from the competitive rules (kind `team`). */
  preview: { win: number; loss: number; draw: number; deducts: boolean };
  /** Winning team id; null while running or on a draw. */
  winner: string | null;
  draw: boolean;
  /** Your own line after it settled. */
  mine: { earned: number; deducted: number; why: string } | null;
  /** Whether you can answer (the other side's captain). */
  canAnswer: boolean;
}

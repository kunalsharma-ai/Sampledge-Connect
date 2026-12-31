/**
 * Achievements for Games and Brain Arena (docs/player-ranks.md → Achievements). Each counts one
 * thing in checked results. Name, target, SampCoins and on/off are set in MADP or the Console.
 */
import { z } from 'zod';

export const ACHIEVEMENT_GROUPS = [
  { id: 'games', title: 'Your Games' },
  { id: 'brain', title: 'Brain Arena' },
  { id: 'start', title: 'First steps' },
  { id: 'both', title: 'In both halves' },
  { id: 'people', title: 'With other players' },
  { id: 'daily', title: 'Every day' },
] as const;
export type AchievementGroup = (typeof ACHIEVEMENT_GROUPS)[number]['id'];
/** What one half of the Gaming Center shows: its own ones, and those that both halves count for. */
export const achievementsIn = <T extends { group: AchievementGroup }>(
  half: 'games' | 'brain',
  list: readonly T[],
): T[] => list.filter((a) => a.group !== (half === 'games' ? 'brain' : 'games'));

/** What is counted, from the stored results of one person. */
export interface AchievementFacts {
  played: number;
  wins: number;
  hardComputerWins: number;
  multiPlayed: number;
  teamWins: number;
  /** Different people played with. */
  opponents: number;
  /** Different games tried. */
  games: number;
  dailyDone: number;
  /** Daily challenges on days in a row, the longest. */
  dailyRun: number;
  perfectQuiz: number;
  puzzleWins: number;
  weekTop: number;
  /** Wins in a row against people, the longest. */
  winRun: number;
  /** Hard levels or above won in half the usual time. */
  fastWins: number;
  /** Strategy games won against people, or the computer on Hard or above. */
  strategyWins: number;
  cups: number;
  /** Won, and different games tried, in Your Games and in Brain Arena. */
  gamesWins: number;
  gamesTried: number;
  brainWins: number;
  brainTried: number;
  mathWins: number;
  gamesRank: number;
  brainRank: number;
}
export const NO_FACTS: AchievementFacts = {
  played: 0,
  wins: 0,
  hardComputerWins: 0,
  multiPlayed: 0,
  teamWins: 0,
  opponents: 0,
  games: 0,
  dailyDone: 0,
  dailyRun: 0,
  perfectQuiz: 0,
  puzzleWins: 0,
  weekTop: 0,
  winRun: 0,
  fastWins: 0,
  strategyWins: 0,
  cups: 0,
  gamesWins: 0,
  gamesTried: 0,
  brainWins: 0,
  brainTried: 0,
  mathWins: 0,
  gamesRank: 1,
  brainRank: 1,
};

export interface GameAchievement {
  id: string;
  title: string;
  emoji: string;
  /** What to do, with the target in it. */
  description: string;
  group: AchievementGroup;
  target: number;
  /** SampCoins, once. */
  coins: number;
}
interface Def extends Omit<GameAchievement, 'description'> {
  fact: keyof AchievementFacts;
  /** `{n}` is the target. For ranks `{n}` is the name of the rank. */
  one: string;
  many: string;
  max: number;
}
const def = (
  id: string,
  title: string,
  emoji: string,
  group: AchievementGroup,
  fact: keyof AchievementFacts,
  target: number,
  coins: number,
  one: string,
  many = one,
  max = 10_000,
): Def => ({ id, title, emoji, group, fact, target, coins, one, many, max });

export const ACHIEVEMENT_DEFS: readonly Def[] = [
  def(
    'first-game',
    'Game on',
    '🎮',
    'start',
    'played',
    1,
    0,
    'Finish your first game.',
    'Finish {n} games.',
  ),
  def('first-win', 'First Victory', '🥇', 'start', 'wins', 1, 10, 'Win a game.', 'Win {n} games.'),
  def('ten-wins', 'On a roll', '🎯', 'both', 'wins', 10, 20, 'Win a game.', 'Win {n} games.'),
  def('fifty-wins', 'Fifty up', '🏅', 'both', 'wins', 50, 75, 'Win a game.', 'Win {n} games.'),
  def(
    'win-run',
    'Winning Streak',
    '🔥',
    'people',
    'winRun',
    5,
    50,
    'Win a match against another player.',
    'Win {n} matches in a row against other players.',
  ),
  def(
    'explorer',
    'Explorer',
    '🧭',
    'both',
    'games',
    10,
    20,
    'Try a game.',
    'Try {n} different games.',
  ),
  def(
    'puzzle-pro',
    'Puzzle pro',
    '🧩',
    'brain',
    'puzzleWins',
    10,
    20,
    'Solve a puzzle.',
    'Solve {n} puzzles.',
  ),
  def(
    'beat-hard',
    'Machine tamer',
    '🤖',
    'both',
    'hardComputerWins',
    1,
    20,
    'Beat the computer on Hard.',
    'Beat the computer on Hard {n} times.',
  ),
  def(
    'speed',
    'Speed Specialist',
    '⚡',
    'both',
    'fastWins',
    10,
    75,
    'Win a hard level in half the usual time.',
    'Win {n} hard levels in half the usual time.',
  ),
  def(
    'strategy',
    'Strategic Genius',
    '♟️',
    'games',
    'strategyWins',
    20,
    75,
    'Win a strategy game against a player, or the computer on Hard.',
    'Win {n} strategy games against players, or the computer on Hard.',
  ),
  def(
    'gaming-legend',
    'Gaming Legend',
    '👑',
    'games',
    'gamesRank',
    9,
    200,
    'Reach the Games rank {n}.',
    undefined,
    10,
  ),
  // These five pay nothing until MADP gives them SampCoins.
  def(
    'games-wins',
    'Arcade Hero',
    '🚀',
    'games',
    'gamesWins',
    25,
    0,
    'Win in Your Games.',
    'Win {n} times in Your Games.',
  ),
  def(
    'games-tried',
    'All-rounder',
    '🎲',
    'games',
    'gamesTried',
    15,
    0,
    'Try one of Your Games.',
    'Try {n} different games of Your Games.',
  ),
  def(
    'brain-wins',
    'Sharp Mind',
    '💫',
    'brain',
    'brainWins',
    25,
    0,
    'Win a round in Brain Arena.',
    'Win {n} rounds in Brain Arena.',
  ),
  def(
    'brain-tried',
    'Curious Mind',
    '🔭',
    'brain',
    'brainTried',
    10,
    0,
    'Try a game of Brain Arena.',
    'Try {n} different games of Brain Arena.',
  ),
  def(
    'math-wins',
    'Number Cruncher',
    '🧮',
    'brain',
    'mathWins',
    10,
    0,
    'Win a round of maths.',
    'Win {n} rounds of maths.',
  ),
  def(
    'quiz-perfect',
    'Quiz whiz',
    '💡',
    'brain',
    'perfectQuiz',
    1,
    20,
    'Get every question right in a quiz.',
    'Get every question right in {n} quizzes.',
  ),
  def(
    'brain-master',
    'Brain Master',
    '🧠',
    'brain',
    'brainRank',
    6,
    100,
    'Reach the Brain Arena rank {n}.',
    undefined,
    10,
  ),
  def(
    'social',
    'Social player',
    '🤝',
    'people',
    'opponents',
    5,
    20,
    'Play with another person.',
    'Play with {n} different people.',
  ),
  def(
    'community',
    'Community Challenger',
    '🌍',
    'people',
    'opponents',
    20,
    75,
    'Play with another person.',
    'Play with {n} different people.',
  ),
  def(
    'multi-ten',
    'Crowd pleaser',
    '🎉',
    'people',
    'multiPlayed',
    10,
    20,
    'Finish a match with other players.',
    'Finish {n} matches with other players.',
  ),
  def(
    'multi-expert',
    'Multiplayer Expert',
    '🕹️',
    'people',
    'multiPlayed',
    50,
    75,
    'Finish a match with other players.',
    'Finish {n} matches with other players.',
  ),
  def(
    'team-win',
    'Team spirit',
    '🛡️',
    'people',
    'teamWins',
    1,
    20,
    'Win a team game.',
    'Win {n} team games.',
  ),
  def(
    'cup-winner',
    'Tournament Champion',
    '🏆',
    'people',
    'cups',
    1,
    100,
    'Win a tournament.',
    'Win {n} tournaments.',
  ),
  def(
    'week-top',
    'Top of the week',
    '🌟',
    'people',
    'weekTop',
    1,
    50,
    'Finish a week at the top of the leaderboard.',
    undefined,
    1,
  ),
  def(
    'daily-first',
    'Daily habit',
    '📅',
    'daily',
    'dailyDone',
    1,
    0,
    'Finish a daily challenge.',
    'Finish {n} daily challenges.',
  ),
  def(
    'streak-3',
    'Three in a row',
    '📆',
    'daily',
    'dailyRun',
    3,
    0,
    'Finish a daily challenge.',
    'Finish the daily challenge {n} days in a row.',
  ),
  def(
    'streak-7',
    'Seven in a row',
    '🗓️',
    'daily',
    'dailyRun',
    7,
    20,
    'Finish a daily challenge.',
    'Finish the daily challenge {n} days in a row.',
  ),
  def(
    'daily-30',
    'Daily Consistency',
    '💎',
    'daily',
    'dailyRun',
    30,
    100,
    'Finish a daily challenge.',
    'Finish the daily challenge {n} days in a row.',
  ),
];
const BY_ID = new Map(ACHIEVEMENT_DEFS.map((d) => [d.id, d]));

export const AchievementRuleSchema = z
  .object({
    on: z.boolean(),
    title: z.string().trim().min(1).max(40),
    target: z.number().int().min(1).max(10_000),
    coins: z.number().int().min(0).max(1000),
  })
  .strict();
export type AchievementRule = z.infer<typeof AchievementRuleSchema>;
export const AchievementRulesSchema = z
  .record(z.string().max(40), AchievementRuleSchema)
  .superRefine((rules, ctx) => {
    for (const [id, r] of Object.entries(rules)) {
      const d = BY_ID.get(id);
      if (!d) ctx.addIssue({ code: 'custom', path: [id], message: 'Unknown achievement' });
      else if (r.target > d.max)
        ctx.addIssue({
          code: 'custom',
          path: [id, 'target'],
          message: `${r.title}: the target can’t be more than ${d.max}`,
        });
    }
  });
export type AchievementRules = z.infer<typeof AchievementRulesSchema>;
export const DEFAULT_ACHIEVEMENT_RULES: AchievementRules = Object.fromEntries(
  ACHIEVEMENT_DEFS.map((d) => [
    d.id,
    { on: true, title: d.title, target: d.target, coins: d.coins },
  ]),
);

interface RankNames {
  games: readonly { title: string }[];
  brain: readonly { title: string }[];
}
/** Every achievement as it is set now; switched-off ones only with `all` (old badges stay readable). */
export function achievementList(
  rules: AchievementRules,
  ranks: RankNames,
  all = false,
): (GameAchievement & { fact: keyof AchievementFacts })[] {
  return ACHIEVEMENT_DEFS.filter((d) => all || rules[d.id]?.on !== false).map((d) => {
    const r = rules[d.id];
    const target = r?.target ?? d.target;
    const ladder =
      d.fact === 'gamesRank' ? ranks.games : d.fact === 'brainRank' ? ranks.brain : null;
    const n = ladder ? (ladder[target - 1]?.title ?? target) : target.toLocaleString('en');
    return {
      id: d.id,
      title: r?.title ?? d.title,
      emoji: d.emoji,
      group: d.group,
      target,
      coins: r?.coins ?? d.coins,
      fact: d.fact,
      description: (target === 1 && !ladder ? d.one : d.many).replace('{n}', String(n)),
    };
  });
}

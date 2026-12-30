import { z } from 'zod';
import type { EngagementConfig } from './engagement.js';
import {
  ACHIEVEMENT_DEFS,
  AchievementRulesSchema,
  type AchievementRules,
} from './game-achievements.js';
import { GamingNameRulesSchema } from './gaming-identity.js';
import { RankRulesSchema, type RankRules } from './player-ranks.js';

/**
 * Ranks, streak titles and achievements on one page of MADP (docs/player-ranks.md → Settings).
 * They live in the same versioned rules as Console → Streaks & rewards.
 */
export const RankSettingsSchema = z
  .object({
    ranks: RankRulesSchema,
    streak: z
      .array(
        z
          .object({
            days: z.number().int().min(1).max(3650),
            title: z.string().trim().min(1).max(60),
            points: z.number().int().min(0).max(10_000),
          })
          .strict(),
      )
      .min(1)
      .max(20)
      .refine((l) => l.slice(1).every((r, i) => r.days > l[i]!.days), {
        message: 'Each streak title needs more days than the one before it',
      }),
    achievements: AchievementRulesSchema,
    names: GamingNameRulesSchema,
  })
  .strict();
export type RankSettings = z.infer<typeof RankSettingsSchema>;
export const SaveRankSettingsSchema = z
  .object({ settings: RankSettingsSchema, note: z.string().trim().min(3).max(200) })
  .strict();

export interface RankSettingsView {
  settings: RankSettings;
  builtIn: RankSettings;
  /** What each achievement is about, for the page. */
  achievements: { id: string; emoji: string; about: string; max: number }[];
}

type Part = Pick<EngagementConfig, 'players' | 'ranks' | 'achievements' | 'gamingNames'>;
export const rankSettingsOf = (c: Part): RankSettings => ({
  ranks: c.players as RankRules,
  streak: [...c.ranks]
    .sort((a, b) => a.days - b.days)
    .map((r) => ({ days: r.days, title: r.title, points: r.points })),
  achievements: c.achievements as AchievementRules,
  names: c.gamingNames,
});
/** The rules with these settings in them. A streak title keeps its words and colour by place. */
export function withRankSettings<C extends Part>(c: C, s: RankSettings): C {
  const look = [...c.ranks].sort((a, b) => a.days - b.days);
  return {
    ...c,
    players: s.ranks,
    gamingNames: s.names,
    achievements: { ...c.achievements, ...s.achievements },
    ranks: s.streak.map((r, i) => ({ ...(look[i] ?? look.at(-1)!), ...r })),
  };
}
export const achievementAbout = () =>
  ACHIEVEMENT_DEFS.map((d) => ({
    id: d.id,
    emoji: d.emoji,
    about: d.many.replace('{n}', 'N'),
    max: d.max,
  }));

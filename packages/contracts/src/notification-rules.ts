import { z } from 'zod';
import {
  notificationCategoryOf,
  type NotificationCategory,
  type NotificationSubject,
} from './notification-prefs.js';

/**
 * What may make itself heard on the Connect side (docs/notifications.md → What makes a sound). Organizations (Work)
 * are not touched by any of this.
 *
 * - `loud`: a pop-up with a sound, and a push when SampConnect isn't in front.
 * - `soft`: the same, but only a few a day and not at night; the rest waits in the bell.
 * - `bell`: only in the bell.
 * - `never`: nobody is told; the lists change by themselves.
 */
export type NotificationLevel = 'loud' | 'soft' | 'bell' | 'never';

type Kind = NonNullable<NotificationSubject['kind']> | 'message_reaction';

const NEVER: ReadonlySet<string> = new Set<Kind>([
  'request_cancelled',
  'connection_removed',
  'game_declined',
]);
const SOFT: ReadonlySet<string> = new Set<Kind>([
  'cpost_new',
  'job_application',
  'job_answer',
  'job_interview',
  'job_comment',
  'benefit_order',
  'streak_reminder',
  'streak_at_risk',
  'journey_streak',
  'reward_expiring',
]);
const BELL: ReadonlySet<string> = new Set<Kind>([
  // Likes, followers and what others passed on.
  'message_reaction',
  'status_like',
  'post_reaction',
  'comment_reaction',
  'hub_reaction',
  'reward_reaction',
  'follow',
  'post_repost',
  'cpost_share',
  'job_share',
  // Birthdays of others. A wish for you is heard.
  'birthday_today',
  'birthday_tomorrow',
  'special_day',
  // Results, points, ranks and badges.
  'game_result',
  'game_points',
  'game_rank',
  'game_overtaken',
  'game_achievement',
  'game_daily',
  'achievement',
  'reward_unlocked',
  'reward_redeemed',
  'reward_challenge',
  'reward_climb',
  'reward_top10',
  'reward_new_challenge',
  'level_up',
  'journey_reward',
  'journey_social',
  'streak_milestone',
  'streak_recovered',
  'streak_broken',
  'streak_frozen',
  'streak_near',
  'streak_friend',
  'streak_digest',
  // Something to look at one day.
  'benefit_news',
  'job_match',
  'job_sent',
  'account_status',
]);

/** Unknown kinds are heard: a new feature decides here when it should not be. */
export function notificationLevelOf(
  kind: string | null | undefined,
  /** What it is about, its `messageId`. */
  key?: string | null,
): NotificationLevel {
  if (!kind) return 'loud';
  // Somebody looks for any opponent; the same kind also carries a challenge or an invitation to you.
  if (kind === 'game_waiting') return key?.startsWith('find:') ? 'bell' : 'loud';
  return NEVER.has(kind) ? 'never' : SOFT.has(kind) ? 'soft' : BELL.has(kind) ? 'bell' : 'loud';
}

/** The kinds as MADP switches them, all in one list. */
export const NOTIFICATION_RULE_IDS = [
  'support',
  'security',
  'messages',
  'connections',
  'games',
  'community_posts',
  'surveys',
  'jobs',
  'rewards',
  'streaks',
  'reminders',
  'activity',
] as const;
export type NotificationRuleId = (typeof NOTIFICATION_RULE_IDS)[number];

/** Nobody but the member can switch these off (and not even the member for `security`). */
export const NOTIFICATION_RULES_ALWAYS: readonly NotificationRuleId[] = [
  'support',
  'security',
  'messages',
];
/** Less urgent: they share the daily limit and stay silent at night. */
export const NOTIFICATION_RULES_SOFT: readonly NotificationRuleId[] = [
  'community_posts',
  'surveys',
  'jobs',
  'rewards',
  'streaks',
];
/** Never heard, whatever is set. */
export const NOTIFICATION_RULES_BELL: readonly NotificationRuleId[] = ['activity'];

/** Kinds of the settings that are never heard on the Connect side, so there is nothing to choose for them there. */
export const NETWORK_SILENT_CATEGORIES: readonly NotificationCategory[] = ['online', 'reactions'];

/** At night nothing less urgent is heard, in the member's own time. */
export const NOTIFICATION_NIGHT = { from: 22, to: 8 } as const;

const PerDaySchema = z.number().int().min(0).max(20);
export const NotificationRuleSchema = z.object({
  /** Off: nobody gets this kind, not even in the bell. */
  on: z.boolean(),
  /** Off: only in the bell. */
  sound: z.boolean(),
  /** How many of a less urgent kind one member hears a day; null: only the limit for all together. */
  perDay: PerDaySchema.nullable(),
});
export type NotificationRule = z.infer<typeof NotificationRuleSchema>;

const START_PER_DAY: Partial<Record<NotificationRuleId, number>> = {
  community_posts: 3,
  surveys: 3,
};
export const NotificationRulesSchema = z.object({
  /** All less urgent kinds of one member together, a day. */
  softPerDay: PerDaySchema.default(6),
  kinds: z.partialRecord(z.enum(NOTIFICATION_RULE_IDS), NotificationRuleSchema).default({}),
});
export type NotificationRules = z.infer<typeof NotificationRulesSchema>;

/** The rule in force for a kind: what MADP saved, or how it starts. */
export function notificationRule(
  rules: NotificationRules | undefined,
  id: NotificationRuleId,
): NotificationRule {
  const r = {
    on: true,
    sound: true,
    perDay: START_PER_DAY[id] ?? null,
    ...rules?.kinds[id],
  };
  if (NOTIFICATION_RULES_ALWAYS.includes(id)) return { on: true, sound: true, perDay: null };
  if (NOTIFICATION_RULES_BELL.includes(id)) return { ...r, sound: false, perDay: null };
  return r;
}

const RULE_OF_CATEGORY: Partial<Record<NotificationCategory, NotificationRuleId>> = {
  support: 'support',
  security: 'security',
  messages: 'messages',
  groups: 'messages',
  mentions: 'messages',
  connections: 'connections',
  followers: 'connections',
  games: 'games',
  community_posts: 'community_posts',
  jobs: 'jobs',
  benefits: 'rewards',
  benefit_offers: 'rewards',
  streaks: 'streaks',
  reminders: 'reminders',
  meetings: 'reminders',
  reactions: 'activity',
  shares: 'activity',
  achievements: 'activity',
  celebrations: 'activity',
};

/** Which switch of MADP a notification belongs to, or null: MADP has none for it. */
export function notificationRuleIdOf(s: NotificationSubject): NotificationRuleId | null {
  if (s.kind === 'follow') return 'activity';
  // About a streak that can be saved tonight, although it is set with the achievements.
  if (s.kind === 'reward_expiring') return 'streaks';
  // A wish for you is heard, so it is not one of the silent ones.
  if (s.kind === 'birthday_wish') return null;
  return RULE_OF_CATEGORY[notificationCategoryOf(s)] ?? null;
}

/** All a teen is told about: the team's answers and safety. */
export const teenIsTold = (s: NotificationSubject): boolean =>
  ['support', 'security'].includes(notificationRuleIdOf(s) ?? '');

/** What the Support Team did, said after its name. Never what it wrote. */
export const supportSays = (news: boolean): string =>
  news ? 'has news for you' : 'sent you a message';

const SAYS: Partial<Record<Kind, [byName: string, alone: string]>> = {
  cpost_new: ['has a new Community Post', 'New Community Post'],
  job_application: ['is interested in your job', 'Somebody is interested in your job'],
  job_answer: ['answered your application', 'News about your job application'],
  job_interview: ['wrote about an interview', 'News about an interview'],
  job_comment: ['wrote about a job', 'A new comment on a job'],
  benefit_order: ['has news about your reward', 'News about your reward'],
  streak_reminder: ['', 'Your streak ends tonight'],
  streak_at_risk: ['', 'A streak with a friend ends tonight'],
  journey_streak: ['', 'Your streak ends tonight'],
  reward_expiring: ['', 'You can save your streak until tonight'],
  game_invite: ['invites you to a game', 'You are invited to a game'],
  game_joined: ['joined your game', 'Somebody joined your game'],
  game_start: ['is ready: your game starts', 'Your game starts'],
  game_turn: ['played: it is your move', 'Your move in a game'],
  birthday_wish: ['sent you a birthday wish', 'You got a birthday wish'],
  calendar_reminder: ['', 'A reminder from your calendar'],
  calendar_invite: ['invites you to an event', 'You are invited to an event'],
  calendar_update: ['changed an event of yours', 'An event of yours changed'],
  reminder: ['', 'You have a reminder'],
  security_result: ['', 'News about the safety of your account'],
  safety_notice: ['', 'News about your safety'],
  status_removed: ['', 'News about your status'],
};
/**
 * What happened, for a place outside SampConnect that anybody may look at: after the name when there is one, and
 * never a word of what somebody wrote, a panel or a community.
 */
export function notificationSays(
  n: { kind: string; messageId?: string | null },
  name: string | null,
): string {
  if (n.kind === 'game_waiting') {
    const party = !!n.messageId?.startsWith('party:');
    return name
      ? party
        ? 'invites you to a Gaming Party'
        : 'challenges you to a game'
      : party
        ? 'You are invited to a Gaming Party'
        : 'You are challenged to a game';
  }
  const [by, alone] = SAYS[n.kind as Kind] ?? ['has an update for you', 'You have a new update'];
  return (name && by) || alone;
}

/** The day and the hour where the member is; null when the zone is unknown. */
export function memberClock(
  zone: string | null | undefined,
  now: Date = new Date(),
): { day: string; hour: number } | null {
  if (!zone) return null;
  try {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23',
      })
        .formatToParts(now)
        .map((x) => [x.type, x.value]),
    );
    return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
  } catch {
    return null;
  }
}
export const isNight = (hour: number): boolean =>
  hour >= NOTIFICATION_NIGHT.from || hour < NOTIFICATION_NIGHT.to;

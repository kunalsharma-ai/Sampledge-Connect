import { z } from 'zod';
import type { HubChannelBrief, HubPerson } from './community-hub.js';
import { ServerIdSchema } from './ids.js';

/**
 * Looking after channels (docs/community-hub.md → Moderation): the workspace's own rules, what a
 * moderator can do with a post, a comment or a person, and the history of it. SampConnect's
 * platform-wide Trust & Safety (safety.ts) runs before all of this and can't be turned off here.
 */

// ─── rules ──────────────────────────────────────────────────────────────────

export const HUB_RULE_ACTIONS = ['tell', 'flag', 'block'] as const;
export type HubRuleAction = (typeof HUB_RULE_ACTIONS)[number];
export const HUB_RULE_ACTION_INFO: Record<HubRuleAction, { label: string; hint: string }> = {
  tell: { label: 'Only tell people', hint: 'Shown with the guidelines and when reporting' },
  flag: { label: 'Send to the queue', hint: 'It is published, and a moderator looks at it' },
  block: { label: 'Don’t publish', hint: 'The writer is told which rule it breaks' },
};
export const HubRuleSchema = z
  .object({
    /** Made on the device. */
    id: z.string().min(1).max(64),
    title: z.string().trim().min(1, 'Give the rule a name').max(80),
    about: z.string().trim().max(300).default(''),
    words: z
      .array(z.string().trim().min(2).max(60))
      .max(100)
      .default([])
      .transform((w) => [...new Set(w.map((x) => x.toLowerCase()))]),
    action: z.enum(HUB_RULE_ACTIONS).default('tell'),
  })
  .refine((r) => r.action === 'tell' || r.words.length > 0, {
    message: 'Add the words this rule looks for',
    path: ['words'],
  });
export type HubRule = z.output<typeof HubRuleSchema>;
export const HUB_RULES_MAX = 20;

const flat = (s: string) =>
  ` ${s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim()} `;
/** Scripts written without spaces between words: matched anywhere in the text. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;

/** The strictest rule these words break: whole words and phrases, in any case. */
export function hubRuleHit(texts: readonly string[], rules: readonly HubRule[]): HubRule | null {
  const text = flat(texts.join('\n'));
  const hits = rules.filter(
    (r) =>
      r.action !== 'tell' &&
      r.words.some((w) => {
        const word = flat(w);
        return word.trim() && text.includes(NO_SPACES.test(w) ? word.trim() : word);
      }),
  );
  return hits.find((r) => r.action === 'block') ?? hits[0] ?? null;
}

// ─── what moderators do ─────────────────────────────────────────────────────

/**
 * `hide` keeps it out of sight until somebody decides; `remove` is the decision. Both can be
 * undone for posts; a removed comment's words are gone for good.
 */
export const HUB_POST_ACTIONS = [
  'hide',
  'remove',
  'restore',
  'comments_off',
  'comments_on',
] as const;
export const HubPostActionSchema = z.object({
  action: z.enum(HUB_POST_ACTIONS),
  reason: z.string().trim().max(300).default(''),
});
export type HubPostAction = z.input<typeof HubPostActionSchema>;
export const HubCommentActionSchema = z.object({
  action: z.enum(['hide', 'remove', 'restore']),
  reason: z.string().trim().max(300).default(''),
});
export type HubCommentAction = z.input<typeof HubCommentActionSchema>;

export const HUB_LIMITS = ['posting', 'all'] as const;
export type HubLimit = (typeof HUB_LIMITS)[number];
export const HUB_LIMIT_INFO: Record<HubLimit, { label: string; hint: string }> = {
  posting: { label: 'No new posts', hint: 'They can still comment, react and vote' },
  all: { label: 'Suspended', hint: 'They can read, but not post, comment, react, vote or chat' },
};
export const HUB_LIMIT_DAYS = [1, 3, 7, 30] as const;

export const HubLimitPersonSchema = z.object({
  /** Null = every channel (people who manage the hub). */
  channelId: ServerIdSchema.nullable(),
  /** Null lifts it. */
  limit: z.enum(HUB_LIMITS).nullable(),
  /** Null = until somebody lifts it. */
  days: z.number().int().min(1).max(365).nullable().default(null),
  reason: z.string().trim().max(300).default(''),
});
export type HubLimitPerson = z.input<typeof HubLimitPersonSchema>;

/** What the person themselves sees. */
export interface HubMyLimit {
  limit: HubLimit;
  until: string | null;
  reason: string;
}
export interface HubLimitedPerson extends HubMyLimit {
  id: string;
  person: HubPerson;
  /** Null = every channel. */
  channel: HubChannelBrief | null;
  byName: string;
  at: string;
}

export const HUB_HISTORY = {
  report_kept: 'kept',
  hide: 'hid',
  remove: 'removed',
  restore: 'brought back',
  comments_off: 'turned off comments on',
  comments_on: 'turned on comments on',
  limit_posting: 'stopped new posts from',
  limit_all: 'suspended',
  limit_lifted: 'lifted the limit of',
  flag: 'sent to the queue',
} as const;
export type HubHistoryAction = keyof typeof HUB_HISTORY;
export interface HubHistoryItem {
  id: string;
  action: HubHistoryAction;
  target: 'post' | 'comment' | 'person';
  /** Still openable; null once it was deleted. */
  postId: string | null;
  /** Whose post or comment, or the person it is about. */
  person: HubPerson;
  channel: HubChannelBrief | null;
  /** The first words, as they were then. */
  excerpt: string;
  reason: string;
  /** Null = the community rules did it by themselves. */
  byName: string | null;
  at: string;
}
export const HubHistoryQuerySchema = z.object({
  channelId: ServerIdSchema.optional(),
  personId: ServerIdSchema.optional(),
  cursor: z.string().max(60).optional(),
});

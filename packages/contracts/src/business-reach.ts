import { z } from 'zod';

/**
 * SampConnect as a Broadcasts channel (docs/broadcasts.md → SampConnect): a workspace writes to
 * the people of its network from one business account, in an ordinary chat with clickable
 * answers. Who may be written to is decided by the person: offers need their Yes, updates need a
 * relationship, and Stop ends both at once.
 */

/** Where the people of a network audience come from. Nobody is copied: it is read when it is used. */
export const NETWORK_SOURCES = [
  'connections',
  'followers',
  'following',
  'communities',
  'colleagues',
  'subscribers',
  'new_users',
  'everyone',
] as const;
export type NetworkSource = (typeof NETWORK_SOURCES)[number];

export const NETWORK_SOURCE_INFO: Record<
  NetworkSource,
  { label: string; hint: string; /** Only for workspaces SampConnect allows it. */ granted?: true }
> = {
  connections: { label: 'My connections', hint: 'People who accepted your request, or you theirs' },
  followers: { label: 'My followers', hint: 'People who follow you' },
  following: {
    label: 'People I follow',
    hint: 'They get a message only when they said yes to your business',
  },
  communities: { label: 'My communities', hint: 'Members of communities you own or manage' },
  colleagues: { label: 'My organization', hint: 'Everyone in your workspace' },
  subscribers: {
    label: 'Business subscribers',
    hint: 'People who said yes to news and offers, or wrote to your business',
  },
  new_users: {
    label: 'New on SampConnect',
    hint: 'People who joined in the last days you set',
    granted: true,
  },
  everyone: { label: 'Everyone on SampConnect', hint: 'All registered people', granted: true },
};

const words = z.array(z.string().trim().min(1).max(80)).max(20).default([]);
export const NetworkAudienceRulesSchema = z.object({
  sources: z.array(z.enum(NETWORK_SOURCES)).max(NETWORK_SOURCES.length).default([]),
  /** Only these communities (empty = all the communities you run). */
  communityIds: z.array(z.string().max(64)).max(50).default([]),
  /** 'new_users': joined in the last N days. */
  joinedWithinDays: z.number().int().min(1).max(365).default(30),
  /** Only what people show to everyone in their profile is used for these. */
  countries: words,
  cities: words,
  interests: words,
});
export type NetworkAudienceRules = z.output<typeof NetworkAudienceRulesSchema>;
export const EMPTY_NETWORK_RULES: NetworkAudienceRules = NetworkAudienceRulesSchema.parse({});

/** Contact id of a network person in Broadcasts rows. */
export const networkContactId = (userId: string) => `net_${userId}`;
export const networkUserIdOf = (contactId: string) =>
  contactId.startsWith('net_') ? contactId.slice(4) : null;

/** GET /v1/business/broadcasts/network: what a network audience can be made of. */
export interface NetworkReachOptions {
  /** The person's own Network account is there (their connections can be used). */
  linked: boolean;
  /** SampConnect allows this workspace to write to everyone. */
  everyoneAllowed: boolean;
  dailyLimit: number | null;
  sentToday: number;
  counts: Partial<Record<NetworkSource, number>>;
  communities: { id: string; name: string; members: number }[];
}

// ─── the message in the chat ───────────────────────────────────────────────

/** updates: announcements, surveys, events, reminders. offers: promotions and advertising. */
export const BUSINESS_PURPOSES = ['updates', 'offers'] as const;
export type BusinessPurpose = (typeof BUSINESS_PURPOSES)[number];

export const BusinessButtonSchema = z.object({
  id: z.string().min(1).max(40),
  /** reply: sends the label as the person's answer. done: "I have finished it". */
  kind: z.enum(['url', 'phone', 'reply', 'done', 'yes', 'no']),
  label: z.string().min(1).max(60),
  value: z.string().max(2000).default(''),
});
export type BusinessButton = z.infer<typeof BusinessButtonSchema>;

/** `metadata.business` on a message a business account sent. */
export const BusinessMessageSchema = z.object({
  name: z.string().max(200),
  purpose: z.enum(BUSINESS_PURPOSES).nullable().default(null),
  title: z.string().max(200).nullable().default(null),
  footer: z.string().max(200).nullable().default(null),
  buttons: z.array(BusinessButtonSchema).max(16).default([]),
  /** The answer button this person pressed. */
  picked: z.string().max(40).nullable().default(null),
  reminder: z.boolean().default(false),
  /** Written by the business's chatbot: a pressed choice goes to it (docs/chatbot.md). */
  bot: z.boolean().default(false),
});
export type BusinessMessage = z.infer<typeof BusinessMessageSchema>;

export function businessMessageOf(m: {
  metadata?: Record<string, unknown>;
}): BusinessMessage | null {
  const r = BusinessMessageSchema.safeParse(m.metadata?.business);
  return r.success ? r.data : null;
}

/** POST /v1/network/business/press */
export const PressButtonSchema = z.object({
  messageId: z.string().min(1).max(64),
  buttonId: z.string().min(1).max(40),
});

// ─── what the person allows ────────────────────────────────────────────────

/** One business in Settings → Business messages (GET /v1/network/business/preferences). */
export interface BusinessSubscription {
  businessId: string;
  name: string;
  conversationId: string | null;
  /** null = never asked or not answered. */
  offers: boolean | null;
  stopped: boolean;
}
export interface BusinessMessagePreferences {
  /** false = no business may write first. */
  allow: boolean;
  businesses: BusinessSubscription[];
}
export const SetBusinessAllowSchema = z.object({ allow: z.boolean() });
export const SetBusinessSubscriptionSchema = z
  .object({ offers: z.boolean().optional(), stopped: z.boolean().optional() })
  .refine((v) => v.offers !== undefined || v.stopped !== undefined, 'Nothing to change');

// ─── batches and reminders ─────────────────────────────────────────────────

export const BroadcastBatchSchema = z.object({
  size: z.number().int().min(1).max(50_000),
  everyMinutes: z.number().int().min(1).max(10_080),
});
export type BroadcastBatch = z.output<typeof BroadcastBatchSchema>;

export const REMINDER_WHO = ['no_answer', 'not_done', 'unread'] as const;
export type ReminderWho = (typeof REMINDER_WHO)[number];
export const REMINDER_WHO_LABELS: Record<ReminderWho, string> = {
  no_answer: 'Did not click or answer',
  not_done: 'Has not finished it',
  unread: 'Has not read it',
};
export const MAX_REMINDERS = 3;
export const BroadcastReminderSchema = z.object({
  /** Hours after the first message to that person. */
  afterHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 60),
  who: z.enum(REMINDER_WHO).default('no_answer'),
  /** Its own template per channel; channels without one send the first message again. */
  content: z
    .array(
      z.object({
        channel: z.enum(['sampconnect', 'whatsapp', 'email', 'sms']),
        templateId: z.string().min(1).max(64),
      }),
    )
    .max(4)
    .default([]),
});
export type BroadcastReminder = z.output<typeof BroadcastReminderSchema>;

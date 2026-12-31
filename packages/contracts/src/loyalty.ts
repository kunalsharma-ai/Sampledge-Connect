import { z } from 'zod';

/**
 * Business → Loyalty & Feedback (docs/loyalty.md): points for what customers buy and book, levels,
 * rewards, bringing friends, and asking how it was (satisfaction 1-5, recommendation 0-10).
 * Points are a thank-you of the business; they are not money and SampConnect never pays them out.
 */

export const LOYALTY_NEEDS = 'Points and feedback belong to contacts of CRM & Leads. Ask SampConnect to turn it on.'; // prettier-ignore

const words = (max: number) => z.string().trim().max(max).default('');
const whole = (max: number) => z.number().int().min(0).max(max);
const id = z.string().trim().min(1).max(40);

export const REWARD_KINDS = ['percent', 'amount', 'gift'] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

export const LoyaltyLevelSchema = z.object({
  id,
  name: z.string().trim().min(1, 'Name the level').max(30),
  /** All points ever earned, spent ones included. */
  from: whole(100_000_000),
  /** Points for purchases times this. */
  times: z.number().min(1).max(10).multipleOf(0.1).default(1),
  /** What they get, in your words. */
  perks: words(200),
  /** Put on the CRM contact when they reach it: for lists, broadcasts and Automation. */
  tag: words(40),
});
export type LoyaltyLevel = z.output<typeof LoyaltyLevelSchema>;

export const LoyaltyRewardSchema = z
  .object({
    id,
    name: z.string().trim().min(1, 'Name the reward').max(80),
    description: words(300),
    points: whole(100_000_000).min(1, 'At least 1 point'),
    kind: z.enum(REWARD_KINDS),
    /** Percent, or an amount in the shop's smallest unit (paise). */
    value: z.number().min(0).max(1_000_000_000).default(0),
    active: z.boolean().default(true),
  })
  .superRefine((r, ctx) => {
    if (r.kind === 'percent' && (r.value <= 0 || r.value > 100))
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'Between 1% and 100%' });
    if (r.kind === 'amount' && (r.value < 1 || !Number.isInteger(r.value)))
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter an amount' });
  });
export type LoyaltyReward = z.output<typeof LoyaltyRewardSchema>;

export const LoyaltySettingsSchema = z
  .object({
    on: z.boolean().default(false),
    /** What a point is called: "points", "stars". */
    pointsName: z.string().trim().min(1).max(20).default('points'),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .default('#7c3aed'),
    /** One point for each of this much received (smallest unit). 0 = no points for orders. */
    spendPerPoint: whole(1_000_000_000).default(10_000),
    /** For a booking that took place. */
    perBooking: whole(1_000_000).default(0),
    welcome: whole(1_000_000).default(0),
    /** When a friend they brought buys for the first time: for them, and for the friend. */
    referral: whole(1_000_000).default(0),
    friend: whole(1_000_000).default(0),
    /** Customers join with their first purchase; otherwise only on the page or by your team. */
    autoJoin: z.boolean().default(true),
    /** Points end after this many months without a purchase or booking. null = never. */
    endAfterMonths: z.number().int().min(1).max(60).nullable().default(null),
    /** How long a discount code from a reward can be used. */
    codeDays: z.number().int().min(1).max(730).default(90),
    levels: z.array(LoyaltyLevelSchema).max(8).default([]),
    rewards: z.array(LoyaltyRewardSchema).max(30).default([]),
  })
  .superRefine((s, ctx) => {
    const say = (message: string) => ctx.addIssue({ code: 'custom', path: ['levels'], message });
    if (s.levels.length && !s.levels.some((l) => l.from === 0))
      say('The first level starts at 0 points');
    if (new Set(s.levels.map((l) => l.from)).size < s.levels.length)
      say('Two levels start at the same points');
  });
export type LoyaltySettings = z.output<typeof LoyaltySettingsSchema>;
export type LoyaltySettingsInput = z.input<typeof LoyaltySettingsSchema>;

export const FEEDBACK_QUESTIONS = ['csat', 'nps'] as const;
export type FeedbackQuestion = (typeof FEEDBACK_QUESTIONS)[number];
export const FEEDBACK_QUESTION_LABELS: Record<FeedbackQuestion, string> = {
  csat: 'How satisfied were you? (1 to 5)',
  nps: 'Would you recommend us? (0 to 10)',
};
export const FEEDBACK_ABOUT = ['order', 'booking', 'chat', 'ticket', 'page'] as const;
export type FeedbackAbout = (typeof FEEDBACK_ABOUT)[number];
export const FEEDBACK_ABOUT_LABELS: Record<FeedbackAbout, string> = {
  order: 'Order',
  booking: 'Booking',
  chat: 'Conversation',
  ticket: 'Ticket',
  page: 'Feedback page',
};
/** Under this is a low score: 1 to 2 of 5, 0 to 6 of 10. */
export const isLowScore = (q: FeedbackQuestion, score: number) =>
  q === 'csat' ? score <= 2 : score <= 6;
export const isTopScore = (q: FeedbackQuestion, score: number) =>
  q === 'csat' ? score >= 4 : score >= 9;

export const FeedbackSettingsSchema = z.object({
  afterOrder: z.boolean().default(false),
  afterBooking: z.boolean().default(false),
  afterChat: z.boolean().default(false),
  afterTicket: z.boolean().default(false),
  question: z.enum(FEEDBACK_QUESTIONS).default('csat'),
  /** Hours after it is over. */
  waitHours: whole(720).default(2),
  /** The same customer is not asked again for this many days. */
  restDays: whole(365).default(30),
  /** A page anybody can open (for a sign at the counter). */
  page: z.boolean().default(false),
  intro: words(300),
  thanks: words(300),
  /** Tell the people of Loyalty & Feedback about a low score. */
  alert: z.boolean().default(true),
});
export type FeedbackSettings = z.output<typeof FeedbackSettingsSchema>;
export type FeedbackSettingsInput = z.input<typeof FeedbackSettingsSchema>;

// ─── members and points ───────────────────────────────────────────────────

export const ENTRY_KINDS = [
  'order',
  'booking',
  'welcome',
  'referral',
  'friend',
  'team',
  'reward',
  'back',
  'ended',
] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export interface PointsEntry {
  id: string;
  kind: EntryKind;
  points: number;
  text: string;
  at: string;
  /** The person of the team, for the team only. */
  byName: string | null;
}
export type ClaimState = 'ready' | 'given' | 'cancelled';
/** A reward somebody took. A discount is a code for the shop; a gift is handed over by the team. */
export interface RewardClaim {
  id: string;
  name: string;
  kind: RewardKind;
  points: number;
  state: ClaimState;
  code: string | null;
  codeUsed: boolean;
  endsAt: string | null;
  at: string;
}
export interface LoyaltyMemberRow {
  id: string;
  contactId: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** What they say at the counter. */
  code: string;
  points: number;
  earned: number;
  level: string | null;
  joinedAt: string;
  lastAt: string;
}
export interface LoyaltyMember extends LoyaltyMemberRow {
  link: string;
  endsAt: string | null;
  brought: number;
  entries: PointsEntry[];
  claims: RewardClaim[];
}
export interface LoyaltyMemberList {
  members: LoyaltyMemberRow[];
  total: number;
}
export interface OpenClaim extends RewardClaim {
  memberId: string;
  memberName: string;
}

export const PointsByTeamSchema = z.object({
  points: z
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((n) => n !== 0, 'Enter how many points'),
  reason: z.string().trim().min(1, 'Say why').max(200),
  /** Made by the browser: pressing twice counts once. */
  key: z.uuid(),
});
export const JoinByTeamSchema = z.object({ contactId: z.string().min(1).max(64) });
export const TakeRewardSchema = z.object({ rewardId: id, key: z.uuid() });

// ─── feedback ─────────────────────────────────────────────────────────────

export interface FeedbackRow {
  id: string;
  about: FeedbackAbout;
  /** "Order 12", "Haircut". */
  what: string;
  question: FeedbackQuestion;
  score: number;
  comment: string;
  name: string;
  email: string | null;
  contactId: string | null;
  staffName: string | null;
  at: string;
  low: boolean;
  done: { at: string; byName: string; note: string } | null;
}
export const FEEDBACK_FILTERS = ['open', 'low', 'top', 'all'] as const;
export type FeedbackFilter = (typeof FEEDBACK_FILTERS)[number];
export const FEEDBACK_FILTER_LABELS: Record<FeedbackFilter, string> = {
  open: 'Low and not looked after',
  low: 'All low scores',
  top: 'Happy customers',
  all: 'All answers',
};
export interface FeedbackList {
  answers: FeedbackRow[];
  counts: Record<FeedbackFilter, number>;
}
export const FeedbackDoneSchema = z.object({ done: z.boolean(), note: words(500) });

/** GET /v1/business/loyalty/home */
export interface LoyaltyHome {
  settings: LoyaltySettings;
  feedback: FeedbackSettings;
  /** The CRM is on: without it there is nobody to give points to. */
  crm: boolean;
  /** Orders, Bookings, the Business Inbox and Support are on for this workspace. */
  has: { orders: boolean; bookings: boolean; chats: boolean; tickets: boolean; shop: boolean };
  currency: string;
  pointsUrl: string;
  feedbackUrl: string;
  members: number;
  /** Points customers hold now. */
  points: number;
  toHandOver: OpenClaim[];
  /** The last 90 days. */
  scores: { csat: number | null; csatCount: number; nps: number | null; npsCount: number };
  lowOpen: number;
  canManage: boolean;
}

/** The business on its customer pages. */
export interface BusinessFace {
  name: string;
  logo: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  chatUrl: string | null;
}

// ─── what a customer sees ─────────────────────────────────────────────────

export interface PublicLoyalty {
  slug: string;
  business: BusinessFace;
  pointsName: string;
  color: string;
  currency: string;
  open: boolean;
  spendPerPoint: number;
  perBooking: number;
  welcome: number;
  referral: number;
  friend: number;
  endAfterMonths: number | null;
  levels: Pick<LoyaltyLevel, 'id' | 'name' | 'from' | 'times' | 'perks'>[];
  rewards: LoyaltyReward[];
  shopUrl: string | null;
  bookingUrl: string | null;
}
export interface PointsCard extends PublicLoyalty {
  /** First name only: the link may be passed on. */
  name: string;
  code: string;
  points: number;
  earned: number;
  level: string | null;
  next: { name: string; missing: number } | null;
  endsAt: string | null;
  entries: Omit<PointsEntry, 'byName'>[];
  claims: RewardClaim[];
  /** To pass on to friends. null = no points for bringing friends. */
  inviteUrl: string | null;
}
export interface MyPointsCard {
  businessName: string;
  pointsName: string;
  points: number;
  level: string | null;
  link: string;
}
export const FindCardSchema = z.object({
  email: z.email('Enter your email').trim().toLowerCase().max(254),
  name: z.string().trim().min(1, 'Enter your name').max(120),
});

export interface PublicFeedback {
  business: BusinessFace;
  color: string;
  question: FeedbackQuestion;
  what: string;
  intro: string;
  thanks: string;
  score: number | null;
  comment: string;
  /** An answer can be corrected for a day. */
  canAnswer: boolean;
  /** The open page asks who writes; a personal link knows. */
  asksName: boolean;
}
export const AnswerFeedbackSchema = z.object({
  score: z.number().int().min(0).max(10),
  comment: words(2000),
  name: words(120),
  email: z
    .union([z.literal(''), z.email('Enter a valid email')])
    .default('')
    .transform((v) => v.toLowerCase()),
});
export type AnswerFeedbackInput = z.input<typeof AnswerFeedbackSchema>;

/** Points for money received, with the level's factor. Rounded down, never below 0. */
export const loyaltyPointsFor = (received: number, spendPerPoint: number, times = 1) =>
  spendPerPoint > 0 ? Math.max(0, Math.floor((received / spendPerPoint) * times + 1e-9)) : 0;
export function levelAt<T extends Pick<LoyaltyLevel, 'from'>>(levels: T[], earned: number) {
  const up = [...levels].sort((a, b) => a.from - b.from);
  return {
    level: up.filter((l) => l.from <= earned).at(-1) ?? null,
    next: up.find((l) => l.from > earned) ?? null,
  };
}
export const rewardText = (
  r: Pick<LoyaltyReward, 'kind' | 'value'>,
  money: (minor: number) => string,
) =>
  r.kind === 'percent'
    ? `${r.value}% off your next order`
    : r.kind === 'amount'
      ? `${money(r.value)} off your next order`
      : 'A gift from the team';

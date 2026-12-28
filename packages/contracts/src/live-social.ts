import { z } from 'zod';
import { EmojiCharSchema, StickerSpecSchema, type StickerSpec } from './creative.js';
import { GifMessageSchema, type GifMessage } from './gifs.js';
import type { LiveComment, LiveSummary } from './live.js';
import type { NetworkPerson } from './network.js';

/**
 * What makes a VibeLive broadcast social (docs/vibelive.md): reactions, what a comment can carry,
 * asking to watch, who is told when somebody goes live, the host's numbers and achievements.
 */

// ─── reactions ──────────────────────────────────────────────────────────────

/** The quick ones. `heart` … `wow` are the first eight and keep their ids for older apps. */
export const LIVE_REACTIONS = [
  { id: 'heart', label: 'Heart', emoji: '❤️', set: 'love' },
  { id: 'like', label: 'Like', emoji: '👍', set: 'cheer' },
  { id: 'clap', label: 'Clap', emoji: '👏', set: 'cheer' },
  { id: 'fire', label: 'Fire', emoji: '🔥', set: 'cheer' },
  { id: 'laugh', label: 'Laugh', emoji: '😂', set: 'fun' },
  { id: 'celebrate', label: 'Celebrate', emoji: '🎉', set: 'party' },
  { id: 'support', label: 'Support', emoji: '🤝', set: 'cheer' },
  { id: 'wow', label: 'Wow', emoji: '😮', set: 'fun' },
  { id: 'love_eyes', label: 'Love it', emoji: '😍', set: 'love' },
  { id: 'kiss', label: 'Kiss', emoji: '😘', set: 'love' },
  { id: 'hug', label: 'Hug', emoji: '🤗', set: 'love' },
  { id: 'hearts', label: 'Sparkling heart', emoji: '💖', set: 'love' },
  { id: 'rose', label: 'Rose', emoji: '🌹', set: 'love' },
  { id: 'hundred', label: 'Hundred', emoji: '💯', set: 'cheer' },
  { id: 'strong', label: 'Strong', emoji: '💪', set: 'cheer' },
  { id: 'namaste', label: 'Namaste', emoji: '🙏', set: 'cheer' },
  { id: 'star', label: 'Star', emoji: '🌟', set: 'cheer' },
  { id: 'crown', label: 'Crown', emoji: '👑', set: 'cheer' },
  { id: 'trophy', label: 'Trophy', emoji: '🏆', set: 'cheer' },
  { id: 'rofl', label: 'Rolling on the floor', emoji: '🤣', set: 'fun' },
  { id: 'cool', label: 'Cool', emoji: '😎', set: 'fun' },
  { id: 'mind_blown', label: 'Mind blown', emoji: '🤯', set: 'fun' },
  { id: 'cry', label: 'Touched', emoji: '😭', set: 'fun' },
  { id: 'think', label: 'Thinking', emoji: '🤔', set: 'fun' },
  { id: 'party', label: 'Party', emoji: '🥳', set: 'party' },
  { id: 'dance', label: 'Dance', emoji: '💃', set: 'party' },
  { id: 'music', label: 'Music', emoji: '🎶', set: 'party' },
  { id: 'gift', label: 'Gift', emoji: '🎁', set: 'party' },
  { id: 'cake', label: 'Cake', emoji: '🎂', set: 'party' },
  { id: 'balloon', label: 'Balloon', emoji: '🎈', set: 'party' },
  { id: 'rocket', label: 'Rocket', emoji: '🚀', set: 'party' },
  { id: 'diya', label: 'Diya', emoji: '🪔', set: 'party' },
] as const;
export const LIVE_REACTION_SETS = [
  { id: 'love', label: 'Love' },
  { id: 'cheer', label: 'Cheer' },
  { id: 'fun', label: 'Fun' },
  { id: 'party', label: 'Party' },
] as const;
/** One tap from the comment box. */
export const LIVE_QUICK_REACTIONS = ['heart', 'fire', 'clap', 'laugh', 'love_eyes', 'celebrate'];

/** A quick reaction's id, or any emoji from the library. */
export type LiveReaction = string;
export type LiveReactionCounts = Record<LiveReaction, number>;
/** Where kinds beyond the limit are counted, so a broadcast's record can't grow without end. */
export const LIVE_REACTION_OTHER = 'other';
export const LIVE_REACTION_KINDS_MAX = 80;
const REACTION = new Map<string, (typeof LIVE_REACTIONS)[number]>(
  LIVE_REACTIONS.map((r) => [r.id, r]),
);
const BY_EMOJI = new Map<string, string>(LIVE_REACTIONS.map((r) => [r.emoji, r.id]));
/** The same emoji is one kind, picked from the quick ones or from the library. */
export const LiveReactionSchema = z
  .string()
  .max(40)
  .refine((k) => REACTION.has(k) || EmojiCharSchema.safeParse(k).success, 'Not a reaction')
  .transform((k) => BY_EMOJI.get(k) ?? k);
export const liveReactionOf = (emoji: string): LiveReaction => BY_EMOJI.get(emoji) ?? emoji;
export const liveReactionEmoji = (k: LiveReaction): string =>
  REACTION.get(k)?.emoji ?? (k === LIVE_REACTION_OTHER ? '✨' : k);
export const liveReactionLabel = (k: LiveReaction): string =>
  REACTION.get(k)?.label ?? (k === LIVE_REACTION_OTHER ? 'Other emoji' : k);
/** Most used first. */
export const liveTopReactions = (counts: LiveReactionCounts, max = 12): [LiveReaction, number][] =>
  Object.entries(counts)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, max);

// ─── what a comment carries ─────────────────────────────────────────────────

/** Resized on the device before it is sent. */
export const LIVE_PICTURE_MAX_BYTES = 600 * 1024;
export const LiveCommentMediaSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('sticker'), spec: StickerSpecSchema }).strict(),
  z.object({ kind: z.literal('gif'), gif: GifMessageSchema }).strict(),
  /** `pictureId` comes from PUT /:id/pictures. */
  z
    .object({
      kind: z.literal('picture'),
      pictureId: z.string().min(1).max(80),
      width: z.number().int().min(1).max(10_000),
      height: z.number().int().min(1).max(10_000),
    })
    .strict(),
]);
export type LiveCommentMedia =
  | { kind: 'sticker'; spec: StickerSpec }
  | { kind: 'gif'; gif: GifMessage }
  | { kind: 'picture'; pictureId: string; width: number; height: number };
export type LiveCommentMediaInput = z.input<typeof LiveCommentMediaSchema>;
/** For replies, the pinned line and screen readers. */
export const liveCommentText = (c: Pick<LiveComment, 'text' | 'media'>): string =>
  c.text ||
  (c.media?.kind === 'sticker'
    ? c.media.spec.caption || 'Sticker'
    : c.media?.kind === 'gif'
      ? 'GIF'
      : c.media
        ? 'Picture'
        : '');

/** Your reaction to one comment; null takes it back. */
export const LiveCommentReactSchema = z.object({ kind: LiveReactionSchema.nullable() });

export const LIVE_COMMENT_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'host', label: 'Host' },
  { id: 'you', label: 'About you' },
  { id: 'media', label: 'Media' },
] as const;
export type LiveCommentFilter = (typeof LIVE_COMMENT_FILTERS)[number]['id'];

const HANDLE = /(^|[^\p{L}\p{N}_@])@([\p{L}\p{N}._-]{2,40})/gu;
const cleanHandle = (h: string) => h.toLowerCase().replace(/[._-]+$/, '');
/** The people named with @ in a comment, as handles. */
export const liveMentions = (text: string): string[] => [
  ...new Set([...text.matchAll(HANDLE)].map((m) => cleanHandle(m[2]!))),
];
/** A comment cut into words and @names, to colour the names. */
export function liveCommentParts(text: string): { text: string; handle: string | null }[] {
  const out: { text: string; handle: string | null }[] = [];
  let at = 0;
  for (const m of text.matchAll(HANDLE)) {
    const from = m.index + m[1]!.length;
    const handle = cleanHandle(m[2]!);
    const to = from + 1 + handle.length;
    if (from > at) out.push({ text: text.slice(at, from), handle: null });
    out.push({ text: text.slice(from, to), handle });
    at = to;
  }
  if (at < text.length) out.push({ text: text.slice(at), handle: null });
  return out;
}
export function liveCommentShown(
  c: LiveComment,
  filter: LiveCommentFilter,
  by: { me: { userId: string; handle: string }; moderatorIds: readonly string[] },
): boolean {
  switch (filter) {
    case 'host':
      return c.isHost || by.moderatorIds.includes(c.author.userId);
    case 'you':
      return liveCommentAboutMe(c, by.me);
    case 'media':
      return !!c.media;
    default:
      return true;
  }
}
/** Somebody named you or answered you. */
export const liveCommentAboutMe = (
  c: LiveComment,
  me: { userId: string; handle: string },
): boolean =>
  c.author.userId !== me.userId &&
  (c.replyTo?.userId === me.userId || liveMentions(c.text).includes(me.handle.toLowerCase()));

// ─── asking to watch ────────────────────────────────────────────────────────

/**
 * A broadcast for followers or connections that lets other people ask to come in
 * (`allow.watchRequests`). They see this much of it and nothing else.
 */
export const LIVE_DOOR_AUDIENCES = ['public', 'followers', 'connections'] as const;
export type LiveDoorState = 'none' | 'asked' | 'declined';
export interface LiveDoor {
  liveId: string;
  host: NetworkPerson;
  title: string;
  category: LiveSummary['category'];
  startedAt: string;
  state: LiveDoorState;
}
export interface LiveDoorQueue {
  asked: { person: NetworkPerson; at: string }[];
}
export const LiveDoorAnswerSchema = z.object({ accept: z.boolean() });

// ─── who is told ────────────────────────────────────────────────────────────

/** "Tell me when somebody goes live". */
export const LIVE_ALERTS = [
  {
    id: 'everyone',
    label: 'Everyone who goes live in public',
    hint: 'Also people you don’t know yet',
  },
  {
    id: 'known',
    label: 'People I know',
    hint: 'Connections, people you follow and colleagues',
  },
  { id: 'chosen', label: 'Only people I chose', hint: 'Those whose bell you switched on' },
  { id: 'off', label: 'Nobody', hint: 'You still find broadcasts in Vibe Live' },
] as const;
export type LiveAlerts = (typeof LIVE_ALERTS)[number]['id'];
export const LIVE_ALERT_IDS = LIVE_ALERTS.map((a) => a.id) as [LiveAlerts, ...LiveAlerts[]];
/** The bell of one broadcaster; `default` follows the choice above. */
export const LiveBellSchema = z.object({ bell: z.enum(['on', 'off', 'default']) });
export type LiveBell = z.infer<typeof LiveBellSchema>['bell'];
/** Whether somebody hears that a broadcast started. `asked`: invited or registered for it. */
export function liveAlertWanted(
  p: { alerts: LiveAlerts; bell: LiveBell },
  why: { known: boolean; asked: boolean },
): boolean {
  if (why.asked) return true;
  if (p.bell !== 'default') return p.bell === 'on';
  return p.alerts === 'everyone' || (p.alerts === 'known' && why.known);
}

export const LiveInvitePeopleSchema = z.object({
  userIds: z.array(z.string().min(1).max(80)).min(1).max(50),
});

// ─── the host's numbers while on air ────────────────────────────────────────

export interface LivePulse {
  liveId: string;
  viewers: number;
  peakViewers: number;
  uniqueViewers: number;
  watchSeconds: number;
  averageWatchSeconds: number;
  comments: number;
  commenters: number;
  questions: number;
  reactionTotal: number;
  reactions: LiveReactionCounts;
  newFollowers: number;
  invited: number;
  /** People watching at each full minute, then now. */
  timeline: number[];
  /** Most active first: comments and taps, counted by the server. */
  fans: { person: NetworkPerson; comments: number; taps: number }[];
}

// ─── achievements ───────────────────────────────────────────────────────────

export type LiveMilestoneKind =
  'first' | 'viewers' | 'peak' | 'reactions' | 'comments' | 'followers' | 'minutes';
export interface LiveMilestone {
  id: string;
  kind: LiveMilestoneKind;
  /** The step that was reached. */
  step: number;
  emoji: string;
  title: string;
  line: string;
}
const STEPS: {
  kind: Exclude<LiveMilestoneKind, 'first'>;
  emoji: string;
  steps: number[];
  title: (n: number) => string;
  line: string;
}[] = [
  {
    kind: 'viewers',
    emoji: '👀',
    steps: [10, 25, 50, 100, 250, 500, 1000, 5000, 10_000],
    title: (n) => `${n.toLocaleString('en-US')} people watched`,
    line: 'came by during one broadcast',
  },
  {
    kind: 'peak',
    emoji: '🚀',
    steps: [5, 10, 25, 50, 100, 250, 500, 1000, 3000],
    title: (n) => `${n.toLocaleString('en-US')} at the same time`,
    line: 'watching together at the best moment',
  },
  {
    kind: 'reactions',
    emoji: '🔥',
    steps: [50, 100, 500, 1000, 5000, 10_000, 50_000, 100_000],
    title: (n) => `${n.toLocaleString('en-US')} reactions`,
    line: 'sent by the audience',
  },
  {
    kind: 'comments',
    emoji: '💬',
    steps: [10, 50, 100, 500, 1000, 5000],
    title: (n) => `${n.toLocaleString('en-US')} comments`,
    line: 'in the conversation',
  },
  {
    kind: 'followers',
    emoji: '💖',
    steps: [1, 5, 10, 25, 50, 100, 500, 1000],
    title: (n) => (n === 1 ? 'First new follower' : `${n.toLocaleString('en-US')} new followers`),
    line: 'joined during one broadcast',
  },
  {
    kind: 'minutes',
    emoji: '⏱️',
    steps: [30, 60, 120, 240, 480],
    title: (n) => (n < 60 ? `${n} minutes live` : `${n / 60} ${n === 60 ? 'hour' : 'hours'} live`),
    line: 'without a break',
  },
];
export type LiveMilestoneNumbers = Pick<
  LiveSummary,
  'uniqueViewers' | 'peakViewers' | 'reactionTotal' | 'comments' | 'newFollowers'
> & { durationSeconds: number };
/** The highest step reached of each kind. Only from numbers the server counted. */
export function liveMilestones(n: LiveMilestoneNumbers, first = false): LiveMilestone[] {
  const value = {
    viewers: n.uniqueViewers,
    peak: n.peakViewers,
    reactions: n.reactionTotal,
    comments: n.comments,
    followers: n.newFollowers,
    minutes: Math.floor(n.durationSeconds / 60),
  };
  return [
    ...(first
      ? [
          {
            id: 'first',
            kind: 'first' as const,
            step: 1,
            emoji: '🎬',
            title: 'First broadcast',
            line: 'on air for the very first time',
          },
        ]
      : []),
    ...STEPS.flatMap((s): LiveMilestone[] => {
      const step = s.steps.filter((x) => x <= value[s.kind]).at(-1);
      return step === undefined
        ? []
        : [
            {
              id: `${s.kind}:${step}`,
              kind: s.kind,
              step,
              emoji: s.emoji,
              title: s.title(step),
              line: s.line,
            },
          ];
    }),
  ];
}

/** Looks of the picture a host shares. */
export const LIVE_CARD_LOOKS = [
  { id: 'aurora', label: 'Aurora', from: '#5B1FA8', via: '#E0245E', to: '#FF8A5C', ink: '#FFFFFF' },
  { id: 'night', label: 'Night', from: '#070B1D', via: '#1B2A6B', to: '#6D3BE0', ink: '#FFFFFF' },
  { id: 'gold', label: 'Gold', from: '#2A1600', via: '#8A5A00', to: '#F2B632', ink: '#FFFFFF' },
  { id: 'mint', label: 'Mint', from: '#003D36', via: '#00806B', to: '#5BD9A5', ink: '#FFFFFF' },
] as const;
export type LiveCardLook = (typeof LIVE_CARD_LOOKS)[number]['id'];

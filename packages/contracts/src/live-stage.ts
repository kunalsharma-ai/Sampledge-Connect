import { z } from 'zod';
import type { NetworkPerson } from './network.js';

/**
 * VibeLive on stage (docs/vibelive.md → On screen together): guests, co-hosts, moderators,
 * questions, polls, quizzes and battles of a broadcast. The server decides everything here;
 * the apps only ask.
 */

const Id = z.string().min(1).max(80);

// ─── moderators ─────────────────────────────────────────────────────────────

export const LIVE_MOD_RIGHTS = [
  { id: 'comments', label: 'Comments', hint: 'Delete and pin comments, stop someone’s comments' },
  { id: 'viewers', label: 'Viewers', hint: 'Remove people from the broadcast' },
  { id: 'questions', label: 'Questions', hint: 'Choose, answer and hide questions' },
  { id: 'guests', label: 'Guests', hint: 'Invite, approve and manage guests' },
] as const;
export type LiveModRight = (typeof LIVE_MOD_RIGHTS)[number]['id'];
export const LIVE_MOD_RIGHT_IDS = LIVE_MOD_RIGHTS.map((r) => r.id) as [
  LiveModRight,
  ...LiveModRight[],
];
/** An empty list takes the role away. */
export const LiveModeratorSchema = z.object({
  rights: z.array(z.enum(LIVE_MOD_RIGHT_IDS)).transform((r) => [...new Set(r)]),
});
export interface LiveModerator {
  person: NetworkPerson;
  rights: LiveModRight[];
}

// ─── guests ─────────────────────────────────────────────────────────────────

/** `invited`: asked by the host, or their own request was accepted; they still have to join. */
export type LiveGuestState = 'none' | 'asked' | 'invited' | 'on';

/** `auto`: side by side for two, three, four and more; `focus`: one person large. */
export const LIVE_LAYOUTS = [
  { id: 'auto', label: 'Everyone the same size' },
  { id: 'focus', label: 'One person large' },
] as const;
export type LiveLayout = (typeof LIVE_LAYOUTS)[number]['id'];

export interface LiveStagePerson {
  person: NetworkPerson;
  cohost: boolean;
  /** What the host lets them use now. */
  mic: boolean;
  cam: boolean;
  screen: boolean;
  joinedAt: string;
  /** Audience Spotlight: they leave the screen by themselves then. */
  until: string | null;
}

export const LIVE_SPOTLIGHT_SECONDS = [60, 120, 300] as const;
export const LiveInviteSchema = z.object({
  userId: Id,
  /** Audience Spotlight: on screen for this long. */
  seconds: z.number().int().min(30).max(900).nullable().default(null),
});
export const LiveStageActionSchema = z.object({
  action: z.enum(['accept', 'reject', 'remove', 'set']),
  mic: z.boolean().optional(),
  cam: z.boolean().optional(),
  screen: z.boolean().optional(),
  cohost: z.boolean().optional(),
});
export type LiveStageAction = z.input<typeof LiveStageActionSchema>;
export const LiveLayoutSchema = z.object({
  layout: z.enum(['auto', 'focus']),
  focusUserId: Id.nullable().default(null),
});
/** `consent`: "yes, I may be recorded", needed while a recording runs. */
export const LiveStageJoinSchema = z.object({ consent: z.boolean().default(false) });

/** GET /:id/stage, for the host and whoever manages guests. */
export interface LiveStageQueue {
  asked: { person: NetworkPerson; at: string }[];
  invited: { person: NetworkPerson; at: string }[];
  places: number;
}

// ─── questions ──────────────────────────────────────────────────────────────

export const LIVE_QUESTION_MAX = 300;
export const LIVE_QUESTION_STATES = ['open', 'answering', 'answered', 'hidden'] as const;
export type LiveQuestionState = (typeof LIVE_QUESTION_STATES)[number];
export interface LiveQuestion {
  questionId: string;
  text: string;
  /** Null when asked without a name; only the server knows who it was. */
  author: NetworkPerson | null;
  mine: boolean;
  votes: number;
  voted: boolean;
  state: LiveQuestionState;
  pinned: boolean;
  createdAt: string;
}
export const LiveAskSchema = z.object({
  clientQuestionId: z.uuid(),
  text: z.string().trim().min(3, 'Write your question').max(LIVE_QUESTION_MAX),
  anonymous: z.boolean().default(false),
});
export const LiveQuestionActionSchema = z
  .object({ state: z.enum(LIVE_QUESTION_STATES), pinned: z.boolean() })
  .partial();

// ─── polls and quizzes ──────────────────────────────────────────────────────

export const LIVE_POLL_OPTIONS_MAX = 6;
export const LIVE_POLL_SECONDS = [0, 30, 60, 120, 300] as const;
export const LivePollRequestSchema = z
  .object({
    clientPollId: z.uuid(),
    kind: z.enum(['poll', 'quiz']).default('poll'),
    question: z.string().trim().min(2, 'Write the question').max(200),
    options: z
      .array(z.string().trim().min(1).max(80))
      .min(2, 'Give at least two answers')
      .max(LIVE_POLL_OPTIONS_MAX),
    /** Several answers may be chosen (polls only). */
    multiple: z.boolean().default(false),
    /** The right answer of a quiz. */
    correct: z.number().int().min(0).nullable().default(null),
    /** 0: until you close it. */
    seconds: z.number().int().min(0).max(1800).default(60),
  })
  .superRefine((v, c) => {
    if (new Set(v.options.map((o) => o.toLowerCase())).size !== v.options.length)
      c.addIssue({ code: 'custom', path: ['options'], message: 'Two answers are the same' });
    if (v.kind === 'quiz' && (v.correct === null || v.correct >= v.options.length))
      c.addIssue({ code: 'custom', path: ['correct'], message: 'Choose the right answer' });
  });
export type LivePollRequest = z.input<typeof LivePollRequestSchema>;
export const LiveVoteSchema = z.object({
  choices: z
    .array(
      z
        .number()
        .int()
        .min(0)
        .max(LIVE_POLL_OPTIONS_MAX - 1),
    )
    .min(1)
    .max(LIVE_POLL_OPTIONS_MAX)
    .transform((c) => [...new Set(c)]),
});

export interface LivePoll {
  pollId: string;
  kind: 'poll' | 'quiz';
  question: string;
  options: { text: string; votes: number }[];
  multiple: boolean;
  /** People who answered. */
  voters: number;
  open: boolean;
  endsAt: string | null;
  /** Quizzes: told when it closes, never before. */
  correct: number | null;
  /** Quizzes: most right answers in this broadcast so far. */
  leaders: { person: NetworkPerson; right: number }[];
  createdAt: string;
}

// ─── battles ────────────────────────────────────────────────────────────────

export const LIVE_BATTLE_SECONDS = [60, 180, 300] as const;
export const LIVE_BATTLE_ROUNDS = 5;
export const LIVE_BATTLE_ROUND_SECONDS = 20;
export const LiveBattleRequestSchema = z.object({
  /** Who the host meets: somebody on screen. */
  userId: Id,
  /** `vote`: viewers decide; `quiz`: five Brain Arena questions, and viewers cheer. */
  mode: z.enum(['vote', 'quiz']).default('vote'),
  topic: z.string().trim().max(120).default(''),
  seconds: z.number().int().min(30).max(900).default(180),
});
export type LiveBattleRequest = z.input<typeof LiveBattleRequestSchema>;
export interface LiveBattleSide {
  person: NetworkPerson;
  votes: number;
  /** Quiz points: right answers. */
  points: number;
}
export interface LiveBattle {
  battleId: string;
  mode: 'vote' | 'quiz';
  topic: string;
  sides: [LiveBattleSide, LiveBattleSide];
  open: boolean;
  endsAt: string;
  round: {
    n: number;
    of: number;
    question: string;
    options: string[];
    endsAt: string;
    /** Who has answered; not what. */
    answered: string[];
  } | null;
  /** The question before this one, now that it is over. */
  last: { question: string; answer: string; right: string[] } | null;
  /** Null while open, and for a draw. */
  winnerId: string | null;
}
/** Points decide a quiz, votes decide the rest and a quiz that is level. */
export function liveBattleWinner(b: {
  mode: 'vote' | 'quiz';
  sides: readonly { id: string; votes: number; points: number }[];
}): string | null {
  const [x, y] = b.sides as [(typeof b.sides)[number], (typeof b.sides)[number]];
  const d = (b.mode === 'quiz' ? x.points - y.points : 0) || x.votes - y.votes;
  return d > 0 ? x.id : d < 0 ? y.id : null;
}

// ─── recording ──────────────────────────────────────────────────────────────

/** `asking`: waiting for every guest to agree. */
export type LiveRecordingState = 'asking' | 'starting' | 'on' | 'stopping';
export interface LiveRecordingStatus {
  state: LiveRecordingState;
  since: string | null;
  /** Guests who haven't answered, and those who said no. */
  waitingFor: string[];
  refused: string[];
}

/** What is yours alone in a broadcast; everything else is the same for everyone. */
export interface LiveMe {
  /** What you may manage: all of it for the host and co-hosts. */
  rights: LiveModRight[];
  cohost: boolean;
  guest: LiveGuestState;
  /** You were asked for the Audience Spotlight: this long. */
  spotlightSeconds: number | null;
  poll: { pollId: string; choices: number[] } | null;
  battle: { battleId: string; userId: string } | null;
  /** A recording waits for your answer. */
  consentAsked: boolean;
  /** You need to register for this broadcast first. */
  registerFor: string | null;
}

import { z } from 'zod';
import type { NetworkPerson } from './network.js';

/**
 * Official content in Connect (docs/panel-network.md → Official content). MADP's admins write it;
 * members read, react, vote and save. Nothing here lets a member publish text or a picture.
 */

/** Where a post appears: the Publish section, the Vibe section (a question of the day) or a community. */
export const CONNECT_PLACES = ['publish', 'vibe', 'community'] as const;
export type ConnectPlace = (typeof CONNECT_PLACES)[number];

export const CONNECT_REACTIONS = ['👍', '❤️', '🎉', '👏', '😂', '😮'] as const;
export type ConnectReaction = (typeof CONNECT_REACTIONS)[number];

/** Moods to pick from. A fixed list, so a mood can never become a public message. */
export const VIBE_MOODS = [
  { id: 'happy', emoji: '😊', label: 'Happy' },
  { id: 'excited', emoji: '🤩', label: 'Excited' },
  { id: 'calm', emoji: '😌', label: 'Calm' },
  { id: 'grateful', emoji: '🙏', label: 'Grateful' },
  { id: 'focused', emoji: '🎯', label: 'Focused' },
  { id: 'curious', emoji: '🧐', label: 'Curious' },
  { id: 'creative', emoji: '🎨', label: 'Creative' },
  { id: 'energetic', emoji: '⚡', label: 'Energetic' },
  { id: 'chilling', emoji: '😎', label: 'Chilling' },
  { id: 'busy', emoji: '🐝', label: 'Busy' },
  { id: 'sleepy', emoji: '😴', label: 'Sleepy' },
  { id: 'meh', emoji: '😐', label: 'So-so' },
] as const;
export type VibeMoodId = (typeof VIBE_MOODS)[number]['id'];
const MOOD_IDS = VIBE_MOODS.map((m) => m.id) as [VibeMoodId, ...VibeMoodId[]];

const Id = z.string().regex(/^[a-f0-9]{24}$/);
const GroupCode = z.string().regex(/^g[0-9]{1,4}$/);

export const ConnectAudienceSchema = z.object({
  adults: z.boolean().default(true),
  /** Teens see only what was marked for them. */
  teens: z.boolean().default(false),
  /** Empty: everyone. Otherwise only people in one of these groups (MADP's neutral codes). */
  groups: z.array(GroupCode).max(20).default([]),
});

const PostFields = z.object({
  place: z.enum(CONNECT_PLACES),
  communityId: Id.nullable().default(null),
  title: z.string().trim().max(120).default(''),
  body: z.string().trim().max(4000).default(''),
  mediaIds: z.array(Id).max(6).default([]),
  /** A vote: 2 to 6 answers. */
  options: z.array(z.string().trim().min(1).max(80)).max(6).default([]),
  audience: ConnectAudienceSchema.prefault({}),
  status: z.enum(['draft', 'published']).default('draft'),
  /** In the future: it appears by itself then. */
  publishAt: z.iso.datetime().nullable().default(null),
  pinned: z.boolean().default(false),
});
type Fields = z.output<typeof PostFields>;
export const connectPostProblem = (p: Fields): string | null =>
  (p.place === 'community') !== !!p.communityId
    ? 'Choose the community for a community post, and none for the others'
    : p.options.length === 1
      ? 'A vote needs at least two answers'
      : new Set(p.options.map((o) => o.toLowerCase())).size !== p.options.length
        ? 'Two answers are the same'
        : !p.title && !p.body && !p.mediaIds.length
          ? 'Write something or add a picture'
          : null;
export const ConnectPostSchema = PostFields;
export type ConnectPostInput = z.input<typeof PostFields>;
/** Only what is sent changes. The answers of a vote can't change once somebody voted. */
export const UpdateConnectPostSchema = z
  .object({
    title: z.string().trim().max(120),
    body: z.string().trim().max(4000),
    mediaIds: z.array(Id).max(6),
    options: z.array(z.string().trim().min(1).max(80)).max(6),
    audience: ConnectAudienceSchema,
    status: z.enum(['draft', 'published', 'removed']),
    publishAt: z.iso.datetime().nullable(),
    pinned: z.boolean(),
  })
  .partial()
  .strict();

export interface ConnectMedia {
  mediaId: string;
  /** Loads without a session: official content behind an address nobody can guess. */
  url: string;
  kind: 'image' | 'video';
}
export interface ConnectPost {
  postId: string;
  place: ConnectPlace;
  communityId: string | null;
  title: string;
  body: string;
  media: ConnectMedia[];
  pinned: boolean;
  publishedAt: string;
  edited: boolean;
  reactions: Partial<Record<ConnectReaction, number>>;
  myReaction: ConnectReaction | null;
  saved: boolean;
  /** Counts only after you voted, so they don't steer the answer. */
  options: { id: number; text: string; votes: number | null }[];
  myVote: number | null;
}
export interface ConnectPostPage {
  items: ConnectPost[];
  next: string | null;
}
export interface AdminConnectPost extends Omit<ConnectPost, 'myReaction' | 'saved' | 'myVote'> {
  status: 'draft' | 'scheduled' | 'published' | 'removed';
  publishAt: string | null;
  audience: z.output<typeof ConnectAudienceSchema>;
  saves: number;
  createdBy: string;
  updatedAt: string;
}

export const ConnectReactionSchema = z.object({ emoji: z.enum(CONNECT_REACTIONS) });
export const ConnectVoteSchema = z.object({ option: z.number().int().min(0).max(5) });
export const ConnectPostQuerySchema = z.object({
  cursor: z.string().max(80).optional(),
  saved: z.enum(['1']).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

export const ConnectCommunitySchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(500).default(''),
  emoji: z.string().trim().min(1).max(8).default('💬'),
  groups: z.array(GroupCode).max(20).default([]),
  open: z.boolean().default(true),
});
export interface ConnectCommunity {
  communityId: string;
  name: string;
  description: string;
  emoji: string;
  members: number;
  joined: boolean;
}
export interface AdminConnectCommunity extends Omit<ConnectCommunity, 'joined'> {
  groups: string[];
  open: boolean;
  createdAt: string;
}

export const SetVibeSchema = z.object({
  mood: z.enum(MOOD_IDS),
  /** `me`: kept to yourself. */
  seenBy: z.enum(['connections', 'me']).default('connections'),
});
export interface ConnectVibe {
  mine: { mood: VibeMoodId; seenBy: 'connections' | 'me'; cheers: number } | null;
  /** Your connections who shared a mood today, newest first. */
  people: { person: NetworkPerson; mood: VibeMoodId; myCheer: ConnectReaction | null }[];
}

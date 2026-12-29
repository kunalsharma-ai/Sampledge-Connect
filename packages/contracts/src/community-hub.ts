import { z } from 'zod';
import { SetGroupIconRequestSchema, type GroupIcon } from './groups.js';
import { ServerIdSchema } from './ids.js';
import type { ConversationKind, NotifyLevel } from './conversations.js';
import type { ConversationRole } from './permissions.js';
import { SAFETY_REPORT_REASONS, type SafetyReportReason } from './safety.js';
import {
  DEFAULT_RECOGNITION,
  HubRecognitionSchema,
  type HubCampaign,
  type HubIdeaView,
} from './community-engage.js';
import { HUB_RULES_MAX, HubRuleSchema, type HubMyLimit } from './community-moderation.js';
import type { HubSocialLink } from './company-social.js';
import type { WorldEvent } from './world-events.js';

/**
 * Community Hub, the organization's community hub (docs/community-hub.md). Three parts that
 * stay apart: a channel is the chat engine's conversation with a page around it (`HubChannel`);
 * the community feed has its own posts, comments and reactions (`HubPost`), each in one channel;
 * the company's social media accounts belong to Publishing (social-publishing.ts).
 *
 * Everything here lives in one workspace and never leaves it. The personal Feed (posts.ts) is a
 * different thing: those posts belong to a person's network profile.
 */

// ─── channels ───────────────────────────────────────────────────────────────

export const HUB_CHANNEL_TYPES = [
  'company',
  'department',
  'project',
  'community',
  'private',
] as const;
export type HubChannelType = (typeof HUB_CHANNEL_TYPES)[number];

export const HUB_CHANNEL_TYPE_INFO: Record<
  HubChannelType,
  { label: string; many: string; hint: string; examples: string }
> = {
  company: {
    label: 'Company-wide',
    many: 'Company channels',
    hint: 'Everyone follows it from the start. For news and updates.',
    examples: 'Company News, Leadership Updates',
  },
  department: {
    label: 'Department',
    many: 'Department channels',
    hint: 'One team’s place, open to everyone or by invitation.',
    examples: 'Research, HR, Finance, Marketing',
  },
  project: {
    label: 'Project',
    many: 'Project channels',
    hint: 'Updates, discussion and files of one project.',
    examples: 'Website launch, Client study',
  },
  community: {
    label: 'Community',
    many: 'Communities',
    hint: 'People find it in Discover and follow or join.',
    examples: 'Book club, Ideas, Sports',
  },
  private: {
    label: 'Private',
    many: 'Private channels',
    hint: 'Only invited people know it exists.',
    examples: 'Leadership team, Hiring',
  },
};

/** Whether people outside the channel can find and read it. */
export const HUB_VISIBILITIES = ['open', 'invite'] as const;
export type HubVisibility = (typeof HUB_VISIBILITIES)[number];

/** The kinds of access a type can have; the first one is suggested. */
export const HUB_TYPE_VISIBILITY: Record<HubChannelType, readonly HubVisibility[]> = {
  company: ['open'],
  department: ['open', 'invite'],
  project: ['invite', 'open'],
  community: ['open'],
  private: ['invite'],
};

/** A channel made before the hub, or in the chat, has no saved type yet. */
export const hubTypeOfKind = (kind: ConversationKind): HubChannelType =>
  kind === 'channel_private' ? 'private' : 'community';

/** The conversation kind keeps deciding who can read; the type can only match it. */
export const hubTypeFits = (type: HubChannelType, kind: ConversationKind): boolean =>
  HUB_TYPE_VISIBILITY[type].includes(kind === 'channel_private' ? 'invite' : 'open');

export const HUB_CHANNEL_CATEGORIES = [
  { id: 'news', label: 'News' },
  { id: 'people', label: 'People & culture' },
  { id: 'research', label: 'Research' },
  { id: 'business', label: 'Business development' },
  { id: 'operations', label: 'Operations' },
  { id: 'finance', label: 'Finance' },
  { id: 'technology', label: 'Technology' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'learning', label: 'Learning' },
  { id: 'social', label: 'Social & hobbies' },
  { id: 'other', label: 'Other' },
] as const;
export type HubChannelCategory = (typeof HUB_CHANNEL_CATEGORIES)[number]['id'];
const CATEGORY_IDS = HUB_CHANNEL_CATEGORIES.map((c) => c.id) as [
  HubChannelCategory,
  ...HubChannelCategory[],
];

/** Cover gradients, drawn the same on web and phone. White text on `from` and `via` passes 4.5:1. */
export const HUB_COVERS = [
  { id: 'indigo', label: 'Indigo', from: '#312E81', via: '#4F46E5', to: '#A78BFA' },
  { id: 'ocean', label: 'Ocean', from: '#0C4A6E', via: '#0369A1', to: '#38BDF8' },
  { id: 'forest', label: 'Forest', from: '#064E3B', via: '#047857', to: '#6EE7B7' },
  { id: 'sunset', label: 'Sunset', from: '#7C2D12', via: '#C2410C', to: '#FBBF24' },
  { id: 'berry', label: 'Berry', from: '#701A75', via: '#BE185D', to: '#F9A8D4' },
  { id: 'teal', label: 'Teal', from: '#134E4A', via: '#0F766E', to: '#A3E635' },
  { id: 'ruby', label: 'Ruby', from: '#7F1D1D', via: '#B91C1C', to: '#FB923C' },
  { id: 'slate', label: 'Slate', from: '#0F172A', via: '#334155', to: '#94A3B8' },
] as const;
export type HubCoverId = (typeof HUB_COVERS)[number]['id'];
const COVER_IDS = HUB_COVERS.map((c) => c.id) as [HubCoverId, ...HubCoverId[]];
export const hubCover = (id: string | null | undefined) =>
  HUB_COVERS.find((c) => c.id === id) ?? HUB_COVERS[0];

/** Who may post or comment. `everyone` = everyone who can read the channel. */
export const HUB_WHO = ['everyone', 'members', 'admins', 'off'] as const;
export type HubWho = (typeof HUB_WHO)[number];
export const HUB_POST_WHO = ['everyone', 'members', 'admins'] as const;
export const HUB_WHO_LABEL: Record<HubWho, string> = {
  everyone: 'Everyone who can see the channel',
  members: 'Members',
  admins: 'Channel admins only',
  off: 'Nobody',
};

export interface HubChannelRules {
  post: Exclude<HubWho, 'off'>;
  comment: HubWho;
}
export const hubDefaultRules = (type: HubChannelType): HubChannelRules => ({
  post: type === 'company' ? 'admins' : 'members',
  comment: type === 'company' || type === 'community' ? 'everyone' : 'members',
});

export function hubAllows(
  who: HubWho,
  me: { member: boolean; admin: boolean; manager: boolean; guest: boolean },
): boolean {
  if (who === 'off') return false;
  if (me.admin || me.manager) return true;
  if (who === 'admins') return false;
  // An outside guest only ever takes part in channels they were added to.
  return me.member || (who === 'everyone' && !me.guest);
}

/** What a person hears from one channel. */
export const HUB_LEVELS = ['all', 'important', 'mentions', 'muted'] as const;
export type HubLevel = (typeof HUB_LEVELS)[number];
export const HUB_LEVEL_INFO: Record<HubLevel, { label: string; hint: string }> = {
  all: { label: 'All posts', hint: 'Every new post, and answers to yours' },
  important: { label: 'Important only', hint: 'Notices, mentions and answers to you' },
  mentions: { label: 'Mentions only', hint: 'Only when someone names you' },
  muted: { label: 'Muted', hint: 'Nothing from this channel' },
};

export const HUB_NAME_MAX = 80;
/** A channel's description is the conversation's own topic, so the chat and the page never differ. */
export const HUB_ABOUT_MAX = 250;
export const HUB_TAGS_MAX = 10;

const Tag = z
  .string()
  .trim()
  .min(1)
  .max(30)
  .transform((s) => s.replace(/^#+/, '').toLowerCase())
  .refine((s) => s.length > 0, 'Write a tag');
const ChannelFields = {
  about: z.string().trim().max(HUB_ABOUT_MAX),
  category: z.enum(CATEGORY_IDS),
  tags: z
    .array(Tag)
    .max(HUB_TAGS_MAX)
    .transform((t) => [...new Set(t)]),
  cover: z.enum(COVER_IDS),
  /** An uploaded picture (POST /v1/hub/uploads); null goes back to the gradient. */
  coverImageId: ServerIdSchema.nullable(),
  /** The team (Users → Teams) this department channel is for. */
  departmentId: ServerIdSchema.nullable(),
  rules: z.object({ post: z.enum(HUB_POST_WHO), comment: z.enum(HUB_WHO) }),
};

export const CreateHubChannelSchema = z
  .object({
    /** Made on the device: sending it twice creates one channel. */
    clientId: z.string().min(8).max(64),
    type: z.enum(HUB_CHANNEL_TYPES),
    visibility: z.enum(HUB_VISIBILITIES),
    name: z
      .string()
      .trim()
      .min(1)
      .max(HUB_NAME_MAX)
      .regex(/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u, 'use letters, numbers, spaces, - _ .'),
    about: ChannelFields.about.default(''),
    category: ChannelFields.category.default('other'),
    tags: ChannelFields.tags.default([]),
    cover: ChannelFields.cover.default('indigo'),
    coverImageId: ChannelFields.coverImageId.default(null),
    departmentId: ChannelFields.departmentId.default(null),
    /** An emoji, or a picture as the chat's own icon takes it. */
    icon: SetGroupIconRequestSchema.optional(),
    rules: ChannelFields.rules.optional(),
    memberIds: z.array(ServerIdSchema).max(500).default([]),
    /** Department channels: add everyone in the team as a member. */
    includeTeam: z.boolean().default(false),
  })
  .refine((c) => HUB_TYPE_VISIBILITY[c.type].includes(c.visibility), {
    message: 'That kind of channel can’t have this access',
    path: ['visibility'],
  });
export type CreateHubChannelRequest = z.input<typeof CreateHubChannelSchema>;

export const UpdateHubChannelSchema = z
  .object({
    type: z.enum(HUB_CHANNEL_TYPES),
    ...ChannelFields,
    featured: z.boolean(),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
export type UpdateHubChannelRequest = z.input<typeof UpdateHubChannelSchema>;

export interface HubPerson {
  userId: string;
  name: string;
  title: string | null;
  avatarUrl: string | null;
}

/** What the caller may do in a channel. The API checks the same rules again. */
export interface HubChannelCan {
  post: boolean;
  comment: boolean;
  /** React and vote. */
  react: boolean;
  /** Edit the page, its rules and people; remove posts. */
  manage: boolean;
  /** Post announcements, send urgent ones and keep posts on top (HubSettings.powers). */
  announce: boolean;
  urgent: boolean;
  pin: boolean;
  /** Put it forward in Discover (people who manage the hub). */
  feature: boolean;
  join: boolean;
  leave: boolean;
}

/** A channel on a card or in the menu. */
export interface HubChannel {
  channelId: string;
  /** Unique in the workspace; opens the channel (/app?hubc=<id>). */
  name: string;
  type: HubChannelType;
  visibility: HubVisibility;
  about: string;
  category: HubChannelCategory;
  tags: string[];
  icon: GroupIcon | null;
  cover: HubCoverId;
  coverUrl: string | null;
  departmentId: string | null;
  departmentName: string | null;
  featured: boolean;
  archived: boolean;
  members: number;
  /** People who follow it, members included, each counted once. */
  followers: number;
  posts: number;
  lastPostAt: string | null;
  createdAt: string;
  me: {
    role: ConversationRole | null;
    following: boolean;
    level: HubLevel;
    /** Posts since you last opened it. */
    unseen: number;
    /** A moderator limited what you can do here. */
    limited: HubMyLimit | null;
  };
  can: HubChannelCan;
}

/** Enough of a channel to name it on a post. */
export type HubChannelBrief = Pick<
  HubChannel,
  'channelId' | 'name' | 'type' | 'visibility' | 'icon' | 'cover'
>;

export interface HubChannelPage extends HubChannel {
  owner: HubPerson | null;
  admins: HubPerson[];
  rules: HubChannelRules;
  /** The chat's own setting, for people in it. */
  chatNotify: NotifyLevel | null;
}

export const HUB_CHANNEL_SORTS = ['recommended', 'active', 'followed', 'name'] as const;
export type HubChannelSort = (typeof HUB_CHANNEL_SORTS)[number];

/** The channels a search in Discover finds: name, description, tags, category or team. */
export function findHubChannels(
  channels: readonly HubChannel[],
  f: { q?: string; category?: string | null; type?: HubChannelType | null; sort?: HubChannelSort },
): HubChannel[] {
  const words = (f.q ?? '').toLowerCase().replace(/#/g, '').split(/\s+/).filter(Boolean);
  const category = (id: string) =>
    HUB_CHANNEL_CATEGORIES.find((c) => c.id === id)?.label.toLowerCase() ?? '';
  const list = channels.filter((c) => {
    if (f.category && c.category !== f.category) return false;
    if (f.type && c.type !== f.type) return false;
    if (!words.length) return true;
    const text =
      `${c.name} ${c.about} ${c.tags.join(' ')} ${category(c.category)} ${c.departmentName ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const byName = (a: HubChannel, b: HubChannel) => a.name.localeCompare(b.name);
  const last = (c: HubChannel) => c.lastPostAt ?? '';
  const order: Record<HubChannelSort, (a: HubChannel, b: HubChannel) => number> = {
    name: byName,
    active: (a, b) => last(b).localeCompare(last(a)) || byName(a, b),
    followed: (a, b) => b.followers - a.followers || byName(a, b),
    recommended: (a, b) =>
      Number(b.featured) - Number(a.featured) ||
      Number(a.me.following) - Number(b.me.following) ||
      b.followers - a.followers ||
      byName(a, b),
  };
  return list.sort(order[f.sort ?? 'recommended']);
}

export const HubFollowSchema = z
  .object({ follow: z.boolean().optional(), level: z.enum(HUB_LEVELS).optional() })
  .refine((b) => b.follow !== undefined || b.level !== undefined, 'Nothing to change');
export type HubFollowRequest = z.input<typeof HubFollowSchema>;

/** Join or leave the chat behind the channel. */
export const HubMemberSchema = z.object({ member: z.boolean() });

/** GET /v1/hub/channels/:id/people?list=members|followers */
export const HubPeopleQuerySchema = z.object({
  list: z.enum(['members', 'followers']).default('members'),
  q: z.string().trim().max(80).default(''),
  cursor: z.string().max(20).optional(),
});
export interface HubChannelPerson extends HubPerson {
  /** Null for someone who only follows. */
  role: ConversationRole | null;
}

export const HubRecommendSchema = z.object({
  userIds: z.array(ServerIdSchema).min(1).max(50),
  note: z.string().trim().max(200).default(''),
});

// ─── posts ──────────────────────────────────────────────────────────────────

export const HUB_POST_KINDS = [
  'update',
  'question',
  'poll',
  'project',
  'achievement',
  'appreciation',
  'event',
  'notice',
  'idea',
  'launch',
  'milestone',
  'celebration',
] as const;
export type HubPostKind = (typeof HUB_POST_KINDS)[number];
export const HUB_POST_KIND_INFO: Record<HubPostKind, { label: string; placeholder: string }> = {
  update: { label: 'Update', placeholder: 'What would you like to share?' },
  question: { label: 'Question', placeholder: 'What would you like to know?' },
  poll: { label: 'Poll', placeholder: 'Ask something people can vote on' },
  project: { label: 'Project update', placeholder: 'What moved forward?' },
  achievement: { label: 'Achievement', placeholder: 'What did you or the team achieve?' },
  appreciation: { label: 'Appreciation', placeholder: 'What are you thankful for?' },
  event: { label: 'Event', placeholder: 'What should people know about it?' },
  notice: { label: 'Announcement', placeholder: 'What does everyone need to know?' },
  idea: { label: 'Idea', placeholder: 'How would it work, and what gets better?' },
  launch: { label: 'Launch', placeholder: 'What is new, and who is it for?' },
  milestone: { label: 'Milestone', placeholder: 'What did you reach, and how far have you come?' },
  celebration: { label: 'Celebration', placeholder: 'What are we celebrating?' },
};
/** Posts that are good news: their card gets the festive look. */
export const HUB_CHEER_KINDS: readonly HubPostKind[] = [
  'achievement',
  'appreciation',
  'launch',
  'milestone',
  'celebration',
];
/** Announcements are for people who look after the channel. */
export const HUB_ADMIN_KINDS: readonly HubPostKind[] = ['notice'];
/** What the usual composer offers; ideas are written inside their campaign. */
export const HUB_WRITE_KINDS = HUB_POST_KINDS.filter((k) => k !== 'idea');

export const HUB_REACTIONS = [
  { id: 'like', label: 'Like', emoji: '👍' },
  { id: 'celebrate', label: 'Celebrate', emoji: '🎉' },
  { id: 'support', label: 'Support', emoji: '🤝' },
  { id: 'appreciate', label: 'Appreciate', emoji: '👏' },
  { id: 'interesting', label: 'Interesting', emoji: '💡' },
  { id: 'important', label: 'Important', emoji: '❗' },
  { id: 'love', label: 'Love', emoji: '❤️' },
  { id: 'laugh', label: 'Funny', emoji: '😂' },
  { id: 'wow', label: 'Wow', emoji: '😮' },
] as const;
export type HubReaction = (typeof HUB_REACTIONS)[number]['id'];
const REACTION_IDS = HUB_REACTIONS.map((r) => r.id) as [HubReaction, ...HubReaction[]];
export const hubReaction = (id: string | null | undefined) =>
  HUB_REACTIONS.find((r) => r.id === id) ?? null;

export const HUB_TITLE_MAX = 140;
export const HUB_TEXT_MAX = 6000;
export const HUB_COMMENT_MAX = 2000;
export const HUB_FILES_MAX = 10;
export const HUB_COMMENT_FILES_MAX = 4;
export const HUB_POLL_OPTIONS = { min: 2, max: 8 } as const;

// ─── announcements ──────────────────────────────────────────────────────────

/** `tone`: how loud it looks. Only an emergency gets the full red treatment. */
export const HUB_ANNOUNCEMENTS = [
  { id: 'general', label: 'General', emoji: '📣', tone: 'calm' },
  { id: 'management', label: 'Management', emoji: '🏛️', tone: 'calm' },
  { id: 'hr', label: 'HR', emoji: '🧑‍💼', tone: 'calm' },
  { id: 'holiday', label: 'Holiday', emoji: '🏖️', tone: 'calm' },
  { id: 'policy', label: 'Policy update', emoji: '📜', tone: 'calm' },
  { id: 'recognition', label: 'Recognition', emoji: '🏆', tone: 'calm' },
  { id: 'important', label: 'Important', emoji: '❗', tone: 'strong' },
  { id: 'emergency', label: 'Emergency', emoji: '🚨', tone: 'urgent' },
  { id: 'event', label: 'Event', emoji: '🎟️', tone: 'calm' },
  { id: 'business', label: 'Business update', emoji: '📈', tone: 'calm' },
  { id: 'news', label: 'Internal news', emoji: '📰', tone: 'calm' },
  { id: 'training', label: 'Training', emoji: '🎓', tone: 'calm' },
  { id: 'service', label: 'Product or service', emoji: '🚀', tone: 'calm' },
] as const;
export type HubAnnouncementCategory = (typeof HUB_ANNOUNCEMENTS)[number]['id'];
const ANNOUNCEMENT_IDS = HUB_ANNOUNCEMENTS.map((a) => a.id) as [
  HubAnnouncementCategory,
  ...HubAnnouncementCategory[],
];
export const hubAnnouncement = (id: string) =>
  HUB_ANNOUNCEMENTS.find((a) => a.id === id) ?? HUB_ANNOUNCEMENTS[0];
/** Urgent announcements reach everyone they are for at once, and stay on screen until read. */
export const isUrgentAnnouncement = (category: string | null | undefined): boolean =>
  !!category && hubAnnouncement(category).tone === 'urgent';
/** One without an end leaves the banner by itself after this long. */
export const HUB_URGENT_DAYS = 7;

const IsoTime = z.string().datetime({ offset: true });
export const HUB_TARGETS_MAX = 200;
/** Only these teams and people of the channel see it; null = everyone in the channel. */
const Target = z
  .object({
    groupIds: z.array(ServerIdSchema).max(50).default([]),
    userIds: z.array(ServerIdSchema).max(HUB_TARGETS_MAX).default([]),
  })
  .refine((t) => t.groupIds.length + t.userIds.length > 0, 'Choose who it is for');
const Announcement = z.object({
  category: z.enum(ANNOUNCEMENT_IDS).default('general'),
  /** After this it leaves the feeds and stays under Past. */
  expiresAt: IsoTime.nullable().default(null),
  /** People have to confirm that they read it. */
  mustAck: z.boolean().default(false),
  target: Target.nullable().default(null),
});
export type HubAnnouncementInput = z.input<typeof Announcement>;

export interface HubAnnouncementView {
  category: HubAnnouncementCategory;
  expiresAt: string | null;
  expired: boolean;
  mustAck: boolean;
  /** `waiting`: it asks the reader to confirm and they haven't yet. */
  ack: 'none' | 'waiting' | 'done';
  /** Who it is for, by name; null = everyone in the channel. Ids only for who can change it. */
  target: { names: string[]; people: number; groupIds?: string[]; userIds?: string[] } | null;
}

export const HUB_READER_LISTS = ['unread', 'read', 'waiting', 'confirmed'] as const;
export type HubReaderList = (typeof HUB_READER_LISTS)[number];
/** GET /v1/hub/posts/:id/readers: for its author and the people who run the channel. */
export const HubReadersQuerySchema = z.object({
  list: z.enum(HUB_READER_LISTS).default('unread'),
  q: z.string().trim().max(80).default(''),
  cursor: z.string().max(20).optional(),
});
export interface HubReaders extends HubListPage<HubPerson & { at: string | null }> {
  /** `asked`: everyone it is for, without its author. */
  counts: { asked: number; read: number; confirmed: number };
  mustAck: boolean;
  /** When a reminder can be sent again; null = now. */
  remindAgainAt: string | null;
}
/** One reminder an hour for one announcement. */
export const HUB_REMIND_EVERY_MS = 3_600_000;

// ─── later ──────────────────────────────────────────────────────────────────

export const HUB_SCHEDULED_MAX = 100;
export const HUB_SCHEDULE_DAYS = 365;
/** Why a post can't go out at that moment, or null. */
export function hubScheduleProblem(at: Date, now = new Date()): string | null {
  const wait = at.getTime() - now.getTime();
  if (Number.isNaN(wait)) return 'Choose a day and a time.';
  if (wait < 60_000) return 'Choose a time that is still to come.';
  if (wait > HUB_SCHEDULE_DAYS * 86_400_000) return 'Choose a day within the next year.';
  return null;
}

const ClientId = z.string().min(8).max(64);
const Mentions = z.array(ServerIdSchema).max(50).default([]);
const Media = z
  .array(z.object({ attachmentId: ServerIdSchema, alt: z.string().trim().max(300).default('') }))
  .max(HUB_FILES_MAX)
  .default([]);
const Poll = z.object({
  options: z
    .array(z.string().trim().min(1).max(120))
    .min(HUB_POLL_OPTIONS.min)
    .max(HUB_POLL_OPTIONS.max)
    .refine((o) => new Set(o.map((x) => x.toLowerCase())).size === o.length, {
      message: 'Two choices are the same',
    }),
  multiple: z.boolean().default(false),
  /** Open for this long after it is published; null = until somebody closes it. */
  days: z.number().int().min(1).max(60).nullable().default(7),
});

const PostFields = {
  kind: z.enum(HUB_POST_KINDS),
  title: z.string().trim().max(HUB_TITLE_MAX),
  text: z.string().trim().max(HUB_TEXT_MAX),
  media: Media,
  poll: Poll.nullable(),
  /** Appreciation: the people it is for. */
  peopleIds: z.array(ServerIdSchema).max(20),
  /** Announcements only. */
  announcement: Announcement.nullable(),
  /** Events: a shared event of the calendar (docs/global-calendar.md) that its readers can answer. */
  eventId: ServerIdSchema.nullable(),
  mentionIds: Mentions,
  /** Channels named in the words. */
  channelIds: z.array(ServerIdSchema).max(20),
  comments: z.boolean(),
};

export const CreateHubPostSchema = z.object({
  clientId: ClientId,
  channelId: ServerIdSchema,
  kind: PostFields.kind.default('update'),
  title: PostFields.title.default(''),
  text: PostFields.text.default(''),
  media: Media,
  poll: PostFields.poll.default(null),
  peopleIds: PostFields.peopleIds.default([]),
  mentionIds: Mentions,
  channelIds: PostFields.channelIds.default([]),
  comments: PostFields.comments.default(true),
  /** Share this post into the channel, with your own words in `text`. */
  repostOf: ServerIdSchema.nullable().default(null),
  announcement: PostFields.announcement.default(null),
  eventId: PostFields.eventId.default(null),
  /** Ideas: the campaign (community-engage.ts) it is for; its channel is the campaign's. */
  campaignId: ServerIdSchema.nullable().default(null),
  draft: z.boolean().default(false),
  /** Goes out by itself at this moment. */
  publishAt: IsoTime.nullable().default(null),
});
export type CreateHubPostRequest = z.input<typeof CreateHubPostSchema>;

/** The whole post again (drafts), or its words and settings (published). */
export const UpdateHubPostSchema = z
  .object({
    channelId: ServerIdSchema,
    ...PostFields,
    media: z
      .array(
        z.object({ attachmentId: ServerIdSchema, alt: z.string().trim().max(300).default('') }),
      )
      .max(HUB_FILES_MAX),
    mentionIds: z.array(ServerIdSchema).max(50),
    /** Drafts and scheduled posts: when it goes out; null = keep it as a draft. */
    publishAt: IsoTime.nullable(),
    /** Drafts and scheduled posts: publish it now. */
    publish: z.literal(true),
    /** Channel admins: keep it at the top of the channel. */
    pinned: z.boolean(),
    /** Announcements that are out: when they end; null = never. */
    expiresAt: IsoTime.nullable(),
    /** Polls: close it now. */
    closePoll: z.literal(true),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
export type UpdateHubPostRequest = z.input<typeof UpdateHubPostSchema>;

/** Why a post can't go out yet, in plain words; null when it can. Same in the apps and the API. */
export function hubPostProblem(p: {
  kind: HubPostKind;
  title: string;
  text: string;
  files: number;
  poll: { options: readonly string[] } | null;
  people: number;
  repost: boolean;
  event?: boolean;
}): string | null {
  if (p.kind === 'idea') return p.title ? null : 'Give your idea a name first.';
  if (p.kind === 'event') return p.event ? null : 'Choose the event first.';
  if (p.kind === 'notice' && !p.title && !p.text) return 'Write the announcement first.';
  if (p.kind === 'poll') {
    if (!p.title && !p.text) return 'Write the question first.';
    if (!p.poll || p.poll.options.filter((o) => o.trim()).length < HUB_POLL_OPTIONS.min)
      return 'A poll needs at least two choices.';
    return null;
  }
  if (p.kind === 'appreciation' && !p.people) return 'Choose who you want to thank.';
  if (!p.title && !p.text && !p.files && !p.repost) return 'Write something or add a file.';
  return null;
}

export interface HubFile {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  alt: string;
  /** Signed and short-lived; reading the post again gives a new one. Null = the file is gone. */
  url: string | null;
}

export interface HubPoll {
  options: { text: string; votes: number | null }[];
  multiple: boolean;
  closesAt: string | null;
  closed: boolean;
  /** People who voted. Numbers per choice show after you voted or it closed. */
  voters: number;
  mine: number[];
}

export interface HubPost {
  postId: string;
  clientId: string;
  channel: HubChannelBrief;
  author: HubPerson;
  kind: HubPostKind;
  /** `scheduled` goes out at `publishAt`; only its author sees drafts and scheduled posts. */
  status: 'draft' | 'scheduled' | 'published' | 'removed';
  publishAt: string | null;
  /** Why a scheduled post didn't go out; it is a draft again. */
  failed: string | null;
  announcement: HubAnnouncementView | null;
  event: WorldEvent | null;
  /** The event was deleted, or this reader isn't in its audience. */
  eventGone: boolean;
  title: string;
  text: string;
  media: HubFile[];
  poll: HubPoll | null;
  people: HubPerson[];
  mentions: HubPerson[];
  /** Channels it names that the reader can open. */
  channels: Pick<HubChannel, 'channelId' | 'name'>[];
  hashtags: string[];
  /** The shared post; `repostGone` when the reader can't see it or it was deleted. */
  repost: HubPost | null;
  repostGone: boolean;
  /** An idea for a campaign, with its votes and what came of it. */
  idea: HubIdeaView | null;
  /** Published on the company's social media too: where. */
  social: HubSocialLink[] | null;
  pinned: boolean;
  createdAt: string;
  publishedAt: string | null;
  editedAt: string | null;
  counts: {
    reactions: number;
    byReaction: Partial<Record<HubReaction, number>>;
    comments: number;
    reposts: number;
    /** Different people who saw it, without the author. */
    views: number;
  };
  me: { reaction: HubReaction | null; saved: boolean; mine: boolean; reported: boolean };
  can: {
    comment: boolean;
    react: boolean;
    edit: boolean;
    delete: boolean;
    pin: boolean;
    repost: boolean;
    /** Put its files in the channel's library. */
    keep: boolean;
    /** See who read it, and remind the others. */
    readers: boolean;
    /** Hide, remove or bring back, and turn its comments on or off. */
    moderate: boolean;
  };
  commentsOn: boolean;
  /** Taken away by a moderator (`hidden`: until they decide). Only its author and moderators see it. */
  removed: { byName: string; reason: string; at: string; hidden: boolean } | null;
}

export interface HubComment {
  commentId: string;
  clientId: string;
  postId: string;
  parentId: string | null;
  author: HubPerson;
  text: string;
  mentions: HubPerson[];
  media: HubFile[];
  /** Reactions of any kind. */
  likes: number;
  byReaction: Partial<Record<HubReaction, number>>;
  replies: number;
  createdAt: string;
  editedAt: string | null;
  /** Taken away while it has replies: the place stays, the words don't. */
  gone: boolean;
  /** Hidden until a moderator decides: only its author and moderators still see the words. */
  hidden: boolean;
  me: { liked: boolean; reaction: HubReaction | null; mine: boolean };
  can: { edit: boolean; delete: boolean; moderate: boolean };
}

export const CreateHubCommentSchema = z
  .object({
    clientId: ClientId,
    text: z.string().trim().max(HUB_COMMENT_MAX),
    parentId: ServerIdSchema.nullable().default(null),
    mentionIds: Mentions,
    /** Pictures and files (POST /v1/hub/uploads). */
    media: z
      .array(
        z.object({ attachmentId: ServerIdSchema, alt: z.string().trim().max(300).default('') }),
      )
      .max(HUB_COMMENT_FILES_MAX)
      .default([]),
  })
  .refine((c) => c.text.length > 0 || c.media.length > 0, {
    message: 'Write something or add a file.',
    path: ['text'],
  });
export type CreateHubCommentRequest = z.input<typeof CreateHubCommentSchema>;
export const UpdateHubCommentSchema = z.object({
  /** May only be empty on a comment that has files. */
  text: z.string().trim().max(HUB_COMMENT_MAX),
  mentionIds: Mentions,
});

/** Always the state the person wants, so a retry changes nothing. */
export const HubPostMeSchema = z
  .object({
    reaction: z.enum(REACTION_IDS).nullable().optional(),
    saved: z.boolean().optional(),
    /** Announcements that ask for it: read and understood. Can't be taken back. */
    ack: z.literal(true).optional(),
    vote: z.array(z.number().int().min(0).max(HUB_POLL_OPTIONS.max)).max(8).optional(),
  })
  .refine((b) => Object.values(b).some((v) => v !== undefined), 'Nothing to change');
export type HubPostMe = z.input<typeof HubPostMeSchema>;
/** Posts that were on screen; counted once per person. */
export const HubSeenSchema = z.object({ postIds: z.array(ServerIdSchema).min(1).max(50) });
/** `liked` is what apps from before the other reactions send. */
export const HubCommentMeSchema = z
  .object({ liked: z.boolean().optional(), reaction: z.enum(REACTION_IDS).nullable().optional() })
  .refine((b) => b.liked !== undefined || b.reaction !== undefined, 'Nothing to change');
export type HubCommentMe = z.input<typeof HubCommentMeSchema>;

export const HUB_FEEDS = [
  { id: 'foryou', label: 'For you' },
  { id: 'following', label: 'Following' },
  { id: 'latest', label: 'Latest' },
  { id: 'popular', label: 'Popular' },
  { id: 'discussed', label: 'Most discussed' },
  { id: 'important', label: 'Important' },
] as const;
export type HubFeedView = (typeof HUB_FEEDS)[number]['id'];
export const HUB_LISTS = [
  'saved',
  'scheduled',
  'drafts',
  'mine',
  'announcements',
  /** A campaign's ideas, most votes first. */
  'ideas',
] as const;
export type HubListView = (typeof HUB_LISTS)[number];
const VIEW_IDS = [...HUB_FEEDS.map((f) => f.id), ...HUB_LISTS] as unknown as [
  HubFeedView | HubListView,
  ...(HubFeedView | HubListView)[],
];

export const HubFeedQuerySchema = z.object({
  view: z.enum(VIEW_IDS).default('foryou'),
  channelId: ServerIdSchema.optional(),
  tag: z.string().trim().max(50).optional(),
  kind: z.enum(HUB_POST_KINDS).optional(),
  /** Only what belongs to this campaign: posts with its hashtag, and its ideas. */
  campaignId: ServerIdSchema.optional(),
  /** The announcement centre: one category; what waits for my confirmation, or what is over. */
  category: z.enum(ANNOUNCEMENT_IDS).optional(),
  state: z.enum(['current', 'waiting', 'past']).default('current'),
  cursor: z.string().max(120).optional(),
});
export type HubFeedQuery = z.input<typeof HubFeedQuerySchema>;

export interface HubListPage<T> {
  items: T[];
  next: string | null;
}

/** Engagement against age: a day is worth about ten times the engagement. */
export const hubHotness = (
  c: { reactions: number; comments: number; reposts: number },
  at: Date,
): number =>
  Math.log10(1 + c.reactions + 2 * c.comments + 3 * c.reposts) + at.getTime() / 86_400_000;

/** `@name` at the end of what was typed so far; shows the people list. */
export function hubMentionQuery(text: string, caret: number) {
  const m = /(^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(text.slice(0, caret));
  return m ? { start: caret - m[2]!.length - 1, query: m[2]! } : null;
}

export type HubTextPart =
  | { t: 'text' | 'tag' | 'link'; text: string }
  | { t: 'person'; text: string; userId: string }
  | { t: 'channel'; text: string; channelId: string };

/** A post's words cut into plain text, #hashtags, links and the people and channels it names. */
export function hubTextParts(
  text: string,
  people: readonly Pick<HubPerson, 'userId' | 'name'>[] = [],
  channels: readonly Pick<HubChannel, 'channelId' | 'name'>[] = [],
): HubTextPart[] {
  // Longest first, so "@Asha Mehta" isn't taken for "@Asha".
  const names = [...people, ...channels].sort((a, b) => b.name.length - a.name.length);
  const out: HubTextPart[] = [];
  const add = (s: string) => {
    const last = out.at(-1);
    if (!s) return;
    if (last?.t === 'text') last.text += s;
    else out.push({ t: 'text', text: s });
  };
  const at = /https?:\/\/[^\s<]+|(?<![\p{L}\p{N}_&/])[#@]/giu;
  let i = 0;
  for (let m = at.exec(text); m; m = at.exec(text)) {
    let part: HubTextPart | null = null;
    if (m[0] === '@') {
      const who = names.find((p) => text.startsWith(`@${p.name}`, m!.index));
      if (who)
        part =
          'userId' in who
            ? { t: 'person', text: `@${who.name}`, userId: who.userId }
            : { t: 'channel', text: `@${who.name}`, channelId: who.channelId };
    } else if (m[0] === '#') {
      const tag = /^#[\p{L}\p{N}_]{1,50}/u.exec(text.slice(m.index))?.[0];
      if (tag && !/^#\d+$/.test(tag)) part = { t: 'tag', text: tag };
    } else part = { t: 'link', text: m[0].replace(/[.,;:!?)\]]+$/, '') };
    if (!part) continue;
    add(text.slice(i, m.index));
    out.push(part);
    i = m.index + part.text.length;
    at.lastIndex = i;
  }
  add(text.slice(i));
  return out;
}

// ─── reports ────────────────────────────────────────────────────────────────

export const HubReportSchema = z.object({
  postId: ServerIdSchema,
  commentId: ServerIdSchema.nullable().default(null),
  reason: z.enum(SAFETY_REPORT_REASONS),
  /** The community rule it breaks. */
  ruleId: z.string().max(64).nullable().default(null),
  details: z.string().trim().max(1000).default(''),
});
export type HubReportRequest = z.input<typeof HubReportSchema>;

/** One reported post or comment, with everything people said about it. */
export interface HubReportItem {
  targetId: string;
  post: HubPost;
  comment: HubComment | null;
  reports: {
    reason: SafetyReportReason;
    /** The community rule it is about, by name. */
    rule: string | null;
    details: string;
    /** Null = a community rule found it. */
    byName: string | null;
    at: string;
  }[];
  /** Already out of sight while it waits. */
  hidden: boolean;
}
export const HubDecisionSchema = z.object({
  /** `hide` leaves it in the queue, out of sight. */
  decision: z.enum(['keep', 'hide', 'remove']),
  reason: z.string().trim().max(300).default(''),
});
export type HubDecisionRequest = z.input<typeof HubDecisionSchema>;

// ─── the hub itself ─────────────────────────────────────────────────────────

/** The entries of the hub's own menu, in their built-in order. */
export const COMMUNITY_SECTIONS = [
  { id: 'home', label: 'Home Feed', group: 'community', required: true },
  { id: 'channels', label: 'My Channels', group: 'community', required: true },
  { id: 'discover', label: 'Discover', group: 'community', required: false },
  { id: 'announcements', label: 'Announcements', group: 'community', required: false },
  { id: 'events', label: 'Events & Activities', group: 'community', required: false },
  { id: 'campaigns', label: 'Campaigns', group: 'community', required: false },
  { id: 'leaderboard', label: 'Leaderboard', group: 'community', required: false },
  { id: 'library', label: 'Library', group: 'community', required: false },
  { id: 'company', label: 'Company', group: 'channels', required: false },
  { id: 'department', label: 'Departments', group: 'channels', required: false },
  { id: 'project', label: 'Projects', group: 'channels', required: false },
  { id: 'brand', label: 'Company page', group: 'community', required: false },
  { id: 'social', label: 'Social media', group: 'community', required: false },
  { id: 'saved', label: 'Saved posts', group: 'mine', required: false },
  { id: 'mine', label: 'My posts', group: 'mine', required: false },
  { id: 'scheduled', label: 'Scheduled posts', group: 'mine', required: false },
  { id: 'drafts', label: 'Drafts', group: 'mine', required: false },
  { id: 'insights', label: 'Channel analytics', group: 'manage', required: false },
  { id: 'moderation', label: 'Moderation', group: 'manage', required: true },
  { id: 'settings', label: 'Hub settings', group: 'manage', required: true },
] as const satisfies readonly {
  id: string;
  label: string;
  group: 'community' | 'channels' | 'mine' | 'manage';
  required: boolean;
}[];
export type CommunitySectionId = (typeof COMMUNITY_SECTIONS)[number]['id'];
const SECTION_IDS = COMMUNITY_SECTIONS.map((s) => s.id) as [
  CommunitySectionId,
  ...CommunitySectionId[],
];
export type HubSectionGroup = (typeof COMMUNITY_SECTIONS)[number]['group'];

/**
 * Who may do what, on top of running a channel. `admins`: the people who run it; `managers`: only
 * people who manage the whole hub.
 */
export const HUB_POWERS = [
  { id: 'announce', label: 'Post announcements', hint: 'Notices, news and policies' },
  { id: 'urgent', label: 'Send urgent notices', hint: 'They reach everyone at once' },
  { id: 'pin', label: 'Keep posts on top', hint: 'Pin and unpin in a channel' },
  {
    id: 'links',
    label: 'Edit social media links',
    hint: 'The company’s accounts on the Company page',
  },
] as const;
export type HubPower = (typeof HUB_POWERS)[number]['id'];
export const HUB_POWER_WHO = ['admins', 'managers'] as const;
export type HubPowerWho = (typeof HUB_POWER_WHO)[number];
const Power = z.enum(HUB_POWER_WHO);
const PowersSchema = z.object({
  announce: Power.default('admins'),
  urgent: Power.default('admins'),
  pin: Power.default('admins'),
  /** `admins`: also the people who run a company channel. */
  links: Power.default('managers'),
});
export type HubPowers = z.output<typeof PowersSchema>;
export const DEFAULT_HUB_POWERS: HubPowers = PowersSchema.parse({});

export const HubSettingsSchema = z.object({
  /** Names, order and access of the menu entries; entries left out keep their built-in place. */
  sections: z
    .array(
      z.object({
        id: z.enum(SECTION_IDS),
        label: z.string().trim().max(30).nullable().default(null),
        hidden: z.boolean().default(false),
        /** `admins`: only people who manage the hub or a channel. */
        who: z.enum(['everyone', 'admins']).default('everyone'),
      }),
    )
    .max(COMMUNITY_SECTIONS.length)
    .default([]),
  /** Who may start open and private channels here, on top of the role rules. */
  createChannels: z.enum(['everyone', 'admins']).default('everyone'),
  powers: PowersSchema.default(DEFAULT_HUB_POWERS),
  /** Shown when writing a post and in channel pages. */
  guidelines: z.string().trim().max(4000).default(''),
  /** Prohibited content, by name, and what happens to it. */
  rules: z
    .array(HubRuleSchema)
    .max(HUB_RULES_MAX)
    .default([])
    .refine((l) => new Set(l.map((r) => r.id)).size === l.length, 'Two rules are the same'),
  /** Hide something by itself once this many people reported it; 0 = never. */
  autoHide: z.number().int().min(0).max(50).default(0),
  /** Points and badges of the leaderboard. */
  recognition: HubRecognitionSchema.default(DEFAULT_RECOGNITION),
});
export type HubSettings = z.output<typeof HubSettingsSchema>;
export const DEFAULT_HUB_SETTINGS: HubSettings = HubSettingsSchema.parse({});

export interface HubMenuEntry {
  id: CommunitySectionId;
  label: string;
  group: HubSectionGroup;
}
/** The menu one person sees. `manage` entries only for people who can use them. */
export function hubMenu(
  s: Pick<HubSettings, 'sections'>,
  me: {
    manager: boolean;
    moderator: boolean;
    publisher?: boolean;
    insights?: boolean;
    /** Not in the plan, or not for this person. */
    off?: readonly CommunitySectionId[];
  },
): HubMenuEntry[] {
  const set = new Map(s.sections.map((x, i) => [x.id, { ...x, order: i }]));
  return COMMUNITY_SECTIONS.map((d, i) => ({ d, c: set.get(d.id), i }))
    .filter(({ d, c }) => {
      if (me.off?.includes(d.id)) return false;
      if (d.id === 'settings') return me.manager;
      if (d.id === 'moderation') return me.moderator;
      if (d.id === 'insights') return me.moderator && !!me.insights && !c?.hidden;
      // Only people who may publish for the company have something to do there.
      if (d.id === 'social' && !me.publisher) return false;
      if (d.required) return true;
      return !c?.hidden && (c?.who !== 'admins' || me.moderator);
    })
    .sort((a, b) => (a.c?.order ?? 100 + a.i) - (b.c?.order ?? 100 + b.i))
    .map(({ d, c }) => ({ id: d.id, label: c?.label || d.label, group: d.group }));
}

/** GET /v1/hub: what the hub's frame needs. */
export interface HubHome {
  me: HubPerson;
  company: { name: string };
  channels: HubChannel[];
  menu: HubMenuEntry[];
  settings: HubSettings;
  /** Manages the hub: company channels, settings, every open channel. */
  manager: boolean;
  /** Looks after at least one channel. */
  moderator: boolean;
  create: { types: HubChannelType[] };
  departments: { departmentId: string; name: string }[];
  /** Announcements that wait for my confirmation. */
  waiting: number;
  /** Reported posts waiting (moderators). */
  reported: number;
  /** Company posts for social media that wait for approval (managers). */
  toApprove: number;
}

/** GET /v1/hub/urgent: urgent announcements for me that I haven't read (or confirmed) yet. */
export interface HubUrgent {
  items: HubPost[];
}

/** GET /v1/hub/side: what is going on, beside or under the feed. */
export interface CommunitySide {
  trendingChannels: HubChannel[];
  recommended: HubChannel[];
  /** The next events shared inside the company. */
  events: WorldEvent[];
  hashtags: { tag: string; posts: number }[];
  /** Running now, the ones that end first on top. */
  campaigns: HubCampaign[];
}

/** Live: something in a channel you can read changed. Ids only, never words. */
export interface HubChangedEvent {
  area:
    | 'post'
    /** The caller read an urgent announcement on another device. */
    | 'urgent'
    | 'comments'
    | 'channel'
    | 'settings'
    | 'reports'
    | 'brand'
    | 'limits'
    | 'campaigns'
    | 'library'
    | 'badges';
  channelId?: string;
  postId?: string;
  /** A post was added or taken away, so lists change too. */
  list?: boolean;
}

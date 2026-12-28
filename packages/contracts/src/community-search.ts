import { z } from 'zod';
import {
  HUB_CHANNEL_CATEGORIES,
  type HubChannel,
  type HubChannelBrief,
  type HubChannelCategory,
  type HubComment,
  type HubPerson,
  type HubPost,
} from './community-hub.js';
import type { HubLibraryItem } from './community-engage.js';
import { ServerIdSchema } from './ids.js';
import type { SocialPlatformId } from './social-publishing.js';
import type { WorldEvent } from './world-events.js';

/**
 * Search inside Teams & Channels (docs/community-hub.md → Search). It only ever looks in
 * channels the caller can open, so nothing here tells them that something else exists.
 */
export const HUB_SEARCH_TYPES = [
  { id: 'channels', label: 'Channels' },
  { id: 'posts', label: 'Posts' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'comments', label: 'Comments' },
  { id: 'people', label: 'People' },
  { id: 'events', label: 'Events' },
  { id: 'files', label: 'Documents & files' },
  { id: 'library', label: 'Library' },
  { id: 'social', label: 'Social media posts' },
  { id: 'topics', label: 'Topics' },
] as const;
export type HubSearchType = (typeof HUB_SEARCH_TYPES)[number]['id'];
const TYPE_IDS = HUB_SEARCH_TYPES.map((t) => t.id) as [HubSearchType, ...HubSearchType[]];
const CATEGORY_IDS = HUB_CHANNEL_CATEGORIES.map((c) => c.id) as [
  HubChannelCategory,
  ...HubChannelCategory[],
];

export const HubSearchSchema = z
  .object({
    q: z.string().trim().max(200).default(''),
    /** Without it, the first few of everything. */
    type: z.enum(TYPE_IDS).optional(),
    channelId: ServerIdSchema.optional(),
    category: z.enum(CATEGORY_IDS).optional(),
    authorId: ServerIdSchema.optional(),
    /** Moments, not days: the device knows its own time zone. */
    after: z.string().datetime({ offset: true }).optional(),
    before: z.string().datetime({ offset: true }).optional(),
    offset: z.coerce.number().int().min(0).max(2000).default(0),
  })
  .refine((s) => s.q || s.channelId || s.category || s.authorId || s.after || s.before, {
    message: 'Type something to look for, or choose a filter',
  });
export type HubSearchQuery = z.input<typeof HubSearchSchema>;

/** Kinds of results a filter still leaves something to find in. */
export function hubSearchTypes(
  f: Pick<HubSearchQuery, 'q' | 'channelId' | 'category' | 'authorId' | 'after' | 'before'>,
): HubSearchType[] {
  const dated = !!(f.after || f.before);
  const placed = !!(f.channelId || f.category);
  return TYPE_IDS.filter((t) => {
    if (t === 'channels') return !f.channelId && !f.authorId && !dated;
    if (t === 'people') return !!f.q && !placed && !f.authorId && !dated;
    if (t === 'events') return !!f.q && !placed && !f.authorId;
    if (t === 'topics') return !!f.q && !f.authorId && !dated;
    return true;
  });
}

export interface HubFoundComment {
  comment: HubComment;
  post: { postId: string; text: string; channel: HubChannelBrief };
}
export interface HubFoundFile {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string | null;
  postId: string;
  channel: HubChannelBrief;
  author: HubPerson;
  at: string;
}
export interface HubFoundSocial {
  /** The company post, for people who may open Social media. */
  socialPostId: string | null;
  /** The same post in a channel the caller can read. */
  postId: string | null;
  text: string;
  platforms: SocialPlatformId[];
  at: string;
}
export interface HubFound<T> {
  items: T[];
  /** The offset of the next page. */
  next: number | null;
}
/** GET /v1/hub/search: only the kinds that were looked for. */
export interface HubSearchResult {
  channels?: HubFound<HubChannel>;
  posts?: HubFound<HubPost>;
  announcements?: HubFound<HubPost>;
  comments?: HubFound<HubFoundComment>;
  people?: HubFound<HubPerson>;
  events?: HubFound<WorldEvent>;
  files?: HubFound<HubFoundFile>;
  library?: HubFound<HubLibraryItem>;
  social?: HubFound<HubFoundSocial>;
  topics?: HubFound<{ tag: string; posts: number }>;
  /** A kind took too long and came back short. */
  partial?: boolean;
}

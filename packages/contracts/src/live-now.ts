import { z } from 'zod';
import type { DiscoverCard } from './discovery.js';
import type { PersonWithRelationship } from './network.js';
import type { LiveVisibility, PresenceStatus } from './presence.js';

/**
 * LIVE NOW (docs/live-now.md): everybody who is online in SampConnect at this moment, connected or
 * not, as far as each of them lets it be seen. Every number and every name comes from real
 * connections (docs/presence.md). Nobody is ever notified that somebody came online.
 */
export const LIVE_NOW_LABEL = 'LIVE NOW';

export const LIVE_GROUPS = ['all', 'available', 'connections', 'new', 'recent'] as const;
export type LiveGroup = (typeof LIVE_GROUPS)[number];
export const LIVE_GROUP_LABELS: Record<LiveGroup, string> = {
  all: 'All online',
  available: 'Available',
  connections: 'Connections',
  new: 'New people',
  recent: 'Recently active',
};
/** So long after they left somebody still counts as recently active. */
export const LIVE_RECENT_MINUTES = 30;
/** How often an open screen asks what changed, and for how many people at once. */
export const LIVE_NOW_BEAT_MS = 10_000;
export const LIVE_NOW_BEAT_MAX = 100;
/** Somebody whose SampConnect is open but untouched for longer leaves the list. */
export const LIVE_AWAY_MINUTES_DEFAULT = 30;

export const LiveNowQuerySchema = z.object({
  group: z.enum(LIVE_GROUPS).default('all'),
  /** Words of the name or Connect ID, or a detail the person shows to everyone. */
  q: z.string().trim().max(60).default(''),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .optional(),
  language: z.string().trim().toLowerCase().min(1).max(60).optional(),
  interest: z.string().trim().toLowerCase().min(1).max(60).optional(),
  /** One of the caller's own communities. */
  community: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
  cursor: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,120}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});
export type LiveNowQuery = z.input<typeof LiveNowQuerySchema>;

export const LiveNowBeatQuerySchema = z.object({
  /** The people on the screen, comma-separated. */
  ids: z
    .string()
    .max(LIVE_NOW_BEAT_MAX * 25)
    .default('')
    .transform((v) => [...new Set(v.split(',').filter((x) => /^[a-f0-9]{24}$/.test(x)))])
    .refine((l) => l.length <= LIVE_NOW_BEAT_MAX, 'Too many people at once'),
});

/** What somebody is doing, only as far as they show it. Never with whom, and never what they write. */
export type LiveNowActivity = { kind: 'game'; game: string } | { kind: 'call' };

export interface LiveNowState {
  status: PresenceStatus;
  activity: LiveNowActivity | null;
  /** Left within the last half hour. */
  recent: boolean;
}

export interface LiveNowPerson extends PersonWithRelationship {
  card: DiscoverCard;
  mutual: number;
  live: LiveNowState;
}

/** How many people this caller may see, without the caller. The same people as in the list. */
export interface LiveNowCounts {
  online: number;
  available: number;
  connections: number;
  new: number;
  playing: number;
  recent: number;
}

export interface LiveNowOption {
  value: string;
  label: string;
  count: number;
}

/** How the caller appears to others here. */
export interface LiveNowMe {
  visibility: LiveVisibility;
  /** Why nobody sees them although they are here; null when they are seen. */
  hiddenBy: 'choice' | 'offline' | 'presence' | null;
  showActivity: boolean;
}

export interface LiveNowPage {
  counts: LiveNowCounts;
  items: LiveNowPerson[];
  /** Exact, for the first page only. */
  total: number | null;
  next: string | null;
  me: LiveNowMe;
  /** What there is to filter by among the people online now; first page only. */
  options: {
    countries: LiveNowOption[];
    languages: LiveNowOption[];
    interests: LiveNowOption[];
    communities: { value: string; label: string }[];
  } | null;
}

export interface LiveNowBeat {
  counts: LiveNowCounts;
  /** null: no longer online, or no longer shown to the caller. */
  states: Record<string, LiveNowState | null>;
  me: LiveNowMe;
}

/** Community Pulse: totals only, never about one person. null: not part of the caller's SampConnect. */
export interface LiveNowPulse {
  playing: number | null;
  openCups: number | null;
  newMembers: number;
  jobsToday: number | null;
  communities: number | null;
  /** Interests several people online now share. */
  topics: LiveNowOption[];
}
/** An interest is named only when at least so many people online share it. */
export const LIVE_TOPIC_MIN = 3;

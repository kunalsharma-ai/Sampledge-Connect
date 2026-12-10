import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import type { PresenceView } from './presence.js';

/**
 * Team status (docs/team-status.md): everyone you work with on one screen, with their live
 * presence. In a work account it lists the members of the organization; in SampConnect Network
 * (personal account) it lists your connections. Presence comes already filtered by each
 * person's privacy settings (docs/presence.md), so hidden details never reach the client.
 */

export interface TeamMember {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  /** Job title (work) or headline (network). */
  title: string | null;
  department: string | null;
  /** Custom status ("🏖 On leave until Monday"), when set. */
  statusEmoji: string | null;
  statusText: string | null;
  /** Organization guest account (work only). */
  guest: boolean;
  /** Starred by you in Team status (private to you). */
  favourite: boolean;
  /** Live presence as you may see it (status null: they hide it from you). */
  presence: PresenceView;
}

export type TeamScope = 'workspace' | 'connections';

/** GET /v1/team-status */
export interface TeamStatusResponse {
  scope: TeamScope;
  /** Organization or network name, for the heading. */
  name: string;
  members: TeamMember[];
  /** People you starred (private to you). */
  favourites: string[];
}

/** PUT /v1/me/team-status/favourites — star or unstar one person (idempotent). */
export const SetTeamFavouriteRequestSchema = z.object({
  userId: ServerIdSchema,
  favourite: z.boolean(),
});
export type SetTeamFavouriteRequest = z.infer<typeof SetTeamFavouriteRequestSchema>;
export const TEAM_FAVOURITES_MAX = 500;

/** Socket `team-status:favourites` to your own devices after a star changes. */
export interface TeamFavouritesEvent {
  favourites: string[];
}

/**
 * Socket `presence:online` — the "X is online now" pop-up. Sent only to people who turned on
 * the `online` notification category, may see the person's presence, and are not blocked;
 * throttled per pair by their cooldown.
 */
export interface OnlineAlertEvent {
  alertId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  title: string | null;
  /** 'login' = came online from offline; 'back' = came back after being away. */
  reason: 'login' | 'back';
  /** Tone to play (null: silent), from the viewer's notification settings. */
  sound: string | null;
  space: 'work' | 'network';
  at: string;
}

// ---------- buckets and counts (shared by web and mobile, so both always agree) ----------

export const TEAM_BUCKETS = ['available', 'in_call', 'busy', 'away', 'offline', 'hidden'] as const;
export type TeamBucket = (typeof TEAM_BUCKETS)[number];

export const TEAM_BUCKET_LABEL: Record<TeamBucket, string> = {
  available: 'Available',
  in_call: 'In a call',
  busy: 'Busy',
  away: 'Away',
  offline: 'Offline',
  hidden: 'Hidden',
};

/** Card and chip colours (match PRESENCE_COLOR; in a call is violet so it stands apart). */
export const TEAM_BUCKET_COLOR: Record<TeamBucket, string> = {
  available: '#22A03A',
  in_call: '#7C3AED',
  busy: '#D92C3A',
  away: '#E7A812',
  offline: '#8C8F99',
  hidden: '#64748B',
};

/** Which summary bucket a person falls in. Busy covers Busy and Do not disturb; Away covers BRB. */
export function teamBucketOf(v: PresenceView | null | undefined): TeamBucket {
  if (!v || v.status === null) return 'hidden';
  if (v.inCall) return 'in_call';
  switch (v.status) {
    case 'available':
      return 'available';
    case 'busy':
    case 'dnd':
      return 'busy';
    case 'away':
    case 'brb':
      return 'away';
    default:
      return 'offline';
  }
}

/** Online now, or last seen earlier today (in the viewer's time zone). Unknown → false. */
export function signedInToday(v: PresenceView | null | undefined, now = new Date()): boolean {
  if (!v) return false;
  if (v.status !== null && v.status !== 'offline') return true;
  if (!v.lastSeenAt) return false;
  const d = new Date(v.lastSeenAt);
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

export interface TeamCounts {
  total: number;
  online: number;
  signedInToday: number;
  byBucket: Record<TeamBucket, number>;
}

export function teamCounts(
  views: (PresenceView | null | undefined)[],
  now = new Date(),
): TeamCounts {
  const byBucket = Object.fromEntries(TEAM_BUCKETS.map((b) => [b, 0])) as Record<
    TeamBucket,
    number
  >;
  let today = 0;
  for (const v of views) {
    byBucket[teamBucketOf(v)]++;
    if (signedInToday(v, now)) today++;
  }
  return {
    total: views.length,
    online: byBucket.available + byBucket.in_call + byBucket.busy + byBucket.away,
    signedInToday: today,
    byBucket,
  };
}

/** Filter chips on the Team status screen. */
export const TEAM_FILTERS = [
  'all',
  'available',
  'in_call',
  'busy',
  'away',
  'offline',
  'today',
  'favourites',
] as const;
export type TeamFilter = (typeof TEAM_FILTERS)[number];

export const TEAM_FILTER_LABEL: Record<TeamFilter, string> = {
  all: 'Everyone',
  available: 'Available',
  in_call: 'In a call',
  busy: 'Busy',
  away: 'Away',
  offline: 'Offline',
  today: 'Signed in today',
  favourites: 'Favourites',
};

const BUCKET_ORDER: Record<TeamBucket, number> = {
  available: 0,
  in_call: 1,
  busy: 2,
  away: 3,
  offline: 4,
  hidden: 5,
};

export function matchesTeamFilter(
  m: Pick<TeamMember, 'favourite'>,
  v: PresenceView | null | undefined,
  f: TeamFilter,
  now = new Date(),
): boolean {
  switch (f) {
    case 'all':
      return true;
    case 'today':
      return signedInToday(v, now);
    case 'favourites':
      return m.favourite;
    case 'offline':
      return teamBucketOf(v) === 'offline' || teamBucketOf(v) === 'hidden';
    default:
      return teamBucketOf(v) === f;
  }
}

/**
 * Most reachable first (available, in a call, busy, away, offline), favourites first within
 * each group, then most recently seen, then by name.
 */
export function sortTeam<T extends Pick<TeamMember, 'favourite' | 'displayName' | 'userId'>>(
  members: T[],
  viewOf: (id: string) => PresenceView | null | undefined,
): T[] {
  return [...members].sort((a, b) => {
    const va = viewOf(a.userId);
    const vb = viewOf(b.userId);
    const ba = BUCKET_ORDER[teamBucketOf(va)];
    const bb = BUCKET_ORDER[teamBucketOf(vb)];
    if (ba !== bb) return ba - bb;
    if (a.favourite !== b.favourite) return a.favourite ? -1 : 1;
    const sa = va?.lastSeenAt ? Date.parse(va.lastSeenAt) : 0;
    const sb = vb?.lastSeenAt ? Date.parse(vb.lastSeenAt) : 0;
    if (sa !== sb) return sb - sa;
    return a.displayName.localeCompare(b.displayName);
  });
}

/** Free-text search over name, title and department. */
export function matchesTeamQuery(
  m: Pick<TeamMember, 'displayName' | 'title' | 'department'>,
  q: string,
): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [m.displayName, m.title, m.department].some((x) => x?.toLowerCase().includes(s));
}

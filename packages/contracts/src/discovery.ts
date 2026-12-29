import type { ShownAttribute } from './profile-attributes.js';
import type { ShownBadge } from './profile-badge.js';
import { z } from 'zod';
import { ClientIdSchema } from './ids.js';
import { countryByCode } from './phone.js';
import type { CoverInfo } from './profile-cover.js';
import type { NetworkPerson, PersonWithRelationship } from './network.js';

/**
 * People discovery in SampConnect Network (docs/discovery.md): LinkedIn-style people search with
 * filters, "People you may know" with a reason on each card, "Find them outside" search links,
 * a personal invite link with ready-made messages, and a private "To invite" list.
 *
 * Only SampConnect accounts are searched. Nothing is read from LinkedIn, Instagram, Facebook,
 * Google or any other platform: "Find them outside" opens a search on that site in the person's
 * own browser and the app stores nothing about it.
 */

// ─── people search ────────────────────────────────────────────────────────────

const filterText = z.string().trim().min(1).max(80).optional();

/** GET /v1/network/discover?q=&country=&region=&city=&title=&company=&industry=&department=&skill=&school= */
export const DiscoverQuerySchema = z.object({
  /** Name or Connect ID (people who allow being found by name). */
  q: z.string().trim().max(120).optional(),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  /** State, province or region. */
  region: filterText,
  city: filterText,
  /** Designation / job title (current role). */
  title: filterText,
  company: filterText,
  industry: filterText,
  department: filterText,
  skill: filterText,
  school: filterText,
  /** Only 1st, 2nd or 3rd degree. */
  degree: z.enum(['1', '2', '3']).optional(),
  openToWork: z.enum(['true']).optional(),
  page: z.coerce.number().int().min(0).max(50).default(0),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type DiscoverQuery = z.input<typeof DiscoverQuerySchema>;

export const DISCOVER_FILTERS = [
  'country',
  'region',
  'city',
  'title',
  'company',
  'industry',
  'department',
  'skill',
  'school',
] as const;
export type DiscoverFilter = (typeof DISCOVER_FILTERS)[number];

export const DISCOVER_FILTER_LABELS: Record<DiscoverFilter, string> = {
  country: 'Country',
  region: 'State or region',
  city: 'City',
  title: 'Designation',
  company: 'Company',
  industry: 'Industry',
  department: 'Department',
  skill: 'Skill',
  school: 'School or college',
};

/**
 * What a card shows about someone, limited to the parts of their profile the viewer may see
 * (per-field privacy, profile audience, private account). Null when hidden or not filled in.
 */
export interface DiscoverCard {
  title: string | null;
  company: string | null;
  department: string | null;
  industry: string | null;
  city: string | null;
  region: string | null;
  /** ISO country code. */
  country: string | null;
  /** "Pune, Maharashtra, India". */
  location: string | null;
  /** Up to five skills. */
  skills: string[];
  /** Most recent school or college. */
  school: string | null;
  openToWork: boolean;
  /** Up to five interests. */
  interests?: string[];
  /** Cover photo, a path on the API, with how it is framed. */
  coverUrl?: string | null;
  coverFraming?: CoverInfo | null;
  /** Main attribute first (docs/profiles.md → Attributes). */
  attributes?: ShownAttribute[];
  badge?: ShownBadge | null;
  /** Jobs of theirs that are open right now; a "Hiring" status alone says nothing about that. */
  openJobs?: number;
}

export interface DiscoverPerson extends PersonWithRelationship {
  card: DiscoverCard;
  /** Filters this person matched, so a card can highlight them. */
  matched: DiscoverFilter[];
  /**
   * What the search words matched (the first one, strongest first): their Connect ID, name, or
   * a detail they share with you. Lets the search bar say why someone came up.
   */
  matchedOn?: PeopleMatch | null;
}

/**
 * Where the words typed in the People search bar can match (LinkedIn/Instagram style): the
 * Connect ID, the name, and details the person shares with you and allows search on.
 */
export const PEOPLE_MATCHES = [
  'handle',
  'name',
  'title',
  'company',
  'industry',
  'skill',
  'interest',
  'school',
  'city',
] as const;
export type PeopleMatch = (typeof PEOPLE_MATCHES)[number];
export const PEOPLE_MATCH_LABELS: Record<PeopleMatch, string> = {
  handle: 'Connect ID',
  name: 'Name',
  title: 'Designation',
  company: 'Company',
  industry: 'Industry',
  skill: 'Skill',
  interest: 'Interest',
  school: 'School',
  city: 'City',
};

/** GET /v1/network/discover/typeahead?q=: a few people as you type in the search bar. */
export const PeopleTypeaheadQuerySchema = z.object({
  q: z.string().trim().max(120).default(''),
  limit: z.coerce.number().int().min(1).max(10).default(6),
});
export interface PeopleTypeahead {
  q: string;
  items: DiscoverPerson[];
  /** Everyone who matches (up to 500), for "See all results". */
  total: number;
}

// ─── recent searches ─────────────────────────────────────────────────────────

/** How many recent searches each person keeps (oldest drop off). */
export const MAX_RECENT_PEOPLE_SEARCHES = 12;

/**
 * One line of "Recent" under the People search bar: words you searched for, or a person you
 * opened from the results. Private to you, synced to all your devices.
 */
export interface RecentPeopleSearch {
  id: string;
  kind: 'query' | 'person';
  query: string | null;
  /** The person you opened (null once they're hidden from you: blocked, suspended, gone). */
  person: NetworkPerson | null;
  at: string;
}

/** POST /v1/network/recent-searches: remember a search, or a person you opened from it. */
export const AddRecentSearchSchema = z
  .object({
    clientActionId: ClientIdSchema,
    query: z.string().trim().min(2).max(120).optional(),
    userId: z
      .string()
      .regex(/^[a-f0-9]{24}$/)
      .optional(),
  })
  .refine((v) => !!v.query !== !!v.userId, 'Send either query or userId');
export type AddRecentSearch = z.input<typeof AddRecentSearchSchema>;

/** Recent-search key, so the same words or person move to the top instead of repeating. */
export function recentSearchKey(r: { query?: string | null; userId?: string | null }): string {
  return r.userId
    ? `p:${r.userId}`
    : `q:${(r.query ?? '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

/**
 * Splits what was typed into search words: "@" dropped, at most 4 words of 2+ letters, so
 * "priya google pune" finds Priya at Google in Pune.
 */
export function searchWords(q: string): string[] {
  const words = q
    .replace(/^@/, '')
    .toLowerCase()
    .split(/[\s,]+/)
    .map((w) => w.replace(/^@/, '').trim())
    .filter((w) => w.length >= 2);
  return [...new Set(words)].slice(0, 4);
}

export interface DiscoverFacet {
  value: string;
  count: number;
}

/** GET /v1/network/discover */
export interface DiscoverPage {
  items: DiscoverPerson[];
  /** People who match (that you are allowed to find), up to 500. */
  total: number;
  nextPage: number | null;
  /** Most common values among the matches, to narrow down with one tap. */
  facets: {
    country: DiscoverFacet[];
    industry: DiscoverFacet[];
    company: DiscoverFacet[];
    city: DiscoverFacet[];
  };
}

/** "Pune, Maharashtra, India" from the parts that are set. */
export function formatPlace(p: {
  city?: string | null;
  region?: string | null;
  country?: string | null;
}): string | null {
  const country = p.country ? (countryByCode(p.country)?.name ?? p.country) : null;
  const parts = [p.city, p.region, country].filter((x): x is string => !!x && !!x.trim());
  return parts.length ? parts.join(', ') : null;
}

// ─── People you may know ──────────────────────────────────────────────────────

export const SUGGESTION_REASONS = [
  'mutual',
  'invite',
  'follows_you',
  'company',
  'school',
  'industry',
  'title',
  'city',
  'skills',
  'interests',
  'organization',
  // For members of MADP's panels, when there are few reasons: somebody of the same country, somebody
  // new, or just somebody else. The choice turns every day and is different for each person.
  'country',
  'new',
  'explore',
] as const;
export type SuggestionReason = (typeof SUGGESTION_REASONS)[number];

/** GET /v1/network/suggestions: one person you may know and why. */
export interface SuggestedPerson extends PersonWithRelationship {
  card: DiscoverCard;
  /** The strongest reason first. */
  reasons: SuggestionReason[];
  /** The reason in words, for the card: "12 mutual connections", "Also works at Globex". */
  reason: string;
}

// ─── Find them outside ────────────────────────────────────────────────────────

/**
 * Search links for someone who isn't on SampConnect. They open LinkedIn or Google in the
 * person's own browser; SampConnect never fetches, reads or stores what those sites return.
 */
export function findOutsideLinks(p: {
  name?: string | null;
  title?: string | null;
  company?: string | null;
  city?: string | null;
}): { linkedin: string; google: string } | null {
  const parts = [p.name, p.title, p.company, p.city]
    .map((x) => (x ?? '').trim())
    .filter(Boolean)
    .map((x) => x.slice(0, 80));
  if (!parts.length) return null;
  const e = encodeURIComponent;
  const quoted = parts.map((x) => (/\s/.test(x) ? `"${x.replace(/"/g, '')}"` : x)).join(' ');
  return {
    linkedin: `https://www.linkedin.com/search/results/people/?keywords=${e(parts.join(' '))}`,
    google: `https://www.google.com/search?q=${e(`site:linkedin.com/in ${quoted}`)}`,
  };
}

// ─── invites ──────────────────────────────────────────────────────────────────

export const INVITE_MESSAGE_CHANNELS = ['linkedin', 'whatsapp', 'email', 'sms', 'other'] as const;
export type InviteMessageChannel = (typeof INVITE_MESSAGE_CHANNELS)[number];

export interface InviteMessages {
  /** A LinkedIn message or connection note (kept under LinkedIn's 300-character note limit). */
  linkedin: string;
  whatsapp: string;
  email: { subject: string; body: string };
  sms: string;
  /** Anywhere else (LINE, Telegram, Instagram DM...). */
  other: string;
}

/** Ready-made invite messages, the same on web and phone. */
export function inviteMessages(inviter: string, url: string, to?: string | null): InviteMessages {
  const hi = to?.trim() ? `Hi ${to.trim().split(/\s+/)[0]}` : 'Hi';
  const me = inviter.trim() || 'I';
  const linkedin = `${hi}, I'm using SampConnect to chat, call and share updates with my network. Join me with this link and we'll be connected right away: ${url}`;
  return {
    linkedin: linkedin.length <= 300 ? linkedin : `${hi}, join me on SampConnect: ${url}`,
    whatsapp: `${hi}! I'm on SampConnect for messages, calls and updates. Join with my link and we'll be connected straight away 👉 ${url}`,
    email: {
      subject: `${me} invited you to SampConnect`,
      body: `${hi},\n\nI'm using SampConnect to message, call and share updates with people I work with and know. It's free to join.\n\nCreate your account with my link and we'll be connected right away:\n${url}\n\nSee you there,\n${me}`,
    },
    sms: `${hi}, join me on SampConnect and we'll be connected right away: ${url}`,
    other: `${hi}! Join me on SampConnect, we'll be connected as soon as you sign up: ${url}`,
  };
}

export const INVITE_SHARE_TARGETS = [
  'whatsapp',
  'linkedin',
  'line',
  'telegram',
  'x',
  'facebook',
  'email',
  'sms',
] as const;
export type InviteShareTarget = (typeof INVITE_SHARE_TARGETS)[number];
export const INVITE_SHARE_LABELS: Record<InviteShareTarget, string> = {
  whatsapp: 'WhatsApp',
  linkedin: 'LinkedIn',
  line: 'LINE',
  telegram: 'Telegram',
  x: 'X',
  facebook: 'Facebook',
  email: 'Email',
  sms: 'Text message',
};

/**
 * Share pages for an invite: each opens that app's own share screen with the message filled in
 * (LinkedIn and Facebook take only the link; paste the message from Copy). Instagram has no share
 * link: copy the message and send it in a DM.
 */
export function inviteShareLinks(
  url: string,
  m: InviteMessages,
): Record<InviteShareTarget, string> {
  const e = encodeURIComponent;
  return {
    whatsapp: `https://wa.me/?text=${e(m.whatsapp)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`,
    line: `https://line.me/R/share?text=${e(m.other)}`,
    telegram: `https://t.me/share/url?url=${e(url)}&text=${e(m.other.replace(url, '').trim())}`,
    x: `https://x.com/intent/post?text=${e(m.other.replace(url, '').trim())}&url=${e(url)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${e(url)}`,
    email: `mailto:?subject=${e(m.email.subject)}&body=${e(m.email.body)}`,
    sms: `sms:?&body=${e(m.sms)}`,
  };
}

export type InviteVia = 'personal' | 'email' | 'sms' | 'link';

/** Someone who joined or connected through one of your invites. */
export interface InviteJoin {
  person: NetworkPerson;
  via: InviteVia;
  /** They created their SampConnect account from your invite (not an existing account). */
  newAccount: boolean;
  /** You are connected now. */
  connected: boolean;
  joinedAt: string;
}

/** GET /v1/network/invites/personal: your own invite link, which never expires. */
export interface PersonalInvite {
  url: string;
  messages: InviteMessages;
  stats: {
    /** Invites you created (email, text, link and To invite). */
    sent: number;
    /** People who created an account from your invites. */
    joined: number;
    /** People you are connected with through your invites. */
    connected: number;
  };
  /** Newest first. */
  joins: InviteJoin[];
}

// ─── To invite (private prospect list) ────────────────────────────────────────

export const PROSPECT_STATUSES = ['to_invite', 'invited', 'joined', 'connected'] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];
export const PROSPECT_STATUS_LABELS: Record<ProspectStatus, string> = {
  to_invite: 'To invite',
  invited: 'Invited',
  joined: 'Joined',
  connected: 'Connected',
};

/**
 * A LinkedIn profile link as people paste it: "linkedin.com/in/meera-shah" becomes
 * https://www.linkedin.com/in/meera-shah. Only profile links (/in/ or /pub/) are kept.
 */
export function normalizeLinkedinUrl(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/(in|pub)\/([^/?#]+)/i);
    if (!m) return null;
    return `https://www.linkedin.com/${m[1]!.toLowerCase()}/${m[2]}`;
  } catch {
    return null;
  }
}

const LinkedinUrlSchema = z
  .string()
  .trim()
  .max(300)
  .transform((v, c) => {
    if (!v) return null;
    const u = normalizeLinkedinUrl(v);
    if (!u) {
      c.addIssue({
        code: 'custom',
        message: 'Use a LinkedIn profile link like linkedin.com/in/name',
      });
      return z.NEVER;
    }
    return u;
  })
  .nullable();
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable();
const ProspectEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .transform((v) => (v === '' ? null : v))
  .pipe(z.string().email('Not an email address').nullable())
  .nullable();
const ProspectPhone = z
  .string()
  .trim()
  .transform((s) => (s === '' ? null : s.replace(/[^\d+]/g, '')))
  .pipe(
    z
      .string()
      .regex(/^\+?\d{7,15}$/, 'a phone number with country code')
      .nullable(),
  )
  .nullable();

export const CreateProspectSchema = z
  .object({
    clientActionId: ClientIdSchema,
    name: z.string().trim().min(1).max(80),
    linkedinUrl: LinkedinUrlSchema.optional(),
    email: ProspectEmail.optional(),
    phone: ProspectPhone.optional(),
    company: optText(100).optional(),
    title: optText(100).optional(),
    note: optText(500).optional(),
    /** Remind me to invite them (a notification at this time). */
    remindAt: z.string().datetime().nullable().optional(),
  })
  .strict();
export type CreateProspect = z.input<typeof CreateProspectSchema>;

export const UpdateProspectSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    linkedinUrl: LinkedinUrlSchema.optional(),
    email: ProspectEmail.optional(),
    phone: ProspectPhone.optional(),
    company: optText(100).optional(),
    title: optText(100).optional(),
    note: optText(500).optional(),
    remindAt: z.string().datetime().nullable().optional(),
    /** Mark as invited by hand (you sent it yourself), or back to "To invite". */
    status: z.enum(['to_invite', 'invited']).optional(),
  })
  .strict();
export type UpdateProspect = z.input<typeof UpdateProspectSchema>;

/** POST /v1/network/prospects/:id/invite: an invite link made for this person. */
export const InviteProspectSchema = z
  .object({
    clientActionId: ClientIdSchema,
    /** email and sms are sent by the server when it can; the others return a link to share. */
    channel: z.enum(['email', 'sms', 'linkedin', 'whatsapp', 'link']),
  })
  .strict();

export interface Prospect {
  prospectId: string;
  name: string;
  linkedinUrl: string | null;
  email: string | null;
  phone: string | null;
  company: string | null;
  title: string | null;
  note: string | null;
  status: ProspectStatus;
  remindAt: string | null;
  invitedAt: string | null;
  /** Their SampConnect account once they joined (or one that matches their email). */
  person: NetworkPerson | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProspectInvite {
  prospect: Prospect;
  url: string;
  messages: InviteMessages;
  delivery: 'sent' | 'not_configured' | 'failed' | null;
}

// ─── listing work members (organization admins) ───────────────────────────────

/** PUT /v1/network/link/listing (work session): show me in SampConnect Network or not. */
export const SetNetworkListingSchema = z.object({ listed: z.boolean() }).strict();

export interface NetworkListing {
  /** Your organization lists its members in SampConnect Network. */
  orgListsMembers: boolean;
  /** You are listed (a Network profile exists and you did not opt out). */
  listed: boolean;
  optedOut: boolean;
}

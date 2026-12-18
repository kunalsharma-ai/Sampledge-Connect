import { z } from 'zod';
import type { ProfileAudience } from './profile.js';
import { CountryCodeSchema, formatPhoneInternational, phoneDigits, toE164 } from './phone.js';

/**
 * Contacts (docs/contacts.md): a WhatsApp-style address book of the people you know on
 * SampConnect, with their phone numbers when they share them with you, and one-tap chat, voice
 * and video calls. Works in an organization workspace (your colleagues) and in SampConnect
 * Network (your friends, connections, followers and the people you follow).
 */

/** Why someone is in your Contacts. One person can be several (a friend who also follows you). */
export const CONTACT_SOURCES = [
  'friend',
  'connection',
  'follower',
  'following',
  'colleague',
] as const;
export type ContactSource = (typeof CONTACT_SOURCES)[number];

export const CONTACT_SOURCE_LABELS: Record<ContactSource, string> = {
  friend: 'Friend',
  connection: 'Connection',
  follower: 'Follows you',
  following: 'Following',
  colleague: 'Colleague',
};

/** The filter chips on the Contacts screen. */
export const CONTACT_FILTERS = [
  'all',
  'favourites',
  'friends',
  'connections',
  'followers',
  'following',
  'withPhone',
] as const;
export type ContactFilter = (typeof CONTACT_FILTERS)[number];

export const CONTACT_FILTER_LABELS: Record<ContactFilter, string> = {
  all: 'All',
  favourites: 'Favourites',
  friends: 'Friends',
  connections: 'Connections',
  followers: 'Followers',
  following: 'Following',
  withPhone: 'With number',
};

/** Filters that make sense in each account (a workspace has colleagues, not followers). */
export function contactFiltersFor(network: boolean): ContactFilter[] {
  return network ? [...CONTACT_FILTERS] : (['all', 'favourites', 'withPhone'] as ContactFilter[]);
}

export interface Contact {
  userId: string;
  displayName: string;
  /** Connect ID (SampConnect Network); null in a workspace. */
  handle: string | null;
  /** Profile photo path on the API, or null for initials (also null when its owner hides it). */
  avatarUrl: string | null;
  avatarColor: string | null;
  /** Headline (Network) or job title (workspace), when its owner shares it with you. */
  headline: string | null;
  /** Workspace department. */
  department: string | null;
  mood: { emoji: string; text: string | null } | null;
  /** Their number in E.164 ("+919876543210"), only when its owner lets you see it. */
  phone: string | null;
  /** They have a number but don't share it with you. */
  phoneHidden: boolean;
  sources: ContactSource[];
  favourite: boolean;
  /** You can chat and call (Network: only accepted connections, like LinkedIn). */
  canMessage: boolean;
  /** Network: you can send a connection request (to unlock chat and calls). */
  canConnect: boolean;
  /** Network: a connection request between you is waiting. */
  pending: 'outgoing' | 'incoming' | null;
}

/** Your own card at the top of Contacts. */
export interface MyContactCard {
  phone: string | null;
  /** Who sees your number (profile privacy → Phone number). */
  phoneAudience: ProfileAudience;
  /** Network: people who type your exact number can find you. null in a workspace. */
  findableByPhone: boolean | null;
  /** Your number's country, used for numbers typed without a country code. */
  country: string | null;
}

/** GET /v1/contacts */
export interface ContactsList {
  contacts: Contact[];
  me: MyContactCard;
  network: boolean;
}

/** GET /v1/contacts/search?q=&country= */
export const ContactsSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(64),
  country: CountryCodeSchema.optional(),
});
export type ContactsSearchQuery = z.input<typeof ContactsSearchQuerySchema>;

export interface ContactsSearchResult {
  /** People already in your Contacts that match the name, Connect ID or number. */
  contacts: Contact[];
  /**
   * Other people on SampConnect: by name or Connect ID when they allow it, or by their exact
   * number when they turned on "Find me by my number". Never a partial number match.
   */
  discover: Contact[];
  /** The full number you typed, in E.164, when it is one. */
  phone: string | null;
}

/** Most numbers one address-book match call may check (the phone sends in pages). */
export const MAX_CONTACT_MATCH = 500;

/** POST /v1/contacts/match: numbers from your phone's address book (opt-in, never stored). */
export const ContactsMatchSchema = z.object({
  phones: z.array(z.string().trim().max(40)).min(1).max(MAX_CONTACT_MATCH),
  country: CountryCodeSchema.optional(),
});
export type ContactsMatchRequest = z.input<typeof ContactsMatchSchema>;

export interface ContactsMatchResult {
  /** `phone` is the E.164 form of the number you sent. */
  matches: { phone: string; contact: Contact }[];
  /** How many of the numbers sent were real numbers. */
  checked: number;
}

/** PUT /v1/contacts/favourites/:userId */
export const SetContactFavouriteSchema = z.object({ favourite: z.boolean() });

/** POST /v1/contacts/remove and /v1/contacts/restore: people to take out of or put back in your Contacts. */
export const ContactPeopleSchema = z
  .object({
    userIds: z
      .array(z.string().regex(/^[a-f0-9]{24}$/))
      .min(1)
      .max(500),
  })
  .strict();
export type ContactPeopleRequest = z.input<typeof ContactPeopleSchema>;

/** GET /v1/contacts/removed: people you removed from Contacts, newest first. */
export interface RemovedContact {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  handle: string | null;
}
export interface RemovedContactsList {
  people: RemovedContact[];
}

/** PUT /v1/contacts/me: who sees your number and whether your number finds you. */
export const UpdateMyContactSchema = z
  .object({
    phoneAudience: z.enum(['everyone', 'connections', 'nobody']).optional(),
    findableByPhone: z.boolean().optional(),
  })
  .strict();
export type UpdateMyContact = z.input<typeof UpdateMyContactSchema>;

/** `contacts:changed`: your Contacts changed (a favourite on another device, or your card). */
export interface ContactsChangedEvent {
  scope: 'favourites' | 'me' | 'list' | 'removed';
}

/** Does a contact match what was typed? Name, Connect ID, or digits of a number you can see. */
export function contactMatches(c: Contact, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (c.displayName.toLowerCase().includes(q)) return true;
  if (c.handle && c.handle.includes(q.replace(/^@/, ''))) return true;
  if (c.headline && c.headline.toLowerCase().includes(q)) return true;
  return phoneMatches(c.phone, q);
}

/**
 * Whether a number matches typed digits: anywhere in the international digits, so "98765",
 * "+91 98765" and "098765" (a national trunk zero) all find +91 98765 43210.
 */
export function phoneMatches(e164: string | null, query: string): boolean {
  if (!e164) return false;
  if (!/^[\d\s+().-]+$/.test(query.trim())) return false;
  let d = phoneDigits(query);
  if (d.length < 3) return false;
  const all = phoneDigits(e164);
  if (all.includes(d)) return true;
  d = d.replace(/^0+/, '');
  return d.length >= 3 && all.includes(d);
}

/** "+91 98765 43210" for display. */
export function contactPhoneText(e164: string | null): string {
  return e164 ? formatPhoneInternational(e164) : '';
}

/** A tel: link for dialling from the device (only for numbers you can see). */
export function telHref(e164: string): string {
  return `tel:${e164}`;
}

/** Applies a filter chip. */
export function filterContacts(list: Contact[], f: ContactFilter): Contact[] {
  switch (f) {
    case 'all':
      return list;
    case 'favourites':
      return list.filter((c) => c.favourite);
    case 'friends':
      return list.filter((c) => c.sources.includes('friend'));
    case 'connections':
      return list.filter((c) => c.sources.includes('connection') || c.sources.includes('friend'));
    case 'followers':
      return list.filter((c) => c.sources.includes('follower'));
    case 'following':
      return list.filter((c) => c.sources.includes('following'));
    case 'withPhone':
      return list.filter((c) => !!c.phone);
  }
}

export function contactCounts(list: Contact[]): Record<ContactFilter, number> {
  const out = {} as Record<ContactFilter, number>;
  for (const f of CONTACT_FILTERS) out[f] = filterContacts(list, f).length;
  return out;
}

/** The letter a contact is listed under ("#" for names that don't start with a letter). */
export function contactLetter(name: string): string {
  const ch = name.trim().charAt(0).toLocaleUpperCase();
  return /\p{L}/u.test(ch) ? ch : '#';
}

/** A–Z sections like a phone's address book, "#" last. */
export function groupContacts(list: Contact[]): { letter: string; contacts: Contact[] }[] {
  const sorted = [...list].sort((a, b) =>
    a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }),
  );
  const map = new Map<string, Contact[]>();
  for (const c of sorted) {
    const l = contactLetter(c.displayName);
    map.set(l, [...(map.get(l) ?? []), c]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))
    .map(([letter, contacts]) => ({ letter, contacts }));
}

/** A short line under a name: "Friend · Follows you". */
export function contactSourceText(c: Pick<Contact, 'sources'>): string {
  const s = c.sources.includes('friend') ? c.sources.filter((x) => x !== 'connection') : c.sources;
  return s.map((x) => CONTACT_SOURCE_LABELS[x]).join(' · ');
}

/**
 * Normalises numbers read from a phone's address book for POST /v1/contacts/match: E.164, each
 * once, numbers without a country code read as `country`.
 */
export function normaliseAddressBook(raw: string[], country?: string | null): string[] {
  const out = new Set<string>();
  for (const r of raw) {
    const e = toE164(r, country);
    if (e) out.add(e);
  }
  return [...out];
}

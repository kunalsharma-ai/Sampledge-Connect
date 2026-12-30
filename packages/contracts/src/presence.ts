import { z } from 'zod';

/**
 * Presence: the small coloured badge on everyone's photo (Teams-style) and "last seen"
 * (WhatsApp-style). See docs/presence.md.
 *
 * The server works it out from real signals only:
 *  - which of your devices have a live connection (socket heartbeat),
 *  - whether each one says you are using SampConnect right now ('active') or not ('idle',
 *    'background'), reported by the app from its own input events and visibility,
 *  - your manual choice (UserStatus.availability, optionally until a time),
 *  - your quiet hours and whether you are in a live call.
 * It never claims to see keyboard or mouse use outside SampConnect.
 */
export const PRESENCE_STATUSES = ['available', 'busy', 'dnd', 'away', 'brb', 'offline'] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];
export const PresenceStatusSchema = z.enum(PRESENCE_STATUSES);

export const PRESENCE_LABEL: Record<PresenceStatus, string> = {
  available: 'Available',
  busy: 'Busy',
  dnd: 'Do not disturb',
  away: 'Away',
  brb: 'Be right back',
  offline: 'Offline',
};

/**
 * Badge colours, the same on web and mobile. Shape and icon differ per state too (check, bar,
 * clock, arrow, hollow ring), so colour is never the only cue.
 */
export const PRESENCE_COLOR: Record<PresenceStatus, string> = {
  available: '#22A03A',
  busy: '#D92C3A',
  dnd: '#A3142A',
  away: '#E7A812',
  brb: '#F26B1D',
  offline: '#8C8F99',
};

/** What one app instance tells the server about you. */
export const PRESENCE_ACTIVITIES = ['active', 'idle', 'background'] as const;
export type PresenceActivity = (typeof PRESENCE_ACTIVITIES)[number];

/** Who may see a piece of your presence. */
export const PRESENCE_AUDIENCES = ['everyone', 'connections', 'contacts', 'nobody'] as const;
export const PresenceAudienceSchema = z.enum(PRESENCE_AUDIENCES);
export type PresenceAudience = z.infer<typeof PresenceAudienceSchema>;

export const PRESENCE_AUDIENCE_LABEL: Record<PresenceAudience, string> = {
  everyone: 'Everyone',
  connections: 'My connections',
  contacts: 'My contacts',
  nobody: 'Nobody',
};

/** Who finds somebody in LIVE NOW while they are online (docs/live-now.md → Who is shown). */
export const LIVE_VISIBILITIES = ['everyone', 'connections', 'nobody'] as const;
export type LiveVisibility = (typeof LIVE_VISIBILITIES)[number];

export const PresenceSettingsSchema = z.object({
  /** Who sees your coloured badge (Available, Busy, Away…). Others see no badge at all. */
  showOnline: PresenceAudienceSchema.default('everyone'),
  /** Who sees "Last seen today at 10:45" while you are offline. */
  showLastSeen: PresenceAudienceSchema.default('everyone'),
  /** Who sees how long ago you were last active while you are online ("Away · active 12m ago"). */
  showActive: PresenceAudienceSchema.default('everyone'),
  /**
   * Who sees the animated "typing…" dots while you write to them (docs/presence.md → Typing).
   * Only people in the same chat ever see it; blocked people never do.
   */
  showTyping: PresenceAudienceSchema.default('everyone'),
  /**
   * Read receipts (docs/presence.md → Read receipts). Off, like Teams: others see your
   * messages as delivered, never "seen", and you don't see when others read yours either.
   */
  readReceipts: z.boolean().default(true),
  /** Minutes without using SampConnect before you show as Away. */
  awayAfterMinutes: z.number().int().min(1).max(120).default(5),
  /**
   * LIVE NOW. Left out by an app that doesn't know them: what the person chose before then stays,
   * so an older phone never puts somebody back on the list.
   */
  liveNow: z.enum(LIVE_VISIBILITIES).optional(),
  /** Whether LIVE NOW says that they are in a game or a call. */
  liveActivity: z.boolean().optional(),
});
export type PresenceSettings = z.infer<typeof PresenceSettingsSchema>;
export const DEFAULT_PRESENCE_SETTINGS: PresenceSettings = {
  showOnline: 'everyone',
  showLastSeen: 'everyone',
  showActive: 'everyone',
  showTyping: 'everyone',
  readReceipts: true,
  awayAfterMinutes: 5,
};
/** In SampConnect Network the defaults are your connections, never the whole network. */
export const DEFAULT_NETWORK_PRESENCE_SETTINGS: PresenceSettings = {
  showOnline: 'connections',
  showLastSeen: 'connections',
  showActive: 'connections',
  // You are already in a chat with whoever could see it: everyone in that chat by default.
  showTyping: 'everyone',
  readReceipts: true,
  awayAfterMinutes: 5,
};

/** PUT /v1/me/presence-settings (whole value, so offline retries are safe). */
export const SetPresenceSettingsRequestSchema = PresenceSettingsSchema;

/**
 * One person's presence as one viewer may see it. The server leaves out whatever the
 * person's privacy settings hide from that viewer: `status` null = no badge for you.
 */
export const PresenceViewSchema = z.object({
  userId: z.string(),
  status: PresenceStatusSchema.nullable(),
  /** Set when the status comes from a live call (Busy, "In a call"). */
  inCall: z.boolean().default(false),
  /** Offline only, and only when you may see it: when they were last active. */
  lastSeenAt: z.iso.datetime().nullable().default(null),
  /** Online only, and only when you may see it: when they last used the app (null = now). */
  activeAt: z.iso.datetime().nullable().default(null),
});
export type PresenceView = z.infer<typeof PresenceViewSchema>;

/** GET /v1/presence?userIds=a,b,c */
export const PRESENCE_LOOKUP_MAX = 200;

// ---------- display helpers (shared by web and mobile) ----------

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/**
 * WhatsApp-style "last seen" in the viewer's own time zone:
 * "today at 10:45 AM", "yesterday at 8:30 PM", "on 8 December at 6:15 PM",
 * "on 15 November 2025 at 2:20 PM".
 */
export function formatLastSeen(iso: string, now = new Date(), locale?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', hour12: true });
  const mins = Math.floor((now.getTime() - d.getTime()) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60 && sameDay(d, now)) return `${mins} min ago`;
  if (sameDay(d, now)) return `today at ${time}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (sameDay(d, y)) return `yesterday at ${time}`;
  const date = d.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return `on ${date} at ${time}`;
}

/** "Active 12 min ago" style, for someone online but idle. */
export function formatActiveAgo(iso: string, now = new Date()): string {
  const mins = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  if (mins < 1) return 'active just now';
  if (mins < 60) return `active ${mins} min ago`;
  const h = Math.floor(mins / 60);
  return `active ${h} hr${h === 1 ? '' : 's'} ago`;
}

/**
 * The one line shown next to a name or on a profile. Never contradictory: an online person
 * never gets a last-seen time; an offline one never gets "active now".
 * Returns null when the viewer may see nothing.
 */
export function presenceLine(v: PresenceView | null | undefined, now = new Date()): string | null {
  if (!v) return null;
  if (v.status === null)
    return v.lastSeenAt ? `Last seen ${formatLastSeen(v.lastSeenAt, now)}` : null;
  if (v.status === 'offline')
    return v.lastSeenAt ? `Offline · Last seen ${formatLastSeen(v.lastSeenAt, now)}` : 'Offline';
  if (v.status === 'available') return v.inCall ? 'In a call' : 'Available now';
  const label = v.inCall ? 'In a call' : PRESENCE_LABEL[v.status];
  return v.activeAt && (v.status === 'away' || v.status === 'brb')
    ? `${label} · ${formatActiveAgo(v.activeAt, now)}`
    : label;
}

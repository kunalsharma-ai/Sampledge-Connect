import { z } from 'zod';
import { avatarSticker, type AvatarStickerInfo } from './avatar-library.js';
import type { AvatarExpression } from './avatar.js';
import type { PresenceView } from './presence.js';

/**
 * Status avatars: your avatar shows how you are right now (Available, In a meeting, On
 * leave…). You pick one (optionally until a time), or let it follow your presence badge.
 * Each one is drawn from a library reaction with the status as its caption, so web and phone
 * draw the same and nothing new is stored but the id. See docs/avatar-studio.md.
 */
export const AVATAR_STATUSES = [
  { id: 'available', label: 'Available', emoji: '🟢', sticker: 'hi' },
  { id: 'busy', label: 'Busy', emoji: '⛔', sticker: 'busy' },
  { id: 'meeting', label: 'In a meeting', emoji: '📅', sticker: 'meeting' },
  { id: 'working', label: 'Working', emoji: '💻', sticker: 'working' },
  { id: 'leave', label: 'On leave', emoji: '🌴', sticker: 'chilling' },
  { id: 'away', label: 'Away', emoji: '☕', sticker: 'coffee-break' },
  { id: 'dnd', label: 'Do not disturb', emoji: '🔕', sticker: 'stop', expression: 'neutral' },
  { id: 'celebrating', label: 'Celebrating', emoji: '🥳', sticker: 'celebrating' },
  { id: 'happy', label: 'Happy', emoji: '😊', sticker: 'happy' },
  { id: 'tired', label: 'Tired', emoji: '😴', sticker: 'sleepy' },
] as const satisfies readonly {
  id: string;
  label: string;
  emoji: string;
  sticker: string;
  expression?: AvatarExpression;
}[];
export type AvatarStatusId = (typeof AVATAR_STATUSES)[number]['id'];
export const AVATAR_STATUS_IDS = AVATAR_STATUSES.map((s) => s.id) as [
  AvatarStatusId,
  ...AvatarStatusId[],
];
export const AvatarStatusIdSchema = z.enum(AVATAR_STATUS_IDS);

/** How long a picked status lasts (null = until you change it). */
export const AVATAR_STATUS_DURATIONS = [
  { id: 'none', label: 'Until I change it', minutes: null },
  { id: '1h', label: '1 hour', minutes: 60 },
  { id: '4h', label: '4 hours', minutes: 240 },
  { id: 'today', label: 'Today', minutes: 'today' },
  { id: 'week', label: 'This week', minutes: 7 * 24 * 60 },
] as const;
export type AvatarStatusDuration = (typeof AVATAR_STATUS_DURATIONS)[number]['id'];

/** When a duration ends, from `now` on the person's own device (today = local midnight). */
export function avatarStatusUntil(d: AvatarStatusDuration, now = new Date()): string | null {
  const m = AVATAR_STATUS_DURATIONS.find((x) => x.id === d)?.minutes ?? null;
  if (m === null) return null;
  if (m === 'today') {
    const end = new Date(now);
    end.setHours(23, 59, 59, 0);
    return end.toISOString();
  }
  return new Date(now.getTime() + m * 60_000).toISOString();
}

/** PUT /v1/avatar-studio/me/status. status null clears it. */
export const SetAvatarStatusSchema = z.object({
  status: AvatarStatusIdSchema.nullable(),
  until: z.iso.datetime().nullable().optional(),
});
export type SetAvatarStatus = z.infer<typeof SetAvatarStatusSchema>;

/** Your own picked status, as stored. */
export interface AvatarStatusChoice {
  id: AvatarStatusId;
  until: string | null;
}

export function avatarStatusInfo(id: string | null | undefined) {
  return AVATAR_STATUSES.find((s) => s.id === id) ?? null;
}

/** A status drawn as a sticker: the library reaction's pose and effect, captioned with the status. */
export function avatarStatusSticker(id: string | null | undefined): AvatarStickerInfo | null {
  const s = avatarStatusInfo(id);
  const base = s ? avatarSticker(s.sticker) : null;
  if (!s || !base) return null;
  return {
    ...base,
    // Its own id, so drawings of it are never mixed up with the reaction it borrows.
    id: `status:${s.id}`,
    caption: s.label,
    ...('expression' in s ? { expression: s.expression } : {}),
  };
}

/** The status a presence badge stands for (offline shows nothing). */
export function presenceAvatarStatus(
  p: Pick<PresenceView, 'status' | 'inCall'> | null | undefined,
): AvatarStatusId | null {
  if (!p?.status) return null;
  if (p.inCall) return 'meeting';
  switch (p.status) {
    case 'available':
      return 'available';
    case 'busy':
      return 'busy';
    case 'dnd':
      return 'dnd';
    case 'away':
    case 'brb':
      return 'away';
    default:
      return null;
  }
}

/**
 * Which status to draw for someone: what they picked wins, then their presence badge if they
 * let their avatar follow it. Both already have their privacy applied by the server.
 */
export function shownAvatarStatus(
  a: { status: AvatarStatusId | null; statusFromPresence: boolean } | null | undefined,
  presence?: Pick<PresenceView, 'status' | 'inCall'> | null,
): AvatarStatusId | null {
  if (!a) return null;
  if (a.status) return a.status;
  return a.statusFromPresence ? presenceAvatarStatus(presence) : null;
}

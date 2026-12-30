/**
 * Game guests (docs/game-guests.md): friends without an account join one game room by its link.
 * They get a name and a seat in that room and nothing else: no directory, no chats, no scores.
 */
import { z } from 'zod';
import {
  gamerNameProblem,
  type HubGame,
  type RoomGuestMessage,
  type RoomView,
} from './games-hub.js';

/** Rooms a guest's page can play: drawing and brain battles need the full app. */
export const guestGameOk = (g: Pick<HubGame, 'room'> | null | undefined): boolean =>
  !!g?.room && !['sketch', 'brainbattle', 'race', 'live'].includes(g.room);

export const GUEST_LINK_HOURS = [1, 6, 24] as const;
export const GuestLinkRequestSchema = z.object({
  hours: z
    .number()
    .refine((n) => (GUEST_LINK_HOURS as readonly number[]).includes(n))
    .default(24),
  /** Make a new link (the old one stops working). */
  renew: z.boolean().default(false),
});
export interface GuestLinkInfo {
  url: string;
  expiresAt: number;
  /** Ready to share. */
  text: string;
}

export const GuestNameSchema = z
  .string()
  .transform((s) => s.replace(/\s+/g, ' ').trim())
  .superRefine((s, ctx) => {
    const problem = gamerNameProblem(s);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });
export const GuestJoinRequestSchema = z.object({ name: GuestNameSchema });
export const GUEST_MESSAGE_MAX = 300;
export const GUEST_CHAT_KEEP = 60;
export const GuestMessageRequestSchema = z.object({
  text: z.string().trim().min(1).max(GUEST_MESSAGE_MAX),
});
/** What a guest may do in the room. Hosting, inviting and removing stay with the host. */
export const GUEST_ACTIONS = ['move', 'tick', 'leave'] as const;
export const GuestActionRequestSchema = z.object({
  action: z.enum(GUEST_ACTIONS),
  move: z.unknown().optional(),
  version: z.number().int().nonnegative().optional(),
});

/** Before joining: what the link is for. */
export interface GuestInvite {
  game: string;
  hostName: string;
  joined: number;
  max: number;
  /** open = you can join; the rest say why not. */
  state: 'open' | 'full' | 'started' | 'ended';
  expiresAt: number;
}
/** The room for a guest: names instead of accounts, only people who are in, never who was asked. */
export type GuestRoomView = RoomView & {
  me: string;
  names: Record<string, string>;
  guestChat: RoomGuestMessage[];
  /** Send it back as `known` to hear only about changes. */
  mark: string;
};
export interface GuestJoined {
  /** The guest's own key for this room (kept in their browser). */
  key: string;
  room: GuestRoomView;
}
export function guestRoomView(
  v: RoomView,
  me: string,
  names: Record<string, string>,
  mark: string,
): GuestRoomView {
  return {
    ...v,
    title: null,
    competition: null,
    members: v.members
      .filter((m) => m.status === 'joined' || v.seats.includes(m.userId))
      .map((m) => ({ ...m, invitedBy: null, seenAt: null, name: names[m.userId] ?? 'Player' })),
    me,
    names,
    guestChat: v.guestChat ?? [],
    mark,
  };
}

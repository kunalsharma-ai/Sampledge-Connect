import { z } from 'zod';

/**
 * Work and Social mode in one chat (docs/messaging.md → Work and Social mode).
 *
 * Work = the chat in the organization. Social = a separate chat between the same people's
 * SampConnect Network identities. The two never share messages, files, settings or members, and
 * the Social side lives outside the organization, so its admins and compliance tools can't
 * reach it.
 */
export const CHAT_MODES = ['work', 'social'] as const;
export type ChatMode = (typeof CHAT_MODES)[number];

/** POST /v1/network/social-side: open (or start) the Social side of a work chat. */
export const OpenSocialSideSchema = z.object({ workConversationId: z.string().min(1).max(64) });

/** GET /v1/network/social-side/:workConversationId (network session). */
export interface SocialSideStatus {
  /** Show the toggle. */
  available: boolean;
  /** The Social chat, when you are already in it. */
  conversationId: string | null;
  /** Groups: people of this group in your network (they are added when you start it). */
  people: number;
  /** Why there is no toggle. Never says who blocked whom. */
  reason?: 'not_connected' | 'off';
}

import { z } from 'zod';

/**
 * Rules shared by the API, the web app and the phone app that keep both sides of a call in
 * step (docs/calls.md → Call lifecycle).
 */

/** Body of POST /v1/calls/:callId/join. Older apps send none. */
export const JoinCallRequestSchema = z.object({
  /**
   * Accepting a ringing call (not rejoining one). Only the first device to accept gets in, so
   * two devices or a double tap never open two sessions.
   */
  answer: z.boolean().optional(),
  /** This tab or phone, so a repeated accept from the same place is not refused. */
  device: z.string().min(1).max(64).optional(),
});
export type JoinCallRequest = z.infer<typeof JoinCallRequestSchema>;

/** Answer of POST /v1/calls/ring-state: whether a notification should keep ringing. */
export const RingStateSchema = z.object({ ringing: z.boolean() });
export type RingState = z.infer<typeof RingStateSchema>;

interface Joined {
  joinedAt?: string | Date | null;
}

/**
 * When two people were first in the call together: talking time counts from here, not from
 * the moment it started ringing. Null while nobody has picked up.
 */
export function callConnectedAt(call: {
  participants: Joined[];
  guests?: Joined[] | null;
}): Date | null {
  const joins = [...call.participants, ...(call.guests ?? [])]
    .filter((p) => p.joinedAt)
    .map((p) => new Date(p.joinedAt!).getTime())
    .sort((a, b) => a - b);
  return joins.length >= 2 ? new Date(joins[1]!) : null;
}

/** Waits between tries of a hang-up, decline or ring confirmation that didn't get through. */
export const CALL_ACTION_RETRY_MS = [400, 1200, 3000, 6000, 10_000] as const;

/**
 * Sends a call action until the server has it. A hang-up or decline lost to a network blip
 * would leave the other person ringing or alone in the call. `isFinal` says an error is the
 * server's answer (call over, not allowed), so trying again is pointless.
 */
export async function sendCallAction<T>(
  send: () => Promise<T>,
  isFinal: (e: unknown) => boolean,
  waits: readonly number[] = CALL_ACTION_RETRY_MS,
): Promise<T | null> {
  for (let i = 0; ; i++) {
    try {
      return await send();
    } catch (e) {
      if (isFinal(e) || i >= waits.length) return null;
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}

import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import type { CallMedia } from './calls.js';

/**
 * In-call controls shared by web and the phone app: what a voice call may send, switching a
 * voice call to video, adding people, hold, the keypad, reactions and moderation.
 *
 * A voice call is audio only. The server's join token for a voice call lets a device publish
 * its microphone and nothing else, so no camera can be turned on until someone switches the
 * call to video (POST /v1/calls/:callId/media), which updates everyone's permission at once.
 */

/** The media sources a device may publish in a call of this kind (LiveKit grant names). */
export function publishSourcesFor(
  media: CallMedia,
): ('camera' | 'microphone' | 'screen_share' | 'screen_share_audio')[] {
  return media === 'audio'
    ? ['microphone']
    : ['camera', 'microphone', 'screen_share', 'screen_share_audio'];
}

/**
 * Everyone joins a call with their camera off, in voice and video calls, on both engines, on
 * web, phone and the guest join page (Kunal, 2026-12-19). People turn it on with the camera
 * button (or the camera toggle on a pre-join screen). Switching a call to video turns on the
 * camera of the person who switched only, because they asked for it.
 */
export const CALL_CAMERA_ON_AT_JOIN = false;

/** POST /v1/calls/:callId/media: switch a voice call to video, or a video call to voice. */
export const SwitchCallMediaRequestSchema = z.object({ media: z.enum(['audio', 'video']) });
export type SwitchCallMediaRequest = z.infer<typeof SwitchCallMediaRequestSchema>;

/** Most people that can be added to a call in one go. */
export const CALL_INVITE_MAX = 20;

/**
 * POST /v1/calls/:callId/invite: ring more people into the call you are in. Members of the
 * conversation are rung again; anyone else is added to this call only (they can join it, not
 * read the conversation).
 */
export const InviteToCallRequestSchema = z.object({
  userIds: z.array(ServerIdSchema).min(1).max(CALL_INVITE_MAX),
});
export type InviteToCallRequest = z.infer<typeof InviteToCallRequestSchema>;

/** POST /v1/calls/:callId/participants/:userId/:action (whoever can end the call for all). */
export const CALL_MODERATION_ACTIONS = ['mute', 'remove'] as const;
export type CallModerationAction = (typeof CALL_MODERATION_ACTIONS)[number];

/**
 * Participant attributes (set by each device on itself, seen by everyone in the room).
 * hold: ISO time this person put the call on hold (empty when not).
 * rec: ISO time this person started recording on their own device (empty when not), so
 *   everyone sees who is recording. Server recordings use the call record instead.
 * hand: raised hand (already used before these controls).
 */
export const CALL_ATTR_HOLD = 'hold';
export const CALL_ATTR_LOCAL_REC = 'rec';
export const CALL_ATTR_HAND = 'hand';

/** Data channel topics. */
export const CALL_DTMF_TOPIC = 'dtmf';
export const CALL_REACTIONS_TOPIC = 'reactions';

/** Keypad keys, in the order they are laid out. */
export const DTMF_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'] as const;
export type DtmfKey = (typeof DTMF_KEYS)[number];
/** Letters under each key, like a phone keypad. */
export const DTMF_LETTERS: Record<DtmfKey, string> = {
  '1': '',
  '2': 'ABC',
  '3': 'DEF',
  '4': 'GHI',
  '5': 'JKL',
  '6': 'MNO',
  '7': 'PQRS',
  '8': 'TUV',
  '9': 'WXYZ',
  '*': '',
  '0': '+',
  '#': '',
};

/** The two standard tones (Hz) a key plays (ITU-T Q.23), low then high. */
export function dtmfFrequencies(key: string): [number, number] | null {
  const rows = [697, 770, 852, 941];
  const cols = [1209, 1336, 1477];
  const i = DTMF_KEYS.indexOf(key as DtmfKey);
  if (i < 0) return null;
  return [rows[Math.floor(i / 3)]!, cols[i % 3]!];
}

export const CallDtmfPacketSchema = z.object({
  key: z.enum(DTMF_KEYS),
  at: z.number().int().nonnegative(),
});
export type CallDtmfPacket = z.infer<typeof CallDtmfPacketSchema>;

/** Quick reactions in a call (they float up over the sender's tile for a few seconds). */
export const CALL_REACTIONS = ['👍', '❤️', '😂', '😮', '👏', '🎉', '🙏', '🔥'] as const;
export const CallReactionPacketSchema = z.object({
  emoji: z.enum(CALL_REACTIONS),
  at: z.number().int().nonnegative(),
});
export type CallReactionPacket = z.infer<typeof CallReactionPacketSchema>;

/** Reads a data packet on one of the topics above; null for anything malformed. */
export function readCallPacket<T>(schema: z.ZodType<T>, payload: Uint8Array): T | null {
  try {
    const r = schema.safeParse(JSON.parse(new TextDecoder().decode(payload)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
export function encodeCallPacket(value: unknown): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(value));
}

/** Layouts of the video call stage. */
export const CALL_LAYOUTS = ['grid', 'speaker', 'sidebar'] as const;
export type CallLayout = (typeof CALL_LAYOUTS)[number];
export const CALL_LAYOUT_LABEL: Record<CallLayout, string> = {
  grid: 'Tiled',
  speaker: 'Spotlight',
  sidebar: 'Sidebar',
};

/** A file name for a recording made on this device, e.g. "SampConnect call 2026-12-10 14-05.webm". */
export function localRecordingName(at: Date, ext: string): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `SampConnect call ${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(
    at.getHours(),
  )}-${p(at.getMinutes())}.${ext}`;
}

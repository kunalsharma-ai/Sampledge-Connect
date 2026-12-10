import { z } from 'zod';

/**
 * SampConnect call sounds: original ringtones and cues, synthesised by
 * scripts/make-ringtones.mjs (no third-party audio). Apps ship them as
 *   web:    /sounds/<id>.mp3
 *   mobile: assets/sounds/<id>.mp3 (and sampconnect_ring.wav as the push notification sound)
 *
 * Each person picks a ringtone per kind of call (voice, video, group voice, group video,
 * business) and a missed-call sound, plus volume, vibration and "mute incoming calls".
 * Saved on the account (GET/PUT /v1/me/call-sounds), so every device rings the same way.
 */
export const RINGTONE_IDS = [
  'signature',
  'aurora',
  'pulse',
  'horizon',
  'crystal',
  'ensemble',
  'constellation',
  'boardroom',
  'classic',
  'lumen',
] as const;
export type RingtoneId = (typeof RINGTONE_IDS)[number];

export const MISSED_SOUND_IDS = ['missed-soft', 'missed-echo', 'missed-droplet'] as const;
export type MissedSoundId = (typeof MISSED_SOUND_IDS)[number];

/** Short cues the call screen plays: ringback while the other side rings, connect and hang up. */
export const CALL_CUE_IDS = ['ringback', 'connected', 'ended'] as const;
export type CallCueId = (typeof CALL_CUE_IDS)[number];

export interface CallSoundInfo {
  id: RingtoneId | MissedSoundId;
  name: string;
  description: string;
}

export const RINGTONES: readonly CallSoundInfo[] = [
  {
    id: 'signature',
    name: 'SampConnect Signature',
    description: 'Our own rising bell motif. The sound of SampConnect.',
  },
  { id: 'aurora', name: 'Aurora', description: 'A warm swell with glass notes climbing over it.' },
  { id: 'pulse', name: 'Pulse', description: 'Bright, rhythmic plucks with a modern beat.' },
  { id: 'horizon', name: 'Horizon', description: 'A rolling marimba melody.' },
  { id: 'crystal', name: 'Crystal', description: 'Cascading glass bells, crisp and clear.' },
  { id: 'ensemble', name: 'Ensemble', description: 'Two voices calling and answering.' },
  {
    id: 'constellation',
    name: 'Constellation',
    description: 'Twinkling arpeggios that move across the room.',
  },
  { id: 'boardroom', name: 'Boardroom', description: 'Composed and discreet, for work calls.' },
  { id: 'classic', name: 'Classic Line', description: 'A clean, modern two-tone ring.' },
  { id: 'lumen', name: 'Lumen', description: 'Gentle kalimba over a soft heartbeat.' },
];

export const MISSED_SOUNDS: readonly CallSoundInfo[] = [
  { id: 'missed-soft', name: 'Soft notice', description: 'Two quiet bells.' },
  { id: 'missed-echo', name: 'Echo', description: 'One glass note that fades away.' },
  { id: 'missed-droplet', name: 'Droplet', description: 'A short, light tap.' },
];

export const RingtoneIdSchema = z.enum(RINGTONE_IDS);
/** `none` plays nothing for that kind of call (it still shows and vibrates). */
const RingChoice = z.union([RingtoneIdSchema, z.literal('none')]);
const MissedChoice = z.union([z.enum(MISSED_SOUND_IDS), z.literal('none')]);

export const CallSoundPrefsSchema = z.object({
  voice: RingChoice.default('signature'),
  video: RingChoice.default('aurora'),
  groupVoice: RingChoice.default('ensemble'),
  groupVideo: RingChoice.default('constellation'),
  /**
   * Calls in your organization's workspace (business). `same` rings with the voice, video or
   * group choice above; pick a tone to tell work calls apart from personal (Network) ones.
   */
  business: z.union([RingChoice, z.literal('same')]).default('same'),
  missed: MissedChoice.default('missed-soft'),
  /** 0..100, applied on top of the device volume. */
  volume: z.number().int().min(0).max(100).default(80),
  vibrate: z.boolean().default(true),
  /** Incoming calls still show (and count as missed if not answered) but make no sound. */
  muteIncoming: z.boolean().default(false),
  /** Play the soft "calling" tone while the other side rings. */
  ringback: z.boolean().default(true),
});
export type CallSoundPrefs = z.infer<typeof CallSoundPrefsSchema>;
export const DEFAULT_CALL_SOUND_PREFS: CallSoundPrefs = CallSoundPrefsSchema.parse({});

/** What kind of incoming call this is, for picking its ringtone. */
export interface RingContext {
  media: 'audio' | 'video';
  /** More than two people were invited (group or channel call). */
  group: boolean;
  /** business: a call in an organization workspace; personal: SampConnect Network. */
  kind: 'business' | 'personal';
}

/** The ringtone to play for a call, or null for silence. */
export function ringtoneFor(prefs: CallSoundPrefs, ctx: RingContext): RingtoneId | null {
  if (prefs.muteIncoming || prefs.volume === 0) return null;
  if (ctx.kind === 'business' && prefs.business !== 'same')
    return prefs.business === 'none' ? null : prefs.business;
  const pick = ctx.group
    ? ctx.media === 'video'
      ? prefs.groupVideo
      : prefs.groupVoice
    : ctx.media === 'video'
      ? prefs.video
      : prefs.voice;
  return pick === 'none' ? null : pick;
}

/** Vibration rhythm for ringing (ms on/off), repeated: a long-short-short "heartbeat". */
export const RING_VIBRATION_PATTERN = [0, 600, 250, 180, 200, 180, 1200] as const;

/** Display name of a sound id. */
export function callSoundName(id: string): string {
  if (id === 'none') return 'None';
  if (id === 'same') return 'Same as personal';
  return [...RINGTONES, ...MISSED_SOUNDS].find((s) => s.id === id)?.name ?? id;
}

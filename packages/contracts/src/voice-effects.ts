import { z } from 'zod';

/**
 * Voice changer in calls (voice and video, one-to-one and group).
 *
 * Everything runs on the speaker's own device with plain digital signal processing: the
 * browser's Web Audio API on web and desktop, and the phone's own audio path (a capture
 * processor inside WebRTC) in the phone app. No AI, no paid service, no third-party library and
 * nothing is uploaded or recorded to change a voice. The other people in the call simply
 * receive the changed microphone sound instead of the original.
 *
 * A setting is seven sliders (what people see) plus a "character" (the fixed colour of a preset,
 * such as the narrow band of a telephone). `voiceDsp()` turns it into the numbers the audio
 * engines use, so web and phone sound the same for the same setting.
 *
 * People's own presets, favourites and recently used effects are saved on their account
 * (GET/PUT /v1/me/voice-effects), so every device has them. The effect itself is chosen per call
 * and always starts as Normal voice.
 */

export const VOICE_CHARACTERS = [
  'none',
  'robot',
  'radio',
  'telephone',
  'alien',
  'cave',
  'helium',
  'monster',
] as const;
export type VoiceCharacter = (typeof VOICE_CHARACTERS)[number];

export const VOICE_SLIDERS = [
  'pitch',
  'depth',
  'echo',
  'distortion',
  'reverb',
  'modulation',
  'intensity',
] as const;
export type VoiceSlider = (typeof VOICE_SLIDERS)[number];

export interface VoiceSliderInfo {
  key: VoiceSlider;
  label: string;
  min: number;
  max: number;
  /** Shown next to the value. */
  unit: string;
  help: string;
}

export const VOICE_SLIDER_INFO: readonly VoiceSliderInfo[] = [
  { key: 'pitch', label: 'Pitch', min: -12, max: 12, unit: 'st', help: 'Lower or higher voice.' },
  {
    key: 'depth',
    label: 'Voice depth',
    min: 0,
    max: 100,
    unit: '%',
    help: 'Heavier, darker tone.',
  },
  { key: 'echo', label: 'Echo', min: 0, max: 100, unit: '%', help: 'Repeats after you speak.' },
  {
    key: 'distortion',
    label: 'Distortion',
    min: 0,
    max: 100,
    unit: '%',
    help: 'Rough, gritty edge.',
  },
  { key: 'reverb', label: 'Reverb', min: 0, max: 100, unit: '%', help: 'Room or hall sound.' },
  {
    key: 'modulation',
    label: 'Modulation',
    min: 0,
    max: 100,
    unit: '%',
    help: 'Robotic, electronic wobble.',
  },
  {
    key: 'intensity',
    label: 'Effect intensity',
    min: 0,
    max: 100,
    unit: '%',
    help: 'How much of the effect others hear. 0 is your normal voice.',
  },
];

const int = (min: number, max: number) =>
  z
    .number()
    .finite()
    .transform((v) => Math.round(Math.min(max, Math.max(min, v))));

export const VoiceEffectSettingsSchema = z.object({
  pitch: int(-12, 12),
  depth: int(0, 100),
  echo: int(0, 100),
  distortion: int(0, 100),
  reverb: int(0, 100),
  modulation: int(0, 100),
  intensity: int(0, 100),
  character: z.enum(VOICE_CHARACTERS).default('none'),
});
export type VoiceEffectSettings = z.output<typeof VoiceEffectSettingsSchema>;

export const VOICE_PRESET_IDS = [
  'normal',
  'deep',
  'high',
  'robot',
  'echo',
  'radio',
  'helium',
  'monster',
  'chipmunk',
  'alien',
  'telephone',
  'cave',
  'distorted',
] as const;
export type VoicePresetId = (typeof VOICE_PRESET_IDS)[number];

export interface VoicePreset {
  id: VoicePresetId;
  name: string;
  description: string;
  /** Emoji shown on the card. */
  emoji: string;
  /** Two colours for the card's gradient. */
  colors: readonly [string, string];
  settings: VoiceEffectSettings;
}

const s = (
  v: Partial<Omit<VoiceEffectSettings, 'intensity'>> & { intensity?: number },
): VoiceEffectSettings => ({
  pitch: 0,
  depth: 0,
  echo: 0,
  distortion: 0,
  reverb: 0,
  modulation: 0,
  intensity: 100,
  character: 'none',
  ...v,
});

export const NORMAL_VOICE: VoiceEffectSettings = s({ intensity: 0 });

export const VOICE_PRESETS: readonly VoicePreset[] = [
  {
    id: 'normal',
    name: 'Normal voice',
    description: 'Your own voice, unchanged.',
    emoji: '🎙️',
    colors: ['#334155', '#1e293b'],
    settings: NORMAL_VOICE,
  },
  {
    id: 'deep',
    name: 'Deep',
    description: 'Deeper and heavier.',
    emoji: '🐻',
    colors: ['#1e3a8a', '#0f172a'],
    settings: s({ pitch: -5, depth: 55 }),
  },
  {
    id: 'high',
    name: 'High-pitched',
    description: 'A lighter, higher voice.',
    emoji: '🎵',
    colors: ['#db2777', '#f472b6'],
    settings: s({ pitch: 5 }),
  },
  {
    id: 'robot',
    name: 'Robot',
    description: 'Metallic, mechanical speech.',
    emoji: '🤖',
    colors: ['#0e7490', '#334155'],
    settings: s({ pitch: -1, modulation: 75, distortion: 12, character: 'robot' }),
  },
  {
    id: 'echo',
    name: 'Echo',
    description: 'Your words repeat back.',
    emoji: '🔁',
    colors: ['#4f46e5', '#7c3aed'],
    settings: s({ echo: 55, intensity: 90 }),
  },
  {
    id: 'radio',
    name: 'Radio',
    description: 'Classic walkie-talkie radio.',
    emoji: '📻',
    colors: ['#b45309', '#78350f'],
    settings: s({ distortion: 28, character: 'radio' }),
  },
  {
    id: 'helium',
    name: 'Helium',
    description: 'A funny, squeaky balloon voice.',
    emoji: '🎈',
    colors: ['#06b6d4', '#a5f3fc'],
    settings: s({ pitch: 8, character: 'helium' }),
  },
  {
    id: 'monster',
    name: 'Monster',
    description: 'Deep, rough and scary.',
    emoji: '👹',
    colors: ['#7f1d1d', '#1c1917'],
    settings: s({ pitch: -9, depth: 80, distortion: 40, reverb: 18, character: 'monster' }),
  },
  {
    id: 'chipmunk',
    name: 'Chipmunk',
    description: 'Tiny, playful and very high.',
    emoji: '🐿️',
    colors: ['#ea580c', '#fbbf24'],
    settings: s({ pitch: 12 }),
  },
  {
    id: 'alien',
    name: 'Alien',
    description: 'Futuristic and electronic.',
    emoji: '👽',
    colors: ['#16a34a', '#14532d'],
    settings: s({ pitch: 3, modulation: 55, reverb: 15, character: 'alien' }),
  },
  {
    id: 'telephone',
    name: 'Telephone',
    description: 'An old landline call.',
    emoji: '☎️',
    colors: ['#475569', '#0f172a'],
    settings: s({ distortion: 10, character: 'telephone' }),
  },
  {
    id: 'cave',
    name: 'Cave',
    description: 'Big, spacious echoes.',
    emoji: '🏔️',
    colors: ['#57534e', '#1c1917'],
    settings: s({ depth: 10, echo: 35, reverb: 70, intensity: 85, character: 'cave' }),
  },
  {
    id: 'distorted',
    name: 'Distorted',
    description: 'A controlled, crunchy distortion.',
    emoji: '⚡',
    colors: ['#a21caf', '#581c87'],
    settings: s({ distortion: 65, intensity: 85 }),
  },
];

export function voicePreset(id: string): VoicePreset | null {
  return VOICE_PRESETS.find((p) => p.id === id) ?? null;
}

/** True when the setting leaves the voice as it is (nothing to process). */
export function isNormalVoice(v: VoiceEffectSettings): boolean {
  if (v.intensity <= 0) return true;
  return (
    v.pitch === 0 &&
    v.depth === 0 &&
    v.echo === 0 &&
    v.distortion === 0 &&
    v.reverb === 0 &&
    v.modulation === 0 &&
    v.character === 'none'
  );
}

/**
 * The numbers both audio engines use (web Web Audio graph, phone native processor).
 * Pure and bounded: echo feedback stays well below 1 so it always dies away, and everything
 * ends in a limiter, so no setting can blast or run away.
 */
export interface VoiceDsp {
  /** Wet amount 0..1 (dry voice is 1 - wet). */
  wet: number;
  /** Playback-rate ratio of the pitch shifter, 0.5..2. */
  pitchRatio: number;
  /** Low-shelf boost at 200 Hz, dB. */
  lowShelfDb: number;
  /** High cut, Hz. */
  lowpassHz: number;
  /** Low cut, Hz. */
  highpassHz: number;
  /** Peak (presence) filter for radio/telephone: centre Hz and gain dB (0 = off). */
  peakHz: number;
  peakDb: number;
  /** Ring modulator: carrier Hz, mix 0..1, and a slow sweep of the carrier (Hz of sweep). */
  ringHz: number;
  ringMix: number;
  ringSweepHz: number;
  /** Short metallic comb: delay seconds and feedback 0..0.7 (0 = off). */
  combDelay: number;
  combFeedback: number;
  /** Soft-clip drive 0..1 (0 = clean). */
  drive: number;
  /** Echo: delay seconds, feedback 0..0.6, mix 0..0.6. */
  echoDelay: number;
  echoFeedback: number;
  echoMix: number;
  /** Reverb: length seconds and mix 0..0.7. */
  reverbSeconds: number;
  reverbMix: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function voiceDsp(raw: VoiceEffectSettings): VoiceDsp {
  const v = VoiceEffectSettingsSchema.parse(raw);
  const c = v.character;
  const depth = v.depth / 100;
  const mod = v.modulation / 100;
  const band: readonly [number, number] | null =
    c === 'telephone' ? [320, 3300] : c === 'radio' ? [450, 3000] : null;
  return {
    wet: isNormalVoice(v) ? 0 : clamp(v.intensity / 100, 0, 1),
    pitchRatio: clamp(2 ** (v.pitch / 12), 0.5, 2),
    lowShelfDb: depth * 9,
    lowpassHz: band ? band[1] : c === 'monster' ? 5000 : Math.round(16000 - depth * 10000),
    highpassHz: band ? band[0] : c === 'helium' ? 260 : 60,
    peakHz: band ? (c === 'radio' ? 1800 : 1400) : 0,
    peakDb: band ? (c === 'radio' ? 6 : 4) : 0,
    ringHz: c === 'robot' ? 55 : c === 'alien' ? 170 : 30,
    ringMix: clamp(mod * 0.9, 0, 0.9),
    ringSweepHz: c === 'alien' ? 60 : 0,
    combDelay: c === 'robot' ? 0.006 : c === 'alien' ? 0.0035 : 0,
    combFeedback: c === 'robot' ? 0.5 * Math.max(mod, 0.3) : c === 'alien' ? 0.35 : 0,
    drive: clamp(v.distortion / 100, 0, 1),
    echoDelay: c === 'cave' ? 0.42 : 0.28,
    echoFeedback: v.echo ? clamp(0.15 + (v.echo / 100) * 0.45, 0, 0.6) : 0,
    echoMix: clamp((v.echo / 100) * 0.6, 0, 0.6),
    reverbSeconds: c === 'cave' ? 3.2 : 1.6,
    reverbMix: clamp((v.reverb / 100) * 0.7, 0, 0.7),
  };
}

// ---------------------------------------------------------------------------------------------
// Saved on the account: own presets, favourites, recently used.

export const VOICE_CUSTOM_MAX = 12;
export const VOICE_FAVOURITES_MAX = 20;
export const VOICE_RECENTS_MAX = 6;
export const VOICE_PRESET_NAME_MAX = 30;

/** Ids of own presets start with `my-`, so they never clash with built-in ids. */
export const VoiceCustomPresetSchema = z.object({
  id: z.string().regex(/^my-[a-z0-9]{4,24}$/),
  name: z
    .string()
    .trim()
    .min(1)
    .max(VOICE_PRESET_NAME_MAX)
    .transform((v) => v.replace(/[\u0000-\u001f<>]/g, '')),
  emoji: z.string().max(16).default('✨'),
  settings: VoiceEffectSettingsSchema,
});
export type VoiceCustomPreset = z.output<typeof VoiceCustomPresetSchema>;

// ---------------------------------------------------------------------------------------------
// Noise cancellation: one choice per person, saved with the voice settings.

/**
 * Off: the microphone as it is (echo cancellation stays on, so no feedback).
 * Standard (default): the device's own noise suppression (browser / phone WebRTC).
 * Strong: Standard plus SampConnect's own spectral noise reducer on the device (no AI, no
 * service), run before any voice effect. Jitsi calls get Off or Standard.
 */
export const NOISE_LEVELS = ['off', 'standard', 'strong'] as const;
export type NoiseLevel = (typeof NOISE_LEVELS)[number];
export const DEFAULT_NOISE_LEVEL: NoiseLevel = 'standard';

export const NOISE_LEVEL_INFO: Record<NoiseLevel, { label: string; hint: string }> = {
  off: { label: 'Off', hint: 'Your microphone as it is. Good for music.' },
  standard: { label: 'Standard', hint: 'Removes light background noise. Recommended.' },
  strong: {
    label: 'Strong',
    hint: 'Also turns down fans, traffic and chatter. Adds about 10 ms of delay.',
  },
};

/** The device's own noise suppression is on for Standard and Strong. */
export const deviceNoiseSuppression = (level: NoiseLevel) => level !== 'off';
/** SampConnect's own noise reducer runs for Strong only. */
export const needsNoiseReducer = (level: NoiseLevel) => level === 'strong';

const presetRef = z.string().regex(/^(my-[a-z0-9]{4,24}|[a-z]{3,16})$/);

export const VoiceEffectPrefsSchema = z
  .object({
    custom: z.array(VoiceCustomPresetSchema).max(VOICE_CUSTOM_MAX).default([]),
    favourites: z.array(presetRef).max(VOICE_FAVOURITES_MAX).default([]),
    recents: z.array(presetRef).max(VOICE_RECENTS_MAX).default([]),
    noise: z.enum(NOISE_LEVELS).catch(DEFAULT_NOISE_LEVEL).default(DEFAULT_NOISE_LEVEL),
  })
  .transform((p) => {
    const known = new Set<string>([...VOICE_PRESET_IDS, ...p.custom.map((c) => c.id)]);
    const ids = new Set<string>();
    const custom = p.custom.filter((c) => (ids.has(c.id) ? false : (ids.add(c.id), true)));
    const keep = (list: string[]) => [...new Set(list)].filter((id) => known.has(id));
    return {
      custom,
      favourites: keep(p.favourites),
      recents: keep(p.recents),
      noise: p.noise,
    };
  });
export type VoiceEffectPrefs = z.output<typeof VoiceEffectPrefsSchema>;

export const DEFAULT_VOICE_EFFECT_PREFS: VoiceEffectPrefs = {
  custom: [],
  favourites: [],
  recents: [],
  noise: DEFAULT_NOISE_LEVEL,
};

/** Puts an effect first in the recently used list (Normal voice is never listed). */
export function pushVoiceRecent(recents: readonly string[], id: string): string[] {
  if (id === 'normal') return [...recents];
  return [id, ...recents.filter((r) => r !== id)].slice(0, VOICE_RECENTS_MAX);
}

/** A fresh id for an own preset. */
export function newVoicePresetId(): string {
  return `my-${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}`;
}

/**
 * Participant attribute set while a voice effect is on, so everyone in the call sees
 * "voice effect" next to that person (nobody is fooled by a changed voice). Empty = off.
 */
export const CALL_ATTR_VOICE_EFFECT = 'voicefx';

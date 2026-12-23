import { z } from 'zod';

/**
 * Voice changer in calls (voice and video, one-to-one and group).
 *
 * Everything runs on the speaker's own device with plain digital signal processing: the
 * browser's audio thread on web and desktop, and the phone's own audio path (a capture
 * processor inside WebRTC) in the phone app. No AI, no paid service, no third-party library and
 * nothing is uploaded or recorded to change a voice. The other people in the call simply
 * receive the changed microphone sound instead of the original.
 *
 * A setting is eight sliders (what people see) plus a "character" (the fixed colour of a preset,
 * such as the narrow band of a telephone or the single note of a robot). `voiceDsp()` turns it into the numbers the audio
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
  'velvet',
  'trailer',
  'studio',
  'honey',
  'hero',
  'whisper',
  'kid',
  'cartoon',
  'grandpa',
  'duck',
  'giant',
  'wobbly',
  'android',
  'synth',
  'commander',
  'hologram',
  'electric',
  'demon',
  'ghost',
  'witch',
  'villain',
  'popstar',
  'harmony',
  'choir',
  'stadium',
  'megaphone',
  'underwater',
  'vintage',
] as const;
export type VoiceCharacter = (typeof VOICE_CHARACTERS)[number];

export const VOICE_SLIDERS = [
  'pitch',
  'size',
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
    key: 'size',
    label: 'Speaker size',
    min: -6,
    max: 6,
    unit: 'st',
    help: 'Tiny creature to giant, at the same pitch.',
  },
  {
    key: 'depth',
    label: 'Warmth',
    min: 0,
    max: 100,
    unit: '%',
    help: 'More bass, a fuller tone.',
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
    help: 'Metallic, electronic wobble.',
  },
  {
    key: 'intensity',
    label: 'Effect intensity',
    min: 0,
    max: 100,
    unit: '%',
    help: 'How strong the effect is. 0 is your normal voice.',
  },
];

const int = (min: number, max: number) =>
  z
    .number()
    .finite()
    .transform((v) => Math.round(Math.min(max, Math.max(min, v))));

export const VoiceEffectSettingsSchema = z.object({
  pitch: int(-12, 12),
  /** Added later than the rest: presets saved before it read as 0 (own size). */
  size: int(-6, 6).default(0),
  depth: int(0, 100),
  echo: int(0, 100),
  distortion: int(0, 100),
  reverb: int(0, 100),
  modulation: int(0, 100),
  intensity: int(0, 100),
  character: z.enum(VOICE_CHARACTERS).default('none'),
});
export type VoiceEffectSettings = z.output<typeof VoiceEffectSettingsSchema>;

/** Built-in voices are grouped, so people find one by the feeling they want. */
export const VOICE_GROUPS = [
  { id: 'smooth', name: 'Smooth', hint: 'Attractive, natural-sounding voices' },
  { id: 'fun', name: 'Fun', hint: 'Characters that make people laugh' },
  { id: 'scifi', name: 'Robots', hint: 'Robots and space' },
  { id: 'scary', name: 'Scary', hint: 'Spooky and dark' },
  { id: 'music', name: 'Music', hint: 'Auto-tune, harmony and choir' },
  { id: 'places', name: 'Places', hint: 'Stadiums, radios and gadgets' },
] as const;
export type VoiceGroupId = (typeof VOICE_GROUPS)[number]['id'];

export interface VoicePreset {
  id: string;
  name: string;
  description: string;
  /** null = Normal voice, always shown first. */
  group: VoiceGroupId | null;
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
  size: 0,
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

const v = (
  id: string,
  group: VoiceGroupId | null,
  emoji: string,
  name: string,
  description: string,
  colors: readonly [string, string],
  settings: VoiceEffectSettings,
): VoicePreset => ({ id, group, emoji, name, description, colors, settings });

/**
 * The built-in voices. Ids are saved in people's favourites and recents: never reuse or rename
 * one. scripts/render-voice-previews.mjs makes the "hear it" clips from this list.
 */
export const VOICE_PRESETS: readonly VoicePreset[] = [
  v(
    'normal',
    null,
    '🎙️',
    'Normal voice',
    'Your own voice, unchanged.',
    ['#334155', '#1e293b'],
    NORMAL_VOICE,
  ),

  // ---- smooth ----
  v(
    'velvet',
    'smooth',
    '🍷',
    'Velvet',
    'Warm, deep and close, like late-night radio.',
    ['#7f1d1d', '#3b0764'],
    s({ pitch: -3, size: 2, depth: 55, character: 'velvet' }),
  ),
  v(
    'deep',
    'smooth',
    '🕶️',
    'Deep Boss',
    'Low, calm and in charge.',
    ['#1e3a8a', '#0f172a'],
    s({ pitch: -5, size: 2, depth: 25 }),
  ),
  v(
    'trailer',
    'smooth',
    '🎬',
    'Movie Trailer',
    '“In a world…” Huge and dramatic.',
    ['#b91c1c', '#111827'],
    s({ pitch: -5, size: 2, depth: 45, reverb: 16, character: 'trailer' }),
  ),
  v(
    'studio',
    'smooth',
    '🎧',
    'Studio Host',
    'Your voice, polished like a podcast.',
    ['#0f766e', '#134e4a'],
    s({ depth: 35, character: 'studio' }),
  ),
  v(
    'honey',
    'smooth',
    '🍯',
    'Honey',
    'Sweet, soft and higher.',
    ['#d97706', '#f59e0b'],
    s({ pitch: 3, size: -2, reverb: 8, character: 'honey' }),
  ),
  v(
    'high',
    'smooth',
    '💎',
    'Crystal',
    'Bright, light and clear.',
    ['#db2777', '#f472b6'],
    s({ pitch: 6, size: -1 }),
  ),
  v(
    'hero',
    'smooth',
    '🦸',
    'Superhero',
    'Bold and powerful.',
    ['#1d4ed8', '#dc2626'],
    s({ pitch: -3, size: 1, depth: 35, reverb: 8, character: 'hero' }),
  ),
  v(
    'whisper',
    'smooth',
    '🤫',
    'Secret Whisper',
    'A soft whisper, close to the ear.',
    ['#6d28d9', '#312e81'],
    s({ character: 'whisper' }),
  ),
  // ---- fun ----
  v(
    'chipmunk',
    'fun',
    '🐿️',
    'Chipmunk',
    'Tiny, fast and very high.',
    ['#ea580c', '#fbbf24'],
    s({ pitch: 12, size: -5 }),
  ),
  v(
    'helium',
    'fun',
    '🎈',
    'Helium',
    'Squeaky, like after a party balloon.',
    ['#06b6d4', '#a5f3fc'],
    s({ pitch: 4, size: -5, character: 'helium' }),
  ),
  v(
    'kid',
    'fun',
    '🧒',
    'Little Kid',
    'A cheerful small child.',
    ['#16a34a', '#86efac'],
    s({ pitch: 9, size: -4, character: 'kid' }),
  ),
  v(
    'cartoon',
    'fun',
    '🌟',
    'Cartoon Star',
    'Bouncy and animated.',
    ['#e11d48', '#fb923c'],
    s({ pitch: 9, size: -1, character: 'cartoon' }),
  ),
  v(
    'grandpa',
    'fun',
    '👴',
    'Grandpa',
    'Shaky, old and wise.',
    ['#78716c', '#44403c'],
    s({ pitch: 2, size: 1, distortion: 4, character: 'grandpa' }),
  ),
  v(
    'duck',
    'fun',
    '🦆',
    'Cartoon Duck',
    'Quacky and cheeky.',
    ['#ca8a04', '#fde047'],
    s({ pitch: 5, size: -3, modulation: 40, distortion: 12, character: 'duck' }),
  ),
  v(
    'giant',
    'fun',
    '🗿',
    'Giant',
    'Slow, huge and heavy.',
    ['#57534e', '#292524'],
    s({ pitch: -7, size: 2, depth: 25, reverb: 14, character: 'giant' }),
  ),
  v(
    'wobbly',
    'fun',
    '🎢',
    'Rollercoaster',
    'Your voice swoops up and down.',
    ['#c026d3', '#7c3aed'],
    s({ character: 'wobbly' }),
  ),
  // ---- scifi ----
  v(
    'robot',
    'scifi',
    '🤖',
    'Robot',
    'One flat metal note.',
    ['#0e7490', '#334155'],
    s({ distortion: 6, character: 'robot' }),
  ),
  v(
    'android',
    'scifi',
    '💠',
    'Smart Assistant',
    'A smooth talking computer.',
    ['#0ea5e9', '#6366f1'],
    s({ size: -1, character: 'android' }),
  ),
  v(
    'synth',
    'scifi',
    '🎹',
    'Synth Band',
    'You speak in glowing chords.',
    ['#7c3aed', '#ec4899'],
    s({ reverb: 12, character: 'synth' }),
  ),
  v(
    'alien',
    'scifi',
    '👽',
    'Alien',
    'Not from this planet.',
    ['#16a34a', '#14532d'],
    s({ pitch: 5, size: -3, modulation: 30, reverb: 14, character: 'alien' }),
  ),
  v(
    'commander',
    'scifi',
    '🚀',
    'Space Commander',
    'Orders from mission control.',
    ['#1e40af', '#0b1120'],
    s({ pitch: -2, distortion: 10, echo: 12, character: 'commander' }),
  ),
  v(
    'hologram',
    'scifi',
    '🔷',
    'Hologram',
    'Flickering and see-through.',
    ['#0891b2', '#22d3ee'],
    s({ pitch: 2, modulation: 45, reverb: 16, character: 'hologram' }),
  ),
  v(
    'distorted',
    'scifi',
    '⚡',
    'Electric',
    'Crackling with power.',
    ['#a21caf', '#581c87'],
    s({ distortion: 45, modulation: 38, character: 'electric' }),
  ),
  // ---- scary ----
  v(
    'monster',
    'scary',
    '👹',
    'Monster',
    'Deep, rough and hungry.',
    ['#7f1d1d', '#1c1917'],
    s({ pitch: -6, size: 2, depth: 25, distortion: 14, reverb: 6, character: 'monster' }),
  ),
  v(
    'demon',
    'scary',
    '😈',
    'Dark Lord',
    'Three voices from below.',
    ['#991b1b', '#020617'],
    s({ pitch: -3, size: 1, depth: 10, distortion: 5, reverb: 24, character: 'demon' }),
  ),
  v(
    'ghost',
    'scary',
    '👻',
    'Ghost',
    'A breath from an empty house.',
    ['#64748b', '#cbd5e1'],
    s({ echo: 16, reverb: 38, size: -1, character: 'ghost' }),
  ),
  v(
    'witch',
    'scary',
    '🧙',
    'Witch',
    'Cackling and crooked.',
    ['#4d7c0f', '#3b0764'],
    s({ pitch: 6, size: -1, distortion: 14, reverb: 12, character: 'witch' }),
  ),
  v(
    'villain',
    'scary',
    '🎭',
    'Masked Villain',
    'Calm words behind a mask.',
    ['#1f2937', '#450a0a'],
    s({ pitch: -3, size: 1, depth: 10, distortion: 5, reverb: 5, character: 'villain' }),
  ),
  // ---- music ----
  v(
    'popstar',
    'music',
    '🎤',
    'Pop Star',
    'Auto-tune: every word becomes a note.',
    ['#ec4899', '#8b5cf6'],
    s({ echo: 12, reverb: 20, character: 'popstar' }),
  ),
  v(
    'harmony',
    'music',
    '🎶',
    'Trio',
    'You, singing in three-part harmony.',
    ['#2563eb', '#10b981'],
    s({ reverb: 20, character: 'harmony' }),
  ),
  v(
    'choir',
    'music',
    '⛪',
    'Choir',
    'A whole choir says it with you.',
    ['#b45309', '#fef3c7'],
    s({ reverb: 42, character: 'choir' }),
  ),
  // ---- places ----
  v(
    'stadium',
    'places',
    '🏟️',
    'Stadium',
    'The announcer at the big match.',
    ['#15803d', '#1e3a8a'],
    s({ pitch: -1, depth: 20, echo: 26, reverb: 26, distortion: 4, character: 'stadium' }),
  ),
  v(
    'cave',
    'places',
    '🏔️',
    'Cave',
    'Deep, spacious echoes.',
    ['#57534e', '#1c1917'],
    s({ depth: 5, echo: 18, reverb: 48, character: 'cave' }),
  ),
  v(
    'echo',
    'places',
    '🔁',
    'Echo',
    'Your words come back.',
    ['#4f46e5', '#7c3aed'],
    s({ echo: 34 }),
  ),
  v(
    'radio',
    'places',
    '📻',
    'Walkie-Talkie',
    'Over and out.',
    ['#b45309', '#78350f'],
    s({ distortion: 26, character: 'radio' }),
  ),
  v(
    'telephone',
    'places',
    '☎️',
    'Old Phone',
    'A landline from the past.',
    ['#475569', '#0f172a'],
    s({ distortion: 8, character: 'telephone' }),
  ),
  v(
    'megaphone',
    'places',
    '📢',
    'Megaphone',
    'Attention, everyone!',
    ['#dc2626', '#f97316'],
    s({ distortion: 28, echo: 10, character: 'megaphone' }),
  ),
  v(
    'underwater',
    'places',
    '🌊',
    'Underwater',
    'Bubbling from the deep sea.',
    ['#0369a1', '#0c4a6e'],
    s({ reverb: 18, character: 'underwater' }),
  ),
  v(
    'vintage',
    'places',
    '🎞️',
    '1930s Radio',
    'A black-and-white broadcast.',
    ['#a16207', '#292524'],
    s({ pitch: 1, distortion: 14, modulation: 12, reverb: 10, character: 'vintage' }),
  ),
];

export function voicePreset(id: string): VoicePreset | null {
  return VOICE_PRESETS.find((p) => p.id === id) ?? null;
}

/** True when the setting leaves the voice as it is (nothing to process). */
export function isNormalVoice(v: VoiceEffectSettings): boolean {
  if (v.intensity <= 0) return true;
  return (
    v.pitch === 0 &&
    v.size === 0 &&
    v.depth === 0 &&
    v.echo === 0 &&
    v.distortion === 0 &&
    v.reverb === 0 &&
    v.modulation === 0 &&
    v.character === 'none'
  );
}

/** How the pitch engine lays the voice down again. */
export const VOICE_PITCH_MODES = { shift: 0, fixed: 1, tune: 2, whisper: 3 } as const;

/**
 * The numbers both audio engines use (web AudioWorklet, phone native processor).
 * Pure and bounded: echo feedback stays well below 1 so it always dies away, and everything
 * ends in a limiter, so no setting can blast or run away.
 */
export interface VoiceDsp {
  /** 1 = the effect is on, 0 = normal voice. (Never a mix: two voices at once sound blurry.) */
  wet: number;
  /** Pitch of the voice against the original. */
  pitchRatio: number;
  /** Size of the speaker: above 1 smaller and brighter, below 1 bigger and darker. */
  formantRatio: number;
  /** VOICE_PITCH_MODES. */
  pitchMode: number;
  /** The one note of a robot (mode fixed), Hz. */
  fixedHz: number;
  /** Shake of the pitch: times per second and semitones. */
  vibratoHz: number;
  vibratoDepth: number;
  /** Two more voices on top (0 gain = off), as a ratio of the main one. */
  layer2Ratio: number;
  layer2Gain: number;
  layer3Ratio: number;
  layer3Gain: number;
  /** Shelves at 200 Hz and 3.5 kHz, dB. */
  lowShelfDb: number;
  highShelfDb: number;
  /** High cut and low cut, Hz. */
  lowpassHz: number;
  highpassHz: number;
  /** Peak filter: centre Hz (0 = off) and gain dB. */
  peakHz: number;
  peakDb: number;
  /** Ring modulator: carrier Hz, mix 0..1, and a slow sweep of the carrier (Hz of sweep). */
  ringHz: number;
  ringMix: number;
  ringSweepHz: number;
  /** Short metallic comb: delay seconds and feedback 0..0.65 (0 = off). */
  combDelay: number;
  combFeedback: number;
  chorusMix: number;
  /** Soft-clip drive 0..1 (0 = clean). */
  drive: number;
  /** Evens out loud and quiet words, like a radio studio, 0..1. */
  compress: number;
  /** Echo: delay seconds, feedback 0..0.6, mix 0..0.6. */
  echoDelay: number;
  echoFeedback: number;
  echoMix: number;
  /** Reverb: length seconds and mix 0..0.7. */
  reverbSeconds: number;
  reverbMix: number;
}

const st = (semitones: number) => 2 ** (semitones / 12);
const { fixed, tune, whisper } = VOICE_PITCH_MODES;

/** What a character adds that no slider shows: its own colour. */
const CHARACTERS: Record<VoiceCharacter, Partial<VoiceDsp>> = {
  none: { echoDelay: 0.42 },
  velvet: { highShelfDb: 3, peakHz: 2600, peakDb: 2, compress: 0.6 },
  trailer: { highShelfDb: 6, peakHz: 2400, peakDb: 4, compress: 1, reverbSeconds: 1.8 },
  studio: { highpassHz: 90, highShelfDb: 5, peakHz: 3000, peakDb: 4, compress: 0.9 },
  honey: { highShelfDb: 3, chorusMix: 0.22, compress: 0.5, reverbSeconds: 1.2 },
  hero: {
    layer2Ratio: st(0.18),
    layer2Gain: 0.6,
    highShelfDb: 3,
    peakHz: 2800,
    peakDb: 3,
    compress: 0.7,
  },
  whisper: { pitchMode: whisper, highpassHz: 220, highShelfDb: 3, compress: 0.8 },
  helium: { highpassHz: 240, highShelfDb: 2 },
  kid: { highShelfDb: 2, vibratoHz: 3, vibratoDepth: 0.25 },
  cartoon: { peakHz: 2200, peakDb: 5, highpassHz: 220, vibratoHz: 6, vibratoDepth: 0.5 },
  grandpa: {
    highpassHz: 180,
    lowpassHz: 5200,
    peakHz: 1300,
    peakDb: 5,
    vibratoHz: 5.2,
    vibratoDepth: 1.1,
  },
  duck: {
    peakHz: 1900,
    peakDb: 13,
    highpassHz: 450,
    ringHz: 62,
    combDelay: 0.0011,
    combFeedback: 0.5,
  },
  giant: { peakHz: 2300, peakDb: 5, highShelfDb: 5, compress: 0.5, reverbSeconds: 1.4 },
  wobbly: { vibratoHz: 0.8, vibratoDepth: 5 },
  robot: {
    pitchMode: fixed,
    fixedHz: 98,
    combDelay: 0.0051,
    combFeedback: 0.35,
    peakHz: 1800,
    peakDb: 3,
  },
  android: { pitchMode: fixed, fixedHz: 208, chorusMix: 0.35, highShelfDb: 4, compress: 0.5 },
  synth: {
    pitchMode: fixed,
    fixedHz: 130.8,
    layer2Ratio: st(4),
    layer2Gain: 0.8,
    layer3Ratio: st(7),
    layer3Gain: 0.8,
    chorusMix: 0.3,
    highShelfDb: 4,
  },
  alien: {
    vibratoHz: 7.5,
    vibratoDepth: 1.6,
    ringHz: 170,
    ringSweepHz: 60,
    combDelay: 0.0035,
    combFeedback: 0.3,
  },
  commander: {
    highpassHz: 280,
    lowpassHz: 4200,
    peakHz: 1700,
    peakDb: 5,
    combDelay: 0.0023,
    combFeedback: 0.25,
    echoDelay: 0.13,
    compress: 0.8,
  },
  hologram: {
    ringHz: 13,
    chorusMix: 0.6,
    highpassHz: 200,
    highShelfDb: 6,
    combDelay: 0.008,
    combFeedback: 0.3,
  },
  electric: { ringHz: 45, highpassHz: 150, peakHz: 2500, peakDb: 4 },
  monster: {
    layer2Ratio: 0.5,
    layer2Gain: 0.4,
    ringHz: 38,
    peakHz: 2300,
    peakDb: 7,
    highShelfDb: 5,
    compress: 0.6,
  },
  demon: {
    layer2Ratio: 0.5,
    layer2Gain: 0.6,
    layer3Ratio: 0.75,
    layer3Gain: 0.35,
    peakHz: 2500,
    peakDb: 4,
    highShelfDb: 5,
    reverbSeconds: 2.6,
    compress: 0.6,
  },
  ghost: {
    pitchMode: whisper,
    highpassHz: 260,
    echoDelay: 0.36,
    reverbSeconds: 3.4,
    vibratoHz: 0.4,
  },
  witch: { highpassHz: 300, peakHz: 2600, peakDb: 8, vibratoHz: 8.5, vibratoDepth: 1.2 },
  villain: {
    peakHz: 480,
    peakDb: 5,
    lowpassHz: 5200,
    combDelay: 0.0026,
    combFeedback: 0.4,
    highShelfDb: 3,
    compress: 0.8,
  },
  popstar: {
    pitchMode: tune,
    highShelfDb: 5,
    highpassHz: 110,
    compress: 0.9,
    chorusMix: 0.15,
    echoDelay: 0.25,
    reverbSeconds: 1.8,
  },
  harmony: {
    pitchMode: tune,
    layer2Ratio: st(4),
    layer2Gain: 0.75,
    layer3Ratio: st(7),
    layer3Gain: 0.7,
    highShelfDb: 3,
    compress: 0.5,
  },
  choir: {
    layer2Ratio: st(12),
    layer2Gain: 0.6,
    layer3Ratio: st(-12),
    layer3Gain: 0.8,
    vibratoHz: 4.5,
    vibratoDepth: 0.35,
    chorusMix: 0.5,
    reverbSeconds: 3.4,
  },
  stadium: {
    highpassHz: 160,
    peakHz: 2200,
    peakDb: 5,
    compress: 1,
    echoDelay: 0.19,
    reverbSeconds: 2.4,
  },
  cave: { echoDelay: 0.42, reverbSeconds: 3.6 },
  radio: { highpassHz: 480, lowpassHz: 2900, peakHz: 1800, peakDb: 7, compress: 0.9 },
  telephone: { highpassHz: 320, lowpassHz: 3300, peakHz: 1400, peakDb: 4 },
  megaphone: {
    highpassHz: 550,
    lowpassHz: 4500,
    peakHz: 2000,
    peakDb: 11,
    compress: 1,
    echoDelay: 0.09,
  },
  underwater: { lowpassHz: 1300, chorusMix: 0.6, vibratoHz: 1.6, vibratoDepth: 0.7 },
  vintage: {
    highpassHz: 260,
    lowpassHz: 3900,
    peakHz: 1000,
    peakDb: 7,
    ringHz: 1.6,
    compress: 0.7,
    reverbSeconds: 0.8,
  },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function voiceDsp(raw: VoiceEffectSettings): VoiceDsp {
  const v = VoiceEffectSettingsSchema.parse(raw);
  const c = CHARACTERS[v.character];
  // Intensity turns every part of the effect down together, instead of mixing the changed voice
  // with the original one (two voices at once is what made the old effects hard to follow).
  const on = isNormalVoice(v) ? 0 : clamp(v.intensity / 100, 0, 1);
  const part = (n: number | undefined) => (n ?? 0) * on;
  /** A filter edge moves from "hears everything" to its place. */
  const edge = (open: number, hz: number | undefined) =>
    hz === undefined ? open : open * (hz / open) ** on;
  const depth = (v.depth / 100) * on;
  const mod = (v.modulation / 100) * on;
  return {
    wet: on > 0 ? 1 : 0,
    pitchRatio: clamp(st(v.pitch * on), 0.4, 2.5),
    formantRatio: clamp(st(-v.size * on), 0.6, 1.7),
    pitchMode: on > 0 ? (c.pitchMode ?? VOICE_PITCH_MODES.shift) : VOICE_PITCH_MODES.shift,
    // The pitch slider moves a robot's note too.
    fixedHz: clamp((c.fixedHz ?? 110) * st(v.pitch), 60, 500),
    vibratoHz: c.vibratoHz ?? 0,
    vibratoDepth: part(c.vibratoDepth),
    layer2Ratio: c.layer2Ratio ?? 1,
    layer2Gain: part(c.layer2Gain),
    layer3Ratio: c.layer3Ratio ?? 1,
    layer3Gain: part(c.layer3Gain),
    lowShelfDb: depth * 9,
    highShelfDb: part(c.highShelfDb),
    lowpassHz: Math.round(Math.min(edge(18000, c.lowpassHz), 18000 - depth * 6000)),
    highpassHz: Math.round(edge(60, c.highpassHz)),
    peakHz: c.peakHz ?? 0,
    peakDb: part(c.peakDb),
    ringHz: c.ringHz ?? 30,
    ringMix: clamp(mod * 0.9, 0, 0.9),
    ringSweepHz: c.ringSweepHz ?? 0,
    combDelay: c.combDelay ?? 0,
    combFeedback: part(c.combFeedback),
    chorusMix: part(c.chorusMix),
    drive: clamp((v.distortion / 100) * on, 0, 1),
    compress: part(c.compress),
    echoDelay: c.echoDelay ?? 0.28,
    echoFeedback: v.echo ? clamp((0.1 + (v.echo / 100) * 0.45) * on, 0, 0.6) : 0,
    echoMix: clamp((v.echo / 100) * 0.6 * on, 0, 0.6),
    reverbSeconds: c.reverbSeconds ?? 1.6,
    reverbMix: clamp((v.reverb / 100) * 0.7 * on, 0, 0.7),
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
 * High (saved as `strong`): Standard plus SampConnect's own noise reducer on the device (no AI, no
 * service), run before any voice effect: it also removes key presses, knocks and people talking
 * behind you, and goes almost silent between your words.
 */
export const NOISE_LEVELS = ['off', 'standard', 'strong'] as const;
export type NoiseLevel = (typeof NOISE_LEVELS)[number];
export const DEFAULT_NOISE_LEVEL: NoiseLevel = 'standard';

export const NOISE_LEVEL_INFO: Record<NoiseLevel, { label: string; hint: string }> = {
  off: { label: 'Off', hint: 'Your microphone as it is. Good for music.' },
  standard: { label: 'Standard', hint: 'Removes light background noise. Recommended.' },
  strong: {
    label: 'High',
    hint: 'Cuts the background: fans, keyboards, traffic and people behind you. Only your voice gets through.',
  },
};

/** The device's own noise suppression is on for Standard and High. */
export const deviceNoiseSuppression = (level: NoiseLevel) => level !== 'off';
/** SampConnect's own noise reducer runs for High only. */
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
    const known = new Set<string>([
      ...VOICE_PRESETS.map((v) => v.id),
      ...p.custom.map((c) => c.id),
    ]);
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

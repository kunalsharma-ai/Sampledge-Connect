import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VOICE_EFFECT_PREFS,
  NORMAL_VOICE,
  VOICE_PRESETS,
  VOICE_GROUPS,
  VOICE_RECENTS_MAX,
  VoiceEffectPrefsSchema,
  NOISE_LEVELS,
  deviceNoiseSuppression,
  needsNoiseReducer,
  VoiceEffectSettingsSchema,
  isNormalVoice,
  newVoicePresetId,
  pushVoiceRecent,
  voiceDsp,
} from './voice-effects.js';

describe('voice presets', () => {
  it('has many voices in every group, each once, Normal first', () => {
    const ids = VOICE_PRESETS.map((p) => p.id);
    expect(ids[0]).toBe('normal');
    expect(VOICE_PRESETS.length).toBeGreaterThanOrEqual(35);
    for (const key of ['id', 'name', 'emoji', 'description'] as const)
      expect(new Set(VOICE_PRESETS.map((p) => p[key])).size, key).toBe(VOICE_PRESETS.length);
    for (const g of VOICE_GROUPS)
      expect(VOICE_PRESETS.filter((p) => p.group === g.id).length, g.id).toBeGreaterThanOrEqual(3);
    // The label travels as a participant attribute of at most 40 characters.
    for (const p of VOICE_PRESETS) expect(p.name.length).toBeLessThanOrEqual(20);
  });

  it('keeps the ids saved in favourites and recents since the first version', () => {
    const ids = VOICE_PRESETS.map((p) => p.id);
    for (const id of 'normal deep high robot echo radio helium monster chipmunk alien telephone cave distorted'.split(
      ' ',
    ))
      expect(ids).toContain(id);
    const all = ids.filter((id) => id !== 'normal');
    expect(VoiceEffectPrefsSchema.parse({ favourites: all.slice(0, 20) }).favourites).toEqual(
      all.slice(0, 20),
    );
  });

  it('no two voices have the same numbers', () => {
    const sounds = VOICE_PRESETS.map((p) => JSON.stringify(voiceDsp(p.settings)));
    expect(new Set(sounds).size).toBe(sounds.length);
  });

  it('intensity turns the whole effect down and never mixes in a second voice', () => {
    const monster = VOICE_PRESETS.find((p) => p.id === 'monster')!.settings;
    const half = voiceDsp({ ...monster, intensity: 50 });
    const full = voiceDsp(monster);
    expect(half.wet).toBe(1);
    expect(half.pitchRatio).toBeGreaterThan(full.pitchRatio);
    expect(half.pitchRatio).toBeLessThan(1);
    expect(half.drive).toBeCloseTo(full.drive / 2);
    expect(voiceDsp({ ...monster, intensity: 0 }).wet).toBe(0);
  });

  it('reads presets saved before "Speaker size" existed', () => {
    const { size: _size, ...old } = { ...NORMAL_VOICE, pitch: 4, intensity: 80 };
    expect(VoiceEffectSettingsSchema.parse(old).size).toBe(0);
  });

  it('every preset other than Normal changes the voice; Normal does not', () => {
    for (const p of VOICE_PRESETS) {
      expect(isNormalVoice(p.settings)).toBe(p.id === 'normal');
      expect(VoiceEffectSettingsSchema.parse(p.settings)).toEqual(p.settings);
    }
    expect(voiceDsp(NORMAL_VOICE).wet).toBe(0);
  });

  it('pitch goes the right way', () => {
    const r = (id: string) => voiceDsp(VOICE_PRESETS.find((p) => p.id === id)!.settings).pitchRatio;
    expect(r('deep')).toBeLessThan(1);
    expect(r('giant')).toBeLessThan(r('deep'));
    expect(r('high')).toBeGreaterThan(1);
    expect(r('chipmunk')).toBeCloseTo(2);
    // Helium changes the size of the voice more than its pitch.
    const f = (id: string) =>
      voiceDsp(VOICE_PRESETS.find((p) => p.id === id)!.settings).formantRatio;
    expect(f('helium')).toBeGreaterThan(f('high'));
    expect(f('giant')).toBeLessThan(1);
  });

  it('keeps every engine number in a safe range for any slider values', () => {
    for (let i = 0; i < 300; i++) {
      const v = VoiceEffectSettingsSchema.parse({
        pitch: Math.random() * 60 - 30,
        depth: Math.random() * 300 - 100,
        echo: Math.random() * 300 - 100,
        distortion: Math.random() * 300 - 100,
        reverb: Math.random() * 300 - 100,
        modulation: Math.random() * 300 - 100,
        intensity: Math.random() * 300 - 100,
        character: 'robot',
      });
      const d = voiceDsp(v);
      expect(d.pitchRatio).toBeGreaterThanOrEqual(0.4);
      expect(d.pitchRatio).toBeLessThanOrEqual(2.5);
      expect(d.echoFeedback).toBeLessThanOrEqual(0.6);
      expect(d.combFeedback).toBeLessThan(0.7);
      expect(d.wet).toBeGreaterThanOrEqual(0);
      expect(d.wet).toBeLessThanOrEqual(1);
      expect(d.reverbMix).toBeLessThanOrEqual(0.7);
    }
  });

  it('telephone and radio are band-limited', () => {
    const t = voiceDsp(VOICE_PRESETS.find((p) => p.id === 'telephone')!.settings);
    expect(t.highpassHz).toBeGreaterThan(250);
    expect(t.lowpassHz).toBeLessThan(3500);
  });
});

describe('voice effect preferences', () => {
  it('drops duplicates and favourites/recents that point at nothing', () => {
    const p = VoiceEffectPrefsSchema.parse({
      custom: [
        {
          id: 'my-abc123',
          name: '  Studio  ',
          settings: { ...NORMAL_VOICE, pitch: 3, intensity: 80 },
        },
        { id: 'my-abc123', name: 'Copy', settings: NORMAL_VOICE },
      ],
      favourites: ['robot', 'robot', 'my-abc123', 'my-gone99', 'nothing'],
      recents: ['cave', 'my-abc123'],
    });
    expect(p.custom).toHaveLength(1);
    expect(p.custom[0]!.name).toBe('Studio');
    expect(p.favourites).toEqual(['robot', 'my-abc123']);
    expect(p.recents).toEqual(['cave', 'my-abc123']);
    expect(VoiceEffectPrefsSchema.parse({})).toEqual(DEFAULT_VOICE_EFFECT_PREFS);
  });

  it('refuses bad ids and names', () => {
    expect(
      VoiceEffectPrefsSchema.safeParse({
        custom: [{ id: 'robot', name: 'x', settings: NORMAL_VOICE }],
      }).success,
    ).toBe(false);
    expect(
      VoiceEffectPrefsSchema.safeParse({
        custom: [{ id: newVoicePresetId(), name: '', settings: NORMAL_VOICE }],
      }).success,
    ).toBe(false);
  });

  it('keeps the noise cancellation choice, Standard by default and for unknown values', () => {
    expect(DEFAULT_VOICE_EFFECT_PREFS.noise).toBe('standard');
    expect(VoiceEffectPrefsSchema.parse({ noise: 'strong' }).noise).toBe('strong');
    expect(VoiceEffectPrefsSchema.parse({ noise: 'off' }).noise).toBe('off');
    expect(VoiceEffectPrefsSchema.parse({ noise: 'max' }).noise).toBe('standard');
    // Saved before noise cancellation existed: Standard.
    expect(VoiceEffectPrefsSchema.parse({ custom: [], recents: [] }).noise).toBe('standard');
    expect(NOISE_LEVELS.filter(deviceNoiseSuppression)).toEqual(['standard', 'strong']);
    expect(NOISE_LEVELS.filter(needsNoiseReducer)).toEqual(['strong']);
  });

  it('keeps recents short, newest first, without Normal', () => {
    let r: string[] = [];
    for (const id of ['robot', 'cave', 'normal', 'robot', 'deep', 'high', 'alien', 'echo', 'radio'])
      r = pushVoiceRecent(r, id);
    expect(r[0]).toBe('radio');
    expect(r).not.toContain('normal');
    expect(r.length).toBe(VOICE_RECENTS_MAX);
    expect(new Set(r).size).toBe(r.length);
  });
});

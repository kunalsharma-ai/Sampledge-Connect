import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VOICE_EFFECT_PREFS,
  NORMAL_VOICE,
  VOICE_PRESETS,
  VOICE_PRESET_IDS,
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
  it('has the 13 effects of the brief, each once, Normal first', () => {
    expect(VOICE_PRESETS.map((p) => p.id)).toEqual([...VOICE_PRESET_IDS]);
    expect(VOICE_PRESETS).toHaveLength(13);
    expect(VOICE_PRESETS[0]!.id).toBe('normal');
    expect(new Set(VOICE_PRESETS.map((p) => p.emoji)).size).toBe(13);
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
    expect(r('monster')).toBeLessThan(r('deep'));
    expect(r('high')).toBeGreaterThan(1);
    expect(r('chipmunk')).toBeCloseTo(2);
    expect(r('helium')).toBeGreaterThan(r('high'));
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
      expect(d.pitchRatio).toBeGreaterThanOrEqual(0.5);
      expect(d.pitchRatio).toBeLessThanOrEqual(2);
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

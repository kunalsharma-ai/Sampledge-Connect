// SampConnect voice changer DSP for both phones (plain C, no third-party code).
// Same algorithm and numbers as the web engine (apps/web/public/voice-effects/voice-engine.js).
#ifndef SAMP_VOICE_DSP_H
#define SAMP_VOICE_DSP_H

#ifdef __cplusplus
extern "C" {
#endif

/** VoiceDsp of @sampledge/contracts, same names. Floats only: the phones fill it by position. */
typedef struct {
  float wet, pitchRatio, formantRatio, pitchMode, fixedHz, vibratoHz, vibratoDepth;
  float layer2Ratio, layer2Gain, layer3Ratio, layer3Gain;
  float lowShelfDb, highShelfDb, lowpassHz, highpassHz, peakHz, peakDb;
  float ringHz, ringMix, ringSweepHz, combDelay, combFeedback, chorusMix, drive, compress;
  float echoDelay, echoFeedback, echoMix, reverbSeconds, reverbMix;
} SampVoiceParams;

#define SAMP_VOICE_PARAM_COUNT ((int)(sizeof(SampVoiceParams) / sizeof(float)))
/** The JSON key of each number, in the order of the struct. */
extern const char *const SAMP_VOICE_KEYS[];

typedef struct SampVoiceEngine SampVoiceEngine;

/** Defaults = normal voice (wet 0). */
SampVoiceParams samp_voice_default_params(void);
/** Clamps every value into its safe range (anything odd becomes neutral). */
SampVoiceParams samp_voice_safe(SampVoiceParams p);

SampVoiceEngine *samp_voice_create(int sampleRate);
void samp_voice_destroy(SampVoiceEngine *e);
/** Call with the same lock as samp_voice_process (both phones do). */
void samp_voice_set_params(SampVoiceEngine *e, SampVoiceParams p, int instant);
int samp_voice_idle(const SampVoiceEngine *e);
/** "High" noise cancellation on/off (SampNoiseReducer, runs before the effects). */
void samp_voice_set_denoise(SampVoiceEngine *e, int on);
/** Processes samples in place, full scale ±1. */
void samp_voice_process(SampVoiceEngine *e, float *buf, int n);

#ifdef __cplusplus
}
#endif
#endif

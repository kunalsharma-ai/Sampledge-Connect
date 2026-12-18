// SampConnect voice changer DSP for iPhone (plain C, no third-party code).
// Same chain and numbers as the web Web Audio graph and the Android engine (VoiceDsp.kt).
#ifndef SAMP_VOICE_DSP_H
#define SAMP_VOICE_DSP_H

#ifdef __cplusplus
extern "C" {
#endif

typedef struct {
  float wet, pitchRatio, lowShelfDb, lowpassHz, highpassHz, peakHz, peakDb;
  float ringHz, ringMix, ringSweepHz, combDelay, combFeedback, drive;
  float echoDelay, echoFeedback, echoMix, reverbSeconds, reverbMix;
} SampVoiceParams;

typedef struct SampVoiceEngine SampVoiceEngine;

/** Defaults = normal voice (wet 0). */
SampVoiceParams samp_voice_default_params(void);
/** Clamps every value into its safe range. */
SampVoiceParams samp_voice_safe(SampVoiceParams p);

SampVoiceEngine *samp_voice_create(int sampleRate);
void samp_voice_destroy(SampVoiceEngine *e);
/** Thread-safe enough for one writer (UI) and one reader (audio): params are copied per frame. */
void samp_voice_set_params(SampVoiceEngine *e, SampVoiceParams p, int instant);
int samp_voice_idle(const SampVoiceEngine *e);
/** "Strong" noise cancellation on/off (SampNoiseReducer, runs before the effects). */
void samp_voice_set_denoise(SampVoiceEngine *e, int on);
/** Processes samples in place, full scale ±1. */
void samp_voice_process(SampVoiceEngine *e, float *buf, int n);

#ifdef __cplusplus
}
#endif
#endif

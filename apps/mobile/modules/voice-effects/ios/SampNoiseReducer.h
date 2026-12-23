// SampConnect noise cancellation ("High" level) for both phones: plain C, no third-party
// code, no AI model. Same algorithm and numbers as the web worklet
// (apps/web/public/voice-effects/noise-reducer.js): steady noise is learned and removed per
// frequency, key presses and knocks are pulled down, and a voice gate makes the pauses between your
// words almost silent. Never louder, never clips. Latency ~43 ms at 48 kHz.
#ifndef SAMP_NOISE_REDUCER_H
#define SAMP_NOISE_REDUCER_H

#ifdef __cplusplus
extern "C" {
#endif

typedef struct SampNoiseReducer SampNoiseReducer;

SampNoiseReducer *samp_nr_create(int sampleRate);
void samp_nr_destroy(SampNoiseReducer *r);
/** Latency in samples. */
int samp_nr_latency(const SampNoiseReducer *r);
/** Processes samples in place, full scale ±1. */
void samp_nr_process(SampNoiseReducer *r, float *buf, int n);

#ifdef __cplusplus
}
#endif
#endif

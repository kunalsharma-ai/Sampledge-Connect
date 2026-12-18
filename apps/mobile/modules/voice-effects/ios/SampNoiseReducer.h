// SampConnect noise cancellation ("Strong" level) for both phones: plain C, no third-party
// code, no AI model. Same algorithm and numbers as the web worklet
// (apps/web/public/voice-effects/noise-reducer.js): spectral noise reduction with a 1.5 s
// minimum-statistics noise tracker, decision-directed Wiener gains, gains capped at 1 (never louder,
// never clips) and floored at -18 dB. Latency one frame (~10.7 ms at 48 kHz).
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

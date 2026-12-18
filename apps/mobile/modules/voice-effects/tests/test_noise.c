// Desktop check of the phones' noise reducer (same measurements as apps/web/lib/noise-reducer.test.ts):
// gcc -O2 -std=gnu11 -Iios -o /tmp/test_noise tests/test_noise.c ios/SampNoiseReducer.c ios/SampVoiceDsp.c -lm && /tmp/test_noise
#include "SampNoiseReducer.h"
#include "SampVoiceDsp.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define RATE 48000
static unsigned seed = 0x1234567;
static float rnd(void) { seed = seed * 1664525u + 1013904223u; return seed / 2147483648.f - 1; }
int main(void) {
  int n = RATE * 6, fails = 0, settle = RATE;
  float *clean = calloc(n, 4), *noisy = calloc(n, 4), *out = calloc(n, 4), *hiss = calloc(n, 4);
  char *talk = calloc(n, 1);
  double ph = 0, mx = 0, e = 0, low = 0;
  for (int i = 0; i < n; i++) {
    double t = (double)i / RATE, f0 = 140 * (1 + 0.03 * sin(2 * M_PI * 5 * t)), cyc = fmod(t, 0.55);
    ph += 2 * M_PI * f0 / RATE;
    double env = cyc < 0.3 ? sqrt(sin(M_PI * cyc / 0.3)) : 0, s = 0;
    talk[i] = cyc > 0.04 && cyc < 0.26;
    for (int h = 1; h * 140 < 4000; h++) s += sin(h * ph) / h;
    clean[i] = (float)(env * s); if (fabs(clean[i]) > mx) mx = fabs(clean[i]);
    low = 0.995 * low + 0.05 * rnd(); hiss[i] = (float)(rnd() + 2 * low); e += hiss[i] * hiss[i];
  }
  double k = 0.03 / sqrt(e / n);
  for (int i = 0; i < n; i++) { clean[i] = (float)(clean[i] / mx * 0.85); noisy[i] = clean[i] + (float)(hiss[i] * k); out[i] = noisy[i]; }
  // Through the full phone engine: noise cancellation on, voice effect off.
  SampVoiceEngine *eng = samp_voice_create(RATE);
  samp_voice_set_denoise(eng, 1);
  if (samp_voice_idle(eng)) { printf("engine idle with denoise on: FAIL\n"); fails++; }
  for (int i = 0; i < n; i += 480) samp_voice_process(eng, out + i, n - i < 480 ? n - i : 480);
  samp_voice_destroy(eng);
  SampNoiseReducer *r = samp_nr_create(RATE); int lat = samp_nr_latency(r); samp_nr_destroy(r);
  int len = n - lat; float *o = out + lat;
  double pin = 0, pout = 0, sc = 0, so = 0, errIn = 0, errOut = 0, sig = 0, peak = 0; int np = 0, ns = 0;
  for (int i = settle; i < len; i++) {
    if (!talk[i] && fabsf(clean[i]) < 1e-6f) { pin += noisy[i] * noisy[i]; pout += o[i] * o[i]; np++; }
    if (talk[i]) { sc += clean[i] * clean[i]; so += o[i] * o[i]; ns++; }
    errIn += pow(noisy[i] - clean[i], 2); errOut += pow(o[i] - clean[i], 2); sig += clean[i] * clean[i];
    if (!isfinite(o[i])) fails++;
    if (fabsf(o[i]) > peak) peak = fabsf(o[i]);
  }
  double red = 10 * log10(pin / pout), lvl = 10 * log10(so / sc), snrIn = 10 * log10(sig / errIn), snrOut = 10 * log10(sig / errOut);
  printf("noise in pauses %.1f dB quieter (want > 12)\n", red); if (red < 12) fails++;
  printf("speech level %.2f dB (want within 1.5)\n", lvl); if (fabs(lvl) > 1.5) fails++;
  printf("signal-to-noise %.1f -> %.1f dB (want +6)\n", snrIn, snrOut); if (snrOut - snrIn < 6) fails++;
  printf("peak out %.3f (want <= 1)\n", peak); if (peak > 1) fails++;
  // A real microphone starts with silence: the room is still learned.
  {
    int lead = RATE / 2, m = n + lead; float *in = calloc(m, 4), *o2 = calloc(m, 4);
    for (int i = 0; i < n; i++) in[lead + i] = noisy[i];
    memcpy(o2, in, m * 4);
    SampNoiseReducer *q = samp_nr_create(RATE);
    for (int i = 0; i < m; i += 480) samp_nr_process(q, o2 + i, m - i < 480 ? m - i : 480);
    samp_nr_destroy(q);
    double a = 0, z = 0;
    for (int i = lead + 2 * RATE; i < m - lat; i++) { int j = i - lead; if (!talk[j] && fabsf(clean[j]) < 1e-6f) { a += in[i] * in[i]; z += o2[i + lat] * o2[i + lat]; } }
    double d = 10 * log10(a / z); printf("after a silent start %.1f dB quieter (want > 12)\n", d); if (d < 12) fails++;
    free(in); free(o2);
  }
  // Off again: the engine goes idle and leaves the sound alone.
  eng = samp_voice_create(RATE); samp_voice_set_denoise(eng, 1); samp_voice_process(eng, out, 480);
  samp_voice_set_denoise(eng, 0); memcpy(out, clean, 480 * 4); samp_voice_process(eng, out, 480);
  if (!samp_voice_idle(eng) || memcmp(out, clean, 480 * 4)) { printf("off untouched: FAIL\n"); fails++; } else printf("off untouched: ok\n");
  samp_voice_destroy(eng);
  printf(fails ? "FAILED\n" : "ALL OK\n"); return fails;
}

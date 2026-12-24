// Desktop check of the phones' DSP: gcc -O2 -std=gnu11 -Iios -o /tmp/test_dsp tests/test_dsp.c ios/SampVoiceDsp.c ios/SampNoiseReducer.c -lm && /tmp/test_dsp
#include "SampVoiceDsp.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#define RATE 48000
static float *tone(double f, double sec, int *n) { *n = (int)(RATE * sec); float *x = malloc(*n * sizeof(float)); for (int i = 0; i < *n; i++) x[i] = 0.5f * sin(2 * M_PI * f * i / RATE); return x; }
static void run(SampVoiceParams p, float *x, int n) { SampVoiceEngine *e = samp_voice_create(RATE); samp_voice_set_params(e, p, 1); for (int i = 0; i < n; i += 480) samp_voice_process(e, x + i, n - i < 480 ? n - i : 480); samp_voice_destroy(e); }
static double pitchOf(float *x, int n) { float *s = x + n - RATE / 2; double best = 0; int lag0 = 0; for (int lag = RATE / 2000; lag < RATE / 60; lag++) { double c = 0; for (int i = 0; i + lag < RATE / 2; i += 2) c += s[i] * s[i + lag]; if (c > best) { best = c; lag0 = lag; } } return (double)RATE / lag0; }
int main(void) {
  int n, fails = 0; float *x;
  x = tone(300, 0.5, &n); float *c = malloc(n * sizeof(float)); for (int i = 0; i < n; i++) c[i] = x[i];
  run(samp_voice_default_params(), x, n); for (int i = 0; i < n; i++) if (x[i] != c[i]) { fails++; break; }
  printf("normal untouched: %s\n", fails ? "FAIL" : "ok");
  SampVoiceParams p = samp_voice_default_params(); p.wet = 1; p.pitchRatio = 2;
  x = tone(300, 1.2, &n); run(p, x, n); double up = pitchOf(x, n); printf("up %.1f (want 600)\n", up); if (fabs(up - 600) > 25) fails++;
  p.pitchRatio = 0.7f; x = tone(300, 1.2, &n); run(p, x, n); double dn = pitchOf(x, n); printf("down %.1f (want 210)\n", dn); if (fabs(dn - 210) > 15) fails++;
  p.pitchRatio = 1; p.formantRatio = 1.4f; x = tone(150, 1.2, &n); run(p, x, n); double same = pitchOf(x, n); printf("size only %.1f (want 150)\n", same); if (fabs(same - 150) > 8) fails++;
  p.formantRatio = 1; p.pitchMode = 1; p.fixedHz = 98; x = tone(150, 1.2, &n); run(p, x, n); double rob = pitchOf(x, n); printf("robot %.1f (want 98)\n", rob); if (fabs(rob - 98) > 4) fails++;
  p.pitchMode = 0;
  SampVoiceParams odd = samp_voice_default_params(); odd.wet = 1; odd.pitchRatio = NAN; odd.echoFeedback = 99; SampVoiceParams safe = samp_voice_safe(odd); if (safe.pitchRatio != 1 || safe.echoFeedback > 0.61f) { printf("safe: FAIL\n"); fails++; }
  SampVoiceParams l = samp_voice_default_params(); l.wet = 1; l.pitchRatio = 0.5f; l.lowShelfDb = 12; l.ringMix = 0.9f; l.combDelay = 0.006f; l.combFeedback = 0.65f; l.chorusMix = 0.7f; l.compress = 1; l.layer2Gain = 1; l.layer3Gain = 1; l.layer3Ratio = 4; l.vibratoHz = 15; l.vibratoDepth = 6; l.highShelfDb = 12; l.formantRatio = 1.7f; l.drive = 1; l.echoFeedback = 0.6f; l.echoMix = 0.6f; l.reverbMix = 0.7f; l.reverbSeconds = 4;
  x = tone(220, 1, &n); run(l, x, n); float mx = 0; for (int i = 0; i < n; i++) { if (!isfinite(x[i])) fails++; if (fabsf(x[i]) > mx) mx = fabsf(x[i]); } printf("max %.3f\n", mx); if (mx > 1) fails++;
  x = tone(200, 10, &n); clock_t t0 = clock(); p.pitchRatio = 1.5f; p.ringMix = 0.5f; p.echoMix = 0.3f; p.echoFeedback = 0.4f; p.reverbMix = 0.3f; run(p, x, n); printf("10 s audio in %.1f ms\n", (clock() - t0) * 1000.0 / CLOCKS_PER_SEC);
  printf(fails ? "FAILED\n" : "ALL OK\n"); return fails;
}

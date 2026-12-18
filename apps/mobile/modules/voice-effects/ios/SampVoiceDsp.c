// SampConnect voice changer DSP for iPhone. Written for SampConnect; no third-party code.
// A straight port of VoiceDsp.kt (Android) and the web graph (lib/voice-changer.ts).
#include "SampVoiceDsp.h"
#include "SampNoiseReducer.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

SampVoiceParams samp_voice_default_params(void) {
  SampVoiceParams p = {0};
  p.pitchRatio = 1.f; p.lowpassHz = 16000.f; p.highpassHz = 60.f; p.ringHz = 30.f;
  p.echoDelay = 0.28f; p.reverbSeconds = 1.6f;
  return p;
}

SampVoiceParams samp_voice_safe(SampVoiceParams p) {
  p.wet = clampf(p.wet, 0, 1); p.pitchRatio = clampf(p.pitchRatio, 0.5f, 2);
  p.lowShelfDb = clampf(p.lowShelfDb, 0, 12); p.lowpassHz = clampf(p.lowpassHz, 1000, 20000);
  p.highpassHz = clampf(p.highpassHz, 20, 1000); p.peakHz = clampf(p.peakHz, 0, 8000);
  p.peakDb = clampf(p.peakDb, 0, 12); p.ringHz = clampf(p.ringHz, 1, 1000);
  p.ringMix = clampf(p.ringMix, 0, 0.9f); p.ringSweepHz = clampf(p.ringSweepHz, 0, 200);
  p.combDelay = clampf(p.combDelay, 0, 0.04f); p.combFeedback = clampf(p.combFeedback, 0, 0.65f);
  p.drive = clampf(p.drive, 0, 1); p.echoDelay = clampf(p.echoDelay, 0.02f, 0.9f);
  p.echoFeedback = clampf(p.echoFeedback, 0, 0.6f); p.echoMix = clampf(p.echoMix, 0, 0.6f);
  p.reverbSeconds = clampf(p.reverbSeconds, 0.2f, 4); p.reverbMix = clampf(p.reverbMix, 0, 0.7f);
  return p;
}

// ---- delay line ---------------------------------------------------------------------------
typedef struct { float *buf; int mask; int w; } Delay;
static void delay_init(Delay *d, int maxSamples) {
  int s = 1; while (s < maxSamples + 4) s <<= 1;
  d->buf = (float *)calloc((size_t)s, sizeof(float)); d->mask = s - 1; d->w = 0;
}
static float delay_read(const Delay *d, double delay) {
  double pos = d->w - delay; int i = (int)floor(pos); float fr = (float)(pos - i);
  float a = d->buf[i & d->mask], b = d->buf[(i + 1) & d->mask];
  return a + (b - a) * fr;
}
static void delay_write(Delay *d, float x) { d->buf[d->w & d->mask] = x; d->w = (d->w + 1) & 0x3fffffff; }

// ---- biquad (RBJ cookbook) --------------------------------------------------------------------
typedef struct { float b0, b1, b2, a1, a2, x1, x2, y1, y2; } Biquad;
enum { HP, LP, SHELF, PEAK };
static void bq_set(Biquad *q, int type, int rate, float freq, float gainDb, float Q) {
  double f = clampf(freq, 10, rate * 0.45f), w = 2 * M_PI * f / rate, cw = cos(w), sw = sin(w);
  double A = pow(10, gainDb / 40.0), al = sw / (2 * Q), b0, b1, b2, a0, a1, a2;
  switch (type) {
    case HP: b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
    case LP: b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
    case PEAK: b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; break;
    default: {
      double s = 2 * sqrt(A) * (sw / (2 * 0.707));
      b0 = A * ((A + 1) - (A - 1) * cw + s); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - s);
      a0 = (A + 1) + (A - 1) * cw + s; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - s;
    }
  }
  q->b0 = (float)(b0 / a0); q->b1 = (float)(b1 / a0); q->b2 = (float)(b2 / a0);
  q->a1 = (float)(a1 / a0); q->a2 = (float)(a2 / a0);
}
static float bq(Biquad *q, float x) {
  float y = q->b0 * x + q->b1 * q->x1 + q->b2 * q->x2 - q->a1 * q->y1 - q->a2 * q->y2;
  q->x2 = q->x1; q->x1 = x; q->y2 = q->y1; q->y1 = fabsf(y) < 1e-20f ? 0 : y;
  return q->y1;
}

// ---- engine ---------------------------------------------------------------------------------
static const float kCombT[4] = {0.0297f, 0.0371f, 0.0411f, 0.0437f};
static const float kApT[2] = {0.005f, 0.0017f};

struct SampVoiceEngine {
  int rate;
  volatile int version; int applied;
  SampVoiceParams params, cur;
  Biquad hp, shelf, peak, lp;
  // pitch shifter
  float *pbuf; int pmask, pw, window; double phase; float pmix, pmixStep;
  Delay comb, echo, rc[4], ap[2];
  float damp[4], rg[4], echoTone, env;
  double ringPhase, lfoPhase;
  float wet, ringMix, echoFb, echoMix, revMix, combFb, drive, echoDelay, glide;
  // "Strong" noise cancellation, run before the effects (cleanup first, then the voice changer).
  volatile int denoiseWanted;
  SampNoiseReducer *nr;
};

SampVoiceEngine *samp_voice_create(int rate) {
  SampVoiceEngine *e = (SampVoiceEngine *)calloc(1, sizeof(SampVoiceEngine));
  e->rate = rate;
  e->params = e->cur = samp_voice_default_params();
  e->applied = -1;
  e->window = (int)fmaxf(64, roundf(rate * 0.04f));
  int s = 1; while (s < e->window * 2 + 8) s <<= 1;
  e->pbuf = (float *)calloc((size_t)s, sizeof(float)); e->pmask = s - 1;
  e->pmixStep = 1.f / fmaxf(1, roundf(rate * 0.02f));
  delay_init(&e->comb, (int)(0.05f * rate)); delay_init(&e->echo, rate);
  for (int i = 0; i < 4; i++) delay_init(&e->rc[i], (int)(kCombT[i] * rate) + 2);
  for (int i = 0; i < 2; i++) delay_init(&e->ap[i], (int)(kApT[i] * rate) + 2);
  e->echoDelay = 0.28f;
  e->glide = 1.f - (float)exp(-1.0 / (0.01 * rate));
  return e;
}

void samp_voice_destroy(SampVoiceEngine *e) {
  if (!e) return;
  samp_nr_destroy(e->nr);
  free(e->pbuf); free(e->comb.buf); free(e->echo.buf);
  for (int i = 0; i < 4; i++) free(e->rc[i].buf);
  for (int i = 0; i < 2; i++) free(e->ap[i].buf);
  free(e);
}

void samp_voice_set_params(SampVoiceEngine *e, SampVoiceParams p, int instant) {
  e->params = samp_voice_safe(p);
  if (instant) e->wet = e->params.wet;
  e->version++;
}

static int effects_idle(const SampVoiceEngine *e) { return e->params.wet <= 0 && e->wet < 1e-4f; }

int samp_voice_idle(const SampVoiceEngine *e) { return !e->denoiseWanted && effects_idle(e); }

void samp_voice_set_denoise(SampVoiceEngine *e, int on) { e->denoiseWanted = on ? 1 : 0; }

static float pitch(SampVoiceEngine *e, float x, float ratio) {
  e->pbuf[e->pw & e->pmask] = x;
  float target = fabsf(ratio - 1) < 1e-4f ? 0 : 1;
  if (e->pmix != target) e->pmix = target > e->pmix ? fminf(target, e->pmix + e->pmixStep) : fmaxf(target, e->pmix - e->pmixStep);
  float y = x;
  if (e->pmix > 0) {
    double p = e->phase + (1.0 - ratio) / e->window; p -= floor(p); e->phase = p;
    double p2 = (p + 0.5) - floor(p + 0.5);
    float g1 = (float)pow(sin(M_PI * p), 2);
    double d1 = 2 + p * e->window, d2 = 2 + p2 * e->window;
    double pos1 = e->pw - d1, pos2 = e->pw - d2;
    int i1 = (int)floor(pos1), i2 = (int)floor(pos2);
    float f1 = (float)(pos1 - i1), f2 = (float)(pos2 - i2);
    float a1 = e->pbuf[i1 & e->pmask], b1 = e->pbuf[(i1 + 1) & e->pmask];
    float a2 = e->pbuf[i2 & e->pmask], b2 = e->pbuf[(i2 + 1) & e->pmask];
    float s = g1 * (a1 + (b1 - a1) * f1) + (1 - g1) * (a2 + (b2 - a2) * f2);
    y = x + (s - x) * e->pmix;
  }
  e->pw = (e->pw + 1) & 0x3fffffff;
  return y;
}

static float room(SampVoiceEngine *e, float x) {
  float s = 0;
  for (int i = 0; i < 4; i++) {
    float y = delay_read(&e->rc[i], kCombT[i] * e->rate);
    e->damp[i] = y * 0.6f + e->damp[i] * 0.4f;
    delay_write(&e->rc[i], x + e->damp[i] * e->rg[i]);
    s += y;
  }
  float y = s * 0.25f;
  for (int i = 0; i < 2; i++) {
    float d = delay_read(&e->ap[i], kApT[i] * e->rate);
    float v = y + d * 0.5f;
    delay_write(&e->ap[i], v);
    y = d - v * 0.5f;
  }
  return y;
}

static float limit(SampVoiceEngine *e, float x) {
  float a = fabsf(x);
  e->env = a > e->env ? a : e->env * 0.9995f + a * 0.0005f;
  return e->env > 0.63f ? x * (0.63f / e->env) : x;
}

static void effects_process(SampVoiceEngine *e, float *buf, int n) {
  SampVoiceParams p = e->params;
  int v = e->version;
  if (v != e->applied) {
    e->applied = v;
    bq_set(&e->hp, HP, e->rate, p.highpassHz, 0, 0.707f);
    bq_set(&e->shelf, SHELF, e->rate, 200, p.lowShelfDb, 0.707f);
    bq_set(&e->peak, PEAK, e->rate, p.peakHz > 0 ? p.peakHz : 1500, p.peakDb, 1);
    bq_set(&e->lp, LP, e->rate, p.lowpassHz, 0, 0.707f);
    for (int i = 0; i < 4; i++) e->rg[i] = fminf(0.93f, (float)pow(10, -3.0 * kCombT[i] / p.reverbSeconds));
  }
  const float g = e->glide;
  for (int i = 0; i < n; i++) {
    float x = buf[i];
    e->wet += (p.wet - e->wet) * g;
    if (e->wet < 1e-4f && p.wet == 0) continue; // normal voice: untouched
    e->ringMix += (p.ringMix - e->ringMix) * g;
    e->echoFb += (p.echoFeedback - e->echoFb) * g;
    e->echoMix += (p.echoMix - e->echoMix) * g;
    e->revMix += (p.reverbMix - e->revMix) * g;
    e->combFb += (p.combFeedback - e->combFb) * g;
    e->drive += (p.drive - e->drive) * g;
    e->echoDelay += (p.echoDelay - e->echoDelay) * g * 0.3f;

    float y = bq(&e->hp, x);
    y = pitch(e, y, p.pitchRatio);
    y = bq(&e->lp, bq(&e->peak, bq(&e->shelf, y)));
    if (e->combFb > 1e-4f && p.combDelay > 0) {
      float d = delay_read(&e->comb, p.combDelay * e->rate);
      delay_write(&e->comb, y + d * e->combFb);
      y += d * 0.7f;
    } else delay_write(&e->comb, y);
    if (e->ringMix > 1e-4f) {
      e->lfoPhase += 0.8 / e->rate; if (e->lfoPhase >= 1) e->lfoPhase -= 1;
      double f = p.ringHz + p.ringSweepHz * sin(2 * M_PI * e->lfoPhase);
      e->ringPhase += f / e->rate; if (e->ringPhase >= 1) e->ringPhase -= 1;
      y *= (1 - e->ringMix) + e->ringMix * (float)sin(2 * M_PI * e->ringPhase);
    }
    if (e->drive > 0.005f) {
      float k = e->drive * 40, c = clampf(y, -1, 1);
      y = ((1 + k) * c) / (1 + k * fabsf(c));
    }
    float ec = delay_read(&e->echo, e->echoDelay * e->rate);
    e->echoTone = e->echoTone * 0.55f + ec * 0.45f;
    delay_write(&e->echo, y + e->echoTone * e->echoFb);
    float r = room(e, y);
    float w = y + ec * e->echoMix + r * e->revMix;
    buf[i] = limit(e, x * (1 - e->wet) + w * e->wet);
  }
}

void samp_voice_process(SampVoiceEngine *e, float *buf, int n) {
  // The reducer is made and dropped on the audio thread only, so no lock is needed.
  if (e->denoiseWanted && !e->nr) e->nr = samp_nr_create(e->rate);
  else if (!e->denoiseWanted && e->nr) { samp_nr_destroy(e->nr); e->nr = NULL; }
  if (e->nr) samp_nr_process(e->nr, buf, n);
  if (!effects_idle(e)) effects_process(e, buf, n);
}

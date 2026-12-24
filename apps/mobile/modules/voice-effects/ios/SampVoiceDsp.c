// SampConnect voice changer DSP for both phones. Written for SampConnect; no third-party code.
// A straight port of apps/web/public/voice-effects/voice-engine.js: see there for how it works,
// and keep both in step (tests/test_dsp.c, lib/voice-changer.test.ts).
#include "SampVoiceDsp.h"
#include "SampNoiseReducer.h"
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define DELAY_S 0.042
#define F0_MIN 75.0
#define F0_MAX 420.0
#define HOP_S 0.005
#define UNVOICED_S 0.005
#define MARKS 64
#define TRACK 32
#define DBUF 4096

static const int kScale[5] = {0, 2, 4, 7, 9}; // auto-tune notes: C major pentatonic
static const float kCombT[4] = {0.0297f, 0.0371f, 0.0411f, 0.0437f};
static const float kApT[2] = {0.005f, 0.0017f};

const char *const SAMP_VOICE_KEYS[] = {
  "wet", "pitchRatio", "formantRatio", "pitchMode", "fixedHz", "vibratoHz", "vibratoDepth",
  "layer2Ratio", "layer2Gain", "layer3Ratio", "layer3Gain",
  "lowShelfDb", "highShelfDb", "lowpassHz", "highpassHz", "peakHz", "peakDb",
  "ringHz", "ringMix", "ringSweepHz", "combDelay", "combFeedback", "chorusMix", "drive", "compress",
  "echoDelay", "echoFeedback", "echoMix", "reverbSeconds", "reverbMix",
};
// neutral, lowest, highest; same order.
static const float kRange[][3] = {
  {0, 0, 1}, {1, 0.4f, 2.5f}, {1, 0.6f, 1.7f}, {0, 0, 3}, {110, 60, 500}, {0, 0, 15}, {0, 0, 6},
  {1, 0.25f, 4}, {0, 0, 1}, {1, 0.25f, 4}, {0, 0, 1},
  {0, -12, 12}, {0, -12, 12}, {20000, 600, 20000}, {60, 20, 1000}, {0, 0, 8000}, {0, -12, 14},
  {30, 0.5f, 1000}, {0, 0, 0.9f}, {0, 0, 200}, {0, 0, 0.04f}, {0, 0, 0.65f}, {0, 0, 0.7f}, {0, 0, 1}, {0, 0, 1},
  {0.28f, 0.02f, 0.9f}, {0, 0, 0.6f}, {0, 0, 0.6f}, {1.6f, 0.2f, 4}, {0, 0, 0.7f},
};
_Static_assert(sizeof(kRange) / sizeof(kRange[0]) == sizeof(SampVoiceParams) / sizeof(float), "one range per number");
_Static_assert(sizeof(SAMP_VOICE_KEYS) / sizeof(SAMP_VOICE_KEYS[0]) == sizeof(SampVoiceParams) / sizeof(float), "one key per number");

static float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

static int imax(int a, int b) { return a > b ? a : b; }
/** Math.round: halves go up, so both engines pick the same samples. */
static int64_t rnd(double v) { return (int64_t)floor(v + 0.5); }

SampVoiceParams samp_voice_default_params(void) {
  SampVoiceParams p; float *v = (float *)&p;
  for (int i = 0; i < SAMP_VOICE_PARAM_COUNT; i++) v[i] = kRange[i][0];
  return p;
}

SampVoiceParams samp_voice_safe(SampVoiceParams p) {
  float *v = (float *)&p;
  for (int i = 0; i < SAMP_VOICE_PARAM_COUNT; i++)
    v[i] = isfinite(v[i]) ? clampf(v[i], kRange[i][1], kRange[i][2]) : kRange[i][0];
  return p;
}

// ---- delay line ---------------------------------------------------------------------------
typedef struct { float *buf; int mask; int w; } Delay;
static void delay_init(Delay *d, double maxSamples) {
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
enum { HP, LP, LOW, HIGH, PEAK };
static void bq_set(Biquad *q, int type, int rate, double freq, double gainDb, double Q) {
  double f = fmin(rate * 0.45, fmax(10, freq)), w = 2 * M_PI * f / rate, cw = cos(w), sw = sin(w);
  double A = pow(10, gainDb / 40.0), al = sw / (2 * Q), b0, b1, b2, a0, a1, a2;
  if (type == HP || type == LP) {
    b1 = type == HP ? -(1 + cw) : 1 - cw; b0 = b2 = fabs(b1) / 2;
    a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al;
  } else if (type == PEAK) {
    b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A;
  } else {
    double h = type == HIGH ? -1 : 1, c = h * cw, s = 2 * sqrt(A) * al;
    b0 = A * (A + 1 - (A - 1) * c + s); b1 = h * 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - s);
    a0 = A + 1 + (A - 1) * c + s; a1 = h * -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - s;
  }
  q->b0 = (float)(b0 / a0); q->b1 = (float)(b1 / a0); q->b2 = (float)(b2 / a0);
  q->a1 = (float)(a1 / a0); q->a2 = (float)(a2 / a0);
}
static float bq(Biquad *q, float x) {
  float y = q->b0 * x + q->b1 * q->x1 + q->b2 * q->x2 - q->a1 * q->y1 - q->a2 * q->y2;
  if (fabsf(y) < 1e-20f) y = 0;
  q->x2 = q->x1; q->x1 = x; q->y2 = q->y1; q->y1 = y;
  return y;
}

// ---- pitch engine -----------------------------------------------------------------------------
typedef struct {
  int rate, delay, mask, dec, hop, win, lagMin, lagMax, lastLag;
  float *buf, *out, *dbuf, *corr;
  int64_t n, dn;            // samples taken so far; same at the tracker's rate
  double dr, dsum, lp, lpk;
  float track[TRACK]; int64_t tn;
  double mt[MARKS]; float mp[MARKS]; unsigned char mv[MARKS]; int64_t mc;
  double next[3], vib, note;
  unsigned seed;
} Pitch;

static Pitch *pitch_create(int rate) {
  Pitch *e = (Pitch *)calloc(1, sizeof(Pitch));
  if (!e) return NULL;
  e->rate = rate; e->delay = (int)rnd(DELAY_S * rate);
  int s = 1; while (s < rate * 0.16) s <<= 1;
  e->mask = s - 1;
  e->dec = imax(1, (int)rnd(rate / 12000.0)); e->dr = (double)rate / e->dec;
  e->lpk = 1 - exp(-2 * M_PI * 900 / rate);
  e->hop = (int)rnd(HOP_S * rate); e->win = (int)rnd(0.024 * e->dr);
  e->lagMin = (int)floor(e->dr / F0_MAX); e->lagMax = (int)ceil(e->dr / F0_MIN);
  e->buf = (float *)calloc((size_t)s, sizeof(float)); e->out = (float *)calloc((size_t)s, sizeof(float));
  e->dbuf = (float *)calloc(DBUF, sizeof(float)); e->corr = (float *)calloc((size_t)e->lagMax + 2, sizeof(float));
  if (!e->buf || !e->out || !e->dbuf || !e->corr) {
    free(e->buf); free(e->out); free(e->dbuf); free(e->corr); free(e);
    return NULL;
  }
  e->mc = 1; e->mp[0] = (float)(UNVOICED_S * rate); e->note = 1000; e->seed = 0x2f6b4a1d;
  return e;
}
static void pitch_destroy(Pitch *e) {
  if (!e) return;
  free(e->buf); free(e->out); free(e->dbuf); free(e->corr); free(e);
}

static double pitch_rnd(Pitch *e) { e->seed = e->seed * 1664525u + 1013904223u; return e->seed / 4294967296.0; }

/** Period in samples of the last ~30 ms, or 0 without a clear pitch. */
static double measure(Pitch *e) {
  const float *d = e->dbuf; const int M = DBUF - 1;
  int64_t end = e->dn, from = end - e->win;
  if (end < e->win + e->lagMax + 2) return 0;
  double e0 = 0, e1 = 0, max = 0;
  for (int64_t i = from; i < end; i++) e0 += (double)d[i & M] * d[i & M];
  if (e0 / e->win < 1e-7) { e->lastLag = 0; return 0; }
  for (int64_t i = from - e->lagMin; i < end - e->lagMin; i++) e1 += (double)d[i & M] * d[i & M];
  for (int lag = e->lagMin; lag <= e->lagMax; lag++) {
    double c = 0;
    for (int64_t i = from; i < end; i++) c += (double)d[i & M] * d[(i - lag) & M];
    double v = c / sqrt(e0 * e1 + 1e-12);
    e->corr[lag] = (float)v;
    if (v > max) max = v;
    double a = d[(from - lag - 1) & M], b = d[(end - lag - 1) & M];
    e1 += a * a - b * b;
    if (e1 < 0) e1 = 0;
  }
  if (max < (e->lastLag ? 0.45 : 0.6)) { e->lastLag = 0; return 0; }
  int best = 0; double bestV = 0;
  for (int lag = e->lagMin + 1; lag < e->lagMax; lag++) {
    double v = e->corr[lag];
    if (v < e->corr[lag - 1] || v < e->corr[lag + 1] || v < max * 0.8) continue;
    double score = v - 0.12 * lag / e->lagMax;
    if (e->lastLag && abs(lag - e->lastLag) < e->lastLag * 0.15) score += 0.12;
    if (score > bestV) { bestV = score; best = lag; }
  }
  e->lastLag = best;
  if (!best) return 0;
  double a = e->corr[best - 1], b = e->corr[best], c = e->corr[best + 1], den = a - 2 * b + c;
  return (best + (den < -1e-9 ? 0.5 * (a - c) / den : 0)) * e->dec;
}

static double match(const Pitch *e, int64_t a, int64_t b, int half, int step) {
  double c = 0, ea = 1e-9, eb = 1e-9;
  for (int j = -half; j <= half; j += step) {
    double x = e->buf[(a + j) & e->mask], y = e->buf[(b + j) & e->mask];
    c += x * y; ea += x * x; eb += y * y;
  }
  return c / sqrt(ea * eb);
}

/** Places grain centres up to where a whole grain is available. */
static void place_marks(Pitch *e) {
  for (;;) {
    int li = (int)((e->mc - 1) % MARKS);
    double last = e->mt[li];
    int64_t back = rnd((e->n - (last + e->mp[li]) - 0.017 * e->rate) / e->hop);
    int64_t ti = e->tn - 1 - (back < 0 ? 0 : (back > TRACK - 1 ? TRACK - 1 : back));
    double period = ti >= 0 ? e->track[ti % TRACK] : 0;
    double step = period > 0 ? period : UNVOICED_S * e->rate;
    if (last + step * 2.2 > e->n) return;
    int64_t at = rnd(last + step);
    if (period > 0) {
      int half = (int)rnd(period * 0.5);
      if (e->mv[li]) {
        int reach = (int)rnd(period * 0.18);
        double best = -2; int64_t pick = at;
        for (int d = -reach; d <= reach; d += 4) {
          double v = match(e, (int64_t)last, at + d, half, 6) - 0.05 * abs(d) / reach;
          if (v > best) { best = v; pick = at + d; }
        }
        best = -2; at = pick;
        for (int d = -3; d <= 3; d++) {
          double v = match(e, (int64_t)last, at + d, half, 3);
          if (v > best) { best = v; pick = at + d; }
        }
        at = pick;
      } else {
        double best = 0; int64_t pick = at;
        for (int d = -half; d <= half; d++) {
          double v = fabs(e->buf[(at + d) & e->mask]);
          if (v > best) { best = v; pick = at + d; }
        }
        at = pick > (int64_t)last + 16 ? pick : (int64_t)last + 16;
      }
    }
    int i = (int)(e->mc++ % MARKS);
    e->mt[i] = at; e->mp[i] = (float)step; e->mv[i] = period > 0;
  }
}

/** Adds one grain around output time `at`: `half` samples each side, read at `speed`. */
static void grain(Pitch *e, double at, double centre, double half, double speed, double gain) {
  int64_t from = (int64_t)ceil(at - half), to = (int64_t)floor(at + half);
  if (from < e->n) from = e->n;
  double w = M_PI / half, c = cos(w * (from - at)), s = sin(w * (from - at)), cw = cos(w), sw = sin(w);
  const float *buf = e->buf; const int mask = e->mask;
  for (int64_t t = from; t <= to; t++) {
    double pos = centre + (t - at) * speed, fl = floor(pos);
    int64_t i = (int64_t)fl; float f = (float)(pos - fl);
    float a = buf[(i - 1) & mask], b = buf[i & mask], d = buf[(i + 1) & mask], g = buf[(i + 2) & mask];
    float v = b + 0.5f * f * (d - a + f * (2 * a - 5 * b + 4 * d - g + f * (3 * (b - d) + g - a)));
    e->out[t & mask] += v * (float)(gain * 0.5 * (1 + c));
    double nc = c * cw - s * sw;
    s = s * cw + c * sw; c = nc;
  }
}

/** The nearest note of the scale; holds a note until the voice clearly leaves it. */
static double tune(Pitch *e, double hz, int r) {
  double st = 12 * log2(hz / 32.703);
  if (r == 0 && fabs(st - e->note) > 1.35) {
    double best = 0, dist = 99; int oct = (int)floor(st / 12);
    for (int o = oct - 1; o <= oct + 1; o++)
      for (int k = 0; k < 5; k++) {
        double d = fabs(o * 12 + kScale[k] - st);
        if (d < dist) { dist = d; best = o * 12 + kScale[k]; }
      }
    e->note = best;
  }
  return 32.703 * pow(2, e->note / 12);
}

/** Lays down the grains of one row that start now. */
static void row(Pitch *e, int r, float ratio, float gain, const SampVoiceParams *p) {
  for (int guard = 0; guard < 64; guard++) {
    double at = e->next[r], want = at - e->delay;
    int64_t i = e->mc - 1;
    while (i > 0 && i > e->mc - MARKS + 1 && e->mt[(i - 1) % MARKS] >= want) i--;
    if (i > 0 && want - e->mt[(i - 1) % MARKS] < e->mt[i % MARKS] - want) i--;
    int m = (int)(i % MARKS), voiced = e->mv[m], whisper = p->pitchMode > 2.5f;
    double period = e->mp[m], speed = p->formantRatio;
    double inHalf = whisper ? fmin(period, 0.0065 * e->rate) : (voiced ? period : period * fmax(1, speed));
    double half = inHalf / speed, step, g = gain;
    if (at - half > e->n) return;
    if (whisper) {
      step = e->rate * (0.0003 + 0.0006 * pitch_rnd(e));
      g *= (pitch_rnd(e) < 0.5 ? -1 : 1) * 0.33;
    } else if (!voiced) {
      step = period; g *= step / half;
    } else {
      double hz = e->rate / period * p->pitchRatio;
      if (p->pitchMode > 1.5f) hz = tune(e, hz, r);
      else if (p->pitchMode > 0.5f) hz = p->fixedHz;
      hz *= ratio;
      if (p->vibratoDepth > 0) hz *= pow(2, p->vibratoDepth * sin(e->vib + r * 2.1) / 12);
      step = e->rate / fmin(1200, fmax(35, hz));
      g *= fmin(1.8, step / half);
    }
    grain(e, at, e->mt[m], half, speed, g);
    e->next[r] = at + step;
  }
}

static float pitch_run(Pitch *e, float x, const SampVoiceParams *p) {
  int64_t n = e->n;
  e->buf[n & e->mask] = x;
  e->lp += (x - e->lp) * e->lpk; e->dsum += e->lp;
  if (n % e->dec == e->dec - 1) {
    e->dbuf[e->dn & (DBUF - 1)] = (float)(e->dsum / e->dec); e->dn++; e->dsum = 0;
  }
  e->n = n + 1;
  if (e->n % e->hop == 0) {
    e->track[e->tn % TRACK] = (float)measure(e); e->tn++;
    e->vib += 2 * M_PI * p->vibratoHz * e->hop / e->rate;
    if (e->vib > 6283) e->vib = 0;
    place_marks(e);
  }
  if ((e->n & 15) == 0) {
    for (int r = 0; r < 3; r++) if (e->next[r] < e->n - 64) e->next[r] = e->n;
    row(e, 0, 1, 1, p);
    if (p->layer2Gain > 0) row(e, 1, p->layer2Ratio, p->layer2Gain, p);
    if (p->layer3Gain > 0) row(e, 2, p->layer3Ratio, p->layer3Gain, p);
  }
  int o = (int)(e->n & e->mask);
  float y = e->out[o]; e->out[o] = 0;
  return y;
}

// ---- engine ---------------------------------------------------------------------------------
struct SampVoiceEngine {
  int rate, usePitch;
  SampVoiceParams p;
  Pitch *pitch;
  Biquad hp, low, peak, high, lp;
  Delay comb, cho, echo, rc[4], ap[2], ref;
  float damp[4], rg[4], echoTone, wet, pmix, glide, ek;
  float ringMix, combFb, chorusMix, drive, compress, echoFb, echoMix, revMix, echoDelay;
  float ein, eout, match, lev, lim;
  double ringPhase, lfo, choPhase;
  // "High" noise cancellation, run before the effects (cleanup first, then the voice changer).
  volatile int denoiseWanted;
  SampNoiseReducer *nr;
};

static int needs_pitch(const SampVoiceParams *p) {
  return p->pitchMode > 0 || fabsf(p->pitchRatio - 1) > 1e-3f || fabsf(p->formantRatio - 1) > 1e-3f ||
         p->vibratoDepth > 0 || p->layer2Gain > 0 || p->layer3Gain > 0;
}

SampVoiceEngine *samp_voice_create(int rate) {
  SampVoiceEngine *e = (SampVoiceEngine *)calloc(1, sizeof(SampVoiceEngine));
  if (!e) return NULL;
  e->rate = rate;
  delay_init(&e->comb, 0.05 * rate); delay_init(&e->cho, 0.04 * rate); delay_init(&e->echo, rate);
  delay_init(&e->ref, DELAY_S * rate + 8);
  for (int i = 0; i < 4; i++) delay_init(&e->rc[i], kCombT[i] * rate + 2);
  for (int i = 0; i < 2; i++) delay_init(&e->ap[i], kApT[i] * rate + 2);
  e->echoDelay = 0.28f; e->match = 1;
  e->glide = 1.f - (float)exp(-1.0 / (0.01 * rate));
  e->ek = 1.f - (float)exp(-1.0 / (0.05 * rate));
  samp_voice_set_params(e, samp_voice_default_params(), 1);
  return e;
}

void samp_voice_destroy(SampVoiceEngine *e) {
  if (!e) return;
  samp_nr_destroy(e->nr); pitch_destroy(e->pitch);
  free(e->comb.buf); free(e->cho.buf); free(e->echo.buf); free(e->ref.buf);
  for (int i = 0; i < 4; i++) free(e->rc[i].buf);
  for (int i = 0; i < 2; i++) free(e->ap[i].buf);
  free(e);
}

void samp_voice_set_params(SampVoiceEngine *e, SampVoiceParams raw, int instant) {
  SampVoiceParams p = samp_voice_safe(raw);
  e->p = p;
  bq_set(&e->hp, HP, e->rate, p.highpassHz, 0, 0.707);
  bq_set(&e->low, LOW, e->rate, 200, p.lowShelfDb, 0.707);
  bq_set(&e->peak, PEAK, e->rate, p.peakHz > 0 ? p.peakHz : 1500, p.peakHz > 0 ? p.peakDb : 0, 1);
  bq_set(&e->high, HIGH, e->rate, 3500, p.highShelfDb, 0.707);
  bq_set(&e->lp, LP, e->rate, p.lowpassHz, 0, 0.707);
  for (int i = 0; i < 4; i++) e->rg[i] = fminf(0.93f, (float)pow(10, -3.0 * kCombT[i] / p.reverbSeconds));
  if (p.wet > 0) {
    e->usePitch = needs_pitch(&p);
    if (e->usePitch && !e->pitch) e->pitch = pitch_create(e->rate);
  }
  if (instant) e->wet = p.wet;
}

static int effects_idle(const SampVoiceEngine *e) { return e->p.wet <= 0 && e->wet < 1e-4f; }

int samp_voice_idle(const SampVoiceEngine *e) { return !e->denoiseWanted && effects_idle(e); }

void samp_voice_set_denoise(SampVoiceEngine *e, int on) { e->denoiseWanted = on ? 1 : 0; }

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
    float d = delay_read(&e->ap[i], kApT[i] * e->rate), v = y + d * 0.5f;
    delay_write(&e->ap[i], v);
    y = d - v * 0.5f;
  }
  return y;
}

static void effects_process(SampVoiceEngine *e, float *buf, int n) {
  const SampVoiceParams *p = &e->p;
  const float g = e->glide, mixStep = 1.f / (0.02f * e->rate);
  for (int i = 0; i < n; i++) {
    float x = isfinite(buf[i]) ? buf[i] : 0;
    e->wet += (p->wet - e->wet) * g;
    e->ringMix += (p->ringMix - e->ringMix) * g;
    e->combFb += (p->combFeedback - e->combFb) * g;
    e->chorusMix += (p->chorusMix - e->chorusMix) * g;
    e->drive += (p->drive - e->drive) * g;
    e->compress += (p->compress - e->compress) * g;
    e->echoFb += (p->echoFeedback - e->echoFb) * g;
    e->echoMix += (p->echoMix - e->echoMix) * g;
    e->revMix += (p->reverbMix - e->revMix) * g;
    e->echoDelay += (p->echoDelay - e->echoDelay) * g * 0.3f;

    // 1. Pitch engine (or straight through when the voice only needs tone and room).
    delay_write(&e->ref, x);
    float y = x, ref = x;
    if (e->pitch) {
      float to = e->usePitch ? 1 : 0;
      if (e->pmix < to) e->pmix = fminf(1, e->pmix + mixStep);
      else if (e->pmix > to) e->pmix = fmaxf(0, e->pmix - mixStep);
      if (e->pmix > 0) {
        y = x + (pitch_run(e->pitch, x, p) - x) * e->pmix;
        ref = delay_read(&e->ref, e->pitch->delay * e->pmix + 1);
      }
    }

    // 2. Tone.
    y = bq(&e->lp, bq(&e->high, bq(&e->peak, bq(&e->low, bq(&e->hp, y)))));
    if (e->combFb > 1e-4f && p->combDelay > 0) {
      float d = delay_read(&e->comb, p->combDelay * e->rate);
      delay_write(&e->comb, y + d * e->combFb);
      y += d * 0.7f;
    } else delay_write(&e->comb, y);
    if (e->ringMix > 1e-4f) {
      e->lfo += 0.8 / e->rate; if (e->lfo >= 1) e->lfo -= 1;
      e->ringPhase += (p->ringHz + p->ringSweepHz * sin(2 * M_PI * e->lfo)) / e->rate;
      e->ringPhase -= floor(e->ringPhase);
      y *= 1 - e->ringMix + e->ringMix * (float)sin(2 * M_PI * e->ringPhase);
    }
    delay_write(&e->cho, y);
    if (e->chorusMix > 1e-4f) {
      e->choPhase += 0.9 / e->rate; if (e->choPhase >= 1) e->choPhase -= 1;
      double s = sin(2 * M_PI * e->choPhase);
      y += e->chorusMix * (delay_read(&e->cho, (0.012 + 0.003 * s) * e->rate) + delay_read(&e->cho, (0.019 - 0.004 * s) * e->rate));
    }
    if (e->drive > 0.005f) {
      float k = e->drive * 40, c = clampf(y, -1, 1);
      y = ((1 + k) * c) / (1 + k * fabsf(c));
    }

    // 3. As loud as the original voice, whatever was done to it.
    e->ein += (ref * ref - e->ein) * e->ek;
    e->eout += (y * y - e->eout) * e->ek;
    if (e->ein > 1e-6f) e->match += (clampf(sqrtf(e->ein / (e->eout + 1e-9f)), 0.1f, 4) - e->match) * e->ek;
    y *= e->match;
    if (e->compress > 0.01f) {
      float a = fabsf(y);
      e->lev += (a - e->lev) * (a > e->lev ? g * 5 : g * 0.12f);
      float over = e->lev / 0.06f;
      if (over > 1) y *= powf(over, -0.6f * e->compress);
      y *= 1 + 1.4f * e->compress;
    }

    // 4. Echo and room, then the limiter.
    float ec = delay_read(&e->echo, e->echoDelay * e->rate);
    e->echoTone = e->echoTone * 0.55f + ec * 0.45f;
    delay_write(&e->echo, y + e->echoTone * e->echoFb);
    float w = y + ec * e->echoMix + room(e, y) * e->revMix;
    float v = x * (1 - e->wet) + w * e->wet, a = fabsf(v);
    e->lim = a > e->lim ? a : e->lim * 0.9997f + a * 0.0003f;
    if (e->lim > 0.85f) v *= 0.85f / e->lim;
    buf[i] = v;
  }
}

void samp_voice_process(SampVoiceEngine *e, float *buf, int n) {
  // The reducer is made and dropped on the audio thread only, so no lock is needed.
  if (e->denoiseWanted && !e->nr) e->nr = samp_nr_create(e->rate);
  else if (!e->denoiseWanted && e->nr) { samp_nr_destroy(e->nr); e->nr = NULL; }
  if (e->nr) samp_nr_process(e->nr, buf, n);
  if (!effects_idle(e)) effects_process(e, buf, n);
}

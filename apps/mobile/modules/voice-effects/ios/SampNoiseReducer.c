// See SampNoiseReducer.h. A straight port of apps/web/public/voice-effects/noise-reducer.js (how it
// works is explained there): keep both in step.
#include "SampNoiseReducer.h"
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif

#define SMOOTH 0.8f
#define WINDOW_S 1.5
#define SUBWINDOWS 6
#define BIAS 2.6f
#define DD 0.97f
#define XI_MIN 0.002f
#define MIN_GAIN 0.063f      // -24 dB: steady noise while you speak
#define LOOKAHEAD 4          // frames
#define RING 9               // frames kept (the click detector also looks back)
#define GATE_FLOOR 0.02f     // -34 dB more between your words
#define HANG_S 0.26
#define OWN_VOICE_DB 15.0
#define VOICED 0.52
#define CLICK_RATIO 10.0

struct SampNoiseReducer {
  int n, hop, bins, pos, subLen, subPos, subNext, minLag, maxLag;
  int b80, b150, b1500, b2000, b4000, b7500;
  int hang, hold, voicedRun, steadyRun;
  int64_t frames;
  float gate, release;
  double voiceDb, voiceFall;
  float *mem; // every buffer below is a part of this one block
  float *win, *cosT, *sinT, *overlap, *input, *acc, *ready, *re, *im, *cr, *ci, *level, *noise, *prev;
  float *fr, *fi, *fp; // the last RING frames: spectrum and power
  float *cur, *mins;   // minimum statistics: this sub-window, and the last SUBWINDOWS
};

static void fft(float *re, float *im, const float *cs, const float *sn, int n, int inverse) {
  for (int i = 1, j = 0; i < n; i++) {
    int bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      float t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (int len = 2; len <= n; len <<= 1) {
    int step = n / len, half = len >> 1;
    for (int i = 0; i < n; i += len)
      for (int k = 0; k < half; k++) {
        float wr = cs[k * step], wi = inverse ? sn[k * step] : -sn[k * step];
        int a = i + k, b = a + half;
        float xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
      }
  }
  if (inverse)
    for (int i = 0; i < n; i++) { re[i] /= (float)n; im[i] /= (float)n; }
}

static int bin(const SampNoiseReducer *r, double hz, int rate) {
  int b = (int)floor(hz * r->n / rate + 0.5);
  return b < r->bins - 1 ? b : r->bins - 1;
}

SampNoiseReducer *samp_nr_create(int rate) {
  SampNoiseReducer *r = (SampNoiseReducer *)calloc(1, sizeof(SampNoiseReducer));
  if (!r) return NULL;
  int n = rate >= 40000 ? 1024 : (rate >= 20000 ? 512 : 256), bins = n / 2 + 1;
  r->n = n; r->hop = n / 4; r->bins = bins;
  r->minLag = (int)floor(rate / 420.0);
  r->maxLag = (int)fmin(n / 2, ceil(rate / 75.0));
  size_t lags = (size_t)r->maxLag + 2;
  size_t total = (size_t)n * 9 + lags + (size_t)bins * (4 + RING * 3 + SUBWINDOWS);
  float *m = r->mem = (float *)calloc(total, sizeof(float));
  if (!m) { free(r); return NULL; }
  r->win = m; m += n; r->cosT = m; m += n / 2; r->sinT = m; m += n / 2;
  r->input = m; m += n; r->acc = m; m += n; r->ready = m; m += n;
  r->re = m; m += n; r->im = m; m += n; r->cr = m; m += n; r->ci = m; m += n;
  r->overlap = m; m += lags;
  r->level = m; m += bins; r->noise = m; m += bins; r->prev = m; m += bins; r->cur = m; m += bins;
  r->fr = m; m += bins * RING; r->fi = m; m += bins * RING; r->fp = m; m += bins * RING;
  r->mins = m;
  for (int i = 0; i < n; i++) r->win[i] = (float)sqrt(0.5 - 0.5 * cos(2 * M_PI * i / n));
  for (int i = 0; i < n / 2; i++) {
    r->cosT[i] = (float)cos(2 * M_PI * i / n);
    r->sinT[i] = (float)sin(2 * M_PI * i / n);
  }
  for (int lag = 0; lag < (int)lags; lag++) {
    double s = 0;
    for (int i = 0; i + lag < n; i++) s += r->win[i] * r->win[i + lag];
    r->overlap[lag] = (float)s;
  }
  r->subLen = (int)fmax(1, floor(WINDOW_S * rate / r->hop / SUBWINDOWS + 0.5));
  for (int k = 0; k < bins; k++) r->cur[k] = INFINITY;
  for (int k = 0; k < bins * SUBWINDOWS; k++) r->mins[k] = INFINITY;
  r->b80 = bin(r, 80, rate); r->b150 = bin(r, 150, rate); r->b1500 = bin(r, 1500, rate);
  r->b2000 = bin(r, 2000, rate); r->b4000 = bin(r, 4000, rate); r->b7500 = bin(r, 7500, rate);
  double perS = (double)rate / r->hop;
  r->hang = (int)floor(HANG_S * perS + 0.5);
  r->release = (float)(1 - exp(-1 / (0.05 * perS)));
  r->voiceDb = -200; r->voiceFall = 0.4 / perS;
  return r;
}

void samp_nr_destroy(SampNoiseReducer *r) {
  if (!r) return;
  free(r->mem);
  free(r);
}

int samp_nr_latency(const SampNoiseReducer *r) { return r ? r->n + LOOKAHEAD * r->hop : 0; }

/** 0..1: how clearly the newest frame has a pitch (75-420 Hz), i.e. sounds like a voice. */
static double pitch_clarity(SampNoiseReducer *r, const float *power) {
  int n = r->n;
  memset(r->cr, 0, n * sizeof(float)); memset(r->ci, 0, n * sizeof(float));
  for (int k = r->b80; k <= r->b1500 && k < r->bins; k++) {
    float v = fmaxf(0, power[k] - 2 * BIAS * r->noise[k]);
    r->cr[k] = v; r->cr[n - k] = v;
  }
  fft(r->cr, r->ci, r->cosT, r->sinT, n, 1);
  double r0 = r->cr[0] / r->overlap[0], best = 0;
  if (!(r0 > 1e-12)) return 0;
  for (int lag = r->minLag; lag < r->maxLag; lag++) {
    float v = r->cr[lag];
    if (v > r->cr[lag - 1] && v >= r->cr[lag + 1]) {
      double c = v / r->overlap[lag] / r0;
      if (c > best) best = c;
    }
  }
  return best > 1 ? 1 : best;
}

static double treble(const SampNoiseReducer *r, int64_t t, int back) {
  const float *p = r->fp + ((t - back + RING * 2) % RING) * r->bins;
  double s = 0;
  for (int k = r->b2000; k <= r->b7500; k++) s += p[k];
  return s;
}

/** Gain above 2 kHz for the heard frame: below 1 when it is a burst (key press, knock). */
static float click_gain(const SampNoiseReducer *r, int64_t t) {
  if (t < RING) return 1;
  double now = treble(r, t, LOOKAHEAD);
  double around = fmax(fmax(treble(r, t, RING - 1), treble(r, t, RING - 2)), treble(r, t, 0)) + 1e-9;
  if (now < around * CLICK_RATIO) return 1;
  return (float)fmax(0.1, sqrt(around * CLICK_RATIO * 0.5 / now));
}

static void frame(SampNoiseReducer *r) {
  int n = r->n, hop = r->hop, bins = r->bins;
  float *re = r->re, *im = r->im;
  for (int i = 0; i < n; i++) { re[i] = r->input[i] * r->win[i]; im[i] = 0; }
  fft(re, im, r->cosT, r->sinT, n, 0);
  int64_t t = r->frames++;
  float *nr = r->fr + (t % RING) * bins, *ni = r->fi + (t % RING) * bins, *np = r->fp + (t % RING) * bins;
  for (int k = 0; k < bins; k++) {
    nr[k] = re[k]; ni[k] = im[k];
    float p = np[k] = re[k] * re[k] + im[k] * im[k];
    r->level[k] = t == 0 ? p : SMOOTH * r->level[k] + (1 - SMOOTH) * p;
    if (r->level[k] < r->cur[k]) r->cur[k] = r->level[k];
    float m = r->cur[k];
    for (int u = 0; u < SUBWINDOWS; u++)
      if (r->mins[u * bins + k] < m) m = r->mins[u * bins + k];
    r->noise[k] = m;
  }
  if (++r->subPos == r->subLen) {
    // Sub-window done: keep its minimum, forget the oldest one.
    r->subPos = 0;
    memcpy(r->mins + r->subNext * bins, r->cur, bins * sizeof(float));
    r->subNext = (r->subNext + 1) % SUBWINDOWS;
    for (int k = 0; k < bins; k++) r->cur[k] = INFINITY;
  }

  // --- voice gate, judged on the newest frame (LOOKAHEAD frames before it is heard) ---
  double speech = 0, bed = 0;
  for (int k = r->b150; k <= r->b4000; k++) { speech += np[k]; bed += r->noise[k] * BIAS; }
  double db = 10 * log10(speech / (n * (double)n * 0.25) + 1e-12);
  double snr = 10 * log10((speech + 1e-12) / (bed + 1e-12));
  double clarity = snr > 4 ? pitch_clarity(r, np) : 0;
  int known = r->voiceDb > -199;
  int near = known ? db > r->voiceDb - OWN_VOICE_DB : db > -52;
  r->voicedRun = clarity > VOICED && near && snr > 6 ? r->voicedRun + 1 : 0;
  r->steadyRun = snr > 9 && known && db > r->voiceDb - 12 ? r->steadyRun + 1 : 0;
  int minVoiced = known && r->hold > 0 ? 3 : 5;
  if (r->voicedRun >= minVoiced) {
    if (!known) r->voiceDb = db;
    else if (db > r->voiceDb) r->voiceDb += (db - r->voiceDb) * 0.08;
    else r->voiceDb -= r->voiceFall;
  }
  if (r->voicedRun >= minVoiced) r->hold = r->hang;
  else if (r->steadyRun >= 9 && r->hold > 0) r->hold = r->hold > r->hang / 2 ? r->hold : r->hang / 2;
  else if (r->hold > 0) r->hold--;
  if (r->hold > 0) r->gate += (1 - r->gate) * 0.5f;
  else r->gate -= r->gate * r->release;
  float gate = GATE_FLOOR + (1 - GATE_FLOOR) * r->gate;

  // --- the frame that is heard now ---
  int64_t o = (t - LOOKAHEAD + RING * 2) % RING;
  const float *or = r->fr + o * bins, *oi = r->fi + o * bins, *op = r->fp + o * bins;
  float click = click_gain(r, t);
  for (int k = 0; k < bins; k++) {
    float p = op[k], nEst = fmaxf(r->noise[k] * BIAS, 1e-12f), post = p / nEst;
    float xi = DD * (r->prev[k] / nEst) + (1 - DD) * fmaxf(post - 1, 0);
    if (xi < XI_MIN) xi = XI_MIN;
    float g = xi / (1 + xi);
    if (g < MIN_GAIN) g = MIN_GAIN;
    r->prev[k] = g * g * p;
    if (k < r->b80) g *= 0.1f;
    if (k >= r->b2000) g *= click;
    g *= gate;
    re[k] = or[k] * g; im[k] = oi[k] * g;
    if (k > 0 && k < n - k) { re[n - k] = re[k]; im[n - k] = -im[k]; }
  }
  fft(re, im, r->cosT, r->sinT, n, 1);
  // Four overlapping sqrt-Hann squared windows add up to 2.
  for (int i = 0; i < n; i++) r->acc[i] += re[i] * r->win[i] * 0.5f;
  memcpy(r->ready, r->acc, hop * sizeof(float));
  memmove(r->acc, r->acc + hop, (n - hop) * sizeof(float));
  memset(r->acc + n - hop, 0, hop * sizeof(float));
  memmove(r->input, r->input + hop, (n - hop) * sizeof(float));
}

void samp_nr_process(SampNoiseReducer *r, float *buf, int n) {
  if (!r) return;
  int base = r->n - r->hop;
  for (int i = 0; i < n; i++) {
    float x = buf[i];
    r->input[base + r->pos] = isfinite(x) ? x : 0;
    float y = r->ready[r->pos];
    buf[i] = y > 1 ? 1 : (y < -1 ? -1 : y);
    if (++r->pos == r->hop) { r->pos = 0; frame(r); }
  }
}

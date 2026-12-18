// See SampNoiseReducer.h. Kept line-for-line close to noise-reducer.js so both stay in step.
#include "SampNoiseReducer.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

#define MIN_GAIN 0.125f      // -18 dB
#define SMOOTH 0.7f
#define WINDOW_S 1.5
#define SUBWINDOWS 6
#define BIAS 2.5f
#define DD 0.98f
#define XI_MIN 0.003f

struct SampNoiseReducer {
  int n, hop, bins, pos, subLen, subPos, subNext;
  long frames;
  float *win, *cosT, *sinT, *input, *acc, *ready, *re, *im, *level, *noise, *prev;
  // Minimum statistics: running minimum of this sub-window, and of the last SUBWINDOWS.
  float *cur, *mins;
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

SampNoiseReducer *samp_nr_create(int rate) {
  SampNoiseReducer *r = (SampNoiseReducer *)calloc(1, sizeof(SampNoiseReducer));
  if (!r) return NULL;
  int n = rate >= 32000 ? 512 : 256;
  r->n = n; r->hop = n / 2; r->bins = n / 2 + 1;
  r->win = calloc(n, sizeof(float)); r->cosT = calloc(n / 2, sizeof(float));
  r->sinT = calloc(n / 2, sizeof(float)); r->input = calloc(n, sizeof(float));
  r->acc = calloc(n, sizeof(float)); r->ready = calloc(r->hop, sizeof(float));
  r->re = calloc(n, sizeof(float)); r->im = calloc(n, sizeof(float));
  r->level = calloc(r->bins, sizeof(float)); r->noise = calloc(r->bins, sizeof(float));
  r->prev = calloc(r->bins, sizeof(float));
  r->cur = calloc(r->bins, sizeof(float));
  r->mins = calloc((size_t)r->bins * SUBWINDOWS, sizeof(float));
  if (!r->cur || !r->mins ||!r->win || !r->cosT || !r->sinT || !r->input || !r->acc || !r->ready || !r->re || !r->im ||
      !r->level || !r->noise || !r->prev) {
    samp_nr_destroy(r);
    return NULL;
  }
  for (int i = 0; i < n; i++) r->win[i] = sqrtf(0.5f - 0.5f * cosf(2.f * (float)M_PI * i / n));
  for (int i = 0; i < n / 2; i++) {
    r->cosT[i] = cosf(2.f * (float)M_PI * i / n);
    r->sinT[i] = sinf(2.f * (float)M_PI * i / n);
  }
  r->subLen = (int)fmax(1, round(WINDOW_S * rate / r->hop / SUBWINDOWS));
  for (int k = 0; k < r->bins; k++) r->cur[k] = INFINITY;
  for (int k = 0; k < r->bins * SUBWINDOWS; k++) r->mins[k] = INFINITY;
  return r;
}

void samp_nr_destroy(SampNoiseReducer *r) {
  if (!r) return;
  free(r->win); free(r->cosT); free(r->sinT); free(r->input); free(r->acc); free(r->ready);
  free(r->re); free(r->im); free(r->level); free(r->noise); free(r->prev);
  free(r->cur); free(r->mins);
  free(r);
}

int samp_nr_latency(const SampNoiseReducer *r) { return r ? r->n : 0; }

static void frame(SampNoiseReducer *r) {
  int n = r->n, hop = r->hop;
  float *re = r->re, *im = r->im;
  for (int i = 0; i < n; i++) { re[i] = r->input[i] * r->win[i]; im[i] = 0; }
  fft(re, im, r->cosT, r->sinT, n, 0);
  int first = r->frames++ == 0;
  for (int k = 0; k < r->bins; k++) {
    float p = re[k] * re[k] + im[k] * im[k];
    r->level[k] = first ? p : SMOOTH * r->level[k] + (1 - SMOOTH) * p;
    if (r->level[k] < r->cur[k]) r->cur[k] = r->level[k];
    float m = r->cur[k];
    for (int u = 0; u < SUBWINDOWS; u++)
      if (r->mins[u * r->bins + k] < m) m = r->mins[u * r->bins + k];
    r->noise[k] = m;
    float nEst = fmaxf(r->noise[k] * BIAS, 1e-12f);
    float post = p / nEst;
    float xi = DD * (r->prev[k] / nEst) + (1 - DD) * fmaxf(post - 1, 0);
    if (xi < XI_MIN) xi = XI_MIN;
    float g = xi / (1 + xi);
    if (g < MIN_GAIN) g = MIN_GAIN;
    r->prev[k] = g * g * p;
    re[k] *= g; im[k] *= g;
    if (k > 0 && k < n - k) { re[n - k] = re[k]; im[n - k] = -im[k]; }
  }
  if (++r->subPos == r->subLen) {
    // Sub-window done: keep its minimum, forget the oldest one.
    r->subPos = 0;
    memcpy(r->mins + r->subNext * r->bins, r->cur, r->bins * sizeof(float));
    r->subNext = (r->subNext + 1) % SUBWINDOWS;
    for (int k = 0; k < r->bins; k++) r->cur[k] = INFINITY;
  }
  fft(re, im, r->cosT, r->sinT, n, 1);
  for (int i = 0; i < n; i++) r->acc[i] += re[i] * r->win[i];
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

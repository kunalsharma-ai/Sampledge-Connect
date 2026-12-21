'use client';
import * as React from 'react';

/**
 * Voice-message waveforms, worked out on this device from the audio itself (no server work,
 * no stored data): the clip is decoded once when its player scrolls into view and reduced to
 * `BARS` peaks, kept in memory for the session. Skipped when the browser asks to save data.
 */
export const WAVEFORM_BARS = 40;
const cache = new Map<string, number[]>();
const keyOf = (src: string) => src.split('?')[0]!;

export function peaksOf(channel: Float32Array, bars = WAVEFORM_BARS): number[] {
  const size = Math.max(1, Math.floor(channel.length / bars));
  const out: number[] = [];
  for (let b = 0; b < bars; b++) {
    let peak = 0;
    const end = Math.min(channel.length, (b + 1) * size);
    // Every 8th sample is plenty for a 40-bar picture and keeps long notes cheap.
    for (let i = b * size; i < end; i += 8) peak = Math.max(peak, Math.abs(channel[i]!));
    out.push(peak);
  }
  const max = Math.max(...out, 0.01);
  return out.map((p) => Math.max(0.08, p / max));
}

export function useWaveform(src: string | null, target: React.RefObject<HTMLElement | null>) {
  const [peaks, setPeaks] = React.useState<number[] | null>(() =>
    src ? (cache.get(keyOf(src)) ?? null) : null,
  );
  React.useEffect(() => {
    if (!src) return;
    const hit = cache.get(keyOf(src));
    if (hit) return setPeaks(hit);
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData || typeof window.AudioContext === 'undefined') return;
    const el = target.current;
    if (!el) return;
    let live = true;
    const io = new IntersectionObserver(async (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      try {
        const buf = await (await fetch(src, { credentials: 'include' })).arrayBuffer();
        const ctx = new AudioContext();
        try {
          const audio = await ctx.decodeAudioData(buf);
          const p = peaksOf(audio.getChannelData(0));
          cache.set(keyOf(src), p);
          if (live) setPeaks(p);
        } finally {
          void ctx.close();
        }
      } catch {
        /* the plain slider stays */
      }
    });
    io.observe(el);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [src, target]);
  return peaks;
}

'use client';
import * as React from 'react';
import type { Scene } from '@sampledge/contracts';

let ctx: AudioContext | null = null;

/** Plays a scene tune with the Web Audio API (soft sine tones, short fade so nothing clicks). */
export function playTune(notes: NonNullable<Scene['sound']>['notes']) {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return;
  ctx ??= new AudioContext();
  void ctx.resume();
  let at = ctx.currentTime + 0.05;
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = n.hz;
    const len = n.ms / 1000;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.25, at + 0.02);
    gain.gain.setValueAtTime(0.25, at + len * 0.8);
    gain.gain.linearRampToValueAtTime(0, at + len * 0.95);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + len);
    at += len;
  }
}

/** Plays the scene's tune once when it changes, with a button to hear it again. */
export function SceneSound({ sound }: { sound: NonNullable<Scene['sound']> }) {
  React.useEffect(() => {
    playTune(sound.notes);
    // Only when the tune itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound.id]);
  return (
    <button
      type="button"
      onClick={() => playTune(sound.notes)}
      className="rounded-full border border-border bg-surface-raised px-4 py-1.5 text-label font-semibold"
      data-testid="scene-sound"
    >
      🔊 Play again
    </button>
  );
}

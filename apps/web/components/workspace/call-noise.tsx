'use client';
import * as React from 'react';
import { AlertTriangle, AudioWaveform } from 'lucide-react';
import { NOISE_LEVELS, NOISE_LEVEL_INFO, type NoiseLevel } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useCallNoise } from '@/lib/voice-changer';
import { useVoiceEffectPrefs } from '@/lib/voice-effect-prefs';

/**
 * Off / Standard / Strong. Saved to my account (with my voice settings), so every device uses
 * it, and applied to the call in progress at once. All processing happens on this device.
 */
export function NoiseCancellationPicker({ jitsiNote = false }: { jitsiNote?: boolean }) {
  const { prefs, setNoise } = useVoiceEffectPrefs();
  const { error } = useCallNoise();
  const level = prefs.noise;
  return (
    <div data-testid="noise-cancellation">
      <div
        role="radiogroup"
        aria-label="Noise cancellation"
        className="grid grid-cols-3 gap-1 rounded-lg border border-border bg-surface-2 p-1"
      >
        {NOISE_LEVELS.map((l: NoiseLevel) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={level === l}
            data-testid={`noise-${l}`}
            onClick={() => setNoise(l)}
            className={cn(
              'rounded-md px-2 py-1.5 text-label transition-colors',
              level === l
                ? 'bg-accent text-accent-fg shadow-sm'
                : 'text-text-subtle hover:bg-surface hover:text-text',
            )}
          >
            {NOISE_LEVEL_INFO[l].label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-meta text-text-subtle">{NOISE_LEVEL_INFO[level].hint}</p>
      {error ? (
        <p className="mt-2 flex items-start gap-1.5 text-meta text-warning" role="status">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
      {jitsiNote ? (
        <p className="mt-2 text-meta text-text-subtle">
          Jitsi Meet calls use Off or Standard (Strong counts as Standard there), from the next call
          you join.
        </p>
      ) : null}
    </div>
  );
}

/** Settings → Calls. */
export function NoiseCancellationCard() {
  return (
    <section className="mt-6 rounded-xl border border-border p-4" data-testid="noise-card">
      <div className="mb-3 flex items-start gap-3">
        <AudioWaveform className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">Noise cancellation</p>
          <p className="mt-0.5 text-meta text-text-subtle">
            Cleans background noise out of your microphone in voice and video calls, on this device
            only (no AI service, nothing recorded). It runs before any voice effect. Saved to your
            account and used on all your devices.
          </p>
        </div>
      </div>
      <NoiseCancellationPicker jitsiNote />
    </section>
  );
}

/** The in-call panel (control bar → Noise cancellation). */
export function NoiseCancellationPanel() {
  return (
    <div className="p-3">
      <p className="mb-2 text-label text-text">Noise cancellation</p>
      <NoiseCancellationPicker />
    </div>
  );
}

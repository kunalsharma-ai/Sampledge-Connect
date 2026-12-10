'use client';
import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CircleSlash,
  Loader2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Stethoscope,
  XCircle,
} from 'lucide-react';
import { MISSED_SOUNDS, RINGTONES, callSoundName, type CallSoundPrefs } from '@sampledge/contracts';
import { Badge, Button, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useCallSounds, usePreview } from '@/lib/call-sounds';
import { runCallTest, type DeviceCheck } from '@/lib/call-test';

type RingKey = 'voice' | 'video' | 'groupVoice' | 'groupVideo' | 'business';

const ROWS: { key: RingKey; label: string; hint: string }[] = [
  { key: 'voice', label: 'Voice calls', hint: 'One-to-one voice calls' },
  { key: 'video', label: 'Video calls', hint: 'One-to-one video calls' },
  { key: 'groupVoice', label: 'Group voice calls', hint: 'Groups and channels' },
  { key: 'groupVideo', label: 'Group video calls', hint: 'Groups and channels' },
  {
    key: 'business',
    label: 'Business calls',
    hint: 'Calls in your organization’s workspace (SampConnect Network calls are personal)',
  },
];

/**
 * Settings → Calls and ringtones: a ringtone per kind of call with preview, the missed-call
 * sound, volume, vibration, mute incoming calls, the calling tone, and restore defaults.
 * Saved to the account, so every device rings the same way.
 */
export function CallSoundsCard() {
  const { prefs, save, reset } = useCallSounds();
  const preview = usePreview();
  return (
    <section className="mt-6 rounded-xl border border-border p-4" data-testid="call-sounds">
      <div className="flex items-start gap-3">
        <Music2 className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">Calls and ringtones</p>
          <p className="mt-0.5 text-meta text-text-subtle">
            SampConnect’s own ringtones. Pick one for each kind of call and press play to hear it.
            Your choice is saved to your account and used on all your devices.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={reset} aria-label="Restore default ringtones">
          <RotateCcw /> Defaults
        </Button>
      </div>

      <div className="mt-4 divide-y divide-border rounded-lg border border-border">
        {ROWS.map((r) => (
          <SoundRow
            key={r.key}
            label={r.label}
            hint={r.hint}
            value={prefs[r.key]}
            options={[
              ...(r.key === 'business' ? [{ id: 'same', name: 'Same as personal' }] : []),
              ...RINGTONES.map((t) => ({ id: t.id, name: t.name })),
              { id: 'none', name: 'None (silent)' },
            ]}
            onChange={(v) => save({ [r.key]: v } as Partial<CallSoundPrefs>)}
            preview={preview}
            volume={prefs.volume}
          />
        ))}
        <SoundRow
          label="Missed calls"
          hint="Plays once when a call rings out"
          value={prefs.missed}
          options={[
            ...MISSED_SOUNDS.map((t) => ({ id: t.id, name: t.name })),
            { id: 'none', name: 'None' },
          ]}
          onChange={(v) => save({ missed: v as CallSoundPrefs['missed'] })}
          preview={preview}
          volume={prefs.volume}
        />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 rounded-lg border border-border p-3">
          <span className="flex items-center justify-between text-label text-text">
            Ringtone volume <span className="text-meta text-text-muted">{prefs.volume}%</span>
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={prefs.volume}
            aria-valuetext={`${prefs.volume}%`}
            onChange={(e) => save({ volume: Number(e.target.value) })}
            className="accent-[var(--sc-color-accent)]"
          />
        </label>
        <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
          <Toggle
            label="Vibrate when ringing"
            hint="Phones and tablets that support it"
            on={prefs.vibrate}
            onChange={(v) => save({ vibrate: v })}
          />
          <Toggle
            label="Mute incoming calls"
            hint="Calls still show, without sound"
            on={prefs.muteIncoming}
            onChange={(v) => save({ muteIncoming: v })}
          />
          <Toggle
            label="Calling tone"
            hint="Hear a soft tone while the other side rings"
            on={prefs.ringback}
            onChange={(v) => save({ ringback: v })}
          />
        </div>
      </div>
    </section>
  );
}

function SoundRow({
  label,
  hint,
  value,
  options,
  onChange,
  preview,
  volume,
}: {
  label: string;
  hint: string;
  value: string;
  options: { id: string; name: string }[];
  onChange: (v: string) => void;
  preview: ReturnType<typeof usePreview>;
  volume: number;
}) {
  const playable = value !== 'none' && value !== 'same';
  const playing = preview.playing === value;
  return (
    <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-label text-text">{label}</p>
        <p className="text-meta text-text-subtle">{hint}</p>
      </div>
      <select
        aria-label={`${label} ringtone`}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          preview.play(e.target.value, volume);
        }}
        className="h-9 min-w-48 rounded-md border border-border bg-surface px-2 text-body text-text"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        variant="secondary"
        disabled={!playable}
        aria-label={playing ? `Stop ${callSoundName(value)}` : `Play ${callSoundName(value)}`}
        onClick={() => (playing ? preview.stop() : preview.play(value, volume))}
      >
        {playing ? <Pause /> : <Play />}
      </Button>
    </div>
  );
}

function Toggle({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3">
      <span className="min-w-0 flex-1">
        <span className="block text-label text-text">{label}</span>
        <span className="block text-meta text-text-subtle">{hint}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={cn(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors',
          on ? 'bg-accent' : 'bg-border-strong',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform',
            on ? 'translate-x-[22px]' : 'translate-x-0.5',
          )}
        />
      </button>
    </label>
  );
}

const ICONS = {
  ok: <CheckCircle2 className="size-4 text-success" />,
  warn: <AlertTriangle className="size-4 text-warning" />,
  fail: <XCircle className="size-4 text-danger" />,
  skip: <CircleSlash className="size-4 text-text-subtle" />,
};

/**
 * Settings → Test calls: runs the server's checks and a real connection test from this device,
 * and says in plain words what's wrong and how to fix it.
 */
export function CallDiagnosticsCard({ autoRun }: { autoRun?: boolean }) {
  const { getAccessToken } = useAuth();
  const [checks, setChecks] = React.useState<DeviceCheck[] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = React.useCallback(async () => {
    setBusy(true);
    setChecks([]);
    try {
      await runCallTest(await getAccessToken(), setChecks);
    } finally {
      setBusy(false);
    }
  }, [getAccessToken]);
  React.useEffect(() => {
    if (autoRun) void run();
  }, [autoRun, run]);
  const failed = checks?.filter((c) => c.status === 'fail').length ?? 0;
  const warned = checks?.filter((c) => c.status === 'warn').length ?? 0;
  return (
    <section
      id="call-test"
      className="mt-6 rounded-xl border border-border p-4"
      data-testid="call-diagnostics"
    >
      <div className="flex items-start gap-3">
        <Stethoscope className="mt-0.5 size-4 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-label text-text">Test calls</p>
            {checks && !busy ? (
              <Badge tone={failed ? 'warning' : warned ? 'neutral' : 'success'}>
                {failed
                  ? `${failed} problem${failed > 1 ? 's' : ''}`
                  : warned
                    ? 'Works, with notes'
                    : 'All good'}
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-meta text-text-subtle">
            Checks the call server and makes a real test connection from this device and network,
            then tells you exactly what to fix if voice or video calls don’t connect.
          </p>
        </div>
        <Button size="sm" onClick={() => void run()} loading={busy}>
          {checks ? 'Run again' : 'Run test'}
        </Button>
      </div>
      {checks?.length ? (
        <ol className="mt-4 space-y-2" aria-live="polite">
          {checks.map((c) => (
            <li
              key={c.id}
              className={cn(
                'rounded-lg border px-3 py-2',
                c.status === 'fail'
                  ? 'border-danger/40 bg-danger/5'
                  : c.status === 'warn'
                    ? 'border-warning/40 bg-warning/5'
                    : 'border-border',
              )}
              data-testid={`check-${c.id}`}
              data-status={c.running ? 'running' : c.status}
            >
              <p className="flex items-center gap-2 text-label text-text">
                {c.running ? (
                  <Loader2 className="size-4 animate-spin text-text-muted" />
                ) : (
                  ICONS[c.status]
                )}
                {c.label}
              </p>
              <p className="mt-0.5 pl-6 text-meta text-text-muted">{c.detail}</p>
              {c.fix ? (
                <p className="mt-1 pl-6 text-meta text-text">
                  <span className="font-semibold">How to fix: </span>
                  {c.fix}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}

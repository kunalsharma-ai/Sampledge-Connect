'use client';
import * as React from 'react';
import { ConnectionQuality, type Room } from 'livekit-client';
import { Check, Gauge, Signal, SignalLow, SignalMedium, WifiOff } from 'lucide-react';
import { cn } from '@sampledge/ui';
import {
  CALL_VIDEO_PRESETS,
  CALL_VIDEO_QUALITIES,
  describeCallStats,
  resolutionLabel,
  type CallVideoQuality,
} from '@sampledge/contracts';
import {
  applyVideoQuality,
  limitationText,
  loadVideoQuality,
  useCallStats,
} from '@/lib/call-quality';

const QUALITY_TEXT: Record<ConnectionQuality, [string, string, typeof Signal]> = {
  [ConnectionQuality.Excellent]: ['Excellent', 'text-success', Signal],
  [ConnectionQuality.Good]: ['Good', 'text-success', SignalMedium],
  [ConnectionQuality.Poor]: ['Weak', 'text-warning', SignalLow],
  [ConnectionQuality.Lost]: ['Lost', 'text-danger', WifiOff],
  [ConnectionQuality.Unknown]: ['Checking', 'text-white/60', Signal],
};

/**
 * "Quality" tab of the call settings: pick how sharp my camera is (Auto HD, Full HD, HD, Data
 * saver; saved on this device, applied at once) and see the live numbers for what I send and
 * what arrives from each person.
 */
export function CallQualityPanel({
  room,
  nameOf,
}: {
  room: Room;
  nameOf: (identity: string) => string;
}) {
  const [q, setQ] = React.useState<CallVideoQuality>('auto');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  React.useEffect(() => setQ(loadVideoQuality()), []);
  const stats = useCallStats(room);
  const [ql, tone, Icon] = QUALITY_TEXT[stats.quality] ?? QUALITY_TEXT[ConnectionQuality.Unknown];
  const why = limitationText(stats.limitedBy);

  const choose = async (next: CallVideoQuality) => {
    if (next === q || busy) return;
    setQ(next);
    setErr(null);
    setBusy(true);
    try {
      await applyVideoQuality(room, next);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'The camera could not switch quality.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="call-quality-panel">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
          <p className="text-[11px] uppercase tracking-wider text-white/50">Connection</p>
          <p className={cn('mt-0.5 flex items-center gap-1.5 text-label font-semibold', tone)}>
            <Icon className="size-4" /> {ql}
          </p>
          <p className="text-meta text-white/50">
            {stats.rttMs != null ? `${stats.rttMs} ms to server` : 'Measuring…'}
          </p>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
          <p className="text-[11px] uppercase tracking-wider text-white/50">You send</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-label font-semibold text-white">
            <Gauge className="size-4 text-accent" />
            {stats.sending ? resolutionLabel(stats.sending.height) || 'Video' : 'Camera off'}
          </p>
          <p className="truncate text-meta text-white/50" data-testid="quality-sending">
            {stats.sending ? describeCallStats(stats.sending) : 'Turn your camera on to see'}
          </p>
        </div>
      </div>
      {why ? (
        <p className="rounded-md bg-warning/15 px-2.5 py-1.5 text-meta text-[#FCD58A]">{why}</p>
      ) : null}

      <div role="radiogroup" aria-label="Video quality" className="space-y-1.5">
        <p className="text-meta text-white/70">My video quality (this device)</p>
        {CALL_VIDEO_QUALITIES.map((id) => {
          const p = CALL_VIDEO_PRESETS[id];
          const on = q === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={`quality-${id}`}
              disabled={busy}
              onClick={() => void choose(id)}
              className={cn(
                'flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition',
                on
                  ? 'border-accent/70 bg-accent/15'
                  : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]',
              )}
            >
              <span
                className={cn(
                  'mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border',
                  on ? 'border-accent bg-accent text-white' : 'border-white/30',
                )}
              >
                {on ? <Check className="size-3" /> : null}
              </span>
              <span className="min-w-0">
                <span className="block text-label font-medium text-white">{p.label}</span>
                <span className="block text-meta text-white/55">{p.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {stats.receiving.size ? (
        <div className="space-y-1">
          <p className="text-meta text-white/70">Arriving now</p>
          {[...stats.receiving].map(([id, s]) => (
            <p
              key={id}
              className="flex items-center justify-between gap-2 rounded-md bg-white/5 px-2.5 py-1.5 text-meta"
            >
              <span className="truncate text-white/85">{nameOf(id)}</span>
              <span className="shrink-0 text-white/55">{describeCallStats(s)}</span>
            </p>
          ))}
          <p className="text-[11px] text-white/40">
            Small tiles get a smaller picture on purpose; pin or enlarge someone to get their HD
            video.
          </p>
        </div>
      ) : null}
      {err ? <p className="text-meta text-[#ff8a8a]">{err}</p> : null}
    </div>
  );
}

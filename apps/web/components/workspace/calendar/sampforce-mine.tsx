'use client';
import { SampAppLogo } from '@/components/samp-app-logo';
import * as React from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import type { MySampforceSync } from '@sampledge/contracts';
import { Button, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { useCalendarApi } from '@/lib/calendar';
import { useEngineChange } from '@/lib/engine';
import { Switch } from '../../network/profile';

function ago(iso: string | null) {
  if (!iso) return 'never';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

/**
 * Calendar header: my meetings in SampForce. The chip shows the state at a glance; the panel
 * has Sync now, the last successful sync, what's waiting or failed, and my own on/off switch.
 */
export function MySampforceSyncButton({ online }: { online: boolean }) {
  const api = useCalendarApi();
  const { toast } = useToast();
  const [s, setS] = React.useState<MySampforceSync | null>(null);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<'sync' | 'toggle' | null>(null);
  const [, tick] = React.useState(0);
  const boxRef = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(() => api.mySampforce().then(setS, () => undefined), [api]);
  React.useEffect(() => void load(), [load]);
  useEngineChange(['calendar', 'meetings'], (e) => {
    if (e.type === 'reconnected' || (e.type === 'calendar' && e.area === 'sync')) void load();
  });
  // "2 min ago" keeps moving.
  React.useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  // Hidden unless SampConnect turned SampForce on and an admin gave this person meeting sync.
  // Losing access sends calendar:changed, so the chip and panel disappear at once.
  if (!s?.available) return null;
  const tone = !s.enabled
    ? 'text-text-subtle ring-border'
    : s.failed
      ? 'text-danger ring-danger/40'
      : s.pending
        ? 'text-warning ring-warning/40'
        : 'text-success ring-success/40';
  const label = !s.enabled
    ? 'off'
    : s.failed
      ? `${s.failed} failed`
      : s.pending
        ? 'syncing…'
        : `synced ${ago(s.lastSuccessAt)}`;

  const syncNow = async () => {
    setBusy('sync');
    try {
      const r = await api.syncNow();
      setS(r.status);
      toast({
        title: r.status.failed ? 'Some meetings didn’t reach SampForce' : 'Sent to SampForce',
        description: r.status.failed
          ? (r.status.lastError?.message ?? 'Open the panel to see why.')
          : `${r.queued} meetings and blocks checked${r.retried ? `, ${r.retried} retried` : ''}. SampForce updates the same events, so nothing is duplicated.`,
      });
    } catch (e) {
      toast({
        title: 'Sync didn’t start',
        description: e instanceof ApiFailure ? e.error.message : 'Try again in a moment.',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        data-testid="sync-chip"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          'flex items-center gap-1.5 rounded-full px-2.5 py-1 text-meta font-medium ring-1 transition-colors hover:bg-surface-raised',
          tone,
        )}
        title="My meetings in SampForce"
      >
        <RefreshCw
          className={cn('size-3.5', (busy === 'sync' || s.pending > 0) && 'animate-spin')}
        />
        <SampAppLogo app="sampforce" size={16} entrance={false} hover={false} decorative />
        <span className="hidden sm:inline">SampForce ·</span> {label}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="My meetings in SampForce"
          className="absolute left-0 top-full z-50 mt-2 max-h-[min(480px,calc(100dvh-8rem))] w-[min(340px,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-border bg-surface p-4 shadow-xl"
          data-testid="sampforce-mine"
        >
          <div className="flex items-start gap-3">
            <SampAppLogo app="sampforce" size={36} tile decorative />
            <div className="min-w-0 flex-1">
              <p className="text-label text-text">My meetings in SampForce</p>
              <p className="text-meta text-text-subtle">
                {s.scope === 'all'
                  ? 'Every meeting you organize and every time you block appears in your SampForce calendar. Changes and cancellations follow.'
                  : 'Your meetings with clients appear in SampForce. Other meetings show there as busy time.'}
              </p>
            </div>
          </div>
          <label className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-surface-sunken/70 px-3 py-2 text-meta text-text">
            Send my meetings to SampForce
            <Switch
              checked={s.enabled}
              label="Send my meetings to SampForce"
              onChange={(v) => {
                setBusy('toggle');
                void api
                  .setMySampforce(v)
                  .then(setS)
                  .finally(() => setBusy(null));
              }}
            />
          </label>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {(
              [
                ['Synced', s.synced, 'text-success'],
                ['Waiting', s.pending, 'text-warning'],
                ['Failed', s.failed, 'text-danger'],
              ] as const
            ).map(([k, v, c]) => (
              <div key={k} className="rounded-lg border border-border px-2 py-1.5">
                <dd className={cn('font-display text-h3', v ? c : 'text-text-muted')}>{v}</dd>
                <dt className="text-[11px] text-text-subtle">{k}</dt>
              </div>
            ))}
          </dl>
          <p className="mt-3 flex items-center gap-1.5 text-meta text-text-muted">
            <CheckCircle2 className="size-3.5 text-success" /> Last successful sync:{' '}
            <span className="text-text" data-testid="sampforce-last-sync">
              {ago(s.lastSuccessAt)}
            </span>
          </p>
          {s.lastError && s.failed ? (
            <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-2.5 py-2 text-meta text-danger">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span className="min-w-0 break-words">
                {s.lastError.title ? `${s.lastError.title}: ` : ''}
                {s.lastError.message}
              </span>
            </p>
          ) : null}
          <Button
            className="mt-3 w-full"
            size="sm"
            disabled={!online || !s.enabled || busy !== null}
            loading={busy === 'sync'}
            onClick={() => void syncNow()}
            data-testid="sampforce-sync-now"
          >
            <RefreshCw /> Sync now
          </Button>
        </div>
      ) : null}
    </div>
  );
}

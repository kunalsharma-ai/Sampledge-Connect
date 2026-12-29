'use client';

import * as React from 'react';
import { CalendarClock, Clock, Eye, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  DEFAULT_STATUS_HOURS,
  STATUS_ADJUST_STEPS_HOURS,
  STATUS_DURATION_PRESETS,
  STATUS_MIN_LEAD_MS,
  checkStatusExpiryChange,
  formatStatusCountdown,
  statusCountdownSpoken,
  statusDurationLabel,
  statusDurationMinutes,
  statusEndLabel,
  statusLatestEnd,
  statusTimerTone,
  toLocalInputValue,
  type NetworkStatus,
  DEFAULT_STATUS_ALERTS,
  type StatusAlerts,
} from '@sampledge/contracts';
import { statusBackgroundCss } from '@sampledge/design-tokens';
import { Button, Dialog, DialogContent, Input, Switch, cn, useToast } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { newActionId, useNet, useNetwork, useStatusFeed } from '@/lib/network';
import { serverNow, useTimeLeft } from '@/lib/server-clock';
import { errorText } from './ui';

// ─── Countdown ───────────────────────────────────────────────────────────────

const TONE_OVERLAY = {
  normal: 'bg-black/45 text-white',
  warning: 'bg-amber-500/85 text-black',
  critical: 'bg-red-600/90 text-white',
} as const;
const TONE_CARD = {
  normal: 'bg-surface-raised text-text-muted ring-border',
  warning: 'bg-warning/15 text-warning ring-warning/30',
  critical: 'bg-danger/10 text-danger ring-danger/30',
} as const;

/**
 * The small corner countdown: a clock and the time left ("23h 45m", "45m", "59s"), counted
 * from the server's end time with the server clock. Amber when little is left, red at the end.
 * `overlay` sits on photos and videos (dark glass, readable in light and dark mode); `card`
 * sits on app surfaces.
 */
export function StatusTimer({
  status,
  variant = 'overlay',
  className,
}: {
  status: Pick<NetworkStatus, 'expiresAt' | 'createdAt'> & { durationMinutes?: number };
  variant?: 'overlay' | 'card';
  className?: string;
}) {
  const left = useTimeLeft(status.expiresAt);
  const total = statusDurationMinutes(status) * 60_000;
  const tone = statusTimerTone(left, total);
  return (
    <span
      role="timer"
      aria-live="off"
      aria-label={`Disappears in ${statusCountdownSpoken(left)}`}
      title={`Disappears ${statusEndLabel(Date.parse(status.expiresAt), serverNow())}`}
      data-testid="status-timer"
      data-tone={tone}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none transition-colors',
        variant === 'overlay'
          ? cn(TONE_OVERLAY[tone], 'backdrop-blur-sm')
          : cn(TONE_CARD[tone], 'ring-1'),
        className,
      )}
    >
      <Clock className="size-3" aria-hidden />
      {formatStatusCountdown(left)}
    </span>
  );
}

// ─── Choosing a duration (composer) ──────────────────────────────────────────

export type DurationChoice = { hours: number; at: null } | { hours: null; at: number };
export const DEFAULT_DURATION: DurationChoice = { hours: DEFAULT_STATUS_HOURS, at: null };

/** Body fields for POST /v1/network/statuses. */
export function durationBody(c: DurationChoice) {
  return c.at !== null
    ? { expiresInHours: DEFAULT_STATUS_HOURS, expiresAt: new Date(c.at).toISOString() }
    : { expiresInHours: c.hours, expiresAt: null };
}

/** "Visible for 24 hours · disappears Tomorrow 18:30". */
export function durationSummary(c: DurationChoice, now = serverNow()): string {
  const end = c.at ?? now + c.hours * 3_600_000;
  const words =
    c.at !== null ? statusDurationLabel((end - now) / 60_000) : statusDurationLabel(c.hours * 60);
  return `Visible for ${words} · disappears ${statusEndLabel(end, now)}`;
}

/**
 * Status Duration: 1, 3, 6, 12, 24 (default), 48, 72 hours, 7 days, or a custom date and time
 * (in the device's time zone; sent as UTC). Presets above the organization maximum are hidden.
 */
export function StatusDurationPicker({
  value,
  onChange,
  maxHours = 168,
}: {
  value: DurationChoice;
  onChange: (c: DurationChoice) => void;
  maxHours?: number;
}) {
  const [custom, setCustom] = React.useState(value.at !== null);
  const now = serverNow();
  const min = now + STATUS_MIN_LEAD_MS + 60_000;
  const max = statusLatestEnd(now, maxHours);
  const customAt = value.at ?? now + DEFAULT_STATUS_HOURS * 3_600_000;
  const bad = value.at !== null && (value.at < now + STATUS_MIN_LEAD_MS || value.at > max);
  return (
    <div className="flex flex-col gap-2" data-testid="status-duration">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Status duration">
        {STATUS_DURATION_PRESETS.filter((p) => p.hours <= maxHours).map((p) => {
          const on = !custom && value.hours === p.hours;
          return (
            <button
              key={p.hours}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setCustom(false);
                onChange({ hours: p.hours, at: null });
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-meta transition-colors',
                on
                  ? 'border-accent bg-accent-soft font-semibold text-text'
                  : 'border-border text-text-muted hover:border-border-strong hover:text-text',
              )}
            >
              {p.label}
              {p.hours === DEFAULT_STATUS_HOURS ? (
                <span className="ml-1 text-[10px] font-normal text-text-subtle">default</span>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          onClick={() => {
            setCustom(true);
            onChange({ hours: null, at: Math.min(Math.max(customAt, min), max) });
          }}
          className={cn(
            'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-meta transition-colors',
            custom
              ? 'border-accent bg-accent-soft font-semibold text-text'
              : 'border-border text-text-muted hover:border-border-strong hover:text-text',
          )}
        >
          <CalendarClock className="size-3.5" aria-hidden /> Custom
        </button>
      </div>
      {custom ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="datetime-local"
            aria-label="Disappears at"
            className="h-9 w-auto"
            value={toLocalInputValue(customAt)}
            min={toLocalInputValue(min)}
            max={toLocalInputValue(max)}
            onChange={(e) => {
              const t = new Date(e.target.value).getTime();
              if (Number.isFinite(t)) onChange({ hours: null, at: t });
            }}
          />
          <span className="text-meta text-text-subtle">
            {Intl.DateTimeFormat().resolvedOptions().timeZone}
          </span>
        </div>
      ) : null}
      <p
        className={cn(
          'flex items-center gap-1.5 text-meta',
          bad ? 'text-danger' : 'text-text-muted',
        )}
        data-testid="status-duration-summary"
      >
        <Clock className="size-3.5" aria-hidden />
        {bad
          ? `Pick a time between a minute from now and ${statusDurationLabel(maxHours * 60)} ahead.`
          : durationSummary(value, now)}
      </p>
    </div>
  );
}

export function durationChoiceValid(c: DurationChoice, maxHours = 168): boolean {
  if (c.at === null) return c.hours <= maxHours;
  const now = serverNow();
  return c.at >= now + STATUS_MIN_LEAD_MS && c.at <= statusLatestEnd(now, maxHours);
}

/** The organization's maximum for you (168 hours unless it set less). */
export function useMaxStatusHours(): number {
  // The network profile carries no policy; the server enforces it and says why if refused.
  return 168;
}

// ─── Managing a published status ────────────────────────────────────────────

/** Sends the new end time (queued offline; every device and viewer updates live). */
function useSetExpiry() {
  const net = useNetwork();
  const { toast } = useToast();
  return React.useCallback(
    async (s: NetworkStatus, at: number) => {
      try {
        const r = await net.act({
          method: 'PUT',
          path: `/v1/network/statuses/${s.statusId}/expiry`,
          body: { clientActionId: newActionId(), expiresAt: new Date(at).toISOString() },
          label: 'Status duration',
          scopes: ['statuses'],
        });
        toast({
          title: r === null ? 'Change queued' : 'Duration updated',
          description:
            r === null
              ? 'It applies when you’re back online.'
              : `Now disappears ${statusEndLabel(at, serverNow())}.`,
          tone: 'success',
        });
        return true;
      } catch (e) {
        toast({ title: 'Couldn’t change it', description: errorText(e), tone: 'danger' });
        return false;
      }
    },
    [net, toast],
  );
}

/**
 * Manage duration for one status: extend or shorten by steps, pick an exact end, or go back
 * to 24 hours from when it was posted. An ended status can't come back (post it again).
 */
export function ManageDurationDialog({
  status,
  onDone,
  maxHours = 168,
}: {
  status: NetworkStatus;
  onDone: () => void;
  maxHours?: number;
}) {
  const setExpiry = useSetExpiry();
  const left = useTimeLeft(status.expiresAt);
  const now = serverNow();
  const current = Date.parse(status.expiresAt);
  const created = Date.parse(status.createdAt);
  const [target, setTarget] = React.useState(current);
  React.useEffect(() => setTarget(Date.parse(status.expiresAt)), [status.expiresAt]);
  const problem =
    target === current
      ? null
      : checkStatusExpiryChange({
          nowMs: now,
          createdAtMs: created,
          currentMs: current,
          targetMs: target,
          maxHours,
        });
  const latest = statusLatestEnd(created, maxHours);
  const can = (at: number) =>
    !checkStatusExpiryChange({
      nowMs: now,
      createdAtMs: created,
      currentMs: current,
      targetMs: at,
      maxHours,
    });
  const reset = created + DEFAULT_STATUS_HOURS * 3_600_000;
  return (
    <Dialog open onOpenChange={(o) => !o && onDone()}>
      <DialogContent
        title="Manage duration"
        description="Extend or shorten how long this status stays up. Everyone who can see it gets the new time at once."
      >
        <div className="flex flex-col gap-4" data-testid="manage-duration">
          {left <= 0 ? (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-label text-danger">
              This status has ended. Post it again to share it.
            </p>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-raised px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-meta text-text-subtle">Disappears</p>
                <p className="text-label text-text">{statusEndLabel(target, now)}</p>
                <p className="text-meta text-text-muted">
                  {statusDurationLabel((target - created) / 60_000)} in total
                  {target !== current ? ` · was ${statusEndLabel(current, now)}` : ''}
                </p>
              </div>
              <StatusTimer
                status={{
                  ...status,
                  expiresAt: new Date(target).toISOString(),
                  durationMinutes: (target - created) / 60_000,
                }}
                variant="card"
              />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <p className="text-meta font-semibold text-text">Extend</p>
            <div className="flex flex-wrap gap-1.5">
              {STATUS_ADJUST_STEPS_HOURS.map((h) => (
                <Button
                  key={h}
                  size="sm"
                  variant="secondary"
                  disabled={left <= 0 || !can(target + h * 3_600_000)}
                  onClick={() => setTarget(target + h * 3_600_000)}
                >
                  <Plus className="size-3.5" /> {h}h
                </Button>
              ))}
            </div>
            <p className="text-meta font-semibold text-text">Shorten</p>
            <div className="flex flex-wrap gap-1.5">
              {STATUS_ADJUST_STEPS_HOURS.map((h) => (
                <Button
                  key={h}
                  size="sm"
                  variant="secondary"
                  disabled={left <= 0 || !can(target - h * 3_600_000)}
                  onClick={() => setTarget(target - h * 3_600_000)}
                >
                  <Minus className="size-3.5" /> {h}h
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="datetime-local"
                aria-label="New end time"
                className="h-9 w-auto"
                disabled={left <= 0}
                value={toLocalInputValue(target)}
                min={toLocalInputValue(now + STATUS_MIN_LEAD_MS + 60_000)}
                max={toLocalInputValue(latest)}
                onChange={(e) => {
                  const t = new Date(e.target.value).getTime();
                  if (Number.isFinite(t)) setTarget(t);
                }}
              />
              <Button
                size="sm"
                variant="ghost"
                disabled={left <= 0 || !can(reset) || target === reset}
                onClick={() => setTarget(reset)}
              >
                <RotateCcw className="size-3.5" /> Back to 24 hours
              </Button>
            </div>
            <p className="text-meta text-text-subtle">
              Up to {statusDurationLabel(maxHours * 60)} after posting: until{' '}
              {statusEndLabel(latest, now)}.
            </p>
            {problem ? <p className="text-meta text-danger">{problem}</p> : null}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onDone}>
              Cancel
            </Button>
            <Button
              disabled={left <= 0 || target === current || !!problem}
              onClick={() => void setExpiry(status, target).then((ok) => ok && onDone())}
            >
              Save new time
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── My status ───────────────────────────────────────────────────────────────

function StatusThumb({ s }: { s: NetworkStatus }) {
  const url = s.media?.url ? toApiUrl(s.media.url) : null;
  return (
    <div
      className="relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl text-center text-[10px] font-semibold leading-tight text-white"
      style={{
        background:
          s.kind === 'text' || s.kind === 'audio' || !url
            ? statusBackgroundCss(s.background)
            : '#000',
      }}
      aria-hidden
    >
      {s.kind === 'image' && url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : s.kind === 'video' && url ? (
        <video src={url} muted playsInline preload="metadata" className="size-full object-cover" />
      ) : (
        <span className="line-clamp-3 px-1">{s.kind === 'audio' ? '🎙️' : s.text}</span>
      )}
    </div>
  );
}

function MyStatusCard({
  s,
  onView,
  onManage,
}: {
  s: NetworkStatus;
  onView: () => void;
  onManage: () => void;
}) {
  const net = useNetwork();
  const setExpiry = useSetExpiry();
  const now = serverNow();
  const end = Date.parse(s.expiresAt);
  const created = Date.parse(s.createdAt);
  const extend = end + 3_600_000;
  const canExtend = !checkStatusExpiryChange({
    nowMs: now,
    createdAtMs: created,
    currentMs: end,
    targetMs: extend,
  });
  const shorten = end - 3_600_000;
  const canShorten = !checkStatusExpiryChange({
    nowMs: now,
    createdAtMs: created,
    currentMs: end,
    targetMs: shorten,
  });
  return (
    <li
      className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3 shadow-sm"
      data-testid="my-status-card"
    >
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onView}
          className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <StatusThumb s={s} />
          <span className="sr-only">View status</span>
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-1 text-label text-text">
              {s.text.trim() ||
                (s.kind === 'image'
                  ? 'Photo'
                  : s.kind === 'video'
                    ? 'Video'
                    : s.kind === 'audio'
                      ? 'Voice'
                      : 'Status')}
            </p>
            <StatusTimer status={s} variant="card" />
          </div>
          <p className="text-meta text-text-muted">
            {statusDurationLabel(statusDurationMinutes(s))}
            {s.expiryUpdatedAt ? ' (changed)' : ''} · disappears {statusEndLabel(end, now)}
          </p>
          <p className="flex items-center gap-1 text-meta text-text-subtle">
            <Eye className="size-3.5" aria-hidden /> {s.viewCount ?? 0}{' '}
            {(s.viewCount ?? 0) === 1 ? 'view' : 'views'}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="secondary"
          disabled={!canExtend}
          onClick={() => void setExpiry(s, extend)}
        >
          <Plus className="size-3.5" /> 1h
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={!canShorten}
          onClick={() => void setExpiry(s, shorten)}
        >
          <Minus className="size-3.5" /> 1h
        </Button>
        <Button size="sm" variant="secondary" onClick={onManage}>
          <CalendarClock className="size-3.5" /> Manage duration
        </Button>
        <Button size="sm" variant="ghost" onClick={onView}>
          <Eye className="size-3.5" /> View
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-danger"
          onClick={() =>
            void net.act({
              method: 'DELETE',
              path: `/v1/network/statuses/${s.statusId}`,
              label: 'Delete status',
              scopes: ['statuses'],
            })
          }
        >
          <Trash2 className="size-3.5" /> Delete
        </Button>
      </div>
    </li>
  );
}

/** Status reminders: expiring soon, ended, changed by a moderator. Synced to every device. */
export function StatusAlertSwitches({
  only,
  title = 'Reminders and views',
}: {
  /** Just these switches. */
  only?: readonly (keyof StatusAlerts)[];
  title?: string;
}) {
  const net = useNetwork();
  const { data, reload } = useNet<StatusAlerts>('/v1/network/status-settings', ['statuses']);
  const [local, setLocal] = React.useState<StatusAlerts | null>(null);
  const v = local ?? data ?? DEFAULT_STATUS_ALERTS;
  const set = (k: keyof StatusAlerts, on: boolean) => {
    setLocal({ ...v, [k]: on });
    void net
      .act({
        method: 'PUT',
        path: '/v1/network/status-settings',
        body: { [k]: on },
        label: 'Status reminders',
        scopes: ['statuses'],
      })
      .finally(() => void reload().then(() => setLocal(null)));
  };
  const rows: [keyof StatusAlerts, string, string][] = [
    ['expiringSoon', 'Expiring soon', '30 minutes before a status of 3 hours or more ends.'],
    ['expired', 'Status ended', 'When a status has disappeared.'],
    ['durationUpdated', 'Duration changed', 'When a moderator changes how long your status lasts.'],
    [
      'showViews',
      'Show that I looked',
      'People see your name when you look at their status. Off: you only count as a view.',
    ],
  ];
  const shown = only ? rows.filter(([k]) => only.includes(k)) : rows;
  return (
    <div
      className="flex flex-col gap-2 rounded-2xl bg-surface-raised p-3"
      data-testid="status-alerts"
    >
      <p className="text-label text-text">{title}</p>
      {shown.map(([k, name, detail]) => (
        <div key={k} className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-label text-text">{name}</p>
            <p className="text-meta text-text-subtle">{detail}</p>
          </div>
          <Switch label={name} checked={v[k]} onChange={(on) => set(k, on)} />
        </div>
      ))}
    </div>
  );
}

/**
 * My status: every active status with its own countdown, chosen length and end time, quick
 * extend/shorten, Manage duration, View (opens the viewer with views, likes and comments)
 * and Delete; plus the reminder switches.
 */
export function MyStatusDialog({
  open,
  onOpenChange,
  onView,
  onCompose,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onView: () => void;
  onCompose: () => void;
}) {
  const { data } = useStatusFeed(['statuses'], open);
  const [managing, setManaging] = React.useState<string | null>(null);
  const mine = [...(data?.mine ?? [])].sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const target = mine.find((s) => s.statusId === managing) ?? null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="My status"
        description="Each status disappears on its own timer. Extend, shorten or delete any of them."
        className="max-w-lg"
      >
        <div className="flex max-h-[70dvh] flex-col gap-3 overflow-y-auto pr-1">
          {mine.length ? (
            <ul className="flex flex-col gap-2">
              {mine.map((s) => (
                <MyStatusCard
                  key={s.statusId}
                  s={s}
                  onView={() => {
                    onOpenChange(false);
                    onView();
                  }}
                  onManage={() => setManaging(s.statusId)}
                />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-surface-raised p-6 text-center">
              <p className="text-label text-text">No active status</p>
              <p className="text-meta text-text-muted">
                Statuses you post show here with their time left.
              </p>
            </div>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              onOpenChange(false);
              onCompose();
            }}
          >
            <Plus /> New status
          </Button>
          <StatusAlertSwitches />
        </div>
        {target ? <ManageDurationDialog status={target} onDone={() => setManaging(null)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

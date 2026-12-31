'use client';
import * as React from 'react';
import { PartyPopper, Save } from 'lucide-react';
import {
  SEASONS,
  calendyDate,
  seasonPeriod,
  type SeasonPolicy,
  type SeasonPolicyView,
} from '@sampledge/contracts';
import { Button, StateView, Switch, cn, useToast, LogoLoader } from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DEVICE_ZONE, dayText } from '@/lib/calendy';
import { SeasonScene } from '../seasons/season-layer';
import { errorText, usePlatformChange } from './api';

const short = (d: string) => dayText(d, { day: 'numeric', month: 'short', year: 'numeric' });

function Days({
  value,
  fallback,
  onChange,
  label,
  disabled,
}: {
  value: number | null;
  /** Shown when empty: the general setting. */
  fallback?: number;
  onChange: (v: number | null) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      disabled={disabled}
      value={value ?? ''}
      placeholder={fallback === undefined ? '0' : String(fallback)}
      onChange={(e) => {
        const t = e.target.value.trim();
        if (!t) return onChange(fallback === undefined ? 0 : null);
        const n = Math.round(Number(t));
        if (Number.isFinite(n)) onChange(Math.max(0, Math.min(30, n)));
      }}
      className="h-8 w-14 rounded-md border border-border bg-surface-sunken px-2 text-right text-label tabular-nums disabled:opacity-50"
    />
  );
}

/**
 * Console → Platform configuration → Occasion themes (docs/occasion-themes.md): which seasonal
 * looks SampConnect offers and how many days around the day each one runs. Applies to everyone;
 * each person still decides whether they see them.
 */
export function SeasonsTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<SeasonPolicyView | null>(null);
  const [draft, setDraft] = React.useState<SeasonPolicy | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const req = React.useCallback(
    async (method: string, body?: unknown) =>
      apiRequest<SeasonPolicyView>(method, '/v1/platform/seasons', {
        token: await getAccessToken(),
        body,
      }),
    [getAccessToken],
  );
  const load = React.useCallback(async () => {
    try {
      const v = await req('GET');
      setView(v);
      setDraft((d) => d ?? v.policy);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, [req]);
  React.useEffect(() => void load(), [load]);
  usePlatformChange(['content'], () => void load());

  if (error)
    return (
      <StateView
        state="error"
        title="Couldn’t load occasion themes"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  if (!view || !draft) return <LogoLoader label="Loading…" />;
  const today = calendyDate(new Date(), DEVICE_ZONE);
  const own = (id: string) =>
    draft.seasons[id] ?? { enabled: true, daysBefore: null, daysAfter: null };
  const setOne = (id: string, patch: Partial<ReturnType<typeof own>>) =>
    setDraft({ ...draft, seasons: { ...draft.seasons, [id]: { ...own(id), ...patch } } });
  const dirty = JSON.stringify(draft) !== JSON.stringify(view.policy);
  const save = async () => {
    setBusy(true);
    try {
      const v = await req('PUT', draft);
      setView(v);
      setDraft(v.policy);
      toast({ title: 'Saved. Every open app follows now.' });
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-5" data-testid="seasons-console">
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center gap-2">
          <PartyPopper className="size-5 text-accent" />
          <h2 className="flex-1 text-title font-semibold text-text">Occasion themes</h2>
          <Switch
            label="Offer occasion themes"
            checked={draft.enabled}
            onChange={(enabled) => setDraft({ ...draft, enabled })}
          />
        </div>
        <p className="mt-1 text-body text-text-muted">
          A light festive look that starts by itself around a festival or national day. People can
          pick one by hand, calm it down or turn it off in their Appearance settings.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-label text-text">
          <label className="flex items-center gap-2">
            Start
            <Days
              label="Days before"
              value={draft.daysBefore}
              onChange={(v) => setDraft({ ...draft, daysBefore: v ?? 0 })}
              disabled={!draft.enabled}
            />
            days before
          </label>
          <label className="flex items-center gap-2">
            Stop
            <Days
              label="Days after"
              value={draft.daysAfter}
              onChange={(v) => setDraft({ ...draft, daysAfter: v ?? 0 })}
              disabled={!draft.enabled}
            />
            days after
          </label>
          <Button
            className="ms-auto"
            onClick={() => void save()}
            disabled={!dirty || busy || !online}
            data-testid="save-seasons"
          >
            <Save /> {busy ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
      <ul className={cn('grid gap-3 lg:grid-cols-2', !draft.enabled && 'opacity-50')}>
        {SEASONS.map((s) => {
          const o = own(s.id);
          const p = seasonPeriod(s.id, today, draft, s.countries?.[0] ?? 'IN');
          return (
            <li
              key={s.id}
              className="relative flex items-center gap-3 overflow-hidden rounded-xl border border-border bg-surface p-3 pt-5"
              data-testid={`season-row-${s.id}`}
            >
              <SeasonScene season={s} motion="off" contained />
              <span aria-hidden className="relative text-2xl">
                {s.emoji}
              </span>
              <span className="relative min-w-0 flex-1">
                <span className="block truncate text-label text-text">{s.name}</span>
                <span className="block text-meta text-text-muted">
                  {o.enabled && p ? `${short(p.from)} to ${short(p.to)}` : 'Off'}
                  {s.countries ? ` · ${s.countries.join(', ')}` : ''}
                </span>
              </span>
              <span className="relative flex items-center gap-1.5 text-meta text-text-muted">
                <Days
                  label={`${s.name}: days before`}
                  value={o.daysBefore}
                  fallback={draft.daysBefore}
                  disabled={!o.enabled || !draft.enabled}
                  onChange={(v) => setOne(s.id, { daysBefore: v })}
                />
                before
                <Days
                  label={`${s.name}: days after`}
                  value={o.daysAfter}
                  fallback={draft.daysAfter}
                  disabled={!o.enabled || !draft.enabled}
                  onChange={(v) => setOne(s.id, { daysAfter: v })}
                />
                after
              </span>
              <Switch
                className="relative"
                size="sm"
                label={`Offer ${s.name}`}
                checked={o.enabled}
                disabled={!draft.enabled}
                onChange={(enabled) => setOne(s.id, { enabled })}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

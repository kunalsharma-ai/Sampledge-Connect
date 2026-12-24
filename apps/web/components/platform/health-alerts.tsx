'use client';
import * as React from 'react';
import { BellRing, CheckCircle2, Mail, Save, TriangleAlert } from 'lucide-react';
import {
  HEALTH_ALERT_INFO,
  HEALTH_ALERT_KINDS,
  HEALTH_ALERT_WINDOWS,
  healthAlertText,
  platformCan,
  type HealthAlert,
  type HealthAlertSettings,
  type HealthAlertsView,
  type PlatformMe,
} from '@sampledge/contracts';
import { Badge, Button, Input, Switch, useToast } from '@sampledge/ui';
import { errorText, usePlatformApi, usePlatformChange } from './api';

/** Problems and alert rules (docs/monitoring.md → Health alerts); live when they change. */
export function useHealthAlerts() {
  const api = usePlatformApi();
  const [view, setView] = React.useState<HealthAlertsView | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const load = React.useCallback(() => {
    api
      .healthAlerts()
      .then((x) => {
        setView(x);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [api]);
  React.useEffect(() => {
    load();
    // Live events need the cache, which may be the very thing that is away.
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  usePlatformChange(['system', 'admins'], load);
  return { view, setView, error, load };
}

const ago = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function lasted(a: HealthAlert): string {
  const min = Math.max(1, Math.round((Date.parse(a.endedAt!) - Date.parse(a.startedAt)) / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** The console's bell: a red chip in the header on every page while something is wrong. */
export function HealthProblems({ open, onOpen }: { open: HealthAlert[]; onOpen: () => void }) {
  if (!open.length) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={open.map(healthAlertText).join('\n')}
      className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-danger/40 bg-danger/10 px-3 text-meta font-medium text-text hover:bg-danger/20"
      data-testid="console-problems"
    >
      <TriangleAlert className="size-3.5 text-danger" aria-hidden />
      {open.length} problem{open.length === 1 ? '' : 's'}
    </button>
  );
}

export function HealthAlertsCard({ me, online }: { me: PlatformMe; online: boolean }) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const { view, setView, error } = useHealthAlerts();
  const [editing, setEditing] = React.useState(false);
  const canEdit = online && platformCan(me.role, 'system.manage');
  if (!view)
    return error ? (
      <p role="alert" className="text-meta text-danger">
        The alerts couldn’t load: {error}
      </p>
    ) : (
      <div className="h-24 animate-pulse rounded-xl border border-border bg-surface" />
    );
  const s = view.settings;
  const told = view.admins.filter((a) =>
    s.recipients ? s.recipients.includes(a.userId) : a.byDefault,
  );

  return (
    <section
      className="rounded-xl border border-border bg-surface p-5"
      data-testid="platform-health-alerts"
    >
      <div className="flex flex-wrap items-center gap-2">
        <BellRing className="size-4 text-accent" aria-hidden />
        <h2 className="text-label text-text">Alerts</h2>
        {!s.on ? (
          <Badge tone="neutral">Off</Badge>
        ) : view.open.length ? (
          <Badge tone="danger">
            {view.open.length} problem{view.open.length === 1 ? '' : 's'} now
          </Badge>
        ) : (
          <Badge tone="success">No problems now</Badge>
        )}
        {canEdit ? (
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto"
            aria-expanded={editing}
            onClick={() => setEditing((x) => !x)}
          >
            {editing ? 'Close' : 'Change alerts'}
          </Button>
        ) : null}
      </div>
      <p className="mt-1 text-meta text-text-muted">
        {!s.on
          ? 'Nothing is watched while alerts are off.'
          : !s.email
            ? 'Checked every minute. Problems are shown here only, emails are off.'
            : !view.emailReady
              ? 'Checked every minute. No emails go out until email is set up under Platform configuration → Email (SMTP).'
              : told.length
                ? `Checked every minute. Emails go to ${told.map((a) => a.name).join(', ')}.`
                : 'Checked every minute. Nobody is chosen to get the emails.'}
      </p>

      {view.open.length ? (
        <ul className="mt-4 flex flex-col gap-2">
          {view.open.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-danger/40 bg-danger/10 p-3"
            >
              <TriangleAlert className="size-4 shrink-0 text-danger" aria-hidden />
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-label text-text">{healthAlertText(a)}</p>
                <p className="text-meta text-text-muted">
                  Since {ago(a.startedAt)}
                  {a.emailed ? ` · emailed ${a.emailed}` : ''}
                  {a.takenBy ? ` · ${a.takenBy.name} is on it` : ''}
                </p>
              </div>
              {canEdit && !a.takenBy ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    api
                      .takeHealthAlert(a.id)
                      .then(setView)
                      .catch((e) => toast({ tone: 'danger', title: errorText(e) }))
                  }
                >
                  I’m on it
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {editing && canEdit ? (
        <AlertSettings
          view={view}
          onSaved={(v) => {
            setView(v);
            setEditing(false);
            toast({ tone: 'success', title: 'Alerts saved' });
          }}
        />
      ) : null}

      {view.past.length ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-meta text-text-muted hover:text-text">
            Earlier problems ({view.past.length})
          </summary>
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {view.past.map((a) => (
              <li key={a.id} className="flex gap-3 py-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                <div className="min-w-0">
                  <p className="text-body text-text">{healthAlertText(a)}</p>
                  <p className="text-meta text-text-subtle">
                    {ago(a.startedAt)}, lasted {lasted(a)}
                    {a.takenBy ? ` · ${a.takenBy.name} took it on` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function AlertSettings({
  view,
  onSaved,
}: {
  view: HealthAlertsView;
  onSaved: (v: HealthAlertsView) => void;
}) {
  const api = usePlatformApi();
  const { toast } = useToast();
  const [d, setD] = React.useState<HealthAlertSettings>(view.settings);
  /** Numbers as typed, so a field can be empty while someone changes it. */
  const [typed, setTyped] = React.useState<Record<string, string>>(() => ({
    minRequests: String(view.settings.minRequests),
    ...Object.fromEntries(HEALTH_ALERT_KINDS.map((k) => [k, String(view.settings.rules[k].limit)])),
  }));
  const [busy, setBusy] = React.useState(false);
  const put = (x: Partial<HealthAlertSettings>) => setD((p) => ({ ...p, ...x }));
  const number = (key: string, min: number, max: number) => {
    const v = Number(typed[key]);
    return typed[key]?.trim() && Number.isInteger(v) && v >= min && v <= max ? v : null;
  };
  const limits = HEALTH_ALERT_KINDS.map((k) =>
    number(k, HEALTH_ALERT_INFO[k].min, HEALTH_ALERT_INFO[k].max),
  );
  const minRequests = number('minRequests', 5, 10_000);
  const valid = minRequests !== null && limits.every((x) => x !== null);
  const chosen = new Set(
    d.recipients ?? view.admins.filter((a) => a.byDefault).map((a) => a.userId),
  );

  const save = () => {
    if (!valid) return;
    setBusy(true);
    api
      .setHealthAlerts({
        ...d,
        minRequests,
        rules: Object.fromEntries(
          HEALTH_ALERT_KINDS.map((k, i) => [k, { on: d.rules[k].on, limit: limits[i]! }]),
        ) as HealthAlertSettings['rules'],
      })
      .then(onSaved)
      .catch((e) => toast({ tone: 'danger', title: errorText(e) }))
      .finally(() => setBusy(false));
  };

  return (
    <div
      className="mt-4 flex flex-col gap-5 rounded-lg border border-border bg-surface-sunken/50 p-4"
      data-testid="health-alert-settings"
    >
      <Row
        label="Watch for problems"
        hint="Off: nothing is checked and no emails go out."
        control={
          <Switch checked={d.on} onChange={(on) => put({ on })} label="Watch for problems" />
        }
      />
      {d.on ? (
        <>
          <ul className="flex flex-col divide-y divide-border">
            {HEALTH_ALERT_KINDS.map((k, i) => {
              const info = HEALTH_ALERT_INFO[k];
              const on = d.rules[k].on;
              return (
                <li key={k} className="py-3 first:pt-0 last:pb-0">
                  <Row
                    label={info.label}
                    hint={info.description}
                    problem={
                      limits[i] === null
                        ? `Enter a whole number from ${info.min.toLocaleString()} to ${info.max.toLocaleString()}.`
                        : null
                    }
                    control={
                      <>
                        <Input
                          aria-label={`${info.label}: limit in ${info.unit}`}
                          aria-invalid={limits[i] === null}
                          inputMode="numeric"
                          className="h-9 w-20 text-right"
                          disabled={!on}
                          value={typed[k] ?? ''}
                          onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))}
                        />
                        <span className="w-14 text-meta text-text-muted">{info.unit}</span>
                        <Switch
                          checked={on}
                          label={info.label}
                          onChange={(x) =>
                            put({ rules: { ...d.rules, [k]: { ...d.rules[k], on: x } } })
                          }
                        />
                      </>
                    }
                  />
                </li>
              );
            })}
          </ul>
          <Row
            label="Look at the last"
            hint="A longer time means fewer, later alerts."
            control={
              <select
                aria-label="Look at the last"
                value={d.windowMinutes}
                onChange={(e) =>
                  put({
                    windowMinutes: Number(e.target.value) as HealthAlertSettings['windowMinutes'],
                  })
                }
                className="h-9 rounded-md border border-border bg-surface px-2 text-label text-text"
              >
                {HEALTH_ALERT_WINDOWS.map((w) => (
                  <option key={w} value={w}>
                    {w} minutes
                  </option>
                ))}
              </select>
            }
          />
          <Row
            label="Requests needed"
            hint="A part of SampConnect with fewer requests in that time isn’t judged."
            problem={minRequests === null ? 'Enter a whole number from 5 to 10,000.' : null}
            control={
              <Input
                aria-label="Requests needed"
                aria-invalid={minRequests === null}
                inputMode="numeric"
                className="h-9 w-20 text-right"
                value={typed.minRequests ?? ''}
                onChange={(e) => setTyped((t) => ({ ...t, minRequests: e.target.value }))}
              />
            }
          />
          <Row
            label="Email"
            hint={
              view.emailReady
                ? 'One email when a problem starts, not one every minute.'
                : 'Email isn’t set up yet: Platform configuration → Integrations.'
            }
            control={
              <Switch checked={d.email} onChange={(email) => put({ email })} label="Email" />
            }
          />
          {d.email ? (
            <>
              <Row
                label="Also when it is over"
                control={
                  <Switch
                    checked={d.emailWhenOver}
                    onChange={(emailWhenOver) => put({ emailWhenOver })}
                    label="Also when it is over"
                  />
                }
              />
              <fieldset>
                <legend className="text-label text-text">Who gets the emails</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {view.admins.map((a) => (
                    <label
                      key={a.userId}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface p-2.5"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-accent"
                        checked={chosen.has(a.userId)}
                        onChange={(e) => {
                          const next = new Set(chosen);
                          if (e.target.checked) next.add(a.userId);
                          else next.delete(a.userId);
                          put({ recipients: [...next] });
                        }}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-label text-text">{a.name}</span>
                        <span className="block truncate text-meta text-text-muted">{a.email}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          ) : null}
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={busy || !valid}>
          <Save className="size-4" aria-hidden /> Save alerts
        </Button>
        <Button
          variant="secondary"
          disabled={!view.emailReady}
          onClick={() =>
            api
              .testHealthAlert()
              .then((r) => toast({ tone: 'success', title: `Example sent to ${r.sentTo}` }))
              .catch((e) => toast({ tone: 'danger', title: errorText(e) }))
          }
        >
          <Mail className="size-4" aria-hidden /> Send me an example
        </Button>
      </div>
    </div>
  );
}

/** A setting with its explanation on the left and its control on the right. */
export function Row({
  label,
  hint,
  problem,
  control,
}: {
  label: string;
  hint?: string;
  problem?: string | null;
  control: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-label text-text">{label}</p>
        {hint ? <p className="text-meta text-text-muted">{hint}</p> : null}
        {problem ? (
          <p role="alert" className="text-meta text-danger">
            {problem}
          </p>
        ) : null}
      </div>
      <div className="flex items-center gap-2">{control}</div>
    </div>
  );
}

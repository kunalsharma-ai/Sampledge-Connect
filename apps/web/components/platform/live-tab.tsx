'use client';
import * as React from 'react';
import { Flag, RotateCcw } from 'lucide-react';
import {
  DEFAULT_LIVE_SETTINGS,
  LIVE_QUALITIES,
  LIVE_VIDEO,
  LiveSettingsSchema,
  liveAudienceLabel,
  liveCount,
  liveDuration,
  livePeakMbps,
  type LiveConsoleView,
  type LiveQuality,
  type LiveSettings,
} from '@sampledge/contracts';
import {
  Avatar,
  Badge,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  StateView,
  Switch,
  useToast,
} from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { LiveMark } from '../live/live-ui';
import { errorText, usePlatformChange } from './api';
import { when } from './console';

const CARD = 'rounded-2xl border border-border bg-surface p-5 shadow-sm';
const NUMBERS = [
  ['maxConcurrent', 'Broadcasts at the same time', 'On the whole server', 1, 100],
  ['maxViewers', 'Viewers in one broadcast', 'More people see “full”', 2, 3000],
  ['maxMinutes', 'Longest broadcast, in minutes', 'It ends by itself then', 5, 720],
  ['hostGraceSeconds', 'Wait for a lost host, in seconds', 'Then the broadcast ends', 15, 600],
  ['keepCommentsDays', 'Keep comments, in days', 'The numbers stay', 1, 365],
] as const;

type Ask =
  | { what: 'stop'; liveId: string; name: string }
  | { what: 'suspend'; userId: string; name: string }
  | null;

/** Console → VibeLive (docs/vibelive.md): limits, what is on air, who may not go live. */
export function PlatformLiveTab({ online }: { online: boolean }) {
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [view, setView] = React.useState<LiveConsoleView | null>(null);
  const [draft, setDraft] = React.useState<LiveSettings | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [ask, setAsk] = React.useState<Ask>(null);
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const call = React.useCallback(
    async (method: string, path = '', body?: unknown) =>
      apiRequest<LiveConsoleView>(method, `/v1/platform/live${path}`, {
        token: await getAccessToken(),
        body,
      }),
    [getAccessToken],
  );
  const load = React.useCallback(() => {
    call('GET')
      .then((v) => {
        setView(v);
        setError(null);
      })
      .catch((e) => setError(errorText(e)));
  }, [call]);
  React.useEffect(() => {
    load();
    const t = setInterval(() => {
      if (!document.hidden) load();
    }, 15_000);
    return () => clearInterval(t);
  }, [load]);
  usePlatformChange(['content'], load);

  if (!view)
    return error ? (
      <StateView
        state="error"
        title="Couldn’t load VibeLive"
        description={error}
        action={<Button onClick={load}>Try again</Button>}
      />
    ) : (
      <StateView state="loading" />
    );
  const s = draft ?? view.settings;
  const set = (patch: Partial<LiveSettings>) => setDraft({ ...s, ...patch });
  const valid = LiveSettingsSchema.safeParse(s).success;
  const run = async (what: () => Promise<LiveConsoleView>, done: string) => {
    setBusy(true);
    try {
      setView(await what());
      toast({ title: done, tone: 'success' });
      return true;
    } catch (e) {
      toast({ title: errorText(e), tone: 'danger' });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const m = view.last30Days;
  return (
    <div className="space-y-5" data-testid="console-live">
      <header className="flex flex-wrap items-center gap-3">
        <LiveMark />
        <div className="min-w-0 flex-1">
          <h2 className="text-h2 text-text">VibeLive</h2>
          <p className="text-label font-normal text-text-muted">
            Live broadcasts on the Connect side: limits, what is on air, and who may go live.
          </p>
        </div>
        {view.mediaReady ? (
          <Badge tone="success">Video server ready</Badge>
        ) : (
          <Badge tone="warning">Set up calls (LiveKit) in Integrations first</Badge>
        )}
      </header>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(
          [
            ['On air now', view.now.length],
            ['Broadcasts, 30 days', m.broadcasts],
            ['People who went live', m.hosts],
            ['Viewers', liveCount(m.viewers)],
            ['Hours watched', m.watchHours],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className={`${CARD} flex flex-col-reverse`}>
            <dt className="text-meta text-text-muted">{label}</dt>
            <dd className="text-h2 text-text tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <section className={CARD} aria-labelledby="live-now-h">
        <h3 id="live-now-h" className="mb-3 text-h3 text-text">
          On air now
        </h3>
        {view.now.length ? (
          <ul className="divide-y divide-border">
            {view.now.map((l) => (
              <li key={l.liveId} className="flex flex-wrap items-center gap-3 py-3">
                <Avatar
                  name={l.host.displayName}
                  src={l.host.avatarUrl}
                  size="md"
                  profile={false}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">{l.title}</span>
                  <span className="block text-meta text-text-muted">
                    {l.host.displayName} (@{l.host.handle}), {liveAudienceLabel(l.audience)},{' '}
                    {l.viewers} watching, most {l.peakViewers}, on for{' '}
                    {liveDuration((Date.now() - Date.parse(l.startedAt)) / 1000)}
                  </span>
                </span>
                {l.openReports ? (
                  <Badge tone="danger">
                    <Flag className="size-3" aria-hidden /> {l.openReports} reported
                  </Badge>
                ) : null}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online}
                  onClick={() => {
                    setReason('');
                    setAsk({ what: 'stop', liveId: l.liveId, name: l.title });
                  }}
                >
                  End broadcast
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  disabled={!online}
                  onClick={() => {
                    setReason('');
                    setAsk({
                      what: 'suspend',
                      userId: l.host.userId,
                      name: l.host.displayName,
                    });
                  }}
                >
                  Stop them going live
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-label font-normal text-text-muted">Nobody is live right now.</p>
        )}
      </section>

      <section className={`${CARD} space-y-5`} aria-labelledby="live-limits-h">
        <div className="flex flex-wrap items-center gap-3">
          <h3 id="live-limits-h" className="flex-1 text-h3 text-text">
            Limits
          </h3>
          <Button variant="ghost" size="sm" onClick={() => setDraft(DEFAULT_LIVE_SETTINGS)}>
            <RotateCcw /> Standard values
          </Button>
        </div>
        {(
          [
            ['enabled', 'Going live', 'Off: no new broadcasts. Ones on air continue.'],
            ['publicAllowed', 'Public broadcasts', 'Off: only to followers, groups and so on.'],
          ] as const
        ).map(([k, label, hint]) => (
          <div key={k} className="flex items-center gap-3">
            <span className="flex-1 text-label text-text">
              {label}
              <span className="block text-meta font-normal text-text-muted">{hint}</span>
            </span>
            <Switch label={label} checked={s[k]} onChange={(v) => set({ [k]: v })} />
          </div>
        ))}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {NUMBERS.map(([k, label, hint, min, max]) => (
            <Field key={k} label={label} htmlFor={`live-${k}`} hint={`${hint}. ${min} to ${max}.`}>
              <Input
                id={`live-${k}`}
                type="number"
                min={min}
                max={max}
                value={Number.isNaN(s[k]) ? '' : s[k]}
                onChange={(e) => set({ [k]: e.target.valueAsNumber })}
              />
            </Field>
          ))}
          <Field label="Best quality" htmlFor="live-quality" hint="Higher costs more traffic">
            <select
              id="live-quality"
              value={s.maxQuality}
              onChange={(e) => set({ maxQuality: e.target.value as LiveQuality })}
              className="h-10 w-full rounded-md border border-border bg-surface-sunken px-2.5 text-body text-text"
            >
              {LIVE_QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {LIVE_VIDEO[q].label}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {valid ? (
          <p className="rounded-xl bg-surface-raised p-3 text-label font-normal text-text-muted">
            If every place is taken: about <b className="text-text">{livePeakMbps(s)} Mbps</b> going
            out of the server and {liveCount(s.maxConcurrent * s.maxViewers)} viewers. Plan about 1
            CPU core and 1 GB of memory for every 50 to 100 viewers. Broadcasts are not recorded.
          </p>
        ) : (
          <p className="text-label text-danger">Check the numbers above.</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={!draft || !valid || !online}
            loading={busy && !ask}
            onClick={() =>
              void run(() => call('PUT', '/settings', s), 'Saved').then(
                (ok) => ok && setDraft(null),
              )
            }
          >
            Save
          </Button>
          {draft ? (
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Undo changes
            </Button>
          ) : null}
          {view.updatedAt ? (
            <span className="text-meta text-text-subtle">
              Last changed by {view.updatedByName}, {when(view.updatedAt)}
            </span>
          ) : null}
        </div>
      </section>

      {view.suspended.length ? (
        <section className={CARD} aria-labelledby="live-susp-h">
          <h3 id="live-susp-h" className="mb-3 text-h3 text-text">
            Not allowed to go live
          </h3>
          <ul className="divide-y divide-border">
            {view.suspended.map((x) => (
              <li key={x.person.userId} className="flex flex-wrap items-center gap-3 py-3">
                <Avatar
                  name={x.person.displayName}
                  src={x.person.avatarUrl}
                  size="sm"
                  profile={false}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-label text-text">{x.person.displayName}</span>
                  <span className="block text-meta text-text-muted">
                    {x.reason || 'No reason given'}. By {x.byName}, {when(x.at)}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!online || busy}
                  onClick={() =>
                    void run(
                      () => call('PUT', `/broadcasters/${x.person.userId}`, { suspended: false }),
                      `${x.person.displayName} can go live again`,
                    )
                  }
                >
                  Allow again
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {ask ? (
        <Dialog open onOpenChange={(o) => !o && setAsk(null)}>
          <DialogContent
            title={ask.what === 'stop' ? 'End this broadcast?' : `Stop ${ask.name} going live?`}
            description={
              ask.what === 'stop'
                ? `“${ask.name}” ends for everyone now.`
                : 'Their broadcast ends now, and they can’t start another until you allow it. They see the reason.'
            }
          >
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run(
                  () =>
                    ask.what === 'stop'
                      ? call('POST', `/${ask.liveId}/stop`, { reason })
                      : call('PUT', `/broadcasters/${ask.userId}`, { suspended: true, reason }),
                  'Done. It is in the audit log.',
                ).then((ok) => ok && setAsk(null));
              }}
            >
              <Field label="Reason" htmlFor="live-reason" hint="Kept in the audit log">
                <Input
                  id="live-reason"
                  value={reason}
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setAsk(null)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  loading={busy}
                  disabled={reason.trim().length < 3}
                >
                  {ask.what === 'stop' ? 'End broadcast' : 'Stop them'}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

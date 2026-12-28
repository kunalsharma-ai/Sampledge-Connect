'use client';
import * as React from 'react';
import {
  Camera,
  CameraOff,
  Crown,
  Mic,
  MicOff,
  MonitorUp,
  Search,
  ShieldCheck,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import {
  LIVE_MOD_RIGHTS,
  LIVE_SPOTLIGHT_SECONDS,
  type LiveModRight,
  type LiveModerator,
  type LiveStageAction,
  type LiveStageQueue,
  type LiveView,
  type LiveViewer,
  type NetworkPerson,
} from '@sampledge/contracts';
import { Avatar, Button, Dialog, DialogContent, Input, cn, useToast } from '@sampledge/ui';
import { useCalls } from '@/lib/calls';
import { liveHost, useLiveHost } from '@/lib/live-host';
import { liveError, useLiveApi, useLiveData } from '@/lib/live';
import { Tabs } from '../network/ui';
import { MicMeter, SELECT, useKnownPeople } from './go-live';
import { LiveEffectsButton } from './live-effects';
import { SelfView } from './live-self';
import { StageButton } from './live-ui';

/** Coming on screen, and the host's side of it (docs/vibelive.md → On screen together). */

// ─── the guest ──────────────────────────────────────────────────────────────

/** Camera and microphone are looked at before anybody else sees them. */
function GetReady({ live, onClose }: { live: LiveView; onClose: () => void }) {
  const api = useLiveApi();
  const host = useLiveHost();
  const { toast } = useToast();
  const [ok, setOk] = React.useState(false);
  const [devices, setDevices] = React.useState<MediaDeviceInfo[]>([]);
  const recording = !!live.recording;
  React.useEffect(() => {
    void liveHost.preview('480p', 'landscape');
    return () => {
      if (liveHost.get().phase === 'preview') void liveHost.close();
    };
  }, []);
  React.useEffect(() => {
    void navigator.mediaDevices?.enumerateDevices().then(setDevices);
  }, [host.video, host.audio]);
  const join = () =>
    liveHost
      .joinAsGuest(api, live.liveId, ok)
      .then(onClose)
      .catch((e) => toast({ title: liveError(e), tone: 'danger' }));
  const busy = host.phase === 'connecting';
  const pick = (kind: 'videoinput' | 'audioinput', label: string) => {
    const list = devices.filter((d) => d.kind === kind);
    const track = kind === 'videoinput' ? host.video : host.audio;
    return (
      <select
        aria-label={label}
        className={SELECT}
        disabled={!list.length || busy}
        value={track?.mediaStreamTrack.getSettings().deviceId ?? ''}
        onChange={(e) => void liveHost.useDevice(kind, e.target.value)}
      >
        {list.length ? null : <option value="">No {label.toLowerCase()} found</option>}
        {list.map((d, i) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label || `${label} ${i + 1}`}
          </option>
        ))}
      </select>
    );
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Check your camera and microphone"
        description={`Everyone watching ${live.host.displayName} sees and hears you once you join.`}
      >
        <div className="space-y-4">
          <div className="relative aspect-video overflow-hidden rounded-xl bg-[#05070d]">
            <SelfView className="size-full object-cover" />
            {!host.video || !host.camOn ? (
              <p className="absolute inset-0 grid place-items-center p-4 text-center text-[14px] text-white">
                {host.camError ?? 'Your camera is off'}
              </p>
            ) : null}
            <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-gradient-to-t from-black/70 to-transparent p-3">
              <StageButton
                label={host.camOn ? 'Turn camera off' : 'Turn camera on'}
                on={host.camOn}
                onClick={() => void liveHost.setCam(!host.camOn)}
              >
                {host.camOn ? <Camera /> : <CameraOff />}
              </StageButton>
              <StageButton
                label={host.micOn ? 'Turn microphone off' : 'Turn microphone on'}
                on={host.micOn}
                onClick={() => void liveHost.setMic(!host.micOn)}
              >
                {host.micOn ? <Mic /> : <MicOff />}
              </StageButton>
              <LiveEffectsButton where="stage" />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {pick('videoinput', 'Camera')}
            {pick('audioinput', 'Microphone')}
          </div>
          {host.micError ? <p className="text-meta text-danger">{host.micError}</p> : <MicMeter />}
          {recording ? (
            <label className="flex items-start gap-3 rounded-lg border border-border p-3 text-label text-text">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-accent"
                checked={ok}
                onChange={(e) => setOk(e.target.checked)}
                data-testid="live-guest-consent"
              />
              <span>
                I agree to be recorded
                <span className="block text-meta font-normal text-text-muted">
                  The host is recording this broadcast. You can take this back at any time; the
                  recording then stops.
                </span>
              </span>
            </label>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Not now
            </Button>
            <Button
              loading={busy}
              disabled={(recording && !ok) || (!host.video && !host.audio)}
              onClick={() => void join()}
              data-testid="live-guest-join"
            >
              Join on screen
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What a viewer sees when they are invited, or are on screen from another device. */
export function GuestOffer({ live, setLive }: { live: LiveView; setLive: (v: LiveView) => void }) {
  const api = useLiveApi();
  const { toast } = useToast();
  const { inCall } = useCalls();
  const { phase } = useLiveHost();
  const [ready, setReady] = React.useState(false);
  const { guest, spotlightSeconds } = live.me;
  const run = (path: string, body?: object) =>
    void api
      .req<LiveView>('POST', `/${live.liveId}/stage/${path}`, body)
      .then(setLive)
      .catch((e) => toast({ title: liveError(e), tone: 'danger' }));
  if (live.me.consentAsked)
    return (
      <Card>
        <p className="text-[14px]">
          <b>{live.host.displayName}</b> wants to record this broadcast. Is that all right for you?
        </p>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => run('consent', { yes: true })} data-testid="consent-yes">
            Yes, record
          </Button>
          <Button size="sm" variant="secondary" onClick={() => run('consent', { yes: false })}>
            No
          </Button>
        </div>
      </Card>
    );
  const away = guest === 'on' && phase !== 'guest' && phase !== 'connecting';
  if (guest !== 'invited' && !away) return null;
  return (
    <>
      <Card>
        <p className="text-[14px]">
          {away ? (
            'You have a place on screen, but not from this device.'
          ) : (
            <>
              <b>{live.host.displayName}</b> invites you on screen
              {spotlightSeconds ? ` for ${spotlightSeconds} seconds` : ''}.
            </>
          )}
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={!!inCall}
            onClick={() => setReady(true)}
            data-testid="live-guest-ready"
          >
            {inCall ? 'End your call first' : away ? 'Come back' : 'Get ready'}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => run(away ? 'leave' : 'decline')}>
            {away ? 'Leave the screen' : 'No, thanks'}
          </Button>
        </div>
      </Card>
      {ready ? <GetReady live={live} onClose={() => setReady(false)} /> : null}
    </>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'pointer-events-auto space-y-3 rounded-2xl border border-white/15 bg-[#141a2a]/95 p-3.5 text-white shadow-2xl backdrop-blur',
        className,
      )}
    >
      {children}
    </div>
  );
}

// ─── whoever manages guests ─────────────────────────────────────────────────

function Row({
  person,
  note,
  children,
}: {
  person: NetworkPerson;
  note?: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-2 py-2.5">
      <Avatar
        name={person.displayName}
        src={person.avatarUrl}
        size="sm"
        profileId={person.userId}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-label text-text">{person.displayName}</span>
        {note ? <span className="block text-meta text-text-muted">{note}</span> : null}
      </span>
      <span className="flex flex-wrap gap-1.5">{children}</span>
    </li>
  );
}

export function PeopleDialog({
  live,
  onClose,
  start,
}: {
  live: LiveView;
  onClose: () => void;
  start?: 'stage' | 'mods';
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  const [tab, setTab] = React.useState<'stage' | 'invite' | 'mods'>(start ?? 'stage');
  const { data, reload } = useLiveData<LiveStageQueue>(`/${live.liveId}/stage`, 0, {
    liveId: live.liveId,
    of: 'guests',
  });
  const [busy, setBusy] = React.useState<string | null>(null);
  const boss = live.isHost || live.me.cohost;
  const run = async (id: string, what: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await what();
      await reload();
    } catch (e) {
      toast({ title: liveError(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const act = (id: string, body: LiveStageAction) =>
    void run(id, () => api.req('POST', `/${live.liveId}/stage/${id}`, body));
  const none = data && !data.asked.length && !data.invited.length && !live.stage.length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="On screen"
        description={
          data
            ? `${data.places} of ${live.maxGuests} ${live.maxGuests === 1 ? 'place' : 'places'} free`
            : undefined
        }
        className="w-[min(600px,calc(100vw-2rem))]"
      >
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: 'stage', label: 'Guests', count: data?.asked.length },
            { id: 'invite', label: 'Invite' },
            ...(live.isHost ? [{ id: 'mods' as const, label: 'Moderators' }] : []),
          ]}
        />
        {tab === 'mods' ? (
          <Moderators live={live} />
        ) : tab === 'invite' ? (
          <Invite
            live={live}
            busy={busy}
            taken={
              new Set([
                ...live.stage.map((s) => s.person.userId),
                ...(data?.invited.map((s) => s.person.userId) ?? []),
              ])
            }
            onInvite={(id, seconds) =>
              void run(id, () =>
                api.req('POST', `/${live.liveId}/stage/invite`, { userId: id, seconds }),
              )
            }
          />
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {none ? (
              <li className="py-3 text-label font-normal text-text-muted">
                Nobody asked yet. Viewers can ask to join, or you invite somebody.
              </li>
            ) : null}
            {data?.asked.map(({ person }) => (
              <Row key={person.userId} person={person} note="Asks to join">
                <Button
                  size="sm"
                  disabled={busy === person.userId || !data.places}
                  onClick={() => act(person.userId, { action: 'accept' })}
                  data-testid="live-accept"
                >
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy === person.userId}
                  onClick={() => act(person.userId, { action: 'reject' })}
                >
                  Decline
                </Button>
              </Row>
            ))}
            {data?.invited.map(({ person }) => (
              <Row key={person.userId} person={person} note="Invited, getting ready">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy === person.userId}
                  onClick={() => act(person.userId, { action: 'reject' })}
                >
                  Take back
                </Button>
              </Row>
            ))}
            {live.stage.map((s) => {
              const id = s.person.userId;
              const set = (
                label: string,
                on: boolean,
                body: Partial<LiveStageAction>,
                icon: React.ReactNode,
              ) => (
                <Button
                  size="sm"
                  variant={on ? 'secondary' : 'outline'}
                  aria-label={`${label} ${s.person.displayName}`}
                  title={label}
                  aria-pressed={on}
                  disabled={busy === id}
                  onClick={() => act(id, { action: 'set', ...body })}
                >
                  {icon}
                </Button>
              );
              return (
                <Row key={id} person={s.person} note={s.cohost ? 'Co-host' : 'On screen'}>
                  {set(
                    s.mic ? 'Mute' : 'Allow the microphone of',
                    s.mic,
                    { mic: !s.mic },
                    s.mic ? <Mic /> : <MicOff />,
                  )}
                  {set(
                    s.cam ? 'Turn off the camera of' : 'Allow the camera of',
                    s.cam,
                    { cam: !s.cam },
                    s.cam ? <Camera /> : <CameraOff />,
                  )}
                  {live.can.screen
                    ? set(
                        s.screen ? 'Stop screen sharing by' : 'Allow screen sharing by',
                        s.screen,
                        { screen: !s.screen },
                        <MonitorUp />,
                      )
                    : null}
                  {boss && live.isHost
                    ? set(
                        s.cohost ? 'Take co-host away from' : 'Make co-host:',
                        s.cohost,
                        { cohost: !s.cohost },
                        <Crown />,
                      )
                    : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger"
                    disabled={busy === id}
                    onClick={() => act(id, { action: 'remove' })}
                    aria-label={`Take ${s.person.displayName} off the screen`}
                  >
                    <UserMinus />
                  </Button>
                </Row>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function usePeople(live: LiveView) {
  const known = useKnownPeople();
  const { data } = useLiveData<{ viewers: LiveViewer[] }>(`/${live.liveId}/viewers`);
  return React.useMemo(() => {
    const here = (data?.viewers ?? []).filter((v) => v.online && !v.removed).map((v) => v.person);
    const ids = new Set(here.map((p) => p.userId));
    return { here, known: (known ?? []).filter((p) => !ids.has(p.userId)) };
  }, [data, known]);
}
function SearchBox({ q, onChange }: { q: string; onChange: (q: string) => void }) {
  return (
    <label className="relative mt-3 block">
      <Search
        className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
        aria-hidden
      />
      <Input
        className="ps-9"
        value={q}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search viewers, connections and followers"
        aria-label="Search people"
      />
    </label>
  );
}
const match = (p: NetworkPerson, q: string) =>
  `${p.displayName} ${p.handle}`.toLowerCase().includes(q.trim().toLowerCase());

function Invite({
  live,
  busy,
  taken,
  onInvite,
}: {
  live: LiveView;
  busy: string | null;
  taken: Set<string>;
  onInvite: (userId: string, seconds: number | null) => void;
}) {
  const { here, known } = usePeople(live);
  const [q, setQ] = React.useState('');
  const [seconds, setSeconds] = React.useState(0);
  const me = live.host.userId;
  const row = (p: NetworkPerson, note: string) => (
    <Row key={p.userId} person={p} note={note}>
      <Button
        size="sm"
        disabled={busy === p.userId || taken.has(p.userId)}
        onClick={() => onInvite(p.userId, seconds || null)}
        data-testid="live-invite"
      >
        <UserPlus /> {taken.has(p.userId) ? 'Invited' : 'Invite'}
      </Button>
    </Row>
  );
  return (
    <div>
      <SearchBox q={q} onChange={setQ} />
      <fieldset className="mt-3">
        <legend className="mb-1.5 text-meta text-text-muted">
          How long? A spotlight puts a viewer large on screen for a moment.
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {[0, ...LIVE_SPOTLIGHT_SECONDS].map((s) => (
            <Button
              key={s}
              size="sm"
              variant={seconds === s ? 'primary' : 'secondary'}
              aria-pressed={seconds === s}
              onClick={() => setSeconds(s)}
            >
              {s ? `Spotlight ${s / 60} min` : 'As long as you like'}
            </Button>
          ))}
        </div>
      </fieldset>
      <ul className="mt-2 max-h-[40vh] divide-y divide-border overflow-y-auto">
        {here.filter((p) => p.userId !== me && match(p, q)).map((p) => row(p, 'Watching now'))}
        {known.filter((p) => p.userId !== me && match(p, q)).map((p) => row(p, 'Not watching yet'))}
      </ul>
    </div>
  );
}

function Moderators({ live }: { live: LiveView }) {
  const api = useLiveApi();
  const { toast } = useToast();
  const { data, reload } = useLiveData<{ moderators: LiveModerator[] }>(
    `/${live.liveId}/moderators`,
  );
  return (
    <ModeratorList
      list={data?.moderators ?? []}
      people={usePeople(live)}
      onSet={(userId, rights) =>
        api
          .req('PUT', `/${live.liveId}/moderators/${userId}`, { rights })
          .then(reload)
          .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
      }
    />
  );
}

/** Also for community rooms. */
export function ModeratorList({
  list,
  people,
  onSet,
}: {
  list: LiveModerator[];
  people: { here: NetworkPerson[]; known: NetworkPerson[] };
  onSet: (userId: string, rights: LiveModRight[]) => Promise<unknown>;
}) {
  const [q, setQ] = React.useState('');
  const have = new Set(list.map((m) => m.person.userId));
  const more = [...people.here, ...people.known].filter((p) => !have.has(p.userId) && match(p, q));
  return (
    <div className="mt-2">
      <p className="text-meta text-text-muted">
        Moderators help with exactly what you choose. You can take it back at any time.
      </p>
      <ul className="divide-y divide-border">
        {list.map((m) => (
          <Row key={m.person.userId} person={m.person}>
            {LIVE_MOD_RIGHTS.map((r) => {
              const on = m.rights.includes(r.id);
              return (
                <Button
                  key={r.id}
                  size="sm"
                  variant={on ? 'primary' : 'secondary'}
                  aria-pressed={on}
                  title={r.hint}
                  onClick={() =>
                    void onSet(
                      m.person.userId,
                      on ? m.rights.filter((x) => x !== r.id) : [...m.rights, r.id],
                    )
                  }
                >
                  {r.label}
                </Button>
              );
            })}
          </Row>
        ))}
      </ul>
      <SearchBox q={q} onChange={setQ} />
      <ul className="max-h-[32vh] divide-y divide-border overflow-y-auto">
        {more.slice(0, 50).map((p) => (
          <Row key={p.userId} person={p}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void onSet(p.userId, ['comments', 'questions'])}
              data-testid="live-make-mod"
            >
              <ShieldCheck /> Make moderator
            </Button>
          </Row>
        ))}
      </ul>
    </div>
  );
}

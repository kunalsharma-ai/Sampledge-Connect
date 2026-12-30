'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import {
  CalendarPlus,
  Camera,
  CameraOff,
  ImagePlus,
  Mic,
  MicOff,
  Monitor,
  Radio,
  Search,
  Smartphone,
  RefreshCcw,
  X,
} from 'lucide-react';
import {
  LIVE_AUDIENCES,
  LIVE_CATEGORIES,
  LIVE_COUNTDOWN_SECONDS,
  LIVE_COVER_MAX_BYTES,
  LIVE_DESCRIPTION_MAX,
  LIVE_INVITE_MAX,
  LIVE_MODES,
  LIVE_SLOW_MODES,
  LIVE_TITLE_MAX,
  LIVE_VIDEO,
  uuidv7,
  type Connection,
  type CreateLiveRequest,
  type LiveAudience,
  type LiveCategory,
  type LiveCommunityRoom,
  type LiveEvent,
  type LiveOrientation,
  type LiveQuality,
  type LiveSetup,
  type LiveView,
  type NetworkPerson,
  type PersonWithRelationship,
} from '@sampledge/contracts';
import { Avatar, Button, Field, Input, Switch, Textarea, cn, useToast } from '@sampledge/ui';
import { ApiFailure } from '@/lib/api';
import { loadDevicePrefs } from '@/lib/call-devices';
import { useCalls } from '@/lib/calls';
import { liveHost, useLiveHost } from '@/lib/live-host';
import { liveError, useLiveApi, useLiveData } from '@/lib/live';
import { useNet } from '@/lib/network';
import { LiveEffectsButton } from './live-effects';
import { SelfView } from './live-self';
import { AUDIENCE_ICON, LiveMark, LiveState, StageButton } from './live-ui';

export const SELECT =
  'h-10 w-full rounded-md border border-border bg-surface-sunken px-2.5 text-body text-text focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
export const CARD = 'rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5';
export const LANGUAGES = [
  'en',
  'hi',
  'bn',
  'te',
  'mr',
  'ta',
  'gu',
  'kn',
  'ml',
  'pa',
  'or',
  'as',
  'ur',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'nl',
  'pl',
  'ru',
  'uk',
  'tr',
  'ar',
  'he',
  'fa',
  'id',
  'ms',
  'th',
  'vi',
  'zh',
  'ja',
  'ko',
  'sw',
];

/** A picture small enough for the server, without its hidden data (place, camera). */
export async function smallCover(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) throw new Error('Use a PNG, JPEG or WebP picture');
  for (const [side, q] of [
    [1280, 0.85],
    [1280, 0.7],
    [960, 0.7],
    [640, 0.6],
  ] as const) {
    const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', q));
    if (b && b.size <= LIVE_COVER_MAX_BYTES) return b;
  }
  throw new Error('This picture is too large');
}

/** How loud the microphone hears you, so a silent one is noticed before going live. */
export function MicMeter() {
  const { audio, micOn } = useLiveHost();
  const bar = React.useRef<HTMLSpanElement>(null);
  const [heard, setHeard] = React.useState(false);
  React.useEffect(() => {
    setHeard(false);
    if (!audio || !micOn) return;
    const ac = new AudioContext();
    const an = ac.createAnalyser();
    an.fftSize = 512;
    ac.createMediaStreamSource(new MediaStream([audio.mediaStreamTrack])).connect(an);
    const data = new Uint8Array(an.fftSize);
    const t = setInterval(() => {
      an.getByteTimeDomainData(data);
      const peak = data.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0) / 128;
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, peak * 1.6)})`;
      if (peak > 0.08) setHeard(true);
    }, 80);
    return () => {
      clearInterval(t);
      void ac.close();
    };
  }, [audio, micOn]);
  return (
    <div className="space-y-1">
      <span className="block h-2 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
        <span
          ref={bar}
          className="block h-full origin-left rounded-full bg-success transition-transform duration-75 rtl:origin-right"
          style={{ transform: 'scaleX(0)' }}
        />
      </span>
      <p className="text-meta text-text-muted" role="status">
        {!audio || !micOn
          ? 'Your microphone is off'
          : heard
            ? 'We can hear you'
            : 'Say something to test your microphone'}
      </p>
    </div>
  );
}

/** Connections and followers: the people the server lets you invite. Null while loading. */
export function useKnownPeople(): NetworkPerson[] | null {
  const { data: connections } = useNet<Connection[]>('/v1/network/connections', ['connections']);
  const { data: follows } = useNet<{ followers: PersonWithRelationship[] }>('/v1/network/follows', [
    'follows',
  ]);
  return React.useMemo(() => {
    if (!connections || !follows) return null;
    const by = new Map<string, NetworkPerson>();
    for (const p of [...(connections ?? []), ...(follows?.followers ?? [])])
      by.set(p.person.userId, p.person);
    return [...by.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [connections, follows]);
}

export function InvitePicker({
  value,
  onChange,
  max = LIVE_INVITE_MAX,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  max?: number;
}) {
  const known = useKnownPeople();
  const people = known ?? [];
  const [q, setQ] = React.useState('');
  const shown = people.filter((p) =>
    `${p.displayName} ${p.handle}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  if (known && !people.length)
    return (
      <p className="text-label font-normal text-text-muted">
        You can invite connections and followers. Find people in People first.
      </p>
    );
  return (
    <div className="space-y-2">
      <label className="relative block">
        <Search
          className="pointer-events-none absolute start-3 top-3 size-4 text-text-subtle"
          aria-hidden
        />
        <Input
          className="ps-9"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search your connections and followers"
          aria-label="Search people to invite"
        />
      </label>
      <p className="text-meta text-text-muted">{value.length} invited</p>
      <ul className="max-h-60 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {shown.map((p) => (
          <li key={p.userId}>
            <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-raised">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={value.includes(p.userId)}
                disabled={!value.includes(p.userId) && value.length >= max}
                onChange={(e) =>
                  onChange(
                    e.target.checked ? [...value, p.userId] : value.filter((id) => id !== p.userId),
                  )
                }
              />
              <Avatar
                name={p.displayName}
                who={p.userId}
                src={p.avatarUrl}
                size="sm"
                profile={false}
              />
              <span className="min-w-0 truncate text-label text-text">{p.displayName}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Countdown({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [n, setN] = React.useState(LIVE_COUNTDOWN_SECONDS);
  const done = React.useRef(onDone);
  done.current = onDone;
  React.useEffect(() => {
    if (!n) return done.current();
    const t = setTimeout(() => setN(n - 1), 1_000);
    return () => clearTimeout(t);
  }, [n]);
  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-black/55 text-white">
      <div className="text-center" role="status" aria-live="assertive">
        <p key={n} className="sc-live-count font-display text-[110px] font-bold leading-none">
          {n || 'Go'}
        </p>
        <p className="mt-2 text-[15px]">Nobody sees you yet</p>
        <Button variant="secondary" className="mt-4" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** A plan to start, or a room to go live in: the form is filled in from it. */
export interface LiveFrom {
  event?: LiveEvent;
  room?: LiveCommunityRoom;
}

export function GoLive({
  from = {},
  onLive,
  onPlan,
}: {
  from?: LiveFrom;
  onLive: () => void;
  onPlan: () => void;
}) {
  const { data: setup, error, reload } = useLiveData<LiveSetup>('/setup');
  if (error && !setup)
    return (
      <LiveState
        kind="error"
        title="Couldn’t open Go Live"
        description={error}
        action={{ label: 'Try again', onClick: () => void reload() }}
      />
    );
  if (!setup)
    return (
      <p role="status" className="p-10 text-center text-label text-text-muted">
        Getting your studio ready
      </p>
    );
  return <Studio setup={setup} from={from} reload={reload} onLive={onLive} onPlan={onPlan} />;
}

function Studio({
  setup,
  from: { event, room },
  reload,
  onLive,
  onPlan,
}: {
  setup: LiveSetup;
  from: LiveFrom;
  reload: () => Promise<void>;
  onLive: () => void;
  onPlan: () => void;
}) {
  const given = event ?? room;
  const api = useLiveApi();
  const host = useLiveHost();
  const { inCall } = useCalls();
  const { toast } = useToast();
  const id = React.useId();
  const [title, setTitle] = React.useState(event?.title ?? room?.name ?? '');
  const [description, setDescription] = React.useState(event?.description ?? '');
  const [category, setCategoryOnly] = React.useState<LiveCategory>(
    given?.category ?? setup.last?.category ?? 'social',
  );
  const [language, setLanguage] = React.useState(given?.language ?? setup.last?.language ?? 'en');
  const [audience, setAudience] = React.useState<LiveAudience>(
    given?.audience ?? (setup.audiences.includes('followers') ? 'followers' : setup.audiences[0]!),
  );
  const [groupId, setGroupId] = React.useState(event?.groupId ?? setup.groups[0]?.groupId ?? '');
  const [invited, setInvited] = React.useState<string[]>(event?.invitedUserIds ?? []);
  const best = setup.qualities.at(-1)!;
  const [quality, setQuality] = React.useState<LiveQuality>(
    setup.last?.quality && setup.qualities.includes(setup.last.quality) ? setup.last.quality : best,
  );
  const [orientation, setOrientation] = React.useState<LiveOrientation>(
    // From this device, not from the last broadcast: that one may have come from a phone.
    typeof matchMedia !== 'undefined' && matchMedia('(max-width: 640px)').matches
      ? 'portrait'
      : 'landscape',
  );
  const [allow, setAllow] = React.useState({
    comments: true,
    reactions: true,
    audienceList: false,
    questions: true,
    guestRequests: true,
    media: true,
    /** Only counts for followers and connections, where the switch is shown. */
    watchRequests: true,
    ...LIVE_MODES[category]?.allow,
  });
  const [slow, setSlow] = React.useState(LIVE_MODES[category]?.slowModeSeconds ?? 0);
  /** Each kind of broadcast starts with what fits it. */
  const setCategory = (c: LiveCategory) => {
    setCategoryOnly(c);
    setAllow((a) => ({
      ...a,
      comments: true,
      reactions: true,
      audienceList: false,
      questions: true,
      guestRequests: true,
      ...LIVE_MODES[c]?.allow,
    }));
    setSlow(LIVE_MODES[c]?.slowModeSeconds ?? 0);
  };
  const [cover, setCover] = React.useState<{ blob: Blob; url: string } | null>(null);
  const [devices, setDevices] = React.useState<MediaDeviceInfo[]>([]);
  const [tried, setTried] = React.useState(false);
  const clientLiveId = React.useRef(uuidv7());
  const open = setup.current;
  const free = setup.canGoLive && !open && !inCall;

  React.useEffect(() => {
    if (free) void liveHost.preview(quality, orientation);
  }, [free, quality, orientation]);
  // Leaving before going live turns the camera off.
  React.useEffect(
    () => () => {
      if (['preview', 'connecting', 'ready'].includes(liveHost.get().phase)) {
        if (liveHost.get().phase === 'preview') void liveHost.close();
        else void liveHost.end().catch(() => liveHost.close());
      }
    },
    [],
  );
  React.useEffect(() => {
    const load = () =>
      void navigator.mediaDevices
        ?.enumerateDevices()
        .then((d) => setDevices(d.filter((x) => x.deviceId)))
        .catch(() => undefined);
    load();
    navigator.mediaDevices?.addEventListener('devicechange', load);
    return () => navigator.mediaDevices?.removeEventListener('devicechange', load);
  }, [host.video, host.audio]);
  React.useEffect(() => () => void (cover && URL.revokeObjectURL(cover.url)), [cover]);

  const problems = {
    title: title.trim() ? null : 'Give your broadcast a title',
    group: audience === 'group' && !groupId ? 'Choose a group' : null,
    invited: audience === 'private' && !invited.length ? 'Invite at least one person' : null,
    media:
      host.phase === 'preview' && !(host.video && host.camOn) && !(host.audio && host.micOn)
        ? 'Turn on your camera or microphone'
        : null,
  };
  const go = async () => {
    setTried(true);
    const first = Object.values(problems).find(Boolean);
    if (first) return void toast({ title: first, tone: 'danger' });
    const req: CreateLiveRequest = {
      clientLiveId: clientLiveId.current,
      title,
      description,
      category,
      language,
      audience,
      groupId: audience === 'group' ? groupId : null,
      invitedUserIds: audience === 'private' ? invited : [],
      quality,
      orientation,
      allow,
      slowModeSeconds: slow,
      eventId: event?.eventId ?? null,
      roomId: room?.roomId ?? null,
    };
    try {
      await liveHost.prepare(api, req, cover?.blob ?? null);
    } catch (e) {
      clientLiveId.current = uuidv7();
      if (e instanceof ApiFailure && e.status === 409) void reload();
      toast({
        title: e instanceof ApiFailure ? liveError(e) : 'Your video couldn’t reach the server',
        description:
          e instanceof ApiFailure
            ? undefined
            : 'Your network may block video. Try another network, or Test calls in Settings.',
        tone: 'danger',
      });
    }
  };
  const start = async () => {
    try {
      await liveHost.start();
      onLive();
    } catch (e) {
      toast({ title: liveError(e), tone: 'danger' });
      clientLiveId.current = uuidv7();
      await liveHost.end().catch(() => liveHost.close());
      void liveHost.preview(quality, orientation);
    }
  };
  const cancel = async () => {
    clientLiveId.current = uuidv7();
    await liveHost.end().catch(() => liveHost.close());
    void liveHost.preview(quality, orientation);
  };

  if (open)
    return (
      <div
        className={cn(CARD, 'mx-auto mt-6 flex max-w-lg flex-col items-center gap-4 text-center')}
      >
        <LiveMark size={64} />
        <h2 className="text-h2 text-text">You already have a broadcast open</h2>
        <p className="text-label font-normal text-text-muted">
          “{open.title}” is {open.state === 'live' ? 'live' : 'getting ready'}, here or on another
          device.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            loading={host.phase === 'connecting'}
            onClick={() =>
              void (async () => {
                try {
                  await liveHost.resume(api, await api.req<LiveView>('GET', `/${open.liveId}`));
                  onLive();
                } catch (e) {
                  toast({ title: liveError(e), tone: 'danger' });
                  void reload();
                }
              })()
            }
          >
            Continue it here
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              void api
                .req('POST', `/${open.liveId}/end`)
                .then(() => liveHost.close())
                .then(reload)
                .catch((e) => toast({ title: liveError(e), tone: 'danger' }))
            }
          >
            End it
          </Button>
        </div>
      </div>
    );
  if (!setup.canGoLive || inCall)
    return (
      <LiveState
        kind="empty"
        title={inCall ? 'You’re in a call' : 'You can’t go live right now'}
        description={inCall ? 'End the call first, then go live.' : (setup.reason ?? undefined)}
      />
    );

  const cams = devices.filter((d) => d.kind === 'videoinput');
  const mics = devices.filter((d) => d.kind === 'audioinput');
  const busy = host.phase === 'connecting' || host.phase === 'ready';
  const prefs = loadDevicePrefs();
  return (
    <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
        <div
          data-live-preview
          className={cn(
            'relative mx-auto scroll-mt-3 overflow-hidden rounded-2xl bg-[#05070d]',
            orientation === 'portrait' ? 'aspect-[9/16] max-h-[60vh]' : 'aspect-video w-full',
          )}
        >
          <SelfView className="size-full object-cover" />
          {!host.camOn || !host.video ? (
            <div className="absolute inset-0 grid place-items-center p-6 text-center text-white">
              <div className="space-y-3">
                <CameraOff className="mx-auto size-8" aria-hidden />
                <p className="text-[14px]">{host.camError ?? 'Your camera is off'}</p>
                {host.camError ? (
                  <Button size="sm" onClick={() => void liveHost.openCamera()}>
                    Try again
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
          {host.phase === 'connecting' ? (
            <div
              className="absolute inset-0 z-10 grid place-items-center bg-black/55 text-white"
              role="status"
            >
              Connecting
            </div>
          ) : null}
          {host.phase === 'ready' ? (
            <Countdown onDone={() => void start()} onCancel={() => void cancel()} />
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
            <StageButton
              label="Switch camera"
              disabled={!host.video || !host.camOn}
              onClick={() => void liveHost.nextCamera()}
            >
              <RefreshCcw />
            </StageButton>
          </div>
        </div>
        <div className={cn(CARD, 'space-y-4')}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Camera" htmlFor={`${id}-cam`}>
              <select
                id={`${id}-cam`}
                className={SELECT}
                value={
                  host.video?.mediaStreamTrack.getSettings().deviceId ?? prefs.videoinput ?? ''
                }
                disabled={!cams.length || busy}
                onChange={(e) => void liveHost.useDevice('videoinput', e.target.value)}
              >
                {cams.length ? null : <option value="">No camera found</option>}
                {cams.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Microphone" htmlFor={`${id}-mic`}>
              <select
                id={`${id}-mic`}
                className={SELECT}
                value={
                  host.audio?.mediaStreamTrack.getSettings().deviceId ?? prefs.audioinput ?? ''
                }
                disabled={!mics.length || busy}
                onChange={(e) => void liveHost.useDevice('audioinput', e.target.value)}
              >
                {mics.length ? null : <option value="">No microphone found</option>}
                {mics.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Microphone ${i + 1}`}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {host.micError ? <p className="text-meta text-danger">{host.micError}</p> : <MicMeter />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Quality"
              htmlFor={`${id}-q`}
              hint="Slow connections get a smaller picture"
            >
              <select
                id={`${id}-q`}
                className={SELECT}
                value={quality}
                disabled={busy}
                onChange={(e) => setQuality(e.target.value as LiveQuality)}
              >
                {setup.qualities.map((q) => (
                  <option key={q} value={q}>
                    {LIVE_VIDEO[q].label}
                  </option>
                ))}
              </select>
            </Field>
            <fieldset disabled={busy}>
              <legend className="mb-1.5 text-label text-text">Shape</legend>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['landscape', 'Wide', Monitor],
                    ['portrait', 'Tall', Smartphone],
                  ] as const
                ).map(([v, label, Icon]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={orientation === v}
                    onClick={() => setOrientation(v)}
                    className={cn(
                      'flex h-10 items-center justify-center gap-2 rounded-md border text-label',
                      orientation === v
                        ? 'border-accent bg-accent-soft text-text'
                        : 'border-border text-text-muted hover:text-text',
                    )}
                  >
                    <Icon className="size-4" aria-hidden /> {label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
          <LiveEffectsButton where="setup" />
          <div className="flex items-center gap-3">
            <span className="flex-1 text-label text-text">Blur my background</span>
            <Switch
              label="Blur my background"
              checked={host.blur}
              disabled={!host.video || busy}
              onChange={(v) => void liveHost.setBlur(v)}
            />
          </div>
        </div>
      </div>

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
      >
        {given ? (
          <p
            className="rounded-xl bg-accent-soft px-4 py-3 text-label text-text"
            data-testid="live-from"
          >
            {event ? `Starting your plan “${event.title}”` : `Going live in ${room!.name}`}
          </p>
        ) : setup.scheduling ? (
          <Button type="button" variant="outline" onClick={onPlan}>
            <CalendarPlus /> Plan it for later instead
          </Button>
        ) : null}
        <div className={cn(CARD, 'space-y-4')}>
          <Field
            label="Title"
            htmlFor={`${id}-title`}
            error={tried ? (problems.title ?? undefined) : undefined}
          >
            <Input
              id={`${id}-title`}
              value={title}
              maxLength={LIVE_TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What is it about?"
              data-testid="live-title"
            />
          </Field>
          <Field label="Description (optional)" htmlFor={`${id}-desc`}>
            <Textarea
              id={`${id}-desc`}
              rows={2}
              value={description}
              maxLength={LIVE_DESCRIPTION_MAX}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Category"
              htmlFor={`${id}-cat`}
              hint={LIVE_CATEGORIES.find((c) => c.id === category)?.hint}
            >
              <select
                id={`${id}-cat`}
                className={SELECT}
                value={category}
                onChange={(e) => setCategory(e.target.value as LiveCategory)}
              >
                {LIVE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Language" htmlFor={`${id}-lang`}>
              <select
                id={`${id}-lang`}
                className={SELECT}
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {new Intl.DisplayNames('en', { type: 'language' }).of(l)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div>
            <p className="mb-1.5 text-label text-text">Cover (optional)</p>
            {cover ? (
              <div className="relative w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cover.url}
                  alt="Your cover"
                  className="h-28 rounded-lg border border-border object-cover"
                />
                <button
                  type="button"
                  aria-label="Remove cover"
                  onClick={() => setCover(null)}
                  className="absolute -end-2 -top-2 rounded-full border border-border bg-surface p-1 text-text shadow"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ) : (
              <label className="flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border-strong px-4 py-3 text-label text-text-muted focus-within:outline-2 focus-within:outline-accent hover:text-text">
                <ImagePlus className="size-4" aria-hidden /> Choose a picture
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f)
                      void smallCover(f)
                        .then((blob) => setCover({ blob, url: URL.createObjectURL(blob) }))
                        .catch((err: Error) => toast({ title: err.message, tone: 'danger' }));
                  }}
                />
              </label>
            )}
          </div>
        </div>

        <fieldset className={CARD}>
          <legend className="sr-only">Who can watch</legend>
          <p className="mb-2 text-label text-text">Who can watch</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {LIVE_AUDIENCES.filter((a) => setup.audiences.includes(a.id)).map((a) => {
              const Icon = AUDIENCE_ICON[a.id];
              const on = audience === a.id;
              const none = a.id === 'group' && !setup.groups.length;
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={on}
                  disabled={none}
                  onClick={() => setAudience(a.id)}
                  className={cn(
                    'flex items-start gap-3 rounded-xl border p-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50',
                    on
                      ? 'border-accent bg-accent-soft'
                      : 'border-border hover:border-border-strong',
                  )}
                  data-testid={`live-audience-${a.id}`}
                >
                  <Icon className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  <span>
                    <span className="block text-label text-text">{a.label}</span>
                    <span className="block text-meta text-text-muted">
                      {none ? 'You’re not in a group yet' : a.hint}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {audience === 'group' ? (
            <div className="mt-3">
              <Field label="Group" htmlFor={`${id}-group`}>
                <select
                  id={`${id}-group`}
                  className={SELECT}
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                >
                  {setup.groups.map((g) => (
                    <option key={g.groupId} value={g.groupId}>
                      {g.name} ({g.members})
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          ) : null}
          {audience === 'private' ? (
            <div className="mt-3">
              <InvitePicker value={invited} onChange={setInvited} />
              {tried && problems.invited ? (
                <p className="mt-1 text-meta text-danger">{problems.invited}</p>
              ) : null}
            </div>
          ) : null}
        </fieldset>

        <div className={cn(CARD, 'space-y-3')}>
          {(
            [
              ['comments', 'Comments', 'Viewers can write comments'],
              ['media', 'Stickers, GIFs and pictures', 'In comments'],
              ['reactions', 'Reactions', 'Viewers can send floating reactions'],
              ['questions', 'Questions', 'Viewers can ask and vote for questions'],
              ['guestRequests', 'Requests to join', 'Viewers can ask to come on screen'],
              ['audienceList', 'Show who is watching', 'Viewers can open the audience list'],
              ...(audience === 'followers' || audience === 'connections'
                ? [
                    [
                      'watchRequests',
                      'Others may ask to watch',
                      inConnect(
                        'People it isn’t for see the title in Vibe Live. You decide who comes in.',
                      ),
                    ] as const,
                  ]
                : []),
            ] as const
          ).map(([k, label, hint]) => (
            <div key={k} className="flex items-center gap-3">
              <span className="flex-1 text-label text-text">
                {label}
                <span className="block text-meta font-normal text-text-muted">{hint}</span>
              </span>
              <Switch
                label={label}
                checked={allow[k]}
                onChange={(v) => setAllow((a) => ({ ...a, [k]: v }))}
              />
            </div>
          ))}
          {allow.comments ? (
            <Field
              label="Slow mode"
              htmlFor={`${id}-slow`}
              hint="Time between one viewer’s comments"
            >
              <select
                id={`${id}-slow`}
                className={SELECT}
                value={slow}
                onChange={(e) => setSlow(Number(e.target.value))}
              >
                {LIVE_SLOW_MODES.map((s) => (
                  <option key={s} value={s}>
                    {s ? `${s} seconds` : 'Off'}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
        </div>

        <div className="sticky -bottom-4 -mx-1 space-y-2 bg-gradient-to-t from-bg via-bg to-transparent px-1 pb-3 pt-4 sm:-bottom-6">
          {tried && problems.media ? (
            <p className="text-meta text-danger">{problems.media}</p>
          ) : null}
          <Button
            type="submit"
            size="lg"
            className="w-full bg-[#D81B4A] text-white hover:bg-[#B9123C]"
            loading={busy}
            data-testid="go-live"
          >
            <Radio /> Go live now
          </Button>
          <p className="text-center text-meta text-text-muted">
            Up to {setup.maxViewers} viewers and {setup.maxMinutes} minutes.{' '}
            {setup.recording
              ? 'Nothing is recorded unless you press Record.'
              : 'Broadcasts are not recorded.'}
          </p>
        </div>
      </form>
    </div>
  );
}

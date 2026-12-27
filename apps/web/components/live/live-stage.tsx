'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  CameraOff,
  CirclePause,
  Play,
  Flag,
  Info,
  Maximize,
  MessageSquare,
  Mic,
  Minimize2,
  MicOff,
  PhoneOff,
  Settings2,
  Share2,
  RefreshCcw,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import {
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import {
  LIVE_END_REASONS,
  LIVE_SLOW_MODES,
  liveAudienceLabel,
  liveCategoryLabel,
  liveCount,
  liveDuration,
  type LiveComment,
  type LiveJoin,
  type LiveView,
  type LiveViewer,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Switch,
  Textarea,
  cn,
  useProfileOpener,
  useToast,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { liveHost, useLiveHost } from '@/lib/live-host';
import {
  liveError,
  shareLive,
  useLiveApi,
  useLiveData,
  useLivePicture,
  useLiveRoom,
  useSince,
  type LiveRoom,
} from '@/lib/live';
import { useNetwork } from '@/lib/network';
import { ReportDialog } from '../network/people';
import { LiveComments, LiveComposer, type CommentActions } from './live-chat';
import { CATEGORY_LOOK, FloatingReactions, LiveBadge, StageButton, ViewerCount } from './live-ui';

type Report = { type: 'live' | 'live_comment'; id: string; name: string; block: string } | null;

/** Comment and people actions the host and viewers share. */
function useStageActions(room: LiveRoom, liveId: string) {
  const api = useLiveApi();
  const net = useNetwork();
  const { toast } = useToast();
  const [report, setReport] = React.useState<Report>(null);
  const run = async (what: () => Promise<unknown>, done?: string) => {
    try {
      await what();
      if (done) toast({ title: done, tone: 'success' });
    } catch (e) {
      toast({ title: liveError(e), tone: 'danger' });
    }
  };
  const about = (c: LiveComment, action: string, done: string) =>
    void run(async () => {
      await api.req('POST', `/${liveId}/viewers/${c.author.userId}`, { action });
      if (action === 'block' || action === 'remove') room.hide(c.author.userId);
    }, done);
  const isHost = !!room.live?.isHost;
  const actions: CommentActions = {
    report: (c) =>
      setReport({
        type: 'live_comment',
        id: c.commentId,
        name: `${c.author.displayName}’s comment`,
        block: c.author.displayName,
      }),
    block: (c) => {
      const name = c.author.displayName;
      if (isHost) return about(c, 'block', `${name} is blocked and can’t see your broadcasts`);
      void run(async () => {
        await net.act({
          method: 'PUT',
          path: `/v1/network/blocks/${c.author.userId}`,
          label: `Block ${name}`,
          scopes: ['blocks', 'connections'],
        });
        room.hide(c.author.userId);
      }, `${name} is blocked`);
    },
    ...(isHost
      ? {
          pin: (c: LiveComment | null) =>
            void run(async () =>
              room.setLive(
                await api.req<LiveView>('PATCH', `/${liveId}`, {
                  pinnedCommentId: c?.commentId ?? null,
                }),
              ),
            ),
          mute: (c: LiveComment) =>
            about(c, 'mute', `${c.author.displayName} can’t comment until you allow it`),
          remove: (c: LiveComment) => about(c, 'remove', `${c.author.displayName} is out`),
        }
      : {}),
  };
  const share = () =>
    room.live
      ? run(async () => {
          if ((await shareLive(room.live!)) === 'copied')
            toast({
              title: 'Link copied',
              description: 'Only people who may watch this broadcast can open it.',
              tone: 'success',
            });
        })
      : undefined;
  const dialog = report ? (
    <ReportDialog
      targetType={report.type}
      targetId={report.id}
      name={report.name}
      blockName={report.block}
      open
      onOpenChange={(o) => !o && setReport(null)}
    />
  ) : null;
  return { api, actions, run, share, report: setReport, dialog };
}

/** Video in the middle, comments over it on small screens and beside it on wide ones. */
function Stage({
  label,
  top,
  picture,
  floating,
  notice,
  side,
  bottom,
}: {
  label: string;
  top: React.ReactNode;
  picture: React.ReactNode;
  floating: React.ReactNode;
  notice: React.ReactNode;
  side: React.ReactNode;
  bottom: React.ReactNode;
}) {
  return createPortal(
    <section
      aria-label={label}
      className="fixed inset-0 z-[45] flex h-dvh flex-col bg-[#05070d] text-white lg:flex-row"
      data-testid="live-stage"
    >
      <div className="absolute inset-0 min-w-0 lg:relative lg:flex-1">
        {picture}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/75 to-transparent" />
        <div className="absolute inset-x-0 top-0 z-10 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4">
          {top}
        </div>
        {floating}
        {notice}
      </div>
      <aside
        aria-label="Comments and controls"
        className="pointer-events-none relative mt-auto flex h-[46dvh] flex-col justify-end gap-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 lg:mt-0 lg:h-full lg:w-[380px] lg:border-s lg:border-white/10 lg:bg-none lg:bg-[#0b1020] [&>*]:pointer-events-auto"
      >
        {side}
        {bottom}
      </aside>
    </section>,
    document.body,
  );
}

function HostLine({ live, children }: { live: LiveView; children?: React.ReactNode }) {
  const open = useProfileOpener();
  const seconds = useSince(live.startedAt);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => open?.(live.host.userId)}
        className="flex min-w-0 max-w-full items-center gap-2 rounded-full bg-black/45 py-1 pe-3 ps-1 text-start focus-visible:outline-2 focus-visible:outline-white"
        aria-label={`Open ${live.host.displayName}'s profile`}
      >
        <Avatar name={live.host.displayName} src={live.host.avatarUrl} size="sm" profile={false} />
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold">{live.host.displayName}</span>
          <span className="block max-w-[46vw] truncate text-[12px] text-white/75 sm:max-w-72">
            {live.title}
          </span>
        </span>
      </button>
      {live.state === 'live' ? (
        <>
          <LiveBadge />
          <ViewerCount n={live.viewers} />
          <span
            className="rounded-md bg-black/55 px-2 py-1 text-[12px] font-semibold leading-none tabular-nums"
            aria-label="Time live"
          >
            {liveDuration(seconds)}
          </span>
        </>
      ) : null}
      <span className="ms-auto flex items-center gap-2">{children}</span>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-[5] grid place-items-center p-6 text-center" role="status">
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-2xl bg-black/60 px-6 py-5 backdrop-blur-sm">
        {children}
      </div>
    </div>
  );
}

function Details({ live, onClose }: { live: LiveView; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={live.title} description={live.description || undefined}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-label text-text">
          <dt className="text-text-muted">Category</dt>
          <dd>{liveCategoryLabel(live.category)}</dd>
          <dt className="text-text-muted">Who can watch</dt>
          <dd>{liveAudienceLabel(live.audience)}</dd>
          <dt className="text-text-muted">Language</dt>
          <dd>
            {new Intl.DisplayNames(undefined, { type: 'language' }).of(live.language) ??
              live.language}
          </dd>
        </dl>
      </DialogContent>
    </Dialog>
  );
}

/** Who is watching. The host can also act on each person. */
function Viewers({
  live,
  onClose,
  onHide,
}: {
  live: LiveView;
  onClose: () => void;
  onHide: (id: string) => void;
}) {
  const api = useLiveApi();
  const { toast } = useToast();
  const { data, error, reload } = useLiveData<{ viewers: LiveViewer[] }>(
    `/${live.liveId}/viewers`,
    10_000,
  );
  const [busy, setBusy] = React.useState<string | null>(null);
  const act = async (v: LiveViewer, action: string) => {
    setBusy(v.person.userId);
    try {
      await api.req('POST', `/${live.liveId}/viewers/${v.person.userId}`, { action });
      if (action === 'remove' || action === 'block') onHide(v.person.userId);
      await reload();
    } catch (e) {
      toast({ title: liveError(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const list = data?.viewers ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Audience" description={`${live.viewers} watching now`}>
        {error ? <p className="text-label text-danger">{error}</p> : null}
        {data && !list.length ? (
          <p className="text-label font-normal text-text-muted">Nobody has joined yet.</p>
        ) : null}
        <ul className="divide-y divide-border">
          {list.map((v) => (
            <li key={v.person.userId} className="flex flex-wrap items-center gap-2 py-2.5">
              <Avatar
                name={v.person.displayName}
                src={v.person.avatarUrl}
                size="sm"
                profileId={v.person.userId}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label text-text">{v.person.displayName}</span>
                <span className="block text-meta text-text-muted">
                  {v.removed
                    ? 'Removed'
                    : v.mutedUntil
                      ? 'Comments stopped'
                      : v.online
                        ? 'Watching'
                        : 'Left'}
                </span>
              </span>
              {live.isHost ? (
                <span className="flex gap-1.5">
                  {v.removed ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy === v.person.userId}
                      onClick={() => void act(v, 'let_back')}
                    >
                      Let back in
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy === v.person.userId}
                        onClick={() => void act(v, v.mutedUntil ? 'unmute' : 'mute')}
                      >
                        {v.mutedUntil ? 'Allow comments' : 'Stop comments'}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy === v.person.userId}
                        onClick={() => void act(v, 'remove')}
                      >
                        Remove
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-danger"
                        disabled={busy === v.person.userId}
                        onClick={() => void act(v, 'block')}
                      >
                        Block
                      </Button>
                    </>
                  )}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

// ─── watching ───────────────────────────────────────────────────────────────

/** Connects to the video while the broadcast is on, and again when the connection is lost. */
function useWatching(liveId: string, on: boolean) {
  const api = useLiveApi();
  const video = React.useRef<HTMLVideoElement>(null);
  const audio = React.useRef<HTMLAudioElement>(null);
  const [state, setState] = React.useState<'connecting' | 'on' | 'lost'>('connecting');
  const [picture, setPicture] = React.useState(false);
  const [blocked, setBlocked] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [again, setAgain] = React.useState(0);
  const current = React.useRef<Room | null>(null);

  React.useEffect(() => {
    if (!on) return;
    let stop = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let wait = 1_000;
    const join = async () => {
      const room = new Room({ adaptiveStream: { pixelDensity: 'screen' }, dynacast: true });
      const attach = (t: RemoteTrack) => {
        if (t.kind === Track.Kind.Video && video.current) {
          t.attach(video.current);
          setPicture(!t.isMuted);
        } else if (t.kind === Track.Kind.Audio && audio.current) t.attach(audio.current);
      };
      const shown = (p: { kind: Track.Kind }, yes: boolean) => {
        if (p.kind === Track.Kind.Video) setPicture(yes);
      };
      room
        .on(RoomEvent.TrackSubscribed, attach)
        .on(RoomEvent.TrackUnsubscribed, (t, p: RemoteTrackPublication) => {
          t.detach();
          shown(p, false);
        })
        .on(RoomEvent.TrackMuted, (p) => shown(p, false))
        .on(RoomEvent.TrackUnmuted, (p) => shown(p, true))
        .on(RoomEvent.AudioPlaybackStatusChanged, () => setBlocked(!room.canPlaybackAudio))
        .on(RoomEvent.Reconnecting, () => setState('lost'))
        .on(RoomEvent.Reconnected, () => setState('on'))
        .on(RoomEvent.Disconnected, (why) => {
          if (stop || current.current !== room) return;
          setPicture(false);
          // Put out by the host, or over: the comments' connection says which.
          if (why === DisconnectReason.PARTICIPANT_REMOVED || why === DisconnectReason.ROOM_DELETED)
            return;
          setState('lost');
          retry = setTimeout(() => void join(), wait);
          wait = Math.min(wait * 2, 15_000);
        });
      current.current = room;
      try {
        const r = await api.req<LiveJoin>('POST', `/${liveId}/join`);
        if (stop) return;
        await room.connect(r.join.url, r.join.token);
        if (stop) return void room.disconnect();
        wait = 1_000;
        setError(null);
        setState('on');
        setBlocked(!room.canPlaybackAudio);
      } catch (e) {
        if (stop) return;
        const status = (e as { status?: number }).status;
        // Full, not allowed, over: said once, tried again only when asked.
        if (status && status < 500) return setError(liveError(e));
        setState('lost');
        retry = setTimeout(() => void join(), wait);
        wait = Math.min(wait * 2, 15_000);
      }
    };
    setState('connecting');
    setError(null);
    void join();
    return () => {
      stop = true;
      if (retry) clearTimeout(retry);
      const room = current.current;
      current.current = null;
      void room?.disconnect();
      setPicture(false);
    };
  }, [api, liveId, on, again]);

  return {
    video,
    audio,
    state,
    picture,
    blocked,
    error,
    retry: () => setAgain((n) => n + 1),
    sound: () => void current.current?.startAudio(),
  };
}

export function WatchStage({
  liveId,
  onClose,
  onMessage,
  onOwn,
}: {
  liveId: string;
  onClose: () => void;
  onMessage?: (userId: string) => void;
  onOwn?: () => void;
}) {
  const { session } = useAuth();
  const me = session!.user.userId;
  const room = useLiveRoom(liveId);
  const { live } = room;
  const net = useNetwork();
  const stage = useStageActions(room, liveId);
  // Your own link: back to your broadcast, not a viewer of yourself.
  const own = !!live?.isHost && live.state === 'live';
  React.useEffect(() => {
    if (own) onOwn?.();
  }, [own, onOwn]);
  const on = live?.state === 'live' && !own && !room.removed && !room.error;
  const tv = useWatching(liveId, on);
  const [replyTo, setReplyTo] = React.useState<LiveComment | null>(null);
  const [open, setOpen] = React.useState<'details' | 'viewers' | null>(null);
  const [silent, setSilent] = React.useState(false);
  const cover = useLivePicture({ liveId, hasCover: !!live?.hasCover });
  const frame = React.useRef<HTMLDivElement>(null);
  const rel = live?.relationship;

  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[role=dialog]'))
        onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const follow = () =>
    stage.run(
      async () => {
        const next = !(rel!.following || rel!.followRequested);
        await net.act({
          method: next ? 'PUT' : 'DELETE',
          path: `/v1/network/follows/user/${live!.host.userId}`,
          label: `${next ? 'Follow' : 'Unfollow'} ${live!.host.displayName}`,
          scopes: ['follows'],
        });
        room.setLive(await stage.api.req<LiveView>('GET', `/${liveId}`));
      },
      rel!.following || rel!.followRequested ? undefined : `You follow ${live!.host.displayName}`,
    );

  if (!live || room.error || room.removed || live.state === 'ended')
    return (
      <Stage
        label="Broadcast"
        top={
          <div className="flex justify-end">
            <StageButton label="Close" onClick={onClose}>
              <X />
            </StageButton>
          </div>
        }
        picture={<div className="absolute inset-0 bg-gradient-to-br from-[#2a0f3d] to-[#05070d]" />}
        floating={null}
        side={null}
        bottom={null}
        notice={
          <Center>
            <p className="text-[17px] font-semibold">
              {room.removed
                ? 'The host removed you from this broadcast'
                : live?.state === 'ended'
                  ? 'This broadcast has ended'
                  : room.error
                    ? 'This broadcast can’t be opened'
                    : 'Opening the broadcast'}
            </p>
            {live?.state === 'ended' && !room.removed ? (
              <p className="text-[14px] text-white/75">
                {live.host.displayName} was live for{' '}
                {liveDuration(
                  (Date.parse(live.endedAt ?? live.startedAt!) - Date.parse(live.startedAt!)) /
                    1000,
                )}
                .
              </p>
            ) : null}
            {room.error ? (
              <p className="text-[14px] text-white/75">
                It may have ended, or it is only for certain people. {room.error}
              </p>
            ) : null}
            {live || room.error ? <Button onClick={onClose}>Back to VibeLive</Button> : null}
          </Center>
        }
      />
    );

  const waiting = live.hostAwayUntil
    ? 'The host lost their connection. The broadcast continues when they are back.'
    : live.paused
      ? 'The host paused the broadcast for a moment.'
      : null;
  return (
    <Stage
      label={`${live.host.displayName} live: ${live.title}`}
      top={
        <HostLine live={live}>
          {rel?.canFollow ? (
            <Button
              size="sm"
              variant={rel.following || rel.followRequested ? 'secondary' : 'primary'}
              onClick={() => void follow()}
            >
              {rel.following ? 'Following' : rel.followRequested ? 'Requested' : 'Follow'}
            </Button>
          ) : null}
          <StageButton label="Leave" onClick={onClose} data-testid="live-leave">
            <X />
          </StageButton>
        </HostLine>
      }
      picture={
        <div ref={frame} className="absolute inset-0 bg-[#05070d]">
          {!tv.picture ? (
            <div className={cn('absolute inset-0 bg-gradient-to-br', CATEGORY_LOOK[live.category])}>
              {cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={cover} alt="" className="size-full object-cover opacity-70" />
              ) : (
                <div className="grid size-full place-items-center">
                  <Avatar
                    name={live.host.displayName}
                    src={live.host.avatarUrl}
                    size="lg"
                    profile={false}
                  />
                </div>
              )}
            </div>
          ) : null}
          <video
            ref={tv.video}
            autoPlay
            playsInline
            muted
            className={cn('relative size-full object-contain', !tv.picture && 'opacity-0')}
            data-testid="live-video"
          />
          <audio ref={tv.audio} autoPlay muted={silent} />
        </div>
      }
      floating={<FloatingReactions listen={room.onReactions} />}
      notice={
        tv.error ? (
          <Center>
            <p className="text-[15px]">{tv.error}</p>
            <Button onClick={tv.retry}>Try again</Button>
          </Center>
        ) : waiting ? (
          <Center>
            {live.hostAwayUntil ? <WifiOff aria-hidden /> : <CirclePause aria-hidden />}
            <p className="text-[15px]">{waiting}</p>
          </Center>
        ) : tv.state !== 'on' ? (
          <Center>
            <p className="text-[15px]">
              {tv.state === 'lost' ? 'Your connection dropped. Reconnecting' : 'Connecting'}
            </p>
          </Center>
        ) : tv.blocked ? (
          <Center>
            <Button onClick={tv.sound}>
              <Volume2 /> Turn sound on
            </Button>
          </Center>
        ) : null
      }
      side={
        <LiveComments
          room={room}
          me={me}
          actions={stage.actions}
          onReply={setReplyTo}
          className="sc-live-fade min-h-0 flex-1 lg:[mask-image:none]"
        />
      }
      bottom={
        <>
          <LiveComposer room={room} replyTo={replyTo} onReplyDone={() => setReplyTo(null)} />
          <div className="flex items-center gap-2 overflow-x-auto">
            <StageButton
              label={silent ? 'Sound on' : 'Sound off'}
              on={!silent}
              onClick={() => setSilent((v) => !v)}
            >
              {silent ? <VolumeX /> : <Volume2 />}
            </StageButton>
            <StageButton label="Share" onClick={() => void stage.share()}>
              <Share2 />
            </StageButton>
            <StageButton label="About this broadcast" onClick={() => setOpen('details')}>
              <Info />
            </StageButton>
            {live.allow.audienceList ? (
              <StageButton label="Audience" onClick={() => setOpen('viewers')}>
                <Users />
              </StageButton>
            ) : null}
            {rel?.canMessage && onMessage ? (
              <StageButton
                label={`Message ${live.host.displayName}`}
                onClick={() => {
                  onClose();
                  onMessage(live.host.userId);
                }}
              >
                <MessageSquare />
              </StageButton>
            ) : null}
            <StageButton
              label="Full screen"
              className="hidden sm:grid"
              onClick={() =>
                void (document.fullscreenElement
                  ? document.exitFullscreen()
                  : frame.current?.requestFullscreen?.())
              }
            >
              <Maximize />
            </StageButton>
            <StageButton
              label="Report broadcast"
              onClick={() =>
                stage.report({
                  type: 'live',
                  id: liveId,
                  name: 'this broadcast',
                  block: live.host.displayName,
                })
              }
            >
              <Flag />
            </StageButton>
          </div>
          {open === 'details' ? <Details live={live} onClose={() => setOpen(null)} /> : null}
          {open === 'viewers' ? (
            <Viewers live={live} onClose={() => setOpen(null)} onHide={room.hide} />
          ) : null}
          {stage.dialog}
        </>
      }
    />
  );
}

// ─── hosting ────────────────────────────────────────────────────────────────

function HostSettings({
  live,
  onSave,
  onClose,
}: {
  live: LiveView;
  onSave: (body: object) => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = React.useState(live.title);
  const [description, setDescription] = React.useState(live.description);
  const [words, setWords] = React.useState((live.blockedWords ?? []).join(', '));
  const toggles = [
    ['comments', 'Comments', 'Viewers can write comments'],
    ['reactions', 'Reactions', 'Viewers can send floating reactions'],
    ['audienceList', 'Show who is watching', 'Viewers can open the audience list'],
  ] as const;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Broadcast settings" description="Changes reach everyone at once.">
        <div className="space-y-4">
          {toggles.map(([k, label, hint]) => (
            <div key={k} className="flex items-center gap-3">
              <span className="flex-1 text-label text-text">
                {label}
                <span className="block text-meta font-normal text-text-muted">{hint}</span>
              </span>
              <Switch
                label={label}
                checked={live.allow[k]}
                onChange={(v) => void onSave({ allow: { [k]: v } })}
              />
            </div>
          ))}
          <Field label="Slow mode" htmlFor="live-slow" hint="Time between one viewer’s comments">
            <select
              id="live-slow"
              value={live.slowModeSeconds}
              onChange={(e) => void onSave({ slowModeSeconds: Number(e.target.value) })}
              className="h-10 w-full rounded-md border border-border bg-surface-sunken px-2.5 text-body text-text"
            >
              {LIVE_SLOW_MODES.map((s) => (
                <option key={s} value={s}>
                  {s ? `${s} seconds` : 'Off'}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Title" htmlFor="live-title-edit">
            <Input
              id="live-title-edit"
              value={title}
              maxLength={100}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Description" htmlFor="live-desc-edit">
            <Textarea
              id="live-desc-edit"
              rows={2}
              value={description}
              maxLength={500}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field
            label="Blocked words"
            htmlFor="live-words"
            hint="Separate with commas. Comments with these words are not sent."
          >
            <Input id="live-words" value={words} onChange={(e) => setWords(e.target.value)} />
          </Field>
          <Button
            disabled={!title.trim()}
            onClick={() =>
              void onSave({
                title,
                description,
                blockedWords: words
                  .split(',')
                  .map((w) => w.trim())
                  .filter((w) => w.length > 1),
              }).then(onClose)
            }
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Your own picture, straight from the camera. */
export function SelfView({ className }: { className?: string }) {
  const host = useLiveHost();
  const el = React.useRef<HTMLVideoElement>(null);
  const { video, camOn, blur } = host;
  React.useEffect(() => {
    const v = el.current;
    if (!v || !video || !camOn) return;
    video.attach(v);
    return () => void video.detach(v);
  }, [video, camOn, blur]);
  const front = video?.mediaStreamTrack.getSettings().facingMode !== 'environment';
  return (
    <video
      ref={el}
      autoPlay
      playsInline
      muted
      className={cn(className, front && '-scale-x-100', (!video || !camOn) && 'opacity-0')}
      data-testid="live-self"
    />
  );
}

export function HostStage({ liveId }: { liveId: string }) {
  const { session } = useAuth();
  const me = session!.user;
  const host = useLiveHost();
  const room = useLiveRoom(liveId);
  const { live } = room;
  const stage = useStageActions(room, liveId);
  const [replyTo, setReplyTo] = React.useState<LiveComment | null>(null);
  const [open, setOpen] = React.useState<'viewers' | 'settings' | 'end' | null>(null);
  const [busy, setBusy] = React.useState(false);
  const left = live?.endsAt ? (Date.parse(live.endsAt) - Date.now()) / 60_000 : Infinity;

  React.useEffect(() => {
    if (live?.state === 'ended') void liveHost.over();
  }, [live?.state]);

  if (!live) return null;
  const save = (body: object) =>
    stage.run(async () => room.setLive(await stage.api.req('PATCH', `/${liveId}`, body)));
  const pause = () => stage.run(() => liveHost.pause(!live.paused));
  return (
    <Stage
      label="Your broadcast"
      top={
        <HostLine live={live}>
          <StageButton label="Stay live and look around" onClick={() => liveHost.setSmall(true)}>
            <Minimize2 />
          </StageButton>
          <Button
            size="sm"
            variant="danger"
            onClick={() => setOpen('end')}
            data-testid="live-end"
            className="bg-[#D81B4A] text-white"
          >
            <PhoneOff /> End
          </Button>
        </HostLine>
      }
      picture={
        <div className="absolute inset-0 bg-[#05070d]">
          {!host.camOn || !host.video ? (
            <div className="absolute inset-0 grid place-items-center bg-gradient-to-br from-[#2a0f3d] to-[#05070d]">
              <Avatar name={me.displayName} src={live.host.avatarUrl} size="lg" profile={false} />
            </div>
          ) : null}
          <SelfView className="relative size-full object-contain" />
        </div>
      }
      floating={<FloatingReactions listen={room.onReactions} />}
      notice={
        host.link !== 'ok' ? (
          <Center>
            <WifiOff aria-hidden />
            <p className="text-[15px]">
              {host.link === 'elsewhere'
                ? 'Your broadcast moved to another device.'
                : 'Your connection dropped. Reconnecting; your viewers are waiting.'}
            </p>
            {host.link === 'elsewhere' ? (
              <>
                <Button onClick={() => void stage.run(() => liveHost.resume(stage.api, live))}>
                  Bring it back here
                </Button>
                <Button
                  variant="ghost"
                  className="text-white"
                  onClick={() => void liveHost.close()}
                >
                  Close
                </Button>
              </>
            ) : null}
          </Center>
        ) : live.paused ? (
          <Center>
            <CirclePause aria-hidden />
            <p className="text-[15px]">Paused. Viewers don’t see or hear you.</p>
            <Button onClick={() => void pause()}>Continue</Button>
          </Center>
        ) : left < 5 ? (
          <p
            role="status"
            className="absolute inset-x-0 top-24 z-[5] mx-auto w-fit rounded-full bg-[#F9A825] px-4 py-1.5 text-[13px] font-semibold text-[#1b1200]"
          >
            This broadcast ends in {Math.max(1, Math.ceil(left))} min
          </p>
        ) : null
      }
      side={
        <LiveComments
          room={room}
          me={me.userId}
          actions={stage.actions}
          onReply={setReplyTo}
          className="sc-live-fade min-h-0 flex-1 lg:[mask-image:none]"
        />
      }
      bottom={
        <>
          <LiveComposer room={room} replyTo={replyTo} onReplyDone={() => setReplyTo(null)} />
          <div
            className="flex items-center gap-2 overflow-x-auto lg:flex-wrap"
            role="toolbar"
            aria-label="Broadcast controls"
          >
            <StageButton
              label={host.micOn ? 'Turn microphone off' : 'Turn microphone on'}
              on={host.micOn}
              disabled={live.paused}
              onClick={() => void liveHost.setMic(!host.micOn)}
            >
              {host.micOn ? <Mic /> : <MicOff />}
            </StageButton>
            <StageButton
              label={host.camOn ? 'Turn camera off' : 'Turn camera on'}
              on={host.camOn}
              disabled={live.paused}
              onClick={() => void liveHost.setCam(!host.camOn)}
            >
              {host.camOn ? <Camera /> : <CameraOff />}
            </StageButton>
            <StageButton
              label="Switch camera"
              disabled={!host.video || !host.camOn || live.paused}
              onClick={() => void stage.run(() => liveHost.nextCamera())}
            >
              <RefreshCcw />
            </StageButton>
            <StageButton
              label={live.paused ? 'Continue' : 'Pause'}
              on={!live.paused}
              onClick={() => void pause()}
            >
              {live.paused ? <Play /> : <CirclePause />}
            </StageButton>
            <StageButton label="Audience" onClick={() => setOpen('viewers')}>
              <Users />
            </StageButton>
            <StageButton label="Share" onClick={() => void stage.share()}>
              <Share2 />
            </StageButton>
            <StageButton label="Settings" onClick={() => setOpen('settings')}>
              <Settings2 />
            </StageButton>
          </div>
          {host.camError || host.micError ? (
            <p className="text-[12px] text-[#FFC2CF]">{host.camError ?? host.micError}</p>
          ) : null}
          {open === 'viewers' ? (
            <Viewers live={live} onClose={() => setOpen(null)} onHide={room.hide} />
          ) : null}
          {open === 'settings' ? (
            <HostSettings live={live} onSave={save} onClose={() => setOpen(null)} />
          ) : null}
          {open === 'end' ? (
            <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
              <DialogContent
                title="End this broadcast?"
                description={
                  live.viewers
                    ? `${liveCount(live.viewers)} watching right now. It ends for everyone.`
                    : 'It can’t be started again.'
                }
              >
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setOpen(null)}>
                    Keep going
                  </Button>
                  <Button
                    variant="danger"
                    loading={busy}
                    data-testid="live-end-confirm"
                    onClick={() => {
                      setBusy(true);
                      void stage.run(() => liveHost.end()).finally(() => setBusy(false));
                    }}
                  >
                    End broadcast
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          ) : null}
          {stage.dialog}
        </>
      }
    />
  );
}

export const END_REASON: Record<(typeof LIVE_END_REASONS)[number], string> = {
  host: 'You ended it',
  host_lost: 'Your connection was lost for too long',
  time_limit: 'It reached the time limit',
  moderator: 'The SampConnect team ended it',
};

'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  AudioLines,
  Camera,
  CameraOff,
  CirclePause,
  Play,
  CircleDot,
  Flag,
  Gauge,
  Hand,
  Info,
  Keyboard,
  LayoutGrid,
  ListChecks,
  Maximize,
  MessageSquare,
  Mic,
  Minimize2,
  MicOff,
  MonitorUp,
  PhoneOff,
  PictureInPicture2,
  Settings2,
  Share2,
  Swords,
  RefreshCcw,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react';
import { ConnectionQuality, DisconnectReason, Room, RoomEvent } from 'livekit-client';
import {
  LIVE_END_REASONS,
  LIVE_SAVING,
  LIVE_SLOW_MODES,
  LivePictureGuard,
  isLiveSaving,
  liveAudienceLabel,
  liveCategoryLabel,
  liveCount,
  liveDuration,
  type LiveComment,
  type LiveJoin,
  type LiveSaving,
  type LiveStageQueue,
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
import { ApiFailure } from '@/lib/api';
import { liveHost, useLiveHost } from '@/lib/live-host';
import {
  liveError,
  useLiveApi,
  useLiveData,
  useLivePicture,
  useLiveRoom,
  useSince,
  type LiveRoom,
} from '@/lib/live';
import {
  beforeRetry,
  followTracks,
  muteLiveSound,
  takePicture,
  type LiveTracks,
} from '@/lib/live-tracks';
import { useNetwork } from '@/lib/network';
import { ReportDialog } from '../network/people';
import { BattleDialog, OnScreenCards, PollDialog, QuestionsPanel } from './live-activities';
import { LiveComments, LiveComposer, type CommentActions } from './live-chat';
import { LiveGrid, useLeft } from './live-grid';
import { ShareLiveDialog } from './live-share';
import { Card, GuestOffer, PeopleDialog } from './live-together';
import { FloatingReactions, LiveBadge, StageButton, ViewerCount } from './live-ui';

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
    ...(room.live?.me.rights.includes('comments')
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
        }
      : {}),
    ...(room.live?.me.rights.includes('viewers')
      ? { remove: (c: LiveComment) => about(c, 'remove', `${c.author.displayName} is out`) }
      : {}),
  };
  const [sharing, setSharing] = React.useState(false);
  const share = () => setSharing(true);
  const dialog = sharing ? (
    <ShareLiveDialog
      id={liveId}
      title={room.live?.title ?? ''}
      limited={room.live?.audience !== 'public'}
      onClose={() => setSharing(false)}
    />
  ) : report ? (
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

const PANEL_KEY = 'sc.live.panel';
const PANEL = { min: 300, max: 620, start: 380 };

/** How wide the comments are on a wide screen; dragged, or moved with the arrow keys. */
function usePanelWidth() {
  const [width, setWidth] = React.useState(() => {
    const n = Number(localStorage.getItem(PANEL_KEY));
    return n >= PANEL.min && n <= PANEL.max ? n : PANEL.start;
  });
  const set = (n: number) => {
    const w = Math.round(Math.min(PANEL.max, Math.max(PANEL.min, n)));
    setWidth(w);
    localStorage.setItem(PANEL_KEY, String(w));
  };
  const rtl = () => (document.dir === 'rtl' ? -1 : 1);
  const handle = (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of the comments"
      aria-valuenow={width}
      aria-valuemin={PANEL.min}
      aria-valuemax={PANEL.max}
      tabIndex={0}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowLeft' ? 20 : e.key === 'ArrowRight' ? -20 : 0;
        if (d) set(width + d * rtl());
      }}
      onPointerDown={(e) => {
        const from = e.clientX;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        el.onpointermove = (m) => set(width + (from - m.clientX) * rtl());
        el.onpointerup = () => (el.onpointermove = el.onpointerup = null);
      }}
      className="absolute inset-y-0 start-0 z-10 hidden w-2 cursor-col-resize touch-none hover:bg-white/20 focus-visible:bg-white/40 focus-visible:outline-none lg:block"
      data-testid="live-panel-handle"
    />
  );
  return { width, handle };
}

/** Video in the middle, comments over it on small screens and beside it on wide ones. */
function Stage({
  label,
  top,
  picture,
  floating,
  notice,
  cards,
  side,
  bottom,
}: {
  label: string;
  top: React.ReactNode;
  picture: React.ReactNode;
  floating: React.ReactNode;
  notice: React.ReactNode;
  cards?: React.ReactNode;
  side: React.ReactNode;
  bottom: React.ReactNode;
}) {
  const panel = usePanelWidth();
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
        <div className="pointer-events-none absolute start-3 top-28 z-[8] flex max-h-[42dvh] w-[min(340px,calc(100%-1.5rem))] flex-col gap-2 overflow-y-auto sm:start-4 sm:top-20 lg:max-h-[calc(100%-6rem)]">
          {cards}
        </div>
      </div>
      <aside
        aria-label="Comments and controls"
        style={{ '--panel': `${panel.width}px` } as React.CSSProperties}
        className="pointer-events-none relative mt-auto flex h-[46dvh] flex-col justify-end gap-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 lg:mt-0 lg:h-full lg:w-[var(--panel)] lg:border-s lg:border-white/10 lg:bg-none lg:bg-[#0b1020] [&>*]:pointer-events-auto"
      >
        {panel.handle}
        {side}
        {bottom}
      </aside>
    </section>,
    document.body,
  );
}

/** Comments or questions, with what is written at the bottom. */
function Talk({ room, me, actions }: { room: LiveRoom; me: string; actions: CommentActions }) {
  const live = room.live!;
  const [tab, setTab] = React.useState<'comments' | 'questions'>('comments');
  const [replyTo, setReplyTo] = React.useState<LiveComment | null>(null);
  const questions = live.allow.questions || live.me.rights.includes('questions');
  return (
    <>
      {questions ? (
        <div className="flex gap-1.5" role="tablist" aria-label="Comments or questions">
          {(
            [
              ['comments', 'Comments'],
              ['questions', 'Questions'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-white',
                tab === id ? 'bg-white text-[#0b1220]' : 'bg-white/15 hover:bg-white/25',
              )}
              data-testid={`live-tab-${id}`}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {questions && tab === 'questions' ? (
        <QuestionsPanel live={live} className="flex-1" />
      ) : (
        <>
          <LiveComments
            room={room}
            me={me}
            actions={actions}
            onReply={setReplyTo}
            className="sc-live-fade min-h-0 flex-1 lg:[mask-image:none]"
          />
          <LiveComposer room={room} replyTo={replyTo} onReplyDone={() => setReplyTo(null)} />
        </>
      )}
    </>
  );
}

/** Buttons for whoever runs the broadcast or helps with guests. */
function StageTools({ live, setLive }: { live: LiveView; setLive: (v: LiveView) => void }) {
  const api = useLiveApi();
  const { toast } = useToast();
  const [open, setOpen] = React.useState<'people' | 'poll' | 'battle' | null>(null);
  const guests = live.me.rights.includes('guests') && live.maxGuests > 0;
  const boss = live.isHost || live.me.cohost;
  const { data } = useLiveData<LiveStageQueue>(guests ? `/${live.liveId}/stage` : null, 0, {
    liveId: live.liveId,
    of: 'guests',
  });
  const asked = data?.asked.length ?? 0;
  const close = () => setOpen(null);
  const layout = () =>
    void api
      .req<LiveView>('PUT', `/${live.liveId}/layout`, {
        layout: live.layout === 'auto' ? 'focus' : 'auto',
      })
      .then(setLive)
      .catch((e) => toast({ title: liveError(e), tone: 'danger' }));
  return (
    <>
      {guests ? (
        <span className="relative shrink-0">
          <StageButton
            label={asked ? `Guests, ${asked} asking to join` : 'Guests'}
            onClick={() => setOpen('people')}
            data-testid="live-people"
          >
            <UserPlus />
          </StageButton>
          {asked ? (
            <span
              className="pointer-events-none absolute -end-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-[#F9A825] text-[11px] font-bold text-[#1b1200]"
              aria-hidden
            >
              {asked}
            </span>
          ) : null}
        </span>
      ) : null}
      {boss && live.stage.length ? (
        <StageButton
          label={live.layout === 'auto' ? 'Show one person large' : 'Show everyone the same size'}
          onClick={layout}
        >
          <LayoutGrid />
        </StageButton>
      ) : null}
      {boss ? (
        <>
          <StageButton label="Poll or quiz" onClick={() => setOpen('poll')} data-testid="live-poll">
            <ListChecks />
          </StageButton>
          {live.maxGuests ? (
            <StageButton
              label="Battle"
              disabled={!!live.battle?.open}
              onClick={() => setOpen('battle')}
              data-testid="live-battle"
            >
              <Swords />
            </StageButton>
          ) : null}
        </>
      ) : null}
      {open === 'people' ? <PeopleDialog live={live} onClose={close} /> : null}
      {open === 'poll' ? <PollDialog {...{ live, setLive }} onClose={close} /> : null}
      {open === 'battle' ? <BattleDialog {...{ live, setLive }} onClose={close} /> : null}
    </>
  );
}

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest('input,textarea,select,[contenteditable]');
/** Single keys while nobody writes and no window is open. */
function useKeys(keys: Record<string, () => void>) {
  const now = React.useRef(keys);
  now.current = keys;
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role=dialog]') || typing(e.target)) return;
      const run = now.current[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
}
const writeComment = () =>
  document.querySelector<HTMLInputElement>('[data-testid=live-comment-input]')?.focus();
/** The large picture in a small window over other apps, where the browser can. */
async function smallWindow() {
  if (document.pictureInPictureElement) return document.exitPictureInPicture();
  const v =
    document.querySelector<HTMLVideoElement>('[data-testid=live-stage] [data-live-main]') ??
    document.querySelector<HTMLVideoElement>('[data-testid=live-stage] video');
  await v?.requestPictureInPicture();
}
const canSmall = () => typeof document !== 'undefined' && !!document.pictureInPictureEnabled;

function KeysDialog({ keys, onClose }: { keys: [string, string][]; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Keyboard shortcuts">
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-label text-text">
          {keys.map(([k, what]) => (
            <React.Fragment key={k}>
              <dt>
                <kbd className="rounded border border-border bg-surface-raised px-2 py-0.5">
                  {k}
                </kbd>
              </dt>
              <dd className="font-normal">{what}</dd>
            </React.Fragment>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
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
          {live.recording && live.recording.state !== 'asking' ? (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-black/55 px-2 py-1 text-[12px] font-semibold leading-none"
              data-testid="live-recording"
            >
              <CircleDot className="size-3.5 text-[#FF5A5A]" aria-hidden />
              {live.recording.state === 'on' ? 'Recording' : 'Recorder starting'}
            </span>
          ) : null}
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

/** Said over the video without covering it. */
function Pill({
  icon: Icon,
  children,
  action,
}: {
  icon?: LucideIcon;
  children: React.ReactNode;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div
      role="status"
      data-testid="live-pill"
      className="absolute inset-x-3 top-24 z-[5] mx-auto flex w-fit max-w-md items-center gap-2 rounded-2xl bg-[#F9A825] px-4 py-2 text-[13px] font-semibold text-[#1b1200] shadow-lg sm:top-20"
    >
      {Icon ? <Icon className="size-4 shrink-0" aria-hidden /> : null}
      <span className="min-w-0">{children}</span>
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          className="shrink-0 rounded-full bg-[#1b1200] px-3 py-1.5 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1b1200]"
        >
          {action.label}
        </button>
      ) : null}
    </div>
  );
}

function SavingDialog({
  value,
  onChange,
  onClose,
}: {
  value: LiveSaving;
  onChange: (v: LiveSaving) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Picture and data"
        description="Kept on this device for every broadcast."
        className="w-[min(420px,calc(100vw-2rem))]"
      >
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Picture and data">
          {LIVE_SAVING.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={value === s.id}
              onClick={() => {
                onChange(s.id);
                onClose();
              }}
              className={cn(
                'rounded-xl border px-4 py-3 text-start focus-visible:outline-2 focus-visible:outline-accent',
                value === s.id
                  ? 'border-accent bg-surface-raised'
                  : 'border-border hover:bg-surface-raised',
              )}
              data-testid={`live-saving-${s.id}`}
            >
              <span className="block text-label text-text">{s.label}</span>
              <span className="block text-meta text-text-muted">{s.hint}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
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
  const me = useAuth().session!.user.userId;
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
              {live.me.rights.includes('viewers') && v.person.userId !== me ? (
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
                      {live.isHost ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-danger"
                          disabled={busy === v.person.userId}
                          onClick={() => void act(v, 'block')}
                        >
                          Block
                        </Button>
                      ) : null}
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

const SAVING_KEY = 'sc.live.saving';
const readSaving = (): LiveSaving => {
  const v = localStorage.getItem(SAVING_KEY);
  return isLiveSaving(v) ? v : 'auto';
};

/** Connects to the video while the broadcast is on, and again when the connection is lost. */
function useWatching(liveId: string, on: boolean) {
  const api = useLiveApi();
  const [state, setState] = React.useState<'connecting' | 'on' | 'lost'>('connecting');
  const [tracks, setTracks] = React.useState<LiveTracks>({});
  const [blocked, setBlocked] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [asked, setAsked] = React.useState(0);
  const current = React.useRef<Room | null>(null);
  const [saving, setSaving] = React.useState(readSaving);
  const weak = React.useRef(false);
  const guard = React.useRef(new LivePictureGuard());
  /** "Automatic" has put the picture away for now. */
  const [guarded, setGuarded] = React.useState(false);
  const how = saving === 'auto' && guarded ? 'sound' : saving;
  const howNow = React.useRef(how);
  howNow.current = how;
  React.useEffect(() => {
    if (current.current) takePicture(current.current, how);
  }, [how]);
  React.useEffect(() => {
    if (saving !== 'auto' || state !== 'on') return;
    const t = setInterval(() => setGuarded(guard.current.step(weak.current, Date.now())), 1_000);
    return () => clearInterval(t);
  }, [saving, state]);

  React.useEffect(() => {
    if (!on) return;
    let stop = false;
    let wait = 1_000;
    const again = () => {
      setState('lost');
      void beforeRetry(wait).then(() => (stop ? undefined : join()));
      wait = Math.min(wait * 2, 15_000);
    };
    const join = async (): Promise<void> => {
      const room = new Room({ adaptiveStream: { pixelDensity: 'screen' }, dynacast: true });
      followTracks(room, (t) => current.current === room && setTracks(t));
      const picture = () => current.current === room && takePicture(room, howNow.current);
      room
        .on(RoomEvent.TrackPublished, picture)
        .on(RoomEvent.TrackSubscribed, picture)
        .on(RoomEvent.ConnectionQualityChanged, (q, p) => {
          if (p === room.localParticipant)
            weak.current = q === ConnectionQuality.Poor || q === ConnectionQuality.Lost;
        })
        .on(RoomEvent.AudioPlaybackStatusChanged, () => setBlocked(!room.canPlaybackAudio))
        .on(RoomEvent.Reconnecting, () => setState('lost'))
        .on(RoomEvent.Reconnected, () => setState('on'))
        .on(RoomEvent.Disconnected, (why) => {
          if (stop || current.current !== room) return;
          // Put out by the host, or over: the comments' connection says which.
          if (why === DisconnectReason.PARTICIPANT_REMOVED || why === DisconnectReason.ROOM_DELETED)
            return;
          again();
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
        weak.current = false;
        setBlocked(!room.canPlaybackAudio);
      } catch (e) {
        if (stop) return;
        // Full, not allowed, over: said once, tried again only when asked.
        if (e instanceof ApiFailure && !e.transient) return setError(liveError(e));
        // Reaching the server but not the video leaves the room half open.
        current.current = null;
        void room.disconnect();
        again();
      }
    };
    setState('connecting');
    setError(null);
    void join();
    return () => {
      stop = true;
      const room = current.current;
      current.current = null;
      void room?.disconnect();
      setTracks({});
    };
  }, [api, liveId, on, asked]);

  return {
    tracks,
    state,
    blocked,
    error,
    retry: () => setAsked((n) => n + 1),
    sound: () => void current.current?.startAudio(),
    saving,
    /** Also "show the picture again": Automatic starts over. */
    setSaving: (v: LiveSaving) => {
      localStorage.setItem(SAVING_KEY, v);
      guard.current = new LivePictureGuard();
      setGuarded(false);
      setSaving(v);
    },
    guarded: saving === 'auto' && guarded,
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
  const host = useLiveHost();
  /** On screen yourself, from this device. */
  const guest = host.phase === 'guest' && host.liveId === liveId;
  const on = live?.state === 'live' && !own && !room.removed && !room.error;
  const register = live?.me.registerFor ?? null;
  const tv = useWatching(liveId, on && !guest && !register);
  const [open, setOpen] = React.useState<'details' | 'viewers' | 'keys' | 'saving' | null>(null);
  const [silent, setSilent] = React.useState(false);
  React.useEffect(() => {
    muteLiveSound(silent);
    return () => muteLiveSound(false);
  }, [silent]);
  // Nobody stays on screen without seeing it: closing this, or another section, takes you off.
  React.useEffect(
    () => () => {
      const h = liveHost.get();
      if (h.phase === 'guest' && h.liveId === liveId) void liveHost.leaveAsGuest();
    },
    [liveId],
  );
  const place = guest ? live?.stage.find((s) => s.person.userId === me) : undefined;
  React.useEffect(() => {
    if (place) void liveHost.allowed({ mic: place.mic, cam: place.cam, screen: place.screen });
    // Only these three; the place itself is a new object with every update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.mic, place?.cam, place?.screen]);
  const over = live?.state === 'ended';
  React.useEffect(() => {
    if (over && guest) void liveHost.close();
  }, [over, guest]);
  const cover = useLivePicture({ liveId, hasCover: !!live?.hasCover });
  const frame = React.useRef<HTMLDivElement>(null);
  const rel = live?.relationship;

  const full = () =>
    void (document.fullscreenElement
      ? document.exitFullscreen()
      : frame.current?.requestFullscreen?.());
  useKeys({
    Escape: onClose,
    m: () => setSilent((v) => !v),
    c: writeComment,
    f: full,
    p: () => void smallWindow().catch(() => undefined),
    l: () => room.react('heart'),
    '?': () => setOpen('keys'),
  });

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
                    : room.away
                      ? 'No connection right now'
                      : 'Opening the broadcast'}
            </p>
            {room.away && !live && !room.error ? (
              <p className="text-[14px] text-white/75">
                The broadcast opens by itself when you are connected again.
              </p>
            ) : null}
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
            {live || room.error || room.away ? (
              <Button onClick={onClose}>Back to VibeLive</Button>
            ) : null}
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
          {cover && tv.state !== 'on' && !guest ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover} alt="" className="size-full object-cover opacity-70" />
          ) : (
            <LiveGrid
              live={live}
              tracks={guest ? host.tracks : tv.tracks}
              me={
                guest
                  ? {
                      userId: me,
                      media: {
                        camera: host.camOn && place?.cam ? (host.video ?? undefined) : undefined,
                        screen: host.screen ?? undefined,
                        mic: host.micOn && !!place?.mic,
                      },
                    }
                  : undefined
              }
            />
          )}
        </div>
      }
      floating={<FloatingReactions listen={room.onReactions} />}
      notice={
        register ? (
          <Center>
            <p className="text-[15px]">This broadcast is for people who registered.</p>
            <Button
              onClick={() =>
                void stage.run(async () => {
                  await stage.api.req('POST', `/events/${register}/me`, { going: true });
                  room.setLive(await stage.api.req<LiveView>('GET', `/${liveId}`));
                })
              }
              data-testid="live-register"
            >
              Register and watch
            </Button>
          </Center>
        ) : tv.error && !guest ? (
          <Center>
            <p className="text-[15px]">{tv.error}</p>
            <Button onClick={tv.retry}>Try again</Button>
          </Center>
        ) : waiting ? (
          <Center>
            {live.hostAwayUntil ? <WifiOff aria-hidden /> : <CirclePause aria-hidden />}
            <p className="text-[15px]">{waiting}</p>
          </Center>
        ) : guest && host.link !== 'ok' ? (
          <Center>
            <WifiOff aria-hidden />
            <p className="text-[15px]">
              {host.link === 'elsewhere'
                ? 'You are on screen from another device now.'
                : 'Your connection dropped. Reconnecting'}
            </p>
          </Center>
        ) : tv.state !== 'on' && !guest ? (
          <Center>
            <p className="text-[15px]">
              {tv.state === 'lost' ? 'Your connection dropped. Reconnecting' : 'Connecting'}
            </p>
          </Center>
        ) : (guest ? host.soundBlocked : tv.blocked) ? (
          <Center>
            <Button onClick={guest ? () => liveHost.startSound() : tv.sound}>
              <Volume2 /> Turn sound on
            </Button>
          </Center>
        ) : guest ? (
          host.weak ? (
            <WeakHost camOn={host.camOn && !!place?.cam} />
          ) : null
        ) : tv.guarded || tv.saving === 'sound' ? (
          <Pill
            icon={AudioLines}
            action={{ label: 'Show the picture', onClick: () => tv.setSaving('auto') }}
          >
            {tv.guarded
              ? 'Your connection is weak, so you only hear the sound. The picture comes back by itself.'
              : 'Sound only'}
          </Pill>
        ) : null
      }
      cards={
        <>
          <GuestOffer live={live} setLive={room.setLive} />
          <OnScreenCards live={live} setLive={room.setLive} me={me} />
        </>
      }
      side={<Talk room={room} me={me} actions={stage.actions} />}
      bottom={
        <>
          <div
            className="flex items-center gap-2 overflow-x-auto lg:flex-wrap"
            role="toolbar"
            aria-label="Broadcast controls"
          >
            {guest ? (
              <>
                <StageButton
                  label={
                    !place?.mic
                      ? 'The host muted you'
                      : host.micOn
                        ? 'Turn microphone off'
                        : 'Turn microphone on'
                  }
                  on={host.micOn && !!place?.mic}
                  disabled={!place?.mic}
                  onClick={() => void liveHost.setMic(!host.micOn)}
                >
                  {host.micOn && place?.mic ? <Mic /> : <MicOff />}
                </StageButton>
                <StageButton
                  label={
                    !place?.cam
                      ? 'The host turned your camera off'
                      : host.camOn
                        ? 'Turn camera off'
                        : 'Turn camera on'
                  }
                  on={host.camOn && !!place?.cam}
                  disabled={!place?.cam}
                  onClick={() => void liveHost.setCam(!host.camOn)}
                >
                  {host.camOn && place?.cam ? <Camera /> : <CameraOff />}
                </StageButton>
                {place?.screen ? <ScreenButton run={stage.run} /> : null}
                <StageButton
                  label="Leave the screen and keep watching"
                  danger
                  onClick={() => void liveHost.leaveAsGuest()}
                  data-testid="live-leave-screen"
                >
                  <PhoneOff />
                </StageButton>
              </>
            ) : live.maxGuests && (live.allow.guestRequests || live.me.guest === 'asked') ? (
              <StageButton
                label={live.me.guest === 'asked' ? 'Stop asking to join' : 'Ask to join on screen'}
                on={live.me.guest !== 'asked'}
                disabled={live.me.guest === 'invited' || live.me.guest === 'on'}
                onClick={() => {
                  const asked = live.me.guest === 'asked';
                  void stage.run(
                    async () =>
                      room.setLive(
                        await stage.api.req<LiveView>(
                          asked ? 'DELETE' : 'PUT',
                          `/${liveId}/stage/request`,
                        ),
                      ),
                    asked ? undefined : 'The host sees that you want to join',
                  );
                }}
                data-testid="live-ask"
              >
                <Hand />
              </StageButton>
            ) : null}
            <StageTools live={live} setLive={room.setLive} />
            <StageButton
              label={silent ? 'Sound on' : 'Sound off'}
              on={!silent}
              onClick={() => setSilent((v) => !v)}
            >
              {silent ? <VolumeX /> : <Volume2 />}
            </StageButton>
            {guest ? null : (
              <StageButton
                label="Picture and data"
                on={tv.saving === 'auto'}
                onClick={() => setOpen('saving')}
                data-testid="live-saving"
              >
                <Gauge />
              </StageButton>
            )}
            <StageButton label="Share" onClick={stage.share}>
              <Share2 />
            </StageButton>
            <StageButton label="About this broadcast" onClick={() => setOpen('details')}>
              <Info />
            </StageButton>
            {live.allow.audienceList || live.me.rights.includes('viewers') ? (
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
            <StageButton label="Full screen" className="hidden sm:grid" onClick={full}>
              <Maximize />
            </StageButton>
            {canSmall() ? (
              <StageButton
                label="Small window over other apps"
                className="hidden sm:grid"
                onClick={() => void stage.run(smallWindow)}
              >
                <PictureInPicture2 />
              </StageButton>
            ) : null}
            <StageButton
              label="Keyboard shortcuts"
              className="hidden lg:grid"
              onClick={() => setOpen('keys')}
            >
              <Keyboard />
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
          {open === 'keys' ? (
            <KeysDialog
              onClose={() => setOpen(null)}
              keys={[
                ['M', 'Sound off or on'],
                ['C', 'Write a comment'],
                ['L', 'Send a heart'],
                ['F', 'Full screen'],
                ['P', 'Small window'],
                ['Esc', 'Leave'],
              ]}
            />
          ) : null}
          {open === 'saving' ? (
            <SavingDialog value={tv.saving} onChange={tv.setSaving} onClose={() => setOpen(null)} />
          ) : null}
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
    ['questions', 'Questions', 'Viewers can ask and vote for questions'],
    ['guestRequests', 'Requests to join', 'Viewers can ask to come on screen'],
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

/** Starts and stops sharing; the browser asks which screen, window or tab. */
function ScreenButton({ run }: { run: (what: () => Promise<unknown>) => Promise<void> }) {
  const { screen, link } = useLiveHost();
  // Phones' browsers can't share a screen.
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) return null;
  const share = () =>
    run(() =>
      liveHost.shareScreen().catch((e: Error) => {
        // Closed the browser's own window: nothing to say.
        if (e.name !== 'NotAllowedError') throw e;
      }),
    );
  return (
    <>
      <StageButton
        label={screen ? 'Stop sharing your screen' : 'Share your screen'}
        on={!screen}
        disabled={link !== 'ok'}
        onClick={() => void (screen ? liveHost.stopScreen() : share())}
        data-testid="live-screen"
      >
        <MonitorUp />
      </StageButton>
      {screen ? (
        <StageButton label="Share something else" onClick={() => void share()}>
          <RefreshCcw />
        </StageButton>
      ) : null}
    </>
  );
}

/** Told before viewers complain, with the one thing that helps. */
function WeakHost({ camOn }: { camOn: boolean }) {
  return (
    <Pill
      icon={Gauge}
      action={
        camOn ? { label: 'Send sound only', onClick: () => void liveHost.setCam(false) } : undefined
      }
    >
      {camOn
        ? 'Your connection is weak. Viewers get a smaller picture.'
        : 'Your connection is weak. Only your sound is sent.'}
    </Pill>
  );
}

/** What a host needs to know while the connection is gone: how long the viewers wait. */
function Dropped({ lostAt, graceSeconds }: { lostAt: number | null; graceSeconds: number }) {
  const left = useLeft(lostAt ? new Date(lostAt + graceSeconds * 1000).toISOString() : null);
  return (
    <>
      <p className="text-[15px] font-semibold">Your connection dropped. Reconnecting</p>
      <p className="text-[14px] text-white/80">
        {left
          ? `Your viewers are waiting. The broadcast stays open for ${left} more seconds.`
          : 'If the broadcast has ended by now, you see its numbers when you are back.'}
      </p>
    </>
  );
}

export function HostStage({ liveId }: { liveId: string }) {
  const { session } = useAuth();
  const me = session!.user;
  const host = useLiveHost();
  const room = useLiveRoom(liveId);
  const { live } = room;
  const stage = useStageActions(room, liveId);
  const { toast } = useToast();
  const [open, setOpen] = React.useState<'viewers' | 'settings' | 'end' | 'keys' | null>(null);
  const [busy, setBusy] = React.useState(false);
  const left = live?.endsAt ? (Date.parse(live.endsAt) - Date.now()) / 60_000 : Infinity;

  React.useEffect(() => {
    if (live?.state === 'ended') void liveHost.over();
  }, [live?.state]);

  useKeys({
    m: () => void liveHost.setMic(!host.micOn),
    v: () => void liveHost.setCam(!host.camOn),
    c: writeComment,
    '?': () => setOpen('keys'),
  });

  if (!live) return null;
  const rec = live.recording;
  const record = (on: boolean) =>
    stage.run(async () =>
      room.setLive(await stage.api.req<LiveView>(on ? 'POST' : 'DELETE', `/${liveId}/recording`)),
    );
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
          <LiveGrid
            live={live}
            tracks={host.tracks}
            me={{
              userId: me.userId,
              media: {
                camera: host.camOn ? (host.video ?? undefined) : undefined,
                screen: host.screen ?? undefined,
                mic: host.micOn,
              },
            }}
          />
        </div>
      }
      floating={<FloatingReactions listen={room.onReactions} />}
      notice={
        host.link !== 'ok' ? (
          <Center>
            <WifiOff aria-hidden />
            {host.link === 'elsewhere' ? (
              <p className="text-[15px]">Your broadcast moved to another device.</p>
            ) : (
              <Dropped lostAt={host.lostAt} graceSeconds={live.graceSeconds} />
            )}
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
        ) : host.soundBlocked && live.stage.length ? (
          <Center>
            <Button onClick={() => liveHost.startSound()}>
              <Volume2 /> Hear your guests
            </Button>
          </Center>
        ) : left < 5 ? (
          <p
            role="status"
            className="absolute inset-x-0 top-24 z-[5] mx-auto w-fit rounded-full bg-[#F9A825] px-4 py-1.5 text-[13px] font-semibold text-[#1b1200]"
          >
            This broadcast ends in {Math.max(1, Math.ceil(left))} min
          </p>
        ) : host.weak ? (
          <WeakHost camOn={host.camOn} />
        ) : null
      }
      cards={
        <>
          {rec?.state === 'asking' ? (
            <Card>
              <p className="text-[14px]" role="status">
                {rec.refused.length
                  ? `${rec.refused.join(', ')} said no to being recorded. Take them off the screen to record, or cancel.`
                  : `Waiting for ${rec.waitingFor.join(', ')} to agree to the recording.`}
              </p>
              <Button size="sm" variant="secondary" onClick={() => void record(false)}>
                Don’t record
              </Button>
            </Card>
          ) : null}
          <OnScreenCards live={live} setLive={room.setLive} me={me.userId} />
        </>
      }
      side={<Talk room={room} me={me.userId} actions={stage.actions} />}
      bottom={
        <>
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
            {live.can.screen ? <ScreenButton run={stage.run} /> : null}
            <StageTools live={live} setLive={room.setLive} />
            {live.can.record || rec ? (
              <StageButton
                label={rec ? 'Stop recording' : 'Record'}
                on={!rec}
                disabled={rec?.state === 'stopping'}
                onClick={() => void record(!rec)}
                data-testid="live-record"
              >
                <CircleDot />
              </StageButton>
            ) : null}
            <StageButton label="Audience" onClick={() => setOpen('viewers')}>
              <Users />
            </StageButton>
            <StageButton label="Share" onClick={stage.share}>
              <Share2 />
            </StageButton>
            <StageButton label="Settings" onClick={() => setOpen('settings')}>
              <Settings2 />
            </StageButton>
          </div>
          {host.camError || host.micError ? (
            <p className="text-[12px] text-[#FFC2CF]">{host.camError ?? host.micError}</p>
          ) : null}
          {open === 'keys' ? (
            <KeysDialog
              onClose={() => setOpen(null)}
              keys={[
                ['M', 'Microphone off or on'],
                ['V', 'Camera off or on'],
                ['C', 'Write a comment'],
              ]}
            />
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
                      void stage
                        .run(async () => {
                          if (!(await liveHost.end()))
                            toast({
                              title: 'Your camera and microphone are off',
                              description:
                                'There is no connection, so the broadcast ends by itself in a moment.',
                            });
                        })
                        .finally(() => setBusy(false));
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

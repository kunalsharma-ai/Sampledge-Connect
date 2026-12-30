'use client';
import { AnimatedLogo } from '../brand';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Clock,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Eye,
  Globe,
  UserPlus,
  Flag,
  Heart,
  ImagePlus,
  Lock,
  MessageCircle,
  Mic,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Share2,
  Smile,
  Square,
  Trash2,
  Type,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MAX_STATUS_MEDIA_MS,
  PANEL_STATUS_MAX_BYTES,
  PANEL_STATUS_MAX_MS,
  STATUS_BACKGROUNDS,
  STATUS_FONTS,
  STATUS_PHOTO_SECONDS,
  STATUS_QUICK_REACTIONS,
  uuidv7,
  type MyNetworkProfile,
  type NetworkProfile,
  type NetworkStatus,
  type StatusAudience,
  type StatusKind,
  type StatusList,
  type StatusViewerEntry,
  type UploadTicket,
  STUDIO_FONTS,
  STUDIO_TEMPLATES,
  studioSize,
  type StudioDesign,
} from '@sampledge/contracts';
import { STATUS_FONT_FACES, STATUS_RINGS, statusBackgroundCss } from '@sampledge/design-tokens';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Field,
  Input,
  Textarea,
  cn,
  useToast,
} from '@sampledge/ui';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { trackStatusComplete } from '@/lib/insights';
import { API_URL, toApiUrl } from '@/lib/config';
import { prepareStatusImage } from '@/lib/status-media';
import { useNet, useNetwork, useStatusFeed } from '@/lib/network';
import { relativeShort } from '../workspace/helpers';
import { isConnect } from '@/lib/connect-mode';
import { useProfileViewer } from '../profile/profile-viewer';
import { Switch } from './profile';
import { errorText } from './ui';
import { BlueTick } from '../profile/blue-tick';
import { PublicStatuses, usePublicStatuses } from './public-statuses';
import { ReportDialog } from './report-dialog';
import { RingChip, StatusRing, ringGradient, ringLabel } from './status-ring';
import { StudioEditor } from '../studio/studio-editor';
import {
  DEFAULT_DURATION,
  ManageDurationDialog,
  StatusDurationPicker,
  StatusTimer,
  durationBody,
  durationChoiceValid,
  durationSummary,
  type DurationChoice,
} from './status-duration';
import { StudioPlayer } from '../studio/studio-player';
import {
  CommentsPanel,
  EmojiGrid,
  PeoplePicker,
  ShareStatusDialog,
  StatusGroupsDialog,
  ViewersPanel,
} from './status-extras';

/** Text-status backgrounds as CSS (kept for the public page). */
export const BACKGROUNDS: Record<(typeof STATUS_BACKGROUNDS)[number], string> = Object.fromEntries(
  STATUS_BACKGROUNDS.map((b) => [b, statusBackgroundCss(b)]),
) as Record<(typeof STATUS_BACKGROUNDS)[number], string>;

export const AUDIENCE_LABEL: Record<StatusAudience, string> = {
  public: 'Public',
  connections: 'My connections',
  followers: 'Connections and followers',
  selected: 'Only people I choose',
  lists: 'My groups (e.g. Close friends)',
  except: 'My connections except…',
};
const AUDIENCE_HINT: Record<StatusAudience, string> = {
  public: 'Everyone on SampConnect, and your public page',
  connections: 'People you’re connected with',
  followers: 'Connections and people who follow you',
  selected: 'Private: only the people you pick',
  lists: 'Private: only members of your groups',
  except: 'Your connections, minus the people you pick',
};

const fontCss = (f: NetworkStatus['font']) => STATUS_FONT_FACES[f] ?? STATUS_FONT_FACES.sans;
const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
/** How long a photo or text status stays up: longer text gets a little longer. */
const timedMs = (s: NetworkStatus) =>
  s.design
    ? s.design.duration
    : s.kind === 'text'
      ? Math.min(12_000, Math.max(5_000, s.text.length * 60))
      : STATUS_PHOTO_SECONDS * 1000;

/**
 * Text status size: short words big, long ones smaller so they fit without scrolling. Scales
 * down on narrow phones (vw) so nothing runs under the header or the reply bar.
 */
export function statusTextSize(text: string): string {
  const n = text.length;
  if (n <= 40) return 'clamp(24px, 8vw, 34px)';
  if (n <= 100) return 'clamp(20px, 6.4vw, 28px)';
  if (n <= 220) return 'clamp(18px, 5.4vw, 23px)';
  return 'clamp(16px, 4.6vw, 19px)';
}
/** Crisp shadow for words on a picture or gradient (a CSS filter blurs text when drawn). */
const TEXT_SHADOW = '0 1px 2px rgba(0,0,0,0.45), 0 0 12px rgba(0,0,0,0.18)';
/** How long a video or photo may take to show before we say it couldn't load. */
const LOAD_TIMEOUT_MS = 30_000;

/** Said before it goes up, so nobody is surprised by who sees it. */
function audienceSentence(a: StatusAudience, privateAccount: boolean): string {
  if (a === 'public')
    return privateAccount
      ? 'Your account is private, so only your connections and followers will see this status.'
      : 'Your status will be visible to everyone on SampConnect.';
  if (a === 'connections') return 'Your status will only be visible to your accepted connections.';
  if (a === 'followers') return 'Your connections and followers will see this status.';
  if (a === 'except') return 'Your connections will see it, except the people you left out.';
  return 'Only the people you chose will see this status.';
}

function audienceWords(s: NetworkStatus) {
  // In a panel there are two: everybody, or your connections.
  if (isConnect()) return s.audience === 'public' ? 'Public' : 'Private';
  const d = s.audienceDetail;
  // Someone else's: say what it means for you, never who else is in the audience.
  if (!d)
    return s.private
      ? 'Shared with you privately'
      : s.audience === 'public'
        ? 'Public'
        : 'Connections';
  if (s.audience === 'lists' && d?.listNames.length) return d.listNames.join(', ');
  if (s.audience === 'selected' && d)
    return `${d.userCount} ${d.userCount === 1 ? 'person' : 'people'}`;
  if (s.audience === 'except' && d) return `Connections except ${d.exceptCount}`;
  return AUDIENCE_LABEL[s.audience];
}

/**
 * Open a person's statuses from anywhere (a notification, a chat avatar): the Network home
 * listens and opens its viewer. Pass your own id for "My status".
 */
export interface OpenStatusTarget {
  authorId: string;
  /** When known: open the person who posted this status (falls back to authorId). */
  statusId?: string | null;
  /** Open My status (durations, reminders) instead of the viewer. */
  manage?: boolean;
}
export function openStatus(target: OpenStatusTarget) {
  pendingOpen = target;
  window.dispatchEvent(new CustomEvent('sc:open-status', { detail: target }));
}
let pendingOpen: OpenStatusTarget | null = null;
export function onOpenStatus(fn: (target: OpenStatusTarget) => void): () => void {
  if (pendingOpen) {
    fn(pendingOpen);
    pendingOpen = null;
  }
  const h = (e: Event) => {
    pendingOpen = null;
    fn((e as CustomEvent<OpenStatusTarget>).detail);
  };
  window.addEventListener('sc:open-status', h);
  return () => window.removeEventListener('sc:open-status', h);
}

// ─── Rail ────────────────────────────────────────────────────────────────────

/** The row of status rings: yours first, then people with new statuses, then seen ones. */
export function StatusRail({
  onOpen,
  onCompose,
}: {
  onOpen: (author: string) => void;
  onCompose: () => void;
}) {
  const { data } = useStatusFeed(['statuses', 'connections', 'follows']);
  const { data: me } = useNet<NetworkProfile>('/v1/network/me', ['profile']);
  const { session } = useAuth();
  const mine = data?.mine ?? [];
  const soonest = mine.reduce<NetworkStatus | null>(
    (a, x) => (!a || x.expiresAt < a.expiresAt ? x : a),
    null,
  );
  const myPhoto = me?.avatarUrl ?? session!.user.avatarUrl;
  return (
    <>
      <div className="flex gap-3 overflow-x-auto px-0.5 pb-1 pt-1 scroll-fade-x">
        <div className="flex w-[76px] shrink-0 flex-col items-center gap-1.5">
          <span className="relative">
            <button
              onClick={mine.length ? () => onOpen(session!.user.userId) : onCompose}
              data-ring={
                mine.length ? (mine.some((s) => !s.viewedByMe) ? 'unseen' : 'seen') : 'none'
              }
              className="rounded-full transition-transform hover:scale-105 active:scale-95"
            >
              {/* The name is in words (not aria-label): the avatar initials are decoration. */}
              <span className="sr-only">
                {mine.length ? `My status, ${ringLabel(mine)}` : 'Add a status'}
              </span>
              <span aria-hidden className="contents">
                {mine.length ? (
                  <StatusRing statuses={mine}>
                    <Avatar
                      name={me?.displayName ?? session!.user.displayName}
                      who={me?.userId ?? session!.user.userId}
                      src={myPhoto ? toApiUrl(myPhoto) : null}
                      size="lg"
                    />
                  </StatusRing>
                ) : (
                  <span className="flex rounded-full border-2 border-dashed border-border-strong p-[3px]">
                    <Avatar
                      name={me?.displayName ?? session!.user.displayName}
                      who={me?.userId ?? session!.user.userId}
                      src={myPhoto ? toApiUrl(myPhoto) : null}
                      size="lg"
                    />
                  </span>
                )}
              </span>
            </button>
            <button
              onClick={onCompose}
              aria-label="New status"
              title="New status"
              className="absolute -bottom-0.5 -right-0.5 grid size-6 place-items-center rounded-full border-2 border-bg bg-accent text-accent-fg shadow transition-transform hover:scale-110"
            >
              <Plus className="size-3.5" />
            </button>
          </span>
          <span className="w-full truncate text-center text-meta text-text">My status</span>
          {soonest ? (
            // The first of your statuses to disappear: tap to extend, shorten or delete.
            <button
              type="button"
              // In a panel every status stays 24 hours: there is nothing to manage but the status itself.
              onClick={() =>
                isConnect()
                  ? onOpen(session!.user.userId)
                  : openStatus({ authorId: session!.user.userId, manage: true })
              }
              className="-mt-1 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title={isConnect() ? 'See my status' : 'Manage my statuses'}
            >
              <StatusTimer status={soonest} variant="card" />
            </button>
          ) : null}
        </div>
        <AnimatePresence initial={false}>
          {(data?.people ?? []).map((p) => (
            <motion.button
              layout
              key={p.person.userId}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              onClick={() => onOpen(p.person.userId)}
              aria-label={`${p.person.displayName}, ${ringLabel(p.statuses)}`}
              data-ring={p.unseen ? 'unseen' : 'seen'}
              data-ring-kind={p.ring}
              className="flex w-[76px] shrink-0 flex-col items-center gap-1.5"
            >
              <span className="rounded-full transition-transform hover:scale-105 active:scale-95">
                <StatusRing statuses={p.statuses}>
                  <Avatar
                    name={p.person.displayName}
                    who={p.person.userId}
                    src={p.person.avatarUrl ? toApiUrl(p.person.avatarUrl) : null}
                    size="lg"
                  />
                </StatusRing>
              </span>
              <span
                className={cn(
                  'w-full truncate text-center text-meta',
                  p.unseen ? 'font-semibold text-text' : 'text-text-subtle',
                )}
              >
                {p.person.displayName.split(' ')[0]}
              </span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
      <PublicStatuses onOpen={onOpen} />
    </>
  );
}

/** Colour key for the rings, so the colours are never the only cue. */
export function StatusRingLegend() {
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Status ring colours">
      {(['image', 'video', 'text', 'audio', 'mixed', 'private'] as const).map((t) => (
        <RingChip key={t} tone={t} />
      ))}
    </div>
  );
}

// ─── Viewer ──────────────────────────────────────────────────────────────────

type Sheet = 'comments' | 'activity' | null;

/**
 * Full-screen viewer, WhatsApp/Instagram style. Tap right/left for next/previous, hold to
 * pause, swipe sideways to jump to the next or previous person, swipe down (or Esc) to close.
 * Plays through everyone with new statuses in rail order, then closes.
 */
export function StatusViewer({
  authorId,
  onClose,
  onReplied,
}: {
  authorId: string | null;
  onClose: () => void;
  onReplied?: (userId: string) => void;
}) {
  const { data, reload } = useStatusFeed(['statuses']);
  const found = usePublicStatuses();
  const viewer = useProfileViewer();
  const { session, getAccessToken } = useAuth();
  const net = useNetwork();
  const { toast } = useToast();
  const me = session!.user.userId;

  // The people to play through, fixed when the viewer opens (the feed re-sorts as you watch).
  const [queue, setQueue] = React.useState<string[]>([]);
  const [who, setWho] = React.useState<string | null>(null);
  const [i, setI] = React.useState(0);
  const listOf = React.useCallback(
    (id: string | null): NetworkStatus[] =>
      !id
        ? []
        : id === me
          ? (data?.mine ?? [])
          : ([...(data?.people ?? []), ...found.people].find((p) => p.person.userId === id)
              ?.statuses ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, found.data, me],
  );
  const firstUnseen = (l: NetworkStatus[]) =>
    Math.max(
      0,
      l.findIndex((s) => !s.viewedByMe),
    );
  React.useEffect(() => {
    if (!authorId) {
      setWho(null);
      return;
    }
    // Like WhatsApp: open someone with new statuses and it plays through everyone with new
    // ones; open someone you've seen and it plays through the seen ones.
    // Somebody from Discover plays on through Discover.
    const known = data?.people ?? [];
    const all = known.some((p) => p.person.userId === authorId) ? known : found.people;
    const opened = all.find((p) => p.person.userId === authorId);
    const people = all
      .filter((p) => !opened || p.unseen > 0 === opened.unseen > 0)
      .map((p) => p.person.userId);
    setQueue(authorId === me ? [me] : people.includes(authorId) ? people : [authorId]);
    setWho(authorId);
    setI(firstUnseen(listOf(authorId)));
    setSheet(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorId]);

  const list = listOf(who);
  const s = list[Math.min(i, Math.max(0, list.length - 1))];
  const author = s?.author;
  const own = author?.userId === me;
  /** Found under Discover: a like is fine, a message needs a connection first. */
  const stranger = !own && !!who && !data?.people.some((p) => p.person.userId === who);

  const [held, setHeld] = React.useState(false);
  const [manualPause, setManualPause] = React.useState(false);
  const [typing, setTyping] = React.useState(false);
  const [sheet, setSheet] = React.useState<Sheet>(null);
  const [dialog, setDialog] = React.useState<'report' | 'edit' | 'share' | 'duration' | null>(null);
  const [muted, setMuted] = React.useState(false);
  const [reply, setReply] = React.useState('');
  const [floating, setFloating] = React.useState<{ id: number; emoji: string }[]>([]);
  const [viewers, setViewers] = React.useState<StatusViewerEntry[] | null>(null);
  const [local, setLocal] = React.useState<
    Record<string, { liked?: boolean; reaction?: string | null }>
  >({});
  const paused = held || manualPause || typing || sheet !== null || dialog !== null;

  const mediaRef = React.useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const barRef = React.useRef<HTMLDivElement>(null);
  const elapsed = React.useRef(0);
  const [retried, setRetried] = React.useState<string | null>(null);
  // Loading state per status: missing = still loading (photos, video, voice), then ready or
  // failed. Text is always ready. The photo timer only runs once the photo is on screen, and a
  // failed one plays like a photo (with Retry) so the viewer never hangs on it.
  const [load, setLoad] = React.useState<Record<string, 'ready' | 'failed'>>({});
  const [attempt, setAttempt] = React.useState<Record<string, number>>({});
  // The first link we got for each file stays in use: the feed refreshes (someone viewed or
  // liked) hand out links again, and swapping one under a playing video restarted it.
  const pinned = React.useRef(new Map<string, string>());
  const urlOf = React.useCallback((x: NetworkStatus | undefined) => {
    if (!x?.media) return null;
    const k = x.media.attachmentId;
    if (!pinned.current.has(k)) pinned.current.set(k, x.media.url);
    return toApiUrl(pinned.current.get(k)!);
  }, []);
  const loadState: 'loading' | 'ready' | 'failed' = !s
    ? 'loading'
    : s.kind === 'text' || !s.media
      ? 'ready'
      : (load[s.statusId] ?? 'loading');
  const markLoad = React.useCallback(
    (id: string, v: 'ready' | 'failed') => setLoad((l) => (l[id] === v ? l : { ...l, [id]: v })),
    [],
  );

  const close = React.useCallback(() => {
    setSheet(null);
    setDialog(null);
    onClose();
  }, [onClose]);
  const goPerson = React.useCallback(
    (dir: 1 | -1) => {
      const at = queue.indexOf(who ?? '');
      for (let k = at + dir; k >= 0 && k < queue.length; k += dir) {
        const l = listOf(queue[k]!);
        if (l.length) {
          setWho(queue[k]!);
          setI(dir === 1 ? firstUnseen(l) : l.length - 1);
          return;
        }
      }
      if (dir === 1) close();
    },
    [queue, who, listOf, close],
  );
  const next = React.useCallback(() => {
    if (i < list.length - 1) setI(i + 1);
    else goPerson(1);
  }, [i, list.length, goPerson]);
  const prev = React.useCallback(() => {
    if (i > 0) setI(i - 1);
    else goPerson(-1);
  }, [i, goPerson]);

  // New status on screen: reset the timer, mark it seen (your other devices follow).
  React.useEffect(() => {
    elapsed.current = 0;
    if (barRef.current) barRef.current.style.width = '0%';
    setViewers(null);
    if (!s || s.viewedByMe) return;
    void net
      .act({
        id: `view-${s.statusId}`,
        method: 'PUT',
        path: `/v1/network/statuses/${s.statusId}/view`,
        label: 'Status seen',
        scopes: ['statuses'],
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.statusId]);

  // Watched to the end: counted once per opening, never for your own (docs/insights.md).
  const completedId = React.useRef<string | null>(null);
  const completed = React.useCallback(
    (statusId: string) => {
      if (own || completedId.current === statusId) return;
      completedId.current = statusId;
      trackStatusComplete(statusId);
    },
    [own],
  );

  // The progress bar: a timer for photos and text, the media clock for video and voice.
  React.useEffect(() => {
    if (!s) return;
    let raf = 0;
    let last = performance.now();
    const failed = loadState === 'failed';
    const media = (s.kind === 'video' || s.kind === 'audio') && !failed;
    const waiting = s.kind === 'image' && loadState === 'loading';
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      let frac: number;
      if (media) {
        const m = mediaRef.current;
        frac = m && m.duration > 0 && Number.isFinite(m.duration) ? m.currentTime / m.duration : 0;
      } else {
        if (!paused && !waiting) elapsed.current += dt;
        frac = elapsed.current / timedMs(s);
        if (frac >= 1) {
          completed(s.statusId);
          next();
          return;
        }
      }
      // Video and voice: the end event can beat the last frame, so nearly the end is the end.
      if (media && frac >= 0.97) completed(s.statusId);
      if (barRef.current) barRef.current.style.width = `${Math.min(100, frac * 100)}%`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [s, paused, next, loadState, completed]);

  // Never hang on a file that doesn't arrive: after a while, show it as failed (with Retry).
  React.useEffect(() => {
    if (!s || loadState !== 'loading') return;
    const id = s.statusId;
    const t = setTimeout(() => markLoad(id, 'failed'), LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [s, loadState, markLoad, attempt]);

  // Fetch the next status's photo, video or voice while this one plays, so it opens at once.
  const upNext = React.useMemo(() => {
    if (i < list.length - 1) return list[i + 1];
    const at = queue.indexOf(who ?? '');
    for (let k = at + 1; k >= 1 && k < queue.length; k++) {
      const l = listOf(queue[k]!);
      if (l.length) return l[firstUnseen(l)];
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, list, queue, who, listOf]);
  const nextUrl = urlOf(upNext);
  React.useEffect(() => {
    if (!nextUrl || !upNext) return;
    if (upNext.kind === 'image') {
      const img = new Image();
      img.decoding = 'async';
      img.src = nextUrl;
      return () => void (img.src = '');
    }
    const el = document.createElement(upNext.kind === 'audio' ? 'audio' : 'video');
    el.preload = 'auto';
    el.muted = true;
    el.src = nextUrl;
    return () => {
      el.removeAttribute('src');
      el.load();
    };
  }, [nextUrl, upNext?.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pause and resume video and voice with everything else.
  React.useEffect(() => {
    const m = mediaRef.current;
    if (!m) return;
    if (paused) m.pause();
    else
      void m.play().catch((e: unknown) => {
        // A newer play/pause or a new source cut this one short: nothing to fix.
        if ((e as { name?: string })?.name === 'AbortError') return;
        // Autoplay with sound was blocked: play muted, the speaker button turns it on.
        setMuted(true);
        m.muted = true;
        void m.play().catch(() => undefined);
      });
  }, [paused, s?.statusId, attempt]);

  React.useEffect(() => {
    if (!authorId) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA';
      if (e.key === 'Escape') {
        if (sheet) setSheet(null);
        else close();
      } else if (inField || dialog) return;
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowDown') goPerson(1);
      else if (e.key === 'ArrowUp') goPerson(-1);
      else if (e.key === ' ') {
        e.preventDefault();
        setManualPause((p) => !p);
      } else if (e.key === 'm') setMuted((m) => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [authorId, next, prev, goPerson, close, sheet, dialog]);

  // Pointer: tap = next/previous, hold = pause, swipe sideways = next/previous person, down = close.
  const press = React.useRef<{ x: number; y: number; t: number; w: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-no-tap]')) return;
    const r = e.currentTarget.getBoundingClientRect();
    press.current = { x: e.clientX - r.left, y: e.clientY, t: performance.now(), w: r.width };
    setHeld(true);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    press.current = null;
    setHeld(false);
    if (!p) return;
    const r = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - r.left - p.x;
    const dy = e.clientY - p.y;
    if (dy > 90 && Math.abs(dy) > Math.abs(dx)) return close();
    if (Math.abs(dx) > 70) return goPerson(dx < 0 ? 1 : -1);
    if (performance.now() - p.t > 250) return; // a hold: just resume
    if (p.x < p.w / 3) prev();
    else next();
  };

  if (!authorId || !s || !author) return null;
  const tone = s.private ? 'private' : s.kind;
  const mine = { liked: s.likedByMe, reaction: s.myReaction, ...local[s.statusId] };

  const engage = async (method: 'PUT' | 'DELETE', what: 'like' | 'reaction', body?: unknown) => {
    try {
      await net.act({
        method,
        path: `/v1/network/statuses/${s.statusId}/${what}`,
        body,
        label: what === 'like' ? 'Like status' : 'React to status',
        scopes: ['statuses'],
      });
    } catch (e) {
      setLocal((l) => ({ ...l, [s.statusId]: {} }));
      toast({ title: 'Couldn’t do that', description: errorText(e), tone: 'danger' });
    }
  };
  const toggleLike = () => {
    const liked = !mine.liked;
    setLocal((l) => ({ ...l, [s.statusId]: { ...l[s.statusId], liked } }));
    if (liked) burst('❤️');
    void engage(liked ? 'PUT' : 'DELETE', 'like');
  };
  const react = (emoji: string) => {
    const reaction = mine.reaction === emoji ? null : emoji;
    setLocal((l) => ({ ...l, [s.statusId]: { ...l[s.statusId], reaction } }));
    if (reaction) burst(reaction);
    void engage(
      reaction ? 'PUT' : 'DELETE',
      'reaction',
      reaction ? { emoji: reaction } : undefined,
    );
  };
  function burst(emoji: string) {
    const id = Date.now() + Math.random();
    setFloating((f) => [...f, { id, emoji }]);
    setTimeout(() => setFloating((f) => f.filter((x) => x.id !== id)), 1600);
  }
  const sendReply = async () => {
    const text = reply.trim();
    if (!text) return;
    setReply('');
    try {
      const r = await net.act({
        method: 'POST',
        path: `/v1/network/statuses/${s.statusId}/reply`,
        body: { clientMessageId: uuidv7(), text },
        label: `Reply to ${author.displayName}`,
        scopes: [],
      });
      toast({
        title: r === null ? 'Reply queued' : 'Reply sent privately',
        description:
          r === null
            ? 'It will be sent when you’re back online.'
            : `It’s in your messages with ${author.displayName}.`,
        tone: 'success',
      });
      if (r && onReplied) onReplied(author.userId);
    } catch (e) {
      toast({ title: 'Couldn’t reply', description: errorText(e), tone: 'danger' });
    }
  };
  const openActivity = async () => {
    setSheet('activity');
    const token = await getAccessToken();
    setViewers(
      await apiRequest<StatusViewerEntry[]>('GET', `/v1/network/statuses/${s.statusId}/viewers`, {
        token,
      }).catch(() => []),
    );
  };
  const mediaUrl = urlOf(s);
  const mediaKey = `${s.statusId}:${attempt[s.statusId] ?? 0}`;
  const onMediaReady = () => markLoad(s.statusId, 'ready');
  const retry = (auto: boolean) => {
    // Signed links last minutes: fetch fresh ones and load the file again (issue #141).
    if (s.media) pinned.current.delete(s.media.attachmentId);
    setLoad((l) => {
      const { [s.statusId]: _gone, ...rest } = l;
      return rest;
    });
    setAttempt((a) => ({ ...a, [s.statusId]: (a[s.statusId] ?? 0) + 1 }));
    elapsed.current = 0;
    if (auto) setRetried(s.statusId);
    void reload();
  };
  const onMediaError = () => {
    if (retried !== s.statusId) retry(true);
    else markLoad(s.statusId, 'failed');
  };
  const reactionsTotal = (s.reactions ?? []).reduce((n, r) => n + r.count, 0);

  // On the page itself: inside a screen that moves in, the menus would lie on top of it.
  return createPortal(
    <AnimatePresence>
      <motion.div
        key="viewer"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[45] flex items-center justify-center bg-black/95"
        role="dialog"
        aria-modal="true"
        aria-label={`${author.displayName}'s status`}
      >
        {/* Desktop: arrows to the previous and next person beside the card. */}
        <button
          aria-label="Previous person"
          onClick={() => goPerson(-1)}
          disabled={queue.indexOf(who ?? '') <= 0}
          className="mr-4 hidden size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-0 sm:grid"
        >
          <ChevronLeft className="size-6" />
        </button>
        {/* One card at a time: no waiting for the previous person's card to fade out. */}
        <>
          <motion.div
            key={who}
            // Opacity only: scaling or 3D-turning the card redraws its text and photo blurred.
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18 }}
            className="relative flex h-[min(820px,100dvh)] w-[min(460px,100vw)] flex-col overflow-hidden bg-black shadow-2xl sm:rounded-3xl"
            style={{ boxShadow: `0 0 60px ${STATUS_RINGS[tone].glow}` }}
          >
            {/* A soft shade behind the bars and the name, so they read on bright photos. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-24 bg-gradient-to-b from-black/55 to-transparent"
            />
            {/* Progress: one bar per status, in the status type's colours. */}
            <div className="absolute inset-x-3 top-3 z-20 flex gap-1" aria-hidden>
              {list.map((x, n) => (
                <div
                  key={x.statusId}
                  className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25"
                >
                  <div
                    ref={n === i ? barRef : undefined}
                    className="h-full rounded-full"
                    style={{
                      width: n < i ? '100%' : n > i ? '0%' : undefined,
                      background: ringGradient(x.private ? 'private' : x.kind, 90),
                    }}
                  />
                </div>
              ))}
            </div>
            <div
              className="absolute inset-x-3 top-6 z-20 flex items-center gap-2 text-white"
              data-no-tap
            >
              <button
                type="button"
                onClick={() => {
                  close();
                  viewer.openProfile(author.userId);
                }}
                className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                data-testid="status-author-photo"
              >
                <span aria-hidden>
                  <StatusRing statuses={[s]} size="sm" badge={false}>
                    <Avatar
                      name={author.displayName}
                      who={author.userId}
                      src={author.avatarUrl ? toApiUrl(author.avatarUrl) : null}
                      size="sm"
                    />
                  </StatusRing>
                </span>
                <span className="sr-only">Open {author.displayName}’s profile</span>
              </button>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    close();
                    viewer.openProfile(author.userId);
                  }}
                  className="block max-w-full truncate text-left text-label hover:underline"
                  style={{ textShadow: TEXT_SHADOW }}
                >
                  {own ? 'My status' : author.displayName}
                  {own ? null : <BlueTick userId={author.userId} />}
                </button>
                <p className="flex items-center gap-1.5 truncate text-meta text-white/75">
                  {relativeShort(s.createdAt)} ago
                  {s.editedAt ? ' · edited' : ''}
                  {s.audience === 'public' ? (
                    <Globe className="size-3 shrink-0" aria-hidden />
                  ) : s.private || isConnect() ? (
                    <Lock className="size-3 shrink-0" aria-hidden />
                  ) : null}
                  <span className="truncate">· {audienceWords(s)}</span>
                </p>
              </div>
              {/* Time left, in the corner: never over the photo, video or words. */}
              <StatusTimer status={s} />
              <RingChip tone={tone} className="hidden xs:inline-flex sm:inline-flex" />
              <button
                aria-label={paused ? 'Play' : 'Pause'}
                onClick={() => setManualPause(!manualPause)}
                className="rounded-full p-1.5 hover:bg-white/10"
              >
                {manualPause ? <Play className="size-4" /> : <Pause className="size-4" />}
              </button>
              {s.kind === 'video' || s.kind === 'audio' ? (
                <button
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  onClick={() => setMuted(!muted)}
                  className="rounded-full p-1.5 hover:bg-white/10"
                >
                  {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                </button>
              ) : null}
              {!own ? (
                <button
                  aria-label="Report status"
                  onClick={() => setDialog('report')}
                  className="rounded-full p-1.5 hover:bg-white/10"
                >
                  <Flag className="size-4" />
                </button>
              ) : null}
              <button
                aria-label="Close"
                onClick={close}
                className="rounded-full p-1.5 hover:bg-white/10"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* The status itself. Tap/hold/swipe anywhere here. */}
            <div
              className="relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden"
              style={
                s.kind === 'text' || s.kind === 'audio'
                  ? { background: statusBackgroundCss(s.background) }
                  : undefined
              }
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onPointerCancel={() => {
                press.current = null;
                setHeld(false);
              }}
            >
              {/* No exit animation: waiting for the old status to fade out left the player
                  pointing at the old video, and the two overlapped. */}
              <motion.div
                key={s.statusId}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.18 }}
                className="flex size-full items-center justify-center"
              >
                {s.design ? (
                  <div className="flex size-full items-center justify-center bg-black">
                    <div
                      style={{
                        aspectRatio: `${studioSize(s.design).w} / ${studioSize(s.design).h}`,
                        maxWidth: '100%',
                        maxHeight: '100%',
                        width:
                          studioSize(s.design).w >= studioSize(s.design).h ? '100%' : undefined,
                        height:
                          studioSize(s.design).w < studioSize(s.design).h ? '100%' : undefined,
                      }}
                    >
                      <StudioPlayer
                        key={s.statusId}
                        design={s.design}
                        loop={false}
                        playing={!paused}
                        imageUrls={
                          s.media && s.design.background.imageId
                            ? { [s.design.background.imageId]: s.media.url }
                            : undefined
                        }
                      />
                    </div>
                  </div>
                ) : s.kind === 'text' ? (
                  <p
                    className="max-h-full w-full overflow-y-auto whitespace-pre-wrap px-7 pb-8 pt-24 text-center leading-snug text-white antialiased [overflow-wrap:anywhere] [text-rendering:optimizeLegibility]"
                    style={{
                      fontFamily: fontCss(s.font).css,
                      fontWeight: fontCss(s.font).weight,
                      fontSize: statusTextSize(s.text),
                      textShadow: TEXT_SHADOW,
                    }}
                  >
                    {s.text}
                  </p>
                ) : s.kind === 'audio' ? (
                  <VoiceFace
                    key={mediaKey}
                    status={s}
                    src={mediaUrl}
                    playing={!paused && loadState === 'ready'}
                    mediaRef={mediaRef}
                    muted={muted}
                    onReady={onMediaReady}
                    onEnded={next}
                    onError={onMediaError}
                  />
                ) : s.media && mediaUrl && loadState !== 'failed' ? (
                  s.kind === 'image' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={mediaKey}
                      src={mediaUrl}
                      alt={s.text || 'Status photo'}
                      decoding="async"
                      fetchPriority="high"
                      onLoad={onMediaReady}
                      onError={onMediaError}
                      draggable={false}
                      className="size-full object-contain"
                    />
                  ) : (
                    <video
                      key={mediaKey}
                      ref={mediaRef}
                      src={mediaUrl}
                      autoPlay
                      playsInline
                      preload="auto"
                      muted={muted}
                      onLoadedData={onMediaReady}
                      onPlaying={onMediaReady}
                      onError={onMediaError}
                      onEnded={next}
                      className="size-full object-contain"
                    />
                  )
                ) : null}
              </motion.div>
              {loadState === 'loading' && s.kind !== 'audio' ? (
                <span
                  role="status"
                  aria-label="Loading status"
                  className="pointer-events-none absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white"
                >
                  <AnimatedLogo className="size-12" />
                </span>
              ) : null}
              {loadState === 'failed' || (s.kind !== 'text' && !s.media) ? (
                <div
                  data-no-tap
                  className="absolute inset-x-6 top-1/2 flex -translate-y-1/2 flex-col items-center gap-3 rounded-2xl bg-white/10 px-5 py-6 text-center text-white"
                >
                  <p className="text-label">
                    {s.media ? 'This status didn’t load' : 'This status isn’t available'}
                  </p>
                  <p className="text-meta text-white/70">
                    {s.media ? 'Check your connection and try again.' : 'It may have been removed.'}
                  </p>
                  <div className="flex gap-2">
                    {s.media ? (
                      <Button size="sm" onClick={() => retry(false)}>
                        <RefreshCw /> Retry
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-white hover:bg-white/10"
                      onClick={next}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
              {s.kind !== 'text' && s.text ? (
                <p
                  className="pointer-events-none absolute inset-x-0 bottom-0 max-h-[40%] overflow-hidden whitespace-pre-wrap bg-gradient-to-t from-black/75 to-transparent px-5 pb-4 pt-10 text-center text-body text-white antialiased [overflow-wrap:anywhere]"
                  style={{ textShadow: TEXT_SHADOW }}
                >
                  {s.text}
                </p>
              ) : null}
              {s.held ? (
                <p
                  role="status"
                  className="absolute inset-x-4 top-24 rounded-2xl bg-black/65 px-4 py-3 text-center text-meta text-white"
                >
                  {s.held === 'check'
                    ? 'We are checking this photo or video. Others see it as soon as it is fine.'
                    : 'Somebody reported this. Only you see it while our team takes a look.'}
                </p>
              ) : null}
              {held ? (
                <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/40 p-3 text-white">
                  <Pause className="size-6" />
                </span>
              ) : null}
              {floating.map((f, n) => (
                <span
                  key={f.id}
                  aria-hidden
                  className="pointer-events-none absolute bottom-6 text-[44px] motion-safe:animate-[sc-float-up_1.5s_ease-out_forwards]"
                  style={{ left: `${30 + ((n * 17) % 40)}%` }}
                >
                  {f.emoji}
                </span>
              ))}
            </div>

            {/* Bottom sheet: comments or (yours) viewers. */}
            <AnimatePresence>
              {sheet ? (
                <motion.div
                  data-no-tap
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ type: 'spring', stiffness: 420, damping: 38 }}
                  className="absolute inset-x-0 bottom-0 z-30 flex max-h-[65%] flex-col rounded-t-3xl border-t border-white/10 bg-neutral-950/95 p-4 text-white backdrop-blur-xl"
                >
                  <div className="mb-2 flex items-center gap-2">
                    {own && s.allowComments ? (
                      <div className="flex gap-1 rounded-full bg-white/10 p-0.5 text-meta">
                        {(['activity', 'comments'] as const).map((t) => (
                          <button
                            key={t}
                            onClick={() => (t === 'activity' ? void openActivity() : setSheet(t))}
                            className={cn('rounded-full px-3 py-1', sheet === t && 'bg-white/20')}
                          >
                            {t === 'activity'
                              ? `Viewed by ${s.viewCount ?? 0}`
                              : `Comments ${s.commentCount}`}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-label">
                        {own ? `Viewed by ${s.viewCount ?? 0}` : 'Comments'}
                      </p>
                    )}
                    <button
                      aria-label="Close panel"
                      onClick={() => setSheet(null)}
                      className="ml-auto rounded-full p-1 hover:bg-white/10"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  {sheet === 'activity' && own ? (
                    <>
                      {(s.reactions ?? []).length || s.likeCount ? (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {s.likeCount ? (
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-meta">
                              ❤️ {s.likeCount}
                            </span>
                          ) : null}
                          {(s.reactions ?? []).map((r) => (
                            <span
                              key={r.emoji}
                              className="rounded-full bg-white/10 px-2 py-0.5 text-meta"
                            >
                              {r.emoji} {r.count}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      <ViewersPanel viewers={viewers} total={s.viewCount ?? 0} />
                    </>
                  ) : (
                    <CommentsPanel
                      statusId={s.statusId}
                      allowComments={s.allowComments}
                      onFocusChange={setTyping}
                    />
                  )}
                </motion.div>
              ) : null}
            </AnimatePresence>

            {/* Footer: yours shows views and tools; others react, like, comment, share, reply. */}
            {own ? (
              <div
                className="z-20 flex items-center gap-1 border-t border-white/10 bg-black/70 p-2.5 text-white"
                data-no-tap
              >
                <button
                  onClick={() => void openActivity()}
                  className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-label hover:bg-white/10"
                >
                  <Eye className="size-4" /> {s.viewCount ?? 0}
                  {s.likeCount ? <span className="ml-1">❤️ {s.likeCount}</span> : null}
                  {reactionsTotal ? (
                    <span className="ml-1">
                      {(s.reactions ?? [])
                        .slice(0, 3)
                        .map((r) => r.emoji)
                        .join('')}{' '}
                      {reactionsTotal}
                    </span>
                  ) : null}
                </button>
                {isConnect() ? (
                  <span className="ml-auto" />
                ) : (
                  <>
                    <button
                      onClick={() => setSheet('comments')}
                      className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-label hover:bg-white/10"
                    >
                      <MessageCircle className="size-4" /> {s.commentCount}
                    </button>
                    <button
                      onClick={() => setDialog('share')}
                      aria-label="Share"
                      className="rounded-full p-2 hover:bg-white/10"
                    >
                      <Share2 className="size-4" />
                    </button>
                    <button
                      onClick={() => setDialog('duration')}
                      className="ml-auto flex items-center gap-1.5 rounded-full px-3 py-1.5 text-label hover:bg-white/10"
                      aria-label="Manage duration"
                    >
                      <Clock className="size-4" /> Duration
                    </button>
                  </>
                )}
                <button
                  onClick={() => setDialog('edit')}
                  className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-label hover:bg-white/10"
                >
                  <Pencil className="size-4" /> Edit
                </button>
                <button
                  onClick={() => {
                    void net.act({
                      method: 'DELETE',
                      path: `/v1/network/statuses/${s.statusId}`,
                      label: 'Delete status',
                      scopes: ['statuses'],
                    });
                    if (list.length > 1) setI(Math.max(0, i - (i === list.length - 1 ? 1 : 0)));
                    else close();
                  }}
                  className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-label text-red-300 hover:bg-white/10"
                >
                  <Trash2 className="size-4" /> Delete
                </button>
              </div>
            ) : (
              <div
                className="z-20 flex flex-col gap-2 border-t border-white/10 bg-black/70 p-2.5"
                data-no-tap
              >
                <div
                  className="flex items-center justify-between gap-1"
                  role="group"
                  aria-label="React"
                >
                  {STATUS_QUICK_REACTIONS.map((e) => (
                    <button
                      key={e}
                      aria-label={`React ${e}`}
                      aria-pressed={mine.reaction === e}
                      onClick={() => react(e)}
                      className={cn(
                        'grid size-9 place-items-center rounded-full text-[22px] transition-transform hover:scale-125 active:scale-90',
                        mine.reaction === e && 'bg-white/20 ring-2 ring-white/60',
                      )}
                    >
                      {e}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  {s.allowReplies ? (
                    <form
                      className="flex min-w-0 flex-1 items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void sendReply();
                      }}
                    >
                      <Input
                        value={reply}
                        onFocus={() => setTyping(true)}
                        onBlur={() => setTyping(false)}
                        onChange={(e) => setReply(e.target.value)}
                        placeholder={`Reply to ${author.displayName.split(' ')[0]}…`}
                        aria-label="Reply privately"
                        className="h-10 rounded-full border-white/20 bg-white/10 text-white placeholder:text-white/50"
                      />
                      {reply.trim() ? (
                        <Button
                          type="submit"
                          size="icon"
                          aria-label="Send reply"
                          className="rounded-full"
                        >
                          <Send />
                        </Button>
                      ) : null}
                    </form>
                  ) : stranger ? (
                    <Button
                      variant="ghost"
                      className="min-w-0 flex-1 rounded-full bg-white/10 text-white hover:bg-white/20"
                      onClick={() => {
                        close();
                        viewer.openProfile(author.userId);
                      }}
                    >
                      <UserPlus /> <span className="truncate">See profile and connect</span>
                    </Button>
                  ) : (
                    <p className="flex-1 text-meta text-white/50">Replies are off</p>
                  )}
                  <button
                    aria-label={mine.liked ? 'Unlike' : 'Like'}
                    aria-pressed={!!mine.liked}
                    onClick={toggleLike}
                    className="grid size-10 place-items-center rounded-full text-white transition-transform hover:bg-white/10 active:scale-90"
                  >
                    <Heart
                      className={cn('size-6', mine.liked && 'fill-[#FF3B5C] text-[#FF3B5C]')}
                    />
                  </button>
                  {isConnect() ? null : (
                    <button
                      aria-label={`Comments (${s.commentCount})`}
                      onClick={() => setSheet('comments')}
                      className="relative grid size-10 place-items-center rounded-full text-white hover:bg-white/10"
                    >
                      <MessageCircle className="size-6" />
                      {s.commentCount ? (
                        <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-white px-1 text-[10px] font-bold text-black">
                          {s.commentCount}
                        </span>
                      ) : null}
                    </button>
                  )}
                  {s.allowSharing ? (
                    <button
                      aria-label="Share"
                      onClick={() => setDialog('share')}
                      className="grid size-10 place-items-center rounded-full text-white hover:bg-white/10"
                    >
                      <Share2 className="size-5" />
                    </button>
                  ) : null}
                </div>
              </div>
            )}
          </motion.div>
        </>
        <button
          aria-label="Next person"
          onClick={() => goPerson(1)}
          className="ml-4 hidden size-11 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:grid"
        >
          <ChevronRight className="size-6" />
        </button>

        {dialog === 'report' ? (
          <ReportDialog
            targetType="status"
            targetId={s.statusId}
            name={`${author.displayName.split(' ')[0]}’s status`}
            open
            onOpenChange={(o) => !o && setDialog(null)}
            // It is gone for you at once.
            onSent={close}
          />
        ) : null}
        {dialog === 'edit' ? <EditStatusDialog status={s} onDone={() => setDialog(null)} /> : null}
        {dialog === 'duration' && s ? (
          <ManageDurationDialog status={s} onDone={() => setDialog(null)} />
        ) : null}
        <ShareStatusDialog
          statusId={s.statusId}
          open={dialog === 'share'}
          onOpenChange={(o) => setDialog(o ? 'share' : null)}
        />
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}

/** A voice status: big photo, a live waveform while it plays, and the clock. */
function VoiceFace({
  status,
  src,
  playing,
  mediaRef,
  muted,
  onReady,
  onEnded,
  onError,
}: {
  status: NetworkStatus;
  src: string | null;
  playing: boolean;
  mediaRef: React.RefObject<(HTMLVideoElement & HTMLAudioElement) | null>;
  muted: boolean;
  onReady: () => void;
  onEnded: () => void;
  onError: () => void;
}) {
  const [t, setT] = React.useState(0);
  const total = status.media?.durationMs ?? 0;
  return (
    <div className="flex flex-col items-center gap-6 px-8 text-white">
      <span className="relative">
        <span className="absolute inset-[-14px] rounded-full bg-white/15 motion-safe:animate-[sc-ring-pulse_1.6s_ease-in-out_infinite]" />
        <Avatar
          name={status.author.displayName}
          who={status.author.userId}
          src={status.author.avatarUrl ? toApiUrl(status.author.avatarUrl) : null}
          size="lg"
          className="relative !size-28 text-[36px]"
        />
        <span
          className="absolute -bottom-1 -right-1 grid size-9 place-items-center rounded-full border-2 border-white/80 text-white"
          style={{ background: ringGradient('audio') }}
        >
          <Mic className="size-4" />
        </span>
      </span>
      <div className="flex h-14 items-center gap-[3px]" aria-hidden>
        {Array.from({ length: 28 }, (_, k) => (
          <span
            key={k}
            className="w-[4px] origin-center rounded-full bg-white/90"
            style={{
              height: `${18 + ((k * 37) % 30)}px`,
              animation: playing
                ? `sc-wave ${0.7 + ((k * 13) % 7) / 10}s ease-in-out ${(k % 5) * 0.08}s infinite`
                : undefined,
              scale: playing ? undefined : '1 0.4',
            }}
          />
        ))}
      </div>
      <p className="font-mono text-label text-white/85" aria-live="off">
        {fmtTime(t)} / {fmtTime(total || 0)}
      </p>
      {src ? (
        <audio
          ref={mediaRef}
          src={src}
          autoPlay
          preload="auto"
          muted={muted}
          onLoadedData={onReady}
          onPlaying={onReady}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime * 1000)}
          onEnded={onEnded}
          onError={onError}
        />
      ) : null}
    </div>
  );
}

/**
 * Fix a status you posted: its words, the look of a text status, and what viewers may do.
 * Queued, so it works offline; everyone who can see it gets the new version.
 */
function EditStatusDialog({ status, onDone }: { status: NetworkStatus; onDone: () => void }) {
  const net = useNetwork();
  const [text, setText] = React.useState(status.text);
  const [background, setBackground] = React.useState(status.background);
  const [font, setFont] = React.useState(status.font);
  const [allowReplies, setAllowReplies] = React.useState(status.allowReplies);
  const [allowComments, setAllowComments] = React.useState(status.allowComments);
  const [allowSharing, setAllowSharing] = React.useState(status.allowSharing);
  const body: Record<string, unknown> = {};
  if (text.trim() !== status.text) body.text = text.trim();
  if (status.kind === 'text' && background !== status.background) body.background = background;
  if (status.kind === 'text' && font !== status.font) body.font = font;
  if (allowReplies !== status.allowReplies) body.allowReplies = allowReplies;
  if (allowComments !== status.allowComments) body.allowComments = allowComments;
  if (allowSharing !== status.allowSharing) body.allowSharing = allowSharing;
  const valid = status.kind !== 'text' || text.trim().length > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onDone()}>
      <DialogContent
        title="Edit status"
        description={
          isConnect()
            ? 'Who sees it and when it disappears stay the same.'
            : 'Who sees it stays the same. Change when it disappears from Duration.'
        }
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void net.act({
              method: 'PATCH',
              path: `/v1/network/statuses/${status.statusId}`,
              body,
              label: 'Edit status',
              scopes: ['statuses'],
            });
            onDone();
          }}
        >
          <Field label={status.kind === 'text' ? 'Text' : 'Caption'} htmlFor="edit-status-text">
            <Textarea
              id="edit-status-text"
              rows={3}
              maxLength={700}
              value={text}
              onChange={(e) => setText(e.target.value)}
              autoFocus
            />
          </Field>
          {status.kind === 'text' ? (
            <>
              <BackgroundPicker value={background} onChange={setBackground} />
              <FontPicker value={font} onChange={setFont} />
            </>
          ) : null}
          <Toggles
            replies={[allowReplies, setAllowReplies]}
            comments={isConnect() ? undefined : [allowComments, setAllowComments]}
            sharing={isConnect() ? undefined : [allowSharing, setAllowSharing]}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || Object.keys(body).length === 0}>
              Save changes
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BackgroundPicker({
  value,
  onChange,
}: {
  value: NetworkStatus['background'];
  onChange: (b: NetworkStatus['background']) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Background">
      {STATUS_BACKGROUNDS.map((b) => (
        <button
          key={b}
          type="button"
          role="radio"
          aria-checked={value === b}
          aria-label={b}
          title={b}
          onClick={() => onChange(b)}
          className={cn(
            'size-8 rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110',
            value === b && 'ring-2 ring-accent',
          )}
          style={{ background: statusBackgroundCss(b) }}
        />
      ))}
    </div>
  );
}

function FontPicker({
  value,
  onChange,
}: {
  value: NetworkStatus['font'];
  onChange: (f: NetworkStatus['font']) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Font">
      {STATUS_FONTS.map((f) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={value === f}
          onClick={() => onChange(f)}
          className={cn(
            'rounded-full border px-3 py-1 text-label',
            value === f
              ? 'border-accent bg-accent-soft text-text'
              : 'border-border text-text-muted',
          )}
          style={{ fontFamily: STATUS_FONT_FACES[f].css, fontWeight: STATUS_FONT_FACES[f].weight }}
        >
          {STATUS_FONT_FACES[f].label}
        </button>
      ))}
    </div>
  );
}

function Toggles({
  replies,
  comments,
  sharing,
}: {
  replies: [boolean, (v: boolean) => void];
  /** Not in a panel: a status there has no comments and is never passed on. */
  comments?: [boolean, (v: boolean) => void];
  sharing?: [boolean, (v: boolean) => void];
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border border-border p-3">
      {(
        [
          ['Allow private replies', replies],
          ['Allow comments', comments],
          ['Allow sharing', sharing],
        ] as const
      ).map(([label, of]) =>
        of ? (
          <label
            key={label}
            className="flex items-center justify-between gap-3 text-label text-text"
          >
            {label}
            <Switch checked={of[0]} onChange={of[1]} label={label} />
          </label>
        ) : null,
      )}
    </div>
  );
}

// ─── Composer ────────────────────────────────────────────────────────────────

const KIND_TABS = [
  ['studio', 'Studio', Sparkles],
  ['text', 'Text', Type],
  ['image', 'Photo', ImagePlus],
  ['video', 'Video', Clapperboard],
  ['audio', 'Voice', Mic],
] as const;

/** Records a voice clip in the browser (up to 3 minutes). */
function useVoiceRecorder() {
  const [rec, setRec] = React.useState<MediaRecorder | null>(null);
  const [ms, setMs] = React.useState(0);
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const started = React.useRef(0);
  React.useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => {
      const now = Date.now() - started.current;
      setMs(now);
      if (now >= MAX_STATUS_MEDIA_MS) rec.stop();
    }, 200);
    return () => clearInterval(t);
  }, [rec]);
  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = (r.mimeType || 'audio/webm').split(';')[0]!;
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        setFile(new File(chunks, `voice-status.${ext}`, { type: mime }));
        setMs(Date.now() - started.current);
        setRec(null);
      };
      started.current = Date.now();
      setMs(0);
      setFile(null);
      r.start(250);
      setRec(r);
    } catch {
      setError('Allow the microphone to record, or choose an audio file.');
    }
  };
  return { recording: !!rec, ms, file, setFile, error, start, stop: () => rec?.stop() };
}

/** New status: text, photo, video or voice; who sees it; how long it stays up. */
export function StatusComposer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const net = useNetwork();
  /** In a panel (docs/panel-network.md → Status): 24 hours, private or public, no comments. */
  const plain = isConnect();
  const { getAccessToken } = useAuth();
  const { toast } = useToast();
  const [kind, setKind] = React.useState<StatusKind>('text');
  /** The text tab as a Text & Status Studio design (docs/text-studio.md). */
  const [studio, setStudio] = React.useState(!plain);
  const [design, setDesign] = React.useState<StudioDesign | null>(null);
  const [designBg, setDesignBg] = React.useState<File | null>(null);
  const [studioOpen, setStudioOpen] = React.useState(false);
  const [text, setText] = React.useState('');
  const [bg, setBg] = React.useState<NetworkStatus['background']>('aurora');
  const [font, setFont] = React.useState<NetworkStatus['font']>('sans');
  const [file, setFile] = React.useState<File | null>(null);
  const [durationMs, setDurationMs] = React.useState<number | null>(null);
  // A video this browser can't play (e.g. HEVC from some phones) won't play for others either.
  const [unplayable, setUnplayable] = React.useState(false);
  const [audience, setAudience] = React.useState<StatusAudience>('connections');
  const [userIds, setUserIds] = React.useState<string[]>([]);
  const [listIds, setListIds] = React.useState<string[]>([]);
  const [exceptIds, setExceptIds] = React.useState<string[]>([]);
  const [duration, setDuration] = React.useState<DurationChoice>(DEFAULT_DURATION);
  const [allowReplies, setAllowReplies] = React.useState(true);
  const [allowComments, setAllowComments] = React.useState(true);
  const [allowSharing, setAllowSharing] = React.useState(true);
  const [emoji, setEmoji] = React.useState(false);
  const [groups, setGroups] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const { data: account } = useNet<MyNetworkProfile>(open ? '/v1/network/me' : null, ['profile']);
  const privateAccount = !!account?.privacy?.privateAccount;
  // Private is where every new status starts; public is chosen each time.
  React.useEffect(() => {
    if (open) setAudience('connections');
  }, [open]);
  const voice = useVoiceRecorder();
  const { data: lists } = useNet<StatusList[]>(open && !plain ? '/v1/network/status-lists' : null, [
    'statusLists',
  ]);
  const media = kind === 'audio' ? (voice.file ?? file) : file;
  const preview = React.useMemo(() => (media ? URL.createObjectURL(media) : null), [media]);
  React.useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  React.useEffect(() => {
    if (kind === 'audio' && voice.file) setDurationMs(voice.ms);
  }, [kind, voice.file, voice.ms]);

  const upload = async (f: File): Promise<string> => {
    const token = await getAccessToken();
    const ticket = await apiRequest<UploadTicket>('POST', '/v1/network/status-media', {
      token,
      body: { fileName: f.name, mimeType: f.type, sizeBytes: f.size },
    });
    const res = await fetch(API_URL + ticket.uploadUrl, {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' },
      body: f,
    });
    if (!res.ok) throw new Error('Upload failed');
    await apiRequest('POST', `/v1/uploads/${ticket.uploadId}/complete`, { token });
    return ticket.uploadId;
  };

  const audienceOk =
    (audience !== 'selected' || userIds.length > 0) &&
    (audience !== 'lists' || listIds.length > 0) &&
    (audience !== 'except' || exceptIds.length > 0);
  const longest = plain ? PANEL_STATUS_MAX_MS : MAX_STATUS_MEDIA_MS;
  const tooLong = (durationMs ?? 0) > longest;
  const tooBig = plain && kind === 'video' && (file?.size ?? 0) > PANEL_STATUS_MAX_BYTES;
  const ready =
    (kind === 'text' ? (studio ? !!design : !!text.trim()) : !!media) &&
    audienceOk &&
    !tooLong &&
    !tooBig &&
    !voice.recording &&
    !(kind === 'video' && unplayable) &&
    durationChoiceValid(duration);

  const post = async () => {
    setBusy(true);
    try {
      let attachmentId: string | null = null;
      let posted: StudioDesign | null = studio && kind === 'text' ? design : null;
      if (posted && designBg) {
        if (!net.online) throw new Error('A design with a picture needs a connection.');
        attachmentId = await upload(await prepareStatusImage(designBg));
        posted = {
          ...posted,
          background: { ...posted.background, imageId: attachmentId, imageUrl: null },
        };
      } else if (posted?.background.imageUrl?.startsWith('blob:'))
        posted = { ...posted, background: { ...posted.background, imageUrl: null } };
      if (kind !== 'text') {
        if (!media) throw new Error('Choose a file');
        if (!net.online)
          throw new Error(
            'Photo, video and voice statuses need a connection. Text statuses work offline.',
          );
        attachmentId = await upload(kind === 'image' ? await prepareStatusImage(media) : media);
      }
      const r = await net.act({
        method: 'POST',
        path: '/v1/network/statuses',
        body: {
          clientStatusId: uuidv7(),
          kind,
          text: posted ? '' : text,
          background: bg,
          font,
          design: posted,
          attachmentId,
          durationMs: kind === 'audio' || kind === 'video' ? (durationMs ?? null) : null,
          audience,
          userIds: audience === 'selected' ? userIds : [],
          listIds: audience === 'lists' ? listIds : [],
          exceptUserIds: audience === 'except' ? exceptIds : [],
          ...durationBody(duration),
          allowReplies,
          allowComments,
          allowSharing,
        },
        label: 'New status',
        scopes: ['statuses'],
      });
      toast({
        title: r === null ? 'Status queued' : 'Status posted',
        description:
          r === null ? 'It goes up when you’re back online.' : `${durationSummary(duration)}.`,
        tone: 'success',
      });
      setText('');
      setDesign(null);
      setDesignBg(null);
      setFile(null);
      voice.setFile(null);
      setDurationMs(null);
      onOpenChange(false);
    } catch (e) {
      toast({ title: 'Couldn’t post', description: errorText(e), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const tone = audience === 'selected' || audience === 'lists' ? 'private' : kind;
  const tab: StatusKind | 'studio' = kind === 'text' && studio ? 'studio' : kind;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="New status"
        description="Share a moment. It disappears on its own."
        className="w-[min(560px,calc(100vw-2rem))]"
      >
        <div className="flex flex-col gap-4">
          <div
            className={cn(
              'grid gap-1 rounded-xl border border-border p-1',
              plain ? 'grid-cols-3' : 'grid-cols-5',
            )}
            role="tablist"
          >
            {KIND_TABS.filter(([k]) => !plain || !['studio', 'audio'].includes(k)).map(
              ([k, label, Icon]) => (
                <button
                  key={k}
                  role="tab"
                  aria-selected={tab === k}
                  onClick={() => {
                    setKind(k === 'studio' ? 'text' : k);
                    setStudio(k === 'studio');
                    setFile(null);
                    setDurationMs(null);
                  }}
                  className={cn(
                    'flex min-w-0 items-center justify-center gap-1 rounded-lg px-1 py-2 text-label transition-colors',
                    tab === k ? 'text-white shadow' : 'text-text-muted hover:bg-surface-raised',
                  )}
                  style={
                    tab === k
                      ? {
                          background:
                            k === 'studio'
                              ? 'linear-gradient(135deg,#FF0080,#7B2FF7 55%,#00D9F5)'
                              : ringGradient(k),
                        }
                      : undefined
                  }
                >
                  <Icon className="size-4 shrink-0" /> <span className="truncate">{label}</span>
                </button>
              ),
            )}
          </div>

          {tab === 'studio' ? (
            <div className="flex flex-col items-center gap-3">
              {design ? (
                <div className="w-40 overflow-hidden rounded-2xl shadow-lg ring-1 ring-border">
                  <StudioPlayer design={design} />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setStudioOpen(true)}
                  className="flex h-48 w-full flex-col items-center justify-center gap-2 rounded-2xl text-white shadow-inner"
                  style={{ background: 'linear-gradient(135deg,#FF0080,#7B2FF7 55%,#00D9F5)' }}
                >
                  <Sparkles className="size-8" />
                  <span className="text-h3 font-bold">Create with Studio</span>
                  <span className="max-w-xs text-center text-meta text-white/85">
                    Animated text, {STUDIO_FONTS.length} fonts, gradients, neon and metallic
                    colours, stickers and {STUDIO_TEMPLATES.length} templates
                  </span>
                </button>
              )}
              {design ? (
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setStudioOpen(true)}>
                    <Sparkles /> Edit design
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setDesign(null);
                      setDesignBg(null);
                    }}
                  >
                    Start over
                  </Button>
                </div>
              ) : null}
              <StudioEditor
                open={studioOpen}
                onOpenChange={setStudioOpen}
                initial={design}
                backgroundFile={designBg}
                doneLabel="Use this design"
                onDone={(d, f) => {
                  setDesign(d);
                  setDesignBg(f);
                  setStudioOpen(false);
                }}
              />
            </div>
          ) : kind === 'text' ? (
            <>
              <div
                className="relative flex h-48 items-center justify-center overflow-hidden rounded-2xl p-4 shadow-inner"
                style={{ background: statusBackgroundCss(bg) }}
              >
                <Textarea
                  aria-label="Status text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={700}
                  rows={3}
                  placeholder="What’s on your mind?"
                  className="h-full max-h-full min-h-0 w-full resize-none overflow-y-auto whitespace-pre-wrap break-words border-none bg-transparent text-center text-[24px] leading-snug text-white shadow-none [overflow-wrap:anywhere] placeholder:text-white/60 focus-visible:ring-0"
                  style={{ fontFamily: fontCss(font).css, fontWeight: fontCss(font).weight }}
                />
                <button
                  type="button"
                  aria-label="Emoji"
                  onClick={() => setEmoji(!emoji)}
                  className="absolute bottom-2 right-2 grid size-9 place-items-center rounded-full bg-black/25 text-white hover:bg-black/40"
                >
                  <Smile className="size-5" />
                </button>
              </div>
              {emoji ? <EmojiGrid onPick={(e) => setText((t) => (t + e).slice(0, 700))} /> : null}
              <p className="-mt-2 text-right text-meta text-text-subtle">{text.length}/700</p>
              <BackgroundPicker value={bg} onChange={setBg} />
              <FontPicker value={font} onChange={setFont} />
            </>
          ) : kind === 'audio' ? (
            <div
              className="flex flex-col items-center gap-3 rounded-2xl p-5 text-white"
              style={{ background: statusBackgroundCss(bg) }}
            >
              {voice.recording ? (
                <>
                  <span className="font-mono text-h2">{fmtTime(voice.ms)}</span>
                  <Button variant="danger" onClick={voice.stop}>
                    <Square /> Stop
                  </Button>
                </>
              ) : media && preview ? (
                <>
                  <audio src={preview} controls className="w-full" />
                  <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => void voice.start()}>
                      <Mic /> Record again
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <Button onClick={() => void voice.start()} className="rounded-full px-6">
                    <Mic /> Record
                  </Button>
                  <label className="cursor-pointer text-meta underline">
                    or choose an audio file
                    <input
                      type="file"
                      className="sr-only"
                      accept="audio/*"
                      onChange={(e) => {
                        voice.setFile(null);
                        setFile(e.target.files?.[0] ?? null);
                      }}
                    />
                  </label>
                </>
              )}
              {voice.error ? <p className="text-meta">{voice.error}</p> : null}
              {preview && !voice.file ? (
                <audio
                  src={preview}
                  className="hidden"
                  onLoadedMetadata={(e) =>
                    setDurationMs(Math.round(e.currentTarget.duration * 1000))
                  }
                />
              ) : null}
              <Input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Add a caption (optional)"
                className="border-white/30 bg-white/15 text-white placeholder:text-white/70"
              />
              <BackgroundPicker value={bg} onChange={setBg} />
            </div>
          ) : (
            <>
              <label className="flex h-48 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border-strong bg-surface-raised text-label text-text-muted">
                {preview ? (
                  kind === 'image' ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <video
                      src={preview}
                      className="h-full w-full object-cover"
                      muted
                      onLoadedMetadata={(e) => {
                        setUnplayable(false);
                        setDurationMs(Math.round(e.currentTarget.duration * 1000));
                      }}
                      onError={() => setUnplayable(true)}
                    />
                  )
                ) : (
                  <span className="flex items-center gap-2">
                    {kind === 'image' ? (
                      <ImagePlus className="size-5" />
                    ) : (
                      <Clapperboard className="size-5" />
                    )}
                    Choose a {kind === 'image' ? 'photo' : 'video'}
                  </span>
                )}
                <input
                  type="file"
                  className="sr-only"
                  accept={
                    kind === 'image'
                      ? 'image/png,image/jpeg,image/gif,image/webp'
                      : 'video/mp4,video/webm,video/quicktime'
                  }
                  onChange={(e) => {
                    setUnplayable(false);
                    setFile(e.target.files?.[0] ?? null);
                  }}
                />
              </label>
              {kind === 'video' && unplayable ? (
                <p className="text-meta text-danger">
                  This video’s format doesn’t play in browsers (often HEVC from a phone). Save it as
                  MP4 (H.264) or record it in the app, then try again.
                </p>
              ) : null}
              <Input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Add a caption (optional)"
              />
            </>
          )}
          {tooLong ? (
            <p className="text-meta text-danger">
              Keep it under {plain ? '30 seconds' : '3 minutes'} ({fmtTime(durationMs ?? 0)} now).
            </p>
          ) : null}
          {tooBig ? (
            <p className="text-meta text-danger" role="alert">
              A video can be up to 10 MB. Choose a shorter one or save it smaller.
            </p>
          ) : null}

          {plain ? (
            <>
              <div role="radiogroup" aria-label="Who can see your status?">
                <p className="mb-1.5 text-label text-text" aria-hidden>
                  Who can see your status?
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['connections', 'Private', 'Your connections only', Lock],
                      ['public', 'Public', 'Everyone on SampConnect', Globe],
                    ] as const
                  ).map(([id, label, hint, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={audience === id}
                      data-testid={`audience-${id}`}
                      onClick={() => setAudience(id)}
                      className={cn(
                        'flex min-w-0 items-center gap-2.5 rounded-2xl border-2 p-3 text-start transition-colors',
                        audience === id
                          ? 'border-accent bg-accent-soft'
                          : 'border-border hover:bg-surface-raised',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-9 shrink-0 place-items-center rounded-full',
                          audience === id
                            ? 'bg-accent text-accent-fg'
                            : 'bg-surface-raised text-text-muted',
                        )}
                      >
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-label text-text">{label}</span>
                        <span className="block text-meta text-text-muted">{hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              {kind === 'video' ? (
                <p className="text-meta text-text-muted">Videos: up to 30 seconds and 10 MB.</p>
              ) : null}
            </>
          ) : (
            <>
              <Field label="Who can see it" htmlFor="st-audience">
                <div
                  className="grid grid-cols-2 gap-1.5"
                  role="radiogroup"
                  id="st-audience"
                  aria-label="Who can see it"
                >
                  {(Object.keys(AUDIENCE_LABEL) as StatusAudience[]).map((a) => (
                    <button
                      key={a}
                      type="button"
                      role="radio"
                      aria-checked={audience === a}
                      onClick={() => setAudience(a)}
                      className={cn(
                        'flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors',
                        audience === a
                          ? 'border-accent bg-accent-soft'
                          : 'border-border hover:bg-surface-raised',
                      )}
                    >
                      <span className="flex items-center gap-1 text-label text-text">
                        {a === 'selected' || a === 'lists' ? <Lock className="size-3.5" /> : null}
                        {AUDIENCE_LABEL[a]}
                      </span>
                      <span className="text-meta text-text-subtle">{AUDIENCE_HINT[a]}</span>
                    </button>
                  ))}
                </div>
              </Field>
              {audience === 'selected' ? (
                <PeoplePicker value={userIds} onChange={setUserIds} label="Only these people" />
              ) : audience === 'except' ? (
                <PeoplePicker value={exceptIds} onChange={setExceptIds} label="Hide from" />
              ) : audience === 'lists' ? (
                <div className="flex flex-col gap-1.5">
                  {(lists ?? []).map((l) => {
                    const on = listIds.includes(l.listId);
                    return (
                      <button
                        key={l.listId}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        onClick={() =>
                          setListIds(
                            on ? listIds.filter((x) => x !== l.listId) : [...listIds, l.listId],
                          )
                        }
                        className={cn(
                          'flex items-center gap-3 rounded-lg border px-3 py-2 text-left',
                          on ? 'border-accent bg-accent-soft' : 'border-border',
                        )}
                      >
                        <span className="text-[20px]">{l.emoji}</span>
                        <span className="flex-1 text-label text-text">{l.name}</span>
                        <span className="text-meta text-text-subtle">{l.members.length}</span>
                      </button>
                    );
                  })}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="self-start"
                    onClick={() => setGroups(true)}
                  >
                    <Settings2 /> {(lists ?? []).length ? 'Manage groups' : 'Create a group'}
                  </Button>
                </div>
              ) : null}
              <div className="flex items-center gap-2 rounded-lg bg-surface-raised px-3 py-2 text-meta text-text-muted">
                Ring your connections will see: <RingChip tone={tone} />
              </div>

              <Field label="Status duration" htmlFor="st-duration">
                <StatusDurationPicker value={duration} onChange={setDuration} />
              </Field>
              <Toggles
                replies={[allowReplies, setAllowReplies]}
                comments={[allowComments, setAllowComments]}
                sharing={[allowSharing, setAllowSharing]}
              />
            </>
          )}
          <p
            role="status"
            data-testid="audience-sentence"
            className="flex items-center gap-2 rounded-xl bg-surface-raised px-3 py-2.5 text-meta text-text"
          >
            {audience === 'public' && !privateAccount ? (
              <Globe className="size-4 shrink-0 text-accent" aria-hidden />
            ) : (
              <Lock className="size-4 shrink-0 text-accent" aria-hidden />
            )}
            <span>
              {audienceSentence(audience, privateAccount)}
              {plain ? ' It disappears after 24 hours.' : ''}
            </span>
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button loading={busy} onClick={() => void post()} disabled={!ready}>
              Post status
            </Button>
          </div>
        </div>
        <StatusGroupsDialog open={groups} onOpenChange={setGroups} />
      </DialogContent>
    </Dialog>
  );
}

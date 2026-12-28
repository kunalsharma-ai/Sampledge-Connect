'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AudioLines,
  AudioWaveform,
  Check,
  Circle,
  CircleStop,
  DoorOpen,
  Hand,
  LayoutGrid,
  Maximize2,
  MoreHorizontal,
  Smile,
  UserPlus,
  MessageSquare,
  PictureInPicture2,
  Expand,
  Film,
  Shrink,
  Signal,
  SignalLow,
  SignalMedium,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  ScreenShareOff,
  Users,
  Video,
  VenetianMask,
  VideoOff,
  WifiOff,
  X,
  NotebookPen,
  ScrollText,
} from 'lucide-react';
import { ConnectionQuality, Track, type Participant } from 'livekit-client';
import {
  callConnectedAt,
  callShareLabel,
  formatCallDuration,
  resolutionLabel,
  isJitsiLeftEvent,
  readJitsiMessage,
  NOISE_LEVEL_INFO,
  type Call,
  type CallSystemMetadata,
  type Conversation,
  wearsFilters,
} from '@sampledge/contracts';
import type { LocalMessage } from '@sampledge/offline';
import { Avatar, Button, Tooltip, cn, useToast } from '@sampledge/ui';
import { useAnnounceCallScreen, useReturnToChatAfterCall } from '@/lib/call-screen';
import { cameraTrackOf, handRaisedAt, screenTrackOf, useCalls } from '@/lib/calls';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, conversationTitle, formatTime, nameOf } from './helpers';
import { MemberCallChat, useCallChatCount } from './call-chat';
import { CallDeviceSettings } from './call-devices';
import { CaptionsButton, CaptionsOverlay } from './call-captions';
import {
  CallRecordingChip,
  RecordingConsentBanner,
  useCallRecordingController,
  useCallRecordingView,
} from './call-recording';
import { useLiveCaptions } from '@/lib/captions';
import { notepad, useNotepad } from '@/lib/call-notepad';
import { CallNotepad } from './call-notepad';
import { MinutesButton } from './minutes';
import { CameraOffAvatar } from '../avatar/camera-off';
import {
  roomCamera,
  useApplyEffects,
  useEffectsStatus,
  useMemberCallBackground,
} from '@/lib/call-backgrounds';
import { useFilters, useHoldFilters } from '@/lib/camera-filters';
import { jitsiCameraNote, useJitsiCamera } from '@/lib/jitsi-camera';
import { FiltersDock } from '@/components/filters/filter-panel';
import { playOnce, useCallSounds, useLoopingSound } from '@/lib/call-sounds';
import {
  liveTranscriptOn,
  outgoingCallLabel,
  type CallLayout,
  type CallRecord,
} from '@sampledge/contracts';
import { useRingbackMuted } from '@/lib/call-announcer';
import {
  AddPeoplePanel,
  BurstsOverlay,
  ControlPopover,
  LayoutPicker,
  LocalRecordingChips,
  PeoplePanel,
  ReactionsPicker,
  RecordPanel,
  SwitchedNotice,
  VideoMoreMenu,
  RingbackToggle,
  VoiceCallStage,
} from './call-controls';
import { SharePanel, ShareNotice, VideoShareControls } from './call-share';
import { VoiceEffectChip, VoiceEffectsPanel, VoicesPanel } from './call-voice-effects';
import { useJitsiVoice } from '@/lib/jitsi-voice';
import { NoiseCancellationPanel } from './call-noise';
import { useVoiceEffectPrefs } from '@/lib/voice-effect-prefs';
import {
  useCallNoise,
  useVoiceEffect,
  useVoiceEffectsInCall,
  voiceEffectActive,
  voiceEffectOf,
} from '@/lib/voice-changer';
import { shareInfoOf } from '@/lib/call-share';
import type { ShortcutActionId } from '@sampledge/contracts';
import { ShortcutHint } from '../shortcuts/keys';
import { recordShown, useCallChoices, useFeatures } from '@/lib/features';
import { featureShown } from '@sampledge/contracts';

const iconBtn =
  'rounded-sm p-1.5 text-text-muted transition-colors hover:bg-surface-raised hover:text-text disabled:pointer-events-none disabled:opacity-40';

/** Voice and video buttons for the conversation header. */
export function CallButtons({
  conversation,
  offline,
  readOnly,
}: {
  conversation: Conversation;
  offline: boolean;
  readOnly: boolean;
}) {
  const calls = useCalls();
  const can = useCallChoices(conversation.memberIds.length > 2);
  const enabled = calls.config?.enabled ?? false;
  const inThis = calls.inCall?.conversationId === conversation.conversationId;
  const reason = !calls.config
    ? 'Checking call setup…'
    : !enabled
      ? 'Calls aren’t set up on this server yet. An admin needs to configure the media server.'
      : offline
        ? 'Calls need a connection'
        : readOnly
          ? 'Join this conversation to call'
          : null;
  const disabled = !!reason || inThis;
  return (
    <div className="flex items-center gap-0.5">
      {can.voice ? (
        <Tooltip
          content={reason ?? <ShortcutHint label="Start a voice call" id="chat.voice" />}
          side="bottom"
        >
          <span>
            <button
              className={iconBtn}
              aria-label="Start a voice call"
              data-shortcut="chat.voice"
              disabled={disabled}
              onClick={() => void calls.start(conversation.conversationId, 'audio')}
            >
              <Phone className="size-4" />
            </button>
          </span>
        </Tooltip>
      ) : null}
      {can.video ? (
        <Tooltip
          content={reason ?? <ShortcutHint label="Start a video call" id="chat.video" />}
          side="bottom"
        >
          <span>
            <button
              className={iconBtn}
              aria-label="Start a video call"
              data-shortcut="chat.video"
              disabled={disabled}
              onClick={() => void calls.start(conversation.conversationId, 'video')}
            >
              <Video className="size-4" />
            </button>
          </span>
        </Tooltip>
      ) : null}
    </div>
  );
}

/** "Calling…", "Ringing…", or that the person is on another call while it rings. */
function ringingLabel(call: Call): string {
  const ringing = call.participants.filter((p) => p.state === 'ringing');
  if (ringing.length && ringing.every((p) => p.busy)) return 'On another call · Ringing…';
  return outgoingCallLabel(ringing.some((p) => p.rang) ? 'ringing' : 'calling');
}

/** Someone dropped off (lost connection, reload) and the call is waiting for them. */
function awayLabel(call: Call, me: string, directory: Map<string, DirectoryEntry>): string | null {
  const away = call.participants.find((p) => p.reconnecting && p.userId !== me);
  return away ? `${nameOf(away.userId, directory)} lost connection. Reconnecting…` : null;
}

function joinedOf(call: Call) {
  return call.participants.filter((p) => p.state === 'joined');
}

/** "Call in progress" strip under the header when you're not in the conversation's live call. */
export function LiveCallBanner({
  conversation,
  directory,
  offline,
}: {
  conversation: Conversation;
  directory: Map<string, DirectoryEntry>;
  offline: boolean;
}) {
  const calls = useCalls();
  const call = calls.live.get(conversation.conversationId);
  if (!call || calls.inCall?.callId === call.callId) return null;
  const joined = joinedOf(call);
  return (
    <div className="flex items-center gap-3 border-b border-success/25 bg-success/10 px-4 py-2 sm:px-6">
      <span className="relative flex size-2.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-2.5 rounded-full bg-success" />
      </span>
      <div className="flex -space-x-2">
        {joined.slice(0, 4).map((p) => (
          <Avatar
            key={p.userId}
            name={nameOf(p.userId, directory)}
            src={avatarOf(p.userId, directory)}
            size="xs"
            className="ring-2 ring-bg rounded-full"
            userId={p.userId}
          />
        ))}
      </div>
      <p className="min-w-0 flex-1 truncate text-label text-text">
        {call.media === 'video' ? 'Video' : 'Voice'} call in progress
        <span className="font-normal text-text-muted">
          {' '}
          · {joined.length} {joined.length === 1 ? 'person' : 'people'}
        </span>
      </p>
      <Button
        size="sm"
        onClick={() => void calls.join(call.callId)}
        disabled={offline}
        className="bg-success text-bg hover:bg-success/90"
      >
        {call.media === 'video' ? <Video /> : <Phone />} Join
      </Button>
    </div>
  );
}

export { IncomingCall } from './incoming-call';

export function TrackVideo({
  track,
  mirror,
  contain,
}: {
  track: NonNullable<ReturnType<typeof cameraTrackOf>>;
  mirror?: boolean;
  contain?: boolean;
}) {
  const ref = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={cn(
        'size-full',
        contain ? 'object-contain' : 'object-cover',
        mirror && '-scale-x-100',
      )}
    />
  );
}

/** Plays every remote microphone and screen-share audio track. */
export function RemoteAudio({
  participants,
  muted,
}: {
  participants: Participant[];
  /** On hold: I hear nobody. */
  muted?: boolean;
}) {
  const { current } = useCalls();
  if (muted) return null;
  const room = current?.room;
  return (
    <>
      {room && !room.canPlaybackAudio && participants.length ? (
        // The browser holds sound until the page is touched (after a reload, for example).
        <button
          type="button"
          onClick={() => void room.startAudio().catch(() => undefined)}
          data-testid="call-audio-blocked"
          className="pointer-events-auto fixed left-1/2 top-20 z-[75] -translate-x-1/2 rounded-full bg-warning px-4 py-2 text-label font-semibold text-bg shadow-xl"
        >
          Your browser paused the call’s sound. Click to hear it
        </button>
      ) : null}
      {participants.flatMap((p) =>
        [Track.Source.Microphone, Track.Source.ScreenShareAudio].map((src) => {
          const t = p.getTrackPublication(src)?.track;
          return t ? <AudioEl key={`${p.identity}:${src}`} track={t} /> : null;
        }),
      )}
    </>
  );
}
function AudioEl({ track }: { track: Track }) {
  const ref = React.useRef<HTMLAudioElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return <audio ref={ref} autoPlay />;
}

export function Tile({
  p,
  isLocal,
  speaking,
  directory,
  compact,
}: {
  p: Participant;
  isLocal: boolean;
  speaking: boolean;
  directory: Map<string, DirectoryEntry>;
  compact?: boolean;
}) {
  const cam = cameraTrackOf(p);
  const name = isLocal ? 'You' : p.name || nameOf(p.identity, directory);
  const hand = handRaisedAt(p);
  const micOn = p.isMicrophoneEnabled;
  const fx = voiceEffectOf(p);
  return (
    <div
      className={cn(
        'relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden rounded-xl border bg-surface-sunken transition-[box-shadow,border-color] duration-150',
        speaking ? 'border-success shadow-[0_0_0_2px_var(--color-success)]' : 'border-border',
      )}
      data-testid="call-tile"
    >
      {cam ? (
        <TrackVideo track={cam} mirror={isLocal} />
      ) : (
        <CameraOffAvatar userId={p.identity} name={name} speaking={speaking}>
          <div className="flex flex-col items-center gap-2">
            <Avatar
              name={p.name || nameOf(p.identity, directory)}
              src={avatarOf(p.identity, directory)}
              size="lg"
              userId={p.identity}
            />
            {!compact ? <span className="text-meta text-text-subtle">Camera off</span> : null}
          </div>
        </CameraOffAvatar>
      )}
      <div className="absolute inset-x-2 bottom-2 flex items-center gap-1.5">
        <span className="flex min-w-0 items-center gap-1.5 rounded-md bg-black/55 px-2 py-1 text-meta text-white backdrop-blur">
          {micOn ? <Mic className="size-3" /> : <MicOff className="size-3 text-danger" />}
          <span className="truncate">{name}</span>
        </span>
        {fx ? (
          <span
            className="flex min-w-0 items-center gap-1 truncate rounded-md bg-[#7c3aed]/90 px-2 py-1 text-meta font-semibold text-white"
            title={`Voice effect: ${fx}`}
            data-testid="voice-fx-tag"
          >
            <AudioLines className="size-3 shrink-0" />
            {compact ? null : <span className="truncate">{fx}</span>}
          </span>
        ) : null}
      </div>
      {hand ? (
        <span className="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-warning px-2 py-1 text-meta font-semibold text-bg">
          <Hand className="size-3" /> Hand raised
        </span>
      ) : null}
      <TileSignal
        p={p}
        isLocal={isLocal}
        height={(cam as { dimensions?: { height: number } } | null)?.dimensions?.height ?? null}
        compact={compact}
      />
    </div>
  );
}

/**
 * Top-right of a tile: an HD / Full HD chip while that person's video arrives sharp, and a
 * "Weak connection" warning when their link is struggling (so nobody wonders why they froze).
 */
function TileSignal({
  p,
  isLocal,
  height,
  compact,
}: {
  p: Participant;
  isLocal: boolean;
  height: number | null;
  compact?: boolean;
}) {
  const q = p.connectionQuality;
  if (q === ConnectionQuality.Poor || q === ConnectionQuality.Lost) {
    const lost = q === ConnectionQuality.Lost;
    return (
      <span
        className={cn(
          'absolute right-2 top-2 flex items-center gap-1 rounded-md px-2 py-1 text-meta font-semibold backdrop-blur',
          lost ? 'bg-danger/85 text-white' : 'bg-warning/90 text-bg',
        )}
        data-testid="tile-weak"
      >
        {lost ? <WifiOff className="size-3" /> : <SignalLow className="size-3" />}
        {compact
          ? null
          : isLocal
            ? 'Your connection is weak'
            : lost
              ? 'Reconnecting'
              : 'Weak connection'}
      </span>
    );
  }
  const label = resolutionLabel(height);
  if (!height || height < 700 || compact) return null;
  return (
    <span
      className="absolute right-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white/90 backdrop-blur"
      data-testid="tile-hd"
    >
      {label}
    </span>
  );
}

/** The call timer starts when they pick up, not when it starts ringing. */
function talkingSince(call: Call | undefined): string {
  return ((call && callConnectedAt(call)) ?? new Date()).toISOString();
}

export function useElapsed(since: string) {
  const [, setN] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => setN((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return formatCallDuration(Math.max(0, Math.round((Date.now() - Date.parse(since)) / 1000)));
}

export function ControlButton({
  on,
  label,
  onClick,
  children,
  tone = 'default',
  disabled,
  shortcut,
}: {
  on?: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  /** The keyboard shortcut that presses this button, shown in its tooltip. */
  shortcut?: ShortcutActionId;
}) {
  return (
    <Tooltip content={shortcut ? <ShortcutHint label={label} id={shortcut} /> : label}>
      <button
        onClick={onClick}
        data-shortcut={shortcut}
        aria-label={label}
        aria-pressed={on}
        disabled={disabled}
        className={cn(
          'flex size-11 items-center justify-center rounded-full border transition-[background-color,transform] duration-150 hover:-translate-y-px disabled:opacity-40 [&_svg]:size-5',
          tone === 'danger'
            ? 'w-16 border-transparent bg-danger text-white hover:opacity-90'
            : on === false
              ? 'border-transparent bg-white text-[#111827]'
              : 'border-white/15 bg-white/10 text-white hover:bg-white/20',
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/**
 * The in-call stage: participant grid (screen share takes the main stage), controls, and a
 * minimized pill so the conversation's chat stays usable during the call.
 */
export function CallStage({
  conversations,
  me,
  directory,
  onOpenConversation,
  onOpenRecord,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpenConversation: (conversationId: string) => void;
  /** Opens a call's record (Calls → Recordings & transcripts) for the after-call summary. */
  onOpenRecord?: (recordId: string) => void;
}) {
  const calls = useCalls();
  const features = useFeatures();
  const reduce = useReducedMotion();
  const cur = calls.current;
  const [confirmEnd, setConfirmEnd] = React.useState(false);
  const [chatOpen, setChatOpen] = React.useState(false);
  const [chatSeen, setChatSeen] = React.useState(0);
  const [side, setSide] = React.useState<null | 'people' | 'add' | 'filters'>(null);
  const pad = useNotepad();
  const [layout, setLayout] = React.useState<CallLayout>('grid');
  const [pinned, setPinned] = React.useState<string | null>(null);
  React.useEffect(() => {
    setConfirmEnd(false);
    setChatOpen(false);
    setChatSeen(0);
    setSide(null);
    setPinned(null);
  }, [cur?.call.callId]);
  const chatCount = useCallChatCount(
    cur?.call.conversationId ?? null,
    cur?.call.startedAt ?? new Date().toISOString(),
    me,
  );
  React.useEffect(() => {
    if (chatOpen) setChatSeen(chatCount);
  }, [chatOpen, chatCount]);
  const chatUnread = Math.max(0, chatCount - chatSeen);
  const elapsed = useElapsed(talkingSince(cur?.call));
  const backgrounds = useMemberCallBackground();
  const filters = useFilters();
  const [filterError, setFilterError] = React.useState<string | null>(null);
  useHoldFilters(!!cur, 'call');
  useApplyEffects(cur?.room ?? null, filters, setFilterError);
  const filterStatus = useEffectsStatus(
    cur ? roomCamera(cur.room) : null,
    side === 'filters' && !!cur?.room.localParticipant.isCameraEnabled,
  );
  useCallRecordingController(cur ?? null, me, directory);
  const recView = useCallRecordingView();
  const captions = useLiveCaptions(cur?.room ?? null, {
    enabled: !!calls.config?.captionsEnabled,
    myName: nameOf(me, directory),
    transcribe: calls.transcribeCaption,
    liveTranscript: liveTranscriptOn(recView.state?.record?.session),
  });
  useCallCues(cur);
  useVoiceEffectsInCall(cur?.room ?? null);
  const myVoice = useVoiceEffect(cur?.room ?? null);
  useCallSummaryPrompt(cur?.call.callId ?? null, recView.state?.record ?? null, onOpenRecord);
  // Loads my saved settings, so the noise cancellation level follows my other devices.
  useVoiceEffectPrefs();
  const noise = useCallNoise();
  const fullscreen = useFullscreen();
  // The call screen closes any profile left open underneath (lib/call-screen.ts).
  useAnnounceCallScreen(!!cur && !cur.minimized);
  useReturnToChatAfterCall(
    cur ? { conversationId: cur.call.conversationId, minimized: cur.minimized } : null,
    onOpenConversation,
  );
  if (!cur) return null;
  const { room, call } = cur;
  const conv = conversations.find((c) => c.conversationId === call.conversationId);
  const title = conv ? conversationTitle(conv, me, directory) : 'Call';
  const lp = room.localParticipant;
  const remotes = [...room.remoteParticipants.values()];
  const everyone: Participant[] = [lp, ...remotes];
  const speakers = new Set(room.activeSpeakers.map((s) => s.identity));
  const sharer = everyone.find((p) => screenTrackOf(p));
  const share = sharer ? screenTrackOf(sharer) : null;
  const canEndForAll =
    call.startedBy === me || conv?.myRole === 'owner' || conv?.myRole === 'moderator';
  const ringingCount = call.participants.filter((p) => p.state === 'ringing').length;
  const hands = everyone.filter((p) => handRaisedAt(p)).length;

  const away = awayLabel(call, me, directory);
  const statusLine =
    cur.phase === 'connecting'
      ? 'Connecting…'
      : cur.phase === 'reconnecting'
        ? 'Reconnecting…'
        : remotes.length === 0
          ? ringingCount === 1
            ? ringingLabel(call)
            : ringingCount
              ? `Ringing ${ringingCount} people…`
              : (away ?? 'Waiting for others to join')
          : ((remotes.length === 1 ? away : null) ?? elapsed);

  // Above the call and pop-ups, on every form of the call: minimized, voice and video.
  const recordingBanner = (
    <RecordingConsentBanner
      me={me}
      video={call.media === 'video'}
      onLeave={() => void calls.leave()}
    />
  );
  if (cur.minimized) {
    return (
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="pointer-events-auto fixed bottom-20 right-4 z-[60] flex items-center gap-3 rounded-full border border-border-strong bg-[#0b1220]/95 py-2 pl-4 pr-2 text-white shadow-2xl backdrop-blur md:bottom-6"
        data-testid="call-pill"
      >
        <span className="relative flex size-2.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
          <span className="relative inline-flex size-2.5 rounded-full bg-success" />
        </span>
        <button
          className="min-w-0 text-left"
          onClick={() => calls.setMinimized(false)}
          aria-label="Return to call"
        >
          <p className="max-w-40 truncate text-label">{title}</p>
          <p className="flex items-center gap-1.5 text-meta text-white/70">
            {call.recording || recView.state?.record?.session?.state === 'live' ? (
              <span className="flex items-center gap-1 font-semibold text-[#ff6b6b]">
                <span className="size-1.5 rounded-full bg-[#ff6b6b]" /> REC
              </span>
            ) : null}
            {statusLine}
            {call.lobby?.length ? (
              <span className="font-semibold text-warning">· {call.lobby.length} in lobby</span>
            ) : null}
          </p>
        </button>
        <button
          onClick={() => void calls.toggleMic()}
          aria-label={lp.isMicrophoneEnabled ? 'Mute' : 'Unmute'}
          data-shortcut="call.mute"
          className={cn(
            'flex size-9 items-center justify-center rounded-full',
            lp.isMicrophoneEnabled ? 'bg-white/10 hover:bg-white/20' : 'bg-white text-[#111827]',
          )}
        >
          {lp.isMicrophoneEnabled ? <Mic className="size-4" /> : <MicOff className="size-4" />}
        </button>
        <button
          onClick={() => calls.setMinimized(false)}
          aria-label="Expand call"
          className="flex size-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
        >
          <Maximize2 className="size-4" />
        </button>
        <button
          onClick={() => void calls.leave()}
          aria-label="Leave call"
          data-shortcut="call.leave"
          className="flex size-9 items-center justify-center rounded-full bg-danger hover:opacity-90"
        >
          <PhoneOff className="size-4" />
        </button>
        <RemoteAudio participants={remotes} muted={cur.onHold} />
        {recordingBanner}
      </motion.div>
    );
  }

  // A voice call has its own screen: sound only, phone controls, no camera anywhere.
  const notepadEl = (
    <CallNotepad
      callId={call.callId}
      startedAt={call.startedAt}
      me={me}
      captions={captions}
      captionsEnabled={!!calls.config?.captionsEnabled}
      canTranscribe
    />
  );
  if (call.media === 'audio')
    return (
      <>
        <VoiceCallStage
          cur={cur}
          title={title}
          me={me}
          directory={directory}
          statusLine={statusLine}
          canEndForAll={canEndForAll}
          onMinimize={() => {
            calls.setMinimized(true);
            onOpenConversation(call.conversationId);
          }}
        />
        {recordingBanner}
        {notepadEl}
      </>
    );

  const n = everyone.length;
  // Spotlight and sidebar: the pinned person, else whoever is talking, else the first other.
  const focus =
    everyone.find((p) => p.identity === pinned) ??
    remotes.find((r) => speakers.has(r.identity)) ??
    remotes[0] ??
    lp;
  const pin = (id: string) => {
    setPinned((x) => (x === id ? null : id));
    if (layout === 'grid') setLayout('sidebar');
  };
  const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
  const cols = narrow ? (n <= 2 ? 1 : 2) : n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
      className="pointer-events-auto fixed inset-0 z-[60] flex flex-col bg-[radial-gradient(ellipse_at_top,#16213a,#070b14_70%)] text-white"
      role="dialog"
      aria-label={`Call in ${title}`}
      data-call-surface
      data-testid="call-stage"
      // Photos and names on the call stay plain: a profile would open under the call (PR #264).
      data-no-profile
    >
      <header className="flex items-center gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-h3">{title}</p>
          <p className="flex items-center gap-2 text-meta text-white/70">
            {cur.phase !== 'connected' ? <WifiOff className="size-3.5 text-warning" /> : null}
            <span data-testid="call-status">{statusLine}</span>
            <span aria-hidden>·</span>
            <Users className="size-3.5" /> {n}
            {hands ? (
              <>
                <span aria-hidden>·</span>
                <Hand className="size-3.5 text-warning" /> {hands}
              </>
            ) : null}
          </p>
        </div>
        <VoiceEffectChip room={room} />
        <RecordingBadge call={call} me={me} directory={directory} />
        <CallRecordingChip me={me} />
        <LocalRecordingChips cur={cur} me={me} directory={directory} />
        {cur.onHold ? (
          <span className="rounded-full bg-warning px-2.5 py-1 text-meta font-semibold text-bg">
            On hold
          </span>
        ) : null}
        <QualityBadge quality={lp.connectionQuality} phase={cur.phase} />
        <span className="hidden rounded-full border border-white/15 px-2.5 py-1 text-meta text-white/70 lg:inline">
          Self-hosted media
        </span>
        {remotes.some((r) => cameraTrackOf(r) || screenTrackOf(r)) &&
        typeof document !== 'undefined' &&
        'pictureInPictureEnabled' in document ? (
          <Tooltip content="Picture in picture">
            <button
              onClick={() => void openPictureInPicture(remotes)}
              aria-label="Picture in picture"
              className="rounded-md p-2 text-white/80 hover:bg-white/10"
            >
              <PictureInPicture2 className="size-4" />
            </button>
          </Tooltip>
        ) : null}
        <Tooltip content={fullscreen.on ? 'Exit full screen' : 'Full screen'}>
          <button
            onClick={fullscreen.toggle}
            aria-label={fullscreen.on ? 'Exit full screen' : 'Full screen'}
            className="rounded-md p-2 text-white/80 hover:bg-white/10"
          >
            {fullscreen.on ? <Shrink className="size-4" /> : <Expand className="size-4" />}
          </button>
        </Tooltip>
        <Tooltip content="Back to chat (keep the call going)">
          <button
            onClick={() => {
              calls.setMinimized(true);
              onOpenConversation(call.conversationId);
            }}
            aria-label="Minimize call"
            className="rounded-md p-2 text-white/80 hover:bg-white/10"
          >
            <Minimize2 className="size-4" />
          </button>
        </Tooltip>
      </header>
      {cur.phase === 'reconnecting' ? (
        <div
          role="status"
          data-testid="call-reconnecting"
          className="mx-4 mb-2 flex items-center justify-center gap-2 rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-meta text-[#FCD58A] sm:mx-6"
        >
          <WifiOff className="size-4 animate-pulse motion-reduce:animate-none" />
          Connection lost. Reconnecting you to the call… it carries on for everyone else.
        </div>
      ) : null}

      {cur.error ? (
        <p
          role="alert"
          className="mx-4 rounded-md border border-warning/40 bg-warning/15 px-3 py-2 text-meta text-warning sm:mx-6"
        >
          {cur.error}
        </p>
      ) : null}
      {recordingBanner}
      <LobbyPanel call={call} onDecide={(id, allow) => void calls.decideGuest(id, allow)} />
      <ShareNotice text={cur.shareNotice} />
      <SwitchedNotice cur={cur} me={me} directory={directory} />

      <div
        className={cn(
          'relative flex min-h-0 flex-1 gap-3 p-3 sm:p-4',
          side === 'filters' && 'max-sm:flex-col',
        )}
      >
        {share && sharer ? (
          <>
            <div className="relative min-w-0 flex-[3] overflow-hidden rounded-xl border border-white/10 bg-black">
              <TrackVideo track={share} contain />
              <span
                className="absolute left-3 top-3 flex max-w-[80%] items-center gap-1.5 truncate rounded-md bg-black/60 px-2 py-1 text-meta"
                data-testid="call-share-label"
              >
                {callShareLabel(
                  sharer === lp ? null : sharer.name || nameOf(sharer.identity, directory),
                  shareInfoOf(sharer),
                )}
                {shareInfoOf(sharer)?.sound ? (
                  <span className="text-white/60" aria-label="with sound">
                    · with sound
                  </span>
                ) : null}
              </span>
              {sharer === lp && cur.videoShare ? (
                <VideoShareControls share={cur.videoShare} />
              ) : null}
            </div>
            <div className="hidden w-56 flex-col gap-3 overflow-y-auto md:flex">
              {everyone.map((p) => (
                <div key={p.identity} className="aspect-video shrink-0">
                  <Tile
                    p={p}
                    isLocal={p === lp}
                    speaking={speakers.has(p.identity)}
                    directory={directory}
                    compact
                  />
                </div>
              ))}
            </div>
          </>
        ) : layout !== 'grid' && n > 1 ? (
          <div
            className={cn(
              'relative flex min-h-0 min-w-0 flex-1 gap-3',
              layout === 'speaker' && 'block',
            )}
            data-testid={`call-layout-${layout}`}
          >
            <button
              className="relative h-full min-w-0 flex-[3] text-left"
              style={layout === 'speaker' ? { height: '100%', width: '100%' } : undefined}
              onClick={() => pin(focus.identity)}
              aria-label={`${pinned === focus.identity ? 'Unpin' : 'Pin'} ${focus === lp ? 'yourself' : focus.name || nameOf(focus.identity, directory)}`}
            >
              <Tile
                p={focus}
                isLocal={focus === lp}
                speaking={speakers.has(focus.identity)}
                directory={directory}
              />
            </button>
            {layout === 'sidebar' ? (
              <div className="hidden w-56 flex-col gap-3 overflow-y-auto md:flex">
                {everyone
                  .filter((p) => p !== focus)
                  .map((p) => (
                    <button
                      key={p.identity}
                      className="aspect-video w-full shrink-0 text-left"
                      onClick={() => pin(p.identity)}
                      aria-label={`Pin ${p === lp ? 'yourself' : p.name || nameOf(p.identity, directory)}`}
                    >
                      <Tile
                        p={p}
                        isLocal={p === lp}
                        speaking={speakers.has(p.identity)}
                        directory={directory}
                        compact
                      />
                    </button>
                  ))}
              </div>
            ) : focus !== lp ? (
              <div className="absolute bottom-3 right-3 aspect-video w-48 shadow-2xl">
                <Tile
                  p={lp}
                  isLocal
                  speaking={speakers.has(lp.identity)}
                  directory={directory}
                  compact
                />
              </div>
            ) : null}
          </div>
        ) : (
          <div
            className="grid min-h-0 flex-1 gap-3"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: '1fr' }}
            data-testid="call-layout-grid"
          >
            {everyone.map((p) => (
              <button
                key={p.identity}
                className="h-full min-h-0 w-full text-left"
                onDoubleClick={() => pin(p.identity)}
                aria-label={`${p === lp ? 'You' : p.name || nameOf(p.identity, directory)} (double-click to pin)`}
              >
                <Tile
                  p={p}
                  isLocal={p === lp}
                  speaking={speakers.has(p.identity)}
                  directory={directory}
                />
              </button>
            ))}
          </div>
        )}
        <BurstsOverlay bursts={cur.bursts} me={me} directory={directory} room={room} />
        {side === 'people' ? (
          <div className="absolute inset-3 z-10 sm:static sm:inset-auto">
            <PeoplePanel
              cur={cur}
              me={me}
              directory={directory}
              canModerate={canEndForAll}
              onClose={() => setSide(null)}
              onAdd={() => setSide('add')}
            />
          </div>
        ) : side === 'add' ? (
          <div className="absolute inset-3 z-10 sm:static sm:inset-auto sm:w-80">
            <div className="h-full rounded-xl border border-white/10 bg-[#0b1220]/95 p-3">
              <AddPeoplePanel
                call={call}
                directory={directory}
                me={me}
                onDone={() => setSide(null)}
              />
            </div>
          </div>
        ) : side === 'filters' ? (
          <FiltersDock
            ctl={backgrounds}
            camOn={lp.isCameraEnabled}
            status={filterStatus}
            error={filterError}
            onClose={() => setSide(null)}
          />
        ) : null}
        {remotes.length === 0 && !share ? (
          <CallingOverlay
            call={call}
            me={me}
            directory={directory}
            phase={cur.phase}
            ringing={ringingCount}
            reduce={!!reduce}
          />
        ) : null}
        <CaptionsOverlay state={captions} saved={!!calls.config?.captionsSaved} />
        {chatOpen ? (
          <div className="absolute inset-3 z-10 flex sm:static sm:inset-auto">
            <MemberCallChat
              conversationId={call.conversationId}
              since={call.startedAt}
              me={me}
              directory={directory}
              onClose={() => setChatOpen(false)}
            />
          </div>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center justify-center gap-3 px-4 pb-6 pt-2">
        <ControlButton
          shortcut="call.mute"
          on={lp.isMicrophoneEnabled}
          label={lp.isMicrophoneEnabled ? 'Mute microphone' : 'Unmute microphone'}
          onClick={() => void calls.toggleMic()}
        >
          {lp.isMicrophoneEnabled ? <Mic /> : <MicOff />}
        </ControlButton>
        {cur.can.video || lp.isCameraEnabled ? (
          <ControlButton
            shortcut="call.camera"
            on={lp.isCameraEnabled}
            label={lp.isCameraEnabled ? 'Turn camera off' : 'Turn camera on'}
            onClick={() => void calls.toggleCamera()}
          >
            {lp.isCameraEnabled ? <Video /> : <VideoOff />}
          </ControlButton>
        ) : null}
        {(cur.can.video || lp.isCameraEnabled) && featureShown(features, 'calls.backgrounds') ? (
          <ControlButton
            on={side === 'filters' || wearsFilters(filters.worn) ? true : undefined}
            label="Face filters, beauty and backgrounds"
            onClick={() => setSide((x) => (x === 'filters' ? null : 'filters'))}
          >
            <VenetianMask
              className={cn((side === 'filters' || wearsFilters(filters.worn)) && 'text-accent')}
            />
          </ControlButton>
        ) : null}
        {cur.can.screenShare || lp.isScreenShareEnabled ? (
          <ControlPopover
            label={
              lp.isScreenShareEnabled ? 'Sharing: stop or change' : 'Share screen or play a video'
            }
            on={lp.isScreenShareEnabled}
            testId="share-menu"
            shortcut="call.share"
            width={340}
            icon={lp.isScreenShareEnabled ? <ScreenShareOff /> : <MonitorUp />}
          >
            {(close) => (
              <SharePanel
                cur={cur}
                otherSharer={
                  sharer && sharer !== lp ? sharer.name || nameOf(sharer.identity, directory) : null
                }
                close={close}
              />
            )}
          </ControlPopover>
        ) : null}
        <ControlPopover
          label={`Noise cancellation: ${NOISE_LEVEL_INFO[noise.level].label}`}
          on={noise.level !== 'off'}
          testId="noise-menu"
          width={320}
          icon={<AudioWaveform />}
        >
          {() => <NoiseCancellationPanel />}
        </ControlPopover>
        {featureShown(features, 'calls.voice_effects') ? (
          <ControlPopover
            label="Voice effects"
            on={voiceEffectActive(myVoice)}
            testId="voice-effects"
            width={400}
            icon={<AudioLines className={cn(voiceEffectActive(myVoice) && 'text-[#c4b5fd]')} />}
          >
            {(close) => <VoiceEffectsPanel room={room} close={close} />}
          </ControlPopover>
        ) : null}
        <ControlButton
          shortcut="call.hand"
          label={handRaisedAt(lp) ? 'Lower your hand' : 'Raise your hand'}
          onClick={() => void calls.toggleHand()}
        >
          <Hand className={cn(handRaisedAt(lp) && 'text-warning')} />
        </ControlButton>
        <span className="relative">
          <ControlButton
            on={chatOpen ? true : undefined}
            label={chatOpen ? 'Hide chat' : chatUnread ? `Chat (${chatUnread} new)` : 'Chat'}
            onClick={() => setChatOpen((o) => !o)}
          >
            <MessageSquare className={cn(chatOpen && 'text-accent')} />
          </ControlButton>
          {chatUnread && !chatOpen ? (
            <span
              className="pointer-events-none absolute -right-1 -top-1 flex min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-semibold text-accent-fg"
              data-testid="call-chat-unread"
            >
              {chatUnread}
            </span>
          ) : null}
        </span>
        <ControlButton
          on={side === 'people' ? true : undefined}
          label="People"
          onClick={() => setSide((x) => (x === 'people' ? null : 'people'))}
        >
          <Users />
        </ControlButton>
        <ControlButton
          on={pad.open && pad.tab !== 'transcript' ? true : undefined}
          label="Call notepad (shared and private notes)"
          onClick={() => notepad.toggle(pad.tab === 'private' ? 'private' : 'shared')}
        >
          <NotebookPen />
        </ControlButton>
        <ControlButton
          on={pad.open && pad.tab === 'transcript' ? true : undefined}
          label="Live transcript"
          onClick={() => notepad.toggle('transcript')}
        >
          <ScrollText />
        </ControlButton>
        {featureShown(features, 'calls.add_people') ? (
          <ControlButton
            on={side === 'add' ? true : undefined}
            label="Add people"
            onClick={() => setSide((x) => (x === 'add' ? null : 'add'))}
          >
            <UserPlus />
          </ControlButton>
        ) : null}
        <ControlPopover label="Reactions" icon={<Smile />} width={240}>
          {(close) => (
            <ReactionsPicker
              onPick={(e) => {
                calls.sendReaction(e);
                close();
              }}
            />
          )}
        </ControlPopover>
        {recordShown(features) || call.recording || recView.state?.record?.session ? (
          <ControlPopover
            label="Record"
            on={!!call.recording || !!cur.localRec || !!recView.state?.record?.session}
            testId="video-record"
            icon={
              call.recording || cur.localRec || recView.state?.record?.session ? (
                <CircleStop className="text-[#ff6b6b]" />
              ) : (
                <Circle className="fill-[#ff6b6b] text-[#ff6b6b]" />
              )
            }
          >
            {(close) => <RecordPanel me={me} cur={cur} video close={close} />}
          </ControlPopover>
        ) : null}
        <ControlPopover label="Layout" icon={<LayoutGrid />} width={340}>
          {(close) => (
            <LayoutPicker
              layout={layout}
              onChange={(l) => {
                setLayout(l);
                if (l === 'grid') setPinned(null);
                close();
              }}
            />
          )}
        </ControlPopover>
        {calls.config?.captionsEnabled ? <CaptionsButton state={captions} /> : null}
        <CallDeviceSettings room={cur.room} backgrounds={backgrounds} />
        <ControlPopover label="More" icon={<MoreHorizontal />} width={280}>
          {(close) => <VideoMoreMenu cur={cur} close={close} />}
        </ControlPopover>
        <ControlButton
          tone="danger"
          label="Leave call"
          shortcut="call.leave"
          onClick={() => void calls.leave()}
        >
          <PhoneOff />
        </ControlButton>
        {canEndForAll && remotes.length > 0 ? (
          confirmEnd ? (
            <Button size="sm" variant="danger" onClick={() => void calls.endForAll()}>
              End for everyone?
            </Button>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              className="text-white/80 hover:bg-white/10 hover:text-white"
              onClick={() => setConfirmEnd(true)}
            >
              End for all
            </Button>
          )
        ) : null}
      </footer>
      <RemoteAudio participants={remotes} muted={cur.onHold} />
      {notepadEl}
    </motion.div>
  );
}

/**
 * A call on the organization's Jitsi Meet server, inside SampConnect. Jitsi (branded as
 * SampConnect with the organization's logo and colours) draws the call; around it SampConnect
 * keeps the title, the lobby for outside guests, the conversation's chat, minimize, leave and
 * end for everyone. Minimizing hides the frame without unloading it, so the call goes on.
 */
export function JitsiCallStage({
  conversations,
  me,
  directory,
  onOpenConversation,
}: {
  conversations: Conversation[];
  me: string;
  directory: Map<string, DirectoryEntry>;
  onOpenConversation: (conversationId: string) => void;
}) {
  const calls = useCalls();
  const reduce = useReducedMotion();
  const j = calls.jitsi;
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = React.useState(false);
  const [chatOpen, setChatOpen] = React.useState(false);
  const [confirmEnd, setConfirmEnd] = React.useState(false);
  const elapsed = useElapsed(talkingSince(j?.call));
  const url = j?.join.url ?? null;
  const voice = useJitsiVoice(frame, url);
  const [voiceOpen, setVoiceOpen] = React.useState(false);
  const backgrounds = useMemberCallBackground();
  const camera = useJitsiCamera(frame, url, backgrounds);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const features = useFeatures();
  // Loads my saved settings, so the noise cancellation level follows my other devices.
  useVoiceEffectPrefs();
  const myVoice = voice.control.state;
  const leaveRef = React.useRef(calls.leave);
  leaveRef.current = calls.leave;

  React.useEffect(() => {
    setLoaded(false);
    setChatOpen(false);
    setVoiceOpen(false);
    setFiltersOpen(false);
    setConfirmEnd(false);
  }, [url]);

  // The Jitsi page talks to us over postMessage: answer its handshake, and leave the call
  // when the person presses Jitsi's own hang-up button.
  React.useEffect(() => {
    if (!url) return;
    const origin = new URL(url).origin;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const { reply, event } = readJitsiMessage(e.data);
      if (reply) frame.current?.contentWindow?.postMessage(reply, origin);
      if (isJitsiLeftEvent(event)) void leaveRef.current();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [url]);

  useAnnounceCallScreen(!!j && !j.minimized);
  useReturnToChatAfterCall(
    j ? { conversationId: j.call.conversationId, minimized: j.minimized } : null,
    onOpenConversation,
  );
  if (!j) return null;
  const { call } = j;
  const conv = conversations.find((c) => c.conversationId === call.conversationId);
  const title = conv ? conversationTitle(conv, me, directory) : 'Call';
  const inRoom =
    joinedOf(call).length + (call.guests ?? []).filter((g) => g.state === 'joined').length;
  const ringing = call.participants.filter((p) => p.state === 'ringing').length;
  const canEndForAll =
    call.startedBy === me || conv?.myRole === 'owner' || conv?.myRole === 'moderator';
  const statusLine = !loaded
    ? 'Connecting…'
    : inRoom <= 1 && ringing
      ? `Ringing ${ringing} ${ringing === 1 ? 'person' : 'people'}…`
      : elapsed;

  return (
    <>
      {j.minimized ? (
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="pointer-events-auto fixed bottom-20 right-4 z-[60] flex items-center gap-3 rounded-full border border-border-strong bg-[#0b1220]/95 py-2 pl-4 pr-2 text-white shadow-2xl backdrop-blur md:bottom-6"
          data-testid="call-pill"
        >
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-success" />
          </span>
          <button
            className="min-w-0 text-left"
            onClick={() => calls.setMinimized(false)}
            aria-label="Return to call"
          >
            <p className="max-w-40 truncate text-label">{title}</p>
            <p className="text-meta text-white/70">
              {statusLine}
              {call.lobby?.length ? (
                <span className="font-semibold text-warning"> · {call.lobby.length} in lobby</span>
              ) : null}
            </p>
          </button>
          <button
            onClick={() => calls.setMinimized(false)}
            aria-label="Expand call"
            className="flex size-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
          >
            <Maximize2 className="size-4" />
          </button>
          <button
            onClick={() => void calls.leave()}
            aria-label="Leave call"
            data-shortcut="call.leave"
            className="flex size-9 items-center justify-center rounded-full bg-danger hover:opacity-90"
          >
            <PhoneOff className="size-4" />
          </button>
        </motion.div>
      ) : null}
      <div
        className={cn(
          'pointer-events-auto fixed inset-0 z-[60] flex flex-col bg-[#080F1F] text-white',
          // Hidden, not unmounted: the frame keeps the call (and its audio) going.
          j.minimized && 'pointer-events-none invisible',
        )}
        role="dialog"
        aria-label={`Call in ${title}`}
        aria-hidden={j.minimized || undefined}
        data-call-surface
        data-testid="jitsi-call-stage"
        data-no-profile
      >
        <header className="flex items-center gap-3 px-4 py-2.5 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-h3">{title}</p>
            <p className="flex items-center gap-2 text-meta text-white/70">
              <span data-testid="call-status">{statusLine}</span>
              <span aria-hidden>·</span>
              <Users className="size-3.5" /> {Math.max(inRoom, 1)}
            </p>
          </div>
          <span className="hidden rounded-full border border-white/15 px-2.5 py-1 text-meta text-white/70 sm:inline">
            Jitsi Meet · your own server
          </span>
          {call.media !== 'audio' ? (
            <Tooltip content="Opens a player tab. Then press Share screen in the call, pick that tab and keep “Also share tab audio” on. Jitsi’s More menu also has Share video for YouTube links.">
              <a
                href="/play"
                target="_blank"
                rel="noopener"
                className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-meta text-white/85 hover:bg-white/10"
                data-testid="jitsi-play-video"
              >
                <Film className="size-4" />
                <span className="hidden md:inline">Play a video</span>
              </a>
            </Tooltip>
          ) : null}
          {call.media !== 'audio' && featureShown(features, 'calls.backgrounds') ? (
            <Tooltip content="Face filters, beauty and backgrounds">
              <button
                onClick={() => setFiltersOpen((o) => !o)}
                aria-label="Face filters, beauty and backgrounds"
                aria-expanded={filtersOpen}
                className={cn(
                  'rounded-md p-2 text-white/80 hover:bg-white/10',
                  filtersOpen && 'bg-white/10 text-white',
                )}
                data-testid="jitsi-filters"
              >
                <VenetianMask className="size-4" />
              </button>
            </Tooltip>
          ) : null}
          <Tooltip content="Voice effects and noise cancellation">
            <button
              onClick={() => setVoiceOpen((o) => !o)}
              aria-label="Voice effects and noise cancellation"
              aria-expanded={voiceOpen}
              className={cn(
                'flex max-w-44 items-center gap-1.5 rounded-md p-2 text-white/80 hover:bg-white/10',
                voiceOpen && 'bg-white/10 text-white',
                voiceEffectActive(myVoice) && 'bg-[#7c3aed] text-white hover:bg-[#6d28d9]',
              )}
              data-testid="jitsi-voice"
            >
              <AudioLines className="size-4 shrink-0" />
              {voiceEffectActive(myVoice) ? (
                <span className="truncate text-meta font-semibold">{myVoice.label}</span>
              ) : null}
            </button>
          </Tooltip>
          <Tooltip content={chatOpen ? 'Hide chat' : 'Chat with the conversation'}>
            <button
              onClick={() => setChatOpen((o) => !o)}
              aria-label={chatOpen ? 'Hide chat' : 'Chat'}
              className={cn(
                'rounded-md p-2 text-white/80 hover:bg-white/10',
                chatOpen && 'bg-white/10 text-white',
              )}
            >
              <MessageSquare className="size-4" />
            </button>
          </Tooltip>
          <Tooltip content="Back to chat (keep the call going)">
            <button
              onClick={() => {
                calls.setMinimized(true);
                onOpenConversation(call.conversationId);
              }}
              aria-label="Minimize call"
              className="rounded-md p-2 text-white/80 hover:bg-white/10"
            >
              <Minimize2 className="size-4" />
            </button>
          </Tooltip>
          {canEndForAll ? (
            confirmEnd ? (
              <Button
                size="sm"
                className="bg-danger text-white hover:bg-danger/90"
                onClick={() => void calls.endForAll()}
              >
                End for everyone?
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                className="text-white/80 hover:bg-white/10 hover:text-white"
                onClick={() => setConfirmEnd(true)}
              >
                End for all
              </Button>
            )
          ) : null}
          <Button
            size="sm"
            className="bg-danger text-white hover:bg-danger/90"
            onClick={() => void calls.leave()}
            data-shortcut="call.leave"
          >
            <PhoneOff /> Leave
          </Button>
        </header>
        <LobbyPanel call={call} onDecide={(id, allow) => void calls.decideGuest(id, allow)} />
        <div
          className={cn(
            'relative flex min-h-0 flex-1 gap-3 p-2 sm:p-3',
            filtersOpen && 'max-sm:flex-col',
          )}
        >
          <div className="relative min-w-0 flex-1 overflow-hidden rounded-xl border border-white/10 bg-black">
            {!loaded ? (
              <p className="absolute inset-0 flex items-center justify-center text-meta text-white/60">
                Connecting to your call server…
              </p>
            ) : null}
            <iframe
              ref={frame}
              key={url}
              src={url ?? undefined}
              title={`Call in ${title}`}
              onLoad={() => setLoaded(true)}
              allow="camera; microphone; display-capture; fullscreen; autoplay; clipboard-write; speaker-selection"
              allowFullScreen
              referrerPolicy="no-referrer"
              className="absolute inset-0 size-full border-0"
              data-testid="jitsi-frame"
            />
          </div>
          {filtersOpen ? (
            <FiltersDock
              ctl={backgrounds}
              camOn={camera.on}
              status={camera.status}
              error={jitsiCameraNote(camera, loaded)}
              onClose={() => setFiltersOpen(false)}
            />
          ) : null}
          {voiceOpen ? (
            <div
              className="absolute right-3 top-3 z-20 max-h-[calc(100%-1.5rem)] w-[min(420px,calc(100%-1.5rem))] space-y-3 overflow-y-auto rounded-2xl border border-white/15 bg-[#0d1424]/95 p-3 shadow-2xl backdrop-blur"
              role="dialog"
              aria-label="Voice effects and noise cancellation"
            >
              {/* The panel's colours are made for a dark surface. */}
              <div className="rounded-xl border border-white/10" data-theme="midnight-executive">
                <NoiseCancellationPanel />
              </div>
              {!voice.ready ? (
                <p className="rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-meta text-[#FCD58A]">
                  {loaded
                    ? 'This Jitsi server doesn’t have SampConnect’s voice tools yet, so High works like Standard and voice effects are off. Your administrator can update the jitsi-web image.'
                    : 'Voice tools start when the call has connected.'}
                </p>
              ) : voice.error && !myVoice.error ? (
                <p className="rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-meta text-[#FCD58A]">
                  High noise cancellation couldn’t start in this call. Your microphone works as
                  usual.
                </p>
              ) : null}
              {voice.ready && featureShown(features, 'calls.voice_effects') ? (
                <VoicesPanel control={voice.control} close={() => setVoiceOpen(false)} />
              ) : null}
            </div>
          ) : null}
          {chatOpen ? (
            <div className="absolute inset-3 z-10 flex sm:static sm:inset-auto">
              <MemberCallChat
                conversationId={call.conversationId}
                since={call.startedAt}
                me={me}
                directory={directory}
                onClose={() => setChatOpen(false)}
              />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}

/**
 * External guests waiting to be let in. Everyone in the call sees it and anyone can decide;
 * the first answer wins and the list updates for everyone.
 */
export function LobbyPanel({
  call,
  onDecide,
}: {
  call: Call;
  onDecide: (guestId: string, allow: boolean) => void;
}) {
  const waiting = call.lobby ?? [];
  const [busy, setBusy] = React.useState<string | null>(null);
  if (!waiting.length) return null;
  return (
    <section
      className="mx-4 rounded-xl border border-warning/35 bg-[#2a2210]/85 px-3 py-2.5 backdrop-blur sm:mx-6"
      aria-live="polite"
      aria-label="Lobby"
      data-testid="call-lobby"
    >
      <p className="mb-1.5 flex items-center gap-1.5 text-meta font-semibold text-warning">
        <DoorOpen className="size-3.5" />
        {waiting.length === 1
          ? '1 guest is waiting in the lobby'
          : `${waiting.length} guests are waiting in the lobby`}
      </p>
      <ul className="space-y-1.5">
        {waiting.map((g) => (
          <li key={g.guestId} className="flex flex-wrap items-center gap-2">
            <Avatar name={g.name} size="xs" />
            <span className="min-w-0 flex-1 truncate text-label">
              {g.name}{' '}
              <span className="font-normal text-white/60">
                · {g.email} · guest from outside your organization
              </span>
            </span>
            <Button
              size="sm"
              className="bg-success text-bg hover:bg-success/90"
              loading={busy === g.guestId}
              onClick={() => {
                setBusy(g.guestId);
                onDecide(g.guestId, true);
              }}
            >
              <Check /> Admit
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-white/80 hover:bg-white/10 hover:text-white"
              disabled={busy === g.guestId}
              onClick={() => {
                setBusy(g.guestId);
                onDecide(g.guestId, false);
              }}
            >
              <X /> Deny
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Shown to everyone in the call while it is being recorded (consent indicator), with who
 * started it. Announced to screen readers when it changes.
 */
export function RecordingBadge({
  call,
  me,
  directory,
}: {
  call: Call;
  me: string;
  directory: Map<string, DirectoryEntry>;
}) {
  // The call-records REC chip already shows a recording it runs on the server recorder.
  const recordOn = !!useCallRecordingView().state?.record?.session;
  const rec = recordOn ? null : call.recording;
  const elapsed = useElapsed(rec?.startedAt ?? new Date().toISOString());
  return (
    <span aria-live="polite" className="contents">
      {rec ? (
        <span
          data-testid="recording-indicator"
          className="flex items-center gap-2 rounded-full border border-[#ff6b6b]/50 bg-[#ff6b6b]/15 px-3 py-1 text-meta font-semibold text-[#ffb4b4]"
        >
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#ff6b6b] opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-[#ff6b6b]" />
          </span>
          {rec.status === 'stopping'
            ? 'Saving recording…'
            : rec.status === 'starting'
              ? 'Starting recording…'
              : `Recording · ${elapsed}`}
          <span className="hidden font-normal text-white/70 md:inline">
            by {rec.startedBy === me ? 'you' : nameOf(rec.startedBy, directory).split(' ')[0]}
          </span>
        </span>
      ) : null}
    </span>
  );
}

/** Call card rendered in place of a bubble for system messages carrying `metadata.call`. */
export function CallCard({
  message,
  me,
  directory,
  offline,
}: {
  message: LocalMessage;
  me: string;
  directory: Map<string, DirectoryEntry>;
  offline: boolean;
}) {
  const calls = useCalls();
  const meta = message.metadata?.call as CallSystemMetadata | undefined;
  if (!meta) return null;
  const media = meta.media === 'video' ? 'Video' : 'Voice';
  const live = calls.live.get(message.conversationId);
  const isLive = meta.status === 'started' && live?.callId === meta.callId;
  const inIt = calls.inCall?.callId === meta.callId;
  const starter = meta.startedBy === me ? 'You' : nameOf(meta.startedBy, directory).split(' ')[0];
  const Icon =
    meta.status === 'missed' || meta.status === 'declined'
      ? PhoneMissed
      : meta.media === 'video'
        ? Video
        : Phone;
  const title =
    meta.status === 'started'
      ? isLive
        ? `${media} call in progress`
        : `${media} call`
      : meta.status === 'ended'
        ? `${media} call ended`
        : meta.status === 'declined'
          ? `${media} call declined`
          : `Missed ${media.toLowerCase()} call`;
  const detail =
    meta.status === 'ended'
      ? `${formatCallDuration(meta.durationSec ?? 0)} · ${meta.participantIds.length} people`
      : meta.status === 'started'
        ? `${starter} started a call at ${formatTime(meta.startedAt)}`
        : `${starter} called at ${formatTime(meta.startedAt)}`;
  return (
    <div className="my-3 flex justify-center" data-testid="call-card">
      <div
        className={cn(
          'flex w-full max-w-md items-center gap-3 rounded-xl border px-4 py-3 shadow-sm',
          isLive ? 'border-success/40 bg-success/10' : 'border-border bg-surface',
        )}
      >
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-full',
            isLive
              ? 'bg-success text-bg'
              : meta.status === 'missed' || meta.status === 'declined'
                ? 'bg-danger/15 text-danger'
                : 'bg-accent-soft text-accent',
          )}
        >
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-label text-text">{title}</p>
          <p className="truncate text-meta text-text-subtle">{detail}</p>
        </div>
        {meta.status === 'ended' ? (
          <MinutesButton callId={meta.callId} me={me} directory={directory} />
        ) : null}
        {isLive && !inIt ? (
          <Button
            size="sm"
            onClick={() => void calls.join(meta.callId)}
            disabled={offline}
            className="bg-success text-bg hover:bg-success/90"
          >
            Join
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Start/join failures (blocked camera, media server down, call already ended). */
/**
 * Sounds around a call: the soft "calling" tone while the other side rings, a chime when the
 * first person joins, and a closing tone when the call ends for me.
 */
export function useCallCues(cur: ReturnType<typeof useCalls>['current']) {
  const { prefs } = useCallSounds();
  const { outcome } = useCalls();
  const [ringbackOff] = useRingbackMuted();
  const remotes = cur ? cur.room.remoteParticipants.size : 0;
  const ringing = cur ? cur.call.participants.some((p) => p.state === 'ringing') : false;
  const waiting = !!cur && cur.phase === 'connected' && remotes === 0 && ringing && prefs.ringback;
  useLoopingSound(waiting && !ringbackOff ? prefs.ringbackTone : null, {
    volume: Math.round(prefs.volume * 0.6),
  });
  const callId = cur?.call.callId ?? null;
  const prev = React.useRef<{ callId: string | null; remotes: number }>({
    callId: null,
    remotes: 0,
  });
  React.useEffect(() => {
    const p = prev.current;
    if (callId && p.callId === callId && p.remotes === 0 && remotes > 0)
      playOnce('connected', prefs.volume);
    // Unanswered or failed: the status screen speaks instead (no sounds on top of it).
    if (!callId && p.callId && !outcome && prefs.endSound !== 'none')
      playOnce(prefs.endSound, prefs.volume);
    prev.current = { callId, remotes };
  }, [callId, remotes, prefs.volume, prefs.endSound, outcome]);
}

export function useFullscreen() {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    const f = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  return {
    on,
    toggle: () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else void document.documentElement.requestFullscreen?.().catch(() => undefined);
    },
  };
}

/** Floats the presenter's screen (or the first camera) in a system picture-in-picture window. */
async function openPictureInPicture(remotes: Participant[]) {
  const track =
    remotes.map((r) => screenTrackOf(r)).find(Boolean) ??
    remotes.map((r) => cameraTrackOf(r)).find(Boolean);
  if (!track) return;
  if (document.pictureInPictureElement) {
    await document.exitPictureInPicture().catch(() => undefined);
    return;
  }
  const el = track.attach() as HTMLVideoElement;
  el.muted = true;
  el.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.appendChild(el);
  el.addEventListener('leavepictureinpicture', () => {
    track.detach(el);
    el.remove();
  });
  try {
    await el.play();
    await el.requestPictureInPicture();
  } catch {
    track.detach(el);
    el.remove();
  }
}

export function QualityBadge({
  quality,
  phase,
}: {
  quality: ConnectionQuality;
  phase: 'connecting' | 'connected' | 'reconnecting';
}) {
  if (phase !== 'connected') return null;
  const [Icon, label, tone] =
    quality === ConnectionQuality.Excellent
      ? [Signal, 'Excellent connection', 'text-success']
      : quality === ConnectionQuality.Good
        ? [SignalMedium, 'Good connection', 'text-success']
        : quality === ConnectionQuality.Poor
          ? [SignalLow, 'Weak connection', 'text-warning']
          : quality === ConnectionQuality.Lost
            ? [WifiOff, 'Connection lost', 'text-danger']
            : [Signal, 'Checking connection', 'text-white/60'];
  return (
    <Tooltip content={label}>
      <span
        className={cn(
          'inline-flex items-center gap-1 rounded-full border border-white/15 px-2 py-1 text-meta',
          tone,
        )}
        data-testid="call-quality"
        aria-label={label}
      >
        <Icon className="size-3.5" />
        <span className="hidden text-white/75 md:inline">{label.split(' ')[0]}</span>
      </span>
    </Tooltip>
  );
}

/** While nobody else is in yet: who you're calling, with a pulse, and the call's state. */
/**
 * What the caller sees while the other side rings (docs/call-status.md): a large animated
 * photo, the name, "Calling…" until one of their devices confirms it rings, then "Ringing…",
 * how long it has been ringing, and a switch for the ringback tone. Cancel is the red button
 * below. Rings calm down when the person asked for reduced motion.
 */
function CallingOverlay({
  call,
  me,
  directory,
  phase,
  ringing,
  reduce,
}: {
  call: Call;
  me: string;
  directory: Map<string, DirectoryEntry>;
  phase: 'connecting' | 'connected' | 'reconnecting';
  ringing: number;
  reduce: boolean;
}) {
  const elapsed = useElapsed(call.startedAt);
  const others = call.participants.filter((p) => p.userId !== me);
  const first = others[0];
  const rang = others.some((p) => p.state === 'ringing' && p.rang);
  const label =
    phase !== 'connected'
      ? outgoingCallLabel(phase)
      : ringing
        ? ringingLabel(call)
        : (awayLabel(call, me, directory) ?? 'Waiting for others…');
  if (!first) return null;
  const name =
    others.length === 1
      ? nameOf(first.userId, directory)
      : `${nameOf(first.userId, directory)} and ${others.length - 1} more`;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-[1] flex flex-col items-center justify-center gap-4 overflow-hidden bg-[#070b14]/80 backdrop-blur-sm"
      data-testid="calling-overlay"
    >
      {/* Soft moving glow behind the photo. */}
      <motion.div
        aria-hidden
        className="absolute size-[42rem] rounded-full opacity-40 blur-3xl"
        style={{
          background:
            'conic-gradient(from 0deg, rgba(16,185,129,0.55), rgba(59,130,246,0.45), rgba(245,184,61,0.35), rgba(16,185,129,0.55))',
        }}
        animate={reduce ? undefined : { rotate: 360 }}
        transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
      />
      <div className="relative grid place-items-center">
        {!reduce
          ? [0, 1, 2].map((i) => (
              <motion.span
                key={i}
                className="absolute size-36 rounded-full border-2 border-emerald-300/50"
                initial={{ scale: 1, opacity: 0.7 }}
                animate={{ scale: rang ? 2.1 : 1.6, opacity: 0 }}
                transition={{
                  duration: rang ? 2.2 : 1.6,
                  repeat: Infinity,
                  delay: i * 0.7,
                  ease: 'easeOut',
                }}
              />
            ))
          : null}
        <motion.div
          animate={reduce ? undefined : { scale: [1, 1.04, 1] }}
          transition={{ duration: 2.4, repeat: Infinity }}
          className="grid size-36 place-items-center rounded-full ring-4 ring-white/15"
        >
          <Avatar
            name={name}
            src={avatarOf(first.userId, directory)}
            size="lg"
            className="scale-[2.55]"
          />
        </motion.div>
      </div>
      <p className="relative mt-6 font-display text-h1">{name}</p>
      <p
        className="relative flex items-center gap-2 text-body text-white/80"
        data-testid="calling-status"
        aria-live="polite"
      >
        <span>{label}</span>
        {phase === 'connected' && ringing ? (
          <span className="tabular-nums text-white/55">· {elapsed}</span>
        ) : null}
      </p>
      <p className="relative text-meta text-white/50">
        {call.media === 'video' ? 'SampConnect video call' : 'SampConnect voice call'}
      </p>
      {phase === 'connected' && ringing ? <RingbackToggle /> : null}
    </div>
  );
}

export function CallErrorToast() {
  const calls = useCalls();
  React.useEffect(() => {
    if (!calls.error) return;
    const t = setTimeout(() => calls.clearError(), 20000);
    return () => clearTimeout(t);
  }, [calls]);
  return (
    <AnimatePresence>
      {calls.error ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          role="alert"
          className="fixed bottom-20 left-1/2 z-[90] w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 rounded-lg border border-danger/40 bg-surface px-4 py-3 text-label font-normal text-text shadow-xl md:bottom-6"
        >
          <p>{calls.error}</p>
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => calls.clearError()}>
              Dismiss
            </Button>
            {calls.error.includes('Test calls') ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  calls.clearError();
                  window.dispatchEvent(new CustomEvent('sampconnect:open-call-test'));
                }}
              >
                Test calls
              </Button>
            ) : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * After a call that kept notes, a transcript or a recording: one quiet pop-up (it closes by
 * itself) that opens the call's summary in Calls → Recordings & transcripts.
 */
function useCallSummaryPrompt(
  callId: string | null,
  record: CallRecord | null,
  onOpenRecord?: (recordId: string) => void,
) {
  const { toast } = useToast();
  const last = React.useRef<{ callId: string; record: CallRecord | null } | null>(null);
  const open = React.useRef(onOpenRecord);
  open.current = onOpenRecord;
  React.useEffect(() => {
    const was = last.current;
    if (callId) {
      last.current = { callId, record: record ?? (was?.callId === callId ? was.record : null) };
      return;
    }
    last.current = null;
    const r = was?.record;
    if (!r || !open.current) return;
    const kept =
      r.notesCount > 0 || !!r.session || r.files.length > 0 || r.transcript.status !== 'off';
    if (!kept) return;
    toast({
      title: 'Call documentation saved',
      description: 'Notes, transcript and recording are in Calls → Recordings & transcripts.',
      tone: 'success',
      durationMs: 8000,
      action: { label: 'Open summary', onClick: () => open.current?.(r.recordId) },
    });
  }, [callId, record, toast]);
}

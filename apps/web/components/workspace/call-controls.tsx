'use client';
import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AudioLines,
  AudioWaveform,
  Circle,
  CircleStop,
  Download,
  Expand,
  Grid3x3,
  Hand,
  LayoutGrid,
  LayoutPanelLeft,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorPlay,
  MoreHorizontal,
  Pause,
  PhoneCall,
  PhoneOff,
  Play,
  Search,
  Shrink,
  Smile,
  Square,
  UserMinus,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  NotebookPen,
  ScrollText,
} from 'lucide-react';
import type { Participant } from 'livekit-client';
import type { ShortcutActionId } from '@sampledge/contracts';
import {
  CALL_INVITE_MAX,
  CALL_LAYOUTS,
  CALL_LAYOUT_LABEL,
  CALL_REACTIONS,
  DTMF_KEYS,
  DTMF_LETTERS,
  type Call,
  type CallLayout,
  type Conversation,
  NOISE_LEVEL_INFO,
} from '@sampledge/contracts';
import { Avatar, Button, Tooltip, cn } from '@sampledge/ui';
import {
  handRaisedAt,
  onHoldSince,
  recordingLocally,
  useCalls,
  type CallBurst,
  type CurrentCall,
} from '@/lib/calls';
import { localRecordingSupported } from '@/lib/call-extras';
import { useRingbackMuted } from '@/lib/call-announcer';
import { useCallSounds } from '@/lib/call-sounds';
import type { DirectoryEntry } from '@/lib/engine';
import { useMemberCallBackground } from '@/lib/call-backgrounds';
import { avatarOf, nameOf } from './helpers';
import { MemberCallChat } from './call-chat';
import {
  CallRecordingChip,
  RecordOptions,
  RecordingConsentBanner,
  useCallRecordingView,
} from './call-recording';
import { CallDeviceSettings } from './call-devices';
import { VoiceEffectChip, VoiceEffectsPanel } from './call-voice-effects';
import {
  useCallNoise,
  useVoiceEffect,
  voiceEffectActive,
  voiceEffectOf,
} from '@/lib/voice-changer';
import { notepad, useNotepad } from '@/lib/call-notepad';
import { NoiseCancellationPanel } from './call-noise';
import {
  ControlButton,
  LobbyPanel,
  QualityBadge,
  RecordingBadge,
  RemoteAudio,
  useFullscreen,
} from './calls';

type Directory = Map<string, DirectoryEntry>;

const who = (p: Participant, me: string, directory: Directory) =>
  p.identity === me ? 'You' : p.name || nameOf(p.identity, directory);

/** A small panel above a control button (closes on Escape or a click outside). */
export function ControlPopover({
  label,
  icon,
  on,
  children,
  width = 320,
  testId,
  shortcut,
}: {
  label: string;
  icon: React.ReactNode;
  on?: boolean;
  children: (close: () => void) => React.ReactNode;
  width?: number;
  testId?: string;
  shortcut?: ShortcutActionId;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLSpanElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <span className="relative" ref={ref}>
      <ControlButton
        on={open || on ? true : undefined}
        label={label}
        shortcut={shortcut}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
      </ControlButton>
      {open ? (
        <div
          role="dialog"
          aria-label={label}
          data-testid={testId}
          style={{ width: `min(${width}px, calc(100vw - 2rem))` }}
          className="absolute bottom-14 left-1/2 z-30 max-h-[min(560px,calc(100vh-8rem))] -translate-x-1/2 overflow-y-auto rounded-2xl border border-white/15 bg-[#0d1424]/95 p-3 text-left text-white shadow-2xl backdrop-blur"
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </span>
  );
}

/** Phone-style keypad. Each key plays its tone here and for everyone in the call. */
export function Keypad({ onKey }: { onKey: (k: string) => void }) {
  const [typed, setTyped] = React.useState('');
  React.useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((DTMF_KEYS as readonly string[]).includes(e.key)) {
        onKey(e.key);
        setTyped((t) => (t + e.key).slice(-24));
      }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [onKey]);
  return (
    <div data-testid="call-keypad">
      <p
        className="mb-2 h-9 truncate text-center font-display text-h2 tracking-[0.2em] text-white"
        aria-live="polite"
      >
        {typed || <span className="text-meta tracking-normal text-white/50">Tap a key</span>}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {DTMF_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => {
              onKey(k);
              setTyped((t) => (t + k).slice(-24));
            }}
            aria-label={`Key ${k}`}
            className="flex h-14 flex-col items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20 active:scale-95"
          >
            <span className="font-display text-h3 leading-none">{k}</span>
            <span className="h-3 text-[9px] font-semibold tracking-widest text-white/55">
              {DTMF_LETTERS[k]}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-center text-[11px] text-white/50">
        Everyone in the call hears the tones and sees the keys.
      </p>
    </div>
  );
}

/** Pick people to ring into the call. Searches everyone you can reach. */
export function AddPeoplePanel({
  call,
  directory,
  me,
  onDone,
}: {
  call: Call;
  directory: Directory;
  me: string;
  onDone: () => void;
}) {
  const calls = useCalls();
  const [q, setQ] = React.useState('');
  const [picked, setPicked] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);
  const inCall = new Map(call.participants.map((p) => [p.userId, p.state]));
  const people = [...directory.values()]
    .filter((d) => d.userId !== me)
    .filter((d) => !q || d.displayName.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .slice(0, 60);
  const ring = async () => {
    setBusy(true);
    const ok = await calls.invite(picked);
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <div className="space-y-2" data-testid="add-people">
      <div className="flex items-center justify-between">
        <p className="text-label">Add people to this call</p>
        <button
          aria-label="Close"
          onClick={onDone}
          className="rounded-sm p-1 text-white/60 hover:bg-white/10"
        >
          <X className="size-4" />
        </button>
      </div>
      <label className="flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-black/30 px-2">
        <Search className="size-4 text-white/50" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search people"
          aria-label="Search people"
          className="min-w-0 flex-1 bg-transparent text-body text-white outline-none placeholder:text-white/40"
        />
      </label>
      <ul className="max-h-64 space-y-0.5 overflow-y-auto">
        {people.map((d) => {
          const state = inCall.get(d.userId);
          const busyHere = state === 'joined' || state === 'ringing';
          const on = picked.includes(d.userId);
          return (
            <li key={d.userId}>
              <button
                type="button"
                disabled={busyHere}
                onClick={() =>
                  setPicked((p) =>
                    on
                      ? p.filter((x) => x !== d.userId)
                      : p.length < CALL_INVITE_MAX
                        ? [...p, d.userId]
                        : p,
                  )
                }
                aria-pressed={on}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/10 disabled:opacity-50',
                  on && 'bg-success/20',
                )}
              >
                <Avatar
                  name={d.displayName}
                  src={avatarOf(d.userId, directory)}
                  size="sm"
                  userId={d.userId}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label">{d.displayName}</span>
                  {d.title ? (
                    <span className="block truncate text-[11px] text-white/50">{d.title}</span>
                  ) : null}
                </span>
                <span className="text-[11px] text-white/60">
                  {state === 'joined'
                    ? 'In the call'
                    : state === 'ringing'
                      ? 'Ringing…'
                      : on
                        ? '✓'
                        : ''}
                </span>
              </button>
            </li>
          );
        })}
        {!people.length ? (
          <li className="px-2 py-4 text-center text-meta text-white/50">Nobody matches</li>
        ) : null}
      </ul>
      <Button
        className="w-full"
        disabled={!picked.length || busy}
        onClick={() => void ring()}
        data-testid="add-people-ring"
      >
        <PhoneCall className="size-4" />
        {picked.length
          ? `Ring ${picked.length} ${picked.length === 1 ? 'person' : 'people'}`
          : 'Pick people to ring'}
      </Button>
    </div>
  );
}

/** Everyone in the call (and being rung), with mute and remove for whoever runs the call. */
export function PeoplePanel({
  cur,
  me,
  directory,
  canModerate,
  onClose,
  onAdd,
}: {
  cur: CurrentCall;
  me: string;
  directory: Directory;
  canModerate: boolean;
  onClose: () => void;
  onAdd: () => void;
}) {
  const calls = useCalls();
  const { room, call } = cur;
  const everyone: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
  const present = new Set(everyone.map((p) => p.identity));
  const ringing = call.participants.filter((p) => p.state === 'ringing' && !present.has(p.userId));
  return (
    <aside
      className="flex h-full w-full flex-col rounded-xl border border-white/10 bg-[#0b1220]/95 sm:w-80"
      aria-label="People in the call"
      data-testid="call-people"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <p className="text-label">People · {everyone.length}</p>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="text-white hover:bg-white/10"
            onClick={onAdd}
          >
            <UserPlus className="size-4" /> Add
          </Button>
          <button
            aria-label="Close people"
            onClick={onClose}
            className="rounded-sm p-1 text-white/60 hover:bg-white/10"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
        {everyone.map((p) => {
          const hold = onHoldSince(p);
          const rec = recordingLocally(p);
          const mine = p.identity === me;
          return (
            <li key={p.identity} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
              <Avatar
                name={who(p, me, directory)}
                src={avatarOf(p.identity, directory)}
                size="sm"
                userId={p.identity}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-label">{who(p, me, directory)}</span>
                <span className="block truncate text-[11px] text-white/55">
                  {[
                    p.isSpeaking ? 'Speaking' : null,
                    hold ? 'On hold' : null,
                    rec ? 'Recording on their device' : null,
                    handRaisedAt(p) ? 'Hand raised' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || (p.isCameraEnabled ? 'Camera on' : 'In the call')}
                </span>
              </span>
              {p.isMicrophoneEnabled ? (
                <Mic className="size-4 text-white/60" aria-label="Microphone on" />
              ) : (
                <MicOff className="size-4 text-danger" aria-label="Muted" />
              )}
              {canModerate && !mine && !p.identity.startsWith('guest:') ? (
                <>
                  <Tooltip content="Mute for everyone">
                    <button
                      aria-label={`Mute ${who(p, me, directory)}`}
                      disabled={!p.isMicrophoneEnabled}
                      onClick={() => void calls.moderate(p.identity, 'mute')}
                      className="rounded-md p-1 text-white/70 hover:bg-white/10 disabled:opacity-30"
                    >
                      <MicOff className="size-4" />
                    </button>
                  </Tooltip>
                  <Tooltip content="Remove from the call">
                    <button
                      aria-label={`Remove ${who(p, me, directory)}`}
                      onClick={() => void calls.moderate(p.identity, 'remove')}
                      className="rounded-md p-1 text-white/70 hover:bg-danger/30 hover:text-white"
                    >
                      <UserMinus className="size-4" />
                    </button>
                  </Tooltip>
                </>
              ) : null}
            </li>
          );
        })}
        {ringing.map((p) => (
          <li
            key={p.userId}
            className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 opacity-70"
          >
            <Avatar
              name={nameOf(p.userId, directory)}
              src={avatarOf(p.userId, directory)}
              size="sm"
              userId={p.userId}
            />
            <span className="min-w-0 flex-1 truncate text-label">
              {nameOf(p.userId, directory)}
            </span>
            <span className="animate-pulse text-[11px] text-success">Ringing…</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Reactions floating up and keypad presses, over the call. */
export function BurstsOverlay({
  bursts,
  me,
  directory,
  room,
}: {
  bursts: CallBurst[];
  me: string;
  directory: Directory;
  room: CurrentCall['room'];
}) {
  const reduce = useReducedMotion();
  const nameFor = (id: string) =>
    id === me
      ? 'You'
      : (room.remoteParticipants.get(id)?.name || nameOf(id, directory)).split(' ')[0];
  const reactions = bursts.filter((b) => b.kind === 'reaction');
  const keys = bursts.filter((b) => b.kind === 'dtmf');
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-live="polite">
      <AnimatePresence>
        {reactions.map((b) => (
          <motion.div
            key={b.id}
            initial={{ opacity: 0, y: 0, scale: 0.6 }}
            animate={reduce ? { opacity: 1 } : { opacity: [0, 1, 1, 0], y: -320, scale: 1.15 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 4, ease: 'easeOut' }}
            style={{ left: `${12 + ((b.id * 37) % 70)}%` }}
            className="absolute bottom-6 flex flex-col items-center"
            data-testid="call-reaction"
          >
            <span className="text-5xl drop-shadow-lg">{b.value}</span>
            <span className="mt-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white">
              {nameFor(b.identity)}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
      {keys.length ? (
        <div className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-meta text-white">
          {nameFor(keys.at(-1)!.identity)} pressed{' '}
          <span className="font-display tracking-widest">{keys.map((k) => k.value).join('')}</span>
        </div>
      ) : null}
    </div>
  );
}

export function ReactionsPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <div className="grid grid-cols-4 gap-1" data-testid="call-reactions">
      {CALL_REACTIONS.map((e) => (
        <button
          key={e}
          type="button"
          aria-label={`React ${e}`}
          onClick={() => onPick(e)}
          className="flex h-12 items-center justify-center rounded-xl text-3xl transition hover:scale-110 hover:bg-white/10"
        >
          {e}
        </button>
      ))}
    </div>
  );
}

/**
 * Recording choices. On the server (everyone sees it, the file is posted to the chat), or on
 * this device: the call's sound, or (video calls) a screen plus the sound.
 */
export function RecordPanel({
  cur,
  video,
  close,
}: {
  cur: CurrentCall;
  video: boolean;
  close: () => void;
}) {
  const calls = useCalls();
  const server = !!calls.config?.recordingEnabled;
  // The old one-button server recording stays only to stop one started from an older app.
  const rec = cur.call.recording;
  const local = cur.localRec;
  const item =
    'flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/10 disabled:opacity-40';
  return (
    <div className="space-y-1" data-testid="record-panel">
      <p className="px-1 pb-1 text-label">Record this call</p>
      <RecordOptions video={video} close={close} />
      <p className="px-1 pb-1 pt-3 text-label text-white/70">Only on this device</p>
      {server && rec ? (
        <button
          className={item}
          disabled={rec?.status === 'stopping'}
          onClick={() => {
            void calls.toggleRecording();
            close();
          }}
        >
          {rec ? (
            <CircleStop className="mt-0.5 size-5 text-[#ff6b6b]" />
          ) : (
            <Circle className="mt-0.5 size-5 fill-[#ff6b6b] text-[#ff6b6b]" />
          )}
          <span>
            <span className="block text-label">
              {rec ? 'Stop recording the call' : 'Record the call'}
            </span>
            <span className="block text-[11px] text-white/55">
              {video ? 'Video and sound' : 'Sound'} for everyone, saved on your server and shared in
              the chat. Everyone sees the indicator.
            </span>
          </span>
        </button>
      ) : null}
      {localRecordingSupported() ? (
        local ? (
          <button
            className={item}
            onClick={() => {
              calls.stopLocalRecording();
              close();
            }}
          >
            <Square className="mt-0.5 size-5 fill-[#ff6b6b] text-[#ff6b6b]" />
            <span>
              <span className="block text-label">Stop and save my recording</span>
              <span className="block text-[11px] text-white/55">Downloads a .webm file.</span>
            </span>
          </button>
        ) : (
          <>
            {video ? (
              <button
                className={item}
                onClick={() => {
                  void calls.startLocalRecording('screen');
                  close();
                }}
                data-testid="record-screen"
              >
                <MonitorPlay className="mt-0.5 size-5 text-accent" />
                <span>
                  <span className="block text-label">Record my screen and audio</span>
                  <span className="block text-[11px] text-white/55">
                    Pick the whole screen, a window or a tab. Everyone’s voices are recorded with
                    it, on this device only.
                  </span>
                </span>
              </button>
            ) : null}
            <button
              className={item}
              onClick={() => {
                void calls.startLocalRecording('audio');
                close();
              }}
              data-testid="record-audio"
            >
              <Mic className="mt-0.5 size-5 text-success" />
              <span>
                <span className="block text-label">Record the voices on this device</span>
                <span className="block text-[11px] text-white/55">
                  Your microphone and everyone you hear. Others see that you are recording.
                </span>
              </span>
            </button>
          </>
        )
      ) : null}
      {cur.localFile ? (
        <a
          href={cur.localFile.url}
          download={cur.localFile.name}
          className={cn(item, 'text-white')}
        >
          <Download className="mt-0.5 size-5" />
          <span>
            <span className="block text-label">Save the last recording again</span>
            <span className="block truncate text-[11px] text-white/55">{cur.localFile.name}</span>
          </span>
        </a>
      ) : null}
    </div>
  );
}

/** "You are recording" and "Ravi is recording on their device" chips. */
export function LocalRecordingChips({
  cur,
  me,
  directory,
}: {
  cur: CurrentCall;
  me: string;
  directory: Directory;
}) {
  const [, tick] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const others = [...cur.room.remoteParticipants.values()].filter((p) => recordingLocally(p));
  const mins = (since: number) => {
    const s = Math.max(0, Math.round((Date.now() - since) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  if (!cur.localRec && !others.length) return null;
  return (
    <span className="flex flex-wrap items-center gap-1.5" aria-live="polite">
      {cur.localRec ? (
        <span
          className="flex items-center gap-1.5 rounded-full border border-[#ff6b6b]/50 bg-[#ff6b6b]/15 px-2.5 py-1 text-meta font-semibold text-[#ffb4b4]"
          data-testid="local-recording"
        >
          <span className="size-2 animate-pulse rounded-full bg-[#ff6b6b]" />
          {cur.localRec.kind === 'screen' ? 'Recording screen' : 'Recording'} ·{' '}
          {mins(cur.localRec.startedAt)}
        </span>
      ) : null}
      {others.map((p) => (
        <span
          key={p.identity}
          className="rounded-full border border-[#ff6b6b]/40 bg-[#ff6b6b]/10 px-2.5 py-1 text-meta text-[#ffb4b4]"
        >
          {who(p, me, directory).split(' ')[0]} is recording
        </span>
      ))}
    </span>
  );
}

/** Layout menu for video calls. */
export function LayoutPicker({
  layout,
  onChange,
}: {
  layout: CallLayout;
  onChange: (l: CallLayout) => void;
}) {
  const icons: Record<CallLayout, React.ReactNode> = {
    grid: <LayoutGrid className="size-5" />,
    speaker: <Expand className="size-5" />,
    sidebar: <LayoutPanelLeft className="size-5" />,
  };
  return (
    <div className="space-y-1" data-testid="layout-picker">
      <p className="px-1 pb-1 text-label">Layout</p>
      {CALL_LAYOUTS.map((l) => (
        <button
          key={l}
          onClick={() => onChange(l)}
          aria-pressed={layout === l}
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-label transition hover:bg-white/10',
            layout === l && 'bg-white/15',
          )}
        >
          {icons[l]} {CALL_LAYOUT_LABEL[l]}
          <span className="ml-auto text-[11px] font-normal text-white/50">
            {l === 'grid'
              ? 'Everyone the same size'
              : l === 'speaker'
                ? 'Whoever talks fills the screen'
                : 'Main view with a strip of people'}
          </span>
        </button>
      ))}
    </div>
  );
}

/** "Ravi switched this call to video" with a one-tap camera button. */
export function SwitchedNotice({
  cur,
  directory,
}: {
  cur: CurrentCall;
  me: string;
  directory: Directory;
}) {
  const calls = useCalls();
  const shown = cur.mediaNotice;
  if (!shown || shown !== cur.call.media || !cur.call.mediaChangedBy) return null;
  const by = nameOf(cur.call.mediaChangedBy, directory).split(' ')[0];
  return (
    <div
      role="status"
      className="relative z-20 mx-auto mt-2 flex max-w-xl items-center gap-3 rounded-full border border-white/15 bg-black/60 py-1.5 pl-4 pr-1.5 text-meta text-white backdrop-blur"
      data-testid="switched-notice"
    >
      <span className="flex-1">
        {shown === 'video'
          ? `${by} switched this call to video. Your camera stays off until you turn it on.`
          : `${by} switched this call to voice only.`}
      </span>
      {shown === 'video' ? (
        <Button
          size="sm"
          onClick={() => {
            void calls.toggleCamera();
            calls.clearMediaNotice();
          }}
        >
          <Video className="size-4" /> Turn on
        </Button>
      ) : null}
      <button
        aria-label="Dismiss"
        onClick={() => calls.clearMediaNotice()}
        className="rounded-full p-1.5 text-white/70 hover:bg-white/10"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

/** A big round phone button with its name under it. */
function PhoneKey({
  label,
  caption,
  onClick,
  on,
  danger,
  disabled,
  children,
  testId,
  shortcut,
}: {
  label: string;
  caption: string;
  onClick: () => void;
  on?: boolean;
  danger?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  testId?: string;
  /** The keyboard shortcut that presses this key (docs/shortcuts.md). */
  shortcut?: ShortcutActionId;
}) {
  return (
    <span className="flex w-[76px] flex-col items-center gap-1.5">
      <button
        onClick={onClick}
        aria-label={label}
        aria-pressed={on}
        disabled={disabled}
        data-testid={testId}
        data-shortcut={shortcut}
        className={cn(
          'flex size-14 items-center justify-center rounded-full transition-[background-color,transform] duration-150 hover:-translate-y-0.5 active:scale-95 disabled:opacity-40 [&_svg]:size-6',
          danger
            ? 'bg-danger text-white shadow-[0_10px_30px_-8px_rgba(239,68,68,0.8)]'
            : on
              ? 'bg-white text-[#0b1220]'
              : 'bg-white/12 text-white backdrop-blur hover:bg-white/20',
        )}
      >
        {children}
      </button>
      <span className="text-[11px] text-white/75">{caption}</span>
    </span>
  );
}

/** Speaking rings around a voice call avatar. */
function VoiceAvatar({
  p,
  name,
  src,
  size,
  speaking,
  muted,
  hold,
  ringing,
  fx,
}: {
  p: string;
  name: string;
  src: string | null;
  size: number;
  speaking: boolean;
  muted: boolean;
  hold: boolean;
  ringing?: boolean;
  /** Voice effect this person is using (everyone sees it), or null. */
  fx?: string | null;
}) {
  const reduce = useReducedMotion();
  return (
    <span
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      {(speaking || ringing) && !reduce
        ? [0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className={cn(
                'absolute inset-0 rounded-full border-2',
                ringing ? 'border-white/30' : 'border-emerald-300/70',
              )}
              initial={{ scale: 1, opacity: 0.7 }}
              animate={{ scale: 1.55, opacity: 0 }}
              transition={{ duration: ringing ? 2.2 : 1.4, repeat: Infinity, delay: i * 0.45 }}
            />
          ))
        : null}
      <span
        className={cn(
          'relative flex size-full items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-emerald-400 to-teal-700 text-white shadow-[0_20px_60px_-15px_rgba(16,185,129,0.7)] ring-4 transition',
          speaking ? 'ring-emerald-300' : 'ring-white/10',
          (hold || ringing) && 'opacity-60 grayscale',
        )}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="size-full object-cover" />
        ) : (
          <span className="font-display" style={{ fontSize: size * 0.36 }} data-user={p}>
            {name
              .split(' ')
              .map((w) => w[0])
              .slice(0, 2)
              .join('')
              .toUpperCase()}
          </span>
        )}
      </span>
      {muted ? (
        <span className="absolute bottom-1 right-1 flex size-7 items-center justify-center rounded-full border-2 border-[#062a26] bg-danger text-white">
          <MicOff className="size-3.5" />
        </span>
      ) : null}
      {hold ? (
        <span className="absolute -top-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-warning px-2 py-0.5 text-[10px] font-bold text-bg">
          ON HOLD
        </span>
      ) : null}
      {fx ? (
        <span
          className="absolute -bottom-2 left-1/2 flex max-w-[140%] -translate-x-1/2 items-center gap-1 truncate whitespace-nowrap rounded-full bg-[#7c3aed] px-2 py-0.5 text-[10px] font-bold text-white"
          title={`Voice effect: ${fx}`}
          data-testid="voice-fx-tag"
        >
          <AudioLines className="size-3 shrink-0" /> {fx}
        </span>
      ) : null}
    </span>
  );
}

/**
 * The voice call screen: audio only, no camera anywhere. Big photos with speaking rings, the
 * timer, and phone controls: mute, keypad, speaker, hold, add people, record, switch to
 * video, chat, people and end.
 */
export function VoiceCallStage({
  cur,
  title,
  me,
  directory,
  statusLine,
  canEndForAll,
  onMinimize,
}: {
  cur: CurrentCall;
  title: string;
  me: string;
  directory: Directory;
  statusLine: string;
  canEndForAll: boolean;
  onMinimize: () => void;
  conversation?: Conversation;
}) {
  const calls = useCalls();
  const reduce = useReducedMotion();
  const fullscreen = useFullscreen();
  const backgrounds = useMemberCallBackground();
  const [panel, setPanel] = React.useState<null | 'keypad' | 'add' | 'people' | 'chat' | 'record'>(
    null,
  );
  const [confirmEnd, setConfirmEnd] = React.useState(false);
  const recOn = !!useCallRecordingView().state?.record?.session;
  const pad = useNotepad();
  const { room, call } = cur;
  const myVoice = useVoiceEffect(room);
  const noise = useCallNoise();
  const lp = room.localParticipant;
  const remotes = [...room.remoteParticipants.values()];
  const speakers = new Set(room.activeSpeakers.map((s) => s.identity));
  const present = new Set([lp.identity, ...remotes.map((r) => r.identity)]);
  const ringing = call.participants.filter((p) => p.state === 'ringing' && !present.has(p.userId));
  const heldBy = remotes.filter((r) => onHoldSince(r));
  const one = remotes.length <= 1 && ringing.length <= 1;
  const toggle = (p: typeof panel) => setPanel((x) => (x === p ? null : p));
  const memberOfChat = !call.participants.find((p) => p.userId === me)?.addedBy;

  const people: {
    id: string;
    name: string;
    speaking: boolean;
    muted: boolean;
    hold: boolean;
    ringing: boolean;
    fx?: string | null;
  }[] = [
    ...remotes.map((r) => ({
      id: r.identity,
      name: who(r, me, directory),
      speaking: speakers.has(r.identity),
      muted: !r.isMicrophoneEnabled,
      hold: !!onHoldSince(r),
      ringing: false,
      fx: voiceEffectOf(r),
    })),
    ...ringing.map((p) => ({
      id: p.userId,
      name: nameOf(p.userId, directory),
      speaking: false,
      muted: false,
      hold: false,
      ringing: true,
    })),
  ];

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
      className="pointer-events-auto fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,#0f5f52_0%,#063a34_35%,#03141a_80%)] text-white"
      role="dialog"
      aria-label={`Voice call in ${title}`}
      data-call-surface
      data-testid="voice-call-stage"
      data-no-profile
    >
      {!reduce ? (
        <motion.div
          aria-hidden
          className="pointer-events-none absolute -top-40 left-1/2 size-[640px] -translate-x-1/2 rounded-full bg-emerald-400/10 blur-3xl"
          animate={{ scale: [1, 1.12, 1], opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 6, repeat: Infinity }}
        />
      ) : null}
      <header className="relative z-10 flex items-center gap-3 px-4 py-3 sm:px-6">
        <span className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-meta font-semibold">
          <PhoneCall className="size-3.5 text-emerald-300" /> Voice call
        </span>
        <span className="hidden items-center gap-1 text-meta text-white/60 sm:flex">
          <Lock className="size-3" /> Audio only · self-hosted
        </span>
        <div className="flex-1" />
        <VoiceEffectChip room={room} />
        <RecordingBadge call={call} me={me} directory={directory} />
        <CallRecordingChip me={me} />
        <LocalRecordingChips cur={cur} me={me} directory={directory} />
        <QualityBadge quality={lp.connectionQuality} phase={cur.phase} />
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
            onClick={onMinimize}
            aria-label="Minimize call"
            className="rounded-md p-2 text-white/80 hover:bg-white/10"
          >
            <Minimize2 className="size-4" />
          </button>
        </Tooltip>
      </header>
      <div className="relative z-10">
        <RecordingConsentBanner me={me} onLeave={() => void calls.leave()} />
      </div>

      {cur.error ? (
        <p className="relative z-10 mx-4 rounded-md border border-warning/40 bg-warning/15 px-3 py-2 text-meta text-warning sm:mx-6">
          {cur.error}
        </p>
      ) : null}
      <LobbyPanel call={call} onDecide={(id, allow) => void calls.decideGuest(id, allow)} />
      <SwitchedNotice cur={cur} me={me} directory={directory} />

      <div className="relative z-10 flex min-h-0 flex-1 gap-3 p-3 sm:p-4">
        <div className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-6 overflow-y-auto">
          {one ? (
            <div className="flex flex-col items-center gap-5 text-center">
              {people[0] ? (
                <VoiceAvatar
                  p={people[0].id}
                  name={people[0].name}
                  src={avatarOf(people[0].id, directory)}
                  size={168}
                  speaking={people[0].speaking}
                  muted={people[0].muted}
                  hold={people[0].hold}
                  ringing={people[0].ringing}
                  fx={people[0].fx}
                />
              ) : (
                <VoiceAvatar
                  p={me}
                  name={title}
                  src={null}
                  size={168}
                  speaking={false}
                  muted={false}
                  hold={false}
                  ringing
                />
              )}
              <div>
                <p className="font-display text-[34px] leading-tight">{people[0]?.name ?? title}</p>
                <p
                  className="mt-1 flex items-center justify-center gap-2 text-body text-white/75"
                  data-testid="call-status"
                >
                  {cur.phase !== 'connected' ? <WifiOff className="size-4 text-warning" /> : null}
                  {cur.onHold ? 'You put the call on hold' : heldBy.length ? 'On hold' : statusLine}
                </p>
                {cur.phase === 'connected' && !remotes.length && ringing.length ? (
                  <RingbackToggle />
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div className="text-center">
                <p className="font-display text-h2">{title}</p>
                <p className="text-body text-white/70" data-testid="call-status">
                  {cur.onHold ? 'You put the call on hold' : statusLine} · {present.size} in the
                  call
                </p>
              </div>
              <div className="flex max-w-3xl flex-wrap items-start justify-center gap-x-8 gap-y-6">
                {[
                  {
                    id: me,
                    name: nameOf(me, directory),
                    speaking: speakers.has(me),
                    muted: !lp.isMicrophoneEnabled,
                    hold: cur.onHold,
                    ringing: false,
                    fx: voiceEffectActive(myVoice) ? myVoice.label : null,
                  },
                  ...people,
                ].map((x) => (
                  <span key={x.id} className="flex w-28 flex-col items-center gap-2">
                    <VoiceAvatar
                      p={x.id}
                      name={x.name}
                      src={avatarOf(x.id, directory)}
                      size={96}
                      speaking={x.speaking}
                      muted={x.muted}
                      hold={x.hold}
                      ringing={x.ringing}
                      fx={x.fx}
                    />
                    <span className="w-full truncate text-center text-label">
                      {x.id === me ? 'You' : x.name}
                    </span>
                    {x.ringing ? (
                      <span className="-mt-1.5 text-[11px] text-white/60">Ringing…</span>
                    ) : null}
                  </span>
                ))}
              </div>
            </>
          )}
          {panel === 'keypad' ? (
            <div className="w-72 rounded-2xl border border-white/10 bg-black/40 p-3 backdrop-blur">
              <Keypad onKey={calls.sendDtmf} />
            </div>
          ) : null}
          <BurstsOverlay bursts={cur.bursts} me={me} directory={directory} room={room} />
        </div>
        {panel === 'add' ? (
          <div className="absolute inset-3 z-30 sm:static sm:inset-auto sm:w-80">
            <div className="h-full rounded-xl border border-white/10 bg-[#0b1220]/95 p-3">
              <AddPeoplePanel
                call={call}
                directory={directory}
                me={me}
                onDone={() => setPanel(null)}
              />
            </div>
          </div>
        ) : null}
        {panel === 'people' ? (
          <div className="absolute inset-3 z-30 sm:static sm:inset-auto">
            <PeoplePanel
              cur={cur}
              me={me}
              directory={directory}
              canModerate={canEndForAll}
              onClose={() => setPanel(null)}
              onAdd={() => setPanel('add')}
            />
          </div>
        ) : null}
        {panel === 'chat' ? (
          <div className="absolute inset-3 z-30 flex sm:static sm:inset-auto">
            <MemberCallChat
              conversationId={call.conversationId}
              since={call.startedAt}
              me={me}
              directory={directory}
              onClose={() => setPanel(null)}
            />
          </div>
        ) : null}
      </div>

      <footer className="relative z-10 mx-auto flex max-w-3xl flex-wrap items-start justify-center gap-x-3 gap-y-4 px-4 pb-8 pt-2">
        <PhoneKey
          shortcut="call.mute"
          label={lp.isMicrophoneEnabled ? 'Mute microphone' : 'Unmute microphone'}
          caption={lp.isMicrophoneEnabled ? 'Mute' : 'Unmute'}
          on={!lp.isMicrophoneEnabled}
          disabled={cur.onHold}
          onClick={() => void calls.toggleMic()}
        >
          {lp.isMicrophoneEnabled ? <Mic /> : <MicOff />}
        </PhoneKey>
        <PhoneKey
          label="Keypad"
          caption="Keypad"
          on={panel === 'keypad'}
          onClick={() => toggle('keypad')}
          testId="voice-keypad"
        >
          <Grid3x3 />
        </PhoneKey>
        <span className="flex w-[76px] flex-col items-center gap-1.5 [&_button]:size-14 [&_button]:bg-white/12">
          <CallDeviceSettings room={room} backgrounds={backgrounds} audioOnly icon={<Volume2 />} />
          <span className="text-[11px] text-white/75">Speaker</span>
        </span>
        <PhoneKey
          label={cur.onHold ? 'Resume the call' : 'Put the call on hold'}
          caption={cur.onHold ? 'Resume' : 'Hold'}
          on={cur.onHold}
          onClick={() => void calls.toggleHold()}
          testId="voice-hold"
        >
          {cur.onHold ? <Play /> : <Pause />}
        </PhoneKey>
        <PhoneKey
          label="Add people"
          caption="Add"
          on={panel === 'add'}
          onClick={() => toggle('add')}
          testId="voice-add"
        >
          <UserPlus />
        </PhoneKey>
        <span className="flex w-[76px] flex-col items-center gap-1.5 [&>span>button]:size-14">
          <ControlPopover
            label="Record"
            on={!!call.recording || !!cur.localRec || recOn}
            icon={
              call.recording || cur.localRec || recOn ? (
                <CircleStop className="text-[#ff6b6b]" />
              ) : (
                <Circle className="fill-[#ff6b6b] text-[#ff6b6b]" />
              )
            }
            testId="voice-record"
          >
            {(close) => <RecordPanel cur={cur} video={false} close={close} />}
          </ControlPopover>
          <span className="text-[11px] text-white/75">
            {call.recording || cur.localRec || recOn ? 'Recording' : 'Record'}
          </span>
        </span>
        <span className="flex w-[76px] flex-col items-center gap-1.5 [&>span>button]:size-14">
          <ControlPopover
            label="Voice effects"
            on={voiceEffectActive(myVoice)}
            icon={<AudioLines className={cn(voiceEffectActive(myVoice) && 'text-[#c4b5fd]')} />}
            width={400}
            testId="voice-effects"
          >
            {(close) => <VoiceEffectsPanel room={room} close={close} />}
          </ControlPopover>
          <span className="max-w-[76px] truncate text-[11px] text-white/75">
            {voiceEffectActive(myVoice) ? myVoice.label : 'Voice FX'}
          </span>
        </span>
        <span className="flex w-[76px] flex-col items-center gap-1.5 [&>span>button]:size-14">
          <ControlPopover
            label={`Noise cancellation: ${NOISE_LEVEL_INFO[noise.level].label}`}
            on={noise.level !== 'off'}
            icon={<AudioWaveform />}
            width={320}
            testId="voice-noise"
          >
            {() => <NoiseCancellationPanel />}
          </ControlPopover>
          <span className="max-w-[76px] truncate text-[11px] text-white/75">
            Noise: {NOISE_LEVEL_INFO[noise.level].label}
          </span>
        </span>
        <PhoneKey
          label="Switch to video call"
          caption="Video"
          onClick={() => void calls.switchMedia('video')}
          testId="voice-to-video"
        >
          <Video />
        </PhoneKey>
        {memberOfChat ? (
          <PhoneKey
            label="Chat"
            caption="Chat"
            on={panel === 'chat'}
            onClick={() => toggle('chat')}
          >
            <MessageSquare />
          </PhoneKey>
        ) : null}
        <PhoneKey
          label="Call notepad (shared and private notes)"
          caption="Notes"
          on={pad.open && pad.tab !== 'transcript'}
          onClick={() => notepad.toggle(pad.tab === 'private' ? 'private' : 'shared')}
          testId="voice-notes"
        >
          <NotebookPen />
        </PhoneKey>
        <PhoneKey
          label="Live transcript"
          caption="Transcript"
          on={pad.open && pad.tab === 'transcript'}
          onClick={() => notepad.toggle('transcript')}
          testId="voice-transcript"
        >
          <ScrollText />
        </PhoneKey>
        <PhoneKey
          label="People in the call"
          caption="People"
          on={panel === 'people'}
          onClick={() => toggle('people')}
        >
          <Users />
        </PhoneKey>
        <span className="flex w-[76px] flex-col items-center gap-1.5 [&>span>button]:size-14">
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
          <span className="text-[11px] text-white/75">React</span>
        </span>
        <PhoneKey
          shortcut="call.leave"
          label="End call"
          caption="End"
          danger
          onClick={() => void calls.leave()}
          testId="voice-end"
        >
          <PhoneOff />
        </PhoneKey>
        {canEndForAll && remotes.length > 1 ? (
          <span className="flex w-full justify-center">
            {confirmEnd ? (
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
            )}
          </span>
        ) : null}
      </footer>
      <RemoteAudio participants={remotes} muted={cur.onHold} />
    </motion.div>
  );
}

/** More controls for the video call: keypad, hold, switch to voice. */
export function VideoMoreMenu({ cur, close }: { cur: CurrentCall; close: () => void }) {
  const calls = useCalls();
  const [keypad, setKeypad] = React.useState(false);
  const item =
    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-label transition hover:bg-white/10';
  if (keypad) return <Keypad onKey={calls.sendDtmf} />;
  return (
    <div className="space-y-1" data-testid="video-more">
      <button className={item} onClick={() => setKeypad(true)}>
        <Grid3x3 className="size-5" /> Keypad
      </button>
      <button
        className={item}
        onClick={() => {
          void calls.toggleHold();
          close();
        }}
      >
        {cur.onHold ? <Play className="size-5" /> : <Pause className="size-5" />}
        {cur.onHold ? 'Resume the call' : 'Put the call on hold'}
      </button>
      <button
        className={item}
        onClick={() => {
          void calls.switchMedia('audio');
          close();
        }}
        data-testid="video-to-voice"
      >
        <VideoOff className="size-5" /> Switch to voice call (everyone)
      </button>
      <button
        className={item}
        onClick={() => {
          void calls.toggleHand();
          close();
        }}
      >
        <Hand className="size-5" />
        {handRaisedAt(cur.room.localParticipant) ? 'Lower your hand' : 'Raise your hand'}
      </button>
    </div>
  );
}

/** Turns the ringback tone off (or back on) while an outgoing call rings, for this call only. */
export function RingbackToggle() {
  const [off, setOff] = useRingbackMuted();
  const { prefs } = useCallSounds();
  if (!prefs.ringback) return null;
  return (
    <button
      type="button"
      className="pointer-events-auto relative mt-2 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-meta text-white/85 hover:bg-white/15"
      aria-pressed={!off}
      onClick={() => setOff(!off)}
      data-testid="ringback-toggle"
    >
      {off ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
      {off ? 'Ringback tone off' : 'Ringback tone on'}
    </button>
  );
}

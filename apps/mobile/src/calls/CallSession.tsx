import { callConnectedAt, isOneToOneCall, liveTranscriptOn, type Call } from '@sampledge/contracts';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { playOnce, startLoop, stopLoop } from '../lib/ringtone';
import { formatDuration } from '../lib/systemMessages';
import { useWorkspace } from '../state/AppProvider';
import type { CurrentCall } from '../state/calls';
import { useCalls, usePeople } from '../state/hooks';
import { useCallSounds } from '../state/useCallSounds';
import { CameraEffects } from './CameraEffects';
import { NoiseLevelSync } from './NoiseCancellation';
import { useCallRecord } from './CallRecording';
import { useCallMedia } from './useCallMedia';
import { useLiveCaptions } from './useLiveCaptions';
import { useVoiceEffectsInCall } from './voiceEffects';

/**
 * The call you are in, kept outside the call screen (docs/calls.md → Using the app during a
 * call): sound, camera, recording consent and captions carry on while you open other screens,
 * and the call screen shows them again when you come back.
 */
export interface CallSession {
  callId: string;
  media: ReturnType<typeof useCallMedia>;
  recCtl: ReturnType<typeof useCallRecord>;
  captions: ReturnType<typeof useLiveCaptions>;
}

let session: CallSession | null = null;
const listeners = new Set<() => void>();
function publish(next: CallSession | null) {
  session = next;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The session of this call; null for a moment until it has started. */
export function useCallSession(callId: string): CallSession | null {
  const s = useSyncExternalStore(subscribe, () => session);
  return s?.callId === callId ? s : null;
}

/** Mounted once, next to the navigation: runs the current call whatever screen is open. */
export function CallSessionHost() {
  const { current } = useCalls();
  return current ? <Running key={current.call.callId} current={current} /> : null;
}

function Running({ current }: { current: CurrentCall }) {
  const { engine, selfId } = useWorkspace();
  const nameOf = usePeople();
  const { config } = useCalls();
  const callId = current.call.callId;
  // Jitsi Meet calls are drawn by the organization's Jitsi server in the call screen's WebView.
  const jitsi = current.join.engine === 'jitsi';
  const media = useCallMedia(jitsi ? null : current.join, current.media, {
    onTokenExpired: () => engine.calls.rejoin(),
    call: current.call,
    // One-to-one: the other person hung up, so this side closes now (the server ends it too).
    onPeerHungUp: () => void engine.calls.leave(),
    onClosed: (why) => void engine.calls.closed(why),
  });
  // Recordings, transcripts and notes (docs/call-records.md).
  const recCtl = useCallRecord(callId);
  const captions = useLiveCaptions(media.room, {
    enabled: !!config?.captionsEnabled,
    myName: nameOf(selfId, { asWritten: true }),
    transcribe: (clip) => engine.calls.transcribeCaption(clip),
    liveTranscript: liveTranscriptOn(recCtl.state?.record?.session),
  });

  // Couldn't connect, or dropped for good: the status screen takes over (docs/call-status.md).
  const everConnected = useRef(false);
  if (media.status === 'connected') everConnected.current = true;
  useEffect(() => {
    if (media.status === 'failed' && isOneToOneCall(current.call))
      engine.calls.connectionLost(everConnected.current ? 'disconnected' : 'failed');
  }, [media.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const others = current.call.participants.filter((p) => p.userId !== selfId);
  useCallCues(
    media.status === 'connected',
    others.some((p) => p.state === 'joined'),
    others.some((p) => p.state === 'ringing'),
  );
  useVoiceEffectsInCall(media.room);

  // The workspace closed (account swap, sign-out): the call can't go on without it.
  useEffect(
    () => () => {
      if (engine.calls.state.current?.call.callId === callId) void engine.calls.leave();
    },
    [engine, callId],
  );

  useEffect(() => publish({ callId, media, recCtl, captions }));
  useEffect(() => () => publish(null), []);
  return jitsi ? null : (
    <>
      <CameraEffects room={media.room} />
      <NoiseLevelSync />
    </>
  );
}

/** Talking time, from the moment the call was picked up (not while it rang). */
export function useTalkedFor(call: Call | null, now: number): string {
  const since = useRef<{ callId: string; at: number } | null>(null);
  const picked = call ? callConnectedAt(call) : null;
  if (call && picked && since.current?.callId !== call.callId)
    since.current = { callId: call.callId, at: Math.min(picked.getTime(), Date.now()) };
  return formatDuration(since.current ? Math.max(0, now - since.current.at) / 1000 : 0);
}

/**
 * The soft "calling" tone while the other side rings, a chime when someone answers and a
 * closing tone when you leave (each follows Ringtones and calls settings).
 */
function useCallCues(connected: boolean, othersJoined: boolean, ringing: boolean) {
  const [prefs] = useCallSounds();
  const waiting = connected && !othersJoined && ringing && prefs.ringback;
  useEffect(() => {
    if (!waiting) return;
    startLoop(prefs.ringbackTone, Math.round(prefs.volume * 0.6), false);
    return () => stopLoop();
  }, [waiting, prefs.volume, prefs.ringbackTone]);
  const was = useRef(false);
  useEffect(() => {
    if (othersJoined && !was.current && connected) playOnce('connected', prefs.volume);
    was.current = othersJoined;
  }, [othersJoined, connected, prefs.volume]);
  const latest = useRef(prefs);
  latest.current = prefs;
  const { engine } = useWorkspace();
  useEffect(
    () => () => {
      // Unanswered or failed: the status screen speaks instead (no sound on top of it).
      if (engine.calls.state.outcome || latest.current.endSound === 'none') return;
      void playOnce(latest.current.endSound, latest.current.volume);
    },
    [engine],
  );
}

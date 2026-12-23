'use client';
import * as React from 'react';
import {
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  DisconnectReason,
  type Participant,
} from 'livekit-client';
import {
  CALL_ATTR_HOLD,
  CALL_ATTR_LOCAL_REC,
  CALL_DTMF_TOPIC,
  CALL_REACTIONS_TOPIC,
  CallDtmfPacketSchema,
  CallReactionPacketSchema,
  encodeCallPacket,
  readCallPacket,
  type CallModerationAction,
  JITSI_PRESENCE_EVERY_SECONDS,
  explainCallConnectFailure,
  type Call,
  type CallJoin,
  type CallOutcome,
  type CallJoinResponse,
  type CallRights,
  ALL_CALL_RIGHTS,
  CallMedia,
  CallRingingEvent,
  CallsConfig,
  CALL_REJOIN_ATTEMPTS,
  CALL_REJOIN_DELAY_MS,
  callShouldEnd,
  CALL_RECONNECT_GRACE_MS,
  isOneToOneCall,
  CALL_CAMERA_ON_AT_JOIN,
} from '@sampledge/contracts';
import { ApiFailure, apiRequest, postCaptionClip } from './api';
import { API_URL } from './config';
import { useAuth } from './auth';
import { useEngine, useEngineChange } from './engine';
import { deviceOptions } from './call-devices';
import { hdRoomOptions } from './call-quality';
import { CallSoundsProvider } from './call-sounds';
import { playDtmf, startLocalRecording, type LocalRecorder } from './call-extras';
import { setShareAttr, startScreenShare, VideoFileShare, type ShareSurface } from './call-share';
import { micProcessingDefaults } from './voice-changer';

/** A reaction or keypad press someone sent in the call, shown for a few seconds. */
export interface CallBurst {
  id: number;
  identity: string;
  kind: 'reaction' | 'dtmf';
  value: string;
}

/** The call this tab is in: the server's record plus the live SFU room. */
export interface CurrentCall {
  call: Call;
  room: Room;
  /** What the console allows me in this call (docs/feature-control.md). */
  can: CallRights;
  /** 'connecting' until the SFU accepts us; 'reconnecting' while ICE recovers. */
  phase: 'connecting' | 'connected' | 'reconnecting';
  /** Bumped on every room event so components re-read participants and tracks. */
  version: number;
  minimized: boolean;
  error: string | null;
  /** This person put the call on hold (their mic is off and they hear nobody). */
  onHold: boolean;
  /** A recording running on this device, if any. */
  localRec: { kind: 'audio' | 'screen'; startedAt: number } | null;
  /** The last recording made on this device in this call, to save again. */
  localFile: { name: string; url: string; size: number } | null;
  /** Reactions and keypad presses from the last few seconds. */
  bursts: CallBurst[];
  /** Someone else just switched the call to voice or video (shown until dismissed). */
  mediaNotice: CallMedia | null;
  /** A video file this tab is playing into the call, if any. */
  videoShare: VideoFileShare | null;
  /** Shown once after sharing started (e.g. "No sound was shared"). */
  shareNotice: string | null;
}

/** Set when the page goes away in the middle of a call, so the reloaded page rejoins it. */
const REJOIN_KEY = 'sc.call.rejoin';
function setRejoinMark(v: { callId: string; video: boolean }) {
  try {
    sessionStorage.setItem(REJOIN_KEY, JSON.stringify({ ...v, at: Date.now() }));
  } catch {
    /* private mode */
  }
}
function takeRejoinMark(): { callId: string; video: boolean } | null {
  try {
    const raw = sessionStorage.getItem(REJOIN_KEY);
    sessionStorage.removeItem(REJOIN_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { callId: string; video: boolean; at: number };
    return Date.now() - v.at < CALL_RECONNECT_GRACE_MS ? v : null;
  } catch {
    return null;
  }
}

/**
 * A call on the organization's Jitsi Meet server: the server's record plus the signed page to
 * show. Jitsi draws the call itself (in an iframe); SampConnect keeps the record, ringing,
 * lobby and chat.
 */
export interface JitsiCall {
  call: Call;
  join: CallJoin;
  minimized: boolean;
}

/**
 * How my last outgoing one-to-one call ended when nobody picked up, or failed to connect
 * (docs/call-status.md). Drives the status screen with its voice announcement.
 */
export interface CallOutcomeState {
  /** The call id (or a local id for a call that never started): announces once. */
  key: string;
  outcome: CallOutcome;
  conversationId: string;
  media: CallMedia;
  /** The call, when there is one: the caller may leave a voice message for it. */
  voicemailCallId?: string;
}

/** Why a one-to-one call I started ended without an answer, if it did. */
export function unansweredFor(call: Call, me: string | undefined): CallOutcome | null {
  if (!me || call.startedBy !== me || call.status !== 'ended') return null;
  return call.unanswered ?? null;
}

interface CallsContextValue {
  config: CallsConfig | null;
  /** The status screen after an unanswered or failed call I made, if showing. */
  outcome: CallOutcomeState | null;
  clearOutcome(): void;
  /** Live calls by conversation id (for "Join" banners). */
  live: Map<string, Call>;
  incoming: CallRingingEvent | null;
  /** A call that rang here and nobody answered (shown as a "Missed call" notice). */
  missed: CallRingingEvent | null;
  clearMissed(): void;
  current: CurrentCall | null;
  /** The Jitsi Meet call this tab is in (instead of `current`), if any. */
  jitsi: JitsiCall | null;
  /** The call this tab is in, whichever engine it runs on. */
  inCall: Call | null;
  /** Last error from start/join, shown as a toast. */
  error: string | null;
  clearError(): void;
  start(conversationId: string, media: CallMedia): Promise<void>;
  join(callId: string, opts?: { video?: boolean }): Promise<void>;
  decline(callId: string): Promise<void>;
  leave(): Promise<void>;
  endForAll(): Promise<void>;
  setMinimized(m: boolean): void;
  clearMediaNotice(): void;
  toggleMic(): Promise<void>;
  toggleCamera(): Promise<void>;
  toggleScreenShare(): Promise<void>;
  /** Share a screen/window (with system sound where offered) or a browser tab with its sound. */
  shareScreen(surface: ShareSurface): Promise<void>;
  /** Play a video file from this device for everyone, picture and sound. */
  shareVideoFile(file: File): Promise<void>;
  /** Stop whatever this tab is sharing. */
  stopSharing(): Promise<void>;
  clearShareNotice(): void;
  toggleHand(): Promise<void>;
  /** Start or stop recording the current call (everyone sees the indicator). */
  toggleRecording(): Promise<void>;
  /** Let an external guest in from the lobby, or turn them away. */
  decideGuest(guestId: string, allow: boolean): Promise<void>;
  /** Live captions: one clip of my own speech, transcribed by the organization's server. */
  transcribeCaption(clip: Blob, forIdentity?: string): Promise<string>;
  /** Switch the call between voice and video for everyone (each person turns on their camera). */
  switchMedia(media: CallMedia): Promise<void>;
  /** Ring more people into the call. */
  invite(userIds: string[]): Promise<boolean>;
  /** Mute someone's microphone or take them out of the call (caller and moderators). */
  moderate(userId: string, action: CallModerationAction): Promise<void>;
  /** Put the call on hold for me (mic off, I hear nobody, others see "On hold"), or resume. */
  toggleHold(): Promise<void>;
  /** A keypad key: plays its tone here and for everyone in the call. */
  sendDtmf(key: string): void;
  sendReaction(emoji: string): void;
  /** Record on this device: the call's sound, or a screen plus the sound. */
  startLocalRecording(kind: 'audio' | 'screen'): Promise<void>;
  stopLocalRecording(): void;
}

const CallsContext = React.createContext<CallsContextValue | null>(null);
export function useCalls() {
  const v = React.useContext(CallsContext);
  if (!v) throw new Error('useCalls outside CallsProvider');
  return v;
}

const CONFIG_KEY = 'calls.config';

function messageOf(e: unknown): string {
  if (e instanceof ApiFailure) return e.error.message;
  if (e instanceof Error) {
    if (e.name === 'NotAllowedError')
      return 'Your browser blocked the microphone or camera. Allow access in the address bar and try again.';
    if (e.name === 'NotFoundError') return 'No microphone or camera was found on this device.';
    if (e.name === 'NotReadableError')
      return 'Another app is using your microphone or camera. Close it there and try again.';
    if (e.name === 'NotSupportedError')
      return 'This browser could not open the microphone or camera. Check its permissions for this site and try again.';
    return e.message;
  }
  return 'Something went wrong with the call.';
}

/** Why a call couldn't connect, in plain words (shared with the phone app). */
export function explainConnectFailure(e: unknown, url: string): string {
  return explainCallConnectFailure(
    e instanceof Error ? e.message : String(e),
    url,
    typeof location !== 'undefined' && location.protocol === 'https:',
    'Settings → Calls and ringtones → Test calls',
  );
}

/**
 * Owns calling for the signed-in user: the deployment's call config, live calls in their
 * conversations, incoming rings, and at most one SFU connection per tab.
 */
export function CallsProvider({ children }: { children: React.ReactNode }) {
  const { engine, db, state } = useEngine();
  const { getAccessToken, session } = useAuth();
  const me = session?.user.userId;
  const [config, setConfig] = React.useState<CallsConfig | null>(null);
  const [live, setLive] = React.useState<Map<string, Call>>(new Map());
  const [incoming, setIncoming] = React.useState<CallRingingEvent | null>(null);
  const [missed, setMissed] = React.useState<CallRingingEvent | null>(null);
  const [current, setCurrent] = React.useState<CurrentCall | null>(null);
  const [jitsi, setJitsi] = React.useState<JitsiCall | null>(null);
  const jitsiRef = React.useRef<JitsiCall | null>(null);
  jitsiRef.current = jitsi;
  const [error, setError] = React.useState<string | null>(null);
  const [outcome, setOutcome] = React.useState<CallOutcomeState | null>(null);
  const currentRef = React.useRef<CurrentCall | null>(null);
  currentRef.current = current;
  // Calls this tab placed: their end event can arrive after the media server already closed
  // the room (and cleared `current`), and the caller must still see why it ended.
  const placedRef = React.useRef<Set<string>>(new Set());
  // Newest version of each call from the socket: an update ("Ringing…") can land before
  // this tab finished joining the room, and must not be lost when `current` is set.
  const newestRef = React.useRef<Map<string, Call>>(new Map());
  const online = state.online;

  /** Last access token used, for the "I left" request sent while the tab closes. */
  const tokenRef = React.useRef<string | null>(null);
  const req = React.useCallback(
    async <T,>(method: string, path: string, body?: unknown) => {
      const token = await getAccessToken();
      tokenRef.current = token;
      return apiRequest<T>(method, path, { token, body });
    },
    [getAccessToken],
  );

  const upsertLive = React.useCallback((call: Call) => {
    setLive((m) => {
      const next = new Map(m);
      if (call.status === 'live') next.set(call.conversationId, call);
      else if (next.get(call.conversationId)?.callId === call.callId)
        next.delete(call.conversationId);
      return next;
    });
  }, []);

  // Config (cached so the buttons render correctly offline) and the live-call snapshot.
  React.useEffect(() => {
    void db.meta.get(CONFIG_KEY).then((row) => {
      if (row) setConfig((c) => c ?? (row.value as CallsConfig));
    });
  }, [db]);
  // Refetched when an admin saves Integrations or recording settings on any device, so call
  // buttons turn on (or off) without a reload.
  const [configVersion, setConfigVersion] = React.useState(0);
  useEngineChange(['tenant'], (e) => {
    if (
      e.type === 'reconnected' ||
      (e.type === 'tenant' && (e.area === 'integrations' || e.area === 'recordings'))
    )
      setConfigVersion((v) => v + 1);
  });
  React.useEffect(() => {
    if (!online) return;
    void (async () => {
      try {
        const cfg = await req<CallsConfig>('GET', '/v1/calls/config');
        setConfig(cfg);
        void db.meta.put({ key: CONFIG_KEY, value: cfg });
        if (!cfg.enabled) return;
        const calls = await req<Call[]>('GET', '/v1/calls/active');
        setLive(new Map(calls.map((c) => [c.conversationId, c])));
        // Back from a reload in the middle of a call: rejoin it (the server kept the place).
        const back = takeRejoinMark();
        if (back && !currentRef.current && calls.some((c) => c.callId === back.callId))
          void joinRef.current?.(back.callId, { video: back.video });
      } catch {
        /* offline or not permitted: keep what we have */
      }
    })();
  }, [online, req, db, configVersion]);

  const bump = React.useCallback((patch: Partial<CurrentCall> = {}) => {
    setCurrent((c) => (c ? { ...c, ...patch, version: c.version + 1 } : c));
  }, []);

  const localRecRef = React.useRef<LocalRecorder | null>(null);
  const burstId = React.useRef(0);
  const addBurst = React.useCallback((identity: string, kind: CallBurst['kind'], value: string) => {
    const id = ++burstId.current;
    setCurrent((c) =>
      c ? { ...c, bursts: [...c.bursts.slice(-11), { id, identity, kind, value }] } : c,
    );
    setTimeout(
      () => setCurrent((c) => (c ? { ...c, bursts: c.bursts.filter((b) => b.id !== id) } : c)),
      kind === 'reaction' ? 4200 : 2500,
    );
  }, []);

  const disconnectRoom = React.useCallback(async () => {
    await currentRef.current?.videoShare?.stop().catch(() => undefined);
    localRecRef.current?.stop();
    localRecRef.current = null;
    const c = currentRef.current;
    currentRef.current = null;
    setCurrent(null);
    // Jitsi: unmounting the iframe ends this tab's media.
    jitsiRef.current = null;
    setJitsi(null);
    if (c) await c.room.disconnect().catch(() => undefined);
  }, []);

  const connectTo = React.useCallback(
    async (res: CallJoinResponse, video: boolean) => {
      if (res.join.engine === 'jitsi') {
        await disconnectRoom();
        const next: JitsiCall = { call: res.call, join: res.join, minimized: false };
        jitsiRef.current = next;
        setJitsi(next);
        return;
      }
      jitsiRef.current = null;
      setJitsi(null);
      await currentRef.current?.room.disconnect().catch(() => undefined);
      const dev = deviceOptions();
      // HD: the saved quality (Auto/Full HD/HD/Data saver), simulcast layers so each viewer
      // gets the best size their screen and connection can take, Retina-sharp tiles.
      const hd = hdRoomOptions();
      const room = new Room({
        adaptiveStream: hd.adaptiveStream,
        dynacast: hd.dynacast,
        videoCaptureDefaults: { ...hd.capture, ...dev.video },
        publishDefaults: hd.publishDefaults,
        // A reload is not a hang-up: leaving the page must not tell the others "left on
        // purpose" (that ends a one-to-one call for them). The server keeps the place for
        // CALL_RECONNECT_GRACE_MS and the reloaded page rejoins (see the pagehide handler).
        disconnectOnPageLeave: false,
        // Ride out network changes (Wi-Fi to mobile data) for longer before giving up.
        reconnectPolicy: {
          nextRetryDelayInMs: (ctx) =>
            ctx.retryCount > 12 ? null : Math.min(5000, 300 * 2 ** ctx.retryCount),
        },
        ...(dev.audioOutput ? { audioOutput: dev.audioOutput } : {}),
        // Noise cancellation level (docs/calls.md → Noise cancellation): Off/Standard switch the
        // browser's own noise suppression; Strong adds the noise reducer once the mic is live.
        audioCaptureDefaults: { ...dev.audio, ...micProcessingDefaults() },
      });
      const next: CurrentCall = {
        call: newestRef.current.get(res.call.callId) ?? res.call,
        room,
        can: res.join.can ?? ALL_CALL_RIGHTS,
        phase: 'connecting',
        version: 0,
        minimized: false,
        error: null,
        onHold: false,
        localRec: null,
        localFile: null,
        bursts: [],
        mediaNotice: null,
        videoShare: null,
        shareNotice: null,
      };
      currentRef.current = next;
      setCurrent(next);
      const refresh = () => bump();
      // "Stop sharing" in the browser's own bar ends the screen share: clear the label too.
      room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
        if (pub.source !== Track.Source.ScreenShare || currentRef.current?.videoShare) return;
        void setShareAttr(room.localParticipant, null);
      });
      for (const ev of [
        RoomEvent.ParticipantConnected,
        RoomEvent.ParticipantDisconnected,
        RoomEvent.TrackSubscribed,
        RoomEvent.TrackUnsubscribed,
        RoomEvent.TrackMuted,
        RoomEvent.TrackUnmuted,
        RoomEvent.LocalTrackPublished,
        RoomEvent.LocalTrackUnpublished,
        RoomEvent.ActiveSpeakersChanged,
        RoomEvent.ParticipantAttributesChanged,
        RoomEvent.ConnectionQualityChanged,
      ])
        room.on(ev, refresh);
      room.on(RoomEvent.ConnectionStateChanged, (s) => {
        if (s === ConnectionState.Connected) bump({ phase: 'connected' });
        else if (s === ConnectionState.Reconnecting || s === ConnectionState.SignalReconnecting)
          bump({ phase: 'reconnecting' });
      });
      room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        if (currentRef.current?.room !== room) return;
        // The network dropped for longer than the media server waits: rejoin the same call
        // (it keeps going for everyone else) instead of silently closing the screen.
        const lost =
          reason === undefined ||
          reason === DisconnectReason.UNKNOWN_REASON ||
          reason === DisconnectReason.SIGNAL_CLOSE ||
          reason === DisconnectReason.CONNECTION_TIMEOUT ||
          reason === DisconnectReason.MEDIA_FAILURE;
        if (lost && rejoinRef.current) {
          bump({ phase: 'reconnecting' });
          void rejoinRef.current(res.call.callId, room);
          return;
        }
        localRecRef.current?.stop();
        currentRef.current = null;
        setCurrent(null);
      });
      // One-to-one call: the other person hung up. Close this side at once (the server ends
      // the call too; this just doesn't wait for its event).
      room.on(RoomEvent.ParticipantDisconnected, (p, reason?: DisconnectReason) => {
        const c = currentRef.current;
        if (c?.room !== room || room.remoteParticipants.size > 0) return;
        if (!isOneToOneCall(c.call)) return;
        if (reason !== DisconnectReason.CLIENT_INITIATED) return; // dropped: they may come back
        const after = {
          ...c.call,
          participants: c.call.participants.map((x) =>
            x.userId === p.identity ? { ...x, state: 'left' as const } : x,
          ),
        };
        if (callShouldEnd(after)) void leaveRef.current?.();
      });
      // Reactions and keypad presses from the others.
      room.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (!participant) return;
        if (topic === CALL_REACTIONS_TOPIC) {
          const r = readCallPacket(CallReactionPacketSchema, payload);
          if (r) addBurst(participant.identity, 'reaction', r.emoji);
        } else if (topic === CALL_DTMF_TOPIC) {
          const d = readCallPacket(CallDtmfPacketSchema, payload);
          if (!d) return;
          if (!currentRef.current?.onHold) playDtmf(d.key, 0.08);
          addBurst(participant.identity, 'dtmf', d.key);
        }
      });
      try {
        await room.connect(res.join.url, res.join.token);
        bump({ phase: 'connected' });
      } catch (e) {
        await disconnectRoom();
        void req('POST', `/v1/calls/${res.call.callId}/leave`).catch(() => undefined);
        throw new Error(explainConnectFailure(e, res.join.url), { cause: e });
      }
      // Media is best-effort: a call without a camera (or a blocked mic) still works for listening.
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch (e) {
        bump({ error: messageOf(e) });
      }
      if (video && next.can.video) {
        try {
          await room.localParticipant.setCameraEnabled(true);
        } catch (e) {
          bump({ error: messageOf(e) });
        }
      }
      bump();
    },
    [bump, disconnectRoom, req, addBurst],
  );

  const start = React.useCallback(
    async (conversationId: string, media: CallMedia) => {
      setError(null);
      setOutcome(null);
      let res: CallJoinResponse | null = null;
      try {
        res = await req<CallJoinResponse>('POST', `/v1/conversations/${conversationId}/calls`, {
          media,
        });
        upsertLive(res.call);
        placedRef.current.add(res.call.callId);
        // Busy with call waiting off: over before it rang.
        const early = unansweredFor(res.call, me);
        if (early) {
          setOutcome({
            key: res.call.callId,
            outcome: early,
            conversationId,
            media,
            ...(res.call.voicemailOpen ? { voicemailCallId: res.call.callId } : {}),
          });
          return;
        }
        // A voice call never turns the camera on (joining a live call keeps its kind).
        // The camera starts off (CALL_CAMERA_ON_AT_JOIN); people turn it on with the camera button.
        await connectTo(
          res,
          CALL_CAMERA_ON_AT_JOIN && media === 'video' && res.call.media === 'video',
        );
      } catch (e) {
        // This device couldn't reach the call server (offline, server down, media blocked):
        // "Connection failed". Other refusals (not allowed, call ended) stay a notice.
        const network =
          !(e instanceof ApiFailure) ||
          e.status === 503 ||
          e.status === 502 ||
          e.status === 504 ||
          e.status === 0;
        if (network && res)
          void req('POST', `/v1/calls/${res.call.callId}/leave`).catch(() => undefined);
        if (network)
          setOutcome({
            key: `failed-${Date.now()}`,
            outcome: 'failed',
            conversationId,
            media,
          });
        else setError(messageOf(e));
      }
    },
    [req, connectTo, upsertLive, me],
  );

  const join = React.useCallback(
    async (callId: string, opts: { video?: boolean } = {}) => {
      setError(null);
      setIncoming((i) => (i?.call.callId === callId ? null : i));
      try {
        const res = await req<CallJoinResponse>('POST', `/v1/calls/${callId}/join`);
        upsertLive(res.call);
        await connectTo(
          res,
          CALL_CAMERA_ON_AT_JOIN && res.call.media === 'video' && (opts.video ?? true),
        );
      } catch (e) {
        setError(messageOf(e));
      }
    },
    [req, connectTo, upsertLive],
  );

  const joinRef = React.useRef(join);
  joinRef.current = join;

  const decline = React.useCallback(
    async (callId: string) => {
      setIncoming((i) => (i?.call.callId === callId ? null : i));
      await req('POST', `/v1/calls/${callId}/decline`).catch(() => undefined);
    },
    [req],
  );

  const leave = React.useCallback(async () => {
    const c = currentRef.current ?? jitsiRef.current;
    await disconnectRoom();
    if (c) {
      const call = await req<Call>('POST', `/v1/calls/${c.call.callId}/leave`).catch(() => null);
      if (call) upsertLive(call);
    }
  }, [disconnectRoom, req, upsertLive]);

  const leaveRef = React.useRef<(() => Promise<void>) | null>(null);
  leaveRef.current = leave;

  /**
   * Rejoins a call after the connection dropped for good (laptop slept, Wi-Fi changed). Tries
   * a few times; if the call ended meanwhile, or every try fails, the call screen closes.
   */
  const rejoinRef = React.useRef<((callId: string, old: Room) => Promise<void>) | null>(null);
  rejoinRef.current = async (callId: string, old: Room) => {
    const video = old.localParticipant.isCameraEnabled;
    for (let i = 0; i < CALL_REJOIN_ATTEMPTS; i++) {
      await new Promise((r) => setTimeout(r, CALL_REJOIN_DELAY_MS * (i + 1)));
      if (currentRef.current?.room !== old) return; // left or switched calls meanwhile
      try {
        const res = await req<CallJoinResponse>('POST', `/v1/calls/${callId}/join`);
        if (currentRef.current?.room !== old) return;
        await connectTo(res, video);
        return;
      } catch (e) {
        if (e instanceof ApiFailure && e.status === 409) break; // the call ended
      }
    }
    if (currentRef.current?.room === old) {
      const c = currentRef.current;
      currentRef.current = null;
      setCurrent(null);
      if (isOneToOneCall(c.call))
        setOutcome({
          key: `lost-${callId}`,
          outcome: 'disconnected',
          conversationId: c.call.conversationId,
          media: c.call.media,
        });
      else setError('The connection was lost and the call could not be rejoined.');
    }
  };

  const endForAll = React.useCallback(async () => {
    const c = currentRef.current ?? jitsiRef.current;
    await disconnectRoom();
    if (c) {
      const call = await req<Call>('POST', `/v1/calls/${c.call.callId}/end`).catch(() => null);
      if (call) upsertLive(call);
    }
  }, [disconnectRoom, req, upsertLive]);

  // Jitsi calls: the Jitsi server doesn't tell SampConnect who is in a room, so the app says
  // "still here" every 20 s. A closed tab stops, and the others see this person leave.
  const jitsiCallId = jitsi?.call.callId ?? null;
  React.useEffect(() => {
    if (!jitsiCallId) return;
    const ping = () => void req('POST', `/v1/calls/${jitsiCallId}/presence`).catch(() => undefined);
    ping();
    const t = setInterval(ping, JITSI_PRESENCE_EVERY_SECONDS * 1000);
    return () => clearInterval(t);
  }, [jitsiCallId, req]);

  // Live events: ringing, joins/leaves, call ended.
  React.useEffect(
    () =>
      engine.onCall((e) => {
        if (e.type === 'ringing') {
          upsertLive(e.ringing.call);
          // Don't ring for a call this tab is already in (answered on this device).
          const here = currentRef.current?.call.callId ?? jitsiRef.current?.call.callId;
          if (here !== e.ringing.call.callId) {
            setIncoming(e.ringing);
            // Tell the caller it rings here ("Ringing…" instead of "Calling…").
            void req('POST', `/v1/calls/${e.ringing.call.callId}/ringing`).catch(() => undefined);
          }
          return;
        }
        if (e.type === 'ring-stop') {
          setIncoming((i) => (i?.call.callId === e.callId ? null : i));
          return;
        }
        upsertLive(e.call);
        if (e.type === 'ended') newestRef.current.delete(e.call.callId);
        else newestRef.current.set(e.call.callId, e.call);
        const mine =
          currentRef.current?.call.callId === e.call.callId ||
          jitsiRef.current?.call.callId === e.call.callId ||
          placedRef.current.has(e.call.callId);
        const why = e.type === 'ended' && mine ? unansweredFor(e.call, me) : null;
        if (e.type === 'ended') placedRef.current.delete(e.call.callId);
        if (why)
          setOutcome({
            key: e.call.callId,
            outcome: why,
            ...(e.call.voicemailOpen ? { voicemailCallId: e.call.callId } : {}),
            conversationId: e.call.conversationId,
            media: e.call.media,
          });
        if (currentRef.current?.call.callId === e.call.callId) {
          if (e.type === 'ended') void disconnectRoom();
          else
            setCurrent((c) =>
              c
                ? {
                    ...c,
                    call: e.call,
                    mediaNotice:
                      c.call.media !== e.call.media && e.call.mediaChangedBy !== me
                        ? e.call.media
                        : c.mediaNotice,
                  }
                : c,
            );
        }
        if (jitsiRef.current?.call.callId === e.call.callId) {
          if (e.type === 'ended') void disconnectRoom();
          else setJitsi((j) => (j ? { ...j, call: e.call } : j));
        }
        setIncoming((i) => {
          if (!i || i.call.callId !== e.call.callId) return i;
          const mineNow = e.call.participants.find((p) => p.userId === me);
          if (mineNow?.state === 'missed' || (e.type === 'ended' && mineNow?.state === 'ringing'))
            setMissed(i);
          if (e.type === 'ended') return null;
          // Answered or declined on another of my devices: stop ringing here.
          const mine = e.call.participants.find((p) => p.userId === me);
          return mine && mine.state !== 'ringing' ? null : i;
        });
      }),
    [engine, me, upsertLive, disconnectRoom, req],
  );

  // Stop ringing at the server's deadline even if no event arrives.
  React.useEffect(() => {
    if (!incoming) return;
    const ms = Date.parse(incoming.expiresAt) - Date.now();
    const t = setTimeout(
      () => {
        setMissed(incoming);
        setIncoming(null);
      },
      Math.max(0, ms),
    );
    return () => clearTimeout(t);
  }, [incoming]);

  // Leaving the page leaves the call, so the others see it right away.
  React.useEffect(() => {
    const onUnload = () => {
      const c = currentRef.current ?? jitsiRef.current;
      if (!c) return;
      if (currentRef.current)
        setRejoinMark({
          callId: c.call.callId,
          video: currentRef.current.room.localParticipant.isCameraEnabled,
        });
      // No room.disconnect() here: that tells the others "hung up" and a one-to-one call would
      // end for them. The page going away drops the connection by itself, and the server keeps
      // this person's place for CALL_RECONNECT_GRACE_MS, so a reload rejoins the same call (and
      // its recording keeps going). Closing the tab ends a one-to-one call after that wait.
      // keepalive lets the request survive the tab closing.
      const token = tokenRef.current;
      try {
        void fetch(`${API_URL}/v1/calls/${c.call.callId}/leave`, {
          method: 'POST',
          keepalive: true,
          headers: {
            'content-type': 'application/json',
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ reason: 'unload' }),
        });
      } catch {
        /* the media server's webhook or the sweeper closes it */
      }
    };
    window.addEventListener('pagehide', onUnload);
    return () => window.removeEventListener('pagehide', onUnload);
  }, []);

  const toggleMic = React.useCallback(async () => {
    const lp = currentRef.current?.room.localParticipant;
    if (!lp) return;
    try {
      await lp.setMicrophoneEnabled(!lp.isMicrophoneEnabled);
    } catch (e) {
      bump({ error: messageOf(e) });
    }
    bump();
  }, [bump]);
  const toggleCamera = React.useCallback(async () => {
    const lp = currentRef.current?.room.localParticipant;
    if (!lp) return;
    try {
      await lp.setCameraEnabled(!lp.isCameraEnabled);
    } catch (e) {
      bump({ error: messageOf(e) });
    }
    bump();
  }, [bump]);
  const stopSharing = React.useCallback(async () => {
    const c = currentRef.current;
    const lp = c?.room.localParticipant;
    if (!c || !lp) return;
    if (c.videoShare) await c.videoShare.stop().catch(() => undefined);
    else {
      await lp.setScreenShareEnabled(false).catch(() => undefined);
      await setShareAttr(lp, null);
    }
    bump({ videoShare: null, shareNotice: null });
  }, [bump]);
  const shareScreen = React.useCallback(
    async (surface: ShareSurface) => {
      const c = currentRef.current;
      const lp = c?.room.localParticipant;
      if (!c || !lp) return;
      if (c.videoShare || lp.isScreenShareEnabled) await stopSharing();
      try {
        const { sound } = await startScreenShare(lp, surface);
        bump({
          shareNotice: sound
            ? null
            : surface === 'tab'
              ? 'No sound is being shared. To share the video’s sound, stop and pick the tab again with “Also share tab audio” switched on.'
              : 'Your screen is shared without sound. To share a video with its sound, use “Share a tab with sound” or “Play a video file”.',
        });
      } catch (e) {
        // Cancelling the browser's picker is not an error worth showing; the computer refusing is.
        if (e instanceof Error && e.name === 'NotAllowedError' && /system/i.test(e.message))
          bump({
            error:
              'Your computer blocked screen sharing. Allow this browser to record the screen in the system’s privacy settings, then try again.',
          });
        else if (!(e instanceof Error && e.name === 'NotAllowedError'))
          bump({ error: messageOf(e) });
        else bump();
      }
    },
    [bump, stopSharing],
  );
  const shareVideoFile = React.useCallback(
    async (file: File) => {
      const c = currentRef.current;
      const lp = c?.room.localParticipant;
      if (!c || !lp) return;
      if (c.videoShare || lp.isScreenShareEnabled) await stopSharing();
      try {
        const share = await VideoFileShare.start(lp, file, () => {
          setCurrent((x) =>
            x && x.videoShare === share ? { ...x, videoShare: null, version: x.version + 1 } : x,
          );
        });
        bump({
          videoShare: share,
          shareNotice: share.state.silent
            ? 'This video has no sound track, so everyone sees the picture only.'
            : null,
        });
      } catch (e) {
        bump({ error: messageOf(e) });
      }
    },
    [bump, stopSharing],
  );
  const toggleScreenShare = React.useCallback(async () => {
    const lp = currentRef.current?.room.localParticipant;
    if (!lp) return;
    if (lp.isScreenShareEnabled || currentRef.current?.videoShare) await stopSharing();
    else await shareScreen('screen');
  }, [stopSharing, shareScreen]);
  const toggleHand = React.useCallback(async () => {
    const lp = currentRef.current?.room.localParticipant;
    if (!lp) return;
    const raised = !!lp.attributes.hand;
    await lp.setAttributes({ hand: raised ? '' : String(Date.now()) }).catch(() => undefined);
    bump();
  }, [bump]);

  const toggleRecording = React.useCallback(async () => {
    const c = currentRef.current;
    if (!c) return;
    const action = c.call.recording ? 'stop' : 'start';
    try {
      const call = await req<Call>('POST', `/v1/calls/${c.call.callId}/recording/${action}`);
      setCurrent((x) => (x && x.call.callId === call.callId ? { ...x, call } : x));
    } catch (e) {
      bump({ error: messageOf(e) });
    }
  }, [req, bump]);

  const decideGuest = React.useCallback(
    async (guestId: string, allow: boolean) => {
      const c = currentRef.current ?? jitsiRef.current;
      if (!c) return;
      try {
        const call = await req<Call>(
          'POST',
          `/v1/calls/${c.call.callId}/lobby/${guestId}/${allow ? 'admit' : 'deny'}`,
        );
        setCurrent((x) => (x && x.call.callId === call.callId ? { ...x, call } : x));
        setJitsi((x) => (x && x.call.callId === call.callId ? { ...x, call } : x));
      } catch (e) {
        bump({ error: messageOf(e) });
      }
    },
    [req, bump],
  );

  const transcribeCaption = React.useCallback(
    async (clip: Blob, forIdentity?: string) => {
      const c = currentRef.current;
      if (!c) return '';
      return postCaptionClip(
        `/v1/calls/${c.call.callId}/captions${forIdentity ? `?for=${encodeURIComponent(forIdentity)}` : ''}`,
        clip,
        await getAccessToken(),
      );
    },
    [getAccessToken],
  );

  const switchMedia = React.useCallback(
    async (media: CallMedia) => {
      const c = currentRef.current ?? jitsiRef.current;
      if (!c) return;
      try {
        const call = await req<Call>('POST', `/v1/calls/${c.call.callId}/media`, { media });
        setCurrent((x) => (x && x.call.callId === call.callId ? { ...x, call } : x));
        setJitsi((x) => (x && x.call.callId === call.callId ? { ...x, call } : x));
        upsertLive(call);
        const lp = currentRef.current?.room.localParticipant;
        if (lp && media === 'video') {
          // The permission change reaches the media server a moment later; then the camera may start.
          for (let i = 0; i < 6; i++) {
            try {
              await lp.setCameraEnabled(true);
              break;
            } catch {
              await new Promise((r) => setTimeout(r, 400));
            }
          }
        }
        if (lp && media === 'audio') {
          await lp.setCameraEnabled(false).catch(() => undefined);
          await currentRef.current?.videoShare?.stop().catch(() => undefined);
          await lp.setScreenShareEnabled(false).catch(() => undefined);
          await setShareAttr(lp, null);
        }
        bump({ videoShare: null });
      } catch (e) {
        bump({ error: messageOf(e) });
      }
    },
    [req, bump, upsertLive],
  );

  const invite = React.useCallback(
    async (userIds: string[]) => {
      const c = currentRef.current ?? jitsiRef.current;
      if (!c || !userIds.length) return false;
      try {
        const call = await req<Call>('POST', `/v1/calls/${c.call.callId}/invite`, { userIds });
        setCurrent((x) => (x && x.call.callId === call.callId ? { ...x, call } : x));
        setJitsi((x) => (x && x.call.callId === call.callId ? { ...x, call } : x));
        return true;
      } catch (e) {
        bump({ error: messageOf(e) });
        return false;
      }
    },
    [req, bump],
  );

  const moderate = React.useCallback(
    async (userId: string, action: CallModerationAction) => {
      const c = currentRef.current;
      if (!c) return;
      try {
        const call = await req<Call>(
          'POST',
          `/v1/calls/${c.call.callId}/participants/${userId}/${action}`,
        );
        setCurrent((x) => (x && x.call.callId === call.callId ? { ...x, call } : x));
      } catch (e) {
        bump({ error: messageOf(e) });
      }
    },
    [req, bump],
  );

  const micBeforeHold = React.useRef(true);
  const toggleHold = React.useCallback(async () => {
    const c = currentRef.current;
    if (!c) return;
    const lp = c.room.localParticipant;
    const hold = !c.onHold;
    if (hold) {
      micBeforeHold.current = lp.isMicrophoneEnabled;
      await lp.setMicrophoneEnabled(false).catch(() => undefined);
    } else if (micBeforeHold.current) {
      await lp.setMicrophoneEnabled(true).catch(() => undefined);
    }
    await lp
      .setAttributes({ [CALL_ATTR_HOLD]: hold ? new Date().toISOString() : '' })
      .catch(() => undefined);
    bump({ onHold: hold });
  }, [bump]);

  const sendDtmf = React.useCallback(
    (key: string) => {
      const c = currentRef.current;
      if (!c) return;
      playDtmf(key);
      addBurst(c.room.localParticipant.identity, 'dtmf', key);
      void c.room.localParticipant
        .publishData(encodeCallPacket({ key, at: Date.now() }), {
          reliable: true,
          topic: CALL_DTMF_TOPIC,
        })
        .catch(() => undefined);
    },
    [addBurst],
  );

  const sendReaction = React.useCallback(
    (emoji: string) => {
      const c = currentRef.current;
      if (!c) return;
      addBurst(c.room.localParticipant.identity, 'reaction', emoji);
      void c.room.localParticipant
        .publishData(encodeCallPacket({ emoji, at: Date.now() }), {
          reliable: true,
          topic: CALL_REACTIONS_TOPIC,
        })
        .catch(() => undefined);
    },
    [addBurst],
  );

  const stopLocal = React.useCallback(() => {
    localRecRef.current?.stop();
  }, []);
  const startLocal = React.useCallback(
    async (kind: 'audio' | 'screen') => {
      const c = currentRef.current;
      if (!c || localRecRef.current) return;
      const lp = c.room.localParticipant;
      try {
        const rec = await startLocalRecording(c.room, kind, (file) => {
          localRecRef.current = null;
          void lp.setAttributes({ [CALL_ATTR_LOCAL_REC]: '' }).catch(() => undefined);
          setCurrent((x) => (x ? { ...x, localRec: null, localFile: file ?? x.localFile } : x));
        });
        localRecRef.current = rec;
        // Everyone in the call sees who is recording.
        await lp
          .setAttributes({ [CALL_ATTR_LOCAL_REC]: new Date(rec.startedAt).toISOString() })
          .catch(() => undefined);
        bump({ localRec: { kind, startedAt: rec.startedAt } });
      } catch (e) {
        if (!(e instanceof Error && e.name === 'NotAllowedError')) bump({ error: messageOf(e) });
      }
    },
    [bump],
  );

  const value: CallsContextValue = {
    config,
    live,
    incoming,
    missed,
    clearMissed: () => setMissed(null),
    current,
    jitsi,
    inCall: current?.call ?? jitsi?.call ?? null,
    error,
    clearError: () => setError(null),
    outcome,
    clearOutcome: () => setOutcome(null),
    start,
    join,
    decline,
    leave,
    endForAll,
    clearMediaNotice: () => setCurrent((c) => (c ? { ...c, mediaNotice: null } : c)),
    setMinimized: (m) => {
      setCurrent((c) => (c ? { ...c, minimized: m } : c));
      setJitsi((j) => (j ? { ...j, minimized: m } : j));
    },
    toggleMic,
    toggleCamera,
    toggleScreenShare,
    shareScreen,
    shareVideoFile,
    stopSharing,
    clearShareNotice: () => setCurrent((c) => (c ? { ...c, shareNotice: null } : c)),
    toggleHand,
    toggleRecording,
    decideGuest,
    transcribeCaption,
    switchMedia,
    invite,
    moderate,
    toggleHold,
    sendDtmf,
    sendReaction,
    startLocalRecording: startLocal,
    stopLocalRecording: stopLocal,
  };
  return (
    <CallsContext.Provider value={value}>
      <CallSoundsProvider>{children}</CallSoundsProvider>
    </CallsContext.Provider>
  );
}

export function handRaisedAt(p: Participant): number | null {
  const v = p.attributes?.hand;
  return v ? Number(v) || null : null;
}

export function onHoldSince(p: Participant): string | null {
  return p.attributes?.[CALL_ATTR_HOLD] || null;
}
export function recordingLocally(p: Participant): string | null {
  return p.attributes?.[CALL_ATTR_LOCAL_REC] || null;
}

export function cameraTrackOf(p: Participant) {
  const pub = p.getTrackPublication(Track.Source.Camera);
  return pub && !pub.isMuted && pub.track ? pub.track : null;
}
export function screenTrackOf(p: Participant) {
  const pub = p.getTrackPublication(Track.Source.ScreenShare);
  return pub && !pub.isMuted && pub.track ? pub.track : null;
}

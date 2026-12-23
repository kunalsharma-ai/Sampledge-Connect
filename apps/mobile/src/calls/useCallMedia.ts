import {
  CALL_ATTR_HOLD,
  CALL_ATTR_VOICE_EFFECT,
  CALL_ATTR_SHARE,
  encodeCallShare,
  readCallShare,
  type CallShareInfo,
  CALL_DTMF_TOPIC,
  CALL_REACTIONS_TOPIC,
  CallDtmfPacketSchema,
  CallReactionPacketSchema,
  encodeCallPacket,
  explainCallConnectFailure,
  isOneToOneCall,
  readCallPacket,
  CALL_REJOIN_ATTEMPTS,
  CALL_REJOIN_DELAY_MS,
  type Call,
  type CallVideoQuality,
  type CallJoin,
  type CallMedia,
  CALL_CAMERA_ON_AT_JOIN,
} from '@sampledge/contracts';
import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  type Participant,
  type TrackPublication,
} from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultOutput, type AudioOutput } from '../lib/audioRoute';
import {
  hasRoutePicker,
  listAudioOutputs,
  playRemoteAudio,
  screenShareSupported,
  selectAudioOutput,
  setupCallMedia,
  showRoutePicker,
  startCallAudio,
  stopCallAudio,
  stopRemoteAudio,
} from './mediaSetup';
import type { ClosedReason } from '../state/calls';
import { loadVideoQuality, saveVideoQuality, videoQualityOptions } from './videoQuality';
import { micProcessingDefaults } from './voiceEffects';

export interface CallTile {
  /** The member's userId (the SFU identity). */
  userId: string;
  isLocal: boolean;
  speaking: boolean;
  micOn: boolean;
  camOn: boolean;
  /** Raised hand (the `hand` participant attribute). */
  handUp: boolean;
  /** Put the call on hold. */
  onHold: boolean;
  /** Voice effect this person is using (attribute `voicefx`), shown to everyone. */
  voiceFx: string | null;
  /** The camera track to render, when on. */
  video: { participant: Participant; publication: TrackPublication } | null;
  /** Their link is struggling (shown as "Weak connection" on the tile). */
  weak: boolean;
  /** Height of the video arriving (720 = HD, 1080 = Full HD), when known. */
  videoHeight: number | null;
}

/** What someone is sharing (a screen, or a video file played from a computer). */
export interface CallShareView {
  userId: string;
  isLocal: boolean;
  info: CallShareInfo;
  video: { participant: Participant; publication: TrackPublication };
}

/** A reaction or keypad press someone sent, shown for a few seconds. */
export interface CallBurst {
  id: number;
  userId: string;
  kind: 'reaction' | 'dtmf';
  value: string;
}

export type MediaStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'failed';

/**
 * Connects to the self-hosted SFU with the API's join token and exposes who is in the room.
 * The same livekit-client code runs in the web preview and, with the native WebRTC module,
 * on iOS and Android.
 */
export function useCallMedia(
  join: CallJoin | null,
  media: CallMedia,
  opts: {
    onTokenExpired?: () => Promise<CallJoin | null>;
    /** The call record, to tell a one-to-one call (it ends when the other person hangs up). */
    call?: Call | null;
    /** The other person hung up a one-to-one call: close it here at once. */
    onPeerHungUp?: () => void;
    /** The media server closed the call here (ended, taken out, joined on another device). */
    onClosed?: (why: ClosedReason) => void;
  } = {},
) {
  const roomRef = useRef<Room | null>(null);
  /** The room, for features that listen to it (captions). */
  const [room, setRoom] = useState<Room | null>(null);
  const [status, setStatus] = useState<MediaStatus>('connecting');
  const [tiles, setTiles] = useState<CallTile[]>([]);
  const [share, setShare] = useState<CallShareView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(CALL_CAMERA_ON_AT_JOIN && media === 'video');
  const camOnRef = useRef(camOn);
  camOnRef.current = camOn;
  const micOnRef = useRef(micOn);
  micOnRef.current = micOn;
  const [handUp, setHandUp] = useState(false);
  const [onHold, setOnHold] = useState(false);
  const onHoldRef = useRef(onHold);
  onHoldRef.current = onHold;
  const micBeforeHold = useRef(true);
  const [bursts, setBursts] = useState<CallBurst[]>([]);
  const burstId = useRef(0);
  const addBurst = useCallback((userId: string, kind: CallBurst['kind'], value: string) => {
    const id = ++burstId.current;
    setBursts((b) => [...b.slice(-11), { id, userId, kind, value }]);
    setTimeout(
      () => setBursts((b) => b.filter((x) => x.id !== id)),
      kind === 'reaction' ? 4000 : 2500,
    );
  }, []);
  // The camera starts with the call only when it is a video call when you join; a voice call
  // switched to video later waits for you to turn the camera on.
  const firstMedia = useRef(media);
  firstMedia.current = media;
  /** Which camera is sending: front ("user") or back ("environment"). */
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [outputs, setOutputs] = useState<AudioOutput[]>([]);
  const [output, setOutput] = useState<string | null>(null);
  const onTokenExpired = useRef(opts.onTokenExpired);
  onTokenExpired.current = opts.onTokenExpired;
  const callRef = useRef(opts.call ?? null);
  callRef.current = opts.call ?? null;
  const onPeerHungUp = useRef(opts.onPeerHungUp);
  onPeerHungUp.current = opts.onPeerHungUp;
  const onClosed = useRef(opts.onClosed);
  onClosed.current = opts.onClosed;
  const [quality, setQualityState] = useState<CallVideoQuality>('auto');
  const qualityRef = useRef<CallVideoQuality>('auto');

  useEffect(() => {
    if (!join) return;
    setupCallMedia();
    // HD: saved quality (Auto HD by default) with simulcast layers, so each person gets the
    // sharpest picture their screen and connection can take.
    const hd = videoQualityOptions(qualityRef.current);
    const room = new Room({
      adaptiveStream: { pixelDensity: 'screen' },
      dynacast: true,
      videoCaptureDefaults: hd.capture,
      publishDefaults: hd.publish,
      // Noise cancellation level (docs/calls.md → Noise cancellation).
      audioCaptureDefaults: micProcessingDefaults(),
    });
    roomRef.current = room;
    setRoom(room);
    let cancelled = false;

    const snapshot = () => {
      const all: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
      // One person shares at a time: their screen or video is shown big above the tiles.
      let shown: CallShareView | null = null;
      for (const p of all) {
        const pub = p.getTrackPublication(Track.Source.ScreenShare);
        if (!pub || pub.isMuted || !pub.track) continue;
        shown = {
          userId: p.identity,
          isLocal: p === room.localParticipant,
          info: readCallShare(p.attributes?.[CALL_ATTR_SHARE]) ?? {
            kind: 'screen',
            title: '',
            sound: !!p.getTrackPublication(Track.Source.ScreenShareAudio),
          },
          video: { participant: p, publication: pub },
        };
        break;
      }
      setShare(shown);
      setTiles(
        all.map((p) => {
          const cam = p.getTrackPublication(Track.Source.Camera);
          const mic = p.getTrackPublication(Track.Source.Microphone);
          const camLive = !!cam && !cam.isMuted && !!cam.track;
          return {
            userId: p.identity,
            isLocal: p === room.localParticipant,
            speaking: p.isSpeaking,
            micOn: !!mic && !mic.isMuted,
            camOn: camLive,
            handUp: !!p.attributes?.hand,
            onHold: !!p.attributes?.[CALL_ATTR_HOLD],
            voiceFx: p.attributes?.[CALL_ATTR_VOICE_EFFECT] || null,
            video: camLive ? { participant: p, publication: cam } : null,
            weak:
              p.connectionQuality === ConnectionQuality.Poor ||
              p.connectionQuality === ConnectionQuality.Lost,
            videoHeight: camLive ? (cam.dimensions?.height ?? null) : null,
          };
        }),
      );
    };
    const onState = (s: ConnectionState) => {
      setStatus(
        s === ConnectionState.Connected
          ? 'connected'
          : s === ConnectionState.Reconnecting || s === ConnectionState.SignalReconnecting
            ? 'reconnecting'
            : s === ConnectionState.Connecting
              ? 'connecting'
              : 'disconnected',
      );
      snapshot();
    };
    for (const e of [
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
      RoomEvent.TrackStreamStateChanged,
    ])
      room.on(e, snapshot);
    // Someone who joins (back) while I have the call on hold stays silent here too.
    room.on(RoomEvent.TrackSubscribed, (track, pub) => {
      if (pub.kind !== Track.Kind.Audio) return;
      playRemoteAudio(track);
      if (onHoldRef.current) pub.setEnabled(false);
    });
    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      if (track.kind === Track.Kind.Audio) stopRemoteAudio(track);
    });
    // One-to-one call: the other person hung up. Close this side at once.
    room.on(RoomEvent.ParticipantDisconnected, (_p, reason?: DisconnectReason) => {
      const call = callRef.current;
      if (room.remoteParticipants.size > 0 || !call || !isOneToOneCall(call)) return;
      if (reason === DisconnectReason.CLIENT_INITIATED) onPeerHungUp.current?.();
    });
    // The network dropped for longer than the media server waits (lift, tunnel, Wi-Fi to
    // mobile data): rejoin the same call a few times before giving up.
    let rejoining = false;
    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      if (cancelled || rejoining) return;
      const lost =
        reason === undefined ||
        reason === DisconnectReason.UNKNOWN_REASON ||
        reason === DisconnectReason.SIGNAL_CLOSE ||
        reason === DisconnectReason.CONNECTION_TIMEOUT ||
        reason === DisconnectReason.MEDIA_FAILURE ||
        reason === DisconnectReason.STATE_MISMATCH ||
        reason === DisconnectReason.SERVER_SHUTDOWN;
      if (!lost) {
        // Final: the call is over for this phone, so the screen closes instead of freezing.
        if (reason !== DisconnectReason.CLIENT_INITIATED)
          onClosed.current?.(
            reason === DisconnectReason.DUPLICATE_IDENTITY
              ? 'elsewhere'
              : reason === DisconnectReason.PARTICIPANT_REMOVED
                ? 'removed'
                : 'ended',
          );
        return;
      }
      rejoining = true;
      setStatus('reconnecting');
      void (async () => {
        const camWasOn = camOnRef.current;
        for (let i = 0; i < CALL_REJOIN_ATTEMPTS && !cancelled; i++) {
          await new Promise((r) => setTimeout(r, CALL_REJOIN_DELAY_MS * (i + 1)));
          if (cancelled) return;
          const fresh = await onTokenExpired.current?.().catch(() => null);
          if (!fresh) continue;
          try {
            await room.connect(fresh.url, fresh.token);
            if (cancelled) return void room.disconnect();
            // Muted or on hold stays that way after reconnecting.
            if (micOnRef.current)
              await room.localParticipant.setMicrophoneEnabled(true).catch(() => setMicOn(false));
            if (onHoldRef.current)
              await room.localParticipant
                .setAttributes({ [CALL_ATTR_HOLD]: new Date().toISOString() })
                .catch(() => undefined);
            if (camWasOn)
              await room.localParticipant.setCameraEnabled(true).catch(() => setCamOn(false));
            rejoining = false;
            snapshot();
            return;
          } catch {
            // try again
          }
        }
        rejoining = false;
        if (!cancelled) {
          setStatus('failed');
          setError('The connection was lost and the call could not be rejoined.');
        }
      })();
    });
    room.on(RoomEvent.ConnectionStateChanged, onState);
    room.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
      if (!participant) return;
      if (topic === CALL_REACTIONS_TOPIC) {
        const r = readCallPacket(CallReactionPacketSchema, payload);
        if (r) addBurst(participant.identity, 'reaction', r.emoji);
      } else if (topic === CALL_DTMF_TOPIC) {
        const d = readCallPacket(CallDtmfPacketSchema, payload);
        if (d) addBurst(participant.identity, 'dtmf', d.key);
      }
    });

    void (async () => {
      try {
        await startCallAudio();
        if (cancelled) return;
        await room.connect(join.url, join.token);
        // Hung up while connecting: don't stay in the room unseen.
        if (cancelled) return void room.disconnect();
        snapshot();
        // Devices can be missing or refused; the call still works for listening.
        await room.localParticipant.setMicrophoneEnabled(true).catch(() => setMicOn(false));
        // The camera starts off (CALL_CAMERA_ON_AT_JOIN); the camera button turns it on.
        const video = CALL_CAMERA_ON_AT_JOIN && firstMedia.current === 'video';
        setCamOn(video);
        if (video) await room.localParticipant.setCameraEnabled(true).catch(() => setCamOn(false));
        snapshot();
        // Video calls start on the speaker, voice calls on the earpiece (a headset wins).
        const outs = await listAudioOutputs().catch(() => []);
        if (cancelled) return;
        setOutputs(outs);
        const first = defaultOutput(outs, video);
        if (first)
          await selectAudioOutput(room, first).then(
            () => setOutput(first),
            () => {},
          );
      } catch (err) {
        if (cancelled) return;
        // A token that expired before connecting: ask the API for a fresh one once.
        const fresh = await onTokenExpired.current?.().catch(() => null);
        if (fresh && !cancelled) {
          try {
            await room.connect(fresh.url, fresh.token);
            if (cancelled) return void room.disconnect();
            await room.localParticipant.setMicrophoneEnabled(true).catch(() => setMicOn(false));
            snapshot();
            return;
          } catch {
            // fall through
          }
        }
        setStatus('failed');
        setError(
          explainCallConnectFailure(
            err instanceof Error ? err.message : String(err),
            join.url,
            false,
            'More → Ringtones and calls → Test calls',
          ),
        );
      }
    })();

    return () => {
      cancelled = true;
      for (const p of room.remoteParticipants.values())
        for (const pub of p.audioTrackPublications.values())
          if (pub.track) stopRemoteAudio(pub.track);
      room.removeAllListeners();
      void room.disconnect();
      void stopCallAudio();
      roomRef.current = null;
      setRoom(null);
    };
  }, [join, addBurst]);

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !micOn;
    await room.localParticipant.setMicrophoneEnabled(next).then(
      () => setMicOn(next),
      () => setError('Microphone is not available'),
    );
  }, [micOn]);

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !camOn;
    await room.localParticipant.setCameraEnabled(next).then(
      () => setCamOn(next),
      () => setError('Camera is not available'),
    );
  }, [camOn]);

  /** Share this phone's screen (Android, web preview), or stop sharing it. */
  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !screenShareSupported) return;
    const lp = room.localParticipant;
    const next = !lp.isScreenShareEnabled;
    try {
      await lp.setScreenShareEnabled(next, { audio: true });
      const sound = next && !!lp.getTrackPublication(Track.Source.ScreenShareAudio)?.track;
      await lp
        .setAttributes({
          [CALL_ATTR_SHARE]: next ? encodeCallShare({ kind: 'screen', title: '', sound }) : '',
        })
        .catch(() => undefined);
    } catch (e) {
      // Saying no to Android's "Start recording or casting?" is not an error worth showing.
      const name = e instanceof Error ? e.name : '';
      if (name !== 'NotAllowedError' && name !== 'AbortError')
        setError('Could not share your screen');
    }
  }, []);

  useEffect(() => {
    void loadVideoQuality().then((q) => {
      qualityRef.current = q;
      setQualityState(q);
    });
  }, []);

  /** Changes my video quality now (the camera is sent again at the new size) and saves it. */
  const setQuality = useCallback(
    async (q: CallVideoQuality) => {
      qualityRef.current = q;
      setQualityState(q);
      await saveVideoQuality(q);
      const room = roomRef.current;
      if (!room) return;
      const { capture, publish } = videoQualityOptions(q);
      room.options.videoCaptureDefaults = { ...room.options.videoCaptureDefaults, ...capture };
      room.options.publishDefaults = { ...room.options.publishDefaults, ...publish };
      if (!room.localParticipant.isCameraEnabled) return;
      const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      try {
        if (pub?.track) await room.localParticipant.unpublishTrack(pub.track, true);
        await room.localParticipant.setCameraEnabled(
          true,
          { ...capture, facingMode: facing },
          publish,
        );
      } catch {
        setError('Could not change video quality');
      }
    },
    [facing],
  );

  /** Front to back camera and back, without leaving the call. */
  const flipCamera = useCallback(async () => {
    const room = roomRef.current;
    const track = room?.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    if (!(track instanceof LocalVideoTrack)) return;
    const next = facing === 'user' ? 'environment' : 'user';
    await track.restartTrack({ facingMode: next }).then(
      () => setFacing(next),
      () => setError('Could not switch camera'),
    );
  }, [facing]);

  /** Re-reads where audio can go (a headset or Bluetooth device may have connected). */
  const refreshOutputs = useCallback(async () => {
    const outs = await listAudioOutputs().catch(() => []);
    setOutputs(outs);
    return outs;
  }, []);

  const chooseOutput = useCallback(async (id: string) => {
    await selectAudioOutput(roomRef.current, id).then(
      () => setOutput(id),
      () => setError('Could not switch audio'),
    );
  }, []);

  const toggleHand = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !handUp;
    await room.localParticipant
      .setAttributes({ hand: next ? new Date().toISOString() : '' })
      .then(() => setHandUp(next))
      .catch(() => setError('Could not raise your hand'));
  }, [handUp]);

  /** Hold: my microphone goes off, I hear nobody, and everyone sees "On hold". */
  const toggleHold = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !onHold;
    if (next) {
      micBeforeHold.current = micOn;
      await room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      setMicOn(false);
    } else if (micBeforeHold.current) {
      await room.localParticipant.setMicrophoneEnabled(true).catch(() => undefined);
      setMicOn(true);
    }
    for (const p of room.remoteParticipants.values())
      for (const pub of p.audioTrackPublications.values()) pub.setEnabled(!next);
    await room.localParticipant
      .setAttributes({ [CALL_ATTR_HOLD]: next ? new Date().toISOString() : '' })
      .catch(() => undefined);
    setOnHold(next);
  }, [onHold, micOn]);

  const sendDtmf = useCallback(
    (key: string) => {
      const room = roomRef.current;
      if (!room) return;
      addBurst(room.localParticipant.identity, 'dtmf', key);
      void room.localParticipant
        .publishData(encodeCallPacket({ key, at: Date.now() }), {
          reliable: true,
          topic: CALL_DTMF_TOPIC,
        })
        .catch(() => undefined);
    },
    [addBurst],
  );

  const sendReaction = useCallback(
    (emoji: string) => {
      const room = roomRef.current;
      if (!room) return;
      addBurst(room.localParticipant.identity, 'reaction', emoji);
      void room.localParticipant
        .publishData(encodeCallPacket({ emoji, at: Date.now() }), {
          reliable: true,
          topic: CALL_REACTIONS_TOPIC,
        })
        .catch(() => undefined);
    },
    [addBurst],
  );

  return {
    room,
    onHold,
    bursts,
    toggleHold,
    sendDtmf,
    sendReaction,
    status,
    tiles,
    share,
    canShareScreen: screenShareSupported,
    toggleScreenShare,
    error,
    micOn,
    camOn,
    handUp,
    facing,
    outputs,
    output,
    hasRoutePicker,
    toggleMic,
    toggleCamera,
    toggleHand,
    flipCamera,
    refreshOutputs,
    chooseOutput,
    showRoutePicker,
    quality,
    setQuality,
  };
}

import {
  CALL_ATTR_HOLD,
  CALL_DTMF_TOPIC,
  CALL_REACTIONS_TOPIC,
  CallDtmfPacketSchema,
  CallReactionPacketSchema,
  encodeCallPacket,
  explainCallConnectFailure,
  readCallPacket,
  type CallJoin,
  type CallMedia,
} from '@sampledge/contracts';
import {
  ConnectionState,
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
  selectAudioOutput,
  setupCallMedia,
  showRoutePicker,
  startCallAudio,
  stopCallAudio,
} from './mediaSetup';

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
  /** The camera track to render, when on. */
  video: { participant: Participant; publication: TrackPublication } | null;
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
  opts: { onTokenExpired?: () => Promise<CallJoin | null> } = {},
) {
  const roomRef = useRef<Room | null>(null);
  /** The room, for features that listen to it (captions). */
  const [room, setRoom] = useState<Room | null>(null);
  const [status, setStatus] = useState<MediaStatus>('connecting');
  const [tiles, setTiles] = useState<CallTile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(media === 'video');
  const [handUp, setHandUp] = useState(false);
  const [onHold, setOnHold] = useState(false);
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

  useEffect(() => {
    if (!join) return;
    setupCallMedia();
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    setRoom(room);
    let cancelled = false;

    const snapshot = () => {
      const all: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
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
            video: camLive ? { participant: p, publication: cam } : null,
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
    ])
      room.on(e, snapshot);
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
        await room.connect(join.url, join.token);
        if (cancelled) return;
        snapshot();
        // Devices can be missing or refused; the call still works for listening.
        await room.localParticipant.setMicrophoneEnabled(true).catch(() => setMicOn(false));
        const video = firstMedia.current === 'video';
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
  };
}

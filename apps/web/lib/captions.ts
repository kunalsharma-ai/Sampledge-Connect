'use client';
import * as React from 'react';
import {
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type Participant,
  type RemoteParticipant,
  type Room,
} from 'livekit-client';
import {
  CALL_CAPTIONS_SEND_ATTR,
  CALL_CAPTIONS_TOPIC,
  CallCaptionPacketSchema,
  type CallCaptionPacket,
} from '@sampledge/contracts';

/** How long each clip is, and how long a caption stays on screen. */
const CLIP_MS = 4000;
const SHOW_MS = 9000;
/** Speech detection: RMS level that counts as voice, and how much of a clip must be voiced. */
const VOICE_RMS = 0.02;
const MIN_VOICED_MS = 300;

export interface CaptionLine {
  id: string;
  name: string;
  text: string;
  at: number;
  /** LiveKit identity of the speaker, when known. */
  speaker?: string;
}

/** Lines kept for the live transcript panel. */
const HISTORY_MAX = 3000;

const wants = (p: Participant) => p.attributes?.captions === '1';

function pickMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'])
    if (MediaRecorder.isTypeSupported(t)) return t;
  return null;
}

/**
 * Live captions for one call, shared by members and guests.
 *
 * - `on` is whether I want to see captions; it is published as my participant attribute
 *   `captions: "1"` so everyone knows captions are being made.
 * - While anyone in the call wants captions and my microphone is on, my app records short
 *   clips of my own voice (skipping silence), sends them to `transcribe` (the organization's own
 *   speech-to-text server, via the API) and shares the text with the call over the data channel.
 * - Everyone shows the lines they receive, labelled with the speaker's name.
 */
export function useLiveCaptions(
  room: Room | null,
  opts: {
    enabled: boolean;
    myName: string;
    /** `forIdentity`: a clip of someone else's voice, sent for them (their app can't). */
    transcribe: (clip: Blob, forIdentity?: string) => Promise<string>;
    /** A recording session with a live transcript is running: everyone sends clips. */
    liveTranscript?: boolean;
  },
) {
  const [on, setOn] = React.useState(false);
  const [lines, setLines] = React.useState<CaptionLine[]>([]);
  const [history, setHistory] = React.useState<CaptionLine[]>([]);
  const [wanted, setWanted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const transcribe = React.useRef(opts.transcribe);
  transcribe.current = opts.transcribe;
  const myName = React.useRef(opts.myName);
  myName.current = opts.myName;
  const active = wanted || (!!opts.liveTranscript && opts.enabled);

  const add = React.useCallback((p: CallCaptionPacket) => {
    const line: CaptionLine = {
      id: p.id,
      name: p.name,
      text: p.text,
      at: p.at ?? Date.now(),
      speaker: p.speaker,
    };
    setLines((cur) =>
      cur.some((l) => l.id === p.id) ? cur : [...cur, { ...line, at: Date.now() }].slice(-4),
    );
    setHistory((cur) =>
      cur.some((l) => l.id === p.id) ? cur : [...cur, line].slice(-HISTORY_MAX),
    );
  }, []);

  // Old lines fade out.
  React.useEffect(() => {
    if (!lines.length) return;
    const t = setTimeout(
      () => setLines((cur) => cur.filter((l) => Date.now() - l.at < SHOW_MS)),
      1000,
    );
    return () => clearTimeout(t);
  }, [lines]);

  // A new call starts with captions off.
  React.useEffect(() => {
    setOn(false);
    setLines([]);
    setHistory([]);
    setError(null);
  }, [room]);

  // Receive captions from everyone (including my own, which I add locally).
  React.useEffect(() => {
    if (!room) return;
    const onData = (payload: Uint8Array, _p?: RemoteParticipant, _k?: unknown, topic?: string) => {
      if (topic !== CALL_CAPTIONS_TOPIC) return;
      try {
        const parsed = CallCaptionPacketSchema.safeParse(
          JSON.parse(new TextDecoder().decode(payload)),
        );
        if (parsed.success) add(parsed.data);
      } catch {
        /* not ours */
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, add]);

  // My preference, visible to the call; and whether this browser can send clips at all.
  React.useEffect(() => {
    if (!room || !opts.enabled) return;
    void room.localParticipant
      .setAttributes({ captions: on ? '1' : '', [CALL_CAPTIONS_SEND_ATTR]: pickMime() ? '' : '0' })
      .catch(() => undefined);
  }, [room, on, opts.enabled]);

  // Whether anyone wants captions (so I should send my speech).
  React.useEffect(() => {
    if (!room) return;
    const check = () =>
      setWanted(
        opts.enabled &&
          [room.localParticipant, ...room.remoteParticipants.values()].some((p) => wants(p)),
      );
    check();
    const evs = [
      RoomEvent.ParticipantAttributesChanged,
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
    ] as const;
    for (const e of evs) room.on(e, check);
    return () => {
      for (const e of evs) room.off(e, check);
    };
  }, [room, opts.enabled]);

  // Send my own speech while captions are active and my microphone is on.
  const [micTrack, setMicTrack] = React.useState<MediaStreamTrack | null>(null);
  React.useEffect(() => {
    if (!room) return;
    const read = () => {
      const pub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
      const t = pub && !pub.isMuted ? (pub.track?.mediaStreamTrack ?? null) : null;
      setMicTrack(t);
    };
    read();
    const evs = [
      RoomEvent.LocalTrackPublished,
      RoomEvent.LocalTrackUnpublished,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
      RoomEvent.ActiveDeviceChanged,
    ] as const;
    const onEv = (_x?: LocalTrackPublication | unknown) => read();
    for (const e of evs) room.on(e, onEv);
    return () => {
      for (const e of evs) room.off(e, onEv);
    };
  }, [room]);

  const share = React.useCallback(
    (text: string, name: string, speaker: string) => {
      if (!room) return;
      const packet: CallCaptionPacket = {
        id: `${speaker}:${Date.now()}`,
        name,
        text,
        speaker,
        at: Date.now(),
      };
      add(packet);
      void room.localParticipant
        .publishData(new TextEncoder().encode(JSON.stringify(packet)), {
          reliable: true,
          topic: CALL_CAPTIONS_TOPIC,
        })
        .catch(() => undefined);
    },
    [room, add],
  );

  // My own speech.
  React.useEffect(() => {
    if (!room || !active || !micTrack) return;
    const mime = pickMime();
    if (!mime) {
      setError('This browser can’t send captions. You still see everyone else’s.');
      return;
    }
    return clipLoop(micTrack, mime, (clip) =>
      transcribe
        .current(clip)
        .then((text) => {
          if (!text) return;
          setError(null);
          share(text, myName.current, room.localParticipant.identity);
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Captions failed')),
    );
  }, [active, micTrack, room, share]);

  // People whose app can't send (phones): the first app in the call that can, sends for them.
  const [proxied, setProxied] = React.useState<
    { identity: string; name: string; track: MediaStreamTrack }[]
  >([]);
  React.useEffect(() => {
    if (!room || !active || !pickMime()) {
      setProxied([]);
      return;
    }
    const read = () => {
      const all: Participant[] = [room.localParticipant, ...room.remoteParticipants.values()];
      const canSend = all
        .filter((p) => p.attributes?.[CALL_CAPTIONS_SEND_ATTR] !== '0')
        .map((p) => p.identity)
        .sort();
      if (canSend[0] !== room.localParticipant.identity) return setProxied([]);
      const out: { identity: string; name: string; track: MediaStreamTrack }[] = [];
      for (const p of room.remoteParticipants.values()) {
        if (p.attributes?.[CALL_CAPTIONS_SEND_ATTR] !== '0') continue;
        const pub = p.getTrackPublication(Track.Source.Microphone);
        const t = pub && !pub.isMuted ? pub.track?.mediaStreamTrack : undefined;
        if (t) out.push({ identity: p.identity, name: p.name || 'Someone', track: t });
      }
      setProxied((cur) =>
        cur.length === out.length && cur.every((c, i) => c.track === out[i]!.track) ? cur : out,
      );
    };
    read();
    const evs = [
      RoomEvent.ParticipantAttributesChanged,
      RoomEvent.ParticipantConnected,
      RoomEvent.ParticipantDisconnected,
      RoomEvent.TrackSubscribed,
      RoomEvent.TrackUnsubscribed,
      RoomEvent.TrackMuted,
      RoomEvent.TrackUnmuted,
    ] as const;
    for (const e of evs) room.on(e, read);
    return () => {
      for (const e of evs) room.off(e, read);
    };
  }, [room, active]);
  React.useEffect(() => {
    const mime = pickMime();
    if (!room || !mime || !proxied.length) return;
    const stops = proxied.map((p) =>
      clipLoop(p.track, mime, (clip) =>
        transcribe
          .current(clip, p.identity)
          .then((text) => {
            if (text) share(text, p.name, p.identity);
          })
          .catch(() => undefined),
      ),
    );
    return () => stops.forEach((s) => s());
  }, [room, proxied, share]);

  return { on, setOn, lines, history, active, error };
}

/**
 * Records short clips of one voice track, skipping silence, and hands each voiced clip on.
 * Returns a function that stops it.
 */
function clipLoop(track: MediaStreamTrack, mime: string, onClip: (clip: Blob) => void) {
  let stopped = false;
  const stream = new MediaStream([track]);
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let voicedMs = 0;
  const meter = setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    if (Math.sqrt(sum / buf.length) > VOICE_RMS) voicedMs += 100;
  }, 100);
  let rec: MediaRecorder | null = null;
  const next = () => {
    if (stopped) return;
    const chunks: Blob[] = [];
    voicedMs = 0;
    rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32_000 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const voiced = voicedMs >= MIN_VOICED_MS;
      next();
      if (!voiced || !chunks.length) return;
      onClip(new Blob(chunks, { type: mime.split(';')[0] }));
    };
    rec.start();
    setTimeout(() => rec?.state === 'recording' && rec.stop(), CLIP_MS);
  };
  next();
  return () => {
    stopped = true;
    clearInterval(meter);
    if (rec?.state === 'recording') rec.stop();
    src.disconnect();
    void ctx.close();
  };
}

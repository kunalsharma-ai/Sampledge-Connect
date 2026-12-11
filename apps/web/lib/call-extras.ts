'use client';
import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client';
import { dtmfFrequencies, localRecordingName } from '@sampledge/contracts';

let toneCtx: AudioContext | null = null;

/** Plays a keypad key's two tones for a moment, like a phone. */
export function playDtmf(key: string, volume = 0.18, ms = 140) {
  const f = dtmfFrequencies(key);
  if (!f || typeof window === 'undefined') return;
  try {
    toneCtx ??= new AudioContext();
    const ctx = toneCtx;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    gain.connect(ctx.destination);
    const end = ctx.currentTime + ms / 1000;
    for (const hz of f) {
      const o = ctx.createOscillator();
      o.frequency.value = hz;
      o.connect(gain);
      o.start();
      o.stop(end);
    }
    gain.gain.setValueAtTime(volume, end - 0.02);
    gain.gain.linearRampToValueAtTime(0, end);
  } catch {
    /* no audio output: the key still goes to the call */
  }
}

/**
 * A recording made on this device (nothing goes to the server): the call's sound (your
 * microphone and everyone you hear), plus, for "screen and audio", the screen, window or tab
 * you pick. Saved as a .webm file when it stops.
 */
export interface LocalRecorder {
  kind: 'audio' | 'screen';
  startedAt: number;
  stop(): void;
}

function pickMime(video: boolean): string {
  const options = video
    ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  return options.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';
}

export function localRecordingSupported() {
  return typeof window !== 'undefined' && 'MediaRecorder' in window;
}

export async function startLocalRecording(
  room: Room,
  kind: 'audio' | 'screen',
  onStopped: (file: { name: string; url: string; size: number } | null) => void,
): Promise<LocalRecorder> {
  let display: MediaStream | null = null;
  if (kind === 'screen') {
    // Ask for the screen first: cancelling the picker cancels the recording.
    display = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: true,
    });
  }
  const ctx = new AudioContext();
  const mix = ctx.createMediaStreamDestination();
  const sources = new Map<string, MediaStreamAudioSourceNode>();
  const add = (id: string, track: MediaStreamTrack | undefined) => {
    if (!track || sources.has(id) || track.kind !== 'audio') return;
    const src = ctx.createMediaStreamSource(new MediaStream([track]));
    src.connect(mix);
    sources.set(id, src);
  };
  const addAll = () => {
    add(
      'me',
      room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack,
    );
    for (const p of room.remoteParticipants.values())
      for (const src of [Track.Source.Microphone, Track.Source.ScreenShareAudio]) {
        const t = p.getTrackPublication(src)?.track;
        add(`${p.identity}:${src}`, t?.mediaStreamTrack);
      }
  };
  addAll();
  display?.getAudioTracks().forEach((t, i) => add(`display:${i}`, t));
  const onTrack = (t: RemoteTrack) => {
    if (t.kind === Track.Kind.Audio) addAll();
  };
  room.on(RoomEvent.TrackSubscribed, onTrack);
  room.on(RoomEvent.LocalTrackPublished, addAll);

  const tracks = [...mix.stream.getAudioTracks(), ...(display?.getVideoTracks() ?? [])];
  const mimeType = pickMime(!!display);
  const rec = new MediaRecorder(new MediaStream(tracks), mimeType ? { mimeType } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  const startedAt = Date.now();
  let stopped = false;
  const cleanup = () => {
    room.off(RoomEvent.TrackSubscribed, onTrack);
    room.off(RoomEvent.LocalTrackPublished, addAll);
    display?.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => undefined);
  };
  rec.onstop = () => {
    cleanup();
    if (!chunks.length) return onStopped(null);
    const blob = new Blob(chunks, {
      type: rec.mimeType || (display ? 'video/webm' : 'audio/webm'),
    });
    const name = localRecordingName(new Date(startedAt), 'webm');
    const url = URL.createObjectURL(blob);
    // Save it right away, and hand the link back so the call screen can offer it again.
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    onStopped({ name, url, size: blob.size });
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (rec.state !== 'inactive') rec.stop();
    else cleanup();
  };
  // Stopping the share from the browser's own bar stops the recording too.
  display?.getVideoTracks()[0]?.addEventListener('ended', stop);
  rec.start(1000);
  return { kind, startedAt, stop };
}

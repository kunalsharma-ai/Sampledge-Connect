'use client';
import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from 'livekit-client';
import {
  RECORD_CHUNK_EVERY_MS,
  type RecordingMode,
  type RecordingOptions,
} from '@sampledge/contracts';
import type { CallRecordsApi } from './call-records';
import { spoolAck, spoolDrop, spoolLeftovers, spoolPut } from './record-spool';

/**
 * The recorder (docs/call-records.md → How recording works). Runs in the app of the person who
 * pressed Record, only after everyone allowed it:
 *
 * - Audio: every voice in the call (my microphone, everyone I hear, shared screen sound) mixed
 *   into one track, recorded as Opus. Also made when only a transcript was asked for (the server
 *   deletes it after transcribing).
 * - Video: the call drawn into one 1280×720 picture (screen share large, cameras beside it, or a
 *   grid of cameras; name tiles for cameras that are off), with the same mixed sound.
 * - Every 5 seconds a piece of each file is uploaded. Pieces wait in memory and are retried with
 *   backoff until the server has them, so a dropped connection loses nothing; if this tab dies,
 *   the server keeps everything that arrived (a "partly saved" recording).
 * - Who is talking (the media server's active speakers) is sent as speaker turns, so the
 *   transcript can name each speaker.
 *
 * Nothing heavy runs on the server: it appends pieces to a file and stores it once.
 */
export interface RecorderStatus {
  startedAt: number;
  uploadedBytes: number;
  waitingPieces: number;
  /** Retrying after a failed upload (network). */
  retrying: boolean;
  error: string | null;
  finished: boolean;
  paused?: boolean;
}

function pick(types: string[]): string {
  return (
    types.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)) ??
    ''
  );
}

export function appRecordingSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof AudioContext !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype
  );
}

/** The stored picture of a browser recording (drawn at 1280×720, scaled). */
const OUT_W = 960;
const OUT_H = 540;
const FPS = 15;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Sends one file's pieces in order, retrying until the server has each. */
class PieceUploader {
  private queue: { seq: number; blob: Blob }[] = [];
  private seq: number;
  private acked: number;
  private running = false;
  private closed = false;
  private idle: (() => void)[] = [];
  bytes = 0;
  retrying = false;
  error: string | null = null;

  constructor(
    private readonly api: CallRecordsApi,
    private readonly recordId: string,
    readonly fileId: string,
    private readonly onChange: () => void,
    /** Pieces the server already has (a retried start of the same run). */
    startSeq = 0,
    private readonly startedAt = Date.now(),
  ) {
    this.seq = startSeq;
    this.acked = startSeq;
    // Held while this tab records the file, so another tab's recovery leaves it alone.
    void navigator.locks
      ?.request(spoolLockName(fileId), () => new Promise<void>((r) => (this.unlock = r)))
      .catch(() => undefined);
  }
  private unlock: (() => void) | null = null;
  release() {
    this.unlock?.();
  }

  get waiting() {
    return this.queue.length;
  }
  get sent() {
    return this.acked;
  }

  push(blob: Blob) {
    if (!blob.size) return;
    const seq = this.seq++;
    this.queue.push({ seq, blob });
    // Kept on this device until the server has it, so a crash or reload loses nothing.
    void spoolPut({
      fileId: this.fileId,
      seq,
      recordId: this.recordId,
      blob,
      startedAt: this.startedAt,
      at: Date.now(),
    });
    void this.pump();
  }

  close() {
    this.closed = true;
  }

  /** Resolves once every piece pushed so far is on the server. */
  drained(): Promise<void> {
    if (!this.queue.length && !this.running) return Promise.resolve();
    return new Promise((r) => this.idle.push(r));
  }

  private async pump() {
    if (this.running) return;
    this.running = true;
    let delay = 1000;
    while (this.queue.length) {
      const next = this.queue[0]!;
      try {
        const r = await this.api.putChunk(this.recordId, this.fileId, next.seq, next.blob);
        // The server already has up to r.nextSeq (a retry of a piece that did arrive).
        while (this.queue.length && this.queue[0]!.seq < r.nextSeq) {
          this.bytes += this.queue[0]!.blob.size;
          this.queue.shift();
        }
        this.acked = r.nextSeq;
        void spoolAck(this.fileId, r.nextSeq);
        if (r.gap && r.nextSeq < next.seq) {
          this.error = 'Some of the recording could not be sent.';
          this.queue = [];
        }
        this.retrying = false;
        delay = 1000;
      } catch (e) {
        const status = (e as { status?: number }).status ?? 0;
        if (status === 413 || status === 404 || status === 403) {
          this.error =
            status === 413
              ? 'Storage is full: the recording stopped saving.'
              : 'The recording ended on the server.';
          this.queue = [];
          break;
        }
        this.retrying = true;
        this.onChange();
        await sleep(delay);
        delay = Math.min(delay * 2, 30_000);
      }
      this.onChange();
    }
    this.running = false;
    for (const r of this.idle.splice(0)) r();
  }
}

export class CallRecorder {
  private ctx: AudioContext;
  private mix: MediaStreamAudioDestinationNode;
  /** The voices in the mix right now, by slot (`me`, `me:screen`, `<identity>:<source>`). */
  private slots = new Map<
    string,
    {
      track: MediaStreamTrack;
      src: MediaStreamAudioSourceNode;
      who: string;
      node: AnalyserNode;
      buf: Float32Array<ArrayBuffer>;
    }
  >();
  /** This recorder run (a reload is a new run: the server starts a new part for it). */
  private readonly instanceId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  private recorders: { rec: MediaRecorder; up: PieceUploader; kind: 'audio' | 'video' }[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private drawTimer: ReturnType<typeof setInterval> | null = null;
  private tick: Worker | null = null;
  private videos = new Map<string, HTMLVideoElement>();
  private turns: { identity: string; name: string; startMs: number; endMs: number }[] = [];
  private open = new Map<string, number>();
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private turnTimer: ReturnType<typeof setInterval> | null = null;
  private startedAt = 0;
  private stopping: Promise<void> | null = null;
  /** While paused: when it began. Paused time is left out of the file's timeline. */
  private pausedAt: number | null = null;
  status: RecorderStatus;

  constructor(
    private readonly room: Room,
    private readonly api: CallRecordsApi,
    private readonly recordId: string,
    private readonly sessionId: string,
    private readonly options: RecordingOptions,
    private readonly nameOf: (identity: string) => string,
    private readonly onStatus: (s: RecorderStatus) => void,
    /** What the picture shows (RECORDING_MODES): cameras, the shared screen, or both. */
    private readonly mode: RecordingMode = 'full',
  ) {
    this.ctx = new AudioContext();
    this.mix = this.ctx.createMediaStreamDestination();
    this.status = {
      startedAt: Date.now(),
      uploadedBytes: 0,
      waitingPieces: 0,
      retrying: false,
      error: null,
      finished: false,
    };
  }

  private emit() {
    this.status = {
      ...this.status,
      uploadedBytes: this.recorders.reduce((n, r) => n + r.up.bytes, 0),
      waitingPieces: this.recorders.reduce((n, r) => n + r.up.waiting, 0),
      retrying: this.recorders.some((r) => r.up.retrying),
      error: this.recorders.find((r) => r.up.error)?.up.error ?? this.status.error,
    };
    this.onStatus(this.status);
  }

  /**
   * Keeps the mix in step with the call: one input per voice (microphone and shared-screen
   * sound of each person). A person's track changes when they reload and rejoin, switch
   * microphone, or turn noise cancellation or a voice effect on or off; the old input goes
   * silent then, so it is swapped for the new track. Runs on track events and 4 times a second.
   */
  private syncAudio = () => {
    if (this.stopping) return;
    const want = new Map<string, { track: MediaStreamTrack; who: string }>();
    const lp = this.room.localParticipant;
    const add = (slot: string, who: string, track: MediaStreamTrack | undefined) => {
      if (track && track.kind === 'audio' && track.readyState === 'live')
        want.set(slot, { track, who });
    };
    add(
      'me',
      lp.identity,
      lp.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack,
    );
    add(
      'me:screen',
      lp.identity,
      lp.getTrackPublication(Track.Source.ScreenShareAudio)?.track?.mediaStreamTrack,
    );
    for (const p of this.room.remoteParticipants.values())
      for (const src of [Track.Source.Microphone, Track.Source.ScreenShareAudio])
        add(
          `${p.identity}:${src}`,
          p.identity,
          p.getTrackPublication(src)?.track?.mediaStreamTrack,
        );
    for (const [slot, have] of this.slots) {
      const next = want.get(slot);
      if (next && next.track === have.track) continue;
      have.src.disconnect();
      this.slots.delete(slot);
    }
    for (const [slot, { track, who }] of want) {
      if (this.slots.has(slot)) continue;
      const src = this.ctx.createMediaStreamSource(new MediaStream([track]));
      src.connect(this.mix);
      const node = this.ctx.createAnalyser();
      node.fftSize = 1024;
      src.connect(node);
      this.slots.set(slot, {
        track,
        src,
        who,
        node,
        buf: new Float32Array(node.fftSize) as Float32Array<ArrayBuffer>,
      });
    }
  };

  /** Who is talking now: loud enough here, or named by the media server. */
  private sampleLevels = () => {
    this.syncAudio();
    const talking = new Set(this.room.activeSpeakers.map((p) => p.identity));
    for (const m of this.slots.values()) {
      m.node.getFloatTimeDomainData(m.buf);
      let sum = 0;
      for (const v of m.buf) sum += v * v;
      if (Math.sqrt(sum / m.buf.length) > 0.015) talking.add(m.who);
    }
    this.setTalking(talking);
  };

  private onTrack = () => this.syncAudio();

  private onSpeakers = (speakers: Participant[]) => {
    this.setTalking(new Set(speakers.map((p) => p.identity)));
  };

  private setTalking(ids: Set<string>) {
    if (this.pausedAt !== null) return;
    const now = Date.now() - this.startedAt;
    for (const [id, since] of this.open)
      if (!ids.has(id)) {
        this.turns.push({ identity: id, name: this.nameOf(id), startMs: since, endMs: now });
        this.open.delete(id);
      }
    for (const id of ids) if (!this.open.has(id)) this.open.set(id, now);
  }

  private onDisconnected = () => {
    void this.stop();
  };

  /** Pause everything being recorded (the session was paused for the whole call). */
  pause() {
    if (this.pausedAt !== null || this.stopping) return;
    this.setTalking(new Set());
    this.pausedAt = Date.now();
    for (const r of this.recorders) if (r.rec.state === 'recording') r.rec.pause();
    this.status = { ...this.status, paused: true };
    this.emit();
  }

  resume() {
    if (this.pausedAt === null || this.stopping) return;
    // The timeline continues where it stopped: paused time is not in the files.
    this.startedAt += Date.now() - this.pausedAt;
    this.pausedAt = null;
    for (const r of this.recorders) if (r.rec.state === 'paused') r.rec.resume();
    this.status = { ...this.status, paused: false };
    this.emit();
  }

  async start(): Promise<void> {
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => undefined);
    this.syncAudio();
    this.room.on(RoomEvent.TrackSubscribed, this.onTrack);
    this.room.on(RoomEvent.TrackUnsubscribed, this.onTrack);
    this.room.on(RoomEvent.LocalTrackPublished, this.onTrack);
    this.room.on(RoomEvent.LocalTrackUnpublished, this.onTrack);
    this.room.on(RoomEvent.ActiveSpeakersChanged, this.onSpeakers);
    this.room.on(RoomEvent.Disconnected, this.onDisconnected);
    this.levelTimer = setInterval(this.sampleLevels, 250);
    const audio = this.mix.stream.getAudioTracks()[0]!;
    const plans: { kind: 'audio' | 'video'; stream: MediaStream; mime: string; bits: number }[] =
      [];
    if (this.options.audio || this.options.transcript)
      plans.push({
        kind: 'audio',
        stream: new MediaStream([audio]),
        mime: pick(['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']),
        bits: 64_000,
      });
    if (this.options.video) {
      const v = this.startCanvas();
      plans.push({
        kind: 'video',
        stream: new MediaStream([v, audio]),
        mime: pick([
          'video/webm;codecs=vp8,opus',
          'video/webm;codecs=vp9,opus',
          'video/webm',
          'video/mp4',
        ]),
        bits: 1_200_000,
      });
    }
    this.startedAt = Date.now();
    this.status.startedAt = this.startedAt;
    for (const p of plans) {
      const mimeType = p.mime || (p.kind === 'audio' ? 'audio/webm' : 'video/webm');
      const { fileId, nextSeq } = await this.api.createFile(this.recordId, {
        sessionId: this.sessionId,
        kind: p.kind,
        mimeType,
        instanceId: this.instanceId,
      });
      const up = new PieceUploader(
        this.api,
        this.recordId,
        fileId,
        () => this.emit(),
        nextSeq ?? 0,
        this.startedAt,
      );
      const rec = new MediaRecorder(p.stream, {
        ...(p.mime ? { mimeType: p.mime } : {}),
        ...(p.kind === 'audio' ? { audioBitsPerSecond: p.bits } : { videoBitsPerSecond: p.bits }),
      });
      rec.ondataavailable = (e) => up.push(e.data);
      this.recorders.push({ rec, up, kind: p.kind });
    }
    // The files' clock starts now (creating them took a moment).
    this.startedAt = Date.now();
    this.status.startedAt = this.startedAt;
    for (const r of this.recorders) r.rec.start(RECORD_CHUNK_EVERY_MS);
    this.turnTimer = setInterval(() => void this.flushTurns(), 15_000);
    this.emit();
  }

  /** Draws the call into one picture: screen share large, else a grid of cameras. */
  private startCanvas(): MediaStreamTrack {
    const W = 1280;
    const H = 720;
    const canvas = document.createElement('canvas');
    // Drawn as 1280×720 and stored at 960×540: the browser's own video encoder keeps up with
    // 15 pictures a second at this size on ordinary laptops (at 720p it dropped to 2–5).
    canvas.width = OUT_W;
    canvas.height = OUT_H;
    this.canvas = canvas;
    const g = canvas.getContext('2d')!;
    g.setTransform(OUT_W / W, 0, 0, OUT_H / H, 0, 0);
    const videoFor = (key: string, track: MediaStreamTrack | undefined) => {
      if (!track) return null;
      let v = this.videos.get(key);
      if (!v || (v.srcObject as MediaStream | null)?.getVideoTracks()[0] !== track) {
        v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.srcObject = new MediaStream([track]);
        void v.play().catch(() => undefined);
        this.videos.set(key, v);
      }
      return v.readyState >= 2 ? v : null;
    };
    const tile = (
      p: Participant,
      x: number,
      y: number,
      w: number,
      h: number,
      speaking: boolean,
    ) => {
      g.fillStyle = '#111827';
      g.fillRect(x, y, w, h);
      const cam = p.getTrackPublication(Track.Source.Camera);
      const v = cam?.isMuted ? null : videoFor(`${p.identity}:cam`, cam?.track?.mediaStreamTrack);
      if (v) {
        const r = Math.max(w / v.videoWidth, h / v.videoHeight);
        const dw = v.videoWidth * r;
        const dh = v.videoHeight * r;
        g.save();
        g.beginPath();
        g.rect(x, y, w, h);
        g.clip();
        g.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        g.restore();
      } else {
        const name = this.nameOf(p.identity);
        const initials = name
          .split(/\s+/)
          .map((s) => s[0])
          .join('')
          .slice(0, 2)
          .toUpperCase();
        const r = Math.min(w, h) * 0.18;
        g.fillStyle = '#1f6f5c';
        g.beginPath();
        g.arc(x + w / 2, y + h / 2 - 8, r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#fff';
        g.font = `600 ${Math.round(r * 0.8)}px system-ui, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(initials, x + w / 2, y + h / 2 - 8);
      }
      if (speaking) {
        g.strokeStyle = '#34d399';
        g.lineWidth = 4;
        g.strokeRect(x + 2, y + 2, w - 4, h - 4);
      }
      const label = this.nameOf(p.identity);
      g.font = '500 16px system-ui, sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      const tw = g.measureText(label).width + 16;
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillRect(x + 8, y + h - 34, tw, 26);
      g.fillStyle = '#fff';
      g.fillText(label, x + 16, y + h - 15);
    };
    const draw = () => {
      const lp = this.room.localParticipant;
      const everyone: Participant[] = [lp, ...this.room.remoteParticipants.values()];
      const speaking = new Set(this.room.activeSpeakers.map((s) => s.identity));
      g.fillStyle = '#070b14';
      g.fillRect(0, 0, W, H);
      // Video mode leaves shared screens out; screen mode shows only the shared screen.
      const sharer =
        this.mode === 'video'
          ? undefined
          : everyone.find((p) => p.getTrackPublication(Track.Source.ScreenShare)?.track);
      const gap = 8;
      if (this.mode === 'screen') {
        const sv = sharer
          ? videoFor(
              `${sharer.identity}:screen`,
              sharer.getTrackPublication(Track.Source.ScreenShare)?.track?.mediaStreamTrack,
            )
          : null;
        if (sv) {
          const r = Math.min(W / sv.videoWidth, H / sv.videoHeight);
          const dw = sv.videoWidth * r;
          const dh = sv.videoHeight * r;
          g.drawImage(sv, (W - dw) / 2, (H - dh) / 2, dw, dh);
          const label = `${this.nameOf(sharer!.identity)}’s screen`;
          g.font = '500 16px system-ui, sans-serif';
          g.textAlign = 'left';
          g.textBaseline = 'alphabetic';
          const tw = g.measureText(label).width + 16;
          g.fillStyle = 'rgba(0,0,0,0.55)';
          g.fillRect(12, H - 42, tw, 28);
          g.fillStyle = '#fff';
          g.fillText(label, 20, H - 22);
        } else {
          g.fillStyle = 'rgba(255,255,255,0.75)';
          g.font = '600 28px system-ui, sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText('Nobody is sharing a screen right now', W / 2, H / 2 - 18);
          g.font = '400 18px system-ui, sans-serif';
          g.fillStyle = 'rgba(255,255,255,0.55)';
          g.fillText('The voices are still being recorded.', W / 2, H / 2 + 20);
        }
      } else if (sharer) {
        const sv = videoFor(
          `${sharer.identity}:screen`,
          sharer.getTrackPublication(Track.Source.ScreenShare)?.track?.mediaStreamTrack,
        );
        const mainW = W - 260;
        if (sv) {
          const r = Math.min(mainW / sv.videoWidth, H / sv.videoHeight);
          const dw = sv.videoWidth * r;
          const dh = sv.videoHeight * r;
          g.drawImage(sv, (mainW - dw) / 2, (H - dh) / 2, dw, dh);
        }
        const side = everyone.slice(0, 5);
        const th = Math.min(140, (H - gap * (side.length + 1)) / side.length);
        side.forEach((p, i) =>
          tile(p, mainW + gap, gap + i * (th + gap), 260 - gap * 2, th, speaking.has(p.identity)),
        );
      } else {
        const n = Math.min(everyone.length, 16);
        const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
        const rows = Math.ceil(n / cols);
        const w = (W - gap * (cols + 1)) / cols;
        const h = (H - gap * (rows + 1)) / rows;
        everyone.slice(0, 16).forEach((p, i) => {
          tile(
            p,
            gap + (i % cols) * (w + gap),
            gap + Math.floor(i / cols) * (h + gap),
            w,
            h,
            speaking.has(p.identity),
          );
        });
      }
      // Recording mark and time, like a camera.
      const s = Math.floor(((this.pausedAt ?? Date.now()) - this.startedAt) / 1000);
      g.fillStyle = 'rgba(0,0,0,0.5)';
      g.fillRect(W - 128, 12, 116, 30);
      g.fillStyle = '#ff6b6b';
      g.beginPath();
      g.arc(W - 112, 27, 6, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.font = '600 15px system-ui, sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(
        `REC ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`,
        W - 100,
        27,
      );
    };
    const track = canvas.captureStream(0).getVideoTracks()[0]! as CanvasCaptureMediaStreamTrack;
    const frame = () => {
      draw();
      track.requestFrame();
    };
    frame();
    // A worker's timer keeps 15 a second even when the call tab is in the background.
    try {
      const w = new Worker('/recorder-tick.js');
      w.onmessage = frame;
      w.postMessage(Math.round(1000 / FPS));
      this.tick = w;
    } catch {
      this.drawTimer = setInterval(frame, 1000 / FPS);
    }
    return track;
  }

  private async flushTurns(final = false) {
    if (final) {
      const now = Date.now() - this.startedAt;
      for (const [id, since] of this.open)
        this.turns.push({ identity: id, name: this.nameOf(id), startMs: since, endMs: now });
      this.open.clear();
    }
    const fileId = (this.recorders.find((r) => r.kind === 'audio') ?? this.recorders[0])?.up.fileId;
    if (!fileId || !this.turns.length) return;
    const batch = this.turns.splice(0, 2000);
    try {
      await this.api.speakers(this.recordId, { fileId, turns: batch });
    } catch {
      this.turns.unshift(...batch); // next time
    }
  }

  /** Stops recording, sends what is left and tells the server each file is complete. */
  stop(): Promise<void> {
    if (this.stopping) return this.stopping;
    this.stopping = (async () => {
      if (this.levelTimer) clearInterval(this.levelTimer);
      this.room.off(RoomEvent.TrackSubscribed, this.onTrack);
      this.room.off(RoomEvent.TrackUnsubscribed, this.onTrack);
      this.room.off(RoomEvent.LocalTrackPublished, this.onTrack);
      this.room.off(RoomEvent.LocalTrackUnpublished, this.onTrack);
      this.room.off(RoomEvent.ActiveSpeakersChanged, this.onSpeakers);
      this.room.off(RoomEvent.Disconnected, this.onDisconnected);
      if (this.pausedAt !== null) this.resume();
      const durationMs = Date.now() - this.startedAt;
      await Promise.all(
        this.recorders.map(
          (r) =>
            new Promise<void>((res) => {
              if (r.rec.state === 'inactive') return res();
              r.rec.addEventListener('stop', () => res(), { once: true });
              r.rec.stop();
            }),
        ),
      );
      if (this.drawTimer) clearInterval(this.drawTimer);
      this.tick?.terminate();
      this.tick = null;
      if (this.turnTimer) clearInterval(this.turnTimer);
      for (const v of this.videos.values()) v.srcObject = null;
      void this.ctx.close().catch(() => undefined);
      await this.flushTurns(true);
      for (const r of this.recorders) {
        r.up.close();
        await r.up.drained();
        let tries = 0;
        while (tries < 8) {
          try {
            await this.api.complete(this.recordId, r.up.fileId, { durationMs, chunks: r.up.sent });
            void spoolDrop(r.up.fileId);
            break;
          } catch (e) {
            const status = (e as { status?: number }).status ?? 0;
            if (status && status < 500 && status !== 429) {
              void spoolDrop(r.up.fileId);
              break;
            }
            await sleep(Math.min(30_000, 1000 * 2 ** tries++));
          }
        }
      }
      for (const r of this.recorders) r.up.release();
      this.status = { ...this.status, finished: true };
      this.emit();
    })();
    return this.stopping;
  }
}

const spoolLockName = (fileId: string) => `sc-call-record-${fileId}`;

let recovering: Promise<number> | null = null;

/**
 * Sends the pieces an earlier run of this app recorded but couldn't send (the tab crashed,
 * reloaded or lost the network) and finishes those files. Runs once per page load, before a new
 * recording starts. Returns how many files it finished.
 */
export function recoverSpooledRecordings(api: CallRecordsApi): Promise<number> {
  recovering ??= (async () => {
    let done = 0;
    const left = await spoolLeftovers().catch(() => new Map<string, never[]>());
    for (const [fileId, pieces] of left) {
      const first = pieces[0];
      if (!first) continue;
      // Another tab is recording this file right now: not ours to finish.
      const free = navigator.locks
        ? await navigator.locks
            .request(spoolLockName(fileId), { ifAvailable: true }, (l) => !!l)
            .catch(() => true)
        : true;
      if (!free) continue;
      let next = 0;
      let gone = false;
      let offline = false;
      for (const p of pieces) {
        try {
          const r = await api.putChunk(p.recordId, fileId, p.seq, p.blob);
          next = r.nextSeq;
          if (r.gap && r.nextSeq < p.seq) break; // an earlier piece is lost: keep what's there
        } catch (e) {
          const status = (e as { status?: number }).status ?? 0;
          if (status >= 400 && status < 500)
            gone = true; // already stored or deleted
          else offline = true; // try again on the next load
          break;
        }
      }
      if (offline) continue;
      if (!gone && next > 0) {
        const last = pieces[pieces.length - 1]!;
        await api
          .complete(first.recordId, fileId, {
            durationMs: Math.max(0, last.at - first.startedAt),
            chunks: next,
          })
          .then(() => done++)
          .catch(() => undefined);
      }
      await spoolDrop(fileId);
    }
    return done;
  })();
  return recovering;
}

/**
 * Who is talking while the server recorder records the call. The media server's active
 * speakers become speaker turns for the server's file, so its transcript names each speaker.
 * Runs in the app of the person who started the recording (the server only accepts turns
 * from them).
 */
export class ServerSpeakerLog {
  private open = new Map<string, number>();
  private turns: { identity: string; name: string; startMs: number; endMs: number }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private room: Room,
    private api: CallRecordsApi,
    private recordId: string,
    readonly fileId: string,
    private startedAt: number,
    private nameOf: (identity: string) => string,
  ) {
    this.room.on(RoomEvent.ActiveSpeakersChanged, this.onSpeakers);
    this.onSpeakers(this.room.activeSpeakers);
    this.timer = setInterval(() => void this.flush(), 15_000);
  }

  private onSpeakers = (speakers: Participant[]) => {
    const now = Math.max(0, Date.now() - this.startedAt);
    // The server recorder joins as a hidden participant: never a speaker.
    const ids = new Set(speakers.map((p) => p.identity).filter((id) => !id.startsWith('EG_')));
    for (const [id, since] of this.open)
      if (!ids.has(id)) {
        if (now > since)
          this.turns.push({ identity: id, name: this.nameOf(id), startMs: since, endMs: now });
        this.open.delete(id);
      }
    for (const id of ids) if (!this.open.has(id)) this.open.set(id, now);
  };

  private async flush() {
    if (!this.turns.length) return;
    const batch = this.turns.splice(0, 2000);
    try {
      await this.api.speakers(this.recordId, { fileId: this.fileId, turns: batch });
    } catch {
      this.turns.unshift(...batch);
    }
  }

  /** The file ended (stop, pause or the call ended): send what is left. */
  async stop() {
    this.room.off(RoomEvent.ActiveSpeakersChanged, this.onSpeakers);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.onSpeakers([]);
    await this.flush();
  }
}

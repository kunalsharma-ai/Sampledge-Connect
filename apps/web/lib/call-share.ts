'use client';
import {
  AudioPresets,
  LocalAudioTrack,
  LocalVideoTrack,
  Track,
  type LocalParticipant,
  type Participant,
  type ScreenShareCaptureOptions,
  type TrackPublishOptions,
} from 'livekit-client';
import {
  CALL_ATTR_SHARE,
  CALL_SCREEN_SHARE_LAYER,
  CALL_SHARE_AUDIO_BITRATE,
  CALL_SHARE_VIDEO_LAYER,
  CALL_SHARE_VIDEO_MAX_BYTES,
  encodeCallShare,
  readCallShare,
  type CallShareInfo,
} from '@sampledge/contracts';

/**
 * Sharing in a video call (docs/calls.md → "Share your screen or play a video"):
 * - a screen, window or tab with its sound, through the browser's picker;
 * - a video file played for everyone: it plays here, the picture and soundtrack are captured
 *   from the player and sent as the screen-share tracks, so the file never leaves this device.
 */

export type ShareSurface = 'screen' | 'tab';

/**
 * Sound is captured raw (no echo cancelling or noise suppression, which would eat music) and
 * sent as stereo music quality.
 */
const SHARE_AUDIO: ScreenShareCaptureOptions['audio'] = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
  channelCount: 2,
};
export const SHARE_AUDIO_PUBLISH: TrackPublishOptions = {
  source: Track.Source.ScreenShareAudio,
  audioPreset: { maxBitrate: CALL_SHARE_AUDIO_BITRATE },
  dtx: false,
  red: false,
  forceStereo: true,
};

export function screenShareCapture(surface: ShareSurface): ScreenShareCaptureOptions {
  return {
    audio: SHARE_AUDIO,
    // A tab is where a playing video's sound can always be shared ("Also share tab audio").
    video: { displaySurface: surface === 'tab' ? 'browser' : 'monitor' },
    systemAudio: 'include',
    surfaceSwitching: 'include',
    selfBrowserSurface: 'exclude',
    suppressLocalAudioPlayback: false,
    contentHint: surface === 'tab' ? 'motion' : 'detail',
    resolution: { width: 1920, height: 1080, frameRate: CALL_SCREEN_SHARE_LAYER.fps },
  };
}

export function screenSharePublish(surface: ShareSurface): TrackPublishOptions {
  return {
    audioPreset: AudioPresets.musicHighQualityStereo,
    dtx: false,
    red: false,
    forceStereo: true,
    screenShareEncoding:
      surface === 'tab'
        ? CALL_SHARE_VIDEO_LAYER
        : {
            maxBitrate: CALL_SCREEN_SHARE_LAYER.maxBitrate,
            maxFramerate: CALL_SCREEN_SHARE_LAYER.fps,
          },
  };
}

/** Shares a screen or tab and tells everyone what it is. Returns whether sound came along. */
export async function startScreenShare(
  lp: LocalParticipant,
  surface: ShareSurface,
): Promise<{ sound: boolean }> {
  await lp.setScreenShareEnabled(true, screenShareCapture(surface), screenSharePublish(surface));
  const sound = !!lp.getTrackPublication(Track.Source.ScreenShareAudio)?.track;
  await setShareAttr(lp, { kind: 'screen', title: '', sound });
  return { sound };
}

export async function setShareAttr(lp: LocalParticipant, info: CallShareInfo | null) {
  await lp
    .setAttributes({ [CALL_ATTR_SHARE]: info ? encodeCallShare(info) : '' })
    .catch(() => undefined);
}

export function shareInfoOf(p: Participant): CallShareInfo | null {
  return readCallShare(p.attributes?.[CALL_ATTR_SHARE]);
}

/** Whether this browser can play a file into a call (needs HTMLMediaElement.captureStream). */
export function canShareVideoFile(): boolean {
  if (typeof document === 'undefined') return false;
  const v = document.createElement('video') as HTMLVideoElement & {
    captureStream?: unknown;
    mozCaptureStream?: unknown;
  };
  return typeof v.captureStream === 'function' || typeof v.mozCaptureStream === 'function';
}

export interface VideoShareState {
  title: string;
  playing: boolean;
  ended: boolean;
  current: number;
  duration: number;
  /** How loud it plays for me (0-1). Everyone else hears it at full level. */
  volume: number;
  muted: boolean;
  loop: boolean;
  /** The file has no sound track (or the browser could not capture it). */
  silent: boolean;
}

type CapturingVideo = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

/**
 * Plays a local video file and sends it to the call. One per tab; `stop()` unpublishes the
 * tracks, frees the file and clears the "is playing" attribute.
 */
export class VideoFileShare {
  readonly el: CapturingVideo;
  private url: string;
  private stream: MediaStream | null = null;
  private videoTrack: LocalVideoTrack | null = null;
  private audioTrack: LocalAudioTrack | null = null;
  private listeners = new Set<() => void>();
  private stopped = false;
  state: VideoShareState;

  private constructor(
    private lp: LocalParticipant,
    private file: File,
    private onStopped: () => void,
  ) {
    this.url = URL.createObjectURL(file);
    const el = document.createElement('video') as CapturingVideo;
    el.src = this.url;
    el.playsInline = true;
    el.preload = 'auto';
    el.setAttribute('data-testid', 'call-share-source');
    // Kept in the page (decoding pauses for detached players in some browsers) but invisible:
    // the stage shows the captured picture, exactly what everyone else sees.
    Object.assign(el.style, {
      position: 'fixed',
      left: '0',
      bottom: '0',
      width: '2px',
      height: '2px',
      opacity: '0.01',
      pointerEvents: 'none',
      zIndex: '-1',
    });
    document.body.appendChild(el);
    this.el = el;
    this.state = {
      title: file.name,
      playing: false,
      ended: false,
      current: 0,
      duration: 0,
      volume: 0.6,
      muted: false,
      loop: false,
      silent: false,
    };
    el.volume = this.state.volume;
    const sync = () => this.emit();
    for (const e of [
      'play',
      'pause',
      'timeupdate',
      'durationchange',
      'volumechange',
      'ended',
      'seeked',
    ])
      el.addEventListener(e, sync);
  }

  static async start(
    lp: LocalParticipant,
    file: File,
    onStopped: () => void,
  ): Promise<VideoFileShare> {
    if (!file.type.startsWith('video/') && !/\.(mp4|m4v|webm|ogv|mov)$/i.test(file.name))
      throw new Error('Pick a video file (MP4, WebM or MOV).');
    if (file.size > CALL_SHARE_VIDEO_MAX_BYTES) throw new Error('That video is over 4 GB.');
    const s = new VideoFileShare(lp, file, onStopped);
    try {
      await s.load();
      await s.publish();
      return s;
    } catch (e) {
      await s.stop();
      throw e;
    }
  }

  private load() {
    return new Promise<void>((resolve, reject) => {
      const el = this.el;
      const done = () => {
        el.removeEventListener('loadeddata', done);
        el.removeEventListener('error', fail);
        resolve();
      };
      const fail = () => {
        el.removeEventListener('loadeddata', done);
        el.removeEventListener('error', fail);
        reject(new Error('This browser can’t play that video. Try an MP4 (H.264) or WebM file.'));
      };
      el.addEventListener('loadeddata', done);
      el.addEventListener('error', fail);
      el.load();
    });
  }

  private capture(): MediaStream {
    const el = this.el;
    if (typeof el.captureStream === 'function') return el.captureStream();
    if (typeof el.mozCaptureStream === 'function') return el.mozCaptureStream();
    throw new Error('This browser can’t play a video into a call. Use Chrome, Edge or Firefox.');
  }

  private async publish() {
    // Start playing first: the captured stream only gets its tracks once frames flow.
    await this.el.play();
    const stream = this.capture();
    this.stream = stream;
    const v = await waitForTrack(stream, 'video');
    if (!v) throw new Error('Could not read the video’s picture.');
    const a = stream.getAudioTracks()[0] ?? (await waitForTrack(stream, 'audio', 600));
    this.videoTrack = new LocalVideoTrack(v, undefined, true);
    this.videoTrack.source = Track.Source.ScreenShare;
    if ('contentHint' in v) v.contentHint = 'motion';
    await this.lp.publishTrack(this.videoTrack, {
      source: Track.Source.ScreenShare,
      name: 'video-file',
      simulcast: false,
      videoEncoding: CALL_SHARE_VIDEO_LAYER,
      degradationPreference: 'maintain-framerate',
    });
    if (a) {
      this.audioTrack = new LocalAudioTrack(a, undefined, true);
      this.audioTrack.source = Track.Source.ScreenShareAudio;
      await this.lp.publishTrack(this.audioTrack, {
        ...SHARE_AUDIO_PUBLISH,
        name: 'video-file-audio',
      });
    }
    this.state.silent = !a;
    // Replaying after the end (or seeking in some browsers) gives the stream new tracks.
    stream.addEventListener('addtrack', (ev) => void this.swap(ev.track));
    await setShareAttr(this.lp, { kind: 'video', title: this.file.name, sound: !!a });
    this.emit();
  }

  private async swap(t: MediaStreamTrack) {
    if (this.stopped) return;
    if (t.kind === 'video' && this.videoTrack) await this.videoTrack.replaceTrack(t, true);
    if (t.kind === 'audio') {
      if (this.audioTrack) await this.audioTrack.replaceTrack(t, true);
      else {
        this.audioTrack = new LocalAudioTrack(t, undefined, true);
        this.audioTrack.source = Track.Source.ScreenShareAudio;
        await this.lp.publishTrack(this.audioTrack, {
          ...SHARE_AUDIO_PUBLISH,
          name: 'video-file-audio',
        });
        this.state.silent = false;
      }
    }
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    const el = this.el;
    this.state = {
      ...this.state,
      playing: !el.paused && !el.ended,
      ended: el.ended,
      current: el.currentTime,
      duration: Number.isFinite(el.duration) ? el.duration : 0,
      volume: el.volume,
      muted: el.muted,
      loop: el.loop,
    };
    for (const l of this.listeners) l();
  }

  async togglePlay() {
    if (this.el.paused || this.el.ended) {
      if (this.el.ended) this.el.currentTime = 0;
      await this.el.play().catch(() => undefined);
    } else this.el.pause();
  }
  seek(seconds: number) {
    const d = Number.isFinite(this.el.duration) ? this.el.duration : 0;
    this.el.currentTime = Math.max(0, d ? Math.min(seconds, d - 0.05) : seconds);
  }
  skip(by: number) {
    this.seek(this.el.currentTime + by);
  }
  /** Only changes what I hear; the call always gets the full soundtrack. */
  setVolume(v: number) {
    this.el.volume = Math.min(1, Math.max(0, v));
    if (this.el.muted && v > 0) this.el.muted = false;
  }
  toggleMute() {
    this.el.muted = !this.el.muted;
  }
  setLoop(on: boolean) {
    this.el.loop = on;
    this.emit();
  }

  async stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.el.pause();
    for (const t of [this.videoTrack, this.audioTrack]) {
      if (!t) continue;
      await this.lp.unpublishTrack(t, true).catch(() => undefined);
      t.stop();
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.el.removeAttribute('src');
    this.el.load();
    this.el.remove();
    URL.revokeObjectURL(this.url);
    await setShareAttr(this.lp, null);
    this.listeners.clear();
    this.onStopped();
  }
}

function waitForTrack(
  stream: MediaStream,
  kind: 'audio' | 'video',
  timeout = 3000,
): Promise<MediaStreamTrack | null> {
  const now = kind === 'video' ? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const t = setTimeout(() => {
      stream.removeEventListener('addtrack', on);
      resolve(null);
    }, timeout);
    const on = (ev: MediaStreamTrackEvent) => {
      if (ev.track.kind !== kind) return;
      clearTimeout(t);
      stream.removeEventListener('addtrack', on);
      resolve(ev.track);
    };
    stream.addEventListener('addtrack', on);
  });
}

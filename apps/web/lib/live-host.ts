'use client';
import * as React from 'react';
import {
  AudioPresets,
  ConnectionQuality,
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  VideoPreset,
  createLocalAudioTrack,
  createLocalScreenTracks,
  createLocalVideoTrack,
  type LocalAudioTrack,
  type LocalTrack,
  type LocalVideoTrack,
} from 'livekit-client';
import {
  LIVE_GUEST_VIDEO,
  LIVE_SCREEN_VIDEO,
  LIVE_THUMB_EVERY_MS,
  LIVE_THUMB_MAX_BYTES,
  LIVE_VIDEO,
  type CallBackgroundChoice,
  type CreateLiveRequest,
  type LiveJoin,
  type LiveOrientation,
  type LiveQuality,
  type LiveSummary,
  type LiveVideoLayer,
  type LiveView,
} from '@sampledge/contracts';
import { loadDevicePrefs, saveDevicePrefs } from './call-devices';
import {
  applyEffects,
  effectsBackground,
  type CameraTarget,
  type Effects,
} from './call-backgrounds';
import { followFilters, holdFilters } from './camera-filters';
import { ApiFailure } from './api';
import type { LiveApi } from './live';
import { beforeRetry, followTracks, type LiveTracks } from './live-tracks';

/**
 * This browser's own broadcast (docs/vibelive.md → Hosting), or its place on screen in somebody
 * else's. It lives outside the screens, so opening another section never ends it; the screens
 * only show and steer it.
 */
export interface HostState {
  /** `ready`: connected and sending, nobody sees it before `start`. `guest`: in another's. */
  phase: 'off' | 'preview' | 'connecting' | 'ready' | 'live' | 'guest' | 'ended';
  liveId: string | null;
  video: LocalVideoTrack | null;
  audio: LocalAudioTrack | null;
  /** Your own screen, while you share it. */
  screen: LocalTrack | null;
  /** The others on screen. */
  tracks: LiveTracks;
  /** The browser waits for a tap before it plays them. */
  soundBlocked: boolean;
  camOn: boolean;
  micOn: boolean;
  /** Behind me in this broadcast; every broadcast starts with my own room. */
  background: CallBackgroundChoice;
  /** That background is the blur. */
  blur: boolean;
  /** Why the camera or microphone can't be used. */
  camError: string | null;
  micError: string | null;
  link: 'ok' | 'reconnecting' | 'elsewhere';
  /** When the connection was lost; null while it is there. */
  lostAt: number | null;
  /** The connection is there but can't carry a good picture. */
  weak: boolean;
  summary: LiveSummary | null;
  /** The stage is put away; a button brings it back. */
  small: boolean;
}
const OFF: HostState = {
  phase: 'off',
  liveId: null,
  video: null,
  audio: null,
  screen: null,
  tracks: {},
  soundBlocked: false,
  camOn: true,
  micOn: true,
  background: { kind: 'none' },
  blur: false,
  camError: null,
  micError: null,
  link: 'ok',
  lostAt: null,
  weak: false,
  summary: null,
  small: false,
};

const mediaError = (e: unknown, what: 'camera' | 'microphone'): string => {
  const name = (e as Error)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return `Allow the ${what} for this site in your browser, then try again.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return `No ${what} was found on this device.`;
  if (name === 'NotReadableError') return `Another app is using your ${what}.`;
  return `Your ${what} couldn’t be started.`;
};
const layer = (l: LiveVideoLayer, tall: boolean) =>
  new VideoPreset(tall ? l.short : l.long, tall ? l.long : l.short, l.maxBitrate, l.fps);

/** Put out, or the broadcast is over: not a lost connection. */
const OUT = [
  DisconnectReason.PARTICIPANT_REMOVED,
  DisconnectReason.ROOM_DELETED,
  DisconnectReason.ROOM_CLOSED,
];

class LiveHost {
  private state = OFF;
  private readonly listeners = new Set<() => void>();
  private room: Room | null = null;
  private api: LiveApi | null = null;
  private quality: LiveQuality = '720p';
  private orientation: LiveOrientation = 'landscape';
  private facing: 'user' | 'environment' = 'user';
  /** The host asked to end it; the room closing meanwhile is not a lost connection. */
  private ending = false;
  private thumbs: ReturnType<typeof setInterval> | null = null;
  /** Goes up whenever the current broadcast or preview is given up; late answers are dropped. */
  private turn = 0;

  get = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  private set(patch: Partial<HostState>) {
    this.state = { ...this.state, ...patch };
    this.followFilters(this.state.phase !== 'off' && this.state.phase !== 'ended');
    for (const fn of this.listeners) fn();
  }

  setSmall(small: boolean) {
    this.set({ small });
  }

  // ─── camera and microphone ────────────────────────────────────────────────

  async preview(quality: LiveQuality, orientation: LiveOrientation) {
    const same = this.quality === quality && this.orientation === orientation;
    this.quality = quality;
    this.orientation = orientation;
    if (this.state.phase === 'guest') return;
    if (this.state.phase === 'off' || this.state.phase === 'ended') {
      this.set({ ...OFF, phase: 'preview' });
      await Promise.all([this.openCamera(), this.openMic()]);
    } else if (this.state.phase === 'preview' && !same) await this.openCamera();
  }

  async openCamera() {
    const turn = this.turn;
    this.state.video?.stop();
    this.set({ video: null, camError: null });
    const tall = this.orientation === 'portrait';
    const p = LIVE_VIDEO[this.quality].top;
    const { videoinput } = loadDevicePrefs();
    try {
      const video = await createLocalVideoTrack({
        ...(videoinput ? { deviceId: videoinput } : { facingMode: this.facing }),
        resolution: {
          width: tall ? p.short : p.long,
          height: tall ? p.long : p.short,
          frameRate: p.fps,
          aspectRatio: tall ? p.short / p.long : p.long / p.short,
        },
      });
      if (turn !== this.turn) return video.stop();
      this.set({ video, camOn: true });
      await this.setEffects({});
    } catch (e) {
      if (turn === this.turn) this.set({ camOn: false, camError: mediaError(e, 'camera') });
    }
  }
  async openMic() {
    const turn = this.turn;
    this.state.audio?.stop();
    this.set({ audio: null, micError: null });
    const { audioinput } = loadDevicePrefs();
    try {
      const audio = await createLocalAudioTrack({
        ...(audioinput ? { deviceId: audioinput } : {}),
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
      if (turn !== this.turn) return audio.stop();
      this.set({ audio, micOn: true });
    } catch (e) {
      if (turn === this.turn) this.set({ micOn: false, micError: mediaError(e, 'microphone') });
    }
  }

  async setCam(on: boolean) {
    const { video } = this.state;
    if (!video) return on ? this.reopen('camera') : undefined;
    this.set({ camOn: on });
    try {
      await (on ? video.unmute() : video.mute());
    } catch (e) {
      this.set({ camOn: false, camError: mediaError(e, 'camera') });
    }
  }
  async setMic(on: boolean) {
    const { audio } = this.state;
    if (!audio) return on ? this.reopen('microphone') : undefined;
    this.set({ micOn: on });
    await (on ? audio.unmute() : audio.mute());
  }
  /** Turned on for the first time while already connected. */
  private async reopen(what: 'camera' | 'microphone') {
    await (what === 'camera' ? this.openCamera() : this.openMic());
    if (this.room) await this.publish(this.room);
  }

  async useDevice(kind: 'videoinput' | 'audioinput', deviceId: string) {
    saveDevicePrefs({ ...loadDevicePrefs(), [kind]: deviceId });
    const track = kind === 'videoinput' ? this.state.video : this.state.audio;
    if (track) await track.setDeviceId(deviceId);
    else if (kind === 'videoinput') await this.openCamera();
    else await this.openMic();
    this.set({});
  }
  /** Front and back on phones, the next camera on computers. */
  async nextCamera() {
    const { video } = this.state;
    if (!video) return;
    const cams = await Room.getLocalDevices('videoinput');
    if (matchMedia('(pointer: coarse)').matches) {
      this.facing = this.facing === 'user' ? 'environment' : 'user';
      await video.restartTrack({ facingMode: this.facing });
    } else if (cams.length > 1) {
      const at = cams.findIndex(
        (c) => c.deviceId === video.mediaStreamTrack.getSettings().deviceId,
      );
      await video.setDeviceId(cams[(at + 1) % cams.length]!.deviceId);
    }
    this.set({});
  }
  /** My camera for the effects (docs/camera-filters.md); they stay when it is opened again. */
  readonly camera: CameraTarget = { track: () => this.state.video };
  /** False: they can't run here. */
  async setEffects(patch: Partial<Effects>): Promise<boolean> {
    try {
      await applyEffects(this.camera, patch);
      return true;
    } catch {
      this.set({ camError: 'Camera effects don’t work on this device.' });
      return false;
    }
  }
  /** Face filters stay on my camera while the broadcast is open, whatever screen shows it. */
  private letGo: (() => void) | null = null;
  private followFilters(on: boolean) {
    if (on === !!this.letGo) return;
    this.letGo?.();
    this.letGo = null;
    if (!on) return;
    const release = holdFilters('call');
    const stop = followFilters((f) => void this.setEffects(f));
    this.letGo = () => {
      stop();
      release();
    };
  }
  /** `image`: the picture to show for it, when it is one. */
  async setBackground(background: CallBackgroundChoice, image: string | null) {
    this.set({ background, blur: background.kind === 'blur' });
    if (await this.setEffects({ background: effectsBackground(background, image) })) return;
    this.set({ background: { kind: 'none' }, blur: false });
  }
  setBlur(on: boolean) {
    return this.setBackground({ kind: on ? 'blur' : 'none' }, null);
  }

  // ─── the broadcast ────────────────────────────────────────────────────────

  /** Connects and sends; the countdown runs next, then `start`. */
  async prepare(api: LiveApi, req: CreateLiveRequest, cover: Blob | null): Promise<void> {
    const turn = ++this.turn;
    this.api = api;
    this.set({ phase: 'connecting', summary: null });
    let id: string | null = null;
    try {
      const r = await api.req<LiveJoin>('POST', '', req);
      id = r.live.liveId;
      if (turn !== this.turn) throw new Error('cancelled');
      this.set({ liveId: id });
      if (cover) await api.upload(`/${id}/cover`, cover);
      await this.connect(r, turn);
      this.set({ phase: 'ready' });
    } catch (e) {
      // The place is given back at once.
      if (id) void api.req('POST', `/${id}/end`).catch(() => undefined);
      if (turn !== this.turn) return;
      await this.drop();
      this.set({ phase: 'preview', liveId: null });
      throw e;
    }
  }

  async start(): Promise<void> {
    const { liveId, phase } = this.state;
    if (phase !== 'ready' || !liveId) return;
    await this.api!.req<LiveView>('POST', `/${liveId}/start`);
    if (this.state.liveId !== liveId) return;
    this.set({ phase: 'live', small: false });
    this.startThumbs();
  }

  /** Back into a broadcast that is still open: after a reload, or from another device. */
  async resume(api: LiveApi, live: LiveView): Promise<void> {
    if (this.state.liveId === live.liveId && this.state.phase === 'live') return;
    const turn = ++this.turn;
    this.api = api;
    this.quality = live.quality;
    this.orientation = live.orientation;
    if (!this.state.video && !this.state.audio) {
      this.set({ ...OFF, phase: 'connecting', liveId: live.liveId });
      await Promise.all([this.openCamera(), this.openMic()]);
    } else this.set({ phase: 'connecting', liveId: live.liveId, link: 'ok' });
    try {
      await this.connect(await api.req<LiveJoin>('POST', `/${live.liveId}/join`), turn);
      if (live.state === 'starting') await api.req('POST', `/${live.liveId}/start`);
      if (turn !== this.turn) return;
      this.set({ phase: 'live' });
      this.startThumbs();
    } catch (e) {
      if (turn === this.turn) await this.close();
      throw e;
    }
  }

  // ─── on screen in somebody else's broadcast ───────────────────────────────

  /** After the preview: takes the place the host offered and sends. */
  async joinAsGuest(api: LiveApi, liveId: string, consent: boolean): Promise<void> {
    const turn = ++this.turn;
    this.api = api;
    this.set({ phase: 'connecting' });
    try {
      const r = await api.req<LiveJoin>('POST', `/${liveId}/stage/join`, { consent });
      if (turn !== this.turn) return;
      this.set({ liveId, phase: 'guest' });
      await this.connect(r, turn);
    } catch (e) {
      if (turn !== this.turn) return;
      await this.drop();
      this.set({ phase: 'preview', liveId: null });
      throw e;
    }
  }
  async leaveAsGuest(): Promise<void> {
    const { liveId, phase } = this.state;
    if (phase !== 'guest') return;
    await this.close();
    await this.api!.req('POST', `/${liveId}/stage/leave`).catch(() => undefined);
  }
  /** The host changed what you may use; the media server has cut the rest already. */
  async allowed(may: { mic: boolean; cam: boolean; screen: boolean }) {
    if (this.state.phase !== 'guest' || !this.room) return;
    this.may = may;
    if (!may.screen && this.state.screen) await this.stopScreen();
    await this.publish(this.room);
  }
  private may = { mic: true, cam: true, screen: true };

  // ─── sharing the screen ───────────────────────────────────────────────────

  /** The browser asks what to share: a screen, a window or a tab. Again = something else. */
  async shareScreen(): Promise<void> {
    if (!this.room) return;
    const tracks = await createLocalScreenTracks({
      audio: true,
      resolution: {
        width: LIVE_SCREEN_VIDEO.long,
        height: LIVE_SCREEN_VIDEO.short,
        frameRate: LIVE_SCREEN_VIDEO.fps,
      },
      contentHint: 'detail',
    });
    const room = this.room;
    if (!room) return tracks.forEach((t) => t.stop());
    await this.stopScreen();
    const video = tracks.find((t) => t.kind === Track.Kind.Video)!;
    // "Stop sharing" in the browser's own bar.
    video.once('ended', () => void this.stopScreen());
    for (const t of tracks)
      await room.localParticipant.publishTrack(t, {
        source: t === video ? Track.Source.ScreenShare : Track.Source.ScreenShareAudio,
        simulcast: false,
        videoEncoding: {
          maxBitrate: LIVE_SCREEN_VIDEO.maxBitrate,
          maxFramerate: LIVE_SCREEN_VIDEO.fps,
        },
      });
    this.set({ screen: video });
  }
  async stopScreen(): Promise<void> {
    const lp = this.room?.localParticipant;
    this.state.screen?.stop();
    this.set({ screen: null });
    for (const s of [Track.Source.ScreenShare, Track.Source.ScreenShareAudio]) {
      const t = lp?.getTrackPublication(s)?.track;
      if (t) await lp!.unpublishTrack(t, true).catch(() => undefined);
    }
  }
  startSound() {
    void this.room?.startAudio();
  }

  private async connect(r: LiveJoin, turn: number) {
    const room = new Room({
      dynacast: true,
      // Asking "leave this page?" must not end it; really leaving does (`pagehide` below).
      disconnectOnPageLeave: false,
      stopLocalTrackOnUnpublish: false,
    });
    // Pictures can arrive before connecting is done.
    let seen: LiveTracks = {};
    followTracks(room, (tracks) => {
      seen = tracks;
      if (this.room === room) this.set({ tracks });
    });
    room.on(RoomEvent.AudioPlaybackStatusChanged, () =>
      this.set({ soundBlocked: !room.canPlaybackAudio }),
    );
    room.on(RoomEvent.Reconnecting, () => this.lost());
    room.on(RoomEvent.Reconnected, () => this.set({ link: 'ok', lostAt: null }));
    room.on(RoomEvent.ConnectionQualityChanged, (q, p) => {
      if (p === room.localParticipant)
        this.set({ weak: q === ConnectionQuality.Poor || q === ConnectionQuality.Lost });
    });
    room.on(RoomEvent.Disconnected, (why) => {
      if (this.room !== room) return;
      this.room = null;
      if (why === DisconnectReason.DUPLICATE_IDENTITY) this.set({ link: 'elsewhere' });
      else if (this.state.phase === 'guest' && OUT.includes(why!)) void this.close();
      else if (['live', 'guest'].includes(this.state.phase) && !this.ending)
        void this.comeBack(turn);
    });
    await room.connect(r.join.url, r.join.token, { autoSubscribe: true });
    if (turn !== this.turn) return void room.disconnect(false);
    this.room = room;
    this.may = { mic: true, cam: true, screen: true };
    this.set({ tracks: seen, soundBlocked: !room.canPlaybackAudio });
    window.addEventListener('pagehide', this.leave);
    await this.publish(room);
    this.set({ link: 'ok', lostAt: null, weak: false });
  }
  private lost() {
    this.set({ link: 'reconnecting', lostAt: this.state.lostAt ?? Date.now() });
  }

  /** Viewers are told at once, not after the connection times out. */
  private leave = () => void this.room?.disconnect(false);

  private async publish(room: Room) {
    const { video, audio } = this.state;
    const lp = room.localParticipant;
    const v = this.state.phase === 'guest' ? LIVE_GUEST_VIDEO : LIVE_VIDEO[this.quality];
    const tall = this.orientation === 'portrait';
    if (video && this.may.cam && !lp.getTrackPublication(Track.Source.Camera))
      await lp.publishTrack(video, {
        source: Track.Source.Camera,
        simulcast: true,
        videoEncoding: { maxBitrate: v.top.maxBitrate, maxFramerate: v.top.fps },
        videoSimulcastLayers: v.lower.map((l) => layer(l, tall)),
        degradationPreference: 'balanced',
      });
    if (audio && this.may.mic && !lp.getTrackPublication(Track.Source.Microphone))
      await lp.publishTrack(audio, {
        source: Track.Source.Microphone,
        dtx: true,
        red: true,
        // On a weak connection the voice goes first and the picture gets what is left.
        audioPreset: { ...AudioPresets.music, priority: 'high' },
      });
  }

  /** The connection is gone for good, not only slow: join again until the server gives up. */
  private async comeBack(turn: number) {
    this.lost();
    for (let wait = 1_000; turn === this.turn; wait = Math.min(wait * 2, 10_000)) {
      try {
        const id = this.state.liveId!;
        const guest = this.state.phase === 'guest';
        const path = guest ? `/${id}/stage/join` : `/${id}/join`;
        return await this.connect(await this.api!.req<LiveJoin>('POST', path, {}), turn);
      } catch (e) {
        const { status } = e as { status?: number };
        // The place on screen is gone; the broadcast itself goes on.
        if (this.state.phase === 'guest' && status && status < 500 && status !== 401)
          return this.close();
        if (status && status < 500 && ![401, 408, 429].includes(status)) return this.over();
        await beforeRetry(wait);
      }
    }
  }

  async pause(on: boolean): Promise<void> {
    const { liveId, video, audio, camOn, micOn } = this.state;
    if (!liveId) return;
    await this.api!.req('PATCH', `/${liveId}`, { paused: on });
    // Really off, not only hidden: nothing is sent while paused.
    if (camOn && video) await (on ? video.mute() : video.unmute());
    if (micOn && audio) await (on ? audio.mute() : audio.unmute());
  }

  /** False: the server wasn't reached. This device stopped; the broadcast ends by itself soon. */
  async end(): Promise<boolean> {
    const { liveId } = this.state;
    if (!liveId) {
      await this.close();
      return true;
    }
    this.ending = true;
    try {
      const r = await this.api!.req<{ summary: LiveSummary | null }>('POST', `/${liveId}/end`);
      await this.close(r.summary);
      return true;
    } catch (e) {
      if (e instanceof ApiFailure && !e.transient) throw e;
      await this.close();
      return false;
    } finally {
      this.ending = false;
    }
  }

  /** The server ended it (time limit, moderator, too long away). */
  async over(): Promise<void> {
    const { liveId, phase } = this.state;
    if (!liveId || phase === 'ended' || this.ending) return;
    const turn = this.turn;
    const s = await this.api!.req<LiveSummary>('GET', `/${liveId}/summary`).catch(() => null);
    if (turn !== this.turn) return;
    await this.close(s);
  }

  /** Lets go of camera, microphone and connection. */
  async close(summary: LiveSummary | null = null): Promise<void> {
    this.turn++;
    await this.drop();
    const { background } = this.state;
    this.state.video?.stop();
    this.state.audio?.stop();
    this.state.screen?.stop();
    this.set({ ...OFF, phase: summary ? 'ended' : 'off', summary });
    // The next broadcast starts with my own room behind me.
    if (background.kind !== 'none') void this.setEffects({ background: { mode: 'off' } });
  }
  private async drop() {
    if (this.thumbs) clearInterval(this.thumbs);
    this.thumbs = null;
    const room = this.room;
    this.room = null;
    await room?.disconnect(false);
  }

  // ─── the picture on live cards ────────────────────────────────────────────

  private startThumbs() {
    if (this.thumbs) clearInterval(this.thumbs);
    this.thumbs = setInterval(() => void this.thumb(), LIVE_THUMB_EVERY_MS);
    setTimeout(() => void this.thumb(), 1_500);
  }
  private async thumb() {
    const { video, camOn, liveId, phase } = this.state;
    if (!video || !camOn || !liveId || phase !== 'live' || video.isMuted) return;
    try {
      const el = document.createElement('video');
      el.muted = true;
      el.srcObject = new MediaStream([video.mediaStreamTrack]);
      await el.play();
      const scale = 480 / Math.max(el.videoWidth, el.videoHeight);
      const c = document.createElement('canvas');
      c.width = Math.round(el.videoWidth * scale);
      c.height = Math.round(el.videoHeight * scale);
      c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
      el.srcObject = null;
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.7));
      if (blob && blob.size <= LIVE_THUMB_MAX_BYTES)
        await this.api!.upload(`/${liveId}/thumb`, blob);
    } catch {
      // Cards keep the last picture or the cover.
    }
  }
}

export const liveHost = new LiveHost();

export function useLiveHost(): HostState {
  return React.useSyncExternalStore(liveHost.subscribe, liveHost.get, () => OFF);
}
export const hosting = (s: HostState) => s.phase === 'live' || s.phase === 'ready';

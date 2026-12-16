'use client';
import * as React from 'react';
import {
  ConnectionQuality,
  LocalVideoTrack,
  RemoteVideoTrack,
  RoomEvent,
  Track,
  VideoPreset,
  type Room,
  type RoomOptions,
  type TrackPublishDefaults,
  type VideoCaptureOptions,
} from 'livekit-client';
import {
  CALL_SCREEN_SHARE_LAYER,
  callVideoPreset,
  type CallVideoLayer,
  type CallVideoQuality,
} from '@sampledge/contracts';
import { loadDevicePrefs, saveDevicePrefs } from './call-devices';

/**
 * HD video for calls (docs/calls.md → "Call quality and hanging up"). The quality is picked on
 * each device (a laptop on fibre and a phone on mobile data want different things) and applies
 * to the camera this device sends. What each person receives is chosen by the media server per
 * viewer: big tiles get the HD layer, small tiles and weak connections a smaller one.
 */

export function loadVideoQuality(): CallVideoQuality {
  if (typeof window === 'undefined') return 'auto';
  return callVideoPreset(loadDevicePrefs().videoQuality).id;
}

export function saveVideoQuality(q: CallVideoQuality) {
  saveDevicePrefs({ ...loadDevicePrefs(), videoQuality: q });
}

const preset = (l: CallVideoLayer) => new VideoPreset(l.width, l.height, l.maxBitrate, l.fps);

/** Camera capture and publish settings for a quality. */
export function videoQualityOptions(q: CallVideoQuality = loadVideoQuality()): {
  capture: VideoCaptureOptions;
  publish: TrackPublishDefaults;
} {
  const p = callVideoPreset(q);
  return {
    capture: {
      resolution: { width: p.capture.width, height: p.capture.height, frameRate: p.capture.fps },
    },
    publish: {
      simulcast: true,
      videoEncoding: { maxBitrate: p.capture.maxBitrate, maxFramerate: p.capture.fps },
      videoSimulcastLayers: p.layers.map(preset),
      screenShareEncoding: {
        maxBitrate: CALL_SCREEN_SHARE_LAYER.maxBitrate,
        maxFramerate: CALL_SCREEN_SHARE_LAYER.fps,
      },
      // Keep faces sharp when bandwidth dips: drop frames before resolution.
      degradationPreference: 'balanced',
    },
  };
}

/**
 * Room options for HD calls: the saved quality, and incoming video sized to the tile in real
 * screen pixels (a Retina screen gets the HD layer instead of a blurry half-size one).
 */
export function hdRoomOptions(): Pick<
  RoomOptions,
  'adaptiveStream' | 'dynacast' | 'publishDefaults'
> & { capture: VideoCaptureOptions } {
  const { capture, publish } = videoQualityOptions();
  return {
    adaptiveStream: { pixelDensity: 'screen' },
    dynacast: true,
    publishDefaults: publish,
    capture,
  };
}

/**
 * Applies a new quality to a call in progress: the camera is published again with the new
 * size and bitrate (a second's pause in your video; everyone else's stays).
 */
export async function applyVideoQuality(room: Room, q: CallVideoQuality): Promise<void> {
  saveVideoQuality(q);
  const { capture, publish } = videoQualityOptions(q);
  room.options.videoCaptureDefaults = { ...room.options.videoCaptureDefaults, ...capture };
  room.options.publishDefaults = { ...room.options.publishDefaults, ...publish };
  const lp = room.localParticipant;
  if (!lp.isCameraEnabled) return;
  const pub = lp.getTrackPublication(Track.Source.Camera);
  const processor = pub?.track?.getProcessor();
  const deviceId = room.getActiveDevice('videoinput');
  await lp.setCameraEnabled(false);
  if (pub?.track) await lp.unpublishTrack(pub.track, true).catch(() => undefined);
  await lp.setCameraEnabled(
    true,
    { ...capture, ...(deviceId ? { deviceId } : {}), ...(processor ? { processor } : {}) },
    publish,
  );
}

export interface VideoStat {
  width: number | null;
  height: number | null;
  fps: number | null;
  kbps: number | null;
}

export interface CallStats {
  /** What this device sends (its best layer). null when the camera is off. */
  sending: VideoStat | null;
  /** Why the browser is sending less than asked (cpu, bandwidth), if it is. */
  limitedBy: string | null;
  /** What arrives from each person whose camera is on, by identity. */
  receiving: Map<string, VideoStat>;
  /** Round trip to the media server, in milliseconds. */
  rttMs: number | null;
  quality: ConnectionQuality;
}

const EMPTY: CallStats = {
  sending: null,
  limitedBy: null,
  receiving: new Map(),
  rttMs: null,
  quality: ConnectionQuality.Unknown,
};

/** Live numbers for the "Quality" panel, read every 2 seconds while it is open. */
export function useCallStats(room: Room | null, enabled = true): CallStats {
  const [stats, setStats] = React.useState<CallStats>(EMPTY);
  React.useEffect(() => {
    if (!room || !enabled) return;
    let prevSent: { bytes: number; at: number; id: string } | null = null;
    const prevRecv = new Map<string, { bytes: number; at: number; id: string }>();
    let stop = false;
    const read = async () => {
      const lp = room.localParticipant;
      let sending: VideoStat | null = null;
      let limitedBy: string | null = null;
      let rttMs: number | null = null;
      const cam = lp.getTrackPublication(Track.Source.Camera)?.track;
      if (cam instanceof LocalVideoTrack && !cam.isMuted) {
        const layers = await cam.getSenderStats().catch(() => []);
        const top = [...layers].sort((a, b) => (b.frameWidth ?? 0) - (a.frameWidth ?? 0))[0];
        const bytes = layers.reduce((s, l) => s + (l.bytesSent ?? 0), 0);
        const at = Date.now();
        // A new camera track (quality or device changed) starts counting from zero again.
        const id = cam.mediaStreamTrack.id;
        const kbps =
          prevSent && prevSent.id === id
            ? ((bytes - prevSent.bytes) * 8) / (at - prevSent.at)
            : null;
        prevSent = { bytes, at, id };
        if (top) {
          sending = {
            width: top.frameWidth || null,
            height: top.frameHeight || null,
            fps: top.framesPerSecond || null,
            kbps: kbps != null && kbps >= 0 ? kbps : null,
          };
          if (top.qualityLimitationReason && top.qualityLimitationReason !== 'none')
            limitedBy = top.qualityLimitationReason;
          if (top.roundTripTime != null) rttMs = Math.round(top.roundTripTime * 1000);
        }
      }
      const receiving = new Map<string, VideoStat>();
      for (const p of room.remoteParticipants.values()) {
        const t = p.getTrackPublication(Track.Source.Camera)?.track;
        if (!(t instanceof RemoteVideoTrack)) continue;
        const r = await t.getReceiverStats().catch(() => undefined);
        if (!r) continue;
        const at = Date.now();
        const prev = prevRecv.get(p.identity);
        const bytes = r.bytesReceived ?? 0;
        const id = t.mediaStreamTrack.id;
        prevRecv.set(p.identity, { bytes, at, id });
        const kbps =
          prev && prev.id === id && bytes >= prev.bytes
            ? ((bytes - prev.bytes) * 8) / (at - prev.at)
            : null;
        receiving.set(p.identity, {
          width: r.frameWidth ?? null,
          height: r.frameHeight ?? null,
          fps: null,
          kbps: kbps != null && kbps >= 0 ? kbps : null,
        });
      }
      if (!stop) setStats({ sending, limitedBy, receiving, rttMs, quality: lp.connectionQuality });
    };
    void read();
    const t = setInterval(() => void read(), 2000);
    const onQ = () => void read();
    room.on(RoomEvent.ConnectionQualityChanged, onQ);
    return () => {
      stop = true;
      clearInterval(t);
      room.off(RoomEvent.ConnectionQualityChanged, onQ);
    };
  }, [room, enabled]);
  return stats;
}

/** "cpu" / "bandwidth" from the browser, in plain words. */
export function limitationText(reason: string | null): string | null {
  if (reason === 'cpu')
    return 'Your computer is busy, so your video was made smaller to keep it smooth.';
  if (reason === 'bandwidth')
    return 'Your connection is slow right now, so your video was made smaller to keep it smooth.';
  return null;
}

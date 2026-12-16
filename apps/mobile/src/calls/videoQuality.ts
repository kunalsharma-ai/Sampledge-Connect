import {
  CALL_SCREEN_SHARE_LAYER,
  callVideoPreset,
  type CallVideoQuality,
} from '@sampledge/contracts';
import { VideoPreset, type TrackPublishDefaults, type VideoCaptureOptions } from 'livekit-client';
import { secureStorage } from '../db/secureStorage';

/**
 * Video quality for my camera on this phone (docs/calls.md → Call quality): Auto HD by
 * default, Full HD, HD or Data saver for mobile data. Saved on the device.
 */
const KEY = 'calls.videoQuality';
let cached: CallVideoQuality | null = null;

export async function loadVideoQuality(): Promise<CallVideoQuality> {
  if (cached) return cached;
  const v = await secureStorage.get(KEY).catch(() => null);
  cached = callVideoPreset(v).id;
  return cached;
}

export async function saveVideoQuality(q: CallVideoQuality): Promise<void> {
  cached = q;
  await secureStorage.set(KEY, q).catch(() => undefined);
}

/** Camera capture and publish settings for a quality (the same presets as the web app). */
export function videoQualityOptions(q: CallVideoQuality): {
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
      videoSimulcastLayers: p.layers.map(
        (l) => new VideoPreset(l.width, l.height, l.maxBitrate, l.fps),
      ),
      screenShareEncoding: {
        maxBitrate: CALL_SCREEN_SHARE_LAYER.maxBitrate,
        maxFramerate: CALL_SCREEN_SHARE_LAYER.fps,
      },
      degradationPreference: 'balanced',
    },
  };
}

/** The next choice when the quality chip is tapped. */
export function nextVideoQuality(q: CallVideoQuality): CallVideoQuality {
  const order: CallVideoQuality[] = ['auto', 'fullhd', 'hd', 'saver'];
  return order[(order.indexOf(q) + 1) % order.length]!;
}

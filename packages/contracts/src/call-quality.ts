/**
 * Call quality shared by the API, web and the phone app (docs/calls.md → "Call quality and
 * hanging up"):
 *
 * - Video quality presets: what the camera captures and how much each device may send. "Auto"
 *   sends HD (720p) and lets the media server pick the best layer for each viewer's screen and
 *   connection, so a weak link gets a smaller picture instead of a frozen one.
 * - One-to-one calls: when either person hangs up, the call ends for both (like a phone call).
 *   Group calls and meetings stay open while two or more people are in them.
 */

/** Video quality a person picks for their own camera (saved on each device). */
export const CALL_VIDEO_QUALITIES = ['auto', 'fullhd', 'hd', 'saver'] as const;
export type CallVideoQuality = (typeof CALL_VIDEO_QUALITIES)[number];

export interface CallVideoLayer {
  width: number;
  height: number;
  /** Frames per second. */
  fps: number;
  /** Most bits per second this layer may use. */
  maxBitrate: number;
}

export interface CallVideoQualityPreset {
  id: CallVideoQuality;
  label: string;
  hint: string;
  /** What the camera captures (and the top layer sent). */
  capture: CallVideoLayer;
  /** Smaller copies sent alongside (simulcast), smallest first, for viewers on small tiles or weak links. */
  layers: CallVideoLayer[];
}

const L = (width: number, height: number, fps: number, kbps: number): CallVideoLayer => ({
  width,
  height,
  fps,
  maxBitrate: kbps * 1000,
});

export const CALL_VIDEO_PRESETS: Record<CallVideoQuality, CallVideoQualityPreset> = {
  auto: {
    id: 'auto',
    label: 'Auto (HD)',
    hint: 'Sharp HD that steps down by itself on a weak connection. Best for most calls.',
    capture: L(1280, 720, 30, 2500),
    layers: [L(320, 180, 15, 160), L(640, 360, 30, 600)],
  },
  fullhd: {
    id: 'fullhd',
    label: 'Full HD (1080p)',
    hint: 'The sharpest picture. Needs a good camera and a fast connection (about 4.5 Mbps).',
    capture: L(1920, 1080, 30, 4500),
    layers: [L(640, 360, 30, 600), L(1280, 720, 30, 2000)],
  },
  hd: {
    id: 'hd',
    label: 'HD (720p)',
    hint: 'Always HD, even on slower connections (about 2.5 Mbps).',
    capture: L(1280, 720, 30, 2500),
    layers: [L(640, 360, 30, 800)],
  },
  saver: {
    id: 'saver',
    label: 'Data saver (360p)',
    hint: 'Uses little data, for mobile data or slow Wi-Fi (about 0.6 Mbps).',
    capture: L(640, 360, 24, 600),
    layers: [L(320, 180, 15, 150)],
  },
};

export function callVideoPreset(q: string | null | undefined): CallVideoQualityPreset {
  return CALL_VIDEO_PRESETS[
    (CALL_VIDEO_QUALITIES as readonly string[]).includes(q ?? '') ? (q as CallVideoQuality) : 'auto'
  ];
}

/** Screen sharing: text stays readable (full resolution, fewer frames). */
export const CALL_SCREEN_SHARE_LAYER: CallVideoLayer = L(1920, 1080, 15, 3000);

/** Before giving up on a dropped call, the app rejoins this many times (a few seconds apart). */
export const CALL_REJOIN_ATTEMPTS = 4;
export const CALL_REJOIN_DELAY_MS = 2500;

/** What a call needs to know to tell whether it is one-to-one. */
export interface CallShape {
  status?: string;
  participants: { userId: string; state: string; joinedAt?: unknown; reconnecting?: boolean }[];
  guests?: { state: string; joinedAt?: unknown }[] | null;
}

/** How long someone who reloaded the page or dropped off may take to come back before a
 * one-to-one call ends without them (docs/calls.md → Reloading during a call). */
export const CALL_RECONNECT_GRACE_MS = 30_000;

/**
 * A one-to-one call: two people and no guests. "Add people" makes it a group call (a third
 * participant), and a meeting with external guests is never one-to-one.
 */
export function isOneToOneCall(call: CallShape): boolean {
  return call.participants.length <= 2 && !(call.guests ?? []).some((g) => g.joinedAt);
}

/**
 * Whether a live call should end now (the server's rule, also used by the apps to close the
 * call screen at once instead of waiting for the server's event):
 * - nobody is left in it;
 * - a one-to-one call where one person has hung up (both had joined);
 * - the caller is alone and everyone else declined or missed it.
 */
export function callShouldEnd(call: CallShape): boolean {
  if (call.status && call.status !== 'live') return false;
  const guests = call.guests ?? [];
  // Someone who reloaded the page or lost the connection is still counted for a short while,
  // so a refresh never hangs up a one-to-one call (or stops its recording).
  const joined =
    call.participants.filter((p) => p.state === 'joined' || p.reconnecting).length +
    guests.filter((g) => g.state === 'joined').length;
  const ringing = call.participants.some((p) => p.state === 'ringing');
  const everJoined =
    call.participants.filter((p) => p.joinedAt).length + guests.filter((g) => g.joinedAt).length;
  if (joined === 0) return true;
  if (joined === 1 && !ringing && everJoined === 1) return true;
  if (joined <= 1 && everJoined >= 2 && isOneToOneCall(call)) return true;
  return false;
}

/** Plain-words summary of the live connection numbers shown in "Call quality". */
export function describeCallStats(s: {
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  kbps?: number | null;
}): string {
  const parts: string[] = [];
  if (s.height) parts.push(`${s.height}p`);
  if (s.fps) parts.push(`${Math.round(s.fps)} fps`);
  if (s.kbps != null)
    parts.push(
      s.kbps >= 1000 ? `${(s.kbps / 1000).toFixed(1)} Mbps` : `${Math.round(s.kbps)} kbps`,
    );
  return parts.join(' · ') || 'No video';
}

/** A resolution as people say it: 1080p → "Full HD", 720p → "HD". */
export function resolutionLabel(height: number | null | undefined): string {
  if (!height) return '';
  if (height >= 1000) return 'Full HD';
  if (height >= 700) return 'HD';
  if (height >= 480) return 'SD';
  return 'Low';
}

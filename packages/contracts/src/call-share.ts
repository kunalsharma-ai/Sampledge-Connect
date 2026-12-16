/**
 * Sharing in a video call: a screen, window or browser tab (with its sound), or a video file
 * played for everyone. Web and the phone app read the same attribute, so everybody sees what
 * is being shown ("Kunal is playing launch-film.mp4") and the right controls.
 *
 * Both kinds travel as LiveKit's screen-share sources (picture: screen_share, sound:
 * screen_share_audio), which the join token of every video call already allows. A video file is
 * played on the presenter's own device and captured from the player, so the file never leaves
 * that device and nothing is uploaded or stored.
 */

/** Participant attribute set by the presenter while sharing (JSON of CallShareInfo, or empty). */
export const CALL_ATTR_SHARE = 'share';

export type CallShareKind = 'screen' | 'video';

export interface CallShareInfo {
  kind: CallShareKind;
  /** File name for a video, empty for a screen. */
  title: string;
  /** True when the share carries sound (tab audio, system audio, or the video's soundtrack). */
  sound: boolean;
}

/** Longest file name shown to others. */
export const CALL_SHARE_TITLE_MAX = 80;

/** Video files people can pick (what browsers play natively). */
export const CALL_SHARE_VIDEO_ACCEPT =
  'video/mp4,video/webm,video/ogg,video/quicktime,.mp4,.m4v,.webm,.ogv,.mov';

/** Biggest file the player opens (it plays from the device; this only stops runaway memory). */
export const CALL_SHARE_VIDEO_MAX_BYTES = 4 * 1024 * 1024 * 1024;

/**
 * Encoding for a shared video: smooth motion matters more than for a still screen, so it gets
 * 30 fps and more bitrate than a screen share. The soundtrack is sent as stereo music quality.
 */
export const CALL_SHARE_VIDEO_LAYER = { maxBitrate: 4_000_000, maxFramerate: 30 } as const;
export const CALL_SHARE_AUDIO_BITRATE = 128_000;

export function encodeCallShare(info: CallShareInfo): string {
  return JSON.stringify({
    kind: info.kind,
    title: shortShareTitle(info.title),
    sound: !!info.sound,
  });
}

/** Reads the attribute; anything malformed reads as a plain screen share. */
export function readCallShare(raw: string | null | undefined): CallShareInfo | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<CallShareInfo>;
    const kind: CallShareKind = v.kind === 'video' ? 'video' : 'screen';
    return {
      kind,
      title: typeof v.title === 'string' ? shortShareTitle(v.title) : '',
      sound: !!v.sound,
    };
  } catch {
    return { kind: 'screen', title: '', sound: false };
  }
}

export function shortShareTitle(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return clean.length > CALL_SHARE_TITLE_MAX
    ? `${clean.slice(0, CALL_SHARE_TITLE_MAX - 1)}…`
    : clean;
}

/** The line on the shared picture ("You are presenting", "Asha is playing demo.mp4"). */
export function callShareLabel(who: string | null, info: CallShareInfo | null): string {
  const mine = who === null;
  if (info?.kind === 'video') {
    const what = info.title ? ` ${info.title}` : ' a video';
    return mine ? `You are playing${what}` : `${who} is playing${what}`;
  }
  return mine ? 'You are presenting' : `${who} is presenting`;
}

/** mm:ss or h:mm:ss for the player's time line. */
export function formatShareTime(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

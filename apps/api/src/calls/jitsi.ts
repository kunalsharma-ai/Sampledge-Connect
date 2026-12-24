import { SignJWT } from 'jose';
import {
  DEFAULT_NOISE_LEVEL,
  deviceNoiseSuppression,
  type IntegrationValues,
  type NoiseLevel,
  CALL_CAMERA_ON_AT_JOIN,
  ALL_CALL_RIGHTS,
  type CallRights,
} from '@sampledge/contracts';

/**
 * A self-hosted Jitsi Meet server (the `jitsi` profile in docker-compose.yml), saved in
 * Integrations → Calls (Jitsi Meet). The API signs a short JWT for every join (prosody's
 * token_verification checks it), so a room can only be opened from SampConnect.
 *
 * Rooms live under a per-organization path, `<server>/<tenantId>/<callId>`. Jitsi passes that
 * path to the branding endpoint (`?conferenceFqn=<tenantId>/<callId>`), which is how every
 * organization sees its own logo and colours on one shared server.
 */
export interface JitsiSettings {
  serverUrl: string;
  appId: string;
  appSecret: string;
  use: 'all' | 'fallback';
}

/** Public Jitsi services that can't verify our tokens or show our branding. */
const PUBLIC_JITSI_HOSTS = /(^|\.)(meet\.jit\.si|8x8\.vc|jitsi\.org)$/i;

export function isPublicJitsi(url: string): boolean {
  try {
    return PUBLIC_JITSI_HOSTS.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function jitsiFromValues(v: IntegrationValues): JitsiSettings | null {
  const serverUrl = typeof v.serverUrl === 'string' ? v.serverUrl.trim().replace(/\/+$/, '') : '';
  const appId = typeof v.appId === 'string' ? v.appId.trim() : '';
  const appSecret = typeof v.appSecret === 'string' ? v.appSecret : '';
  if (!serverUrl || !appId || !appSecret || isPublicJitsi(serverUrl)) return null;
  return { serverUrl, appId, appSecret, use: v.use === 'fallback' ? 'fallback' : 'all' };
}

/** Jitsi lowercases room and tenant names; ours are hex ids already, this keeps it certain. */
export const jitsiTenant = (tenantId: string) => tenantId.toLowerCase();
export const jitsiRoom = (callId: string) => callId.toLowerCase();

/**
 * Long enough for a long meeting: prosody checks the token when the connection is made and
 * again if it has to reconnect, so a short token would drop people from long calls.
 */
export const JITSI_TOKEN_TTL_S = 4 * 60 * 60;

export interface JitsiJoinInput {
  tenantId: string;
  callId: string;
  user: { id: string; name: string; avatar?: string | null; email?: string | null };
  moderator: boolean;
  media: 'audio' | 'video';
  /** Shown as the meeting title at the top of the Jitsi page. */
  subject?: string | null;
  ttlSeconds?: number;
  /** My noise cancellation level: Off turns the browser's noise suppression off. */
  noise?: NoiseLevel;
  /** What the console allows this person: no camera or screen buttons without it. */
  can?: CallRights;
}

export async function jitsiJoin(s: JitsiSettings, input: JitsiJoinInput) {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + (input.ttlSeconds ?? JITSI_TOKEN_TTL_S);
  const tenant = jitsiTenant(input.tenantId);
  const room = jitsiRoom(input.callId);
  const token = await new SignJWT({
    room,
    context: {
      user: {
        id: input.user.id,
        name: input.user.name,
        ...(input.user.avatar ? { avatar: input.user.avatar } : {}),
        ...(input.user.email ? { email: input.user.email } : {}),
        moderator: input.moderator ? 'true' : 'false',
      },
      features: {
        recording: false,
        livestreaming: false,
        transcription: false,
        ...(input.can && !input.can.screenShare ? { 'screen-sharing': false } : {}),
      },
    },
    moderator: input.moderator,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(s.appId)
    .setAudience(s.appId)
    .setSubject(tenant)
    .setIssuedAt(now)
    .setNotBefore(now - 30)
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(s.appSecret));
  return {
    engine: 'jitsi' as const,
    url: jitsiEmbedUrl(s, {
      tenant,
      room,
      token,
      media: input.media,
      subject: input.subject,
      noise: input.noise,
      can: input.can,
    }),
    token,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

/**
 * Jitsi toolbar for a video call (kept in step with deploy/jitsi/custom-config.js): the usual
 * controls plus Share screen (desktop, with tab or system sound in Chrome and Edge) and Share
 * video (sharedvideo: a YouTube or direct video link that plays in sync for everyone).
 */
export const JITSI_VIDEO_TOOLBAR = [
  'microphone',
  'camera',
  'desktop',
  'sharedvideo',
  'chat',
  'raisehand',
  'reactions',
  'participants-pane',
  'tileview',
  'select-background',
  'noisesuppression',
  'videoquality',
  'fullscreen',
  'toggle-camera',
  'settings',
  'shortcuts',
  'hangup',
];

const CAMERA_BUTTONS = ['camera', 'toggle-camera', 'select-background'];
const SHARE_BUTTONS = ['desktop', 'sharedvideo'];
export const jitsiVideoToolbar = (can: CallRights = ALL_CALL_RIGHTS) =>
  JITSI_VIDEO_TOOLBAR.filter(
    (b) =>
      (can.video || !CAMERA_BUTTONS.includes(b)) && (can.screenShare || !SHARE_BUTTONS.includes(b)),
  );

/** Jitsi toolbar for a voice call: everything a phone call needs, nothing that sends video. */
export const JITSI_VOICE_TOOLBAR = [
  'microphone',
  'hangup',
  'participants-pane',
  'raisehand',
  'reactions',
  'recording',
  'settings',
  'tileview',
  'invite',
  'chat',
  'fullscreen',
  'noisesuppression',
  'stats',
];

/** Hash overrides for sharp video on Jitsi calls (also set server-wide in custom-config.js). */
export const JITSI_HD_CONFIG: Record<string, unknown> = {
  'config.resolution': 720,
  'config.constraints': {
    video: { height: { ideal: 720, max: 1080, min: 240 }, frameRate: { ideal: 30, max: 30 } },
  },
  'config.maxFullResolutionParticipants': -1,
  'config.videoQuality': {
    maxBitratesVideo: {
      VP8: { low: 200000, standard: 600000, high: 2500000, fullHd: 4500000 },
      VP9: { low: 100000, standard: 300000, high: 1500000, fullHd: 3000000 },
    },
    minHeightForQualityLvl: { 360: 'standard', 720: 'high', 1080: 'fullHd' },
  },
};

/**
 * The page the app opens. Overrides go in the hash (Jitsi only accepts whitelisted keys there);
 * `jitsi_meet_external_api_id` makes the page post its events (left the call, ready to close)
 * to the app that embeds it.
 */
export function jitsiEmbedUrl(
  s: JitsiSettings,
  o: {
    tenant: string;
    room: string;
    token: string;
    media: 'audio' | 'video';
    subject?: string | null;
    noise?: NoiseLevel;
    can?: CallRights;
  },
) {
  const hash: Record<string, unknown> = {
    jitsi_meet_external_api_id: 0,
    'config.startWithAudioMuted': false,
    // Everyone starts with the camera off (CALL_CAMERA_ON_AT_JOIN) and turns it on in the call.
    'config.startWithVideoMuted': !CALL_CAMERA_ON_AT_JOIN,
    // A voice call is sound only: audio-only mode and no camera, screen or background buttons.
    ...(o.media === 'audio'
      ? { 'config.startAudioOnly': true, 'config.toolbarButtons': JITSI_VOICE_TOOLBAR }
      : {}),
    // HD video (docs/calls.md → Call quality): 720p cameras that may go up to 1080p, every
    // tile at full resolution in small calls, and the videobridge steps down on weak links.
    ...(o.media === 'video' ? JITSI_HD_CONFIG : {}),
    // Share screen and Share video (docs/calls.md → Share your screen or play a video).
    ...(o.media === 'video' ? { 'config.toolbarButtons': jitsiVideoToolbar(o.can) } : {}),
    'config.prejoinConfig.enabled': false,
    'config.disableDeepLinking': true,
    'config.disableInviteFunctions': true,
    'config.p2p.enabled': false,
    // SampConnect shows the conversation's name above the frame; Jitsi would show the room id.
    'config.hideConferenceSubject': !o.subject,
    'config.disableThirdPartyRequests': true,
    // Noise cancellation (docs/calls.md): Off → the browser's noise suppression off; Standard and
    // High → on (High also runs SampConnect's own reducer in the Jitsi page, deploy/jitsi). Echo
    // cancellation always stays on.
    'config.disableNS': !deviceNoiseSuppression(o.noise ?? DEFAULT_NOISE_LEVEL),
    'config.disableAEC': false,
    ...(o.subject ? { 'config.subject': o.subject.slice(0, 80) } : {}),
  };
  const fragment = Object.entries(hash)
    .map(([k, v]) => `${k}=${encodeURIComponent(JSON.stringify(v))}`)
    .join('&');
  return `${s.serverUrl}/${o.tenant}/${o.room}?jwt=${encodeURIComponent(o.token)}#${fragment}`;
}

/** Test connection: the server answers with a Jitsi config that requires sign-in tokens. */
export async function testJitsi(v: IntegrationValues): Promise<{ ok: boolean; message: string }> {
  const raw = typeof v.serverUrl === 'string' ? v.serverUrl.trim().replace(/\/+$/, '') : '';
  if (isPublicJitsi(raw))
    return {
      ok: false,
      message:
        'meet.jit.si is Jitsi’s public server. It can’t check SampConnect sign-ins or show your logo, and anyone could join. Run your own server (the jitsi profile in docker-compose.yml, see docs/jitsi.md) and enter its address.',
    };
  const s = jitsiFromValues(v);
  if (!s) return { ok: false, message: 'Enter the server URL, app ID and app secret' };
  const res = await fetch(`${s.serverUrl}/config.js`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return { ok: false, message: `${s.serverUrl} answered ${res.status}` };
  const body = await res.text();
  if (!/config\.hosts|hosts\s*:/.test(body))
    return { ok: false, message: `${s.serverUrl} doesn’t look like a Jitsi Meet server` };
  const signIn = /config\.hosts\.anonymousdomain/.test(body)
    ? ' Turn guest access off on it (ENABLE_GUESTS=0) so only signed joins get in.'
    : '';
  return {
    ok: true,
    message: `Jitsi Meet at ${s.serverUrl} is reachable. Joins are signed with the app secret, so a wrong secret shows up as "not allowed" when someone joins.${signIn}`,
  };
}

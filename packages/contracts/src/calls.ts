import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import { CallGuestSchema, CallLobbyEntrySchema } from './guests.js';
import { CallRecordingStateSchema } from './recordings.js';
import { CallUnansweredSchema, CallVoicemailSchema } from './call-status.js';

/**
 * Voice and video calls inside a conversation.
 *
 * Media never touches the API: it flows through a self-hosted SFU (LiveKit) that the
 * tenant runs next to the API. The API owns the call record (MongoDB), membership checks,
 * ringing, and issues short-lived join tokens scoped to one SFU room per call.
 *
 * A conversation has at most one live call. Starting a call while one is live returns it.
 */
export const CALL_MEDIA = ['audio', 'video'] as const;
export const CallMediaSchema = z.enum(CALL_MEDIA);
export type CallMedia = z.infer<typeof CallMediaSchema>;

/** live: at least one person is (or was just) in the room. ended: the room is closed for good. */
export const CALL_STATUSES = ['live', 'ended'] as const;
export const CallStatusSchema = z.enum(CALL_STATUSES);
export type CallStatus = z.infer<typeof CallStatusSchema>;

/**
 * Per-person state within a call.
 * ringing: invited, not answered yet. joined: in the room now. left: was in, has left.
 * declined: said no. missed: never answered before the ring timed out or the call ended.
 */
export const CALL_PARTICIPANT_STATES = ['ringing', 'joined', 'left', 'declined', 'missed'] as const;
export const CallParticipantStateSchema = z.enum(CALL_PARTICIPANT_STATES);
export type CallParticipantState = z.infer<typeof CallParticipantStateSchema>;

export const CallParticipantSchema = z.object({
  userId: ServerIdSchema,
  state: CallParticipantStateSchema,
  /** First time this person joined, if ever. */
  joinedAt: z.string().datetime().nullable(),
  leftAt: z.string().datetime().nullable(),
  /**
   * Set when someone added this person to the call ("Add people") instead of them being a
   * member of the conversation. They can join this call only, not read the conversation.
   */
  addedBy: ServerIdSchema.nullable().optional(),
  /** A device of theirs confirmed it is ringing (the caller's screen says "Ringing…"). */
  rang: z.boolean().optional(),
  /** Being rung while in another call (call waiting), when the caller may know that. */
  busy: z.boolean().optional(),
  /**
   * Left without hanging up (page reload, closed tab, lost connection) and may come back for a
   * short while (CALL_RECONNECT_GRACE_MS): the call, and its recording, stay on meanwhile.
   */
  reconnecting: z.boolean().optional(),
});
export type CallParticipant = z.infer<typeof CallParticipantSchema>;

export const CallSchema = z.object({
  callId: ServerIdSchema,
  conversationId: ServerIdSchema,
  media: CallMediaSchema,
  status: CallStatusSchema,
  startedBy: ServerIdSchema,
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  /** Everyone invited (the conversation members when the call started) plus anyone who joined later. */
  participants: z.array(CallParticipantSchema),
  /** Non-null while the call is being recorded: every client shows a "Recording" indicator. */
  recording: CallRecordingStateSchema.nullable().optional(),
  /** External guests waiting to be let in (everyone in the call can admit or deny them). */
  lobby: z.array(CallLobbyEntrySchema).optional(),
  /** External guests who were admitted or denied. */
  guests: z.array(CallGuestSchema).optional(),
  /** Set when a voice call was switched to video (or back), by whom and when. */
  mediaChangedBy: ServerIdSchema.nullable().optional(),
  /**
   * One-to-one calls that ended without being picked up: why, as the caller may be told
   * (docs/call-status.md). Null or missing otherwise.
   */
  unanswered: CallUnansweredSchema.nullable().optional(),
  /** The caller may leave a voice message for this unanswered call (their privacy allows). */
  voicemailOpen: z.boolean().optional(),
  /** The voice message the caller left, if any (docs/call-status.md → Voicemail). */
  voicemail: CallVoicemailSchema.nullable().optional(),
});
export type Call = z.infer<typeof CallSchema>;

/**
 * The media engine a call runs on. `livekit`: SampConnect's own call screen on the self-hosted
 * LiveKit SFU. `jitsi`: a self-hosted Jitsi Meet server, branded as SampConnect, shown inside
 * the app (iframe on the web, WebView on phones). A call keeps its engine until it ends, even
 * if an admin switches engines meanwhile.
 */
export const CALL_ENGINES = ['livekit', 'jitsi'] as const;
export const CallEngineSchema = z.enum(CALL_ENGINES);
export type CallEngine = z.infer<typeof CallEngineSchema>;

/**
 * Connection details for one call. The token is valid for one room and expires.
 * livekit: `url` is the SFU WebSocket URL and `token` the LiveKit access token.
 * jitsi: `url` is the full page to open (server/tenant/room?jwt=…#config…) and `token` the
 * signed Jitsi JWT already in it. Older clients that don't know `engine` assume livekit.
 */
export const CallJoinSchema = z.object({
  engine: CallEngineSchema.optional(),
  url: z.string(),
  token: z.string(),
  expiresAt: z.string().datetime(),
  /** What this person may do in the call (docs/feature-control.md); absent = everything. */
  can: z.object({ voice: z.boolean(), video: z.boolean(), screenShare: z.boolean() }).optional(),
});

/** Jitsi calls only: how often apps confirm they are still in the call (POST …/presence). */
export const JITSI_PRESENCE_EVERY_SECONDS = 20;
/** Jitsi calls only: someone who hasn't confirmed for this long is marked as having left. */
export const JITSI_PRESENCE_TIMEOUT_SECONDS = 60;

/**
 * Events the Jitsi page sends to the app that embeds it (window.postMessage, the "postis"
 * format Jitsi's external API uses). Only these names matter to SampConnect.
 */
export const JITSI_LEFT_EVENTS = [
  'video-conference-left',
  'video-ready-to-close',
  'ready-to-close',
] as const;

/** A message in the "postis" format, or null. Jitsi sends them as JSON strings. */
export function parsePostis(
  data: unknown,
): { scope: string; method: string; params: unknown } | null {
  let d = data;
  if (typeof d === 'string') {
    try {
      d = JSON.parse(d);
    } catch {
      return null;
    }
  }
  if (!d || typeof d !== 'object') return null;
  const m = d as { postis?: unknown; scope?: unknown; method?: unknown; params?: unknown };
  if (m.postis !== true || typeof m.scope !== 'string' || typeof m.method !== 'string') return null;
  if (!m.scope.startsWith('jitsi_meet_external_api')) return null;
  return { scope: m.scope, method: m.method, params: m.params };
}

/**
 * Handles one postMessage from the Jitsi page. Returns the reply to post back (the page waits
 * for its "__ready__" ping to be echoed before it sends events) and the event name, if any.
 */
export function readJitsiMessage(data: unknown): { reply: string | null; event: string | null } {
  const m = parsePostis(data);
  if (!m) return { reply: null, event: null };
  if (m.method === '__ready__')
    return {
      reply: JSON.stringify({
        postis: true,
        scope: m.scope,
        method: '__ready__',
        params: m.params,
      }),
      event: null,
    };
  if (m.method !== 'message') return { reply: null, event: null };
  const p = m.params as { type?: unknown; name?: unknown; data?: { name?: unknown } } | null;
  if (!p || p.type !== 'event') return { reply: null, event: null };
  const name = typeof p.data?.name === 'string' ? p.data.name : p.name;
  return { reply: null, event: typeof name === 'string' ? name : null };
}

/** Whether a Jitsi page event means the person has left the call. */
export const isJitsiLeftEvent = (name: string | null) =>
  !!name && (JITSI_LEFT_EVENTS as readonly string[]).includes(name);
export type CallJoin = z.infer<typeof CallJoinSchema>;

export const CallJoinResponseSchema = z.object({ call: CallSchema, join: CallJoinSchema });
export type CallJoinResponse = z.infer<typeof CallJoinResponseSchema>;

/** Body of POST /v1/conversations/:id/calls. */
export const StartCallRequestSchema = z.object({
  media: CallMediaSchema.default('video'),
  /** This tab or phone (see JoinCallRequestSchema). */
  device: z.string().min(1).max(64).optional(),
});
export type StartCallRequest = z.input<typeof StartCallRequestSchema>;

/** GET /v1/calls/config: whether this deployment has a media server configured. */
export const CallsConfigSchema = z.object({
  enabled: z.boolean(),
  /** The engine new calls start on, or null when no call server is set up. */
  provider: CallEngineSchema.nullable(),
  /** Seconds an invite rings before it counts as missed. */
  ringTimeoutSeconds: z.number().int().positive(),
  /** Whether calls can be recorded here (egress configured and allowed by the organization). */
  recordingEnabled: z.boolean().optional(),
  /** Live captions are available (the organization has a speech-to-text server). */
  captionsEnabled: z.boolean().optional(),
  /** Caption text is kept (with speaker names) for the minutes; tell everyone in the call. */
  captionsSaved: z.boolean().optional(),
});
export type CallsConfig = z.infer<typeof CallsConfigSchema>;

/**
 * Live captions. POST /v1/calls/:callId/captions (members) or /v1/guest/:token/captions
 * (admitted guests) with a few seconds of the sender's own microphone as the raw body
 * (Content-Type audio/webm, audio/ogg or audio/mp4, at most 512 KB). The text comes back and
 * the sender's app shares it with the call over the media server's data channel, topic
 * `captions`, as JSON `CallCaptionPacket`. A participant attribute `captions: "1"` means that
 * person wants captions; apps send clips only while someone in the call has it set.
 */
export const CallCaptionResponseSchema = z.object({ text: z.string() });
export type CallCaptionResponse = z.infer<typeof CallCaptionResponseSchema>;

export const CALL_CAPTIONS_TOPIC = 'captions';
/**
 * Participant attribute set to "0" by apps that can't send clips of their own voice (the native
 * phone app has no MediaRecorder yet). One app in the call that can (the first by identity)
 * then transcribes that person's audio for them, with `?for=<identity>` on the clip request,
 * so the live transcript still has everyone.
 */
export const CALL_CAPTIONS_SEND_ATTR = 'capsend';
export const CallCaptionPacketSchema = z.object({
  /** Unique per clip, so a repeated packet is shown once. */
  id: z.string().max(64),
  name: z.string().max(80),
  text: z.string().max(500),
  /** Whose words (LiveKit identity), when known; set for clips sent on someone's behalf. */
  speaker: z.string().max(80).optional(),
  /** When it was said (epoch ms), for the live transcript's times. */
  at: z.number().int().optional(),
});
export type CallCaptionPacket = z.infer<typeof CallCaptionPacketSchema>;

/** Unanswered invites become `missed` after this long. */
export const CALL_RING_TIMEOUT_SECONDS = 45;

/**
 * The system message a call posts into its conversation (messageType 'system').
 * `metadata.call` carries this object; `content.text` is a human-readable fallback.
 * One message is posted when the call starts and is updated in place (message:updated,
 * changeSequence bump) when it ends, so a cached timeline renders the call history offline.
 */
export const CallSystemMetadataSchema = z.object({
  callId: ServerIdSchema,
  media: CallMediaSchema,
  /** started: the call began. ended: it finished with at least two people. missed: nobody answered. */
  status: z.enum(['started', 'ended', 'missed', 'declined']),
  startedBy: ServerIdSchema,
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  durationSec: z.number().int().nonnegative().nullable(),
  /** Everyone who joined at some point (on `started`, just the caller). */
  participantIds: z.array(ServerIdSchema),
});
export type CallSystemMetadata = z.infer<typeof CallSystemMetadataSchema>;

/** Payload of the `call:ringing` socket event, sent to each invitee's personal room. */
export const CallRingingEventSchema = z.object({
  call: CallSchema,
  callerId: ServerIdSchema,
  conversationId: ServerIdSchema,
  media: CallMediaSchema,
  /** Stop ringing at this time even if no call:updated / call:ended arrives. */
  expiresAt: z.string().datetime(),
  /**
   * The same deadline as time left when this was sent. Apps count this on their own clock: a
   * device whose clock is a minute off would otherwise never ring, or drop the ring at once.
   */
  ringForMs: z.number().int().nonnegative().optional(),
  /** More than two people were invited (picks the group ringtone). Older servers omit it. */
  group: z.boolean().optional(),
  /** business: organization workspace; personal: SampConnect Network. Picks the ringtone. */
  kind: z.enum(['business', 'personal']).optional(),
  /**
   * The person is in Do Not Disturb (manual or quiet hours): show the call without sound or
   * vibration. It becomes a missed call if nobody answers.
   */
  quiet: z.boolean().optional(),
  /**
   * Call waiting: the person is already in another call. Apps play the soft call-waiting
   * tone instead of the ringtone and show a compact card over the current call.
   */
  waiting: z.boolean().optional(),
  /** Caller's name and photo, so the incoming screen can show them before the directory loads. */
  caller: z
    .object({
      name: z.string(),
      avatarUrl: z.string().nullable().optional(),
      headline: z.string().nullable().optional(),
    })
    .optional(),
});
export type CallRingingEvent = z.infer<typeof CallRingingEventSchema>;

export function formatCallDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s.toString().padStart(2, '0')}s`;
  return `${s}s`;
}

/**
 * Call diagnostics: GET /v1/calls/diagnostics (server-side checks; admins also see addresses)
 * and POST /v1/calls/diagnostics/session (a short-lived private test room on the call server,
 * so an app can check signalling, media over UDP/TCP and the TURN relay from its own network).
 */
export const CALL_DIAGNOSTIC_STATUSES = ['ok', 'warn', 'fail', 'skip'] as const;
export const CallDiagnosticCheckSchema = z.object({
  id: z.string(),
  label: z.string(),
  status: z.enum(CALL_DIAGNOSTIC_STATUSES),
  /** What was found, in plain words. */
  detail: z.string(),
  /** What to do about it (admins), when the status isn't ok. */
  fix: z.string().optional(),
});
export type CallDiagnosticCheck = z.infer<typeof CallDiagnosticCheckSchema>;

export const CallServerDiagnosticsSchema = z.object({
  engine: CallEngineSchema.nullable(),
  /** Where the call server settings come from. */
  source: z.enum(['organization', 'platform', 'env']).nullable(),
  /** The signalling address apps connect to (admins only). */
  publicUrl: z.string().nullable(),
  checks: z.array(CallDiagnosticCheckSchema),
  checkedAt: z.string().datetime(),
});
export type CallServerDiagnostics = z.infer<typeof CallServerDiagnosticsSchema>;

export const CallDiagnosticSessionSchema = z.object({
  url: z.string(),
  token: z.string(),
  expiresAt: z.string().datetime(),
  /**
   * The addresses the call URL's host name resolves to, looked up by the API server. Compared
   * with the address the call server tells devices to send media to (LiveKit's node_ip).
   */
  siteAddresses: z.array(z.string()).optional(),
});
export type CallDiagnosticSession = z.infer<typeof CallDiagnosticSessionSchema>;

const IP_LITERAL = /^(\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:.]+\]|[0-9a-f]*:[0-9a-f:.]+)$/i;
const PRIVATE_ADDRESS = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|fc|fd|::1$)/i;

/**
 * The IP address a LiveKit server tells devices to send media to (its node_ip), read from the
 * TURN/STUN URLs of its join response (`turn:203.0.113.10:3478?transport=udp`). null when they
 * name a host name (turn.domain) instead of an address.
 */
export function advertisedCallAddress(iceUrls: readonly string[]): string | null {
  for (const u of iceUrls) {
    const m = /^(?:turns?|stuns?):(\[[^\]]+\]|[^:?/]+)/i.exec(u.trim());
    const host = m?.[1]?.replace(/^\[|\]$/g, '');
    if (host && IP_LITERAL.test(host)) return host;
  }
  return null;
}

/**
 * Checks that LiveKit's node_ip is where the site's domain points. A wrong node_ip (an old
 * server's address, say) lets calls signal, then hang on "Connecting" or drop, because devices
 * send audio and video to the wrong machine. null when there is nothing to compare.
 */
export function nodeIpCheck(
  advertised: string | null,
  siteAddresses: readonly string[] | undefined,
  siteHost: string,
): CallDiagnosticCheck | null {
  if (!advertised || !siteAddresses?.length) return null;
  const label = 'Call server address (node_ip)';
  if (siteAddresses.includes(advertised))
    return {
      id: 'node-ip',
      label,
      status: 'ok',
      detail: `The call server sends devices to ${advertised}, the address ${siteHost} points to.`,
    };
  // Private node_ip on a public site is reported by the media check already.
  if (PRIVATE_ADDRESS.test(advertised) && !siteAddresses.some((a) => PRIVATE_ADDRESS.test(a)))
    return null;
  return {
    id: 'node-ip',
    label,
    status: 'warn',
    detail: `The call server tells devices to send audio and video to ${advertised}, but ${siteHost} points to ${siteAddresses.join(', ')}. If ${advertised} isn’t this server (an old or different server), calls connect and then hang or drop.`,
    fix: `Set node_ip in environment/livekit.env to this server’s public IP (run curl -4 -s ifconfig.me on it, usually ${siteAddresses[0]}), then docker compose up -d --force-recreate livekit. Ignore this if ${siteHost} is behind a CDN proxy such as Cloudflare’s orange cloud.`,
  };
}

/**
 * Turns a failed call connection into what went wrong and where to look, instead of a
 * generic "couldn't connect". Signalling (the WebSocket to /rtc through the site's proxy) and
 * media (UDP/TCP straight to the call server's ports) fail differently.
 */
export function explainCallConnectFailure(
  message: string,
  url: string,
  pageIsHttps: boolean,
  testPath: string,
): string {
  const msg = message.toLowerCase();
  const test = ` ${testPath} shows exactly what is wrong.`;
  if (pageIsHttps && url.startsWith('ws:'))
    return `The call server address (${url}) isn't secure, so it was blocked. An admin needs to use wss:// in Integrations → Calls.${test}`;
  if (msg.includes('pc connection') || msg.includes('ice') || msg.includes('peer connection'))
    return `Connected to the call server, but audio and video couldn't get through. The server's call ports (UDP 7882, TCP 7881, UDP 3478 and UDP 30000-30100) are probably closed in its firewall, or node_ip in environment/livekit.env isn't the server's public IP.${test}`;
  if (
    msg.includes('401') ||
    msg.includes('unauthorized') ||
    msg.includes('invalid token') ||
    msg.includes('permission')
  )
    return `The call server refused the sign-in for this call: its key and secret don't match the API's (environment/livekit.env and Integrations → Calls).${test}`;
  if (msg.includes('signal') || msg.includes('websocket') || msg.includes('failed to fetch'))
    return `Couldn't open the call connection at ${url}. The site's proxy may not pass WebSockets to /rtc (switch on Websockets Support in Nginx Proxy Manager), or the call server isn't running.${test}`;
  return `Couldn't connect the call (${message || 'unknown error'}).${test}`;
}

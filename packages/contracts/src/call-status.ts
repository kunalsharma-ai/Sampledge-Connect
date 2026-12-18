import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';

/**
 * Call status for the person who is calling (docs/call-status.md).
 *
 * The API decides why a one-to-one call was not picked up from real events, never from a
 * guess in the app:
 *
 * - busy:        the other person was already in another call when this one came in.
 * - declined:    they pressed Decline (only shown if they allow it; otherwise it looks like
 *                no answer, so nobody learns they were turned down).
 * - offline:     none of their devices is connected to SampConnect and none confirmed the
 *                ring (signed out, browser and app closed, phone off).
 * - unreachable: a device looked connected but never confirmed the ring (lost its internet,
 *                asleep, stuck connection).
 * - no_answer:   their device rang (or may have rung) and nobody answered in time.
 *
 * `offline` and `unreachable` are only told to callers who may see the person's online
 * status (presence privacy); others hear the general "unavailable" message. `busy` follows
 * the person's "Show callers that I'm busy" setting, else it is told as no answer.
 *
 * The apps add two of their own, from their own connection (also real events): `failed`
 * (this device could not reach the call server) and `disconnected` (the call dropped and
 * could not be rejoined).
 */
export const CALL_UNANSWERED_REASONS = [
  'no_answer',
  'busy',
  'declined',
  'offline',
  'unreachable',
] as const;
export const CallUnansweredSchema = z.enum(CALL_UNANSWERED_REASONS);
export type CallUnanswered = z.infer<typeof CallUnansweredSchema>;

/** Everything a caller's screen can end on. */
export type CallOutcome = CallUnanswered | 'failed' | 'disconnected';

/** Voice announcements (no voice for `declined` or `disconnected`, by design). */
export const CALL_ANNOUNCEMENT_IDS = [
  'no_answer',
  'busy',
  'offline',
  'unreachable',
  'failed',
] as const;
export type CallAnnouncementId = (typeof CALL_ANNOUNCEMENT_IDS)[number];

export function announcementFor(outcome: CallOutcome): CallAnnouncementId | null {
  return (CALL_ANNOUNCEMENT_IDS as readonly string[]).includes(outcome)
    ? (outcome as CallAnnouncementId)
    : null;
}

/** Screen wording and icon for each outcome (icons are names the apps map to their sets). */
export interface CallOutcomeInfo {
  heading: string;
  detail: string;
  icon: 'phone-missed' | 'phone-busy' | 'phone-declined' | 'wifi-off' | 'signal-off' | 'alert';
  /** Shown as the accent colour of the status chip. */
  tone: 'neutral' | 'warning' | 'danger';
}

export const CALL_OUTCOME_INFO: Record<CallOutcome, CallOutcomeInfo> = {
  no_answer: {
    heading: 'Call not answered',
    detail: "They didn't pick up. Try again later or leave them a message.",
    icon: 'phone-missed',
    tone: 'neutral',
  },
  busy: {
    heading: 'User busy',
    detail: "They're on another call right now.",
    icon: 'phone-busy',
    tone: 'warning',
  },
  declined: {
    heading: 'Call declined',
    detail: "They couldn't take your call right now.",
    icon: 'phone-declined',
    tone: 'neutral',
  },
  offline: {
    heading: 'User offline',
    detail: "They aren't connected to SampConnect right now.",
    icon: 'wifi-off',
    tone: 'neutral',
  },
  unreachable: {
    heading: 'User unreachable',
    detail: "We couldn't reach any of their devices.",
    icon: 'signal-off',
    tone: 'warning',
  },
  failed: {
    heading: 'Connection failed',
    detail: "We couldn't connect your call. Check your connection and try again.",
    icon: 'alert',
    tone: 'danger',
  },
  disconnected: {
    heading: 'Call disconnected',
    detail: 'The call dropped because of a network problem.',
    icon: 'signal-off',
    tone: 'danger',
  },
};

// ---------- voice announcements ----------------------------------------------------------

/**
 * Languages with recorded announcements. The clips are made once, offline, by
 * scripts/make-announcements.py with Kokoro-82M (Apache-2.0 model, MIT runtime) and shipped
 * as static files: nothing is sent to a speech service while calling.
 */
export const ANNOUNCEMENT_LANGUAGES = ['en', 'hi', 'es', 'fr', 'pt', 'it'] as const;
export type AnnouncementLanguage = (typeof ANNOUNCEMENT_LANGUAGES)[number];
export const ANNOUNCEMENT_VOICES = ['female', 'male'] as const;
export type AnnouncementVoice = (typeof ANNOUNCEMENT_VOICES)[number];
export const ANNOUNCEMENT_SPEEDS = ['normal', 'slow'] as const;
export type AnnouncementSpeed = (typeof ANNOUNCEMENT_SPEEDS)[number];

export const ANNOUNCEMENT_LANGUAGE_NAMES: Record<AnnouncementLanguage, string> = {
  en: 'English',
  hi: 'हिन्दी (Hindi)',
  es: 'Español (Spanish)',
  fr: 'Français (French)',
  pt: 'Português (Portuguese)',
  it: 'Italiano (Italian)',
};

/** What each announcement says, per language. Also shown as text under the status. */
export const ANNOUNCEMENT_TEXT: Record<AnnouncementLanguage, Record<CallAnnouncementId, string>> = {
  en: {
    no_answer:
      'The person you are trying to reach is currently not answering your call. Please try again later.',
    busy: 'The person you are trying to reach is currently busy on another call. Please try again later.',
    offline:
      'The SampConnect user you are trying to reach is currently offline. Please try again later.',
    unreachable:
      'The person you are trying to reach is currently unavailable or unreachable. Please try again later.',
    failed:
      'Sorry, we are unable to connect your call at the moment. Please check your connection and try again.',
  },
  hi: {
    no_answer:
      'आप जिस व्यक्ति से संपर्क करना चाहते हैं, वह अभी आपकी कॉल का जवाब नहीं दे रहे हैं। कृपया कुछ देर बाद फिर से प्रयास करें।',
    busy: 'आप जिस व्यक्ति से संपर्क करना चाहते हैं, वह अभी दूसरी कॉल पर व्यस्त हैं। कृपया कुछ देर बाद फिर से प्रयास करें।',
    offline:
      'आप जिस सैम्प कनेक्ट उपयोगकर्ता से संपर्क करना चाहते हैं, वह अभी ऑफ़लाइन हैं। कृपया कुछ देर बाद फिर से प्रयास करें।',
    unreachable:
      'आप जिस व्यक्ति से संपर्क करना चाहते हैं, वह अभी उपलब्ध नहीं हैं या पहुँच से बाहर हैं। कृपया कुछ देर बाद फिर से प्रयास करें।',
    failed: 'क्षमा करें, अभी आपकी कॉल नहीं जुड़ पा रही है। कृपया अपना कनेक्शन जाँचें और फिर से प्रयास करें।',
  },
  es: {
    no_answer:
      'La persona a la que intenta llamar no está contestando en este momento. Por favor, inténtelo más tarde.',
    busy: 'La persona a la que intenta llamar está ocupada en otra llamada. Por favor, inténtelo más tarde.',
    offline:
      'El usuario de SampConnect al que intenta llamar está desconectado en este momento. Por favor, inténtelo más tarde.',
    unreachable:
      'La persona a la que intenta llamar no está disponible o no se puede localizar. Por favor, inténtelo más tarde.',
    failed:
      'Lo sentimos, no podemos conectar su llamada en este momento. Compruebe su conexión e inténtelo de nuevo.',
  },
  fr: {
    no_answer:
      'La personne que vous essayez de joindre ne répond pas pour le moment. Veuillez réessayer plus tard.',
    busy: 'La personne que vous essayez de joindre est déjà en ligne. Veuillez réessayer plus tard.',
    offline:
      "L'utilisateur SampConnect que vous essayez de joindre est actuellement hors ligne. Veuillez réessayer plus tard.",
    unreachable:
      "La personne que vous essayez de joindre n'est pas disponible pour le moment. Veuillez réessayer plus tard.",
    failed:
      'Désolé, nous ne parvenons pas à établir votre appel pour le moment. Vérifiez votre connexion et réessayez.',
  },
  pt: {
    no_answer:
      'A pessoa para quem você está ligando não está atendendo no momento. Por favor, tente novamente mais tarde.',
    busy: 'A pessoa para quem você está ligando está ocupada em outra chamada. Por favor, tente novamente mais tarde.',
    offline:
      'O usuário do SampConnect para quem você está ligando está offline no momento. Por favor, tente novamente mais tarde.',
    unreachable:
      'A pessoa para quem você está ligando está indisponível ou fora de alcance. Por favor, tente novamente mais tarde.',
    failed:
      'Desculpe, não foi possível completar sua chamada agora. Verifique sua conexão e tente novamente.',
  },
  it: {
    no_answer:
      'La persona che sta cercando di chiamare al momento non risponde. La preghiamo di riprovare più tardi.',
    busy: 'La persona che sta cercando di chiamare è impegnata in un’altra chiamata. La preghiamo di riprovare più tardi.',
    offline:
      'L’utente SampConnect che sta cercando di chiamare al momento non è in linea. La preghiamo di riprovare più tardi.',
    unreachable:
      'La persona che sta cercando di chiamare non è al momento disponibile o raggiungibile. La preghiamo di riprovare più tardi.',
    failed:
      'Siamo spiacenti, al momento non è possibile collegare la sua chiamata. Controlli la connessione e riprovi.',
  },
};

/** Sound id (also the file name without .mp3) of one recorded announcement. */
export function announcementSoundId(
  lang: AnnouncementLanguage,
  voice: AnnouncementVoice,
  speed: AnnouncementSpeed,
  id: CallAnnouncementId,
): string {
  return `announce-${lang}-${voice}-${speed}-${id.replace('_', '-')}`;
}

/** The announcement language for a person: their choice, else their app language, else English. */
export function announcementLanguage(
  pref: string | null | undefined,
  appLanguage: string | null | undefined,
): AnnouncementLanguage {
  const pick = (c: string | null | undefined) => {
    const base = (c ?? '').toLowerCase().split('-')[0] ?? '';
    return (ANNOUNCEMENT_LANGUAGES as readonly string[]).includes(base)
      ? (base as AnnouncementLanguage)
      : null;
  };
  if (pref && pref !== 'auto') return pick(pref) ?? 'en';
  return pick(appLanguage) ?? 'en';
}

// ---------- server-side classification ----------------------------------------------------

/** A ring with no device left to confirm it is called offline/unreachable after this long. */
export const RING_ACK_GRACE_MS = 6_000;
/** Devices that were (or looked) connected have this long to confirm they are ringing. */
export const RING_ACK_DEADLINE_MS = 12_000;

/**
 * What the API knows about one invitee of a ringing call. `sockets`: a live connection to
 * SampConnect when the call came in. `ackable`: rings sent to places that confirm on their
 * own (open apps, browser notifications). `blind`: phone notifications, which can be shown
 * without the app running and so never confirm; a call that reached one keeps ringing.
 */
export interface RingFacts {
  /** Milliseconds since the call started ringing this person. */
  elapsedMs: number;
  acked: boolean;
  sockets: boolean;
  ackable: number;
  blind: number;
}

/**
 * Early verdict for a ring nobody answered yet: `offline` or `unreachable` once it is clear
 * no device can ring, else null (keep ringing; the ring timeout makes it no answer).
 */
export function earlyRingVerdict(f: RingFacts): 'offline' | 'unreachable' | null {
  if (f.acked || f.blind > 0) return null;
  const canRing = f.sockets || f.ackable > 0;
  if (!canRing) return f.elapsedMs >= RING_ACK_GRACE_MS ? 'offline' : null;
  if (f.elapsedMs < RING_ACK_DEADLINE_MS) return null;
  // Something looked connected but nothing confirmed: the connection is stale.
  return f.sockets ? 'unreachable' : 'offline';
}

/** Who may learn what, from the person being called (their privacy choices). */
export interface CallStatusVisibility {
  /** May the caller see this person's online status (presence privacy)? */
  online: boolean;
  /** "Show callers that I'm on another call". */
  busy: boolean;
  /** "Show callers when I decline". */
  declined: boolean;
}

/** The reason a caller is told, after the person's privacy choices. */
export function visibleUnanswered(reason: CallUnanswered, v: CallStatusVisibility): CallUnanswered {
  if (reason === 'busy') return v.busy ? 'busy' : 'no_answer';
  if (reason === 'declined') return v.declined ? 'declined' : 'no_answer';
  if (reason === 'offline' || reason === 'unreachable') return v.online ? reason : 'unreachable';
  return reason;
}

/** "Calling…" until a device of theirs confirms it is ringing, then "Ringing…". */
export function outgoingCallLabel(
  phase: 'connecting' | 'calling' | 'ringing' | 'reconnecting',
): string {
  return phase === 'connecting'
    ? 'Connecting…'
    : phase === 'reconnecting'
      ? 'Reconnecting…'
      : phase === 'ringing'
        ? 'Ringing…'
        : 'Calling…';
}

/** Short quick replies offered on the incoming call screen. */
export const CALL_QUICK_REPLIES = [
  "Can't talk now. I'll call you back.",
  "I'm in a meeting. Can you message me?",
  "On my way. I'll call you soon.",
  'Call you in 5 minutes.',
] as const;

// ---------------------------------------------------------------------------------------------
// Voicemail: a voice message left after a one-to-one call nobody answered.
// ---------------------------------------------------------------------------------------------

/** How long after an unanswered call the caller may still leave a voice message. */
export const VOICEMAIL_WINDOW_MS = 15 * 60_000;
/** Longest voice message after a call. */
export const MAX_VOICEMAIL_MS = 3 * 60_000;

export const CallVoicemailSchema = z.object({
  attachmentId: ServerIdSchema,
  /** The chat message that carries it (it also appears in the chat). */
  messageId: ServerIdSchema,
  durationMs: z.number().int().nonnegative().nullable(),
  at: z.string().datetime(),
  /** When the person it was left for first played it, or null. */
  listenedAt: z.string().datetime().nullable(),
});
export type CallVoicemail = z.infer<typeof CallVoicemailSchema>;

/** POST /v1/calls/:callId/voicemail: a ready voice upload (recording 'voice') in that chat. */
export const LeaveVoicemailRequestSchema = z.object({
  attachmentId: ServerIdSchema,
  /** Idempotency key for the chat message. */
  clientMessageId: ClientIdSchema,
});
export type LeaveVoicemailRequest = z.infer<typeof LeaveVoicemailRequestSchema>;

/** Chat text of the message that carries a voicemail. */
export const VOICEMAIL_MESSAGE_TEXT = 'Voice message after a missed call';

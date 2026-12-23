import { isOneToOneCall, type CallShape } from './call-quality.js';
import { CallUnansweredSchema, type CallUnanswered } from './call-status.js';
import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import { CallEngineSchema, CallMediaSchema, CallParticipantStateSchema } from './calls.js';
import { RecordingKindSchema } from './attachments.js';
import { CallVoicemailSchema } from './call-status.js';

/**
 * Call history ("Calls" section): every voice and video call you were part of, on either call
 * engine (LiveKit or Jitsi), newest first, the way a phone's call log works. Built from the
 * call records the API already keeps, so nothing extra is written while a call runs.
 * See docs/call-history.md.
 */

/**
 * How a call went, seen by the person reading the log.
 * outgoing: you started it. incoming: someone else did.
 * answered: you were in it with at least one other person.
 * missed: it rang for you and you never picked up. declined: you said no.
 * unanswered: your outgoing call that nobody picked up (or everybody declined).
 * ongoing: the call is still live.
 */
export const CALL_LOG_OUTCOMES = [
  'answered',
  'missed',
  'declined',
  'unanswered',
  'ongoing',
] as const;
export const CallLogOutcomeSchema = z.enum(CALL_LOG_OUTCOMES);
export type CallLogOutcome = z.infer<typeof CallLogOutcomeSchema>;

export const CALL_LOG_FILTERS = [
  'all',
  'missed',
  'incoming',
  'outgoing',
  'video',
  'voice',
  'voicemail',
] as const;
export const CallLogFilterSchema = z.enum(CALL_LOG_FILTERS);
export type CallLogFilter = z.infer<typeof CallLogFilterSchema>;

/** GET /v1/calls/history query. */
export const CallLogQuerySchema = z.object({
  filter: CallLogFilterSchema.default('all'),
  /** Only calls in this conversation (the "call info" view of one chat). */
  conversationId: ServerIdSchema.optional(),
  /** Cursor: startedAt of the last item of the previous page. */
  before: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type CallLogQuery = z.input<typeof CallLogQuerySchema>;

/** Someone else in the call, with enough to draw their name and photo without a lookup. */
export const CallLogPersonSchema = z.object({
  userId: ServerIdSchema,
  displayName: z.string(),
  /** Profile photo path on the API (`/v1/avatars/...`), or null for initials. */
  avatarUrl: z.string().nullable(),
  state: CallParticipantStateSchema,
});
export type CallLogPerson = z.infer<typeof CallLogPersonSchema>;

export const CallLogRecordingSchema = z.object({
  recordingId: ServerIdSchema,
  kind: RecordingKindSchema,
  durationMs: z.number().int().nonnegative().nullable(),
});
export type CallLogRecording = z.infer<typeof CallLogRecordingSchema>;

/**
 * This call's entry in Recordings & transcripts (docs/call-records.md), when it has one you can
 * open: what was kept (audio, video, transcript, notes) so the call log shows it at a glance.
 */
export const CallLogRecordSchema = z.object({
  recordId: ServerIdSchema,
  /** Same values as CallRecord.status: consent, recording, processing, ready, partial... */
  status: z.string(),
  audio: z.boolean(),
  video: z.boolean(),
  /** off, waiting, queued, processing, ready, failed, not_configured */
  transcript: z.string(),
  segmentCount: z.number().int().nonnegative(),
  notesCount: z.number().int().nonnegative(),
  recordedBy: ServerIdSchema.nullable(),
});
export type CallLogRecord = z.infer<typeof CallLogRecordSchema>;

export const CallLogEntrySchema = z.object({
  callId: ServerIdSchema,
  conversationId: ServerIdSchema,
  /** dm: a one-to-one call; anything else is a group call. */
  conversationKind: z.string(),
  /** The chat's name (groups, channels), or null for a one-to-one chat. */
  conversationName: z.string().nullable(),
  media: CallMediaSchema,
  engine: CallEngineSchema,
  direction: z.enum(['outgoing', 'incoming']),
  outcome: CallLogOutcomeSchema,
  group: z.boolean(),
  startedBy: ServerIdSchema,
  /** Calls I made that nobody picked up: why (cancelled, declined, busy...), when known. */
  reason: z
    .union([CallUnansweredSchema, z.literal('cancelled')])
    .nullable()
    .optional(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  /** How long the call lasted once answered, or null (missed, unanswered, still live). */
  durationSec: z.number().int().nonnegative().nullable(),
  /** Everyone in the call except you: the caller first, then the rest (at most 12). */
  people: z.array(CallLogPersonSchema),
  /** How many other people were invited or joined (people may be cut to 12). */
  peopleCount: z.number().int().nonnegative(),
  /** External guests who joined (meetings). */
  guestCount: z.number().int().nonnegative(),
  /** Recordings made in this call that still exist (open them from Recordings). */
  recordings: z.array(CallLogRecordingSchema),
  /** Its recording, transcript and notes in Recordings & transcripts, or null. */
  record: CallLogRecordSchema.nullable().optional(),
  /** The voice message left after this call went unanswered, if any. */
  voicemail: CallVoicemailSchema.nullable().optional(),
});
export type CallLogEntry = z.infer<typeof CallLogEntrySchema>;

export const CallLogPageSchema = z.object({
  items: z.array(CallLogEntrySchema),
  nextBefore: z.string().datetime().nullable(),
  /** Missed calls since you last opened Calls (the badge). */
  missedUnseen: z.number().int().nonnegative(),
});
export type CallLogPage = z.infer<typeof CallLogPageSchema>;

/** GET /v1/calls/history/summary: the badge alone. */
export const CallLogSummarySchema = z.object({
  missedUnseen: z.number().int().nonnegative(),
  /** When you last opened Calls (on any device), or null. */
  seenAt: z.string().datetime().nullable(),
});
export type CallLogSummary = z.infer<typeof CallLogSummarySchema>;

/** Body of POST /v1/calls/history/remove: take calls off your own log (others keep theirs). */
export const RemoveCallLogRequestSchema = z.object({
  callIds: z.array(ServerIdSchema).min(1).max(200),
});
export type RemoveCallLogRequest = z.infer<typeof RemoveCallLogRequestSchema>;

/**
 * Payload of `calllog:changed` (your devices only). call: a call you're part of started,
 * changed or ended. seen: you opened Calls somewhere (badge cleared). removed / cleared:
 * you took entries off your log. Lists refetch GET /v1/calls/history; a reconnect refetches
 * too, so a missed event is recovered.
 */
export const CallLogChangedEventSchema = z.object({
  reason: z.enum(['call', 'seen', 'removed', 'cleared']),
  callIds: z.array(ServerIdSchema),
  missedUnseen: z.number().int().nonnegative().optional(),
});
export type CallLogChangedEvent = z.infer<typeof CallLogChangedEventSchema>;

/** Outcome of a call for one person (shared by the API and offline clients). */
export function callLogOutcome(
  call: {
    status: 'live' | 'ended';
    startedBy: string;
    participants: { userId: string; state: string; joinedAt: string | Date | null }[];
    guestsJoined?: number;
  },
  me: string,
): CallLogOutcome {
  const mine = call.participants.find((p) => p.userId === me);
  const othersJoined =
    call.participants.filter((p) => p.userId !== me && p.joinedAt).length +
    (call.guestsJoined ?? 0);
  if (call.startedBy === me) {
    if (call.status === 'live') return 'ongoing';
    return othersJoined > 0 ? 'answered' : 'unanswered';
  }
  if (mine?.joinedAt) return call.status === 'live' ? 'ongoing' : 'answered';
  if (mine?.state === 'declined') return 'declined';
  if (call.status === 'live') return 'ongoing';
  return 'missed';
}

/**
 * Why a one-to-one call I made was not picked up, for the call log: what the caller was told
 * at the time, or 'cancelled' when they hung up while it was still ringing.
 */
export function callLogReason(
  call: CallShape & { startedBy: string; unanswered?: CallUnanswered | null },
  me: string,
): CallUnanswered | 'cancelled' | null {
  if (call.startedBy !== me || call.status !== 'ended' || !isOneToOneCall(call)) return null;
  if (call.participants.some((p) => p.userId !== me && p.joinedAt)) return null;
  if (call.unanswered) return call.unanswered;
  // Calls from before reasons were kept don't have the field at all.
  return call.unanswered === null ? 'cancelled' : null;
}

/** Short label for an outcome ("Missed", "Declined", "No answer"...). */
export function callLogLabel(
  e: Pick<CallLogEntry, 'direction' | 'outcome'> & Partial<Pick<CallLogEntry, 'reason'>>,
): string {
  switch (e.outcome) {
    case 'missed':
      return 'Missed';
    case 'declined':
      return 'Declined';
    case 'unanswered':
      return e.reason === 'cancelled'
        ? 'Cancelled'
        : e.reason === 'declined'
          ? 'Declined'
          : e.reason === 'busy'
            ? 'Busy'
            : e.reason === 'offline' || e.reason === 'unreachable'
              ? 'Unreachable'
              : 'No answer';
    case 'ongoing':
      return 'Ongoing';
    default:
      return e.direction === 'outgoing' ? 'Outgoing' : 'Incoming';
  }
}

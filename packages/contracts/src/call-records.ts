import { z } from 'zod';
import { ServerIdSchema } from './ids.js';

/**
 * Call Recordings & Transcripts (docs/call-records.md).
 *
 * One record per call that someone recorded, transcribed or wrote notes about. A record keeps:
 * - files: the audio recording, the video recording (video calls) and, when the recorder
 *   stopped and started again, more parts. Files live in the workspace's file store (folder
 *   store, never MongoDB) and count against the storage of the person who recorded.
 * - a transcript: timestamped segments with the speaker's name, made by the workspace's own
 *   speech-to-text server (Settings → Integrations → Speech-to-text). Queued, never blocks a call.
 * - notes: written during or after the call, with follow-ups, reminders and a contact.
 *
 * Who records: the app of the person who pressed Record records the call it receives (every
 * voice, and for video every camera and screen share, drawn into one picture) and uploads it in
 * small pieces while the call goes on, so a dropped connection or a closed tab loses seconds,
 * not the call. Where that is not possible (the phone app), the server recorder records instead,
 * when the workspace has one.
 */

export const CALL_RECORD_TABS = ['all', 'audio', 'video', 'transcripts', 'notes'] as const;
export type CallRecordTab = (typeof CALL_RECORD_TABS)[number];

export const CALL_RECORD_FILE_KINDS = ['audio', 'video'] as const;
export type CallRecordFileKind = (typeof CALL_RECORD_FILE_KINDS)[number];

/** What to make of a call. A voice call has no video. */
export const RecordingOptionsSchema = z
  .object({
    audio: z.boolean(),
    video: z.boolean(),
    transcript: z.boolean(),
  })
  .refine((o) => o.audio || o.video || o.transcript, 'Choose at least one');
export type RecordingOptions = z.infer<typeof RecordingOptionsSchema>;

/** Who recorded the files: the recorder's app, or the workspace's server recorder (egress). */
export const RECORDING_SOURCES = ['app', 'server'] as const;
export type RecordingSource = (typeof RECORDING_SOURCES)[number];

/**
 * What a recording captures (docs/call-records.md → Recording modes):
 * - audio: every voice in the call (and shared-screen sound), no picture.
 * - video: everyone's camera (name tiles for cameras that are off) with every voice. Shared
 *   screens are left out.
 * - screen: the shared screen, full size, with every voice. While nobody shares, the picture
 *   says so (server recorder: the person talking is shown instead).
 * - full: the whole call: a shared screen large with the cameras beside it, or a grid of
 *   cameras, with every voice.
 * Nobody's own desktop is captured unless they share it in the call.
 */
export const RECORDING_MODES = ['audio', 'video', 'screen', 'full'] as const;
export type RecordingMode = (typeof RECORDING_MODES)[number];

export const RECORDING_MODE_INFO: Record<
  RecordingMode,
  {
    label: string;
    short: string;
    /** What the browser recorder captures. */
    captures: string;
    /** What the server recorder captures (its layouts differ slightly; said plainly). */
    serverCaptures: string;
    needsVideoCall: boolean;
  }
> = {
  audio: {
    label: 'Audio only',
    short: 'audio',
    captures: 'Every voice in the call, and the sound of shared screens. No picture.',
    serverCaptures: 'Every voice in the call, and the sound of shared screens. No picture.',
    needsVideoCall: false,
  },
  video: {
    label: 'Video and audio',
    short: 'video',
    captures:
      'Everyone’s camera (a name tile when a camera is off) and every voice. Shared screens are not included.',
    serverCaptures:
      'Everyone’s camera in a grid and every voice. While someone shares a screen, the server recorder shows it too (it can’t leave it out).',
    needsVideoCall: true,
  },
  screen: {
    label: 'Shared screen and audio',
    short: 'screen',
    captures:
      'The screen someone shares in the call, full size, and every voice. Nobody’s own desktop is captured unless they share it.',
    serverCaptures:
      'The screen someone shares in the call, full size, and every voice. While nobody shares, the person talking is shown. Nobody’s own desktop is captured unless they share it.',
    needsVideoCall: true,
  },
  full: {
    label: 'Complete call',
    short: 'full call',
    captures: 'A shared screen large with the cameras beside it (or all cameras), and every voice.',
    serverCaptures:
      'A shared screen (or the person talking) large with the other cameras beside it, and every voice.',
    needsVideoCall: true,
  },
};

/** The mode of a recording made before modes existed. */
export const modeOf = (o: { video: boolean; mode?: RecordingMode | null }): RecordingMode =>
  o.mode ?? (o.video ? 'full' : 'audio');

/** POST /v1/calls/:callId/record */
export const StartCallRecordingSchema = z.object({
  audio: z.boolean().default(true),
  video: z.boolean().default(false),
  transcript: z.boolean().default(true),
  /** What the picture shows. Sets `video` (every mode but audio records a picture). */
  mode: z.enum(RECORDING_MODES).optional(),
  /**
   * `server`: the workspace's server recorder (keeps recording when anyone reloads, drops off
   * or leaves). `app`: this browser records what it receives (stops if this tab closes).
   * `auto` (default): the server recorder when the workspace has one, else this app.
   */
  source: z.enum([...RECORDING_SOURCES, 'auto']).default('auto'),
  /** This device can record the call itself, so it takes over if the server recorder fails. */
  canRecordHere: z.boolean().default(false),
  /** Why, in the asker's words: shown with the request to everyone who is asked. */
  reason: z.string().trim().max(200).optional(),
});
export type StartCallRecording = z.input<typeof StartCallRecordingSchema>;

/** left: the person left the call before answering (they are asked again if they come back). */
export const CONSENT_STATES = ['pending', 'accepted', 'declined', 'notified', 'left'] as const;
export type ConsentState = (typeof CONSENT_STATES)[number];

export const CallRecordConsentSchema = z.object({
  userId: ServerIdSchema.nullable(),
  /** Guests have no user id. */
  guestId: z.string().nullable(),
  name: z.string(),
  state: z.enum(CONSENT_STATES),
  at: z.string().datetime().nullable(),
});
export type CallRecordConsent = z.infer<typeof CallRecordConsentSchema>;

/**
 * The recording going on in a call right now (one at a time).
 * - consent: waiting for everyone in the call to allow it (Settings → Recording: Ask everyone).
 * - live: recording (and, when a transcript was chosen, transcribing live).
 * - paused: someone paused it; nothing is recorded or transcribed until it is resumed.
 * - stopping: the recorder is uploading the last pieces.
 */
export const SESSION_STATES = ['consent', 'live', 'paused', 'stopping'] as const;
export type RecordingSessionState = (typeof SESSION_STATES)[number];

export const RecordingSessionSchema = z.object({
  sessionId: ServerIdSchema,
  state: z.enum(SESSION_STATES),
  source: z.enum(RECORDING_SOURCES),
  startedBy: ServerIdSchema,
  startedByName: z.string(),
  /** Whose app records (app source): the person who started it. */
  recorderId: ServerIdSchema.nullable(),
  options: z.object({ audio: z.boolean(), video: z.boolean(), transcript: z.boolean() }),
  /** What the picture shows (audio for voice-only recordings). */
  mode: z.enum(RECORDING_MODES).default('full'),
  requestedAt: z.string().datetime(),
  /** When recording began (after consent). */
  liveAt: z.string().datetime().nullable(),
  /** Consent: until this time people may answer; afterwards the request lapses. */
  consentUntil: z.string().datetime().nullable(),
  consent: z.array(CallRecordConsentSchema),
  /** Part number of this session's files (1 for the first recording of the call). */
  part: z.number().int().min(1),
  /** While paused: since when and by whom. */
  pausedAt: z.string().datetime().nullable().default(null),
  pausedByName: z.string().nullable().default(null),
  /** Time spent paused so far (the REC timer leaves it out). */
  pausedMs: z.number().int().nonnegative().default(0),
  /** Why the asker wants to record, in their words. */
  reason: z.string().nullable().default(null),
  /** When the recorder really began (after consent it needs a moment to start). */
  recordingAt: z.string().datetime().nullable().default(null),
  /** Paused by itself because someone who just joined hasn't answered yet. */
  waitingForConsent: z.boolean().default(false),
  /** The server recorder failed, so the asker's browser took over (same request and answers). */
  tookOver: z.boolean().default(false),
});
export type RecordingSession = z.infer<typeof RecordingSessionSchema>;

/**
 * One request to record, from asking to its end (docs/call-records.md → Recording requests):
 * - pending: waiting for answers. approved: everyone allowed it, the recorder is starting.
 * - recording / paused: running. stopped: ended normally (or being saved).
 * - rejected: someone didn't allow it; nothing was recorded.
 * - cancelled: taken back, nobody answered in time, or people left. failed: see failureReason.
 */
export const RECORDING_REQUEST_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'recording',
  'paused',
  'stopped',
  'failed',
  'cancelled',
] as const;
export type RecordingRequestStatus = (typeof RECORDING_REQUEST_STATUSES)[number];

/**
 * Why a request ended: someone stopped it or took it back, someone who joined later or had
 * allowed it said no (consent_withdrawn), nobody answered in time, the people it needed left,
 * the call ended, the time limit, or an error.
 */
export const RECORDING_END_REASONS = [
  'stopped',
  'declined',
  'withdrawn',
  'consent_withdrawn',
  'no_answer',
  'left',
  'call_ended',
  'limit',
  'error',
] as const;
export type RecordingEndReason = (typeof RECORDING_END_REASONS)[number];

export const RecordingRequestSchema = z.object({
  /** The recording session's id. */
  requestId: ServerIdSchema,
  callId: ServerIdSchema,
  status: z.enum(RECORDING_REQUEST_STATUSES),
  requestedBy: ServerIdSchema,
  requestedByName: z.string(),
  reason: z.string().nullable(),
  mode: z.enum(RECORDING_MODES),
  options: z.object({ audio: z.boolean(), video: z.boolean(), transcript: z.boolean() }),
  source: z.enum(RECORDING_SOURCES),
  /** Everyone who was asked, their answer and when they gave it. */
  recipients: z.array(CallRecordConsentSchema),
  requestedAt: z.string().datetime(),
  /** When the last needed answer came (approved or rejected). */
  respondedAt: z.string().datetime().nullable(),
  /** When recording really began, and ended. */
  startedAt: z.string().datetime().nullable(),
  endedAt: z.string().datetime().nullable(),
  endReason: z.enum(RECORDING_END_REASONS).nullable(),
  endedBy: ServerIdSchema.nullable(),
  endedByName: z.string().nullable(),
  /** What went wrong, in plain words. */
  failureReason: z.string().nullable(),
});
export type RecordingRequest = z.infer<typeof RecordingRequestSchema>;
/** Requests kept per call. */
export const RECORDING_REQUESTS_KEPT = 50;

const listNames = (names: string[]) =>
  names.length < 2
    ? (names[0] ?? 'Someone')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** What to tell `me` about a request that ended (web and phone), or null while it runs. */
export function recordingOutcomeText(
  r: RecordingRequest,
  me: string,
): { tone: 'good' | 'info' | 'bad'; text: string } | null {
  const by = r.endedBy === me ? 'You' : (r.endedByName ?? 'Someone');
  const asker = r.requestedBy === me ? 'You' : r.requestedByName;
  const kept = r.startedAt ? 'What was recorded until then is saved.' : 'Nothing was recorded.';
  switch (r.status) {
    case 'rejected':
      return { tone: 'bad', text: `${by} didn’t allow recording. Nothing was recorded.` };
    case 'failed':
      return {
        tone: 'bad',
        text: `Recording failed. ${r.failureReason ?? 'Nothing could be saved.'}`,
      };
    case 'cancelled':
      if (r.endReason === 'no_answer') {
        const silent = r.recipients.filter((c) => c.state === 'pending');
        return {
          tone: 'info',
          text: silent.some((c) => c.userId === me)
            ? `${asker} asked to record and you didn’t answer in time. Nothing was recorded.`
            : `${listNames(silent.map((c) => c.name))} didn’t answer in time. Nothing was recorded.`,
        };
      }
      return {
        tone: 'info',
        text:
          r.endReason === 'call_ended'
            ? 'The call ended before everyone answered. Nothing was recorded.'
            : r.endReason === 'left'
              ? 'The recording request ended because people left the call. Nothing was recorded.'
              : `${by} cancelled the recording request.`,
      };
    case 'stopped':
      if (!r.endedAt) return null;
      if (!r.startedAt)
        return { tone: 'info', text: 'Recording stopped before it began. Nothing was recorded.' };
      return {
        tone: 'good',
        text:
          r.endReason === 'consent_withdrawn'
            ? `Recording stopped: ${by === 'You' ? 'you' : by} didn’t allow it any longer. ${kept}`
            : r.endReason === 'no_answer'
              ? `Recording stopped: someone who joined didn’t answer. ${kept}`
              : r.endReason === 'limit'
                ? 'Recording stopped at the time limit. It is in Recordings & transcripts.'
                : r.endReason === 'stopped'
                  ? `${by} stopped the recording. It is in Recordings & transcripts.`
                  : 'Recording stopped. It is in Recordings & transcripts.',
      };
    default:
      return null;
  }
}

/**
 * - recording: pieces are arriving.
 * - processing: the last piece arrived; the file is being stored.
 * - ready: playable.
 * - partial: the recorder vanished (closed tab, lost network for good); what arrived is kept.
 * - failed: nothing usable arrived, or the server recorder failed.
 * - deleted: someone deleted it, or the retention rule did.
 */
export const CALL_RECORD_FILE_STATUSES = [
  'recording',
  'processing',
  'ready',
  'partial',
  'failed',
  'deleted',
] as const;
export type CallRecordFileStatus = (typeof CALL_RECORD_FILE_STATUSES)[number];

export const CallRecordFileSchema = z.object({
  fileId: ServerIdSchema,
  kind: z.enum(CALL_RECORD_FILE_KINDS),
  part: z.number().int().min(1),
  source: z.enum(RECORDING_SOURCES),
  status: z.enum(CALL_RECORD_FILE_STATUSES),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative().nullable(),
  /** Where this part starts, from the start of the first part (for the transcript timeline). */
  offsetMs: z.number().int().nonnegative(),
  startedAt: z.string().datetime(),
  /** The stored file (an attachment): open it with GET /v1/attachments/:id/url. */
  attachmentId: ServerIdSchema.nullable(),
  /** Why it failed or is partial, in plain words. */
  error: z.string().nullable(),
  /** Hidden files only feed the transcript (Audio not chosen) and go once it is done. */
  hidden: z.boolean(),
  /** What the picture shows (null on recordings made before modes existed). */
  mode: z.enum(RECORDING_MODES).nullable().default(null),
});
export type CallRecordFile = z.infer<typeof CallRecordFileSchema>;

/**
 * - off: nobody asked for a transcript.
 * - waiting: the recording is still going; transcription starts when its audio is stored.
 * - queued / processing: in the speech-to-text queue.
 * - ready: done (and maybe corrected by people).
 * - failed: the server answered with an error; `error` says why, "Try again" re-queues.
 * - not_configured: there is no speech-to-text server in Settings → Integrations yet. The
 *   recording is kept; "Transcribe now" works once one is added.
 */
export const CALL_TRANSCRIPT_STATUSES = [
  'off',
  'waiting',
  'queued',
  'processing',
  'ready',
  'failed',
  'not_configured',
] as const;
export type CallTranscriptStatus = (typeof CALL_TRANSCRIPT_STATUSES)[number];

export const CallTranscriptSegmentSchema = z.object({
  /** Stable index within the transcript. */
  i: z.number().int().nonnegative(),
  /** From the start of the first recording part. */
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  /** Which recording part the words are in. */
  part: z.number().int().min(1),
  /** User id, `guest:<id>`, or null when nobody was clearly speaking. */
  speakerId: z.string().nullable(),
  speakerName: z.string(),
  text: z.string(),
  edited: z.boolean(),
});
export type CallTranscriptSegment = z.infer<typeof CallTranscriptSegmentSchema>;

export const CallTranscriptSchema = z.object({
  recordId: ServerIdSchema,
  status: z.enum(CALL_TRANSCRIPT_STATUSES),
  language: z.string().nullable(),
  segments: z.array(CallTranscriptSegmentSchema),
  /** Made from the live transcript during the call (no recording was transcribed yet). The
   * transcript made from the recording replaces it once it is ready. */
  fromLive: z.boolean().default(false),
  error: z.string().nullable(),
  /** Bumped by every edit; send it back with edits (409 when someone else edited first). */
  revision: z.number().int().nonnegative(),
  editedBy: ServerIdSchema.nullable(),
  editedAt: z.string().datetime().nullable(),
  model: z.string().nullable(),
  updatedAt: z.string().datetime(),
  canEdit: z.boolean(),
});
export type CallTranscript = z.infer<typeof CallTranscriptSchema>;

/** PATCH /v1/call-records/:id/transcript */
export const EditTranscriptSchema = z.object({
  revision: z.number().int().nonnegative(),
  segments: z
    .array(
      z.object({
        i: z.number().int().nonnegative(),
        text: z.string().max(5000).optional(),
        speakerName: z.string().trim().min(1).max(120).optional(),
      }),
    )
    .min(1)
    .max(500),
  /** Rename this speaker everywhere in the transcript (e.g. "Speaker" → "Rahul"). */
  renameSpeaker: z
    .object({ from: z.string().max(120), to: z.string().trim().min(1).max(120) })
    .optional(),
});
export type EditTranscript = z.infer<typeof EditTranscriptSchema>;

export const CallRecordParticipantSchema = z.object({
  userId: ServerIdSchema.nullable(),
  name: z.string(),
  guest: z.boolean(),
});

export const CALL_RECORD_STATUSES = [
  'consent',
  'recording',
  'processing',
  'ready',
  'partial',
  'failed',
  'declined',
  'notes',
] as const;
/**
 * The record as a whole, for the list's status chip: consent (asking), recording,
 * processing (storing or transcribing), ready, partial, failed, declined (someone said no and
 * nothing was recorded), notes (only notes, nothing recorded).
 */
export type CallRecordStatus = (typeof CALL_RECORD_STATUSES)[number];

export const CallRecordSchema = z.object({
  recordId: ServerIdSchema,
  callId: ServerIdSchema,
  conversationId: ServerIdSchema,
  title: z.string(),
  media: z.enum(['audio', 'video']),
  engine: z.enum(['livekit', 'jitsi']),
  callStartedAt: z.string().datetime(),
  callEndedAt: z.string().datetime().nullable(),
  /** Call length (until it ended, or so far). */
  durationMs: z.number().int().nonnegative(),
  participants: z.array(CallRecordParticipantSchema),
  status: z.enum(CALL_RECORD_STATUSES),
  session: RecordingSessionSchema.nullable(),
  /** Every request to record this call, oldest first (the running one last). */
  requests: z.array(RecordingRequestSchema).default([]),
  files: z.array(CallRecordFileSchema),
  transcript: z.object({
    status: z.enum(CALL_TRANSCRIPT_STATUSES),
    language: z.string().nullable(),
    segmentCount: z.number().int().nonnegative(),
    /** First words, for the list. */
    preview: z.string().nullable(),
    error: z.string().nullable(),
  }),
  /** Notes I can see on this call (mine + shared). */
  notesCount: z.number().int().nonnegative(),
  /** The nearest open follow-up date among those notes. */
  nextFollowUpAt: z.string().datetime().nullable(),
  recordedBy: ServerIdSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  /** When the retention rule deletes the files, if one is set. */
  expiresAt: z.string().datetime().nullable(),
  canDelete: z.boolean(),
  canEditTranscript: z.boolean(),
  canDownload: z.boolean().default(true),
  canShare: z.boolean().default(false),
  /** People it was shared with who weren't in the call. */
  sharedWith: z
    .array(z.object({ userId: ServerIdSchema, by: ServerIdSchema, at: z.string().datetime() }))
    .default([]),
  /** A search hit: the matching words with a little context. */
  match: z.string().nullable().optional(),
  /** Where in the recording the matching words are said (transcript hits), to jump there. */
  matchAtMs: z.number().int().nonnegative().nullable().optional(),
});
export type CallRecord = z.infer<typeof CallRecordSchema>;

export const ListCallRecordsQuerySchema = z.object({
  tab: z.enum(CALL_RECORD_TABS).default('all'),
  q: z.string().trim().max(200).optional(),
  media: z.enum(['audio', 'video']).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  /** Only calls this person was in (a user id). */
  participant: z.string().min(1).max(64).optional(),
  /** Only calls that kept a recording (audio or video), a transcript, or notes. */
  has: z.enum(['recording', 'transcript', 'notes']).optional(),
  /** Cursor: createdAt of the last item. */
  before: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type ListCallRecordsQuery = z.input<typeof ListCallRecordsQuerySchema>;

export const CallRecordListSchema = z.object({
  items: z.array(CallRecordSchema),
  nextBefore: z.string().datetime().nullable(),
  /** Whether a speech-to-text server is set up (Settings → Integrations). */
  transcriptionConfigured: z.boolean(),
});
export type CallRecordList = z.infer<typeof CallRecordListSchema>;

/** POST /v1/call-records/:id/files: the recorder announces a file it is about to upload. */
export const CreateRecordFileSchema = z.object({
  sessionId: ServerIdSchema,
  kind: z.enum(CALL_RECORD_FILE_KINDS),
  mimeType: z
    .string()
    .trim()
    .regex(/^(audio|video)\/(webm|mp4|ogg)(;.*)?$/i, 'Unsupported recording format')
    .max(120),
  /**
   * One id per recorder run in the app. The same id again is a retry (same file back); a new id
   * means the recorder's page reloaded: the file so far is closed and a new part starts, so a
   * reload never appends a second stream onto the first (which would break the file).
   */
  instanceId: z.string().trim().min(8).max(64).optional(),
});

/** Each upload piece (PUT …/chunks/:seq): at most 8 MB. */
export const RECORD_CHUNK_MAX_BYTES = 8 * 1024 * 1024;
/** How often the recorder sends a piece. */
export const RECORD_CHUNK_EVERY_MS = 5_000;
/** A recording nobody has sent a piece for in this long is saved as it is (partial). */
export const RECORDER_SILENT_MS = 3 * 60_000;
/** Unanswered consent requests lapse after this long. */
export const CONSENT_WAIT_MS = 90_000;

/** POST …/files/:fileId/complete */
export const CompleteRecordFileSchema = z.object({
  durationMs: z
    .number()
    .int()
    .nonnegative()
    .max(24 * 3_600_000),
  /** Pieces sent in total (the server checks it has them all). */
  chunks: z.number().int().nonnegative(),
});

/** POST /v1/call-records/:id/speakers: who was talking when (recorder's clock, per file). */
export const SpeakerTurnsSchema = z.object({
  fileId: ServerIdSchema,
  turns: z
    .array(
      z.object({
        /** LiveKit identity: a user id, or `guest:<id>`. */
        identity: z.string().min(1).max(80),
        name: z.string().max(120),
        startMs: z.number().int().nonnegative(),
        endMs: z.number().int().nonnegative(),
      }),
    )
    .max(2000),
});
export type SpeakerTurns = z.infer<typeof SpeakerTurnsSchema>;

/** POST /v1/call-records/:id/consent */
export const ConsentAnswerSchema = z.object({
  accept: z.boolean(),
  /** The request being answered: an answer to an older one is refused, never applied to a new one. */
  requestId: ServerIdSchema.optional(),
});

/** POST /v1/call-records/:id/stop: `failure` when the recorder's app could not record. */
export const StopCallRecordingSchema = z.object({
  failure: z.string().trim().min(1).max(300).optional(),
});

// ---------- notes ----------

export const CALL_NOTE_KINDS = [
  'note',
  'point',
  'requirement',
  'commitment',
  'decision',
  'action',
] as const;
export type CallNoteKind = (typeof CALL_NOTE_KINDS)[number];
export const CALL_NOTE_KIND_LABEL: Record<CallNoteKind, string> = {
  note: 'Note',
  point: 'Key point',
  requirement: 'Client requirement',
  commitment: 'Commitment',
  decision: 'Decision',
  action: 'Follow-up action',
};

export const CallNoteContactSchema = z.object({
  /** A colleague or connection (user) or a saved contact from Contacts. */
  type: z.enum(['user', 'contact']),
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(120),
});
export type CallNoteContact = z.infer<typeof CallNoteContactSchema>;

export const CallNoteSchema = z.object({
  noteId: ServerIdSchema,
  recordId: ServerIdSchema,
  callId: ServerIdSchema,
  conversationId: ServerIdSchema,
  /** The call's title, for the Notes tab. */
  callTitle: z.string(),
  authorId: ServerIdSchema,
  authorName: z.string().default('Someone'),
  kind: z.enum(CALL_NOTE_KINDS),
  text: z.string(),
  /** A moment in the recording this note is about (ms from the start of the first part). */
  atMs: z.number().int().nonnegative().nullable(),
  followUpAt: z.string().datetime().nullable(),
  remindAt: z.string().datetime().nullable(),
  /** Set once the reminder was sent. */
  remindedAt: z.string().datetime().nullable(),
  contact: CallNoteContactSchema.nullable(),
  /** Shared notes are visible to everyone who can open the record; others only to the author. */
  shared: z.boolean(),
  done: z.boolean(),
  /** Written while the call was live. */
  duringCall: z.boolean(),
  /** How far into the call it was written (or the time someone stamped on it), for the
   * summary's timeline. Null for notes written after the call. */
  callAtMs: z.number().int().nonnegative().nullable().default(null),
  /** The last person who changed it (shared notes can be edited by others in the call). */
  editedBy: ServerIdSchema.nullable().default(null),
  editedByName: z.string().nullable().default(null),
  editedAt: z.string().datetime().nullable().default(null),
  /** Bumped by every change; send it back with edits (409 when someone else saved first). */
  revision: z.number().int().nonnegative().default(0),
  /** Earlier versions kept (GET /v1/call-notes/:id/history). */
  versions: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  canEdit: z.boolean(),
  /** Only the author (or a recording admin) can delete. */
  canDelete: z.boolean().default(false),
});
export type CallNote = z.infer<typeof CallNoteSchema>;

/** One earlier version of a note: what it said before a change, and who changed it. */
export const CallNoteVersionSchema = z.object({
  revision: z.number().int().nonnegative(),
  kind: z.enum(CALL_NOTE_KINDS),
  text: z.string(),
  shared: z.boolean(),
  byId: ServerIdSchema,
  byName: z.string(),
  at: z.string().datetime(),
});
export type CallNoteVersion = z.infer<typeof CallNoteVersionSchema>;
export const CallNoteHistorySchema = z.object({
  noteId: ServerIdSchema,
  current: CallNoteVersionSchema,
  versions: z.array(CallNoteVersionSchema),
});
export type CallNoteHistory = z.infer<typeof CallNoteHistorySchema>;
/** Earlier versions kept per note. */
export const CALL_NOTE_MAX_VERSIONS = 50;

const NoteText = z.string().trim().min(1, 'Write something').max(10_000);

/** POST /v1/call-notes */
export const CreateCallNoteSchema = z.object({
  callId: ServerIdSchema,
  kind: z.enum(CALL_NOTE_KINDS).default('note'),
  text: NoteText,
  atMs: z.number().int().nonnegative().nullable().optional(),
  followUpAt: z.string().datetime().nullable().optional(),
  remindAt: z.string().datetime().nullable().optional(),
  contact: CallNoteContactSchema.nullable().optional(),
  shared: z.boolean().default(false),
  /** ms into the call the note is about (the notepad's "Insert time"); else when it was written. */
  callAtMs: z.number().int().nonnegative().nullable().optional(),
  /** Client-made id so a note written offline is saved once, however often it is retried. */
  clientId: z.string().min(8).max(64).optional(),
});
export type CreateCallNote = z.input<typeof CreateCallNoteSchema>;

/** PATCH /v1/call-notes/:id */
export const UpdateCallNoteSchema = z
  .object({
    kind: z.enum(CALL_NOTE_KINDS),
    text: NoteText,
    atMs: z.number().int().nonnegative().nullable(),
    followUpAt: z.string().datetime().nullable(),
    remindAt: z.string().datetime().nullable(),
    contact: CallNoteContactSchema.nullable(),
    shared: z.boolean(),
    done: z.boolean(),
    callAtMs: z.number().int().nonnegative().nullable(),
    /** The revision this edit is based on: a newer one on the server answers 409 with it. */
    revision: z.number().int().nonnegative(),
  })
  .partial();
export type UpdateCallNote = z.infer<typeof UpdateCallNoteSchema>;

export const ListCallNotesQuerySchema = z.object({
  recordId: ServerIdSchema.optional(),
  callId: ServerIdSchema.optional(),
  q: z.string().trim().max(200).optional(),
  /** Only notes with an open follow-up date. */
  followUps: z.enum(['1', 'true']).optional(),
  contactId: z.string().max(64).optional(),
  before: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const CallNoteListSchema = z.object({
  items: z.array(CallNoteSchema),
  nextBefore: z.string().datetime().nullable(),
});
export type CallNoteList = z.infer<typeof CallNoteListSchema>;

// ---------- downloads ----------

export const CALL_RECORD_EXPORTS = [
  'transcript.txt',
  'transcript.srt',
  'transcript.vtt',
  'transcript.json',
  'transcript.docx',
  'transcript.pdf',
  'notes.md',
  'notes.txt',
  'notes.docx',
  'notes.pdf',
  'summary.txt',
  'summary.docx',
  'summary.pdf',
  'everything.zip',
] as const;
export type CallRecordExport = (typeof CALL_RECORD_EXPORTS)[number];

/** The download menus (web and phone), grouped. */
export const CALL_RECORD_EXPORT_GROUPS: {
  label: string;
  items: { what: CallRecordExport; label: string }[];
}[] = [
  {
    label: 'Call summary',
    items: [
      { what: 'summary.pdf', label: 'PDF' },
      { what: 'summary.docx', label: 'Word (DOCX)' },
      { what: 'summary.txt', label: 'Text (TXT)' },
    ],
  },
  {
    label: 'Transcript',
    items: [
      { what: 'transcript.pdf', label: 'PDF' },
      { what: 'transcript.docx', label: 'Word (DOCX)' },
      { what: 'transcript.txt', label: 'Text (TXT)' },
      { what: 'transcript.srt', label: 'Subtitles (SRT)' },
      { what: 'transcript.vtt', label: 'Subtitles (VTT)' },
      { what: 'transcript.json', label: 'JSON' },
    ],
  },
  {
    label: 'Notes',
    items: [
      { what: 'notes.pdf', label: 'PDF' },
      { what: 'notes.docx', label: 'Word (DOCX)' },
      { what: 'notes.txt', label: 'Text (TXT)' },
      { what: 'notes.md', label: 'Markdown' },
    ],
  },
  {
    label: 'Everything',
    items: [{ what: 'everything.zip', label: 'ZIP (files, transcript, notes, summary)' }],
  },
];

/** POST /v1/call-records/:id/export → a signed link that works for 10 minutes. */
export const CallRecordExportRequestSchema = z.object({
  what: z.enum(CALL_RECORD_EXPORTS),
  /** Time zone for dates in documents (IANA name). */
  tz: z.string().max(64).optional(),
});
export const CallRecordExportLinkSchema = z.object({
  url: z.string(),
  fileName: z.string(),
  expiresAt: z.string().datetime(),
});
export type CallRecordExportLink = z.infer<typeof CallRecordExportLinkSchema>;

// ---------- workspace rules (Settings → Recording & transcripts) ----------

export const CallRecordingRulesSchema = z.object({
  /** Whether anyone may record calls at all. */
  enabled: z.boolean(),
  /** everyone in the call; hosts (who started the call, chat owners/moderators); admins only. */
  whoCanRecord: z.enum(['everyone', 'hosts', 'admins']),
  /** ask: recording starts once everyone in the call allowed it. notify: it starts at once and
   * everyone sees a banner (staying in the call is consent). */
  consent: z.enum(['ask', 'notify']),
  /** Transcribe recordings that asked for a transcript (needs a speech-to-text server). */
  transcription: z.boolean(),
  /** participants: only people who were in the call; conversation: everyone in the chat. */
  visibility: z.enum(['participants', 'conversation']),
  /** Delete transcripts this many days after the call (null = keep). Files follow the
   * recordings rule (Settings → Storage / recording retention). */
  transcriptRetentionDays: z.number().int().min(1).max(3650).nullable(),
  /** Longest recording, in minutes; the recorder stops by itself then. */
  maxMinutes: z
    .number()
    .int()
    .min(5)
    .max(24 * 60),
  /** Who may edit shared notes: everyone who was in the call, or only the person who wrote
   * each note. Private notes are only ever their author's. */
  sharedNotesEdit: z.enum(['participants', 'author']).default('participants'),
  /** Delete notes this many days after the call (null = keep). Legal holds keep them. */
  noteRetentionDays: z.number().int().min(1).max(3650).nullable().default(null),
  /** Who may download files and exports. viewers: everyone who can open the record;
   * recorder: who recorded it, chat owners/moderators and recording admins; admins: only
   * recording admins. Playing in the app is always allowed for viewers. */
  whoCanDownload: z.enum(['viewers', 'recorder', 'admins']).default('viewers'),
  /** Who may share a record with someone who wasn't in the call (same workspace only). */
  whoCanShare: z.enum(['viewers', 'recorder', 'admins', 'nobody']).default('recorder'),
});
export type CallRecordingRules = z.infer<typeof CallRecordingRulesSchema>;

export const DEFAULT_CALL_RECORDING_RULES: CallRecordingRules = {
  enabled: true,
  whoCanRecord: 'everyone',
  consent: 'ask',
  transcription: true,
  visibility: 'participants',
  transcriptRetentionDays: null,
  maxMinutes: 240,
  sharedNotesEdit: 'participants',
  noteRetentionDays: null,
  whoCanDownload: 'viewers',
  whoCanShare: 'recorder',
};

/** GET /v1/admin/call-recording-rules also says what the server can do. */
export const CallRecordingRulesViewSchema = z.object({
  rules: CallRecordingRulesSchema,
  /** Recordings retention (days) shared with the Recordings library. */
  fileRetentionDays: z.number().int().nullable(),
  transcriptionConfigured: z.boolean(),
  /** The server recorder (LiveKit Egress) is set up: phones can start recordings too. */
  serverRecorder: z.boolean(),
  /** How the last server recording went (null: none yet). */
  serverRecorderLast: z
    .object({ ok: z.boolean(), at: z.string().datetime(), error: z.string().nullable() })
    .nullable()
    .default(null),
});
export type CallRecordingRulesView = z.infer<typeof CallRecordingRulesViewSchema>;

/** GET /v1/calls/:callId/record: what this person may do in the call right now. */
export const CallRecordStateSchema = z.object({
  record: CallRecordSchema.nullable(),
  canRecord: z.boolean(),
  /** Why not, in plain words, when canRecord is false. */
  reason: z.string().nullable(),
  consentMode: z.enum(['ask', 'notify']),
  transcriptionConfigured: z.boolean(),
  serverRecorder: z.boolean(),
  /** The server recorder failed moments ago: a browser that can record does it instead. */
  serverRecorderFailing: z.boolean().default(false),
});
export type CallRecordState = z.infer<typeof CallRecordStateSchema>;

/** Socket `callrecord:changed`: refetch that record (and the call's recording state). */
export interface CallRecordChangedEvent {
  recordId: string;
  callId: string;
  /** Present when a note changed. */
  noteId?: string;
  deleted?: boolean;
}

// ---------- live transcript (during the call) ----------

/**
 * Live transcript: while a session that includes a transcript is live, every app in the call
 * sends short clips of its own microphone to the workspace's speech-to-text server (the same
 * path as live captions) and each line is kept against the record, with the speaker's name
 * and how far into the call it was said. Pausing the session pauses it; the transcript made
 * from the recording after the call replaces it when there is one (it is more accurate).
 */
export const LiveTranscriptLineSchema = z.object({
  id: z.string(),
  /** User id, or `guest:<id>`. */
  speakerId: z.string().nullable(),
  speakerName: z.string(),
  text: z.string(),
  /** ms from the start of the call. */
  atMs: z.number().int().nonnegative(),
  at: z.string().datetime(),
});
export type LiveTranscriptLine = z.infer<typeof LiveTranscriptLineSchema>;

export const LiveTranscriptSchema = z.object({
  recordId: ServerIdSchema.nullable(),
  /** on: lines are being made; paused; off (no transcript in the current session, or none). */
  state: z.enum(['off', 'on', 'paused']),
  lines: z.array(LiveTranscriptLineSchema),
});
export type LiveTranscript = z.infer<typeof LiveTranscriptSchema>;

/** Whether apps should send clips for the live transcript now. */
export function liveTranscriptOn(s: RecordingSession | null | undefined): boolean {
  return !!s && s.state === 'live' && s.options.transcript;
}

// ---------- call summary (after the call) ----------

export interface CallSummary {
  decisions: CallNote[];
  actions: CallNote[];
  /** Notes with a time into the call, in call order (the timeline). */
  moments: { atMs: number; label: string; note: CallNote }[];
  /** Who talked, from the transcript (share of the words, 0–100 per cent). */
  speakers: { name: string; segments: number; share: number }[];
  shared: CallNote[];
  mine: CallNote[];
}

/** Organises a record's notes and transcript into the Call summary (web, phone, documents). */
export function buildCallSummary(
  notes: readonly CallNote[],
  segments: readonly { speakerName: string; text: string }[],
  me: string,
): CallSummary {
  const live = notes.filter((n) => n.text.trim());
  const words = new Map<string, { segments: number; words: number }>();
  let total = 0;
  for (const s of segments) {
    const w = s.text.split(/\s+/).filter(Boolean).length;
    total += w;
    const cur = words.get(s.speakerName) ?? { segments: 0, words: 0 };
    cur.segments++;
    cur.words += w;
    words.set(s.speakerName, cur);
  }
  return {
    decisions: live.filter((n) => n.kind === 'decision'),
    actions: live.filter((n) => n.kind === 'action' || n.kind === 'commitment' || n.followUpAt),
    moments: live
      .map((n) => ({ n, at: n.callAtMs ?? null }))
      .filter((x): x is { n: CallNote; at: number } => x.at !== null)
      .sort((a, b) => a.at - b.at)
      .map(({ n, at }) => ({
        atMs: at,
        label: `${CALL_NOTE_KIND_LABEL[n.kind]}: ${n.text.split('\n')[0]!.slice(0, 140)}`,
        note: n,
      })),
    speakers: [...words.entries()]
      .map(([name, v]) => ({
        name,
        segments: v.segments,
        share: total ? Math.round((v.words / total) * 100) : 0,
      }))
      .sort((a, b) => b.share - a.share),
    shared: live.filter((n) => n.shared),
    mine: live.filter((n) => !n.shared && n.authorId === me),
  };
}

/** "[12:04] " to put in a note: the notepad's Insert time. */
export function noteTimestamp(ms: number): string {
  return `[${formatTimestamp(ms)}] `;
}

// ---------- helpers shared by web and phone ----------

/** "01:02:03" or "02:03". */
export function formatTimestamp(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(sec)}` : `${two(m)}:${two(sec)}`;
}

/** The segment being spoken at `ms` (playback position), or the last one before it. */
export function segmentAt(segments: readonly CallTranscriptSegment[], ms: number): number {
  let lo = 0;
  let hi = segments.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid]!.startMs <= ms) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}

/**
 * Who said a segment: the person who talked the most during it, by the recorder's speaker
 * turns. Turns and segments are on the same timeline. Null when nobody was talking.
 */
export function speakerFor(
  seg: { startMs: number; endMs: number },
  turns: readonly { identity: string; name: string; startMs: number; endMs: number }[],
): { identity: string; name: string } | null {
  const talk = new Map<string, { name: string; ms: number }>();
  const end = Math.max(seg.endMs, seg.startMs + 1);
  for (const t of turns) {
    const o = Math.min(end, t.endMs) - Math.max(seg.startMs, t.startMs);
    if (o <= 0) continue;
    const cur = talk.get(t.identity);
    talk.set(t.identity, { name: t.name, ms: (cur?.ms ?? 0) + o });
  }
  let best: { identity: string; name: string; ms: number } | null = null;
  for (const [identity, v] of talk) if (!best || v.ms > best.ms) best = { identity, ...v };
  return best ? { identity: best.identity, name: best.name } : null;
}

/** SubRip / WebVTT time stamps. */
export function subtitleTime(ms: number, vtt: boolean): string {
  const t = Math.max(0, Math.round(ms));
  const h = Math.floor(t / 3_600_000);
  const m = Math.floor((t % 3_600_000) / 60_000);
  const s = Math.floor((t % 60_000) / 1000);
  const f = t % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}${vtt ? '.' : ','}${p(f, 3)}`;
}

/** Plain text, SRT or VTT of a transcript (the same on server downloads and phone sharing). */
export function transcriptAs(
  segments: readonly CallTranscriptSegment[],
  format: 'txt' | 'srt' | 'vtt',
  heading?: string,
): string {
  if (format === 'txt')
    return (
      (heading ? `${heading}\n\n` : '') +
      segments
        .map((s) => `[${formatTimestamp(s.startMs)}] ${s.speakerName}: ${s.text}`)
        .join('\n') +
      '\n'
    );
  const cues = segments.map(
    (s, n) =>
      `${format === 'srt' ? `${n + 1}\n` : ''}${subtitleTime(s.startMs, format === 'vtt')} --> ${subtitleTime(Math.max(s.endMs, s.startMs + 500), format === 'vtt')}\n${s.speakerName}: ${s.text}\n`,
  );
  return (format === 'vtt' ? 'WEBVTT\n\n' : '') + cues.join('\n');
}

/** The list chip for a record's status. */
export const CALL_RECORD_STATUS_LABEL: Record<CallRecordStatus, string> = {
  consent: 'Asking to record',
  recording: 'Recording',
  processing: 'Processing',
  ready: 'Ready',
  partial: 'Partly saved',
  failed: 'Failed',
  declined: 'Not recorded',
  notes: 'Notes only',
};

export const TRANSCRIPT_STATUS_LABEL: Record<CallTranscriptStatus, string> = {
  off: 'No transcript',
  waiting: 'Transcript after the call',
  queued: 'Waiting to transcribe',
  processing: 'Transcribing…',
  ready: 'Transcript ready',
  failed: 'Transcript failed',
  not_configured: 'No speech-to-text server',
};

/** POST /v1/call-records/:id/share: give people who weren't in the call access to it. */
export const ShareCallRecordSchema = z.object({
  userIds: z.array(ServerIdSchema).min(1).max(20),
});
export type ShareCallRecord = z.infer<typeof ShareCallRecordSchema>;
